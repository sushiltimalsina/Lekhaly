import { Body, Controller, Get, Param, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import {
  AddStatementLineSchema,
  BankStatementListQuerySchema,
  BankSyncConnectSchema,
  CreateReconciliationSchema,
  ReviewReconciliationMatchSchema,
  CreateBankAccountSchema,
  CreateBankStatementSchema,
  ReconcileSchema
  , ImportBankStatementSchema
  , ControlledReconciliationSchema
} from "./dto/banking.schemas";
import { BankingService } from "./banking.service";

@Controller("banking")
@Audit({ entityType: "banking", idParam: "id" })
export class BankingController {
  constructor(private banking: BankingService) {}

  @Post("statements/import")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  importStatement(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ImportBankStatementSchema)) body: any
  ) {
    return this.banking.importStatement(user, body);
  }

  @Post("statements/:id/upload")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  uploadStatement(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File
  ) {
    return this.banking.uploadStatementDocument(user, id, file);
  }

  @Post("reconciliation/sessions")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  createReconciliation(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateReconciliationSchema)) body: any
  ) {
    return this.banking.createReconciliation(user, body);
  }

  @Post("reconciliation/sessions/:id/run")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  runReconciliation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.banking.runReconciliation(user, id);
  }

  @Get("reconciliation/sessions/:id")
  @RequirePerm("masters.read")
  getReconciliation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.banking.getReconciliation(user, id);
  }

  @Post("reconciliation/matches/:id/review")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  reviewReconciliationMatch(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(ReviewReconciliationMatchSchema)) body: any
  ) {
    return this.banking.reviewReconciliationMatch(user, id, body);
  }

  @Post("reconciliation/controlled-match")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  controlledMatch(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ControlledReconciliationSchema)) body: any
  ) {
    return this.banking.controlledMatch(user, body);
  }

  @Post("accounts")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  createBankAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateBankAccountSchema)) body: any
  ) {
    return this.banking.createBankAccount(user, body);
  }

  @Get("accounts")
  @RequirePerm("masters.read")
  listBankAccounts(@CurrentUser() user: AuthUser) {
    return this.banking.listBankAccounts(user);
  }

  @Post("statements")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  createStatement(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateBankStatementSchema)) body: any
  ) {
    return this.banking.createStatement(user, body);
  }

  @Post("statements/:id/lines")
  @RequirePerm("masters.write")
  addStatementLine(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(AddStatementLineSchema)) body: any
  ) {
    return this.banking.addStatementLine(user, id, body);
  }

  @Post("reconcile")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  reconcile(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ReconcileSchema)) body: any
  ) {
    return this.banking.reconcile(user, body);
  }

  @Post("reconcile/:lineId/unmatch")
  @RequirePerm("masters.write")
  @RequireStep("sensitive")
  unmatch(@CurrentUser() user: AuthUser, @Param("lineId") lineId: string) {
    return this.banking.unmatch(user, lineId);
  }

  @Get("statements")
  @RequirePerm("masters.read")
  listStatements(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(BankStatementListQuerySchema)) query: any
  ) {
    return this.banking.listStatements(user, query);
  }

  @Get("statements/:id")
  @RequirePerm("masters.read")
  getStatement(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.banking.getStatement(user, id);
  }

  @Post("sync/connect")
  @RequirePerm("settings.security")
  connectSync(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(BankSyncConnectSchema)) body: any
  ) {
    return this.banking.connectBankSync(user, body);
  }

  @Get("sync/status")
  @RequirePerm("settings.security")
  syncStatus(@CurrentUser() user: AuthUser) {
    return this.banking.syncStatus(user);
  }

  @Post("sync/refresh")
  @RequirePerm("settings.security")
  refreshSync(@CurrentUser() user: AuthUser) {
    return this.banking.refreshSync(user);
  }
}
