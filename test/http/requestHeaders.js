import { Checkout } from '../../src/index.js';
import { ApiError } from '../../src/services/errors.js';
import { AXIOS_HEADER_GROUPS } from '../../src/services/http.js';
import { expect } from 'chai';
import nock from 'nock';
import { AxiosHeaders } from 'axios';
import methodList from 'axios/unsafe/core/methodList.js';
import vm from 'vm';

const SK = 'sk_test_0b9b5db6-f223-49d0-b68f-f6643dd4f808';
const API = 'https://123456789.api.sandbox.checkout.com';
const ACCESS = 'https://123456789.access.sandbox.checkout.com';
const ENTITY = 'ent_wxglze3wwywujg4nna5fb7ldli';
const INSTRUMENT = 'ppi_qn4nis4k3ykpzzu7cvtuvhqqga';
const INSTRUMENT_PATH = `/accounts/entities/${ENTITY}/payment-instruments/${INSTRUMENT}`;

const payment = (extra) => ({
    source: { type: 'token', token: 'tok_pmjyslgaam4uzmvaiwqyhovvsy' },
    amount: 100,
    currency: 'USD',
    ...extra,
});

// Records the headers and the body of the next request to `path`.
const capture = (method, path, reply = { id: 'pay_1' }) => {
    const seen = {};
    nock(API)
        .intercept(path, method)
        .reply(function (_uri, body) {
            seen.headers = this.req.headers;
            seen.body = body;
            return [200, reply];
        });
    return seen;
};

const capturePayment = () => capture('POST', '/payments');
const capturePatch = () => capture('PATCH', INSTRUMENT_PATH, { id: INSTRUMENT });

