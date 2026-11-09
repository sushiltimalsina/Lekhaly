import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { AnomalyService } from "./anomaly.service";
import { ReviewAnomalySchema, TrainAnomalyModelSchema } from "./dto/anomaly.schemas";

@Controller("anomalies")
@Audit({ entityType: "anomaly", idParam: "id" })
export class AnomalyController {
  constructor(private anomaly: AnomalyService) {}

  @Get("dashboard")
  @RequirePerm("reports.view")
  dashboard(@CurrentUser() user: AuthUser) {
    return this.anomaly.dashboard(user);
  }

  @Post("train")
  @RequirePerm("settings.security")
  @RequireStep("sensitive")
  train(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(TrainAnomalyModelSchema)) body: any) {
    return this.anomaly.train(user, body);
  }

  @Post("models/:id/activate")
  @RequirePerm("settings.security")
  @RequireStep("sensitive")
  activate(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.anomaly.activate(user, id);
  }

  @Post("alerts/:id/review")
  @RequirePerm("reports.view")
  review(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(ReviewAnomalySchema)) body: any
  ) {
    return this.anomaly.review(user, id, body);
  }
}
