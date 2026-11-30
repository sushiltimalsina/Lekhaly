"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsSchema = exports.CompleteCompanyOnboardingSchema = exports.CompanySchema = exports.ProfileSchema = exports.MicrosoftAuthCallbackSchema = exports.MicrosoftAuthStartSchema = exports.LinkedInAuthCallbackSchema = exports.LinkedInAuthStartSchema = exports.GoogleAuthCallbackSchema = exports.GoogleAuthStartSchema = exports.RegisterSchema = exports.ResetPasswordSchema = exports.ForgotPasswordSchema = exports.RefreshSchema = exports.StepUpSchema = exports.TotpVerifySchema = exports.TotpRecoveryRegeneratePasswordSchema = exports.TotpRecoveryRegenerateSchema = exports.TotpDisableSchema = exports.TotpDisablePasswordSchema = exports.TotpEnableSchema = exports.LoginTotpSchema = exports.LoginSchema = void 0;
const zod_1 = require("zod");
exports.LoginSchema = zod_1.z.object({
    companyCode: zod_1.z.string().trim().min(3).max(20).optional(),
    email: zod_1.z.string().trim().email().transform((email) => email.toLowerCase()),
    password: zod_1.z.string().min(8).max(128),
    deviceId: zod_1.z.string().uuid().optional()
});
exports.LoginTotpSchema = zod_1.z.object({
    challengeToken: zod_1.z.string().trim().min(20),
    code: zod_1.z.string().trim().regex(/^(?:[0-9]{6}|[a-fA-F0-9]{10})$/),
    deviceId: zod_1.z.string().uuid().optional(),
    rememberDevice: zod_1.z.boolean().optional()
});
exports.TotpEnableSchema = zod_1.z.object({
    code: zod_1.z.string().trim().length(6)
});
exports.TotpDisablePasswordSchema = zod_1.z.object({
    password: zod_1.z.string().min(1).max(128)
});
exports.TotpDisableSchema = zod_1.z.object({
    challengeToken: zod_1.z.string().trim().min(20),
    method: zod_1.z.enum(["authenticator", "recovery"]),
    code: zod_1.z.string().trim().regex(/^(?:[0-9]{6}|[a-fA-F0-9]{10})$/)
});
exports.TotpRecoveryRegenerateSchema = zod_1.z.object({
    challengeToken: zod_1.z.string().trim().min(20),
    code: zod_1.z.string().trim().regex(/^\d{6}$/)
});
exports.TotpRecoveryRegeneratePasswordSchema = zod_1.z.object({
    password: zod_1.z.string().min(1).max(128)
});
exports.TotpVerifySchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(6).max(10)
});
exports.StepUpSchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(6).max(10)
});
exports.RefreshSchema = zod_1.z.object({
    refreshToken: zod_1.z.string().trim().min(10)
});
exports.ForgotPasswordSchema = zod_1.z.object({
    email: zod_1.z.string().trim().email().transform((email) => email.toLowerCase())
});
exports.ResetPasswordSchema = zod_1.z.object({
    token: zod_1.z.string().trim().min(20),
    password: zod_1.z.string()
        .min(8, "Password must be at least 8 characters")
        .max(128)
        .regex(/[a-z]/, "Password must include a lowercase letter")
        .regex(/[A-Z]/, "Password must include an uppercase letter")
        .regex(/\d/, "Password must include a number")
        .regex(/[^\w\s]/, "Password must include a symbol")
});
exports.RegisterSchema = zod_1.z.object({
    companyName: zod_1.z.string().trim().min(2).max(120),
    name: zod_1.z.string().trim().min(2).max(120),
    email: zod_1.z.string().trim().email().transform((email) => email.toLowerCase()),
    password: zod_1.z.string()
        .min(8, "Password must be at least 8 characters")
        .max(128)
        .regex(/[a-z]/, "Password must include a lowercase letter")
        .regex(/[A-Z]/, "Password must include an uppercase letter")
        .regex(/\d/, "Password must include a number")
        .regex(/[^\w\s]/, "Password must include a symbol")
});
exports.GoogleAuthStartSchema = zod_1.z.object({
    intent: zod_1.z.enum(["login", "register"]),
    clientOrigin: zod_1.z.string().url().max(2048),
    deviceId: zod_1.z.string().uuid().optional()
});
exports.GoogleAuthCallbackSchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(1).optional(),
    state: zod_1.z.string().trim().min(20),
    error: zod_1.z.string().trim().max(120).optional()
});
exports.LinkedInAuthStartSchema = exports.GoogleAuthStartSchema;
exports.LinkedInAuthCallbackSchema = exports.GoogleAuthCallbackSchema;
exports.MicrosoftAuthStartSchema = exports.GoogleAuthStartSchema;
exports.MicrosoftAuthCallbackSchema = exports.GoogleAuthCallbackSchema;
exports.ProfileSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(120).optional(),
    email: zod_1.z.string().email().optional()
});
exports.CompanySchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(120).optional(),
    baseCurrency: zod_1.z.string().trim().min(3).max(3).optional(),
    timezone: zod_1.z.string().trim().min(2).max(120).optional(),
    fiscalYearStartMonth: zod_1.z.number().int().min(1).max(12).optional(),
    invoicePrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    purchasePrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    salesReturnPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    purchaseReturnPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    orderPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    quotationPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    purchaseOrderPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    receiptPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    paymentPrefix: zod_1.z.string().trim().min(1).max(10).optional(),
    journalPrefix: zod_1.z.string().trim().min(0).max(10).optional(),
    invoiceSuffix: zod_1.z.string().trim().max(10).optional(),
    purchaseSuffix: zod_1.z.string().trim().max(10).optional(),
    salesReturnSuffix: zod_1.z.string().trim().max(10).optional(),
    purchaseReturnSuffix: zod_1.z.string().trim().max(10).optional(),
    orderSuffix: zod_1.z.string().trim().max(10).optional(),
    quotationSuffix: zod_1.z.string().trim().max(10).optional(),
    purchaseOrderSuffix: zod_1.z.string().trim().max(10).optional(),
    receiptSuffix: zod_1.z.string().trim().max(10).optional(),
    paymentSuffix: zod_1.z.string().trim().max(10).optional(),
    journalSuffix: zod_1.z.string().trim().max(10).optional(),
    nextInvoiceNumber: zod_1.z.number().int().min(1).optional(),
    nextPurchaseNumber: zod_1.z.number().int().min(1).optional(),
    nextSalesReturnNumber: zod_1.z.number().int().min(1).optional(),
    nextPurchaseReturnNumber: zod_1.z.number().int().min(1).optional(),
    nextOrderNumber: zod_1.z.number().int().min(1).optional(),
    nextQuotationNumber: zod_1.z.number().int().min(1).optional(),
    nextPurchaseOrderNumber: zod_1.z.number().int().min(1).optional(),
    nextReceiptNumber: zod_1.z.number().int().min(1).optional(),
    nextPaymentNumber: zod_1.z.number().int().min(1).optional(),
    nextJournalNumber: zod_1.z.number().int().min(1).optional(),
    lockDate: zod_1.z.string().datetime().nullable().optional(),
    creditLimitAmount: zod_1.z.number().min(0).optional(),
    printLogo: zod_1.z.boolean().optional(),
    address: zod_1.z.string().trim().max(500).nullish(),
    phone: zod_1.z.string().trim().max(50).nullish(),
    mobileNumber: zod_1.z.string().trim().max(50).nullish(),
    email: zod_1.z.string().email().nullish(),
    ownerName: zod_1.z.string().trim().max(120).nullish(),
    panVatNumber: zod_1.z.string().trim().max(50).nullish(),
    companyRegistrationNumber: zod_1.z.string().trim().max(100).nullish(),
    localRegistrationNumber: zod_1.z.string().trim().max(100).nullish(),
    dftqcNumber: zod_1.z.string().trim().max(100).nullish(),
    tole: zod_1.z.string().trim().max(200).nullish(),
    province: zod_1.z.string().trim().max(100).nullish(),
    district: zod_1.z.string().trim().max(100).nullish(),
    localLevel: zod_1.z.string().trim().max(150).nullish(),
    ward: zod_1.z.number().int().min(1).max(99).nullish(),
    panVat: zod_1.z.string().trim().max(100).optional(),
});
exports.CompleteCompanyOnboardingSchema = exports.CompanySchema.extend({
    fiscalYearStartMonth: zod_1.z.number().int().min(1).max(12),
    fiscalYearStartDateBs: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
exports.NotificationsSchema = zod_1.z.object({
    emailAlerts: zod_1.z.boolean().optional(),
    reportAlerts: zod_1.z.boolean().optional(),
    securityAlerts: zod_1.z.boolean().optional()
});
//# sourceMappingURL=auth.schemas.js.map