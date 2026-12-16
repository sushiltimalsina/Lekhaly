import "reflect-metadata";
import { PERMS_KEY } from "../../common/auth/auth.decorator";
import { InventoryController } from "./inventory.controller";

describe("InventoryController authorization metadata", () => {
  const permissionsFor = (method: keyof InventoryController) =>
    Reflect.getMetadata(PERMS_KEY, InventoryController.prototype[method]);

  it("requires write permission to change batch/lot custody disposition", () => {
    expect(permissionsFor("dispositionBatchLot")).toEqual(["masters.write"]);
  });

  it("requires write permission to quarantine or release serialized stock", () => {
    expect(permissionsFor("dispositionSerial")).toEqual(["masters.write"]);
  });

  it("keeps tracked stock and serial movement reads permission protected", () => {
    expect(permissionsFor("batchLots")).toEqual(["masters.read"]);
    expect(permissionsFor("serials")).toEqual(["masters.read"]);
    expect(permissionsFor("serialMovements")).toEqual(["masters.read"]);
  });
});
