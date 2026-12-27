import { CoaSeederService } from "./coa-seeder.service";

describe("CoaSeederService purpose inheritance", () => {
  it("configures specialized default groups once and seeds child ledgers with inherited roles", async () => {
    const calls: any[] = [];
    const tx: any = {
      chartOfAccount: {
        upsert: jest.fn(({ where, create, update }: any) => {
          calls.push({ where, create, update });
          return Promise.resolve({ id: `id-${create.code}`, controlPurpose: create.controlPurpose, isGroup: create.isGroup });
        }),
        findFirst: jest.fn().mockResolvedValue(null)
      }
    };
    await new CoaSeederService().seedNfrs(tx, "company-1", { vatRegistered: true, tdsEnabled: true });

    for (const [code, purpose] of [["1110", "cash"], ["1112", "bank"], ["1120", "trade_receivable"], ["1130", "inventory"], ["1160", "supplier_advance"], ["1210", "fixed_asset"], ["3110", "trade_payable"], ["3140", "customer_advance"]]) {
      expect(calls.find((call) => call.create.code === code)?.create).toMatchObject({ controlPurpose: purpose, purposeOverride: true, isGroup: true });
    }
    expect(calls.find((call) => call.create.code === "1000")?.create).toMatchObject({ systemKey: "root.assets", type: "asset", isGroup: true });
    expect(calls.find((call) => call.create.code === "4100")?.create).toMatchObject({ systemKey: "income.operating", reportSection: "operating_income" });
    expect(calls.find((call) => call.create.code === "5100")?.create).toMatchObject({ systemKey: "expenses.cost_of_sales", reportSection: "cost_of_sales" });
    expect(calls.find((call) => call.create.code === "5300")?.create).toMatchObject({ systemKey: "expenses.finance_costs", reportSection: "finance_costs" });
    for (const [code, purpose] of [["1111", "cash"], ["1121", "trade_receivable"], ["1131", "inventory"], ["1161", "supplier_advance"], ["1211", "fixed_asset"], ["3111", "trade_payable"], ["3141", "customer_advance"]]) {
      expect(calls.find((call) => call.create.code === code)?.create).toMatchObject({ controlPurpose: purpose, purposeOverride: false, isGroup: false });
    }
    expect(calls.every((call) => Object.keys(call.update).length === 0)).toBe(true);
  });

  it("uses an existing custom parent role without overwriting that group", async () => {
    const calls: any[] = [];
    const tx: any = {
      chartOfAccount: {
        upsert: jest.fn(({ create, update }: any) => {
          calls.push({ create, update });
          const existingRole = create.code === "1120" ? "cash" : create.controlPurpose;
          return Promise.resolve({ id: `id-${create.code}`, controlPurpose: existingRole, isGroup: create.isGroup });
        }),
        findFirst: jest.fn().mockResolvedValue(null)
      }
    };
    await new CoaSeederService().seedNfrs(tx, "company-1");

    expect(calls.find((call) => call.create.code === "1120")?.update).toEqual({});
    expect(calls.find((call) => call.create.code === "1120")?.create).toMatchObject({ controlPurpose: "trade_receivable", purposeOverride: true });
    expect(calls.find((call) => call.create.code === "1120")?.create.controlPurpose).not.toBe("cash");
    expect(calls.find((call) => call.create.code === "1121")?.create).toMatchObject({ controlPurpose: "cash", purposeOverride: false });
  });

  it("does not create children under legacy leaf accounts when an existing company is reseeded", async () => {
    const codes: string[] = [];
    const tx: any = {
      chartOfAccount: {
        upsert: jest.fn(({ create }: any) => {
          codes.push(create.code);
          const legacyLeaf = ["1130", "1160", "3140"].includes(create.code);
          return Promise.resolve({
            id: `id-${create.code}`,
            controlPurpose: legacyLeaf ? ({ "1130": "inventory", "1160": "supplier_advance", "3140": "customer_advance" } as any)[create.code] : create.controlPurpose,
            isGroup: legacyLeaf ? false : create.isGroup
          });
        }),
        findFirst: jest.fn().mockResolvedValue(null)
      }
    };
    await new CoaSeederService().seedNfrs(tx, "existing-company");

    expect(codes).not.toContain("1131");
    expect(codes).not.toContain("1161");
    expect(codes).not.toContain("3141");
    expect(codes).toContain("1121");
  });
});
