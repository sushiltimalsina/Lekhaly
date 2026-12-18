import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import {
  InventoryAlertsQuerySchema,
  BatchLotMasterQuerySchema,
  BatchLotDispositionSchema,
  GoodsReceiptQuerySchema,
  GoodsReceiptSchema,
  InventoryPeriodCloseQuerySchema,
  InventoryPeriodCloseSchema,
  InventorySettingsSchema,
  LandedCostAllocateSchema,
  LandedCostPreviewSchema,
  MovementApprovalActionSchema,
  MovementApprovalQuerySchema,
  MovementApprovalRequestSchema,
  ReservationQuerySchema,
  SerialMovementQuerySchema,
  SerialDispositionSchema,
  SerialQuerySchema,
  SalesOrderReservationSchema,
  StockAgingQuerySchema,
  StockAdjustmentSchema,
  StockDispatchSchema,
  StockDispatchQuerySchema,
  StockQuerySchema,
  TrackedStockQuerySchema,
  StockValuationQuerySchema,
  StockValuationExportSchema,
  StockTransferSchema
} from "./dto/inventory.schemas";
import { InventoryService } from "./inventory.service";
import { encodeReportPdf } from "../reports/report-pdf-export";
import { encodeReportTable } from "../reports/report-table-export";

@Controller("inventory")
@Audit({ entityType: "inventory", idParam: "id" })
export class InventoryController {
  constructor(private inventory: InventoryService) {}

  @Get("settings")
  @RequirePerm("masters.read")
  settings(@CurrentUser() user: AuthUser) {
    return this.inventory.getSettings(user);
  }

