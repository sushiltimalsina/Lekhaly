import { Prisma } from "@prisma/client";
import * as dotenv from "dotenv";
import { resolve } from "node:path";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { reclassifySalesReturn } from "../src/common/transactions/sales-return-reclassification";

dotenv.config({ path: resolve(__dirname, "../.env"), quiet: true });

const [companyId, voucherNumber, sourceAccountCode, amount, mode] = process.argv.slice(2);
if (!companyId || !voucherNumber || !sourceAccountCode || !amount || (mode && mode !== "--apply")) {
  throw new Error("Usage: ts-node prisma/reclassify-sales-return.ts <company-id> <credit-note-number> <sales-account-code> <amount> [--apply]");
}

const db = new PrismaService();
async function main() {
  try {
    await db.$connect();
    const result = await reclassifySalesReturn(db, {
      companyId, voucherNumber, sourceAccountCode, amount: new Prisma.Decimal(amount), apply: mode === "--apply"
    });
    console.log(result);
  } finally {
    await db.onModuleDestroy();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
