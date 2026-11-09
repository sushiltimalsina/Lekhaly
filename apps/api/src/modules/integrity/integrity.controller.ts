import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { IntegrityService } from "./integrity.service";
import { AnchorIntegrityBatchSchema, CreateIntegrityBatchSchema, IntegrityPeriodQuerySchema } from "./dto/integrity.schemas";

@Controller("integrity")
@Audit({ entityType: "integrity", idParam: "id" })
export class IntegrityController {
  constructor(private integrity: IntegrityService) {}

  @Get("dashboard")
  @RequirePerm("reports.view")
  dashboard(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(IntegrityPeriodQuerySchema)) query: any) {
    return this.integrity.dashboard(user, query.periodStart, query.periodEnd);
  }

  @Post("batches")
  @RequirePerm("settings.security")
  @RequireStep("sensitive")
  createBatch(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(CreateIntegrityBatchSchema)) body: any) {
    return this.integrity.createBatch(user, body);
  }

  @Post("batches/:id/finalize")
  @RequirePerm("settings.security")
  @RequireStep("sensitive")
  finalizeBatch(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.integrity.finalizeBatch(user, id);
  }

  @Post("batches/:id/verify")
  @RequirePerm("reports.view")
  verifyBatch(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.integrity.verifyBatch(user, id);
  }

  @Post("records/:voucherId/verify")
  @RequirePerm("reports.view")
  verifyRecord(@CurrentUser() user: AuthUser, @Param("voucherId") voucherId: string) {
    return this.integrity.verifyRecord(user, voucherId);
  }

  @Get("batches/:id/export")
  @RequirePerm("export.pdf")
  exportBatch(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.integrity.exportBatch(user, id);
  }

  @Post("batches/:id/anchor")
  @RequirePerm("settings.security")
  @RequireStep("sensitive")
  anchorBatch(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(AnchorIntegrityBatchSchema)) body: any
  ) {
    return this.integrity.anchorBatch(user, id, body);
  }
}
