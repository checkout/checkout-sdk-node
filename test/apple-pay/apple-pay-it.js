import { expect } from 'chai';
import nock from 'nock';
import Checkout from '../../src/Checkout.js';

afterEach(() => {
    nock.cleanAll();
    nock.enableNetConnect();
});

const cko = new Checkout(process.env.CHECKOUT_DEFAULT_OAUTH_CLIENT_SECRET, {
    client: process.env.CHECKOUT_DEFAULT_OAUTH_CLIENT_ID,
    scope: ['vault:apme-enrollment'],
    environment: 'sandbox',
    // The sandbox OAuth clients are not provisioned for the merchant-specific
    // subdomain, so the token request would come back invalid_client. Opting out
    // explicitly until they are.
    useLegacyDomain: true,
});

describe('Integration::Apple-Pay', () => {
    it.skip('should enroll a merchant for Apple Pay', async () => {
        const response = await cko.applePay.enroll({
            domain: 'https://example.com',
        });

        // 204 returns undefined
        expect(response).to.be.undefined;
    });
});
