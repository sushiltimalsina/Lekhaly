import type { AuthUser } from "../../common/auth/auth.types";
import { InvoicesService } from "./invoices.service";
export declare class InvoicesController {
    private invoices;
    constructor(invoices: InvoicesService);
    createDraft(user: AuthUser, body: any, idempotencyKey?: string): Promise<{
        id: string;
        companyId: string;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        referenceNo: string | null;
        paymentMethodId: string | null;
        memo: string | null;
        additionalNote: string | null;
        partyId: string;
        voucherId: string | null;
        invoiceNo: string | null;
        proformaId: string | null;
        type: string;
        receivableAccountId: string;
        date: Date;
        dateBs: string | null;
        dueDate: Date | null;
        dueDateBs: string | null;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        vatAmount: import("@prisma/client/runtime/client").Decimal;
        total: import("@prisma/client/runtime/client").Decimal;
        termsText: string | null;
        saleTypeId: string | null;
    }>;
    updateDraft(user: AuthUser, id: string, body: any): Promise<{
        id: string;
        companyId: string;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        referenceNo: string | null;
        paymentMethodId: string | null;
        memo: string | null;
        additionalNote: string | null;
        partyId: string;
        voucherId: string | null;
        invoiceNo: string | null;
        proformaId: string | null;
        type: string;
        receivableAccountId: string;
        date: Date;
        dateBs: string | null;
        dueDate: Date | null;
        dueDateBs: string | null;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        vatAmount: import("@prisma/client/runtime/client").Decimal;
        total: import("@prisma/client/runtime/client").Decimal;
        termsText: string | null;
        saleTypeId: string | null;
    }>;
    preview(user: AuthUser, body: any): Promise<{
        totals: {
            subtotal: import("@prisma/client/runtime/client").Decimal;
            vatAmount: import("@prisma/client/runtime/client").Decimal;
            total: import("@prisma/client/runtime/client").Decimal;
        };
        voucherType: "sales_invoice" | "sales_return";
        voucherLines: {
            accountId: string;
            partyId?: string;
            debit: import("@prisma/client/runtime/client").Decimal;
            credit: import("@prisma/client/runtime/client").Decimal;
            description?: string;
            taxCodeId?: string;
            taxAmount?: import("@prisma/client/runtime/client").Decimal;
        }[];
        receivableAccountId: string;
        items: {
            amount: import("@prisma/client/runtime/client").Decimal;
            taxAmount: import("@prisma/client/runtime/client").Decimal;
            taxCodeId: string | undefined;
            taxBreakdown: {
                taxCodeId: string;
                taxAmount: import("@prisma/client/runtime/client").Decimal;
            }[];
            itemId?: string;
            description?: string;
            qty: number;
            rate: number;
            taxCodeIds?: string[];
            warehouseId?: string | null;
            binId?: string | null;
            batchNo?: string | null;
            lotNo?: string | null;
            expiryDate?: Date | null;
            expiryDateBs?: string | null;
            serialNumbers?: string[];
        }[];
        sundries: {
            amount: import("@prisma/client/runtime/client").Decimal;
            accountId: string | undefined;
            billSundryId?: string;
            name: string;
            type: "add" | "less";
            rate?: number | null;
        }[];
        date: Date;
        dateBs: string | undefined;
        dueDate: Date | undefined;
        dueDateBs: string | undefined;
        referenceNo: string | undefined;
        memo: string | undefined;
        additionalNote: string | undefined;
        paymentMethodId: string | undefined;
        saleTypeId: string | undefined;
    }>;
    post(user: AuthUser, id: string): Promise<{
        id: string;
        companyId: string;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        referenceNo: string | null;
        paymentMethodId: string | null;
        memo: string | null;
        additionalNote: string | null;
        partyId: string;
        voucherId: string | null;
        invoiceNo: string | null;
        proformaId: string | null;
        type: string;
        receivableAccountId: string;
        date: Date;
        dateBs: string | null;
        dueDate: Date | null;
        dueDateBs: string | null;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        vatAmount: import("@prisma/client/runtime/client").Decimal;
        total: import("@prisma/client/runtime/client").Decimal;
        termsText: string | null;
        saleTypeId: string | null;
    }>;
    void(user: AuthUser, id: string): Promise<{
        success: boolean;
    }>;
    list(user: AuthUser, query: any): Promise<({
        items: ({
            item: {
                id: string;
                name: string;
            } | null;
        } & {
            id: string;
            createdAt: Date;
            serialNumbers: string[];
            description: string | null;
            qty: import("@prisma/client/runtime/client").Decimal;
            taxAmount: import("@prisma/client/runtime/client").Decimal;
            batchNo: string | null;
            lotNo: string | null;
            expiryDate: Date | null;
            expiryDateBs: string | null;
            itemId: string | null;
            taxCodeId: string | null;
            warehouseId: string | null;
            binId: string | null;
            amount: import("@prisma/client/runtime/client").Decimal;
            rate: import("@prisma/client/runtime/client").Decimal;
            landedCostAmount: import("@prisma/client/runtime/client").Decimal | null;
            invoiceId: string;
        })[];
        party: {
            id: string;
            name: string;
            panNumber: string | null;
            vatNumber: string | null;
        };
        voucher: {
            referenceNo: string | null;
            memo: string | null;
            additionalNote: string | null;
            postedAt: Date | null;
        } | null;
    } & {
        id: string;
        companyId: string;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        referenceNo: string | null;
        paymentMethodId: string | null;
        memo: string | null;
        additionalNote: string | null;
        partyId: string;
        voucherId: string | null;
        invoiceNo: string | null;
        proformaId: string | null;
        type: string;
        receivableAccountId: string;
        date: Date;
        dateBs: string | null;
        dueDate: Date | null;
        dueDateBs: string | null;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        vatAmount: import("@prisma/client/runtime/client").Decimal;
        total: import("@prisma/client/runtime/client").Decimal;
        termsText: string | null;
        saleTypeId: string | null;
    })[]>;
    getById(user: AuthUser, id: string): Promise<{
        invoiceNumber: string | null;
        referenceNo: string | null;
        partyName: string | null;
        items: any[];
        party: {
            id: string;
            email: string | null;
            name: string;
            phone: string | null;
        };
        voucher: {
            party: {
                id: string;
                name: string;
            } | null;
            voucherNumber: string | null;
            referenceNo: string | null;
        } | null;
        paymentMethod: {
            id: string;
            name: string;
        } | null;
        saleType: {
            id: string;
            name: string;
        } | null;
        sundries: {
            id: string;
            name: string;
            createdAt: Date;
            type: string;
            accountId: string | null;
            amount: import("@prisma/client/runtime/client").Decimal;
            rate: import("@prisma/client/runtime/client").Decimal | null;
            billSundryId: string | null;
            invoiceId: string;
        }[];
        id: string;
        companyId: string;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        paymentMethodId: string | null;
        memo: string | null;
        additionalNote: string | null;
        partyId: string;
        voucherId: string | null;
        invoiceNo: string | null;
        proformaId: string | null;
        type: string;
        receivableAccountId: string;
        date: Date;
        dateBs: string | null;
        dueDate: Date | null;
        dueDateBs: string | null;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        vatAmount: import("@prisma/client/runtime/client").Decimal;
        total: import("@prisma/client/runtime/client").Decimal;
        termsText: string | null;
        saleTypeId: string | null;
    }>;
}
