import { z } from "zod";
export declare const LoginSchema: z.ZodObject<{
    companyCode: z.ZodOptional<z.ZodString>;
    email: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
    password: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const LoginTotpSchema: z.ZodObject<{
    challengeToken: z.ZodString;
    code: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
    rememberDevice: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const TotpEnableSchema: z.ZodObject<{
    code: z.ZodString;
}, z.core.$strip>;
export declare const TotpDisablePasswordSchema: z.ZodObject<{
    password: z.ZodString;
}, z.core.$strip>;
export declare const TotpDisableSchema: z.ZodObject<{
    challengeToken: z.ZodString;
    method: z.ZodEnum<{
        authenticator: "authenticator";
        recovery: "recovery";
    }>;
    code: z.ZodString;
}, z.core.$strip>;
export declare const TotpRecoveryRegenerateSchema: z.ZodObject<{
    challengeToken: z.ZodString;
    code: z.ZodString;
}, z.core.$strip>;
export declare const TotpRecoveryRegeneratePasswordSchema: z.ZodObject<{
    password: z.ZodString;
}, z.core.$strip>;
export declare const TotpVerifySchema: z.ZodObject<{
    code: z.ZodString;
}, z.core.$strip>;
export declare const StepUpSchema: z.ZodObject<{
    code: z.ZodString;
}, z.core.$strip>;
export declare const RefreshSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, z.core.$strip>;
export declare const ForgotPasswordSchema: z.ZodObject<{
    email: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
}, z.core.$strip>;
export declare const ResetPasswordSchema: z.ZodObject<{
    token: z.ZodString;
    password: z.ZodString;
}, z.core.$strip>;
export declare const RegisterSchema: z.ZodObject<{
    companyName: z.ZodString;
    name: z.ZodString;
    email: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
    password: z.ZodString;
}, z.core.$strip>;
export declare const GoogleAuthStartSchema: z.ZodObject<{
    intent: z.ZodEnum<{
        login: "login";
        register: "register";
    }>;
    clientOrigin: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const GoogleAuthCallbackSchema: z.ZodObject<{
    code: z.ZodOptional<z.ZodString>;
    state: z.ZodString;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const LinkedInAuthStartSchema: z.ZodObject<{
    intent: z.ZodEnum<{
        login: "login";
        register: "register";
    }>;
    clientOrigin: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const LinkedInAuthCallbackSchema: z.ZodObject<{
    code: z.ZodOptional<z.ZodString>;
    state: z.ZodString;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const MicrosoftAuthStartSchema: z.ZodObject<{
    intent: z.ZodEnum<{
        login: "login";
        register: "register";
    }>;
    clientOrigin: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const MicrosoftAuthCallbackSchema: z.ZodObject<{
    code: z.ZodOptional<z.ZodString>;
    state: z.ZodString;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const ProfileSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    email: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const CompanySchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    baseCurrency: z.ZodOptional<z.ZodString>;
    timezone: z.ZodOptional<z.ZodString>;
    fiscalYearStartMonth: z.ZodOptional<z.ZodNumber>;
    invoicePrefix: z.ZodOptional<z.ZodString>;
    purchasePrefix: z.ZodOptional<z.ZodString>;
    salesReturnPrefix: z.ZodOptional<z.ZodString>;
    purchaseReturnPrefix: z.ZodOptional<z.ZodString>;
    orderPrefix: z.ZodOptional<z.ZodString>;
    quotationPrefix: z.ZodOptional<z.ZodString>;
    purchaseOrderPrefix: z.ZodOptional<z.ZodString>;
    receiptPrefix: z.ZodOptional<z.ZodString>;
    paymentPrefix: z.ZodOptional<z.ZodString>;
    journalPrefix: z.ZodOptional<z.ZodString>;
    invoiceSuffix: z.ZodOptional<z.ZodString>;
    purchaseSuffix: z.ZodOptional<z.ZodString>;
    salesReturnSuffix: z.ZodOptional<z.ZodString>;
    purchaseReturnSuffix: z.ZodOptional<z.ZodString>;
    orderSuffix: z.ZodOptional<z.ZodString>;
    quotationSuffix: z.ZodOptional<z.ZodString>;
    purchaseOrderSuffix: z.ZodOptional<z.ZodString>;
    receiptSuffix: z.ZodOptional<z.ZodString>;
    paymentSuffix: z.ZodOptional<z.ZodString>;
    journalSuffix: z.ZodOptional<z.ZodString>;
    nextInvoiceNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseNumber: z.ZodOptional<z.ZodNumber>;
    nextSalesReturnNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseReturnNumber: z.ZodOptional<z.ZodNumber>;
    nextOrderNumber: z.ZodOptional<z.ZodNumber>;
    nextQuotationNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseOrderNumber: z.ZodOptional<z.ZodNumber>;
    nextReceiptNumber: z.ZodOptional<z.ZodNumber>;
    nextPaymentNumber: z.ZodOptional<z.ZodNumber>;
    nextJournalNumber: z.ZodOptional<z.ZodNumber>;
    lockDate: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    creditLimitAmount: z.ZodOptional<z.ZodNumber>;
    printLogo: z.ZodOptional<z.ZodBoolean>;
    address: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    phone: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    mobileNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    email: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    ownerName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    panVatNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    companyRegistrationNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    localRegistrationNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    dftqcNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    tole: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    province: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    district: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    localLevel: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    ward: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    panVat: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const CompleteCompanyOnboardingSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    baseCurrency: z.ZodOptional<z.ZodString>;
    timezone: z.ZodOptional<z.ZodString>;
    invoicePrefix: z.ZodOptional<z.ZodString>;
    purchasePrefix: z.ZodOptional<z.ZodString>;
    salesReturnPrefix: z.ZodOptional<z.ZodString>;
    purchaseReturnPrefix: z.ZodOptional<z.ZodString>;
    orderPrefix: z.ZodOptional<z.ZodString>;
    quotationPrefix: z.ZodOptional<z.ZodString>;
    purchaseOrderPrefix: z.ZodOptional<z.ZodString>;
    receiptPrefix: z.ZodOptional<z.ZodString>;
    paymentPrefix: z.ZodOptional<z.ZodString>;
    journalPrefix: z.ZodOptional<z.ZodString>;
    invoiceSuffix: z.ZodOptional<z.ZodString>;
    purchaseSuffix: z.ZodOptional<z.ZodString>;
    salesReturnSuffix: z.ZodOptional<z.ZodString>;
    purchaseReturnSuffix: z.ZodOptional<z.ZodString>;
    orderSuffix: z.ZodOptional<z.ZodString>;
    quotationSuffix: z.ZodOptional<z.ZodString>;
    purchaseOrderSuffix: z.ZodOptional<z.ZodString>;
    receiptSuffix: z.ZodOptional<z.ZodString>;
    paymentSuffix: z.ZodOptional<z.ZodString>;
    journalSuffix: z.ZodOptional<z.ZodString>;
    nextInvoiceNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseNumber: z.ZodOptional<z.ZodNumber>;
    nextSalesReturnNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseReturnNumber: z.ZodOptional<z.ZodNumber>;
    nextOrderNumber: z.ZodOptional<z.ZodNumber>;
    nextQuotationNumber: z.ZodOptional<z.ZodNumber>;
    nextPurchaseOrderNumber: z.ZodOptional<z.ZodNumber>;
    nextReceiptNumber: z.ZodOptional<z.ZodNumber>;
    nextPaymentNumber: z.ZodOptional<z.ZodNumber>;
    nextJournalNumber: z.ZodOptional<z.ZodNumber>;
    lockDate: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    creditLimitAmount: z.ZodOptional<z.ZodNumber>;
    printLogo: z.ZodOptional<z.ZodBoolean>;
    address: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    phone: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    mobileNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    email: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    ownerName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    panVatNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    companyRegistrationNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    localRegistrationNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    dftqcNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    tole: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    province: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    district: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    localLevel: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    ward: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    panVat: z.ZodOptional<z.ZodString>;
    fiscalYearStartMonth: z.ZodNumber;
    fiscalYearStartDateBs: z.ZodString;
}, z.core.$strip>;
export declare const NotificationsSchema: z.ZodObject<{
    emailAlerts: z.ZodOptional<z.ZodBoolean>;
    reportAlerts: z.ZodOptional<z.ZodBoolean>;
    securityAlerts: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
