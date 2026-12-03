import axios from 'axios';
import { Writable } from 'stream';
import {
    API_VERSION_HEADER,
    ETAG_HEADER,
    LIVE_ACCESS_URL,
    REQUEST_ID_HEADER,
    SANDBOX_ACCESS_URL,
} from '../config.js';
import Environment from '../Environment.js';
import { setHeader } from './utils.js';
import { ApiError, ApiTimeout, AuthenticationError, determineError } from './errors.js';

import pjson from '../../package.json' with { type: 'json' };

function buildResponse(config, response) {
    if (config.csv) {
        return buildCsvResponse(response);
    }

    return buildJsonResponse(response);
}

async function buildCsvResponse(response) {
    const txt = await response.text();

    const csv = Buffer.from(txt);

    return {
        status: response.status,
        csv,
    };
}

function buildJsonResponse(response) {
    return response.text().then((text) => {
        let data = {};
        
        if (text) {
            try {
                data = JSON.parse(text);
            } catch (err) {
                // If parsing fails, return the raw text (likely HTML error page)
                // This preserves the error information for debugging
                data = { _raw: text, _parseError: err.message };
            }
        }
        
        const headers = getResponseHeaders(response);

        return {
            status: response.status,
            json: data,
            headers,
        };
    });
}

// axios reads `common` and per-method keys of the request headers as header groups and merges
// them with the headers (axios lib/core/Axios.js, lib/core/methodList.js).
export const AXIOS_HEADER_GROUPS = ['common', 'get', 'delete', 'head', 'options', 'post', 'put', 'patch', 'purge', 'link', 'unlink', 'query'];

// Replaces every object under a header group key (in any case, as axios merges the keys) with a
// plain copy without the given names (compared as axios compares them), read once, so no group
// can change the headers the SDK sets, whatever kind of object it is.
const withoutNamesInGroups = (headers, names) => {
    Object.keys(headers)
        .filter((key) => AXIOS_HEADER_GROUPS.includes(key.toLowerCase()))
        .filter((key) => headers[key] !== null && typeof headers[key] === 'object')
        .forEach((key) => {
            headers[key] = Object.fromEntries(
                Object.entries(headers[key]).filter(([name]) => !names.includes(name.trim().toLowerCase()))
            );
        });
    return headers;
};

/**
 * Headers of an API request: the configured headers (options.headers and the ones SDK methods
 * add from their parameters) and the SDK's own. The request body is never read for headers: a
 * body is only ever sent as the body.
 *
 * @param {Object} config SDK configuration.
 * @param {Object} [request] Request body; only the multipart form the SDK builds for file uploads
 *   (config.formData) adds its content type.
 * @param {string} authHeader Authorization value.
 * @param {string} [idempotencyKey] Cko-Idempotency-Key value.
 * @return {Object} The headers. Authorization, Content-Type (multipart and text/csv included) and
 *   Cko-Idempotency-Key, when the SDK sets them, are the SDK's values whatever the configured
 *   headers hold; a configured Cko-Idempotency-Key is kept when no idempotency key is passed.
 */
function getRequestHeaders(config, request, authHeader, idempotencyKey) {
    const headers = {
        ...config.headers,
        'Cache-Control': 'no-cache',
        pragma: 'no-cache',
        'user-agent': `checkout-sdk-node/${pjson.version}`,
    };
    withoutNamesInGroups(
        headers,
        idempotencyKey === undefined ? ['authorization', 'content-type'] : ['authorization', 'content-type', 'cko-idempotency-key']
    );
    setHeader(headers, 'Authorization', authHeader);

    if (!config.formData) {
        setHeader(headers, 'Content-Type', config.csv ? 'text/csv' : 'application/json');
    } else if (request && typeof request.getHeaders === 'function') {
        Object.entries(request.getHeaders()).forEach(([name, value]) => setHeader(headers, name, value));
    }

    if (idempotencyKey !== undefined) {
        setHeader(headers, 'Cko-Idempotency-Key', idempotencyKey);
    }

    return headers;
}

function formDataToBuffer(form) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        const sink = new Writable({
            write(chunk, _encoding, callback) {
                chunks.push(chunk);
                callback();
            },
        });
        sink.on('finish', () => resolve(Buffer.concat(chunks)));
        sink.on('error', reject);
        form.on('error', reject);
        form.pipe(sink);
    });
}

