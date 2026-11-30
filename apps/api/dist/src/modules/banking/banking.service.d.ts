import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
export declare class BankingService {
    private prisma;
    constructor(prisma: PrismaService);
    private ensureBankAccount;
    createBankAccount(user: AuthUser, input: {
        accountId: string;
        bankName?: string;
        accountNumber?: string;
    }): Promise<{
        id: string;
        companyId: string;
        createdAt: Date;
        updatedAt: Date;
        accountId: string;
        bankName: string | null;
        accountNumber: string | null;
    }>;
    listStatements(user: AuthUser, filters: {
        bankAccountId?: string;
        from?: Date;
        to?: Date;
        skip?: number;
        take?: number;
    }): Promise<({
        bankAccount: {
            id: string;
            companyId: string;
            createdAt: Date;
            updatedAt: Date;
            accountId: string;
            bankName: string | null;
            accountNumber: string | null;
        };
    } & {
        id: string;
        companyId: string;
        createdAt: Date;
        updatedAt: Date;
        bankAccountId: string;
        periodFrom: Date;
        periodFromBs: string | null;
        periodTo: Date;
        periodToBs: string | null;
        openingBalance: Prisma.Decimal;
        closingBalance: Prisma.Decimal;
    })[]>;
    getStatement(user: AuthUser, statementId: string): Promise<{
        bankAccount: {
            id: string;
            companyId: string;
            createdAt: Date;
            updatedAt: Date;
            accountId: string;
            bankName: string | null;
            accountNumber: string | null;
        };
        lines: {
            id: string;
            companyId: string;
            createdAt: Date;
            date: Date;
            dateBs: string | null;
            description: string | null;
            amount: Prisma.Decimal;
            statementId: string;
            debitCredit: string;
            reference: string | null;
            currency: string;
            rawData: Prisma.JsonValue | null;
            importHash: string | null;
            matchedVoucherId: string | null;
            matchedLineId: string | null;
        }[];
    } & {
        id: string;
        companyId: string;
        createdAt: Date;
        updatedAt: Date;
        bankAccountId: string;
        periodFrom: Date;
        periodFromBs: string | null;
        periodTo: Date;
        periodToBs: string | null;
        openingBalance: Prisma.Decimal;
        closingBalance: Prisma.Decimal;
    }>;
    createStatement(user: AuthUser, input: {
        bankAccountId: string;
        periodFrom?: Date;
        periodFromBs?: string;
        periodTo?: Date;
        periodToBs?: string;
        openingBalance: number;
        closingBalance: number;
    }): Promise<{
        id: string;
        companyId: string;
        createdAt: Date;
        updatedAt: Date;
        bankAccountId: string;
        periodFrom: Date;
        periodFromBs: string | null;
        periodTo: Date;
        periodToBs: string | null;
        openingBalance: Prisma.Decimal;
        closingBalance: Prisma.Decimal;
    }>;
    addStatementLine(user: AuthUser, statementId: string, input: {
        date?: Date;
        dateBs?: string;
        description?: string;
        amount: number;
        debitCredit: "debit" | "credit";
        reference?: string;
        currency?: string;
        rawData?: Record<string, unknown>;
    }): Promise<{
        id: string;
        companyId: string;
        createdAt: Date;
        date: Date;
        dateBs: string | null;
        description: string | null;
        amount: Prisma.Decimal;
        statementId: string;
        debitCredit: string;
        reference: string | null;
        currency: string;
        rawData: Prisma.JsonValue | null;
        importHash: string | null;
        matchedVoucherId: string | null;
        matchedLineId: string | null;
    }>;
    reconcile(user: AuthUser, input: {
        statementLineId: string;
        voucherId: string;
        voucherLineId?: string;
    }): Promise<{
        id: string;
        companyId: string;
        createdAt: Date;
        date: Date;
        dateBs: string | null;
        description: string | null;
        amount: Prisma.Decimal;
        statementId: string;
        debitCredit: string;
        reference: string | null;
        currency: string;
        rawData: Prisma.JsonValue | null;
        importHash: string | null;
        matchedVoucherId: string | null;
        matchedLineId: string | null;
    }>;
    unmatch(user: AuthUser, lineId: string): Promise<{
        id: string;
        companyId: string;
        createdAt: Date;
        date: Date;
        dateBs: string | null;
        description: string | null;
        amount: Prisma.Decimal;
        statementId: string;
        debitCredit: string;
        reference: string | null;
        currency: string;
        rawData: Prisma.JsonValue | null;
        importHash: string | null;
        matchedVoucherId: string | null;
        matchedLineId: string | null;
    }>;
    importStatement(user: AuthUser, input: {
        bankAccountId: string;
        periodFrom?: Date;
        periodFromBs?: string;
        periodTo?: Date;
        periodToBs?: string;
        openingBalance: number;
        closingBalance: number;
        format: "csv" | "xlsx" | "json";
        lines: Array<{
            date?: Date;
            dateBs?: string;
            description?: string;
            amount: number;
            debitCredit: "debit" | "credit";
            reference?: string;
            currency?: string;
            rawData?: Record<string, unknown>;
        }>;
    }): Promise<{
        statement: {
            id: string;
            companyId: string;
            createdAt: Date;
            updatedAt: Date;
            bankAccountId: string;
            periodFrom: Date;
            periodFromBs: string | null;
            periodTo: Date;
            periodToBs: string | null;
            openingBalance: Prisma.Decimal;
            closingBalance: Prisma.Decimal;
        };
        imported: number;
        duplicates: number;
        format: "json" | "csv" | "xlsx";
    }>;
    uploadStatementDocument(user: AuthUser, statementId: string, file: Express.Multer.File): Promise<{
        statementId: string;
        documentHash: string;
        parseStatus: string;
        imported: number;
        extracted: never[];
        errors: any[];
        duplicates?: undefined;
        importedIds?: undefined;
    } | {
        statementId: string;
        documentHash: string;
        parseStatus: string;
        imported: number;
        duplicates: number;
        extracted: {
            date?: string;
            description?: string;
            amount: number;
            debitCredit: "debit" | "credit";
            reference?: string;
            currency?: string;
        }[];
        importedIds: string[];
        errors: string[];
    }>;
    createReconciliation(user: AuthUser, input: {
        bankAccountId: string;
        statementId?: string;
        dateToleranceDays?: number;
        amountTolerancePercent?: number;
        matchThreshold?: number;
        autoThreshold?: number;
    }): Promise<{
        id: string;
        companyId: string;
        status: import("@prisma/client").$Enums.ReconciliationStatus;
        createdAt: Date;
        updatedAt: Date;
        createdByUserId: string | null;
        bankAccountId: string;
        statementId: string | null;
        completedAt: Date | null;
        dateToleranceDays: number;
        amountTolerancePercent: Prisma.Decimal;
        matchThreshold: number;
        autoThreshold: number;
    }>;
    getReconciliation(user: AuthUser, id: string): Promise<{
        matches: ({
            voucher: {
                id: string;
                companyId: string;
                status: import("@prisma/client").$Enums.VoucherStatus;
                createdAt: Date;
                updatedAt: Date;
                paymentMethod: string | null;
                purchaseType: string | null;
                voucherType: import("@prisma/client").$Enums.VoucherType;
                voucherNumber: string | null;
                referenceNo: string | null;
                voucherDate: Date;
                voucherDateBs: string | null;
                vendorInvoiceNo: string | null;
                vendorInvoiceDate: Date | null;
                paymentMethodId: string | null;
                purchaseTypeId: string | null;
                memo: string | null;
                additionalNote: string | null;
                source: string;
                postedAt: Date | null;
                voidedAt: Date | null;
                partyId: string | null;
                createdByUserId: string | null;
                postedByUserId: string | null;
                voidedByUserId: string | null;
                reversalOfVoucherId: string | null;
                revisionOfVoucherId: string | null;
                fiscalSessionId: string | null;
            };
            voucherLine: {
                id: string;
                companyId: string;
                createdAt: Date;
                serialNumbers: string[];
                partyId: string | null;
                voucherId: string;
                accountId: string;
                lineNo: number;
                description: string | null;
                debit: Prisma.Decimal;
                credit: Prisma.Decimal;
                qty: Prisma.Decimal;
                taxAmount: Prisma.Decimal;
                batchNo: string | null;
                lotNo: string | null;
                expiryDate: Date | null;
                expiryDateBs: string | null;
                itemId: string | null;
                taxCodeId: string | null;
                warehouseId: string | null;
                binId: string | null;
            } | null;
            bankLine: {
                id: string;
                companyId: string;
                createdAt: Date;
                date: Date;
                dateBs: string | null;
                description: string | null;
                amount: Prisma.Decimal;
                statementId: string;
                debitCredit: string;
                reference: string | null;
                currency: string;
                rawData: Prisma.JsonValue | null;
                importHash: string | null;
                matchedVoucherId: string | null;
                matchedLineId: string | null;
            };
        } & {
            id: string;
            companyId: string;
            status: import("@prisma/client").$Enums.ReconciliationMatchStatus;
            createdAt: Date;
            updatedAt: Date;
            voucherId: string;
            sessionId: string;
            bankLineId: string;
            voucherLineId: string | null;
            similarityScore: Prisma.Decimal;
            confidence: string;
            explanation: Prisma.JsonValue;
            matchKind: string;
            allocatedAmount: Prisma.Decimal | null;
            acceptedByUserId: string | null;
            rejectedByUserId: string | null;
        })[];
        auditEvents: {
            id: string;
            companyId: string;
            createdAt: Date;
            action: string;
            actorUserId: string | null;
            sessionId: string;
            matchId: string | null;
            details: Prisma.JsonValue;
        }[];
    } & {
        id: string;
        companyId: string;
        status: import("@prisma/client").$Enums.ReconciliationStatus;
        createdAt: Date;
        updatedAt: Date;
        createdByUserId: string | null;
        bankAccountId: string;
        statementId: string | null;
        completedAt: Date | null;
        dateToleranceDays: number;
        amountTolerancePercent: Prisma.Decimal;
        matchThreshold: number;
        autoThreshold: number;
    }>;
    private textSimilarity;
    private referenceSimilarity;
    private scoreCandidate;
    runReconciliation(user: AuthUser, sessionId: string): Promise<{
        sessionId: string;
        matchCount: number;
        totalCost: number;
        matches: any[];
    }>;
    controlledMatch(user: AuthUser, input: {
        sessionId: string;
        voucherId: string;
        voucherLineId?: string;
        matchKind: "split" | "partial" | "multiple_bank_to_one" | "bank_fee" | "combined_deposit";
        allocations: Array<{
            bankLineId: string;
            amount: number;
        }>;
    }): Promise<{
        matchKind: "split" | "partial" | "multiple_bank_to_one" | "bank_fee" | "combined_deposit";
        matches: any[];
    }>;
    reviewReconciliationMatch(user: AuthUser, matchId: string, input: {
        action: "accept" | "reject" | "manual";
        voucherId?: string;
        voucherLineId?: string;
    }): Promise<{
        id: string;
        companyId: string;
        status: import("@prisma/client").$Enums.ReconciliationMatchStatus;
        createdAt: Date;
        updatedAt: Date;
        voucherId: string;
        sessionId: string;
        bankLineId: string;
        voucherLineId: string | null;
        similarityScore: Prisma.Decimal;
        confidence: string;
        explanation: Prisma.JsonValue;
        matchKind: string;
        allocatedAmount: Prisma.Decimal | null;
        acceptedByUserId: string | null;
        rejectedByUserId: string | null;
    }>;
    connectBankSync(user: AuthUser, input: {
        provider: string;
        bankAccountId?: string;
    }): Promise<{
        provider: string;
        status: string;
        message: string;
    }>;
    syncStatus(user: AuthUser): Promise<{
        status: string;
        lastSyncedAt: null;
    }>;
    refreshSync(user: AuthUser): Promise<{
        status: string;
        message: string;
    }>;
}
