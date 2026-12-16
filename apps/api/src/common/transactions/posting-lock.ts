import { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";

// Serialize company document issuance and source allocation in the same
// transaction as the sequence, balance and inventory writes.
export async function lockCompanyPosting(tx: Prisma.TransactionClient, companyId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Company" WHERE "id" = ${companyId} FOR NO KEY UPDATE`;
}

export async function runSettlementTransaction<T>(
  prisma: PrismaService,
  companyId: string,
  apply: (tx: Prisma.TransactionClient) => Promise<T>
) {
  const lastAttempt = 3;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        await lockCompanyPosting(tx, companyId);
        return apply(tx);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 });
    } catch (error) {
      if (attempt === lastAttempt || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") {
        throw error;
      }
    }
  }
}
