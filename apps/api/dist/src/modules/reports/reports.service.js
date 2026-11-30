"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../common/prisma/prisma.service");
const nepali_date_1 = require("../../common/date/nepali-date");
const outbox_service_1 = require("../outbox/outbox.service");
const XLSX = __importStar(require("xlsx"));
let ReportsService = class ReportsService {
    prisma;
    outbox;
    constructor(prisma, outbox) {
        this.prisma = prisma;
        this.outbox = outbox;
    }
    async getCompany(companyId) {
        const company = await this.prisma.company.findUnique({ where: { id: companyId } });
        if (!company)
            throw new Error("Company not found");
        return company;
    }
    async resolveReportRange(companyId, filters) {
        if (filters.from || filters.to || filters.fromBs || filters.toBs) {
            return {
                from: filters.from || (filters.fromBs ? (0, nepali_date_1.resolveAdDate)(undefined, filters.fromBs).date : undefined),
                to: filters.to || (filters.toBs ? (0, nepali_date_1.resolveAdDate)(undefined, filters.toBs).date : undefined)
            };
        }
        const company = await this.getCompany(companyId);
        const currentBs = (0, nepali_date_1.getCurrentBsDate)();
        const fy = (0, nepali_date_1.bsFiscalYearRange)(currentBs, company.fiscalYearStartMonth || 4);
        return { from: fy.from, to: fy.to };
    }
    sumLines(lines) {
        let debit = new client_1.Prisma.Decimal(0);
        let credit = new client_1.Prisma.Decimal(0);
        for (const line of lines) {
            debit = debit.add(line.debit);
            credit = credit.add(line.credit);
        }
        return { debit, credit };
    }
    applyDateFilter(filters) {
        const from = filters.from;
        const to = filters.to;
        if (!from && !to)
            return undefined;
        const voucherDate = {};
        if (from)
            voucherDate.gte = from;
        if (to)
            voucherDate.lte = to;
        return voucherDate;
    }
    formatAmount(value) {
        return value.toFixed(2);
    }
    formatDateRange(range) {
        if (!range.from && !range.to)
            return "All dates";
        const from = range.from ? range.from.toISOString().slice(0, 10) : "Start";
        const to = range.to ? range.to.toISOString().slice(0, 10) : "End";
        return `${from} to ${to}`;
    }
    buildTrialBalanceText(data, range) {
        const lines = [];
        lines.push("TRIAL BALANCE");
        lines.push(`Period: ${this.formatDateRange(range)}`);
        lines.push("");
        lines.push("Account Code | Account Name | Debit | Credit");
        for (const row of data.rows) {
            lines.push(`${row.accountCode} | ${row.accountName} | ${this.formatAmount(row.debit)} | ${this.formatAmount(row.credit)}`);
        }
        return lines.join("\n");
    }
    buildProfitLossText(data, range) {
        const lines = [];
        lines.push("PROFIT AND LOSS");
        lines.push(`Period: ${this.formatDateRange(range)}`);
        lines.push("");
        lines.push("Income");
        for (const row of data.income) {
            const label = row.amount.lessThan(new client_1.Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
            lines.push(`${label} | ${this.formatAmount(row.amount)}`);
        }
        lines.push(`Total Income | ${this.formatAmount(data.totalIncome)}`);
        lines.push("");
        lines.push("Expense");
        for (const row of data.expense) {
            const label = row.amount.lessThan(new client_1.Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
            lines.push(`${label} | ${this.formatAmount(row.amount)}`);
        }
        lines.push(`Total Expense | ${this.formatAmount(data.totalExpense)}`);
        lines.push("");
        lines.push(`Net Profit | ${this.formatAmount(data.netProfit)}`);
        return lines.join("\n");
    }
    buildBalanceSheetText(data, range) {
        const lines = [];
        lines.push("BALANCE SHEET");
        lines.push(`As of: ${this.formatDateRange(range)}`);
        lines.push("");
        lines.push("Assets");
        for (const row of data.assets) {
            lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
        }
        lines.push(`Total Assets | ${this.formatAmount(data.totalAssets)}`);
        lines.push("");
        lines.push("Liabilities");
        for (const row of data.liabilities) {
            lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
        }
        lines.push(`Total Liabilities | ${this.formatAmount(data.totalLiabilities)}`);
        lines.push("");
        lines.push("Equity");
        for (const row of data.equity) {
            lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
        }
        lines.push(`Total Equity | ${this.formatAmount(data.totalEquity)}`);
        lines.push(`Net Profit | ${this.formatAmount(data.netProfit)}`);
        lines.push(`Total Equity With Profit | ${this.formatAmount(data.totalEquityWithProfit)}`);
        lines.push(`Balanced | ${data.balanced ? "true" : "false"}`);
        return lines.join("\n");
    }
    toCsv(rows) {
        if (rows.length === 0)
            return "";
        const headers = Object.keys(rows[0]);
        const escape = (value) => {
            if (value === null || value === undefined)
                return "";
            const text = String(value);
            if (text.includes(",") || text.includes("\"") || text.includes("\n")) {
                return `"${text.replace(/\"/g, "\"\"")}"`;
            }
            return text;
        };
        const lines = [headers.join(",")];
        for (const row of rows) {
            lines.push(headers.map((key) => escape(row[key])).join(","));
        }
        return lines.join("\n");
    }
    buildTrialBalanceCsv(data) {
        const rows = data.rows.map((row) => ({
            accountCode: row.accountCode,
            accountName: row.accountName,
            debit: this.formatAmount(row.debit),
            credit: this.formatAmount(row.credit)
        }));
        rows.push({
            accountCode: "TOTAL",
            accountName: "",
            debit: this.formatAmount(data.totalDebit),
            credit: this.formatAmount(data.totalCredit)
        });
        return this.toCsv(rows);
    }
    buildProfitLossCsv(data) {
        const rows = [];
        for (const row of data.income) {
            const label = row.amount.lessThan(new client_1.Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
            rows.push({ section: "income", label, amount: this.formatAmount(row.amount) });
        }
        rows.push({ section: "income", label: "Total Income", amount: this.formatAmount(data.totalIncome) });
        for (const row of data.expense) {
            const label = row.amount.lessThan(new client_1.Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
            rows.push({ section: "expense", label, amount: this.formatAmount(row.amount) });
        }
        rows.push({ section: "expense", label: "Total Expense", amount: this.formatAmount(data.totalExpense) });
        rows.push({ section: "summary", label: "Net Profit", amount: this.formatAmount(data.netProfit) });
        return this.toCsv(rows);
    }
    buildBalanceSheetCsv(data) {
        const rows = [];
        for (const row of data.assets) {
            rows.push({ section: "assets", label: row.label, amount: this.formatAmount(row.amount) });
        }
        rows.push({ section: "assets", label: "Total Assets", amount: this.formatAmount(data.totalAssets) });
        for (const row of data.liabilities) {
            rows.push({ section: "liabilities", label: row.label, amount: this.formatAmount(row.amount) });
        }
        rows.push({ section: "liabilities", label: "Total Liabilities", amount: this.formatAmount(data.totalLiabilities) });
        for (const row of data.equity) {
            rows.push({ section: "equity", label: row.label, amount: this.formatAmount(row.amount) });
        }
        rows.push({ section: "equity", label: "Total Equity", amount: this.formatAmount(data.totalEquity) });
        rows.push({ section: "equity", label: "Net Profit", amount: this.formatAmount(data.netProfit) });
        rows.push({
            section: "equity",
            label: "Total Equity With Profit",
            amount: this.formatAmount(data.totalEquityWithProfit)
        });
        rows.push({ section: "summary", label: "Balanced", amount: data.balanced ? "true" : "false" });
        return this.toCsv(rows);
    }
    async trialBalance(companyId, filters) {
        const range = await this.resolveReportRange(companyId, filters);
        const voucherDate = this.applyDateFilter(range);
        const lines = await this.prisma.voucherLine.findMany({
            where: {
                companyId,
                voucher: {
                    status: "posted",
                    ...(voucherDate ? { voucherDate } : {})
                }
            },
            include: { account: true }
        });
        const byAccount = new Map();
        for (const line of lines) {
            const key = line.accountId;
            const curr = byAccount.get(key) || {
                code: line.account.code,
                name: line.account.name,
                debit: new client_1.Prisma.Decimal(0),
                credit: new client_1.Prisma.Decimal(0)
            };
            curr.debit = curr.debit.add(line.debit);
            curr.credit = curr.credit.add(line.credit);
            byAccount.set(key, curr);
        }
        const rows = Array.from(byAccount.values()).map((row) => ({
            accountCode: row.code,
            accountName: row.name,
            debit: row.debit,
            credit: row.credit
        }));
        const totals = this.sumLines(rows);
        const balanced = totals.debit.equals(totals.credit);
        return { rows, totalDebit: totals.debit, totalCredit: totals.credit, balanced };
    }
    async profitAndLoss(companyId, filters) {
        const range = await this.resolveReportRange(companyId, filters);
        const voucherDate = this.applyDateFilter(range);
        const lines = await this.prisma.voucherLine.findMany({
            where: {
                companyId,
                voucher: {
                    status: "posted",
                    ...(voucherDate ? { voucherDate } : {})
                }
            },
            include: { account: true }
        });
        const income = new Map();
        const expense = new Map();
        for (const line of lines) {
            const key = `${line.account.code} ${line.account.name}`;
            if (line.account.type === "income") {
                const net = line.credit.sub(line.debit);
                income.set(key, (income.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
            if (line.account.type === "expense") {
                const net = line.debit.sub(line.credit);
                expense.set(key, (expense.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
        }
        const incomeRows = Array.from(income.entries()).map(([label, amount]) => ({
            label,
            amount
        }));
        const expenseRows = Array.from(expense.entries()).map(([label, amount]) => ({
            label,
            amount
        }));
        const totalIncome = incomeRows.reduce((acc, r) => acc.add(r.amount), new client_1.Prisma.Decimal(0));
        const totalExpense = expenseRows.reduce((acc, r) => acc.add(r.amount), new client_1.Prisma.Decimal(0));
        const netProfit = totalIncome.sub(totalExpense);
        return { income: incomeRows, expense: expenseRows, totalIncome, totalExpense, netProfit };
    }
    async balanceSheet(companyId, filters) {
        const range = await this.resolveReportRange(companyId, filters);
        const voucherDate = this.applyDateFilter(range);
        const lines = await this.prisma.voucherLine.findMany({
            where: {
                companyId,
                voucher: {
                    status: "posted",
                    ...(voucherDate ? { voucherDate } : {})
                }
            },
            include: { account: true }
        });
        const assets = new Map();
        const liabilities = new Map();
        const equity = new Map();
        const income = new Map();
        const expense = new Map();
        for (const line of lines) {
            const key = `${line.account.code} ${line.account.name}`;
            if (line.account.type === "asset") {
                const net = line.debit.sub(line.credit);
                assets.set(key, (assets.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
            if (line.account.type === "liability") {
                const net = line.credit.sub(line.debit);
                liabilities.set(key, (liabilities.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
            if (line.account.type === "equity") {
                const net = line.credit.sub(line.debit);
                equity.set(key, (equity.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
            if (line.account.type === "income") {
                const net = line.credit.sub(line.debit);
                income.set(key, (income.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
            if (line.account.type === "expense") {
                const net = line.debit.sub(line.credit);
                expense.set(key, (expense.get(key) || new client_1.Prisma.Decimal(0)).add(net));
            }
        }
        const assetRows = Array.from(assets.entries()).map(([label, amount]) => ({ label, amount }));
        const liabilityRows = Array.from(liabilities.entries()).map(([label, amount]) => ({ label, amount }));
        const equityRows = Array.from(equity.entries()).map(([label, amount]) => ({ label, amount }));
        const totalAssets = assetRows.reduce((acc, r) => acc.add(r.amount), new client_1.Prisma.Decimal(0));
        const totalLiabilities = liabilityRows.reduce((acc, r) => acc.add(r.amount), new client_1.Prisma.Decimal(0));
        const totalEquity = equityRows.reduce((acc, r) => acc.add(r.amount), new client_1.Prisma.Decimal(0));
        const totalIncome = Array.from(income.values()).reduce((acc, v) => acc.add(v), new client_1.Prisma.Decimal(0));
        const totalExpense = Array.from(expense.values()).reduce((acc, v) => acc.add(v), new client_1.Prisma.Decimal(0));
        const netProfit = totalIncome.sub(totalExpense);
        const totalEquityWithProfit = totalEquity.add(netProfit);
        const balanced = totalAssets.equals(totalLiabilities.add(totalEquityWithProfit));
        return {
            assets: assetRows,
            liabilities: liabilityRows,
            equity: equityRows,
            totalAssets,
            totalLiabilities,
            totalEquity,
            netProfit,
            totalEquityWithProfit,
            balanced
        };
    }
    async partyAging(companyId, filters) {
        const asOf = filters.asOf
            || (filters.asOfBs ? (0, nepali_date_1.resolveAdDate)(undefined, filters.asOfBs).date : undefined)
            || filters.to
            || (filters.toBs ? (0, nepali_date_1.resolveAdDate)(undefined, filters.toBs).date : undefined)
            || new Date();
        const range = await this.resolveReportRange(companyId, { from: filters.from, fromBs: filters.fromBs, to: asOf });
        const voucherDate = this.applyDateFilter(range);
        const lines = await this.prisma.voucherLine.findMany({
            where: {
                companyId,
                partyId: { not: null },
                voucher: {
                    status: "posted",
                    ...(voucherDate ? { voucherDate } : {})
                }
            },
            include: { party: true, voucher: true }
        });
        const buckets = [
            { label: "0-30", min: 0, max: 30 },
            { label: "31-60", min: 31, max: 60 },
            { label: "61-90", min: 61, max: 90 },
            { label: "91+", min: 91, max: Number.POSITIVE_INFINITY }
        ];
        const byParty = new Map();
        for (const line of lines) {
            if (!line.partyId || !line.party)
                continue;
            const ageDays = Math.floor((asOf.getTime() - line.voucher.voucherDate.getTime()) / 86400000);
            const bucket = buckets.find((b) => ageDays >= b.min && ageDays <= b.max) || buckets[buckets.length - 1];
            const amount = line.debit.sub(line.credit);
            if (!byParty.has(line.partyId)) {
                const bucketMap = {};
                for (const b of buckets)
                    bucketMap[b.label] = new client_1.Prisma.Decimal(0);
                byParty.set(line.partyId, {
                    partyId: line.partyId,
                    partyName: line.party.name,
                    buckets: bucketMap,
                    total: new client_1.Prisma.Decimal(0)
                });
            }
            const entry = byParty.get(line.partyId);
            entry.buckets[bucket.label] = entry.buckets[bucket.label].add(amount);
            entry.total = entry.total.add(amount);
        }
        const rows = Array.from(byParty.values()).map((entry) => ({
            partyId: entry.partyId,
            partyName: entry.partyName,
            buckets: entry.buckets,
            total: entry.total
        }));
        return {
            asOf,
            rows
        };
    }
    async partyLedger(companyId, filters) {
        const range = await this.resolveReportRange(companyId, {
            from: filters.from,
            fromBs: filters.fromBs,
            to: filters.to,
            toBs: filters.toBs
        });
        const voucherDate = this.applyDateFilter(range);
        let openingBalance = new client_1.Prisma.Decimal(0);
        if (range.from) {
            const prevSummaries = await this.prisma.voucherLine.aggregate({
                where: {
                    companyId,
                    accountId: filters.accountId || undefined,
                    partyId: filters.partyId || undefined,
                    voucher: {
                        status: "posted",
                        voucherDate: { lt: range.from }
                    }
                },
                _sum: { debit: true, credit: true }
            });
            openingBalance = (prevSummaries._sum.debit || new client_1.Prisma.Decimal(0)).sub(prevSummaries._sum.credit || new client_1.Prisma.Decimal(0));
        }
        const whereClause = {
            companyId,
            voucher: {
                status: "posted",
                ...(voucherDate ? { voucherDate } : {})
            }
        };
        if (filters.accountId)
            whereClause.accountId = filters.accountId;
        if (filters.partyId)
            whereClause.partyId = filters.partyId;
        const lines = await this.prisma.voucherLine.findMany({
            where: whereClause,
            include: { voucher: { include: { party: true, invoice: true } }, account: true, party: true }
        });
        let running = openingBalance;
        const rows = lines
            .sort((a, b) => a.voucher.voucherDate.getTime() - b.voucher.voucherDate.getTime())
            .map((line) => {
            const debit = line.debit;
            const credit = line.credit;
            running = running.add(debit).sub(credit);
            const memo = line.voucher.memo || line.account.name + (line.party ? ` — ${line.party.name}` : "");
            return {
                voucherId: line.voucher.id,
                invoiceId: line.voucher.invoice?.id || null,
                invoiceNumber: line.voucher.invoice?.invoiceNo || null,
                vendorInvoiceNo: line.voucher.vendorInvoiceNo || null,
                date: line.voucher.voucherDate,
                dateBs: line.voucher.voucherDateBs || null,
                ref: line.voucher.voucherNumber,
                memo,
                voucherType: line.voucher.voucherType,
                partyName: line.party?.name || line.voucher.party?.name || null,
                debit,
                credit,
                balance: running
            };
        });
        return {
            accountId: filters.accountId,
            partyId: filters.partyId,
            openingBalance,
            rows,
            balance: running
        };
    }
    async exportPdf(companyId, input, actorUserId) {
        const filters = { from: input.from, to: input.to };
        const range = await this.resolveReportRange(companyId, filters);
        let data;
        let contentText = "";
        let contentType = "application/pdf";
        let format = input.format || "pdf";
        if (input.report === "trial-balance") {
            data = await this.trialBalance(companyId, filters);
            contentText =
                format === "csv" ? this.buildTrialBalanceCsv(data) : this.buildTrialBalanceText(data, range);
        }
        else if (input.report === "profit-loss") {
            data = await this.profitAndLoss(companyId, filters);
            contentText =
                format === "csv" ? this.buildProfitLossCsv(data) : this.buildProfitLossText(data, range);
        }
        else if (input.report === "balance-sheet") {
            data = await this.balanceSheet(companyId, filters);
            contentText =
                format === "csv" ? this.buildBalanceSheetCsv(data) : this.buildBalanceSheetText(data, range);
        }
        else if (input.report === "party-aging") {
            data = await this.partyAging(companyId, filters);
            contentText = format === "csv"
                ? this.rowsToCsv(["Party", "0-30", "31-60", "61-90", "91+", "Total"], (data.rows || []).map((row) => [row.partyName, row.buckets["0-30"], row.buckets["31-60"], row.buckets["61-90"], row.buckets["91+"], row.total]))
                : `Party aging\nAs of ${data.asOf.toISOString()}\n${(data.rows || []).map((row) => `${row.partyName}: ${row.total}`).join("\n")}`;
        }
        else if (input.report === "ledger") {
            data = await this.partyLedger(companyId, { ...filters, partyId: input.partyId, accountId: input.accountId });
            contentText = format === "csv"
                ? this.rowsToCsv(["Date", "Reference", "Party", "Memo", "Debit", "Credit", "Balance"], (data.rows || []).map((row) => [row.date, row.ref, row.partyName, row.memo, row.debit, row.credit, row.balance]))
                : `Ledger\nOpening balance: ${data.openingBalance}\n${(data.rows || []).map((row) => `${row.date.toISOString()} ${row.ref || ""} ${row.memo || ""} ${row.debit} ${row.credit} ${row.balance}`).join("\n")}`;
        }
        else {
            data = { message: "Unknown report" };
            contentText = "Unknown report";
        }
        let contentBase64;
        if (format === "xlsx") {
            const rows = [];
            if (input.report === "trial-balance") {
                for (const row of data.rows || [])
                    rows.push({ Code: row.accountCode, Account: row.accountName, Debit: Number(row.debit), Credit: Number(row.credit) });
                rows.push({ Code: "", Account: "Total", Debit: Number(data.totalDebit), Credit: Number(data.totalCredit) });
            }
            else if (input.report === "profit-loss") {
                for (const row of data.income || [])
                    rows.push({ Section: "Income", Account: row.label, Amount: Number(row.amount) });
                for (const row of data.expense || [])
                    rows.push({ Section: "Expense", Account: row.label, Amount: Number(row.amount) });
                rows.push({ Section: "Summary", Account: "Net profit", Amount: Number(data.netProfit) });
            }
            else if (input.report === "balance-sheet") {
                for (const section of ["assets", "liabilities", "equity"]) {
                    for (const row of data[section] || [])
                        rows.push({ Section: section[0].toUpperCase() + section.slice(1), Account: row.label, Amount: Number(row.amount) });
                }
            }
            else if (input.report === "party-aging") {
                for (const row of data.rows || [])
                    rows.push({ Party: row.partyName, "0-30": Number(row.buckets["0-30"]), "31-60": Number(row.buckets["31-60"]), "61-90": Number(row.buckets["61-90"]), "91+": Number(row.buckets["91+"]), Total: Number(row.total) });
            }
            else if (input.report === "ledger") {
                rows.push({ Date: "", Reference: "", Party: "", Memo: "Opening balance", Debit: "", Credit: "", Balance: Number(data.openingBalance) });
                for (const row of data.rows || [])
                    rows.push({ Date: row.date, Reference: row.ref, Party: row.partyName, Memo: row.memo, Debit: Number(row.debit), Credit: Number(row.credit), Balance: Number(row.balance) });
                rows.push({ Date: "", Reference: "", Party: "", Memo: "Closing balance", Debit: "", Credit: "", Balance: Number(data.balance) });
            }
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "Report");
            contentBase64 = XLSX.write(workbook, { type: "base64", bookType: "xlsx" });
        }
        else {
            contentBase64 = Buffer.from(contentText, "utf8").toString("base64");
        }
        const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
        const extension = format === "xlsx" ? "xlsx" : format === "csv" ? "csv" : "pdf";
        if (format === "csv") {
            contentType = "text/csv";
        }
        else if (format === "xlsx") {
            contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        }
        const fileName = `${input.report}-${dateStamp}.${extension}`;
        const exportEvent = await this.outbox.enqueue(companyId, "report.export", {
            report: input.report,
            format,
            from: input.from ? input.from.toISOString() : null,
            to: input.to ? input.to.toISOString() : null,
            partyId: input.partyId || null,
            accountId: input.accountId || null,
            fileName,
            actorUserId
        });
        return {
            report: input.report,
            exportId: exportEvent.id,
            generatedAt: new Date(),
            format,
            fileName,
            contentType,
            contentBase64,
            period: {
                from: range.from ? range.from.toISOString() : null,
                to: range.to ? range.to.toISOString() : null
            },
            data
        };
    }
    rowsToCsv(headers, rows) {
        const cell = (value) => {
            const raw = value instanceof client_1.Prisma.Decimal ? value.toString() : value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "");
            return `"${raw.replace(/"/g, '""')}"`;
        };
        return [headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\n");
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, outbox_service_1.OutboxService])
], ReportsService);
//# sourceMappingURL=reports.service.js.map