function getResponseHeaders(response) {
    const requestId = response.headers.get(REQUEST_ID_HEADER) || response.headers.get('request-id');
    const version = response.headers.get(API_VERSION_HEADER) || response.headers.get('version');
    const etag = response.headers.get(ETAG_HEADER);
    return {
        'cko-request-id': requestId || '',
        'cko-version': version || '',
        'etag': etag || '',
    };
}

function getResponseAxiosHeaders(response) {
    // Return CKO response headers when available

    if (REQUEST_ID_HEADER in response.headers) {
        const requestId = response.headers[REQUEST_ID_HEADER] || response.headers['request-id'];
        const version = response.headers[API_VERSION_HEADER] || response.headers.version;
        const etag = response.headers[ETAG_HEADER];
        return {
            'cko-request-id': requestId ? requestId[0] : '',
            'cko-version': version ? version[0] : '',
            'etag': etag ? etag[0] : '',
        };
    }

    return {};
}

function buildAxiosResponse(config, response) {
    if (config.csv) {
        return {
            status: response.status,
            csv: Buffer.from(response.data),
        };
    }
    return {
        status: response.status,
        json: response.data,
        headers: getResponseAxiosHeaders(response),
    };
}

// For 'no body' response, replace with empty object
const bodyParser = (rsp) => rsp.text().then((text) => {
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch (err) {
        // If parsing fails, return the raw text for debugging
        return { _raw: text, _parseError: err.message };
    }
});

// Refresh the access token this long before it expires
const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

const isTokenExpired = (tokenExpiry, currentTimestamp) =>
    !(tokenExpiry instanceof Date) ||
    Number.isNaN(tokenExpiry.getTime()) ||
    tokenExpiry.getTime() - TOKEN_REFRESH_MARGIN_MS < currentTimestamp;

/**
 * Store an access token response in the config. The access object is updated in place, so
 * every copy of the config made for a single request shares the same token.
 *
 * @param {Object} config SDK configuration.
 * @param {Object} body Access token response: access_token, token_type, scope and
 *   expires_in (lifetime in seconds).
 * @return {void}
 */
export const storeAccessToken = (config, body) => {
    if (!config.access) {
        config.access = {};
    }
    Object.assign(config.access, {
        token: body.access_token,
        type: body.token_type,
        scope: body.scope,
        expires: new Date(Date.now() + body.expires_in * 1000),
    });
};

const isRedirect = (status) => status >= 300 && status < 400;

// Statuses returned as a response: the ones the application's axios default accepts (axios
// accepts every status when it has none), never a 3xx.
const acceptStatus = (status) => {
    if (isRedirect(status)) {
        return false;
    }
    const { validateStatus } = axios.defaults;
    return typeof validateStatus === 'function' ? validateStatus(status) : true;
};

// axios options of every SDK request: redirects are not followed (see acceptStatus), and axios's
// built-in http/https transport is used whatever the application's transport default.
const AXIOS_RESPONSE_POLICY = {
    maxRedirects: 0,
    transport: null,
    validateStatus: acceptStatus,
};

// The OAuth token request and the file request accept a 2xx only: any other status is an error,
// whatever the application's axios default.
const AXIOS_SUCCESS_ONLY_POLICY = {
    ...AXIOS_RESPONSE_POLICY,
    validateStatus: (status) => status >= 200 && status < 300,
};

// Body of the errors of the response policy: the status, and the request id when the API sent one.
const statusOnlyBody = (status, requestId) => (requestId ? { status, request_id: requestId } : { status });

// The request id of a 3xx response: both clients give its headers with get().
const requestIdOf = (headers) => headers?.get?.(REQUEST_ID_HEADER) || headers?.get?.('request-id') || undefined;

// A 3xx response: an ApiError with the status only.
const redirectStatusError = (status, requestId) => new ApiError(status, statusOnlyBody(status, requestId));

// A 3xx response to the token request: an AuthenticationError with the status only.
const tokenRedirectError = (status) => new AuthenticationError({ status }, 'Unexpected token response status');

// A token response the SDK cannot use: an AuthenticationError with the status only.
const tokenResponseError = (status) => new AuthenticationError({ status }, 'Invalid access token response');

// A token the SDK can send: a non-empty string access_token and token_type (RFC 6749, 5.1).
const isUsableToken = (body) =>
    typeof body?.access_token === 'string' &&
    body.access_token !== '' &&
    typeof body.token_type === 'string' &&
    body.token_type !== '';

