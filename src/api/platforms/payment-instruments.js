import { determineError } from '../../services/errors.js';
import { get, patch, post } from '../../services/http.js';
import { buildQueryParams, encodePathSegment } from '../../services/utils.js';

// Path segments appended to the API base (config.host).
const ACCOUNTS_PATH = 'accounts';
const ENTITIES_PATH = 'entities';
const INSTRUMENTS_PATH = 'instruments';
const PAYMENT_INSTRUMENTS_PATH = 'payment-instruments';

/**
 * Payment instruments for sub-entities (payouts).
 *
 * @export
 * @class PaymentInstruments
 */
export default class PaymentInstruments {
    constructor(config) {
        this.config = config;
    }

    /**
     * Retrieve the details of a specific payment instrument used for sub-entity payouts.
     *
     * @param {string} entityId The sub-entity's ID.
     * @param {string} id The payment instrument's ID.
     * @return {Promise<Object>} A promise to the Platforms response.
     * @throws {ValueError} If entityId or id is undefined, null, empty, "." or "..", or contains
     * "/", "\", an ASCII control character or an unpaired surrogate.
     */
    async getPaymentInstrumentDetails(entityId, id) {
        try {
            const response = await get(
                this.config.httpClient,
                `${this.config.host}/${ACCOUNTS_PATH}/${ENTITIES_PATH}/${encodePathSegment(entityId, 'entityId')}/${PAYMENT_INSTRUMENTS_PATH}/${encodePathSegment(id, 'id')}`,
                this.config,
                this.config.sk
            );
            return await response.json;
        } catch (err) {
            throw await determineError(err);
        }
    }

    /**
     * Update a payment instrument's details
     * (PATCH /accounts/entities/{entityId}/payment-instruments/{id}).
     *
     * The API reads the ETag only from the If-Match HTTP header: without it the update fails with
     * 428 Precondition Required, and with a stale one with 412 Precondition Failed. Pass the ETag
     * from the ETag header of the GET in ifMatch. The body is sent as it is, as JSON; none of its
     * keys is sent as an HTTP header.
     *  - body.label: [Optional] string, 1 to 50 characters. A reference that you can use to identify
     *    the payment instrument.
     *  - body.default: [Optional] boolean. Deprecated by the API: for scheduled payouts the first
     *    payment instrument created for a currency is used; to change it, update the payout
     *    schedule.
     *
     * @param {string} entityId Sub-entity id.
     * @param {string} id Payment instrument's id.
     * @param {Object} body The update, as described above.
     * @param {string} ifMatch The ETag of the payment instrument (e.g. Y3Y9MCZydj0w), sent as the
     *   If-Match header; [Required] by the API. Not sent when undefined or null.
     * @return {Promise<Object>} A promise to the Platforms response: the instrument id and _links.
     * @throws {ValueError} If entityId or id is undefined, null, empty, "." or "..", or contains
     * "/", "\", an ASCII control character or an unpaired surrogate.
     */
    async updatePaymentInstrumentDetails(entityId, id, body, ifMatch) {
        try {
            const config =
                ifMatch === undefined || ifMatch === null
                    ? this.config
                    : { ...this.config, headers: { ...(this.config.headers || {}), 'If-Match': ifMatch } };

            const response = await patch(
                this.config.httpClient,
                `${this.config.host}/${ACCOUNTS_PATH}/${ENTITIES_PATH}/${encodePathSegment(entityId, 'entityId')}/${PAYMENT_INSTRUMENTS_PATH}/${encodePathSegment(id, 'id')}`,
                config,
                this.config.sk,
                body
            );
            return await response.json;
        } catch (err) {
            throw await determineError(err);
        }
    }

    /**
     * Create a payment instrument for a sub-entity.
     *
     * @deprecated Use the payment instrument operations at /payment-instruments instead.
     * @param {string} id Sub-entity id.
     * @param {Object} body Platforms request body.
     * @return {Promise<Object>} A promise to the Platforms response.
     * @throws {ValueError} If id is undefined, null, empty, "." or "..", or contains "/", "\", an
     * ASCII control character or an unpaired surrogate.
     */
    async createPaymentInstrument(id, body) {
        try {
            const response = await post(
                this.config.httpClient,
                `${this.config.host}/${ACCOUNTS_PATH}/${ENTITIES_PATH}/${encodePathSegment(id, 'id')}/${INSTRUMENTS_PATH}`,
                this.config,
                this.config.sk,
                body
            );
            return await response.json;
        } catch (err) {
            throw await determineError(err);
        }
    }

    /**
     * Add a payment instrument to a sub-entity.
     *
     * Request body (swagger PlatformsPaymentInstrumentCreate, 2026-08-05),
     * all fields required:
     *  - type - the type of instrument, for example `bank_account`.
     *  - label - a reference that you can use to identify the payment
     *    instrument.
     *  - currency - the three-letter ISO currency code of the account's
     *    currency.
     *  - instrument_details - details of the payment instrument being
     *    created.
     *
     * @param {string} id Sub-entity id.
     * @param {Object} body Platforms request body.
     * @return {Promise<Object>} A promise to the Platforms response.
     * @throws {ValueError} If id is undefined, null, empty, "." or "..", or contains "/", "\", an
     * ASCII control character or an unpaired surrogate.
     */
    async addPaymentInstrument(id, body) {
        try {
            const response = await post(
                this.config.httpClient,
                `${this.config.host}/${ACCOUNTS_PATH}/${ENTITIES_PATH}/${encodePathSegment(id, 'id')}/${PAYMENT_INSTRUMENTS_PATH}`,
                this.config,
                this.config.sk,
                body
            );
            return await response.json;
        } catch (err) {
            throw await determineError(err);
        }
    }

    /**
     * Fetch all payment instruments for a sub-entity, optionally filtered by status.
     *
     * @param {string} id The sub-entity's ID.
     * @param {string} [status] The status of your sub-entity's payment instrument.
     * @return {Promise<Object>} A promise to the Platforms response.
     * @throws {ValueError} If id is undefined, null, empty, "." or "..", or contains "/", "\", an
     * ASCII control character or an unpaired surrogate.
     */
    async queryPaymentInstruments(id, status) {
        try {
            const url = buildQueryParams(
                `${this.config.host}/${ACCOUNTS_PATH}/${ENTITIES_PATH}/${encodePathSegment(id, 'id')}/${PAYMENT_INSTRUMENTS_PATH}`,
                status ? { status } : undefined
            );
            const response = await get(this.config.httpClient, url, this.config, this.config.sk);
            return await response.json;
        } catch (err) {
            throw await determineError(err);
        }
    }
}
