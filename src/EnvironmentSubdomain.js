/**
 * EnvironmentSubdomain class - handles environment URLs with subdomain support
 * Similar to Java SDK EnvironmentSubdomain class
 * Takes an Environment and applies subdomain transformation
 *
 * The subdomain is prepended to both the API host and the OAuth token host. A Private Link
 * `pl-` prefix (for example `pl-vkuhvk4v`) applies to the API host only: the token URL is
 * built from the subdomain without it, because Private Link covers only the API host.
 */

import Environment from './Environment.js';
import { ValueError } from './services/errors.js';

const PRIVATE_LINK_PREFIX = 'pl-';

// Lowercase letters and digits, optionally prefixed with PRIVATE_LINK_PREFIX for Private Link.
// The prefix holds no regex metacharacters (a hyphen is literal outside a character class).
const SUBDOMAIN_PATTERN = new RegExp(`^(?:${PRIVATE_LINK_PREFIX})?[a-z0-9]+$`);

/**
 * Removes a leading Private Link pl- prefix. Called only with a subdomain that has already
 * been validated.
 *
 * @param {string} subdomain - a valid subdomain, as given
 * @return {string} the subdomain without a leading pl- prefix
 */
function withoutPrivateLinkPrefix(subdomain) {
    return subdomain.startsWith(PRIVATE_LINK_PREFIX)
        ? subdomain.slice(PRIVATE_LINK_PREFIX.length)
        : subdomain;
}

export default class EnvironmentSubdomain {
    /**
     * @param {Environment} environment - the base environment (sandbox or live)
     * @param {string} subdomain - the merchant-specific subdomain, optionally prefixed with pl-
     * for Private Link
     * @throws {ValueError} if the subdomain is not a valid merchant-specific subdomain
     */
    constructor(environment, subdomain) {
        this.environment = environment;
        this.subdomain = subdomain;
        
        // Apply subdomain transformation to both URLs. The API URL keeps the subdomain as given
        // (validated first); the token URL drops a Private Link pl- prefix.
        this.checkoutApi = EnvironmentSubdomain.createUrlWithSubdomain(environment.getCheckoutApi(), subdomain);
        this.oAuthAuthorizationApi = EnvironmentSubdomain.createUrlWithSubdomain(
            environment.getOAuthAuthorizationApi(),
            withoutPrivateLinkPrefix(subdomain)
        );
    }

    /**
     * @return {string} the API base URL, with the subdomain as given (including a Private Link pl- prefix)
     */
    getCheckoutApi() {
        return this.checkoutApi;
    }

    /**
     * @return {string} the OAuth token URL. A Private Link pl- prefix applies to the API host
     * only, so it is not part of this URL.
     */
    getOAuthAuthorizationApi() {
        return this.oAuthAuthorizationApi;
    }

    /**
     * Applies subdomain transformation to any given URL by prepending the subdomain to the host.
     *
     * @param {string} originalUrl - the original URL to transform
     * @param {string} subdomain - the subdomain to prepend
     * @return {string} the transformed URL with subdomain
     * @throws {ValueError} if the subdomain is not a valid merchant-specific subdomain
     */
    static createUrlWithSubdomain(originalUrl, subdomain) {
        if (!EnvironmentSubdomain.isValidSubdomain(subdomain)) {
            throw new ValueError(
                'invalid environment subdomain - provide your merchant-specific subdomain, ' +
                    'typically your client ID excluding the cli_ prefix, see ' +
                    'https://api-reference.checkout.com/#section/Base-URLs'
            );
        }

        const url = new URL(originalUrl);
        const newHost = subdomain + '.' + url.host;
        url.host = newHost;
        const result = url.toString().trim();
        // Only remove trailing slash if the URL ends with just a slash
        return result.endsWith('/') ? result.slice(0, -1) : result;
    }

    /**
     * Validates if a subdomain string follows the required pattern.
     * Must be lowercase letters and numbers only, optionally prefixed with pl- for Private Link.
     *
     * @param {string} subdomain - the subdomain to validate
     * @return {boolean} true if valid, false otherwise
     */
    static isValidSubdomain(subdomain) {
        if (!subdomain || typeof subdomain !== 'string') {
            return false;
        }
        return SUBDOMAIN_PATTERN.test(subdomain);
    }

    /**
     * Creates an EnvironmentSubdomain for the sandbox environment.
     *
     * @param {string} subdomain - the merchant-specific subdomain, optionally prefixed with pl-
     * for Private Link
     * @return {EnvironmentSubdomain} the sandbox environment with the subdomain applied
     * @throws {ValueError} if the subdomain is not a valid merchant-specific subdomain
     */
    static sandbox(subdomain) {
        return new EnvironmentSubdomain(Environment.sandbox(), subdomain);
    }

    /**
     * Creates an EnvironmentSubdomain for the live environment.
     *
     * @param {string} subdomain - the merchant-specific subdomain, optionally prefixed with pl-
     * for Private Link
     * @return {EnvironmentSubdomain} the live environment with the subdomain applied
     * @throws {ValueError} if the subdomain is not a valid merchant-specific subdomain
     */
    static live(subdomain) {
        return new EnvironmentSubdomain(Environment.live(), subdomain);
    }
}