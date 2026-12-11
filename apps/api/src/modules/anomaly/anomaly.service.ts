import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { IsolationForest } from "./isolation-forest";

@Injectable()
export class AnomalyService {
  constructor(private prisma: PrismaService) {}

  private features(voucher: any) {
    const amount = voucher.lines.reduce((sum: number, line: any) => sum + Number(line.debit) + Number(line.credit), 0);
    const date = voucher.voucherDate as Date;
    return {
      logAmount: amount > 0 ? Math.log10(amount) : 0,
      direction: voucher.voucherType === "sales_invoice" || voucher.voucherType === "receipt" ? 1 : -1,
      dayOfWeek: date.getDay(),
      hourOfDay: date.getHours(),
      partyPresent: voucher.partyId ? 1 : 0
    };
  }

  async train(user: AuthUser, input: { periodStart: Date; periodEnd: Date; contamination?: number }) {
    const contamination = input.contamination ?? 0.05;
    if (contamination <= 0 || contamination >= 0.5) throw new BadRequestException("Contamination must be between 0 and 0.5");
    const vouchers = await this.prisma.voucher.findMany({
      where: { companyId: user.companyId, status: "posted", reversalOfVoucherId: null, voucherDate: { gte: input.periodStart, lte: input.periodEnd } },
      include: { lines: true },
      orderBy: { voucherDate: "asc" }
    });
    if (vouchers.length < 20) throw new BadRequestException("At least 20 posted transactions are required for training");
    const points = vouchers.map(v => Object.values(this.features(v)).map(Number));
    const forest = new IsolationForest(200, Math.min(256, vouchers.length), 42, contamination);
    forest.fit(points);
    const threshold = forest.threshold();

    const previous = await this.prisma.anomalyModel.findFirst({ where: { companyId: user.companyId }, orderBy: { version: "desc" } });
    const model = await this.prisma.anomalyModel.create({
      data: {
        companyId: user.companyId, version: (previous?.version || 0) + 1, status: "trained", algorithm: "isolation_forest",
        parameters: { estimators: 200, maxSamples: Math.min(256, vouchers.length), contamination, seed: 42 },
        featureSchema: { logAmount: "log10", direction: "business direction", dayOfWeek: "0-6", hourOfDay: "0-23", partyPresent: "0/1" },
        trainingPeriodStart: input.periodStart, trainingPeriodEnd: input.periodEnd, trainingRows: vouchers.length,
        seed: 42, contamination: new Prisma.Decimal(contamination),
        artifactJson: { algorithm: "isolation_forest", pointsCount: vouchers.length, threshold, artifact: forest.exportArtifact() },
        evaluationJson: { method: "synthetic-and-ranking", labeledEvaluation: false, threshold }
      }
    });
    const scores = vouchers.map((voucher, index) => ({ voucher, score: forest.score(points[index]) }));
    scores.sort((a, b) => b.score - a.score);
    for (const { voucher, score } of scores) {
      if (score < threshold) continue;
      const severity = score >= threshold + 0.15 ? "high" : "review";
      const features = this.features(voucher);
      await this.prisma.anomalyAlert.create({
        data: {
          companyId: user.companyId, voucherId: voucher.id, modelId: model.id,
          score: new Prisma.Decimal(score), severity,
          features: JSON.parse(JSON.stringify(features)),
          explanations: JSON.parse(JSON.stringify([
            `The transaction amount is ${features.logAmount >= 5 ? "large in logarithmic scale" : "outside this model's normal pattern"}.`
          ])),
          status: "pending"
        }
      });
    }
    return { modelId: model.id, version: model.version, trainingRows: vouchers.length, threshold, status: model.status };
  }

  async activate(user: AuthUser, modelId: string) {
    const model = await this.prisma.anomalyModel.findFirst({ where: { id: modelId, companyId: user.companyId } });
    if (!model) throw new NotFoundException("Anomaly model not found");
    if (model.status !== "trained") throw new BadRequestException("Only a completed model can be activated");
    await this.prisma.$transaction([
      this.prisma.anomalyModel.updateMany({ where: { companyId: user.companyId, status: "active" }, data: { status: "archived", deactivatedAt: new Date() } }),
      this.prisma.anomalyModel.update({ where: { id: model.id }, data: { status: "active", activatedAt: new Date() } })
    ]);
    return this.prisma.anomalyModel.findUnique({ where: { id: model.id } });
  }

  async dashboard(user: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      const model = await tx.anomalyModel.findFirst({
        where: { companyId: user.companyId, status: { in: ["active", "trained"] } },
        orderBy: [{ status: "asc" }, { version: "desc" }],
        select: { id: true, version: true, status: true, trainingRows: true, trainingPeriodStart: true, trainingPeriodEnd: true }
      });
      const where = { companyId: user.companyId, modelId: model?.id ?? null };
      const [groups, alerts] = await Promise.all([
        tx.anomalyAlert.groupBy({ by: ["status", "severity"], where, _count: { _all: true } }),
        tx.anomalyAlert.findMany({
          where, include: { voucher: true }, orderBy: [{ detectedAt: "desc" }, { id: "asc" }], take: 50
        })
      ]);
      const count = (filter: (group: (typeof groups)[number]) => boolean) =>
        groups.reduce((total, group) => total + (filter(group) ? group._count._all : 0), 0);
      return {
        model, totalAnalyzed: model?.trainingRows ?? null, anomaliesFlagged: count(() => true),
        highPriority: count((group) => group.severity === "high"),
        pendingReviews: count((group) => group.status === "pending"),
        dismissed: count((group) => group.status === "dismissed"),
        resolved: count((group) => group.status === "resolved"), alerts
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async review(user: AuthUser, alertId: string, input: { status: "legitimate" | "dismissed" | "escalated" | "resolved"; notes?: string }) {
    const alert = await this.prisma.anomalyAlert.findFirst({ where: { id: alertId, companyId: user.companyId } });
    if (!alert) throw new NotFoundException("Anomaly alert not found");
    const existing = await this.prisma.anomalyReview.findUnique({ where: { alertId } });
    const history = existing?.history as any[] || [];
    history.push({ status: input.status, reviewerUserId: user.sub, notes: input.notes || null, at: new Date().toISOString() });
    return this.prisma.$transaction(async tx => {
      await tx.anomalyAlert.update({ where: { id: alert.id }, data: { status: input.status, resolvedAt: new Date() } });
      return tx.anomalyReview.upsert({
        where: { alertId: alert.id },
        create: { companyId: user.companyId, alertId: alert.id, reviewerUserId: user.sub, status: input.status, notes: input.notes, history: JSON.parse(JSON.stringify(history)) },
        update: { reviewerUserId: user.sub, status: input.status, notes: input.notes, history: JSON.parse(JSON.stringify(history)) }
      });
    });
  }
}
