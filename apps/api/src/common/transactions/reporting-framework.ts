import type { ReportingFramework } from "@prisma/client";
import { z } from "zod";
import type { PrismaService } from "../prisma/prisma.service";

export const ReportingFrameworkSchema = z.object({
  framework: z.enum(["nfrs", "nfrs_sme", "nas_me", "nas_npo"])
});

export function saveReportingFramework(prisma: PrismaService, companyId: string, userId: string, framework: ReportingFramework) {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.update({
      where: { id: companyId }, data: { reportingFramework: framework }, select: { reportingFramework: true }
    });
    await tx.auditLog.create({ data: {
      companyId, actorUserId: userId, actorType: "user", action: "reporting_framework_set", entityType: "Company", entityId: companyId
    } });
    return company;
  });
}
