import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { inheritedPurpose } from "../accounts/account-purpose";
import type { AuthUser } from "../../common/auth/auth.types";
import { resolveAdDate } from "../../common/date/nepali-date";
import { createHash } from "crypto";
import { hungarian } from "./hungarian";
import { mkdir, writeFile } from "fs/promises";
import * as path from "path";
import { ocrImage, parseDelimited, parseSpreadsheet, parseTextForStatement } from "./statement-parser";

@Injectable()
export class BankingService {
  constructor(private prisma: PrismaService) {}

  private async ensureBankAccount(user: AuthUser, accountId: string) {
    const account = await this.prisma.chartOfAccount.findFirst({
      where: { id: accountId, companyId: user.companyId }
    });
    if (!account) throw new BadRequestException("Account not found");
    if (account.type !== "asset") {
      throw new BadRequestException("Bank account must be an asset account");
    }
    if (!account.isPostable || account.isGroup) throw new BadRequestException("Choose an active postable asset ledger for a bank account");
    if (account.isActive === false) throw new BadRequestException("Bank account ledger must be active");
    return account;
  }

  async createBankAccount(
    user: AuthUser,
    input: { accountId: string; bankName?: string; accountNumber?: string }
  ) {
    await this.ensureBankAccount(user, input.accountId);
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({ where: { id: input.accountId, companyId: user.companyId } });
      if (!account) throw new BadRequestException("Account not found");
      const ancestors: Array<{ controlPurpose: any; purposeOverride: boolean }> = [];
      let parentId = account.parentId;
      while (parentId) {
        const parent = await tx.chartOfAccount.findFirst({ where: { id: parentId, companyId: user.companyId }, select: { parentId: true, controlPurpose: true, purposeOverride: true } });
        if (!parent) break;
        ancestors.push(parent);
        parentId = parent.parentId;
      }
      const inherited = inheritedPurpose(account.type, ancestors);
      const purposeOverride = account.purposeOverride ? account.controlPurpose !== "bank" : inherited !== "bank";
      if (account.controlPurpose !== "bank" || account.purposeOverride !== purposeOverride) {
        await tx.chartOfAccount.update({ where: { id: input.accountId }, data: { controlPurpose: "bank", purposeOverride } });
        await tx.auditLog.create({ data: { companyId: user.companyId, actorType: "user", actorUserId: user.sub, action: "account_purpose_or_parent_changed", entityType: "ChartOfAccount", entityId: input.accountId } });
      }
      return tx.bankAccount.create({
        data: {
          companyId: user.companyId,
          accountId: input.accountId,
          bankName: input.bankName,
          accountNumber: input.accountNumber
        },
        include: { account: { select: { id: true, code: true, name: true, isActive: true } } }
      });
    });
  }

  async listBankAccounts(user: AuthUser) {
    return this.prisma.bankAccount.findMany({
      where: { companyId: user.companyId },
      orderBy: [{ bankName: "asc" }, { account: { code: "asc" } }],
      include: { account: { select: { id: true, code: true, name: true, isActive: true, controlPurpose: true } } }
    });
  }

  async listStatements(
    user: AuthUser,
    filters: { bankAccountId?: string; from?: Date; to?: Date; skip?: number; take?: number }
  ) {
    const where: Prisma.BankStatementWhereInput = { companyId: user.companyId };
    if (filters.bankAccountId) where.bankAccountId = filters.bankAccountId;
    if (filters.from || filters.to) {
      where.periodFrom = {};
      if (filters.from) (where.periodFrom as Prisma.DateTimeFilter).gte = filters.from;
      if (filters.to) (where.periodFrom as Prisma.DateTimeFilter).lte = filters.to;
    }

    return this.prisma.bankStatement.findMany({
      where,
      orderBy: { periodFrom: "desc" },
      skip: filters.skip || 0,
      take: filters.take || 50,
      include: { bankAccount: true }
    });
  }

  async getStatement(user: AuthUser, statementId: string) {
    const statement = await this.prisma.bankStatement.findFirst({
      where: { id: statementId, companyId: user.companyId },
      include: { bankAccount: true, lines: true }
    });
    if (!statement) throw new NotFoundException("Statement not found");
    return statement;
  }

  async createStatement(
    user: AuthUser,
    input: {
      bankAccountId: string;
      periodFrom?: Date;
      periodFromBs?: string;
      periodTo?: Date;
      periodToBs?: string;
      openingBalance: number;
      closingBalance: number;
    }
  ) {
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: input.bankAccountId, companyId: user.companyId }
    });
    if (!account) throw new BadRequestException("Bank account not found");

    const fromResolved = resolveAdDate(input.periodFrom, input.periodFromBs);
    const toResolved = resolveAdDate(input.periodTo, input.periodToBs);
    if (toResolved.date < fromResolved.date) {
      throw new BadRequestException("Invalid statement period");
    }

    return this.prisma.bankStatement.create({
      data: {
        companyId: user.companyId,
        bankAccountId: input.bankAccountId,
        periodFrom: fromResolved.date,
        periodFromBs: fromResolved.bs || null,
        periodTo: toResolved.date,
        periodToBs: toResolved.bs || null,
        openingBalance: new Prisma.Decimal(input.openingBalance),
        closingBalance: new Prisma.Decimal(input.closingBalance)
      }
    });
  }

  async addStatementLine(
    user: AuthUser,
    statementId: string,
    input: { date?: Date; dateBs?: string; description?: string; amount: number; debitCredit: "debit" | "credit"; reference?: string; currency?: string; rawData?: Record<string, unknown> }
  ) {
    const statement = await this.prisma.bankStatement.findFirst({
      where: { id: statementId, companyId: user.companyId }
    });
    if (!statement) throw new NotFoundException("Statement not found");

    const resolved = resolveAdDate(input.date, input.dateBs);
    const normalizedHash = createHash("sha256").update(JSON.stringify({
      date: resolved.date.toISOString(),
      description: input.description || "",
      amount: input.amount,
      debitCredit: input.debitCredit,
      reference: input.reference || ""
    })).digest("hex");
    const duplicate = await this.prisma.bankStatementLine.findFirst({
      where: { companyId: user.companyId, importHash: normalizedHash }
    });
    if (duplicate) throw new BadRequestException("Duplicate bank statement transaction");
    return this.prisma.bankStatementLine.create({
      data: {
        companyId: user.companyId,
        statementId: statement.id,
        date: resolved.date,
        dateBs: resolved.bs || null,
        description: input.description,
        amount: new Prisma.Decimal(input.amount),
        debitCredit: input.debitCredit,
        reference: input.reference || null,
        currency: input.currency?.toUpperCase() || "NPR",
        ...(input.rawData ? { rawData: JSON.parse(JSON.stringify(input.rawData)) as Prisma.InputJsonValue } : {}),
        importHash: createHash("sha256").update(JSON.stringify({
          date: resolved.date.toISOString(),
          description: input.description || "",
          amount: input.amount,
          debitCredit: input.debitCredit,
          reference: input.reference || ""
        })).digest("hex")
      }
    });
  }

  async reconcile(
    user: AuthUser,
    input: { statementLineId: string; voucherId: string; voucherLineId?: string }
  ) {
    const line = await this.prisma.bankStatementLine.findFirst({
      where: { id: input.statementLineId, companyId: user.companyId }
    });
    if (!line) throw new NotFoundException("Statement line not found");
    if (line.matchedVoucherId) throw new ForbiddenException("Line already matched");

    const voucher = await this.prisma.voucher.findFirst({
      where: { id: input.voucherId, companyId: user.companyId }
    });
    if (!voucher) throw new BadRequestException("Voucher not found");
    if (voucher.status !== "posted") throw new BadRequestException("Voucher not posted");

    if (input.voucherLineId) {
      const voucherLine = await this.prisma.voucherLine.findFirst({
        where: { id: input.voucherLineId, voucherId: voucher.id, companyId: user.companyId }
      });
      if (!voucherLine) throw new BadRequestException("Voucher line not found");
    }

    return this.prisma.bankStatementLine.update({
      where: { id: line.id },
      data: {
        matchedVoucherId: voucher.id,
        matchedLineId: input.voucherLineId || null
      }
    });
  }

  async unmatch(user: AuthUser, lineId: string) {
    const line = await this.prisma.bankStatementLine.findFirst({
      where: { id: lineId, companyId: user.companyId }
    });
    if (!line) throw new NotFoundException("Statement line not found");
    if (!line.matchedVoucherId) throw new BadRequestException("Line not matched");

    return this.prisma.bankStatementLine.update({
      where: { id: line.id },
      data: {
        matchedVoucherId: null,
        matchedLineId: null
      }
    });
  }

  async importStatement(
    user: AuthUser,
    input: {
      bankAccountId: string;
      periodFrom?: Date; periodFromBs?: string; periodTo?: Date; periodToBs?: string;
      openingBalance: number; closingBalance: number;
      format: "csv" | "xlsx" | "json";
      lines: Array<{ date?: Date; dateBs?: string; description?: string; amount: number; debitCredit: "debit" | "credit"; reference?: string; currency?: string; rawData?: Record<string, unknown> }>;
    }
  ) {
    const account = await this.prisma.bankAccount.findFirst({ where: { id: input.bankAccountId, companyId: user.companyId } });
    if (!account) throw new BadRequestException("Bank account not found");
    const fromResolved = resolveAdDate(input.periodFrom, input.periodFromBs);
    const toResolved = resolveAdDate(input.periodTo, input.periodToBs);
    if (toResolved.date < fromResolved.date) throw new BadRequestException("Invalid statement period");

    return this.prisma.$transaction(async tx => {
      const statement = await tx.bankStatement.create({
        data: {
          companyId: user.companyId,
          bankAccountId: account.id,
          periodFrom: fromResolved.date,
          periodFromBs: fromResolved.bs || null,
          periodTo: toResolved.date,
          periodToBs: toResolved.bs || null,
          openingBalance: new Prisma.Decimal(input.openingBalance),
          closingBalance: new Prisma.Decimal(input.closingBalance)
        }
      });

      let imported = 0;
      let duplicates = 0;
      for (const line of input.lines) {
        const resolved = resolveAdDate(line.date, line.dateBs);
        const hash = createHash("sha256").update(JSON.stringify({
          bankAccountId: account.id, date: resolved.date.toISOString(), description: line.description || "",
          amount: line.amount, debitCredit: line.debitCredit, reference: line.reference || ""
        })).digest("hex");
        const duplicate = await tx.bankStatementLine.findFirst({ where: { companyId: user.companyId, importHash: hash } });
        if (duplicate) { duplicates++; continue; }
        await tx.bankStatementLine.create({
          data: {
            companyId: user.companyId, statementId: statement.id, date: resolved.date,
            dateBs: resolved.bs || null, description: line.description, reference: line.reference || null,
            amount: new Prisma.Decimal(line.amount), debitCredit: line.debitCredit,
            currency: line.currency?.toUpperCase() || "NPR",
            ...(line.rawData ? { rawData: JSON.parse(JSON.stringify(line.rawData)) as Prisma.InputJsonValue } : {}),
            importHash: hash
          }
        });
        imported++;
      }
      return { statement, imported, duplicates, format: input.format };
    });
  }

  async uploadStatementDocument(
    user: AuthUser,
    statementId: string,
    file: Express.Multer.File
  ) {
    if (!file) throw new BadRequestException("No statement file uploaded");
    const statement = await this.prisma.bankStatement.findFirst({
      where: { id: statementId, companyId: user.companyId }
    });
    if (!statement) throw new NotFoundException("Statement not found");

    const mime = (file.mimetype || "").toLowerCase();
    if (!["text/csv", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf", "image/jpeg", "image/png"].includes(mime)) {
      throw new BadRequestException("Supported formats are CSV, XLS/XLSX, PDF, JPG, and PNG");
    }
    if (file.size > 25 * 1024 * 1024) throw new BadRequestException("Statement file exceeds 25 MB");

    const hash = createHash("sha256").update(file.buffer).digest("hex");
    const duplicateDocument = await this.prisma.bankStatementDocument.findFirst({
      where: { companyId: user.companyId, sha256: hash }
    });
    if (duplicateDocument) throw new BadRequestException("This statement document has already been uploaded");

    const ext = path.extname(file.originalname || "").toLowerCase() ||
      ({ "text/csv": ".csv", "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" } as Record<string, string>)[mime] ||
      ".bin";
    const storageKey = `bank-statements/${user.companyId}/${statementId}/${hash}${ext}`;
    const absolutePath = path.resolve(process.cwd(), "uploads", storageKey);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, file.buffer);

    let parsedText: string | null = null;
    let parsed: { lines: Array<{ date?: string; description?: string; amount: number; debitCredit: "debit" | "credit"; reference?: string; currency?: string }>; errors: string[] };

    try {
      if (mime === "text/csv") {
        parsedText = file.buffer.toString("utf8");
        parsed = parseDelimited(parsedText);
      } else if (mime.includes("spreadsheet") || mime === "application/vnd.ms-excel") {
        parsed = parseSpreadsheet(file.buffer);
        parsedText = JSON.stringify(parsed.lines);
      } else if (mime === "application/pdf") {
        const pdfParse = require("pdf-parse") as (buffer: Buffer) => Promise<{ text: string }>;
        const pdf = await pdfParse(file.buffer);
        parsedText = pdf.text;
        parsed = parseTextForStatement(pdf.text);
      } else {
        parsedText = await ocrImage(file.buffer);
        parsed = parseTextForStatement(parsedText);
      }
    } catch (error: any) {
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
    const importedIds: string[] = [];
    await this.prisma.$transaction(async tx => {
      for (const line of parsed.lines) {
        if (!line.date) continue;
        const date = new Date(`${line.date}T00:00:00.000Z`);
        if (Number.isNaN(date.getTime())) continue;
        const hashForLine = createHash("sha256").update(JSON.stringify({
          bankAccountId: statement.bankAccountId, date: date.toISOString(), description: line.description || "",
          amount: line.amount, debitCredit: line.debitCredit, reference: line.reference || ""
        })).digest("hex");
        const duplicate = await tx.bankStatementLine.findFirst({ where: { companyId: user.companyId, importHash: hashForLine } });
        if (duplicate) { duplicates++; continue; }
        const created = await tx.bankStatementLine.create({
          data: {
            companyId: user.companyId, statementId, date,
            description: line.description, reference: line.reference || null,
            amount: new Prisma.Decimal(line.amount), debitCredit: line.debitCredit,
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

  async createReconciliation(
    user: AuthUser,
    input: { bankAccountId: string; statementId?: string; dateToleranceDays?: number; amountTolerancePercent?: number; matchThreshold?: number; autoThreshold?: number }
  ) {
    const bankAccount = await this.prisma.bankAccount.findFirst({ where: { id: input.bankAccountId, companyId: user.companyId } });
    if (!bankAccount) throw new BadRequestException("Bank account not found");
    if (input.statementId) {
      const statement = await this.prisma.bankStatement.findFirst({ where: { id: input.statementId, companyId: user.companyId, bankAccountId: bankAccount.id } });
      if (!statement) throw new BadRequestException("Statement not found");
    }
    const session = await this.prisma.reconciliationSession.create({
      data: {
        companyId: user.companyId, bankAccountId: bankAccount.id, statementId: input.statementId,
        dateToleranceDays: input.dateToleranceDays ?? 7,
        amountTolerancePercent: new Prisma.Decimal(input.amountTolerancePercent ?? 1),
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

  async getReconciliation(user: AuthUser, id: string) {
    const session = await this.prisma.reconciliationSession.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        matches: { include: { bankLine: true, voucher: true, voucherLine: true } },
        auditEvents: { orderBy: { createdAt: "desc" }, take: 100 }
      }
    });
    if (!session) throw new NotFoundException("Reconciliation session not found");
    return session;
  }

  private textSimilarity(a?: string | null, b?: string | null): number {
    if (!a || !b) return 50;
    const left = a.toLowerCase().trim();
    const right = b.toLowerCase().trim();
    if (left === right) return 100;
    if (!left || !right) return 50;
    if (left.includes(right) || right.includes(left)) return 85;
    const leftTokens = new Set(left.split(/[^a-z0-9]+/).filter(Boolean));
    const rightTokens = new Set(right.split(/[^a-z0-9]+/).filter(Boolean));
    let intersection = 0;
    leftTokens.forEach(token => { if (rightTokens.has(token)) intersection++; });
    const union = new Set([...leftTokens, ...rightTokens]).size;
    return union ? Math.round((intersection / union) * 100) : 50;
  }

  private referenceSimilarity(a?: string | null, b?: string | null): number {
    if (!a || !b) return 50;
    if (a.trim().toUpperCase() === b.trim().toUpperCase()) return 100;
    if (a.includes(b) || b.includes(a)) return 80;
    return 0;
  }

  private scoreCandidate(
    bankLine: { amount: Prisma.Decimal; date: Date; description: string | null; reference: string | null; debitCredit: string },
    voucher: { voucherDate: Date; referenceNo: string | null; memo: string | null; lines: Array<{ debit: Prisma.Decimal; credit: Prisma.Decimal; description: string | null }> },
    line: { debit: Prisma.Decimal; credit: Prisma.Decimal; description: string | null },
    dateToleranceDays: number,
    amountTolerancePercent: number
  ) {
    const bankAmount = Number(bankLine.amount);
    const ledgerAmount = Number(line.debit) > 0 ? Number(line.debit) : Number(line.credit);
    const amountDifference = Math.abs(bankAmount - ledgerAmount);
    const tolerance = ledgerAmount * (amountTolerancePercent / 100);
    if (amountDifference > Math.max(tolerance, 0.01)) {
      return { score: 0, explanation: { amount: "Outside configured amount tolerance", dateDifferenceDays: 0, referenceSimilarity: 0, descriptionSimilarity: 0, score: 0, confidence: "unmatched", alternatives: [] as Array<{ voucherId: string; voucherNumber: string | null; score: number }> } };
    }
    const amountScore = amountDifference === 0 ? 100 : Math.max(0, 100 - (amountDifference / Math.max(tolerance, 0.01)) * 100);
    const dateDifference = Math.round(Math.abs(bankLine.date.getTime() - voucher.voucherDate.getTime()) / 86400000);
    if (dateDifference > dateToleranceDays) {
      return { score: 0, explanation: { amount: "Outside configured date window", dateDifferenceDays: dateDifference, referenceSimilarity: 0, descriptionSimilarity: 0, score: 0, confidence: "unmatched", alternatives: [] as Array<{ voucherId: string; voucherNumber: string | null; score: number }> } };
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
        alternatives: [] as Array<{ voucherId: string; voucherNumber: string | null; score: number }>
      }
    };
  }

  async runReconciliation(user: AuthUser, sessionId: string) {
    const session = await this.prisma.reconciliationSession.findFirst({
      where: { id: sessionId, companyId: user.companyId },
      include: { bankAccount: true }
    });
    if (!session) throw new NotFoundException("Reconciliation session not found");

    const bankWhere: Prisma.BankStatementLineWhereInput = {
      companyId: user.companyId,
      matchedVoucherId: null,
      reconciliationMatches: { none: {} }
    };
    if (session.statementId) bankWhere.statementId = session.statementId;
    else bankWhere.statement = { bankAccountId: session.bankAccountId };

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
    const ledgerLines = vouchers.flatMap(voucher =>
      voucher.lines.filter(line => line.accountId === session.bankAccount.accountId).map(line => ({ voucher, line }))
    );
    const cost: number[][] = bankLines.map(bankLine =>
      ledgerLines.map(({ voucher, line }) => {
        const bankDebit = bankLine.debitCredit === "debit";
        const ledgerDebit = Number(line.debit) > 0;
        if (bankDebit === ledgerDebit) return 100;
        const candidate = this.scoreCandidate(
          bankLine,
          voucher,
          line,
          session.dateToleranceDays,
          Number(session.amountTolerancePercent)
        );
        return candidate.score >= session.matchThreshold ? 100 - candidate.score : 100;
      })
    );
    const result = hungarian(cost);
    const matches: Array<any> = [];
    for (const [bankIndex, ledgerIndex] of result.assignments) {
      const bankLine = bankLines[bankIndex];
      const { voucher, line } = ledgerLines[ledgerIndex];
      if (!bankLine || !voucher || !line) continue;
      const candidate = this.scoreCandidate(bankLine, voucher, line, session.dateToleranceDays, Number(session.amountTolerancePercent));
      if (candidate.score < session.matchThreshold) continue;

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
      let status: "suggested" | "exact" = candidate.score >= 95 && margin >= 2 ? "exact" : "suggested";

      const match = await this.prisma.reconciliationMatch.create({
        data: {
          companyId: user.companyId, sessionId: session.id, bankLineId: bankLine.id,
          voucherId: voucher.id, voucherLineId: line.id, status,
          similarityScore: new Prisma.Decimal(candidate.score),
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

  async controlledMatch(
    user: AuthUser,
    input: {
      sessionId: string;
      voucherId: string;
      voucherLineId?: string;
      matchKind: "split" | "partial" | "multiple_bank_to_one" | "bank_fee" | "combined_deposit";
      allocations: Array<{ bankLineId: string; amount: number }>;
    }
  ) {
    const session = await this.prisma.reconciliationSession.findFirst({
      where: { id: input.sessionId, companyId: user.companyId }
    });
    if (!session) throw new NotFoundException("Reconciliation session not found");
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: input.voucherId, companyId: user.companyId, status: "posted" }
    });
    if (!voucher) throw new BadRequestException("Voucher not found or not posted");
    if (input.voucherLineId) {
      const voucherLine = await this.prisma.voucherLine.findFirst({
        where: { id: input.voucherLineId, voucherId: voucher.id, companyId: user.companyId }
      });
      if (!voucherLine) throw new BadRequestException("Voucher line not found");
    }

    return this.prisma.$transaction(async tx => {
      const created: any[] = [];
      for (const allocation of input.allocations) {
        const bankLine = await tx.bankStatementLine.findFirst({
          where: { id: allocation.bankLineId, companyId: user.companyId, matchedVoucherId: null }
        });
        if (!bankLine) throw new BadRequestException("Bank line not found or already matched");
        if (allocation.amount > Number(bankLine.amount) && input.matchKind !== "partial") {
          throw new BadRequestException("Allocation cannot exceed bank transaction amount");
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
            allocatedAmount: new Prisma.Decimal(allocation.amount),
            similarityScore: new Prisma.Decimal(100),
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

  async reviewReconciliationMatch(
    user: AuthUser,
    matchId: string,
    input: { action: "accept" | "reject" | "manual"; voucherId?: string; voucherLineId?: string }
  ) {
    const match = await this.prisma.reconciliationMatch.findFirst({
      where: { id: matchId, companyId: user.companyId },
      include: { bankLine: true, session: true }
    });
    if (!match) throw new NotFoundException("Reconciliation match not found");
    if (match.status === "accepted") throw new ForbiddenException("Match already accepted");

    return this.prisma.$transaction(async tx => {
      let voucherId = match.voucherId;
      let voucherLineId = match.voucherLineId;
      if (input.action === "manual") {
        if (!input.voucherId) throw new BadRequestException("voucherId is required for manual matching");
        voucherId = input.voucherId;
        voucherLineId = input.voucherLineId || null;
      }
      const voucher = await tx.voucher.findFirst({ where: { id: voucherId, companyId: user.companyId, status: "posted" } });
      if (!voucher) throw new BadRequestException("Voucher not found or not posted");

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

  async connectBankSync(user: AuthUser, input: { provider: string; bankAccountId?: string }) {
    if (input.bankAccountId) {
      const account = await this.prisma.bankAccount.findFirst({
        where: { id: input.bankAccountId, companyId: user.companyId }
      });
      if (!account) throw new BadRequestException("Bank account not found");
    }

    return {
      provider: input.provider,
      status: "pending",
      message: "Bank sync integration is not enabled yet"
    };
  }

  async syncStatus(user: AuthUser) {
    return {
      status: "not_configured",
      lastSyncedAt: null
    };
  }

  async refreshSync(user: AuthUser) {
    return {
      status: "queued",
      message: "Sync refresh is not enabled yet"
    };
  }
}
