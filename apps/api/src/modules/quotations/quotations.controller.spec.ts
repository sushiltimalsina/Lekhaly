import { PERMS_KEY } from "../../common/auth/auth.decorator";
import { QuotationsController } from "./quotations.controller";

describe("QuotationsController permissions", () => {
  const permissionsFor = (method: keyof QuotationsController) =>
    Reflect.getMetadata(PERMS_KEY, QuotationsController.prototype[method]);

  it("uses registered permissions for quotation reads and draft updates", () => {
    expect(permissionsFor("list")).toEqual(["voucher.preview"]);
    expect(permissionsFor("getById")).toEqual(["voucher.preview"]);
    expect(permissionsFor("updateDraft")).toEqual(["voucher.draft.edit"]);
    expect(permissionsFor("updateStatus")).toEqual(["voucher.draft.edit"]);
  });
});
