import * as dotenv from "dotenv";
dotenv.config({ path: ".env" });

import { PrismaClient, CoaType, CoaControlPurpose, PartyType, ItemType } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import argon2 from "argon2";
import { createHash } from "crypto";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function upsertPermissions() {
  const permissions = [
    { code: "masters.read", description: "Read masters" },
    { code: "masters.write", description: "Create/update masters" },

    { code: "voucher.draft.create", description: "Create voucher drafts" },
    { code: "voucher.draft.edit", description: "Edit voucher drafts" },
    { code: "voucher.preview", description: "Preview voucher posting" },
    { code: "voucher.post", description: "Post vouchers" },
    { code: "voucher.void", description: "Void vouchers" },

    { code: "reports.view", description: "View reports" },
    { code: "export.pdf", description: "Export PDFs" },

    { code: "settings.security", description: "Manage security settings" },
    { code: "settings.tax", description: "Manage tax settings" },
    { code: "settings.coa", description: "Manage chart of accounts" },
    { code: "settings.users", description: "Manage users/roles" },
    { code: "manage.billSundries", description: "Manage bill sundries" }
  ];

  for (const p of permissions) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { description: p.description },
      create: p
    });
  }

  return permissions.map(p => p.code);
}

async function createDemoCompany(permAll: string[]) {
  const company = await prisma.company.create({
    data: {
      code: "LEKHALY",
      name: "Lekhaly Demo Company",
      baseCurrency: "NPR",
      timezone: "Asia/Kathmandu",
      fiscalYearStartMonth: 4,
      invoicePrefix: "INV",
      nextInvoiceNumber: 1
    }
  });

  const [adminRole, accountantRole, salesRole, viewerRole] = await Promise.all([
    prisma.role.create({ data: { companyId: company.id, name: "Admin" } }),
    prisma.role.create({ data: { companyId: company.id, name: "Accountant" } }),
    prisma.role.create({ data: { companyId: company.id, name: "Sales" } }),
    prisma.role.create({ data: { companyId: company.id, name: "Viewer" } })
  ]);

  const permSales = ["masters.read", "voucher.draft.create", "voucher.draft.edit", "voucher.preview", "reports.view", "export.pdf"];
  const permViewer = ["masters.read", "reports.view"];

  async function attach(roleId: string, codes: string[]) {
    await prisma.rolePermission.createMany({
      data: codes.map(code => ({ roleId, permissionCode: code })),
      skipDuplicates: true
    });
  }

  await attach(adminRole.id, permAll);
  await attach(accountantRole.id, permAll);
  await attach(salesRole.id, permSales);
  await attach(viewerRole.id, permViewer);

  const passwordHash = await argon2.hash("Admin@12345");
  const adminUser = await prisma.user.create({
    data: {
      companyId: company.id,
      email: "admin@lekhaly.local",
      name: "Lekhaly Admin",
      passwordHash
    }
  });
  await prisma.userRole.create({ data: { userId: adminUser.id, roleId: adminRole.id } });

  // Create Chart of Accounts
  const cash = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "1010", name: "Cash in Hand", type: CoaType.asset, controlPurpose: CoaControlPurpose.cash, purposeOverride: true } });
  const bank = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "1020", name: "Bank", type: CoaType.asset, controlPurpose: CoaControlPurpose.bank, purposeOverride: true } });
  const ar = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "1100", name: "Accounts Receivable", type: CoaType.asset } });
  const vatReceivable = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "1110", name: "VAT Receivable", type: CoaType.asset } });
  await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "1200", name: "Inventory", type: CoaType.asset } });

  await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "2000", name: "Accounts Payable", type: CoaType.liability } });
  const vatPayable = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "2100", name: "VAT Payable", type: CoaType.liability } });

  await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "3000", name: "Owner's Capital", type: CoaType.equity } });

  const sales = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "4000", name: "Sales", type: CoaType.income } });
  const discountGiven = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "4100", name: "Discount Given", type: CoaType.income } });
  const shippingIncome = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "4200", name: "Shipping & Handling Income", type: CoaType.income } });

  await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "5000", name: "Cost of Goods Sold", type: CoaType.expense } });
  const discountReceived = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "5100", name: "Discount Received", type: CoaType.expense } });
  const shippingExpense = await prisma.chartOfAccount.create({ data: { companyId: company.id, code: "5200", name: "Shipping & Handling Expense", type: CoaType.expense } });

  // Create Tax Codes
  await prisma.taxCode.create({
    data: {
      companyId: company.id,
      name: "VAT 13%",
      rate: 13.0,
      isInclusive: false,
      inputTaxAccountId: vatReceivable.id,
      outputTaxAccountId: vatPayable.id
    }
  });

  await prisma.taxCode.createMany({
    data: [
      {
        companyId: company.id,
        name: "Digital Service Tax (DST) 2%",
        rate: 2.0,
        isInclusive: false,
        inputTaxAccountId: vatReceivable.id,
        outputTaxAccountId: vatPayable.id
      },
      {
        companyId: company.id,
        name: "Excise Duty",
        rate: 0.0,
        isInclusive: false,
        inputTaxAccountId: vatReceivable.id,
        outputTaxAccountId: vatPayable.id
      },
      {
        companyId: company.id,
        name: "Customs Duty (Import/Export Duties)",
        rate: 0.0,
        isInclusive: false,
        inputTaxAccountId: vatReceivable.id,
        outputTaxAccountId: vatPayable.id
      },
      {
        companyId: company.id,
        name: "Other Indirect Taxes/Fees",
        rate: 0.0,
        isInclusive: false,
        inputTaxAccountId: vatReceivable.id,
        outputTaxAccountId: vatPayable.id
      }
    ],
    skipDuplicates: true
  });

  // Create Bill Sundries (Discount, Shipping, etc.)
  await prisma.billSundry.createMany({
    data: [
      {
        companyId: company.id,
        name: "Discount",
        type: "less",
        rate: 0,
        accountId: discountGiven.id,
        isActive: true
      },
      {
        companyId: company.id,
        name: "VAT",
        type: "add",
        rate: 13,
        accountId: vatPayable.id,
        isActive: true
      },
      {
        companyId: company.id,
        name: "Shipping & Handling",
        type: "add",
        rate: 0,
        accountId: shippingIncome.id,
        isActive: true
      },
      {
        companyId: company.id,
        name: "Packaging Charges",
        type: "add",
        rate: 0,
        accountId: shippingIncome.id,
        isActive: true
      },
      {
        companyId: company.id,
        name: "Insurance",
        type: "add",
        rate: 0,
        accountId: shippingIncome.id,
        isActive: true
      },
      {
        companyId: company.id,
        name: "Round Off",
        type: "add",
        rate: 0,
        accountId: sales.id,
        isActive: true
      }
    ],
    skipDuplicates: true
  });

  // Create default party
  await prisma.party.create({
    data: { companyId: company.id, type: PartyType.customer, name: "Walk-in Customer" }
  });

  // Create default Payment Methods
  await prisma.paymentMethod.createMany({
    data: [
      { companyId: company.id, name: "Cash" },
      { companyId: company.id, name: "Bank Transfer" },
      { companyId: company.id, name: "Online Wallet / Gateway" },
      { companyId: company.id, name: "Cheque" },
      { companyId: company.id, name: "Credit (Pay later)" }
    ]
  });

  // Create default Sale Types
  await prisma.saleType.createMany({
    data: [
      { companyId: company.id, name: "VAT 13% Sales" },
      { companyId: company.id, name: "Exempt Sales" },
      { companyId: company.id, name: "Export Sales" }
    ]
  });

  return { company, adminUser, cash, bank, ar, sales };
}

