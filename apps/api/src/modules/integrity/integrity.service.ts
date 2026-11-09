import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { buildMerkle, canonicalValue, leafHash, merkleProof, verifyMerkleProof, constantTimeHexEqual } from "./merkle";

type JournalSnapshot = {
  id: string;
  voucherNumber: string | null;
  referenceNo: string | null;
  voucherDate: string;
  voucherType: string;
  partyId: string | null;
  memo: string | null;
  lines: Array<{ lineNo: number; accountId: string; partyId: string | null; description: string | null; debit: string; credit: string }>;
};

@Injectable()
export class IntegrityService {
  constructor(private prisma: PrismaService) {}

  private snapshot(voucher: any): JournalSnapshot {
    return {
      id: voucher.id,
      voucherNumber: voucher.voucherNumber,
      referenceNo: voucher.referenceNo,
      voucherDate: voucher.voucherDate.toISOString(),
      voucherType: voucher.voucherType,
      partyId: voucher.partyId,
      memo: voucher.memo,
      lines: voucher.lines
        .map((line: any) => ({
          lineNo: line.lineNo,
          accountId: line.accountId,
          partyId: line.partyId,
          description: line.description,
          debit: new Prisma.Decimal(line.debit).toFixed(2),
          credit: new Prisma.Decimal(line.credit).toFixed(2)
        }))
        .sort((a: any, b: any) => a.lineNo - b.lineNo)
    };
  }

  async dashboard(user: AuthUser, periodStart?: Date, periodEnd?: Date) {
    const where: Prisma.IntegrityBatchWhereInput = { companyId: user.companyId };
    if (periodStart || periodEnd) {
      where.periodStart = {};
      if (periodStart) (where.periodStart as Prisma.DateTimeFilter).gte = periodStart;
      if (periodEnd) (where.periodStart as Prisma.DateTimeFilter).lte = periodEnd;
    }
    const [batches, records, latest, verifications] = await Promise.all([
      this.prisma.integrityBatch.count({ where }),
      this.prisma.integrityProtectedRecord.count({ where: { companyId: user.companyId } }),
      this.prisma.integrityBatch.findFirst({ where: { companyId: user.companyId }, orderBy: { createdAt: "desc" } }),
      this.prisma.integrityVerification.findMany({ where: { companyId: user.companyId }, orderBy: { verifiedAt: "desc" }, take: 20 })
    ]);
    const failed = verifications.filter(v => v.status !== "verified").length;
    return { protectedRecordsCount: records, integrityBatchCount: batches, latestBatch: latest, latestMerkleRoot: latest?.merkleRoot || null, failedVerificationCount: failed, recentVerifications: verifications };
  }

  async createBatch(user: AuthUser, input: { periodStart: Date; periodEnd: Date }) {
    if (input.periodEnd < input.periodStart) throw new BadRequestException("Invalid accounting period");
    const existing = await this.prisma.integrityBatch.findFirst({
      where: { companyId: user.companyId, periodStart: input.periodStart, periodEnd: input.periodEnd }
    });
    if (existing) throw new BadRequestException("Integrity batch already exists for this period");
    return this.prisma.integrityBatch.create({
      data: { companyId: user.companyId, periodStart: input.periodStart, periodEnd: input.periodEnd, status: "open" }
    });
  }

  async finalizeBatch(user: AuthUser, batchId: string) {
    const batch = await this.prisma.integrityBatch.findFirst({
      where: { id: batchId, companyId: user.companyId },
      include: { records: true }
    });
    if (!batch) throw new NotFoundException("Integrity batch not found");
    if (batch.status === "finalized") throw new BadRequestException("Batch is already finalized");

    const vouchers = await this.prisma.voucher.findMany({
      where: { companyId: user.companyId, status: "posted", reversalOfVoucherId: null, voucherDate: { gte: batch.periodStart, lte: batch.periodEnd } },
      include: { lines: true },
      orderBy: [{ voucherDate: "asc" }, { voucherNumber: "asc" }, { id: "asc" }]
    });
    if (!vouchers.length) throw new BadRequestException("No posted journal entries found for this period");

    const existingIds = new Set(batch.records.map(r => r.voucherId));
    const newRecords = vouchers.filter(v => !existingIds.has(v.id));
    const canonicalRecords = newRecords.map(voucher => {
      const snapshot = canonicalValue(this.snapshot(voucher));
      return { voucher, snapshot, leaf: leafHash(snapshot) };
    });

    const allLeaves = batch.records.map(r => r.leafHash).concat(canonicalRecords.map(r => r.leaf));
    const tree = buildMerkle(allLeaves);
    if (!tree.root) throw new BadRequestException("Could not build Merkle root");

    await this.prisma.$transaction(async tx => {
      for (let i = 0; i < canonicalRecords.length; i++) {
        const record = canonicalRecords[i];
        await tx.integrityProtectedRecord.create({
          data: {
            companyId: user.companyId, batchId: batch.id, voucherId: record.voucher.id,
            leafHash: record.leaf, leafPosition: batch.records.length + i,
            canonicalJson: JSON.parse(JSON.stringify(record.snapshot))
          }
        });
      }
      await tx.integrityBatch.update({
        where: { id: batch.id },
        data: { status: "finalized", merkleRoot: tree.root, recordCount: allLeaves.length, finalizedAt: new Date() }
      });
    });
    return this.prisma.integrityBatch.findFirst({ where: { id: batch.id }, include: { records: true } });
  }

