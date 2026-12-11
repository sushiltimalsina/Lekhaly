import { Injectable, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuditReportQuery, ReportPageQuery } from "./dto/operations-report.schemas";
import { accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod } from "./reporting-period";

@Injectable()
export class ControlReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async voucherCandidates(companyId: string, report: "number-gaps" | "duplicate-references", query: ReportPageQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const history = postedVoucherWhere(companyId);
      const where: Prisma.VoucherWhereInput = {
        AND: [history, accountingDateWhere(period)],
        ...(report === "number-gaps" ? { voucherNumber: { not: null } }
          : { voucherType: { not: "reversal" }, partyId: { not: null },
            OR: [{ vendorInvoiceNo: { not: null } }, { referenceNo: { not: null } }] })
      };
      if (await db.voucher.count({ where }) > 20_000) {
        throw new UnprocessableEntityException("Control report exceeds 20,000 vouchers. Select a shorter period.");
      }
      const vouchers = await db.voucher.findMany({
        where,
        orderBy: [{ voucherDate: "asc" }, { id: "asc" }],
        select: {
          id: true, voucherNumber: true, voucherType: true, fiscalSessionId: true, partyId: true,
          vendorInvoiceNo: true, referenceNo: true, voucherDate: true, status: true
        }
      });
      const unrecognized: string[] = [];
      const numberRows: { series: string; fiscalSessionId: string | null; from: number; to: number; beforeId: string; afterId: string }[] = [];
      const references = new Map<string, { reference: string; partyId: string; vouchers: typeof vouchers }>();
      if (report === "number-gaps") {
        const series = new Map<string, { name: string; fiscalSessionId: string | null; vouchers: Map<number, string> }>();
        for (const voucher of vouchers) {
          const match = /^([A-Za-z][A-Za-z-]*-)(\d+)(-\d{2}\/\d{2})?$/.exec(voucher.voucherNumber ?? "");
          if (!match || !Number.isSafeInteger(Number(match[2]))) {
            unrecognized.push(voucher.id);
            continue;
          }
          const name = `${match[1]}[sequence]${match[3] ?? ""}`;
          const key = JSON.stringify([voucher.voucherType, voucher.fiscalSessionId, name]);
          const register = series.get(key) ?? { name, fiscalSessionId: voucher.fiscalSessionId, vouchers: new Map<number, string>() };
          register.vouchers.set(Number(match[2]), voucher.id);
          series.set(key, register);
        }
        for (const register of series.values()) {
          const numbers = [...register.vouchers].sort(([a], [b]) => a - b);
          for (let i = 1; i < numbers.length; i++) {
            const [previous, beforeId] = numbers[i - 1];
            const [current, afterId] = numbers[i];
            if (current - previous > 1) numberRows.push({
              series: register.name, fiscalSessionId: register.fiscalSessionId, from: previous + 1, to: current - 1, beforeId, afterId
            });
          }
        }
        numberRows.sort((a, b) => a.series.localeCompare(b.series) || (a.fiscalSessionId ?? "").localeCompare(b.fiscalSessionId ?? "") || a.from - b.from);
      } else {
        for (const voucher of vouchers) {
          const reference = (voucher.vendorInvoiceNo || voucher.referenceNo)?.trim();
          if (!reference || !voucher.partyId) continue;
          const key = JSON.stringify([voucher.fiscalSessionId, voucher.voucherType, voucher.partyId, reference.toLowerCase()]);
          const entry = references.get(key) ?? { reference, partyId: voucher.partyId, vouchers: [] };
          entry.vouchers.push(voucher);
          references.set(key, entry);
        }
      }
      const rows = report === "number-gaps" ? numberRows : [...references.values()].filter((entry) => entry.vouchers.length > 1);
      const offset = (query.page - 1) * query.pageSize;
      return {
        metadata: reportingMetadata(period), report, scannedVouchers: vouchers.length, unrecognizedCount: unrecognized.length,
        rows: rows.slice(offset, offset + query.pageSize),
        pagination: { page: query.page, pageSize: query.pageSize, total: rows.length }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
  }

  async modifiedDrafts(companyId: string, query: AuditReportQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const where: Prisma.AuditLogWhereInput = {
        companyId, entityType: "voucher", actorUserId: query.actorUserId,
        createdAt: { gte: period.start, lt: period.end },
        beforeSnapshot: { companyId, snapshotJson: { path: ["status"], equals: "draft" } },
        afterSnapshot: { companyId, snapshotJson: { path: ["status"], equals: "draft" } }
      };
      const [rows, total] = await Promise.all([
        db.auditLog.findMany({
          where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (query.page - 1) * query.pageSize, take: query.pageSize,
          select: {
            id: true, entityId: true, action: true, actorUserId: true, createdAt: true,
            beforeSnapshot: { select: { id: true, hash: true } },
            afterSnapshot: { select: { id: true, hash: true } }
          }
        }),
        db.auditLog.count({ where })
      ]);
      return {
        metadata: reportingMetadata(period), rows,
        pagination: { page: query.page, pageSize: query.pageSize, total }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