async function seedDummyData(companyId: string) {
  const [salesAccount, cogsAccount, vat13] = await Promise.all([
    prisma.chartOfAccount.findFirst({ where: { companyId, code: "4000" } }),
    prisma.chartOfAccount.findFirst({ where: { companyId, code: "5000" } }),
    prisma.taxCode.findFirst({ where: { companyId, name: "VAT 13%" } })
  ]);

  const unitNames = ["pcs", "box", "kg", "liter", "set", "pack", "roll", "bag", "pair"];
  await prisma.unit.createMany({
    data: unitNames.map(name => ({ companyId, name })),
    skipDuplicates: true
  });

  const groupNames = ["Electronics", "Office Supplies", "Furniture", "Packaging", "Tools"];
  await prisma.itemGroup.createMany({
    data: groupNames.map(name => ({ companyId, name })),
    skipDuplicates: true
  });
  const groups = await prisma.itemGroup.findMany({ where: { companyId, name: { in: groupNames } } });
  const groupByName = new Map(groups.map(group => [group.name, group.id]));

  const items = [
    { name: "A4 Copy Paper (500 sheets)", sku: "PAP-A4-500", unit: "pack", group: "Office Supplies", salesPrice: 450, purchasePrice: 320 },
    { name: "Ballpoint Pen - Blue", sku: "PEN-BLUE-01", unit: "box", group: "Office Supplies", salesPrice: 180, purchasePrice: 120 },
    { name: "Stapler Medium", sku: "STP-MD-01", unit: "pcs", group: "Office Supplies", salesPrice: 280, purchasePrice: 210 },
    { name: "USB Flash Drive 32GB", sku: "USB-32G-01", unit: "pcs", group: "Electronics", salesPrice: 950, purchasePrice: 720 },
    { name: "USB Flash Drive 64GB", sku: "USB-64G-01", unit: "pcs", group: "Electronics", salesPrice: 1450, purchasePrice: 1120 },
    { name: "Wireless Mouse", sku: "MOU-WL-01", unit: "pcs", group: "Electronics", salesPrice: 850, purchasePrice: 640 },
    { name: "Keyboard - Standard", sku: "KEY-STD-01", unit: "pcs", group: "Electronics", salesPrice: 1100, purchasePrice: 820 },
    { name: "Power Bank 10000mAh", sku: "PWB-10K-01", unit: "pcs", group: "Electronics", salesPrice: 2100, purchasePrice: 1650 },
    { name: "LED Bulb 12W", sku: "LED-12W-01", unit: "pcs", group: "Electronics", salesPrice: 220, purchasePrice: 150 },
    { name: "Extension Cord 3m", sku: "EXT-3M-01", unit: "pcs", group: "Electronics", salesPrice: 380, purchasePrice: 260 },
    { name: "Office Chair - Mesh", sku: "CHR-MSH-01", unit: "pcs", group: "Furniture", salesPrice: 6500, purchasePrice: 5200 },
    { name: "Wooden Desk 4ft", sku: "DSK-4F-01", unit: "pcs", group: "Furniture", salesPrice: 9200, purchasePrice: 7400 },
    { name: "Filing Cabinet 3-Drawer", sku: "CAB-3D-01", unit: "pcs", group: "Furniture", salesPrice: 7800, purchasePrice: 6200 },
    { name: "Packaging Tape 2in", sku: "TAP-2IN-01", unit: "roll", group: "Packaging", salesPrice: 120, purchasePrice: 80 },
    { name: "Carton Box Small", sku: "BOX-S-01", unit: "pcs", group: "Packaging", salesPrice: 45, purchasePrice: 30 },
    { name: "Carton Box Medium", sku: "BOX-M-01", unit: "pcs", group: "Packaging", salesPrice: 70, purchasePrice: 50 },
    { name: "Carton Box Large", sku: "BOX-L-01", unit: "pcs", group: "Packaging", salesPrice: 95, purchasePrice: 70 },
    { name: "Cleaning Gloves - Pair", sku: "GLV-PR-01", unit: "pair", group: "Tools", salesPrice: 160, purchasePrice: 110 },
    { name: "Tool Kit Basic", sku: "TKT-BSC-01", unit: "set", group: "Tools", salesPrice: 2600, purchasePrice: 2100 },
    { name: "Measuring Tape 5m", sku: "TAP-5M-01", unit: "pcs", group: "Tools", salesPrice: 350, purchasePrice: 240 }
  ];

  await prisma.item.createMany({
    data: items.map(item => ({
      companyId,
      name: item.name,
      sku: item.sku,
      unit: item.unit,
      groupId: groupByName.get(item.group) ?? null,
      type: ItemType.goods,
      salesPrice: item.salesPrice,
      purchasePrice: item.purchasePrice,
      incomeAccountId: salesAccount?.id ?? null,
      expenseAccountId: cogsAccount?.id ?? null,
      taxCodeId: vat13?.id ?? null
    })),
    skipDuplicates: true
  });

  const existingItems = await prisma.item.findMany({
    where: { companyId },
    select: { name: true, type: true }
  });
  const existingItemNames = new Set(existingItems.map(item => item.name));
  const goodsCount = existingItems.filter(item => item.type === ItemType.goods).length;

  if (goodsCount < 20) {
    const fillerItems = [];
    let counter = 1;
    while (fillerItems.length < 20 - goodsCount) {
      const seq = String(counter).padStart(2, "0");
      const name = `Sample Item ${seq}`;
      if (!existingItemNames.has(name)) {
        existingItemNames.add(name);
        fillerItems.push({
          companyId,
          name,
          sku: `SMP-${seq}`,
          unit: "pcs",
          type: ItemType.goods,
          salesPrice: 300 + counter * 20,
          purchasePrice: 220 + counter * 15,
          incomeAccountId: salesAccount?.id ?? null,
          expenseAccountId: cogsAccount?.id ?? null,
          taxCodeId: vat13?.id ?? null
        });
      }
      counter += 1;
    }

    await prisma.item.createMany({
      data: fillerItems,
      skipDuplicates: true
    });
  }

  const existingPartyNames = new Set(
    (await prisma.party.findMany({ where: { companyId }, select: { name: true } })).map(party => party.name)
  );

  const customers = [
    "Himal Traders",
    "Kathmandu Bookstore",
    "Green Valley Grocers",
    "Lotus Cafe",
    "Everest Hardware",
    "Mithila Stationery",
    "Sunrise Electronics",
    "Patan Office Mart",
    "Bhaktapur Mart",
    "Thamel Supplies"
  ];

  const vendors = [
    "Everest Supplies Co.",
    "Himalaya Imports",
    "Durbar Wholesale",
    "Sagarmatha Distributors",
    "Pashupati Packaging",
    "Koshi Tools",
    "Bagmati Traders",
    "Gandaki Furniture",
    "Lumbini Office Goods",
    "Makalu Tech Traders"
  ];

  await prisma.party.createMany({
    data: customers
      .filter(name => !existingPartyNames.has(name))
      .map(name => ({ companyId, type: PartyType.customer, name })),
    skipDuplicates: true
  });

  await prisma.party.createMany({
    data: vendors
      .filter(name => !existingPartyNames.has(name))
      .map(name => ({ companyId, type: PartyType.supplier, name })),
    skipDuplicates: true
  });

  const customerCount = await prisma.party.count({
    where: { companyId, type: { in: [PartyType.customer, PartyType.both] } }
  });
  if (customerCount < 10) {
    const needed = 10 - customerCount;
    const fillerCustomers = [];
    let counter = 1;
    while (fillerCustomers.length < needed) {
      const name = `Customer ${String(counter).padStart(2, "0")}`;
      if (!existingPartyNames.has(name)) {
        existingPartyNames.add(name);
        fillerCustomers.push({ companyId, type: PartyType.customer, name });
      }
      counter += 1;
    }
    await prisma.party.createMany({ data: fillerCustomers });
  }

  const vendorCount = await prisma.party.count({
    where: { companyId, type: { in: [PartyType.supplier, PartyType.both] } }
  });
  if (vendorCount < 10) {
    const needed = 10 - vendorCount;
    const fillerVendors = [];
    let counter = 1;
    while (fillerVendors.length < needed) {
      const name = `Vendor ${String(counter).padStart(2, "0")}`;
      if (!existingPartyNames.has(name)) {
        existingPartyNames.add(name);
        fillerVendors.push({ companyId, type: PartyType.supplier, name });
      }
      counter += 1;
    }
    await prisma.party.createMany({ data: fillerVendors });
  }
}

