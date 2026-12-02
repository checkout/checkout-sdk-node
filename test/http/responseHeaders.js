import axios from 'axios';
import { expect } from 'chai';
import http from 'http';
import { ApiError } from '../../src/services/errors.js';
import { get } from '../../src/services/http.js';

// The response headers the SDK returns, read from a real local server so each
// HTTP client parses them as it does in production.
describe('HTTP response headers', () => {
    let server;
    let baseUrl;
    let responseHeaders;
    let responseStatus = 200;

    before((done) => {
        server = http.createServer((req, res) => {
            req.resume();
            req.on('end', () => {
                res.writeHead(responseStatus, { 'Content-Type': 'application/json', ...responseHeaders });
                res.end('{}');
            });
        });
        server.listen(0, '127.0.0.1', () => {
            baseUrl = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after((done) => {
        server.close(done);
    });

    const config = { headers: {} };
    const call = (client) => get(client, `${baseUrl}/x`, config, 'Bearer sk_test');

    for (const client of ['fetch', 'axios']) {
        describe(`with the ${client} client`, () => {
            it('returns the request id, version and etag whole', async () => {
                responseHeaders = {
                    'cko-request-id': 'req_0123456789abcdef',
                    'cko-version': '1.0.0',
                    etag: 'W/"a1b2c3"',
                };

                const response = await call(client);

                expect(response.headers).to.deep.equal({
                    'cko-request-id': 'req_0123456789abcdef',
                    'cko-version': '1.0.0',
                    etag: 'W/"a1b2c3"',
                });
            });

            it('falls back to the request-id and version headers', async () => {
                responseHeaders = { 'request-id': 'req_fallback', version: '2.0.0' };

                const response = await call(client);

                expect(response.headers).to.deep.equal({
                    'cko-request-id': 'req_fallback',
                    'cko-version': '2.0.0',
                    etag: '',
                });
            });

            it('returns the etag when there is no request id', async () => {
                responseHeaders = { etag: '"only-etag"' };

                const response = await call(client);

                expect(response.headers).to.deep.equal({
                    'cko-request-id': '',
                    'cko-version': '',
                    etag: '"only-etag"',
                });
            });

            it('returns empty values when no CKO headers are sent', async () => {
                responseHeaders = {};

                const response = await call(client);

                expect(response.headers).to.deep.equal({
                    'cko-request-id': '',
                    'cko-version': '',
                    etag: '',
                });
            });
        });
    }

    it('reads the headers when an axios interceptor turns them into a plain object', async () => {
        const interceptor = axios.interceptors.response.use((response) => ({
            ...response,
            headers: { ...response.headers },
        }));
        responseHeaders = { 'cko-request-id': 'req_0123456789abcdef', etag: 'W/"a1b2c3"' };

        try {
            const response = await call('axios');

            expect(response.headers).to.deep.equal({
                'cko-request-id': 'req_0123456789abcdef',
                'cko-version': '',
                etag: 'W/"a1b2c3"',
            });
        } finally {
            axios.interceptors.response.eject(interceptor);
        }
    });

    it('keeps the request id of a 3xx when an axios interceptor turns the headers into a plain object', async () => {
        const interceptor = axios.interceptors.response.use(undefined, (error) => {
            if (error.response) {
                error.response = { ...error.response, headers: { ...error.response.headers } };
            }
            return Promise.reject(error);
        });
        responseStatus = 307;
        responseHeaders = { Location: `${baseUrl}/moved`, 'cko-request-id': 'req_0123456789abcdef' };

        try {
            await call('axios');
            expect.fail('the request should fail');
        } catch (error) {
            expect(error).to.be.instanceOf(ApiError);
            expect(error.body).to.deep.equal({ status: 307, request_id: 'req_0123456789abcdef' });
        } finally {
            responseStatus = 200;
            axios.interceptors.response.eject(interceptor);
        }
    });
});
