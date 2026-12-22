import "reflect-metadata";
import { PERMS_KEY } from "../../common/auth/auth.decorator";
import { AuthController } from "./auth.controller";
import { AuthV1Controller } from "./auth.controller.v1";

describe("Company profile authorization", () => {
  it.each([
    [AuthController, "company", ["masters.read"]],
    [AuthController, "updateCompany", ["masters.write"]],
    [AuthController, "updateReportingFramework", ["masters.write"]],
    [AuthV1Controller, "company", ["masters.read"]],
    [AuthV1Controller, "updateCompany", ["masters.write"]],
    [AuthV1Controller, "updateReportingFramework", ["masters.write"]]
  ] as const)("protects %s.%s with %s", (controller, method, expected) => {
    expect(Reflect.getMetadata(PERMS_KEY, (controller as any).prototype[method])).toEqual(expected);
  });

  it("keeps first-time company onboarding available without configuration permissions", () => {
    expect(Reflect.getMetadata(PERMS_KEY, AuthController.prototype.completeCompanyOnboarding)).toBeUndefined();
    expect(Reflect.getMetadata(PERMS_KEY, AuthV1Controller.prototype.completeCompanyOnboarding)).toBeUndefined();
  });
});
