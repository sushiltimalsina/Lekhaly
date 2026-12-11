import { Prisma } from "@prisma/client";

// Serialize company document issuance and source allocation in the same
// transaction as the sequence, balance and inventory writes.
export async function lockCompanyPosting(tx: Prisma.TransactionClient, companyId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Company" WHERE "id" = ${companyId} FOR NO KEY UPDATE`;
}
