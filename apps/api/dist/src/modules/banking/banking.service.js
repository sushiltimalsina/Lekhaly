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
exports.BankingService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../common/prisma/prisma.service");
const nepali_date_1 = require("../../common/date/nepali-date");
const crypto_1 = require("crypto");
const hungarian_1 = require("./hungarian");
const promises_1 = require("fs/promises");
const path = __importStar(require("path"));
const statement_parser_1 = require("./statement-parser");
let BankingService = class BankingService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async ensureBankAccount(user, accountId) {
        const account = await this.prisma.chartOfAccount.findFirst({
            where: { id: accountId, companyId: user.companyId }
        });
        if (!account)
            throw new common_1.BadRequestException("Account not found");
        if (account.type !== "asset") {
            throw new common_1.BadRequestException("Bank account must be an asset account");
        }
        return account;
    }
    async createBankAccount(user, input) {
        await this.ensureBankAccount(user, input.accountId);
        return this.prisma.bankAccount.create({
            data: {
                companyId: user.companyId,
                accountId: input.accountId,
                bankName: input.bankName,
                accountNumber: input.accountNumber
            }
        });
    }
    async listStatements(user, filters) {
        const where = { companyId: user.companyId };
        if (filters.bankAccountId)
            where.bankAccountId = filters.bankAccountId;
        if (filters.from || filters.to) {
            where.periodFrom = {};
            if (filters.from)
                where.periodFrom.gte = filters.from;
            if (filters.to)
                where.periodFrom.lte = filters.to;
        }
        return this.prisma.bankStatement.findMany({
            where,
            orderBy: { periodFrom: "desc" },
            skip: filters.skip || 0,
            take: filters.take || 50,
            include: { bankAccount: true }
        });
    }
    async getStatement(user, statementId) {
        const statement = await this.prisma.bankStatement.findFirst({
            where: { id: statementId, companyId: user.companyId },
            include: { bankAccount: true, lines: true }
        });
        if (!statement)
            throw new common_1.NotFoundException("Statement not found");
        return statement;
    }
    async createStatement(user, input) {
        const account = await this.prisma.bankAccount.findFirst({
            where: { id: input.bankAccountId, companyId: user.companyId }
        });
        if (!account)
            throw new common_1.BadRequestException("Bank account not found");
        const fromResolved = (0, nepali_date_1.resolveAdDate)(input.periodFrom, input.periodFromBs);
        const toResolved = (0, nepali_date_1.resolveAdDate)(input.periodTo, input.periodToBs);
        if (toResolved.date < fromResolved.date) {
            throw new common_1.BadRequestException("Invalid statement period");
        }
        return this.prisma.bankStatement.create({
            data: {
                companyId: user.companyId,
                bankAccountId: input.bankAccountId,
                periodFrom: fromResolved.date,
                periodFromBs: fromResolved.bs || null,
                periodTo: toResolved.date,
                periodToBs: toResolved.bs || null,
                openingBalance: new client_1.Prisma.Decimal(input.openingBalance),
                closingBalance: new client_1.Prisma.Decimal(input.closingBalance)
            }
        });
    }
    async addStatementLine(user, statementId, input) {
        const statement = await this.prisma.bankStatement.findFirst({
            where: { id: statementId, companyId: user.companyId }
        });
        if (!statement)
            throw new common_1.NotFoundException("Statement not found");
        const resolved = (0, nepali_date_1.resolveAdDate)(input.date, input.dateBs);
        const normalizedHash = (0, crypto_1.createHash)("sha256").update(JSON.stringify({
            date: resolved.date.toISOString(),
            description: input.description || "",
            amount: input.amount,
            debitCredit: input.debitCredit,
            reference: input.reference || ""
        })).digest("hex");
        const duplicate = await this.prisma.bankStatementLine.findFirst({
            where: { companyId: user.companyId, importHash: normalizedHash }
        });
        if (duplicate)
            throw new common_1.BadRequestException("Duplicate bank statement transaction");
        return this.prisma.bankStatementLine.create({
            data: {
                companyId: user.companyId,
                statementId: statement.id,
                date: resolved.date,
                dateBs: resolved.bs || null,
                description: input.description,
                amount: new client_1.Prisma.Decimal(input.amount),
                debitCredit: input.debitCredit,
                reference: input.reference || null,
                currency: input.currency?.toUpperCase() || "NPR",
                ...(input.rawData ? { rawData: JSON.parse(JSON.stringify(input.rawData)) } : {}),
                importHash: (0, crypto_1.createHash)("sha256").update(JSON.stringify({
                    date: resolved.date.toISOString(),
                    description: input.description || "",
                    amount: input.amount,
                    debitCredit: input.debitCredit,
                    reference: input.reference || ""
                })).digest("hex")
            }
        });
    }
    async reconcile(user, input) {
        const line = await this.prisma.bankStatementLine.findFirst({
            where: { id: input.statementLineId, companyId: user.companyId }
        });
        if (!line)
            throw new common_1.NotFoundException("Statement line not found");
        if (line.matchedVoucherId)
            throw new common_1.ForbiddenException("Line already matched");
        const voucher = await this.prisma.voucher.findFirst({
            where: { id: input.voucherId, companyId: user.companyId }
        });
        if (!voucher)
            throw new common_1.BadRequestException("Voucher not found");
        if (voucher.status !== "posted")
            throw new common_1.BadRequestException("Voucher not posted");
        if (input.voucherLineId) {
            const voucherLine = await this.prisma.voucherLine.findFirst({
                where: { id: input.voucherLineId, voucherId: voucher.id, companyId: user.companyId }
            });
            if (!voucherLine)
                throw new common_1.BadRequestException("Voucher line not found");
        }
        return this.prisma.bankStatementLine.update({
            where: { id: line.id },
            data: {
                matchedVoucherId: voucher.id,
                matchedLineId: input.voucherLineId || null
            }
        });
    }
    async unmatch(user, lineId) {
        const line = await this.prisma.bankStatementLine.findFirst({
            where: { id: lineId, companyId: user.companyId }
        });
        if (!line)
            throw new common_1.NotFoundException("Statement line not found");
        if (!line.matchedVoucherId)
            throw new common_1.BadRequestException("Line not matched");
        return this.prisma.bankStatementLine.update({
            where: { id: line.id },
            data: {
                matchedVoucherId: null,
                matchedLineId: null
            }
        });
    }
    async importStatement(user, input) {
        const account = await this.prisma.bankAccount.findFirst({ where: { id: input.bankAccountId, companyId: user.companyId } });
        if (!account)
            throw new common_1.BadRequestException("Bank account not found");
        const fromResolved = (0, nepali_date_1.resolveAdDate)(input.periodFrom, input.periodFromBs);
        const toResolved = (0, nepali_date_1.resolveAdDate)(input.periodTo, input.periodToBs);
        if (toResolved.date < fromResolved.date)
            throw new common_1.BadRequestException("Invalid statement period");
        return this.prisma.$transaction(async (tx) => {
            const statement = await tx.bankStatement.create({
                data: {
                    companyId: user.companyId,
                    bankAccountId: account.id,
                    periodFrom: fromResolved.date,
                    periodFromBs: fromResolved.bs || null,
                    periodTo: toResolved.date,
                    periodToBs: toResolved.bs || null,
                    openingBalance: new client_1.Prisma.Decimal(input.openingBalance),
                    closingBalance: new client_1.Prisma.Decimal(input.closingBalance)
                }
            });
            let imported = 0;
            let duplicates = 0;
            for (const line of input.lines) {
                const resolved = (0, nepali_date_1.resolveAdDate)(line.date, line.dateBs);
                const hash = (0, crypto_1.createHash)("sha256").update(JSON.stringify({
                    bankAccountId: account.id, date: resolved.date.toISOString(), description: line.description || "",
                    amount: line.amount, debitCredit: line.debitCredit, reference: line.reference || ""
                })).digest("hex");
                const duplicate = await tx.bankStatementLine.findFirst({ where: { companyId: user.companyId, importHash: hash } });
                if (duplicate) {
                    duplicates++;
                    continue;
                }
                await tx.bankStatementLine.create({
                    data: {
                        companyId: user.companyId, statementId: statement.id, date: resolved.date,
                        dateBs: resolved.bs || null, description: line.description, reference: line.reference || null,
                        amount: new client_1.Prisma.Decimal(line.amount), debitCredit: line.debitCredit,
                        currency: line.currency?.toUpperCase() || "NPR",
                        ...(line.rawData ? { rawData: JSON.parse(JSON.stringify(line.rawData)) } : {}),
                        importHash: hash
                    }
                });
                imported++;
            }
            return { statement, imported, duplicates, format: input.format };
        });
    }
    async uploadStatementDocument(user, statementId, file) {
        if (!file)
            throw new common_1.BadRequestException("No statement file uploaded");
        const statement = await this.prisma.bankStatement.findFirst({
            where: { id: statementId, companyId: user.companyId }
        });
        if (!statement)
            throw new common_1.NotFoundException("Statement not found");
        const mime = (file.mimetype || "").toLowerCase();
        if (!["text/csv", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf", "image/jpeg", "image/png"].includes(mime)) {
            throw new common_1.BadRequestException("Supported formats are CSV, XLS/XLSX, PDF, JPG, and PNG");
        }
        if (file.size > 25 * 1024 * 1024)
            throw new common_1.BadRequestException("Statement file exceeds 25 MB");
        const hash = (0, crypto_1.createHash)("sha256").update(file.buffer).digest("hex");
        const duplicateDocument = await this.prisma.bankStatementDocument.findFirst({
            where: { companyId: user.companyId, sha256: hash }
        });
        if (duplicateDocument)
            throw new common_1.BadRequestException("This statement document has already been uploaded");
        const ext = path.extname(file.originalname || "").toLowerCase() ||
            { "text/csv": ".csv", "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }[mime] ||
            ".bin";
        const storageKey = `bank-statements/${user.companyId}/${statementId}/${hash}${ext}`;
        const absolutePath = path.resolve(process.cwd(), "uploads", storageKey);
        await (0, promises_1.mkdir)(path.dirname(absolutePath), { recursive: true });
        await (0, promises_1.writeFile)(absolutePath, file.buffer);
        let parsedText = null;
        let parsed;
        try {
            if (mime === "text/csv") {
                parsedText = file.buffer.toString("utf8");
                parsed = (0, statement_parser_1.parseDelimited)(parsedText);
            }
            else if (mime.includes("spreadsheet") || mime === "application/vnd.ms-excel") {
                parsed = (0, statement_parser_1.parseSpreadsheet)(file.buffer);
                parsedText = JSON.stringify(parsed.lines);
            }
            else if (mime === "application/pdf") {
                const pdfParse = require("pdf-parse");
                const pdf = await pdfParse(file.buffer);
                parsedText = pdf.text;
                parsed = (0, statement_parser_1.parseTextForStatement)(pdf.text);
            }
            else {
                parsedText = await (0, statement_parser_1.ocrImage)(file.buffer);
                parsed = (0, statement_parser_1.parseTextForStatement)(parsedText);
            }
        }
        catch (error) {
            await this.prisma.bankStatementDocument.create({
                data: {
                    companyId: user.companyId, statementId, fileName: file.originalname || "statement",
                    mimeType: mime || "application/octet-stream", sizeBytes: file.size, sha256: hash,
                    storageKey, parsedText: null, parseStatus: "failed",
                    parseError: error?.message || "Document parsing failed"
                }
            });
            return { statementId, documentHash: hash, parseStatus: "failed", imported: 0, extracted: [], errors: [error?.message || "Document parsing failed"] };
        }
        let imported = 0;
        let duplicates = 0;
        const importedIds = [];
        await this.prisma.$transaction(async (tx) => {
            for (const line of parsed.lines) {
                if (!line.date)
                    continue;
                const date = new Date(`${line.date}T00:00:00.000Z`);
                if (Number.isNaN(date.getTime()))
                    continue;
                const hashForLine = (0, crypto_1.createHash)("sha256").update(JSON.stringify({
                    bankAccountId: statement.bankAccountId, date: date.toISOString(), description: line.description || "",
                    amount: line.amount, debitCredit: line.debitCredit, reference: line.reference || ""
                })).digest("hex");
                const duplicate = await tx.bankStatementLine.findFirst({ where: { companyId: user.companyId, importHash: hashForLine } });
                if (duplicate) {
                    duplicates++;
                    continue;
                }
                const created = await tx.bankStatementLine.create({
                    data: {
                        companyId: user.companyId, statementId, date,
                        description: line.description, reference: line.reference || null,
                        amount: new client_1.Prisma.Decimal(line.amount), debitCredit: line.debitCredit,
                        currency: line.currency?.toUpperCase() || "NPR", rawData: JSON.parse(JSON.stringify(line)),
                        importHash: hashForLine
                    }
                });
                importedIds.push(created.id);
                imported++;
            }
        });
        await this.prisma.bankStatementDocument.create({
            data: {
                companyId: user.companyId, statementId, fileName: file.originalname || "statement",
                mimeType: mime || "application/octet-stream", sizeBytes: file.size, sha256: hash,
                storageKey, parsedText, parseStatus: parsed.errors.length ? "completed_with_errors" : "completed",
                parseError: parsed.errors.length ? parsed.errors.join("; ") : null,
                extracted: JSON.parse(JSON.stringify({ lines: parsed.lines, importedIds, imported, duplicates, errors: parsed.errors }))
            }
        });
        return {
            statementId,
            documentHash: hash,
            parseStatus: parsed.errors.length ? "completed_with_errors" : "completed",
            imported,
            duplicates,
            extracted: parsed.lines,
            importedIds,
            errors: parsed.errors
        };
    }
    async createReconciliation(user, input) {
        const bankAccount = await this.prisma.bankAccount.findFirst({ where: { id: input.bankAccountId, companyId: user.companyId } });
        if (!bankAccount)
            throw new common_1.BadRequestException("Bank account not found");
        if (input.statementId) {
            const statement = await this.prisma.bankStatement.findFirst({ where: { id: input.statementId, companyId: user.companyId, bankAccountId: bankAccount.id } });
            if (!statement)
                throw new common_1.BadRequestException("Statement not found");
        }
        const session = await this.prisma.reconciliationSession.create({
            data: {
                companyId: user.companyId, bankAccountId: bankAccount.id, statementId: input.statementId,
                dateToleranceDays: input.dateToleranceDays ?? 7,
                amountTolerancePercent: new client_1.Prisma.Decimal(input.amountTolerancePercent ?? 1),
                matchThreshold: input.matchThreshold ?? 80,
                autoThreshold: input.autoThreshold ?? 95,
                createdByUserId: user.sub
            }
        });
        await this.prisma.reconciliationAuditEvent.create({
            data: { companyId: user.companyId, sessionId: session.id, actorUserId: user.sub, action: "session_created", details: { bankAccountId: bankAccount.id } }
        });
        return session;
    }
    async getReconciliation(user, id) {
        const session = await this.prisma.reconciliationSession.findFirst({
            where: { id, companyId: user.companyId },
            include: {
                matches: { include: { bankLine: true, voucher: true, voucherLine: true } },
                auditEvents: { orderBy: { createdAt: "desc" }, take: 100 }
            }
        });
        if (!session)
            throw new common_1.NotFoundException("Reconciliation session not found");
        return session;
    }
    textSimilarity(a, b) {
        if (!a || !b)
            return 50;
        const left = a.toLowerCase().trim();
        const right = b.toLowerCase().trim();
        if (left === right)
            return 100;
        if (!left || !right)
            return 50;
        if (left.includes(right) || right.includes(left))
            return 85;
        const leftTokens = new Set(left.split(/[^a-z0-9]+/).filter(Boolean));
        const rightTokens = new Set(right.split(/[^a-z0-9]+/).filter(Boolean));
        let intersection = 0;
        leftTokens.forEach(token => { if (rightTokens.has(token))
            intersection++; });
        const union = new Set([...leftTokens, ...rightTokens]).size;
        return union ? Math.round((intersection / union) * 100) : 50;
    }
    referenceSimilarity(a, b) {
        if (!a || !b)
            return 50;
        if (a.trim().toUpperCase() === b.trim().toUpperCase())
            return 100;
        if (a.includes(b) || b.includes(a))
            return 80;
        return 0;
    }
    scoreCandidate(bankLine, voucher, line, dateToleranceDays, amountTolerancePercent) {
        const bankAmount = Number(bankLine.amount);
        const ledgerAmount = Number(line.debit) > 0 ? Number(line.debit) : Number(line.credit);
        const amountDifference = Math.abs(bankAmount - ledgerAmount);
        const tolerance = ledgerAmount * (amountTolerancePercent / 100);
        if (amountDifference > Math.max(tolerance, 0.01)) {
            return { score: 0, explanation: { amount: "Outside configured amount tolerance", dateDifferenceDays: 0, referenceSimilarity: 0, descriptionSimilarity: 0, score: 0, confidence: "unmatched", alternatives: [] } };
        }
        const amountScore = amountDifference === 0 ? 100 : Math.max(0, 100 - (amountDifference / Math.max(tolerance, 0.01)) * 100);
        const dateDifference = Math.round(Math.abs(bankLine.date.getTime() - voucher.voucherDate.getTime()) / 86400000);
        if (dateDifference > dateToleranceDays) {
            return { score: 0, explanation: { amount: "Outside configured date window", dateDifferenceDays: dateDifference, referenceSimilarity: 0, descriptionSimilarity: 0, score: 0, confidence: "unmatched", alternatives: [] } };
        }
        const dateScore = dateToleranceDays === 0 ? (dateDifference === 0 ? 100 : 0) : Math.max(0, 100 - (dateDifference / dateToleranceDays) * 100);
        const referenceScore = this.referenceSimilarity(bankLine.reference, voucher.referenceNo);
        const descriptionScore = this.textSimilarity(bankLine.description, line.description || voucher.memo);
        const score = Math.round((amountScore * 0.40 + dateScore * 0.20 + referenceScore * 0.25 + descriptionScore * 0.15) * 100) / 100;
        return {
            score,
            explanation: {
                amount: amountDifference === 0 ? "Exact amount match" : `Amount difference ${amountDifference.toFixed(2)}`,
                dateDifferenceDays: dateDifference,
                referenceSimilarity: referenceScore,
                descriptionSimilarity: descriptionScore,
                amountSimilarity: Math.round(amountScore),
                dateSimilarity: Math.round(dateScore),
                score,
                confidence: score >= 95 ? "potential automatic" : score >= 80 ? "review" : "unmatched",
                alternatives: []
            }
        };
    }
    async runReconciliation(user, sessionId) {
        const session = await this.prisma.reconciliationSession.findFirst({
            where: { id: sessionId, companyId: user.companyId },
            include: { bankAccount: true }
        });
        if (!session)
            throw new common_1.NotFoundException("Reconciliation session not found");
        const bankWhere = {
            companyId: user.companyId,
            matchedVoucherId: null,
            reconciliationMatches: { none: {} }
        };
        if (session.statementId)
            bankWhere.statementId = session.statementId;
        else
            bankWhere.statement = { bankAccountId: session.bankAccountId };
        const bankLines = await this.prisma.bankStatementLine.findMany({ where: bankWhere });
        const vouchers = await this.prisma.voucher.findMany({
            where: {
                companyId: user.companyId,
                status: "posted",
                bankStatementLines: { none: {} },
                lines: { some: { accountId: session.bankAccount.accountId } }
            },
            include: { lines: { include: { account: true } } }
        });
        await this.prisma.reconciliationSession.update({ where: { id: session.id }, data: { status: "matching" } });
        const ledgerLines = vouchers.flatMap(voucher => voucher.lines.filter(line => line.accountId === session.bankAccount.accountId).map(line => ({ voucher, line })));
        const cost = bankLines.map(bankLine => ledgerLines.map(({ voucher, line }) => {
            const bankDebit = bankLine.debitCredit === "debit";
            const ledgerDebit = Number(line.debit) > 0;
            if (bankDebit === ledgerDebit)
                return 100;
            const candidate = this.scoreCandidate(bankLine, voucher, line, session.dateToleranceDays, Number(session.amountTolerancePercent));
            return candidate.score >= session.matchThreshold ? 100 - candidate.score : 100;
        }));
        const result = (0, hungarian_1.hungarian)(cost);
        const matches = [];
        for (const [bankIndex, ledgerIndex] of result.assignments) {
            const bankLine = bankLines[bankIndex];
            const { voucher, line } = ledgerLines[ledgerIndex];
            if (!bankLine || !voucher || !line)
                continue;
            const candidate = this.scoreCandidate(bankLine, voucher, line, session.dateToleranceDays, Number(session.amountTolerancePercent));
            if (candidate.score < session.matchThreshold)
                continue;
            const alternatives = ledgerLines
                .filter(item => item.voucher.id !== voucher.id)
                .map(item => ({
                voucherId: item.voucher.id,
                voucherNumber: item.voucher.voucherNumber,
                score: this.scoreCandidate(bankLine, item.voucher, item.line, session.dateToleranceDays, Number(session.amountTolerancePercent)).score
            }))
                .filter(item => item.score >= session.matchThreshold)
                .sort((a, b) => b.score - a.score)
                .slice(0, 3);
            candidate.explanation.alternatives = alternatives;
            const margin = alternatives.length ? candidate.score - alternatives[0].score : 100;
            let status = candidate.score >= 95 && margin >= 2 ? "exact" : "suggested";
            const match = await this.prisma.reconciliationMatch.create({
                data: {
                    companyId: user.companyId, sessionId: session.id, bankLineId: bankLine.id,
                    voucherId: voucher.id, voucherLineId: line.id, status,
                    similarityScore: new client_1.Prisma.Decimal(candidate.score),
                    confidence: candidate.explanation.confidence,
                    explanation: candidate.explanation
                }
            });
            matches.push(match);
        }
        await this.prisma.reconciliationSession.update({ where: { id: session.id }, data: { status: "review" } });
        await this.prisma.reconciliationAuditEvent.create({
            data: { companyId: user.companyId, sessionId: session.id, actorUserId: user.sub, action: "matching_completed", details: { matchCount: matches.length, totalCost: result.totalCost } }
        });
        return { sessionId: session.id, matchCount: matches.length, totalCost: result.totalCost, matches };
    }
    async controlledMatch(user, input) {
        const session = await this.prisma.reconciliationSession.findFirst({
            where: { id: input.sessionId, companyId: user.companyId }
        });
        if (!session)
            throw new common_1.NotFoundException("Reconciliation session not found");
        const voucher = await this.prisma.voucher.findFirst({
            where: { id: input.voucherId, companyId: user.companyId, status: "posted" }
        });
        if (!voucher)
            throw new common_1.BadRequestException("Voucher not found or not posted");
        if (input.voucherLineId) {
            const voucherLine = await this.prisma.voucherLine.findFirst({
                where: { id: input.voucherLineId, voucherId: voucher.id, companyId: user.companyId }
            });
            if (!voucherLine)
                throw new common_1.BadRequestException("Voucher line not found");
        }
        return this.prisma.$transaction(async (tx) => {
            const created = [];
            for (const allocation of input.allocations) {
                const bankLine = await tx.bankStatementLine.findFirst({
                    where: { id: allocation.bankLineId, companyId: user.companyId, matchedVoucherId: null }
                });
                if (!bankLine)
                    throw new common_1.BadRequestException("Bank line not found or already matched");
                if (allocation.amount > Number(bankLine.amount) && input.matchKind !== "partial") {
                    throw new common_1.BadRequestException("Allocation cannot exceed bank transaction amount");
                }
                const match = await tx.reconciliationMatch.create({
                    data: {
                        companyId: user.companyId,
                        sessionId: session.id,
                        bankLineId: bankLine.id,
                        voucherId: voucher.id,
                        voucherLineId: input.voucherLineId || null,
                        status: "manual",
                        matchKind: input.matchKind,
                        allocatedAmount: new client_1.Prisma.Decimal(allocation.amount),
                        similarityScore: new client_1.Prisma.Decimal(100),
                        confidence: "controlled_manual",
                        explanation: {
                            amount: `Controlled ${input.matchKind} allocation`,
                            allocatedAmount: allocation.amount,
                            requiresReview: true,
                            alternatives: []
                        },
                        acceptedByUserId: user.sub
                    }
                });
                await tx.bankStatementLine.update({
                    where: { id: bankLine.id },
                    data: { matchedVoucherId: voucher.id, matchedLineId: input.voucherLineId || null }
                });
                created.push(match);
            }
            await tx.reconciliationAuditEvent.create({
                data: {
                    companyId: user.companyId,
                    sessionId: session.id,
                    actorUserId: user.sub,
                    action: "controlled_match_created",
                    details: { matchKind: input.matchKind, voucherId: voucher.id, allocations: input.allocations }
                }
            });
            return { matchKind: input.matchKind, matches: created };
        });
    }
    async reviewReconciliationMatch(user, matchId, input) {
        const match = await this.prisma.reconciliationMatch.findFirst({
            where: { id: matchId, companyId: user.companyId },
            include: { bankLine: true, session: true }
        });
        if (!match)
            throw new common_1.NotFoundException("Reconciliation match not found");
        if (match.status === "accepted")
            throw new common_1.ForbiddenException("Match already accepted");
        return this.prisma.$transaction(async (tx) => {
            let voucherId = match.voucherId;
            let voucherLineId = match.voucherLineId;
            if (input.action === "manual") {
                if (!input.voucherId)
                    throw new common_1.BadRequestException("voucherId is required for manual matching");
                voucherId = input.voucherId;
                voucherLineId = input.voucherLineId || null;
            }
            const voucher = await tx.voucher.findFirst({ where: { id: voucherId, companyId: user.companyId, status: "posted" } });
            if (!voucher)
                throw new common_1.BadRequestException("Voucher not found or not posted");
            if (input.action === "reject") {
                const rejected = await tx.reconciliationMatch.update({
                    where: { id: match.id },
                    data: { status: "rejected", rejectedByUserId: user.sub }
                });
                await tx.reconciliationAuditEvent.create({ data: { companyId: user.companyId, sessionId: match.sessionId, matchId: match.id, actorUserId: user.sub, action: "match_rejected", details: {} } });
                return rejected;
            }
            await tx.bankStatementLine.update({
                where: { id: match.bankLineId },
                data: { matchedVoucherId: voucherId, matchedLineId: voucherLineId }
            });
            const accepted = await tx.reconciliationMatch.update({
                where: { id: match.id },
                data: {
                    status: input.action === "manual" ? "manual" : "accepted",
                    voucherId,
                    voucherLineId,
                    acceptedByUserId: user.sub
                }
            });
            await tx.reconciliationAuditEvent.create({
                data: {
                    companyId: user.companyId,
                    sessionId: match.sessionId,
                    matchId: match.id,
                    actorUserId: user.sub,
                    action: input.action === "manual" ? "manual_match_accepted" : "match_accepted",
                    details: { voucherId, voucherLineId }
                }
            });
            return accepted;
        });
    }
    async connectBankSync(user, input) {
        if (input.bankAccountId) {
            const account = await this.prisma.bankAccount.findFirst({
                where: { id: input.bankAccountId, companyId: user.companyId }
            });
            if (!account)
                throw new common_1.BadRequestException("Bank account not found");
        }
        return {
            provider: input.provider,
            status: "pending",
            message: "Bank sync integration is not enabled yet"
        };
    }
    async syncStatus(user) {
        return {
            status: "not_configured",
            lastSyncedAt: null
        };
    }
    async refreshSync(user) {
        return {
            status: "queued",
            message: "Sync refresh is not enabled yet"
        };
    }
};
exports.BankingService = BankingService;
exports.BankingService = BankingService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], BankingService);
//# sourceMappingURL=banking.service.js.map