async function seedAdvancedData(companyId: string) {
  const [bankAccount, admin, salesAccount, expenseAccount] = await Promise.all([
    prisma.chartOfAccount.findFirst({ where: { companyId, code: "1020" } }),
    prisma.user.findFirst({ where: { companyId } }),
    prisma.chartOfAccount.findFirst({ where: { companyId, code: "4000" } }),
    prisma.chartOfAccount.findFirst({ where: { companyId, code: "5000" } })
  ]);
  if (!bankAccount || !admin || !salesAccount || !expenseAccount) return;

  let bank = await prisma.bankAccount.findFirst({ where: { companyId, accountId: bankAccount.id } });
  if (!bank) bank = await prisma.bankAccount.create({ data: { companyId, accountId: bankAccount.id, bankName: "Lekhaly Demo Bank", accountNumber: "100200300" } });

  let statement = await prisma.bankStatement.findFirst({ where: { companyId, bankAccountId: bank.id } });
  if (!statement) {
    statement = await prisma.bankStatement.create({
      data: {
        companyId, bankAccountId: bank.id,
        periodFrom: new Date("2026-11-01T00:00:00.000Z"),
        periodTo: new Date("2026-11-30T23:59:59.000Z"),
        openingBalance: 100000, closingBalance: 112500
      }
    });
  }
  for (const sample of [
    { date: "2026-11-03", description: "Customer receipt JV-DEMO-001", amount: 12500, debitCredit: "credit", reference: "JV-DEMO-001" },
    { date: "2026-11-10", description: "Vendor payment", amount: 4200, debitCredit: "debit", reference: "PAY-DEMO-010" },
    { date: "2026-11-18", description: "Bank transfer receipt", amount: 8300, debitCredit: "credit", reference: "TRF-DEMO-018" }
  ]) {
    const hash = createHash("sha256").update(JSON.stringify({ bankAccountId: bank.id, date: `${sample.date}T00:00:00.000Z`, description: sample.description, amount: sample.amount, debitCredit: sample.debitCredit, reference: sample.reference })).digest("hex");
    await prisma.bankStatementLine.createMany({
      data: [{
        companyId, statementId: statement.id, date: new Date(`${sample.date}T00:00:00.000Z`),
        description: sample.description, amount: sample.amount, debitCredit: sample.debitCredit,
        reference: sample.reference, currency: "NPR", importHash: hash
      }],
      skipDuplicates: false
    }).catch(() => undefined);
  }

  const existingVouchers = await prisma.voucher.count({ where: { companyId, voucherNumber: { startsWith: "ALG" } } });
  if (existingVouchers < 20) {
    for (let i = existingVouchers + 1; i <= 20; i++) {
      const amount = i === 20 ? 250000 : 10000 + i * 1200;
      const voucher = await prisma.voucher.create({
        data: {
          companyId, voucherType: "journal", status: "posted", voucherNumber: `ALG-${String(i).padStart(4,"0")}`,
          referenceNo: i % 5 === 0 ? `REF-DEMO-${i}` : null,
          voucherDate: new Date(`2026-11-${String(Math.min(i,28)).padStart(2,"0")}T12:00:00.000Z`),
          memo: i === 20 ? "Synthetic high-value review sample" : "Demonstration posted journal",
          createdByUserId: admin.id, postedByUserId: admin.id, postedAt: new Date(),
          source: "demo"
        }
      });
      await prisma.voucherLine.createMany({
        data: [
          { companyId, voucherId: voucher.id, lineNo: 1, accountId: bankAccount.id, debit: i % 2 ? amount : 0, credit: i % 2 ? 0 : amount, description: "Demo bank-side journal line" },
          { companyId, voucherId: voucher.id, lineNo: 2, accountId: i % 2 ? salesAccount.id : expenseAccount.id, debit: i % 2 ? 0 : amount, credit: i % 2 ? amount : 0, description: "Demo offset journal line" }
        ]
      });
    }
  }

  const periodStart = new Date("2026-11-01T00:00:00.000Z");
  const periodEnd = new Date("2026-11-30T23:59:59.000Z");
  let batch = await prisma.integrityBatch.findFirst({ where: { companyId, periodStart, periodEnd } });
  if (!batch) batch = await prisma.integrityBatch.create({ data: { companyId, periodStart, periodEnd, status:"open" } });
  if (!batch.merkleRoot) {
    const vouchers = await prisma.voucher.findMany({
      where: { companyId, status:"posted", voucherDate:{gte:periodStart,lte:periodEnd} },
      include:{lines:true}, orderBy:[{voucherDate:"asc"},{voucherNumber:"asc"}]
    });
    const leaves = vouchers.map(v => createHash("sha256").update("lekhaly:merkle:leaf:v1\0"+JSON.stringify({
      id:v.id,voucherNumber:v.voucherNumber,referenceNo:v.referenceNo,voucherDate:v.voucherDate.toISOString(),
      voucherType:v.voucherType,partyId:v.partyId,memo:v.memo,
      lines:v.lines.map(l=>({lineNo:l.lineNo,accountId:l.accountId,partyId:l.partyId,description:l.description,debit:Number(l.debit).toFixed(2),credit:Number(l.credit).toFixed(2)})).sort((a,b)=>a.lineNo-b.lineNo)
    })).digest("hex"));
    let level=[...leaves];
    while(level.length>1){ const next:string[]=[]; for(let i=0;i<level.length;i+=2) next.push(createHash("sha256").update(`lekhaly:merkle:node:v1\0${level[i]}\0${i+1<level.length?level[i+1]:level[i]}`).digest("hex")); level=next; }
    await prisma.$transaction(async tx=>{
      for(let i=0;i<vouchers.length;i++){
        await tx.integrityProtectedRecord.createMany({data:{companyId,batchId:batch!.id,voucherId:vouchers[i].id,leafHash:leaves[i],leafPosition:i,canonicalJson:{voucherId:vouchers[i].id,voucherNumber:vouchers[i].voucherNumber}},skipDuplicates:true});
      }
      await tx.integrityBatch.update({where:{id:batch!.id},data:{status:"finalized",merkleRoot:level[0],recordCount:leaves.length,finalizedAt:new Date()}});
    });
  }

  const modelCount = await prisma.anomalyModel.count({ where:{companyId }});
  if (!modelCount) {
    await prisma.anomalyModel.create({
      data:{
        companyId,version:1,status:"trained",algorithm:"isolation_forest",
        parameters:{estimators:200,maxSamples:256,contamination:0.05,seed:42},
        featureSchema:{logAmount:"log10",direction:"business direction",dayOfWeek:"0-6",hourOfDay:"0-23",partyPresent:"0/1"},
        trainingPeriodStart:periodStart,trainingPeriodEnd:periodEnd,trainingRows:20,seed:42,contamination:0.05,
        artifactJson:{algorithm:"isolation_forest",reproducible:true},
        evaluationJson:{method:"synthetic-and-ranking",labeledEvaluation:false}
      }
    });
  }
}

