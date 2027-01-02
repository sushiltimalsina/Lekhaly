import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { TaxCodeSchema, TaxCodeUpdateSchema, TaxListQuerySchema, VatReportQuerySchema, VatReportExportSchema, ReorderSchema, WithholdingTaxRuleSchema, CreateTdsRemittanceSchema, CreateTdsCertificateSchema, MatchTdsCertificateSchema } from "./dto/tax.schemas";
import { TaxesService } from "./taxes.service";
import { encodeReportTable } from "../reports/report-table-export";
import { encodeReportPdf } from "../reports/report-pdf-export";

@Controller("taxes")
@Audit({ entityType: "tax", idParam: "id" })
export class TaxesController {
  constructor(private taxes: TaxesService) {}

  @Get()
  @RequirePerm("settings.tax")
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(TaxListQuerySchema)) query: any
  ) {
    return this.taxes.list(user, query);
  }

  @Patch("reorder")
  @RequirePerm("settings.tax")
  reorder(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(ReorderSchema)) body: any) {
    return this.taxes.updateSortOrder(user, body);
  }

  @Post()
  @RequirePerm("settings.tax")
  create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(TaxCodeSchema)) body: any) {
    return this.taxes.create(user, body);
  }

  @Get("withholding-rules")
  @RequirePerm("settings.tax")
  listWithholdingRules(@CurrentUser() user: AuthUser, @Query() query: { isActive?: string; q?: string }) {
    return this.taxes.listWithholdingRules(user, {
      isActive: query.isActive === undefined ? undefined : query.isActive === "true",
      q: query.q?.trim() || undefined
    });
  }

  @Post("withholding-rules")
  @RequirePerm("settings.tax")
  @Audit({ entityType: "withholding_tax_rule" })
  createWithholdingRule(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(WithholdingTaxRuleSchema)) body: any) {
    return this.taxes.saveWithholdingRule(user, body);
  }

  @Put("withholding-rules/:id")
  @RequirePerm("settings.tax")
  @Audit({ entityType: "withholding_tax_rule", idParam: "id" })
  updateWithholdingRule(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body(new ZodValidationPipe(WithholdingTaxRuleSchema)) body: any) {
    return this.taxes.saveWithholdingRule(user, body, id);
  }

  @Delete("withholding-rules/:id")
  @RequirePerm("settings.tax")
  @Audit({ entityType: "withholding_tax_rule", idParam: "id" })
  archiveWithholdingRule(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.taxes.archiveWithholdingRule(user, id);
  }

  @Get("withholding/remittances")
  @RequirePerm("reports.view")
  listTdsRemittances(@CurrentUser() user: AuthUser) {
    return this.taxes.listTdsRemittances(user);
  }

  @Post("withholding/remittances")
  @RequirePerm("voucher.post")
  @Audit({ entityType: "tds_remittance" })
  createTdsRemittance(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(CreateTdsRemittanceSchema)) body: any) {
    return this.taxes.createTdsRemittance(user, body);
  }

  @Post("withholding/remittances/:id/post")
  @RequirePerm("voucher.post")
  @Audit({ entityType: "tds_remittance", idParam: "id" })
  postTdsRemittance(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.taxes.postTdsRemittance(user, id);
  }

  @Post("withholding/remittances/:id/reverse")
  @RequirePerm("voucher.void")
  @Audit({ entityType: "tds_remittance", idParam: "id" })
  reverseTdsRemittance(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.taxes.reverseTdsRemittance(user, id);
  }

  @Get("withholding/certificates")
  @RequirePerm("reports.view")
  listTdsCertificates(@CurrentUser() user: AuthUser) {
    return this.taxes.listTdsCertificates(user);
  }

  @Post("withholding/certificates")
  @RequirePerm("voucher.post")
  @Audit({ entityType: "tds_certificate" })
  createTdsCertificate(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(CreateTdsCertificateSchema)) body: any) {
    return this.taxes.createTdsCertificate(user, body);
  }

  @Post("withholding/certificates/:id/matches")
  @RequirePerm("voucher.post")
  @Audit({ entityType: "tds_certificate_match", idParam: "id" })
  matchTdsCertificate(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body(new ZodValidationPipe(MatchTdsCertificateSchema)) body: any) {
    return this.taxes.matchTdsCertificate(user, id, body);
  }

  @Get(":id")
  @RequirePerm("settings.tax")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.taxes.get(user, id);
  }

  @Put(":id")
  @RequirePerm("settings.tax")
  update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(TaxCodeUpdateSchema)) body: any
  ) {
    return this.taxes.update(user, id, body);
  }

  @Delete(":id")
  @RequirePerm("settings.tax")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.taxes.remove(user, id);
  }

  @Get("reports/vat")
  @RequirePerm("reports.view")
  vatReport(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any
  ) {
    return this.taxes.vatReport(user, query.from, query.to, query.fromBs, query.toBs);
  }

  @Get("reports/vat/turnover-monitoring")
  @RequirePerm("reports.view")
  taxableTurnoverMonitoring(@CurrentUser() user: AuthUser, @Query("asOf") asOf?: string) {
    const date = asOf ? new Date(asOf) : new Date();
    if (Number.isNaN(date.getTime())) throw new BadRequestException("Invalid monitoring date.");
    return this.taxes.taxableTurnoverMonitoring(user, date);
  }

  @Post("reports/vat/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportVatReport(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(VatReportExportSchema)) body: any) {
    const report = await this.taxes.vatReport(user, body.from, body.to, body.fromBs, body.toBs);
    const query = String(body.q ?? "").toLocaleLowerCase();
    const rows = report.rows.filter((row) => (body.source === "all" || row.source === body.source) && (!query || [
      row.documentNumber ?? "", row.partyName ?? "", row.taxCodeName ?? "", row.treatment ?? "", row.supplyCategory ?? "", row.vatExplanation ?? "",
      row.companyTaxRegistrationStatus ?? "", row.partyTaxRegistrationStatus ?? "", row.transactionType ?? "", row.evidenceReference ?? ""
    ].some((value) => value.toLocaleLowerCase().includes(query))));
    const outputVat = rows.filter((row) => row.type === "sales").reduce((sum, row) => sum + Number(row.vatAmount), 0);
    const recoverableVat = rows.filter((row) => row.type === "purchase").reduce((sum, row) => sum + Number(row.vatAmount), 0);
    const nonRecoverableVat = rows.reduce((sum, row) => sum + Number(row.nonRecoverableVatAmount ?? 0), 0);
    const table: string[][] = [
      ["VAT Register"], ["From", body.from?.toISOString?.() ?? body.fromBs ?? "All dates"], ["To", body.to?.toISOString?.() ?? body.toBs ?? "Current"],
      ["Source filter", body.source], ...(body.q ? [["Search", body.q]] : []),
      ["Output VAT", outputVat.toFixed(2)], ["Recoverable Input VAT", recoverableVat.toFixed(2)],
      ["Nonrecoverable VAT", nonRecoverableVat.toFixed(2)], ["Net VAT", (outputVat - recoverableVat).toFixed(2)], [],
      ["Date", "Document", "Party", "Source", "Tax code", "Treatment", "Supply category", "Company registration", "VAT effective date", "Party registration",
        "Transaction type", "Evidence reference", "Evidence date", "Taxable amount", "VAT charged", "Recoverable VAT", "Nonrecoverable VAT", "Explanation", "Mapped VAT account"]
    ];
    for (const row of rows) table.push([
      row.date.toISOString(), row.documentNumber ?? row.voucherId, row.partyName ?? "", row.source, row.taxCodeName ?? "", row.treatment ?? "",
      row.supplyCategory ?? "", row.companyTaxRegistrationStatus ?? "unknown", row.companyVatEffectiveDate?.toISOString() ?? "", row.partyTaxRegistrationStatus ?? "",
      row.transactionType ?? "", row.evidenceReference ?? "", row.evidenceDate?.toISOString() ?? "", row.taxableAmount.toFixed(2),
      row.vatChargedAmount.toFixed(2), row.type === "purchase" ? row.vatAmount.toFixed(2) : "0.00",
      row.nonRecoverableVatAmount.toFixed(2), row.vatExplanation ?? "", row.mappedVatAccount ? `${row.mappedVatAccount.code} · ${row.mappedVatAccount.name}` : "Unmapped"
    ]);
    const format = body.format as "csv" | "xlsx" | "pdf";
    const encoded = format === "pdf"
      ? await encodeReportPdf("VAT Register", table.map((line) => line.join(" | ")), "landscape")
      : encodeReportTable(format, table, "VAT Register");
    return { report: "vat-register", format, fileName: `vat-register.${format}`, ...encoded };
  }

  @Get("reports/tax-codes")
  @RequirePerm("reports.view")
  taxCodeReport(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any) {
    return this.taxes.taxCodeReport(user, query.from, query.to, query.fromBs, query.toBs);
  }

  @Get("reports/tax-codes/list")
  @RequirePerm("reports.view")
  reportableTaxCodes(@CurrentUser() user: AuthUser) {
    return this.taxes.listReportableTaxCodes(user);
  }

  @Get("reports/vat/summary")
  @RequirePerm("reports.view")
  vatSummary(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any
  ) {
    return this.taxes.vatSummary(user, query.from, query.to, query.fromBs, query.toBs);
  }

  @Get("reports/withholding/summary")
  @RequirePerm("reports.view")
  withholdingSummary(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any) {
    return this.taxes.withholdingSummary(user, query.from, query.to);
  }

  @Get("reports/withholding/register")
  @RequirePerm("reports.view")
  withholdingRegister(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any) {
    return this.taxes.withholdingRegister(user, query.from, query.to);
  }

  @Get("reports/withholding/reconciliation")
  @RequirePerm("reports.view")
  withholdingReconciliation(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(VatReportQuerySchema)) query: any) {
    return this.taxes.withholdingReconciliation(user, query.from, query.to);
  }
}
