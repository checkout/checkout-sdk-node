import Environment from './Environment';

/**
 * EnvironmentSubdomain class - handles environment URLs with subdomain support
 * Takes an Environment and applies subdomain transformation
 *
 * The subdomain is prepended to both the API host and the OAuth token host. A Private Link
 * `pl-` prefix (for example `pl-vkuhvk4v`) applies to the API host only: the token URL is
 * built from the subdomain without it.
 */
export default class EnvironmentSubdomain {
    /**
     * @param environment the base environment (sandbox or live)
     * @param subdomain the merchant-specific subdomain, optionally prefixed with `pl-` for Private Link
     * @throws ValueError if the subdomain is not a valid merchant-specific subdomain
     */
    constructor(environment: Environment, subdomain: string);
    
    environment: Environment;
    subdomain: string;
    /** API base URL, with the subdomain as given (including a Private Link `pl-` prefix). */
    checkoutApi: string;
    /** OAuth token URL. A Private Link `pl-` prefix applies to the API host only, so it is not part of this URL. */
    oAuthAuthorizationApi: string;

    /** API base URL, with the subdomain as given (including a Private Link `pl-` prefix). */
    getCheckoutApi(): string;
    /** OAuth token URL. A Private Link `pl-` prefix applies to the API host only, so it is not part of this URL. */
    getOAuthAuthorizationApi(): string;

    /**
     * Applies subdomain transformation to any given URL by prepending the subdomain to the host.
     * Throws a ValueError if the subdomain is not a valid merchant-specific subdomain.
     */
    static createUrlWithSubdomain(originalUrl: string, subdomain: string): string;

    /**
     * Validates if a subdomain string follows the required pattern.
     * Must be lowercase letters and numbers only, optionally prefixed with `pl-` for Private Link.
     */
    static isValidSubdomain(subdomain: string): boolean;

    /**
     * Creates an EnvironmentSubdomain for the sandbox environment.
     * @param subdomain the merchant-specific subdomain, optionally prefixed with `pl-` for Private Link
     * @throws ValueError if the subdomain is not a valid merchant-specific subdomain
     */
    static sandbox(subdomain: string): EnvironmentSubdomain;
    /**
     * Creates an EnvironmentSubdomain for the live environment.
     * @param subdomain the merchant-specific subdomain, optionally prefixed with `pl-` for Private Link
     * @throws ValueError if the subdomain is not a valid merchant-specific subdomain
     */
    static live(subdomain: string): EnvironmentSubdomain;
}