async function main() {
  const permAll = await upsertPermissions();

  const targetEmails = ["admin@lekhaky.local", "admin@lekhaly.local"];
  const matchingAdmins = await prisma.user.findMany({
    where: { email: { in: targetEmails } },
    include: { company: true }
  });
  const existingAdmin = (() => {
    if (!matchingAdmins.length) return null;
    const withCode = matchingAdmins.find(admin => admin.company.code === "LEKHALY");
    if (withCode) return withCode;
    return matchingAdmins.sort((a, b) => {
      const aDate = a.company.createdAt?.getTime?.() ?? 0;
      const bDate = b.company.createdAt?.getTime?.() ?? 0;
      return bDate - aDate;
    })[0];
  })();

  let companyId: string;
  let companyCode: string | null = null;
  let adminEmail = existingAdmin?.email ?? "admin@lekhaly.local";
  let cashAccountCode: string | null = null;
  let salesAccountCode: string | null = null;
  let bankAccountCode: string | null = null;
  let arAccountCode: string | null = null;

  if (existingAdmin) {
    companyId = existingAdmin.companyId;
    companyCode = existingAdmin.company.code ?? null;

    // Sync permissions for Admin and Accountant roles
    const rolesToSync = await prisma.role.findMany({
      where: { companyId, name: { in: ["Admin", "Accountant"] } }
    });
    for (const role of rolesToSync) {
      await prisma.rolePermission.createMany({
        data: permAll.map(code => ({ roleId: role.id, permissionCode: code })),
        skipDuplicates: true
      });
    }
  } else {
    const created = await createDemoCompany(permAll);
    companyId = created.company.id;
    companyCode = created.company.code ?? null;
    adminEmail = created.adminUser.email;
    cashAccountCode = created.cash.code;
    salesAccountCode = created.sales.code;
    bankAccountCode = created.bank.code;
    arAccountCode = created.ar.code;
  }

  await seedDummyData(companyId);
  await seedAdvancedData(companyId);

  console.log("Seed completed:");
  console.log("CompanyId:", companyId);
  if (companyCode) {
    console.log("CompanyCode:", companyCode);
  }
  console.log("Admin login:", `${adminEmail} / Admin@12345`);
  if (cashAccountCode) {
    console.log("Cash account:", cashAccountCode);
  }
  if (salesAccountCode) {
    console.log("Sales account:", salesAccountCode);
  }
  if (bankAccountCode) {
    console.log("Bank account:", bankAccountCode);
  }
  if (arAccountCode) {
    console.log("A/R account:", arAccountCode);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
