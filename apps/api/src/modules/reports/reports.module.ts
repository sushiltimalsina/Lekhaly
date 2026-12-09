import { Module } from "@nestjs/common";
import { OutboxModule } from "../outbox/outbox.module";
import { PartiesModule } from "../parties/parties.module";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

import { DashboardService } from "./dashboard.service";

@Module({
  imports: [OutboxModule, PartiesModule],
  controllers: [ReportsController],
  providers: [ReportsService, DashboardService]
})
export class ReportsModule {}