// The body of a response that is not used is discarded, so fetch releases the connection.
const discardBody = async (response) => {
    try {
        await response.body?.cancel();
    } catch {
        // nothing to release
    }
};

// The SDK error determineError gives for an error status.
const statusError = (status, json) => determineError({ status, json: json ?? {} });

// The client's error without the request it was sending (axios errors keep the request config,
// body and headers included): name, message and code, and the same for its own cause.
const clientErrorCause = (error, depth = 0) => {
    const cause = new Error(error?.message);
    cause.name = error?.name ?? 'Error';
    // fetch reports the network code on its own cause: it is kept at the top too.
    const code = error?.code ?? error?.cause?.code;
    if (code !== undefined) {
        cause.code = code;
    }
    if (depth < 1 && error?.cause instanceof Error) {
        cause.cause = clientErrorCause(error.cause, depth + 1);
    }
    return cause;
};

// No HTTP response: ApiError without http_code, `body` as its body and the client's error as cause.
const connectionError = (body, error) => {
    const err = new ApiError(undefined, body);
    Object.defineProperty(err, 'cause', {
        value: clientErrorCause(error),
        writable: true,
        configurable: true,
        enumerable: false,
    });
    return err;
};

// The URL of a request without its user information. A URL that is not an http(s) URL the WHATWG
// parser accepts is cut after its last '@', so nothing written before it is repeated.
const withoutUserinfo = (url) => {
    const text = String(url);
    try {
        const parsed = new URL(text);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            if (!parsed.username && !parsed.password) {
                return text;
            }
            parsed.username = '';
            parsed.password = '';
            return parsed.href;
        }
    } catch {
        // not a URL: handled below
    }
    const at = text.lastIndexOf('@');
    return at === -1 ? text : text.slice(at + 1);
};

const connectionReason = (url, error) => `request to ${withoutUserinfo(url)} failed, reason: ${error.message}`;

// Input validation: when fetch cannot build a request (a header value or URL it rejects) it throws
// a TypeError that names the input; that error is replaced by a fixed one. Its network failures
// ('fetch failed') and any other error keep their message.
const fetchFailure = (error) =>
    error instanceof TypeError && error.message !== 'fetch failed'
        ? new TypeError('the request could not be built')
        : error;

const isTimeout = (error) =>
    error.code === 'ECONNABORTED' || error.name === 'AbortError' || error.message?.includes('timeout');

// A request without a response: ApiTimeout, or a connection error whose body is `reason(error)`.
const noResponseError = (error, reason) => (isTimeout(error) ? new ApiTimeout() : connectionError(reason(error), error));

// One axios request. A response the request options refuse goes to `onRefused`, which returns the
// result or throws; `onSuccess` runs in the same try, so an error reading the response is a
// connection error, as for any error without a response.
const axiosRequest = async (options, reason, onRefused, onSuccess = (response) => response) => {
    try {
        return onSuccess(await axios(options));
    } catch (error) {
        if (error.response) {
            return onRefused(error.response);
        }
        throw noResponseError(error, reason);
    }
};

// One fetch request; without a response, ApiTimeout or a connection error (see fetchFailure).
const fetchRequest = async (url, options, reason) => {
    try {
        return await fetch(url, options);
    } catch (error) {
        throw noResponseError(fetchFailure(error), reason);
    }
};

// A fetch response that is not used: its body is discarded and `error` is thrown.
const refuseResponse = async (response, error) => {
    await discardBody(response);
    throw await error;
};

const withAgent = (options, agent) => (agent === undefined ? options : { ...options, agent });

const isLoopbackHost = (hostname) =>
    hostname === 'localhost' || hostname === '[::1]' || /^127(\.\d{1,3}){3}$/.test(hostname);

const parseUrl = (value, base) => {
    try {
        return new URL(value, base);
    } catch {
        return undefined;
    }
};

// http is accepted for a loopback file location only when the API base is loopback too (local
// tests).
const isDownloadScheme = (url, base) =>
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && isLoopbackHost(url.hostname) && isLoopbackHost(parseUrl(base)?.hostname));

// The file location of a report download, without user information (see isDownloadScheme).
const fileDownloadUrl = (location, base) => {
    const url = parseUrl(location, base);
    if (!url || !isDownloadScheme(url, base)) {
        return undefined;
    }
    url.username = '';
    url.password = '';
    return url.href;
};

