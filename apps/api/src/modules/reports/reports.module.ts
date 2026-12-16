import { Module } from "@nestjs/common";
import { OutboxModule } from "../outbox/outbox.module";
import { PartiesModule } from "../parties/parties.module";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { DashboardService } from "./dashboard.service";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";
import { CashFlowReportService } from "./cash-flow-report.service";
import { SalesReportsService } from "./sales-reports.service";
import { PurchaseReportsService } from "./purchase-reports.service";
import { VatReconciliationReportService } from "./vat-reconciliation-report.service";
import { StockReportsService } from "./stock-reports.service";
import { PartyReportsService } from "./party-reports.service";
import { ControlReportsService } from "./control-reports.service";
import { InventoryReconciliationReportService } from "./inventory-reconciliation-report.service";
import { TradingAccountService } from "./trading-account.service";

@Module({
  imports: [OutboxModule, PartiesModule],
  controllers: [ReportsController, OperationsReportsController],
  providers: [
    ReportsService, DashboardService, OperationsReportsService, CashFlowReportService, SalesReportsService,
    PurchaseReportsService, VatReconciliationReportService, StockReportsService, PartyReportsService, ControlReportsService,
    InventoryReconciliationReportService, TradingAccountService
  ]
})
export class ReportsModule {}