['fetch', 'axios'].forEach((httpClient) => {
    const clientOptions = httpClient === 'axios' ? { httpClient: 'axios' } : {};
    const client = (options = {}) => new Checkout(SK, { subdomain: '123456789', ...clientOptions, ...options });

    describe(`Request headers (${httpClient})`, () => {
        afterEach(() => nock.cleanAll());

        it('sends the SDK and configured headers only, for a body with a headers field', async () => {
            const seen = capturePayment();

            await client().payments.request(
                payment({ headers: { Authorization: 'Bearer other', 'X-Test': 'value' } })
            );

            expect(seen.headers.authorization).to.equal(SK);
            expect(seen.headers).to.not.have.property('x-test');
        });

        ['authorization', 'AUTHORIZATION', 'aUtHoRiZaTiOn'].forEach((name, index) => {
            it(`sends the SDK Authorization for a body headers key in any case (${index + 1})`, async () => {
                const seen = capturePayment();

                await client().payments.request(payment({ headers: { [name]: 'Bearer other' } }));

                expect(seen.headers.authorization).to.equal(SK);
            });
        });

        it('sends the SDK Content-Type and Cko-Idempotency-Key whatever the body holds', async () => {
            const seen = capturePayment();

            await client().payments.request(
                payment({ headers: { 'content-type': 'text/plain', 'cko-idempotency-key': 'other' } }),
                'idem-1'
            );

            expect(seen.headers['content-type']).to.equal('application/json');
            expect(seen.headers['cko-idempotency-key']).to.equal('idem-1');
        });

        it('still sends the body whole, headers object included, as JSON', async () => {
            const seen = capturePayment();

            await client().payments.request(payment({ reference: 'ORD-1', headers: { 'X-Test': 'value' } }));

            expect(seen.body.reference).to.equal('ORD-1');
            expect(seen.body.headers).to.deep.equal({ 'X-Test': 'value' });
        });

        [
            { 'X-Test': 'v\r\nX-Other: value' },
            'ab',
            ['a', 'b'],
        ].forEach((headers, index) => {
            it(`sends the request with the SDK headers only for any body headers field (${index + 1})`, async () => {
                const seen = capturePayment();

                await client().payments.request(payment({ headers }));

                expect(seen.headers.authorization).to.equal(SK);
                expect(Object.keys(seen.headers).filter((name) => /^(x-test|x-other|0|1)$/.test(name))).to.deep.equal([]);
            });
        });
    });

    describe(`SDK and configured headers (${httpClient})`, () => {
        afterEach(() => nock.cleanAll());

        it('sends one Authorization, Content-Type and Cko-Idempotency-Key, the SDK values', async () => {
            const seen = capturePayment();

            await client({
                headers: {
                    authorization: 'Bearer configured',
                    'CONTENT-TYPE': 'text/plain',
                    'cko-idempotency-key': 'configured',
                    'x-merchant': 'kept',
                },
            }).payments.request(payment(), 'idem-2');

            expect(seen.headers.authorization).to.equal(SK);
            expect(seen.headers['content-type']).to.equal('application/json');
            expect(seen.headers['cko-idempotency-key']).to.equal('idem-2');
            expect(seen.headers['x-merchant']).to.equal('kept');
        });

        [' Authorization', 'Authorization\t', 'Authorization\u00a0'].forEach((name, index) => {
            it(`sends the SDK Authorization and Cko-Idempotency-Key for configured names written differently (${index + 1})`, async () => {
                const seen = capturePayment();

                await client({
                    headers: { [name]: 'Bearer configured', [name.replace('Authorization', 'Cko-Idempotency-Key')]: 'configured' },
                }).payments.request(payment(), 'idem-3');

                expect(seen.headers.authorization).to.equal(SK);
                expect(seen.headers['cko-idempotency-key']).to.equal('idem-3');
            });
        });

        [
            () => ({ common: { ' Authorization': 'Bearer configured' }, post: { 'Cko-Idempotency-Key ': 'configured' } }),
            () => ({ common: { Authorization: false, 'Content-Type': false, 'Cko-Idempotency-Key': false } }),
            () => ({ common: new AxiosHeaders({ Authorization: false, 'Content-Type': false, 'Cko-Idempotency-Key': false }) }),
            () =>
                vm.runInNewContext(
                    "({ common: { Authorization: false, 'Content-Type': false }, post: { 'Cko-Idempotency-Key': false } })"
                ),
            () => ({ Common: { Authorization: false, 'Content-Type': false }, POST: { 'Cko-Idempotency-Key': false } }),
            () => {
                class Group extends AxiosHeaders {
                    get [Symbol.toStringTag]() {
                        return 'Group';
                    }
                }
                return { Post: new Group({ Authorization: false, 'Content-Type': false, 'Cko-Idempotency-Key': false }) };
            },
            () => {
                let reads = 0;
                return {
                    common: new Proxy(
                        { Authorization: false, 'Content-Type': false, 'Cko-Idempotency-Key': false },
                        { getPrototypeOf: () => (reads++ === 0 ? Array.prototype : Object.prototype) }
                    ),
                };
            },
        ].forEach((headers, index) => {
            it(`sends the SDK Authorization, Content-Type and Cko-Idempotency-Key for configured header groups (${index + 1})`, async () => {
                const seen = capturePayment();

                await client({ headers: headers() }).payments.request(payment(), 'idem-4');

                expect(seen.headers.authorization).to.equal(SK);
                expect(seen.headers['content-type']).to.equal('application/json');
                expect(seen.headers['cko-idempotency-key']).to.equal('idem-4');
            });
        });

        it('keeps a configured header group without the SDK headers unchanged', async () => {
            const seen = capturePayment();
            const headers = { common: { 'X-Group': 'kept', authorization: 'Bearer configured' } };

            await client({ headers }).payments.request(payment());

            expect(seen.headers.authorization).to.equal(SK);
            expect(headers.common).to.deep.equal({ 'X-Group': 'kept', authorization: 'Bearer configured' });
        });

        it('keeps a configured Cko-Idempotency-Key when no idempotency key is passed', async () => {
            const seen = capturePayment();

            await client({ headers: { 'cko-idempotency-key': 'configured' } }).payments.request(payment());

            expect(seen.headers['cko-idempotency-key']).to.equal('configured');
        });

        it('sends the multipart content type of a file upload whatever the configured Content-Type', async () => {
            const seen = capture('POST', '/files', { id: 'file_1' });

            await client({ headers: { 'Content-Type': 'application/json' } }).files.upload({
                file: 'https://example.com/evidence.pdf',
                purpose: 'dispute_evidence',
            });

            expect(seen.headers['content-type']).to.match(/^multipart\/form-data; boundary=[-\w]+$/);
        });

        it('sends text/csv for a CSV download whatever the configured Content-Type', async () => {
            let contentType;
            nock(API)
                .get('/reporting/statements/stm_1/payments/download')
                .reply(function () {
                    contentType = this.req.headers['content-type'];
                    return [200, 'a,b\n1,2\n', { 'Content-Type': 'text/csv' }];
                });

            await client({ headers: { 'content-type': 'application/json' } }).reconciliation.getStatementCsv('stm_1');

            expect(contentType).to.equal('text/csv');
        });

        it('sends the OAuth token as Authorization whatever the configured authorization', async () => {
            nock(ACCESS).post('/connect/token').reply(201, {
                access_token: '1234',
                expires_in: 3600,
                token_type: 'Bearer',
                scope: 'gateway',
            });
            const seen = capturePayment();

            await new Checkout('client_secret_value', {
                client: 'ack_vvzhoai466su3j3vbxb47ts5oe',
                scope: ['gateway'],
                environment: 'sandbox',
                subdomain: '123456789',
                headers: { AUTHORIZATION: 'Bearer configured' },
                ...clientOptions,
            }).payments.request(payment());

            expect(seen.headers.authorization).to.equal('Bearer 1234');
        });
    });

    describe(`Payment instrument update If-Match (${httpClient})`, () => {
        afterEach(() => nock.cleanAll());

        const update = (body, ifMatch) =>
            client().platforms.updatePaymentInstrumentDetails(ENTITY, INSTRUMENT, body, ifMatch);

        it('sends the ifMatch parameter as the If-Match header', async () => {
            const seen = capturePatch();

            await update({ label: 'Renamed account' }, '"Y3Y9MCZydj0w"');

            expect(seen.headers['if-match']).to.equal('"Y3Y9MCZydj0w"');
            expect(seen.body).to.deep.equal({ label: 'Renamed account' });
        });

        it('sends the ifMatch parameter as the only If-Match header whatever the configured if-match', async () => {
            const seen = capturePatch();

            await client({ headers: { 'if-match': '"stale"' } }).platforms.updatePaymentInstrumentDetails(
                ENTITY,
                INSTRUMENT,
                { label: 'Renamed account' },
                '"Y3Y9MCZydj0w"'
            );

            expect(seen.headers['if-match']).to.equal('"Y3Y9MCZydj0w"');
        });

        it('sends body.headers only inside the body, not as the If-Match header', async () => {
            const seen = capturePatch();
            const body = { label: 'Renamed account', headers: { 'if-match': '"Y3Y9MCZydj0w"' } };

            await warningsDuring(() => update(body));

            expect(seen.headers).to.not.have.property('if-match');
            expect(seen.body).to.deep.equal(body);
        });

        const warningsDuring = async (action) => {
            const warnings = [];
            const original = process.emitWarning;
            process.emitWarning = (warning) => warnings.push(String(warning));
            try {
                await action();
            } finally {
                process.emitWarning = original;
            }
            return warnings;
        };

        [undefined, null].forEach((ifMatch) => {
            it(`warns once and sends no If-Match when ifMatch is ${ifMatch} and body.headers holds an if-match`, async () => {
                const seen = capturePatch();
                const body = { label: 'Renamed account', headers: { 'If-Match': '"Y3Y9MCZydj0w"' } };

                const warnings = await warningsDuring(() => update(body, ifMatch));

                expect(warnings).to.have.lengthOf(1);
                expect(warnings[0]).to.include('ifMatch');
                expect(warnings[0]).to.not.include('Y3Y9MCZydj0w');
                expect(seen.headers).to.not.have.property('if-match');
                expect(seen.body).to.deep.equal(body);
            });
        });

        [
            [{ label: 'Renamed account' }, undefined],
            [{ label: 'Renamed account', headers: { 'X-Other': 'value' } }, undefined],
            [{ label: 'Renamed account', headers: 'if-match' }, undefined],
            [{ label: 'Renamed account', headers: { 'if-match': '"Y3Y9MCZydj0w"' } }, '"Y3Y9MCZydj0w"'],
        ].forEach(([body, ifMatch], index) => {
            it(`does not warn without an if-match in body.headers or with ifMatch given (${index + 1})`, async () => {
                capturePatch();

                const warnings = await warningsDuring(() => update(body, ifMatch));

                expect(warnings).to.deep.equal([]);
            });
        });

        [undefined, null].forEach((ifMatch) => {
            it(`sends no If-Match when ifMatch is ${ifMatch}`, async () => {
                const seen = capturePatch();

                await update({ label: 'Renamed account' }, ifMatch);

                expect(seen.headers).to.not.have.property('if-match');
            });
        });

        ['a\r\nX-Other: value', 'a\nX-Other: value', 'a\u0000b', 'a\u007fb', '\u200b', 'a\u202eb', 'a\u2028b', '\uff21'].forEach(
            (ifMatch, index) => {
                const outcome = httpClient === 'fetch' ? 'fails with an ApiError' : 'adds no other header';
                it(`${outcome} for an ifMatch that is not a valid header value (${index + 1})`, async () => {
                    const seen = capturePatch();

                    if (httpClient === 'fetch') {
                        let error;
                        try {
                            await update({ label: 'Renamed account' }, ifMatch);
                        } catch (e) {
                            error = e;
                        }
                        expect(error).to.be.instanceOf(ApiError);
                        expect(seen).to.deep.equal({});
                        expect(JSON.stringify({ message: error.message, body: error.body })).to.not.include(SK);
                    } else {
                        // axios drops the characters it cannot send; no other header is added.
                        await update({ label: 'Renamed account' }, ifMatch);
                        expect(seen.headers).to.not.have.property('x-other');
                        expect(seen.headers.authorization).to.equal(SK);
                    }
                });
            }
        );

        it('requests one OAuth token for two updates', async () => {
            nock(ACCESS).post('/connect/token').once().reply(201, {
                access_token: '1234',
                expires_in: 3600,
                token_type: 'Bearer',
                scope: 'accounts',
            });
            const first = capturePatch();
            const second = capturePatch();
            const cko = new Checkout('client_secret_value', {
                client: 'ack_vvzhoai466su3j3vbxb47ts5oe',
                scope: ['accounts'],
                environment: 'sandbox',
                subdomain: '123456789',
                ...clientOptions,
            });

            await cko.platforms.updatePaymentInstrumentDetails(ENTITY, INSTRUMENT, { label: 'One' }, '"e1"');
            await cko.platforms.updatePaymentInstrumentDetails(ENTITY, INSTRUMENT, { label: 'Two' }, '"e2"');

            expect([first.headers.authorization, second.headers.authorization]).to.deep.equal(['Bearer 1234', 'Bearer 1234']);
            expect([first.headers['if-match'], second.headers['if-match']]).to.deep.equal(['"e1"', '"e2"']);
            expect(nock.isDone()).to.equal(true);
        });
    });
});

describe('axios header groups', () => {
    it('covers every axios method header group and common', () => {
        expect(AXIOS_HEADER_GROUPS).to.include.members([...methodList, 'common']);
    });
});
