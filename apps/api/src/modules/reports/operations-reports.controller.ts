import { Controller, Get, Param, Query } from "@nestjs/common";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import { CashFlowReportService } from "./cash-flow-report.service";
import {
  AccountSummaryQuerySchema, CashFlowQuerySchema, LedgerBookQuerySchema, LedgerBookSchema, RegisterSchema,
  VoucherRegisterQuerySchema
} from "./dto/operations-report.schemas";
import type {
  AccountSummaryQuery, CashFlowQuery, LedgerBook, LedgerBookQuery, VoucherRegister, VoucherRegisterQuery
} from "./dto/operations-report.schemas";
import { OperationsReportsService } from "./operations-reports.service";

@Controller("reports")
@RequirePerm("reports.view")
export class OperationsReportsController {
  constructor(private readonly operations: OperationsReportsService, private readonly cashFlow: CashFlowReportService) {}

  @Get("ledger-books/:book")
  ledgerBook(
    @CurrentUser() user: AuthUser,
    @Param("book", new ZodValidationPipe(LedgerBookSchema)) book: LedgerBook,
    @Query(new ZodValidationPipe(LedgerBookQuerySchema)) query: LedgerBookQuery
  ) {
    return this.operations.ledgerBook(user.companyId, book, query);
  }

  @Get("account-groups")
  accountGroups(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema)) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "groups");
  }

  @Get("opening-balances")
  openingBalances(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema.omit({ groupId: true }))) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "opening");
  }

  @Get("cash-bank-movements")
  cashBankMovements(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema.omit({ groupId: true }))) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "cash-bank");
  }

  @Get("voucher-registers/:register")
  voucherRegister(
    @CurrentUser() user: AuthUser,
    @Param("register", new ZodValidationPipe(RegisterSchema)) register: VoucherRegister,
    @Query(new ZodValidationPipe(VoucherRegisterQuerySchema)) query: VoucherRegisterQuery
  ) {
    return this.operations.voucherRegister(user.companyId, register, query);
  }

  @Get("cash-flow")
  cashFlowStatement(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(CashFlowQuerySchema)) query: CashFlowQuery
  ) {
    return this.cashFlow.statement(user.companyId, query);
  }
}
