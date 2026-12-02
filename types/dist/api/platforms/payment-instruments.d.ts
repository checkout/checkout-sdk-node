import {config} from '../../Checkout';

/** PATCH body (PlatformsPaymentInstrumentUpdate), sent as it is as JSON; the ETag goes in ifMatch. */
export type UpdatePaymentInstrumentRequest = {
    /** [Optional] A reference that you can use to identify the payment instrument; 1 to 50 characters. */
    label?: string;
    /**
     * [Optional] Whether the payment instrument should be set as the default payout destination.
     * @deprecated Deprecated by the API: for scheduled payouts the first payment instrument created
     * for a currency is used; to change it, update the payout schedule.
     */
    default?: boolean;
    [key: string]: any;
};

export default class PaymentInstruments {
    constructor(config: config);

    getPaymentInstrumentDetails: (entityId: string, id: string) => Promise<Object>;
    /** @param ifMatch The ETag from the GET, sent as the If-Match header; the API answers 428 without it and 412 when it does not match; not sent when undefined or null. */
    updatePaymentInstrumentDetails: (entityId: string, id: string, body: UpdatePaymentInstrumentRequest | Object, ifMatch: string) => Promise<Object>;
    createPaymentInstrument: (id: string, body: Object) => Promise<Object>;
    addPaymentInstrument: (id: string, body: Object) => Promise<Object>;
    queryPaymentInstruments: (id: string, status?: string) => Promise<Object>;
}