// The only API request headers sent to the file location.
const FILE_DOWNLOAD_HEADERS = new Set(['user-agent', 'accept']);

const isFileHeader = (name) => FILE_DOWNLOAD_HEADERS.has(name.toLowerCase());

const fileDownloadHeaders = (headers) =>
    Object.fromEntries(Object.entries(headers).filter(([name, value]) => value != null && isFileHeader(name)));

// axios adds the application's default headers and auth after the request headers are set: the
// merged headers of the file request keep only the ones above too, and auth is not used.
const dropFileHeaderDefaults = (data, headers) => {
    Object.keys(headers.toJSON())
        .filter((name) => !isFileHeader(name))
        .forEach((name) => headers.delete(name));
    return data;
};

const followsFileDownload = (config, method, status) => config.fileDownload === true && method === 'GET' && status === 302;

// The only redirect followed: one 302 of a report file download, as a GET without a body (see
// fileDownloadUrl and fileDownloadHeaders). Its own 3xx is not followed; an error status keeps
// the SDK error type with the status only. The SDK's error text names the API request path, never
// the file path or query; a connection error keeps the client's reason, which can name the file
// host.
const downloadFile = async (httpClient, config, api, location, requestId) => {
    const url = location ? fileDownloadUrl(location, api.path) : undefined;
    if (!url) {
        throw redirectStatusError(302, requestId);
    }
    const headers = fileDownloadHeaders(api.headers);
    const reason = (error) => connectionReason(api.path, error);
    const statusFailure = (status) =>
        isRedirect(status) ? redirectStatusError(status, requestId) : statusError(status, statusOnlyBody(status, requestId));

    if (httpClient === 'axios') {
        const options = {
            url,
            method: 'GET',
            headers,
            auth: null,
            params: null,
            transformRequest: [dropFileHeaderDefaults],
            timeout: config.timeout,
            httpsAgent: config.agent,
            ...AXIOS_SUCCESS_ONLY_POLICY,
        };
        const response = await axiosRequest(options, reason, async ({ status }) => {
            throw await statusFailure(status);
        });
        return buildAxiosResponse(config, response);
    }

    const response = await fetchRequest(url, withAgent({ method: 'GET', headers, redirect: 'manual' }, config.agent), reason);
    if (!response.ok) {
        await refuseResponse(response, statusFailure(response.status));
    }
    return buildResponse(config, response);
};

const TOKEN_REQUEST_HEADERS = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
};

const axiosAccessToken = async (config, accessUrl, requestBody) => {
    const options = {
        url: accessUrl,
        method: 'post',
        headers: TOKEN_REQUEST_HEADERS,
        data: new URLSearchParams(requestBody),
        timeout: config.timeout,
        httpsAgent: config.agent,
        ...AXIOS_SUCCESS_ONLY_POLICY,
    };
    const access = await axiosRequest(
        options,
        (error) => connectionReason(accessUrl, error),
        async ({ status, data }) => {
            if (isRedirect(status)) {
                throw tokenRedirectError(status);
            }
            // A 2xx axios refuses (a body its parsing options reject) is not a usable token response.
            throw status >= 200 && status < 300 ? tokenResponseError(status) : await statusError(status, data);
        }
    );
    return {
        status: access.status,
        json: access.data,
    };
};

const fetchAccessToken = async (config, accessUrl, requestBody) => {
    const options = {
        method: 'POST',
        timeout: config.timeout,
        agent: config.agent,
        redirect: 'manual',
        body: new URLSearchParams(requestBody),
        headers: TOKEN_REQUEST_HEADERS,
    };
    // Same body as before for this client: the client's message.
    const access = await fetchRequest(accessUrl, options, (error) => error.message);
    if (isRedirect(access.status)) {
        await refuseResponse(access, tokenRedirectError(access.status));
    }
    if (!access.ok) {
        throw await statusError(access.status, await bodyParser(access));
    }
    const text = await access.text();
    let body = {};
    try {
        // An empty body is an empty object, as before for this client.
        body = text ? JSON.parse(text) : body;
    } catch {
        throw tokenResponseError(access.status);
    }
    return {
        status: access.status,
        json: body,
    };
};