  async verifyRecord(user: AuthUser, voucherId: string) {
    const record = await this.prisma.integrityProtectedRecord.findFirst({
      where: { companyId: user.companyId, voucherId },
      include: { batch: true, voucher: { include: { lines: true } } }
    });
    if (!record) {
      await this.prisma.integrityVerification.create({ data: { companyId: user.companyId, voucherId, status: "missing_record", details: { reason: "No protected record found" } } });
      return { status: "missing_record", voucherId };
    }
    if (!record.batch.merkleRoot) {
      await this.prisma.integrityVerification.create({ data: { companyId: user.companyId, batchId: record.batchId, voucherId, status: "root_unavailable" } });
      return { status: "root_unavailable", voucherId };
    }
    const currentLeaf = leafHash(canonicalValue(this.snapshot(record.voucher)));
    let status: "verified" | "failed" = constantTimeHexEqual(currentLeaf, record.leafHash) ? "verified" : "failed";
    const batchRecords = await this.prisma.integrityProtectedRecord.findMany({ where: { batchId: record.batchId }, orderBy: { leafPosition: "asc" } });
    const proof = merkleProof(batchRecords.map(r => r.leafHash), record.leafPosition);
    const reconstructed = verifyMerkleProof(record.leafHash, proof);
    if (!constantTimeHexEqual(reconstructed, record.batch.merkleRoot)) status = "failed";
    await this.prisma.integrityVerification.create({
      data: { companyId: user.companyId, batchId: record.batchId, voucherId, status, merkleRoot: record.batch.merkleRoot,
        proof: JSON.parse(JSON.stringify(proof)), details: { leafHash: record.leafHash, currentLeafHash: currentLeaf } }
    });
    return { status, voucherId, batchId: record.batchId, merkleRoot: record.batch.merkleRoot, proof };
  }

  async verifyBatch(user: AuthUser, batchId: string) {
    const batch = await this.prisma.integrityBatch.findFirst({ where: { id: batchId, companyId: user.companyId }, include: { records: { include: { voucher: { include: { lines: true } } }, orderBy: { leafPosition: "asc" } } } });
    if (!batch) throw new NotFoundException("Integrity batch not found");
    if (!batch.merkleRoot) {
      await this.prisma.integrityVerification.create({ data: { companyId: user.companyId, batchId, status: "root_unavailable" } });
      return { status: "root_unavailable", batchId };
    }
    const leaves = batch.records.map(record => record.leafHash);
    const tree = buildMerkle(leaves);
    let status: "verified" | "failed" = tree.root && constantTimeHexEqual(tree.root, batch.merkleRoot) ? "verified" : "failed";
    for (const record of batch.records) {
      const currentLeaf = leafHash(canonicalValue(this.snapshot(record.voucher)));
      if (!constantTimeHexEqual(currentLeaf, record.leafHash)) status = "failed";
    }
    await this.prisma.integrityVerification.create({ data: { companyId: user.companyId, batchId, status, merkleRoot: batch.merkleRoot,
      details: { recordCount: batch.records.length } } });
    return { status, batchId, merkleRoot: batch.merkleRoot, recordCount: batch.records.length };
  }

  async anchorBatch(user: AuthUser, batchId: string, input: { mechanism: string; anchorRef?: string; signedPayload?: string }) {
    const batch = await this.prisma.integrityBatch.findFirst({ where: { id: batchId, companyId: user.companyId } });
    if (!batch) throw new NotFoundException("Integrity batch not found");
    if (!batch.merkleRoot) throw new BadRequestException("Finalize the batch before anchoring its root");
    if (input.mechanism.length > 100) throw new BadRequestException("Invalid anchoring mechanism");
    return this.prisma.integrityRootAnchor.create({
      data: {
        companyId: user.companyId,
        batchId,
        mechanism: input.mechanism,
        anchorRef: input.anchorRef || null,
        signedPayload: input.signedPayload || null
      }
    });
  }

  async exportBatch(user: AuthUser, batchId: string) {
    const batch = await this.prisma.integrityBatch.findFirst({
      where: { id: batchId, companyId: user.companyId },
      include: { records: { orderBy: { leafPosition: "asc" } }, rootAnchors: { orderBy: { exportedAt: "desc" } } }
    });
    if (!batch) throw new NotFoundException("Integrity batch not found");
    return {
      format: "lekhaly-integrity-v1",
      companyId: user.companyId,
      batchId: batch.id,
      periodStart: batch.periodStart,
      periodEnd: batch.periodEnd,
      finalizedAt: batch.finalizedAt,
      treeFormat: batch.treeFormat,
      merkleRoot: batch.merkleRoot,
      rootAnchors: batch.rootAnchors,
      records: batch.records.map(record => ({ voucherId: record.voucherId, leafHash: record.leafHash, leafPosition: record.leafPosition }))
    };
  }
}
