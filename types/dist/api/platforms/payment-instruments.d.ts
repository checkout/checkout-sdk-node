import {config} from '../../Checkout';

/** PATCH body (PlatformsPaymentInstrumentUpdate), sent as it is as JSON; the ETag goes in ifMatch. */
export type UpdatePaymentInstrumentRequest = {
    /** A reference that you can use to identify the payment instrument. [Optional] max 50 characters, min 1 characters. */
    label?: string;
    /**
     * Whether the payment instrument should be set as the default payout destination. [Optional]
     * @deprecated Deprecated by the API: for ad-hoc payouts the payment instrument is given in the
     * payout request; for scheduled payouts the first payment instrument created for a currency is
     * used; to change it, update the payout schedule.
     */
    default?: boolean;
    [key: string]: any;
};

export default class PaymentInstruments {
    constructor(config: config);

    getPaymentInstrumentDetails: (entityId: string, id: string) => Promise<Object>;
    /** @param ifMatch The ETag from the GET, sent as the If-Match header; [Required] by the API, which answers 428 without it and 412 when it does not match. */
    updatePaymentInstrumentDetails: (entityId: string, id: string, body: UpdatePaymentInstrumentRequest | Object, ifMatch: string) => Promise<Object>;
    createPaymentInstrument: (id: string, body: Object) => Promise<Object>;
    addPaymentInstrument: (id: string, body: Object) => Promise<Object>;
    queryPaymentInstruments: (id: string, status?: string) => Promise<Object>;
}