  @Post("settings")
  @RequirePerm("masters.write")
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(InventorySettingsSchema)) body: any
  ) {
    return this.inventory.updateSettings(user, body);
  }

  @Get("serials")
  @RequirePerm("masters.read")
  serials(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SerialQuerySchema)) query: any
  ) {
    return this.inventory.listSerialNumbers(user, query);
  }

  @Post("serials/:id/disposition")
  @RequirePerm("masters.write")
  dispositionSerial(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(SerialDispositionSchema)) body: any
  ) {
    return this.inventory.setSerialDisposition(user, id, body.status);
  }

  @Get("serial-movements")
  @RequirePerm("masters.read")
  serialMovements(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SerialMovementQuerySchema)) query: any
  ) {
    return this.inventory.listSerialMovements(user, query);
  }

  @Post("adjustment")
  @RequirePerm("masters.write")
  adjust(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(StockAdjustmentSchema)) body: any
  ) {
    return this.inventory.adjustStock(user, body);
  }

  @Post("goods-receipts")
  @RequirePerm("masters.write")
  goodsReceipt(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(GoodsReceiptSchema)) body: any
  ) {
    return this.inventory.postGoodsReceipt(user, body);
  }

  @Get("goods-receipts")
  @RequirePerm("masters.read")
  goodsReceipts(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(GoodsReceiptQuerySchema)) query: any
  ) {
    return this.inventory.listGoodsReceipts(user, query);
  }

  @Get("dispatches")
  @RequirePerm("masters.read")
  dispatches(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockDispatchQuerySchema)) query: any
  ) {
    return this.inventory.listStockDispatches(user, query);
  }

  @Post("dispatches")
  @RequirePerm("masters.write")
  dispatch(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(StockDispatchSchema)) body: any
  ) {
    return this.inventory.postStockDispatch(user, body);
  }

  @Get("reservations")
  @RequirePerm("masters.read")
  reservations(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReservationQuerySchema)) query: any
  ) {
    return this.inventory.listReservations(user, query);
  }

  @Post("reservations/sales-order")
  @RequirePerm("masters.write")
  reserveSalesOrder(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(SalesOrderReservationSchema)) body: any
  ) {
    return this.inventory.reserveSalesOrderStock(user, body.salesOrderId, { expiresAt: body.expiresAt });
  }

  @Post("reservations/:id/release")
  @RequirePerm("masters.write")
  releaseReservation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.inventory.releaseReservation(user, id);
  }

  @Get("report")
  @RequirePerm("masters.read")
  report(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockQuerySchema)) query: any
  ) {
    return this.inventory.getStockReport(user, query);
  }

  @Post("report/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("export.pdf")
  @RequireStep("sensitive")
  exportStockReport(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockQuerySchema)) query: any
  ) {
    return this.inventory.getStockReport(user, query);
  }

  @Get("stock-aging")
  @RequirePerm("masters.read")
  stockAging(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockAgingQuerySchema)) query: any
  ) {
    return this.inventory.getStockAgingReport(user, query);
  }

  @Get("valuation")
  @RequirePerm("masters.read")
  valuation(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockValuationQuerySchema)) query: any
  ) {
    return this.inventory.getStockValuationReport(user, query);
  }

  @Post("valuation/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("export.pdf")
  @RequireStep("sensitive")
  async exportValuation(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(StockValuationExportSchema)) body: any
  ) {
    const { format, ...filters } = body;
    const data = await this.inventory.getStockValuationReport(user, filters);
    const table: Array<Array<string | number | null>> = [
      ["Item", "SKU", "Unit", "Group", "Quantity", "Average cost", "Total value"],
      ...data.rows.map((row: any) => [
        row.name, row.sku ?? "", row.unit ?? "", row.group ?? "",
        row.totalQty, row.avgCost, row.totalValue
      ])
    ];
    const fileName = `stock-valuation.${format}`;
    if (format === "pdf") {
      const lines = table.map((row) => row.map((cell) => String(cell ?? "")).join(" | "));
      return {
        report: "stock-valuation", format, fileName,
        ...(await encodeReportPdf("Stock Valuation", lines, "landscape"))
      };
    }
    return {
      report: "stock-valuation", format, fileName,
      ...encodeReportTable(format, table, "Stock Valuation")
    };
  }

  @Get("batch-lots")
  @RequirePerm("masters.read")
  batchLots(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(BatchLotMasterQuerySchema)) query: any
  ) {
    return this.inventory.listBatchLotMaster(user, query);
  }

  @Post("batch-lots/disposition")
  @RequirePerm("masters.write")
  dispositionBatchLot(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(BatchLotDispositionSchema)) body: any
  ) {
    return this.inventory.setBatchLotDisposition(user, body);
  }

  @Get("reorder-suggestions")
  @RequirePerm("masters.read")
  reorderSuggestions(@CurrentUser() user: AuthUser) {
    return this.inventory.getReorderSuggestions(user);
  }

  @Get("tracked-stock")
  @RequirePerm("masters.read")
  trackedStock(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(TrackedStockQuerySchema)) query: any
  ) {
    return this.inventory.getTrackedStockOptions(user, query);
  }

  @Post("transfer")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  transfer(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(StockTransferSchema)) body: any
  ) {
    return this.inventory.transferStock(user, body);
  }

  @Get("movement-approvals")
  @RequirePerm("masters.read")
  movementApprovals(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(MovementApprovalQuerySchema)) query: any
  ) {
    return this.inventory.listMovementApprovals(user, query);
  }

  @Post("movement-approvals")
  @RequirePerm("masters.write")
  createMovementApproval(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(MovementApprovalRequestSchema)) body: any
  ) {
    return this.inventory.createMovementApproval(user, body);
  }

  @Post("movement-approvals/:id/approve")
  @RequirePerm("masters.write")
  approveMovement(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(MovementApprovalActionSchema)) body: any
  ) {
    return this.inventory.approveMovementApproval(user, id, body);
  }

  @Post("movement-approvals/:id/reject")
  @RequirePerm("masters.write")
  rejectMovement(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(MovementApprovalActionSchema)) body: any
  ) {
    return this.inventory.rejectMovementApproval(user, id, body);
  }

  @Post("movement-approvals/:id/reverse")
  @RequirePerm("masters.write")
  reverseMovement(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(MovementApprovalActionSchema)) body: any
  ) {
    return this.inventory.reverseMovementApproval(user, id, body);
  }

  @Get("period-closes")
  @RequirePerm("masters.read")
  periodCloses(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(InventoryPeriodCloseQuerySchema)) query: any
  ) {
    return this.inventory.listPeriodCloses(user, query);
  }

  @Post("period-closes")
  @RequirePerm("masters.write")
  closePeriod(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(InventoryPeriodCloseSchema)) body: any
  ) {
    return this.inventory.closeInventoryPeriod(user, body);
  }

  @Post("period-closes/:id/reopen")
  @RequirePerm("masters.write")
  reopenPeriod(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string
  ) {
    return this.inventory.reopenInventoryPeriod(user, id);
  }

  @Get("alerts")
  @RequirePerm("masters.read")
  alerts(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(InventoryAlertsQuerySchema)) query: any
  ) {
    return this.inventory.getInventoryAlerts(user, query);
  }

  // ─── Landed Cost Capitalization ───────────────────────────────────────────

  @Get("landed-costs/eligible-expenses")
  @RequirePerm("masters.read")
  eligibleExpenses(@CurrentUser() user: AuthUser) {
    return this.inventory.listEligibleExpenses(user);
  }

  @Get("landed-costs/eligible-purchases")
  @RequirePerm("masters.read")
  eligiblePurchases(@CurrentUser() user: AuthUser) {
    return this.inventory.listEligiblePurchases(user);
  }

  @Post("landed-costs/preview")
  @RequirePerm("masters.read")
  previewLandedCost(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(LandedCostPreviewSchema)) body: any
  ) {
    return this.inventory.previewAllocation(user, body);
  }

  @Post("landed-costs/allocate")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  allocateLandedCost(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(LandedCostAllocateSchema)) body: any
  ) {
    return this.inventory.allocateLandedCost(user, body);
  }
}
