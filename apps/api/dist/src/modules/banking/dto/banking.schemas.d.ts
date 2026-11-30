import { z } from "zod";
export declare const CreateBankAccountSchema: z.ZodObject<{
    accountId: z.ZodString;
    bankName: z.ZodOptional<z.ZodString>;
    accountNumber: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const CreateBankStatementSchema: z.ZodObject<{
    bankAccountId: z.ZodString;
    periodFrom: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    periodFromBs: z.ZodOptional<z.ZodString>;
    periodTo: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    periodToBs: z.ZodOptional<z.ZodString>;
    openingBalance: z.ZodNumber;
    closingBalance: z.ZodNumber;
}, z.core.$strip>;
export declare const AddStatementLineSchema: z.ZodObject<{
    date: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    dateBs: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
    amount: z.ZodNumber;
    debitCredit: z.ZodEnum<{
        debit: "debit";
        credit: "credit";
    }>;
    reference: z.ZodOptional<z.ZodString>;
    currency: z.ZodOptional<z.ZodString>;
    rawData: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export declare const ReconcileSchema: z.ZodObject<{
    statementLineId: z.ZodString;
    voucherId: z.ZodString;
    voucherLineId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const BankStatementListQuerySchema: z.ZodObject<{
    bankAccountId: z.ZodOptional<z.ZodString>;
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    skip: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    take: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
}, z.core.$strip>;
export declare const BankSyncConnectSchema: z.ZodObject<{
    provider: z.ZodString;
    bankAccountId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const ControlledReconciliationSchema: z.ZodObject<{
    sessionId: z.ZodString;
    voucherId: z.ZodString;
    voucherLineId: z.ZodOptional<z.ZodString>;
    matchKind: z.ZodEnum<{
        split: "split";
        partial: "partial";
        multiple_bank_to_one: "multiple_bank_to_one";
        bank_fee: "bank_fee";
        combined_deposit: "combined_deposit";
    }>;
    allocations: z.ZodArray<z.ZodObject<{
        bankLineId: z.ZodString;
        amount: z.ZodNumber;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const CreateReconciliationSchema: z.ZodObject<{
    bankAccountId: z.ZodString;
    statementId: z.ZodOptional<z.ZodString>;
    dateToleranceDays: z.ZodOptional<z.ZodNumber>;
    amountTolerancePercent: z.ZodOptional<z.ZodNumber>;
    matchThreshold: z.ZodOptional<z.ZodNumber>;
    autoThreshold: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export declare const ReviewReconciliationMatchSchema: z.ZodObject<{
    action: z.ZodEnum<{
        manual: "manual";
        accept: "accept";
        reject: "reject";
    }>;
    voucherId: z.ZodOptional<z.ZodString>;
    voucherLineId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const ImportBankStatementSchema: z.ZodObject<{
    bankAccountId: z.ZodString;
    periodFrom: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    periodFromBs: z.ZodOptional<z.ZodString>;
    periodTo: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    periodToBs: z.ZodOptional<z.ZodString>;
    openingBalance: z.ZodNumber;
    closingBalance: z.ZodNumber;
    format: z.ZodEnum<{
        json: "json";
        csv: "csv";
        xlsx: "xlsx";
    }>;
    lines: z.ZodArray<z.ZodObject<{
        date: z.ZodOptional<z.ZodCoercedDate<unknown>>;
        dateBs: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
        amount: z.ZodNumber;
        debitCredit: z.ZodEnum<{
            debit: "debit";
            credit: "credit";
        }>;
        reference: z.ZodOptional<z.ZodString>;
        currency: z.ZodOptional<z.ZodString>;
        rawData: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
