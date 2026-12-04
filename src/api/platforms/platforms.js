import Subentity from './subentity.js';
import PlatformFiles from './files.js';
import PaymentInstruments from './payment-instruments.js';
import PayoutSchedules from './payout-schedules.js';
import ReserveRules from './reserve-rules.js';
import EntityRequirements from './entity-requirements.js';

/**
 * Class dealing with the Platforms API (tag "Platforms" in swagger-spec.json).
 * Operations use paths under /accounts/entities; see API Reference and swagger-spec.json.
 *
 * Submodules: subentity, files, paymentInstruments, payoutSchedules, reserveRules.
 *
 * @export
 * @class Platforms
 */
export default class Platforms {
    constructor(config) {
        this.config = config;
        this.subentity = new Subentity(config);
        this.files = new PlatformFiles(config);
        this.paymentInstruments = new PaymentInstruments(config);
        this.payoutSchedules = new PayoutSchedules(config);
        this.reserveRules = new ReserveRules(config);
        this.entityRequirements = new EntityRequirements(config);
    }

    // ——— Files (backwards compatibility) ———
    /** Upload a file for onboarding (POST /files, Files host). See PlatformFiles.uploadFile. */
    async uploadFile(purpose, path) {
        return this.files.uploadFile(purpose, path);
    }

    /** Generate a sub-entity file upload link. See PlatformFiles.uploadAFile. */
    async uploadAFile(entityId, body) {
        return this.files.uploadAFile(entityId, body);
    }

    /** Retrieve a sub-entity file. See PlatformFiles.retrieveAFile. */
    async retrieveAFile(entityId, fileId) {
        return this.files.retrieveAFile(entityId, fileId);
    }

    // ——— Sub-entity (backwards compatibility) ———
    /** Onboard a sub-entity, including both documents objects. See Subentity.onboardSubEntity. */
    async onboardSubEntity(body, schemaVersion) {
        return this.subentity.onboardSubEntity(body, schemaVersion);
    }

    /** Retrieve a sub-entity and its full details. See Subentity.getSubEntityDetails. */
    async getSubEntityDetails(id, schemaVersion) {
        return this.subentity.getSubEntityDetails(id, schemaVersion);
    }

    /** Update a sub-entity. See Subentity.updateSubEntityDetails. */
    async updateSubEntityDetails(id, body, schemaVersion) {
        return this.subentity.updateSubEntityDetails(id, body, schemaVersion);
    }

    async getSubEntityMembers(entityId) {
        return this.subentity.getSubEntityMembers(entityId);
    }

    async reinviteSubEntityMember(entityId, userId, body) {
        return this.subentity.reinviteSubEntityMember(entityId, userId, body);
    }

    // ——— Payment instruments (backwards compatibility) ———
    async getPaymentInstrumentDetails(entityId, id) {
        return this.paymentInstruments.getPaymentInstrumentDetails(entityId, id);
    }

    /** Update a payment instrument's details, with its ETag in ifMatch. See PaymentInstruments.updatePaymentInstrumentDetails. */
    async updatePaymentInstrumentDetails(entityId, id, body, ifMatch) {
        return this.paymentInstruments.updatePaymentInstrumentDetails(entityId, id, body, ifMatch);
    }

    async createPaymentInstrument(id, body) {
        return this.paymentInstruments.createPaymentInstrument(id, body);
    }

    async addPaymentInstrument(id, body) {
        return this.paymentInstruments.addPaymentInstrument(id, body);
    }

    async queryPaymentInstruments(id, status) {
        return this.paymentInstruments.queryPaymentInstruments(id, status);
    }

    // ——— Payout schedules (backwards compatibility) ———
    async retrieveSubEntityPayoutSchedule(id) {
        return this.payoutSchedules.retrieveSubEntityPayoutSchedule(id);
    }

    async updateSubEntityPayoutSchedule(id, body) {
        return this.payoutSchedules.updateSubEntityPayoutSchedule(id, body);
    }

    // ——— Reserve rules (backwards compatibility) ———
    async getReserveRuleDetails(entityId, id) {
        return this.reserveRules.getReserveRuleDetails(entityId, id);
    }

    async updateReserveRule(entityId, id, body, ifMatch) {
        return this.reserveRules.updateReserveRule(entityId, id, body, ifMatch);
    }

    async addReserveRule(id, body) {
        return this.reserveRules.addReserveRule(id, body);
    }

    async queryReserveRules(id) {
        return this.reserveRules.queryReserveRules(id);
    }

    // ——— Entity requirements (backwards compatibility) ———
    async getEntityRequirements(entityId, schemaVersion) {
        return this.entityRequirements.getEntityRequirements(entityId, schemaVersion);
    }

    async getEntityRequirementDetails(entityId, requirementId) {
        return this.entityRequirements.getEntityRequirementDetails(entityId, requirementId);
    }

    async updateEntityRequirement(entityId, requirementId, body) {
        return this.entityRequirements.updateEntityRequirement(entityId, requirementId, body);
    }
}