/**
 * Request an OAuth access token, with the SDK's response policy.
 *
 * @param {Object} config SDK configuration.
 * @param {string} httpClient 'axios', or anything else for fetch.
 * @param {Object} [body] Token request body; client credentials from the config by default.
 * @return {Promise<Object>} status and json of the token response.
 * @throws {AuthenticationError} On an unexpected response status or a 2xx body the client cannot
 *   parse (body `{ status }`), a 401 or a 400 OAuth error.
 * @throws {ApiTimeout} When the axios client times out.
 * @throws {Error} On any other error status, the SDK error of that status (as determineError);
 *   without a response, an ApiError without http_code and with the client's error as cause.
 */
export const createAccessToken = async (config, httpClient, body) => {
    const requestBody = body || {
        grant_type: 'client_credentials',
        client_id: config.client,
        client_secret: config.secret,
        scope: config.scope.join(' '),
    };

    // Use environmentSubdomain if exists, otherwise use environment
    const accessUrl = (config.environmentSubdomain || config.environment).getOAuthAuthorizationApi();

    return httpClient === 'axios'
        ? axiosAccessToken(config, accessUrl, requestBody)
        : fetchAccessToken(config, accessUrl, requestBody);
};

// A 3xx answer to an API request: the report file download, or an error with the status only.
const redirected = (httpClient, config, api, status, location, requestId) => {
    if (followsFileDownload(config, api.method, status)) {
        return downloadFile(httpClient, config, api, location, requestId);
    }
    throw redirectStatusError(status, requestId);
};

const httpRequest = async (httpClient, verb, path, config, auth, request, idempotencyKey) => {
    // fetch only normalises the case of DELETE, GET, HEAD, OPTIONS, POST and PUT, so a
    // lowercase "patch" goes out as-is and the API answers 400. Send every verb uppercase.
    const method = String(verb).toUpperCase();
    let authHeader = null;

    if (auth) {
        authHeader = auth;
    } else if (config.client) {
        // TODO Refactor OAuth credentials request

        // For NAS
        // If an access tokens exists, and it's not expired re-use it
        if (config.access?.token && !isTokenExpired(config.access.expires, Date.now())) {
            authHeader = `${config.access.type} ${config.access.token}`;
        } else {
            const access = await createAccessToken(config, httpClient);
            if (!isUsableToken(access.json)) {
                throw tokenResponseError(access.status);
            }
            authHeader = `${access.json.token_type} ${access.json.access_token}`;

            storeAccessToken(config, access.json);
        }
    }

    const headers = getRequestHeaders(config, request, authHeader, idempotencyKey);
    const api = { method, path, headers };
    const reason = (error) => connectionReason(path, error);

    if (httpClient === 'axios') {
        const options = {
            url: path,
            method,
            headers,
            data: config.formData ? request : JSON.stringify(request),
            timeout: config.timeout,
            httpsAgent: config.agent,
            ...AXIOS_RESPONSE_POLICY,
        };
        return axiosRequest(
            options,
            reason,
            ({ status, headers: responseHeaders, data }) => {
                if (isRedirect(status)) {
                    return redirected(httpClient, config, api, status, responseHeaders?.location, requestIdOf(responseHeaders));
                }
                throw { status, json: data };
            },
            (response) => buildAxiosResponse(config, response)
        );
    }

    let body;
    if (config.formData && request && typeof request.getHeaders === 'function') {
        body = await formDataToBuffer(request);
    } else {
        body = config.formData ? request : JSON.stringify(request);
    }
    const response = await fetchRequest(path, withAgent({ method, body, headers, redirect: 'manual' }, config.agent), reason);

    if (isRedirect(response.status)) {
        const requestId = requestIdOf(response.headers);
        const location = response.headers.get('location');
        await discardBody(response);
        return redirected(httpClient, config, api, response.status, location, requestId);
    }
    if (!response.ok) {
        const json = await bodyParser(response);
        throw { status: response.status, json };
    }

    return buildResponse(config, response);
};

export const get = async (httpClient, path, config, auth) =>
    httpRequest(httpClient, 'get', path, config, auth);

export const post = async (httpClient, path, config, auth, request, idempotencyKey) =>
    httpRequest(httpClient, 'post', path, config, auth, request, idempotencyKey);

export const patch = async (httpClient, path, config, auth, request) =>
    httpRequest(httpClient, 'patch', path, config, auth, request);

export const put = async (httpClient, path, config, auth, request) =>
    httpRequest(httpClient, 'put', path, config, auth, request);

export const _delete = async (httpClient, path, config, auth) =>
    httpRequest(httpClient, 'delete', path, config, auth);

export default createAccessToken;
