import { z } from "zod";
export declare const ReportQuerySchema: z.ZodObject<{
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    fromBs: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    toBs: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const PartyAgingQuerySchema: z.ZodObject<{
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    fromBs: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    toBs: z.ZodOptional<z.ZodString>;
    asOf: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    asOfBs: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const LedgerQuerySchema: z.ZodObject<{
    accountId: z.ZodOptional<z.ZodString>;
    partyId: z.ZodOptional<z.ZodString>;
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    fromBs: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    toBs: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const ExportReportSchema: z.ZodObject<{
    report: z.ZodEnum<{
        ledger: "ledger";
        "trial-balance": "trial-balance";
        "profit-loss": "profit-loss";
        "balance-sheet": "balance-sheet";
        "party-aging": "party-aging";
    }>;
    format: z.ZodDefault<z.ZodEnum<{
        csv: "csv";
        xlsx: "xlsx";
        pdf: "pdf";
    }>>;
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    partyId: z.ZodOptional<z.ZodString>;
    accountId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
