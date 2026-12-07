import { Body, Controller, Delete, Get, Headers, Param, Post, Put, Query } from "@nestjs/common";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { CreatePartySchema, ListPartyQuerySchema, PartyAgingQuerySchema, PartyOpeningBalanceDetailsSchema, PartyOpeningBalanceSchema, PartyStatementQuerySchema, UpdatePartySchema } from "./dto/party.schemas";
import { PartiesService } from "./parties.service";

@Controller("parties")
export class PartiesController {
  constructor(private parties: PartiesService) {}

  @Post()
  @RequirePerm("masters.write")
  create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(CreatePartySchema)) body: any) {
    return this.parties.create(user, body);
  }

  @Put(":id")
  @RequirePerm("masters.write")
  update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(UpdatePartySchema)) body: any
  ) {
    return this.parties.update(user, id, body);
  }

  @Get(":id")
  @RequirePerm("masters.read")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.parties.get(user, id);
  }

  @Post(":id/opening-balance")
  @RequirePerm("masters.write")
  openingBalance(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(PartyOpeningBalanceSchema)) body: any
  ) {
    return this.parties.postOpeningBalance(user, id, body);
  }

  @Get(":id/opening-details")
  @RequirePerm("masters.read")
  openingBalanceDetails(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.parties.listOpeningBalanceDetails(user, id);
  }

  @Post(":id/opening-details")
  @RequirePerm("masters.write")
  reconcileOpeningBalanceDetails(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(PartyOpeningBalanceDetailsSchema)) body: any,
    @Headers("Idempotency-Key") idempotencyKey?: string
  ) {
    return this.parties.reconcileOpeningBalanceDetails(user, id, body, idempotencyKey);
  }

  @Get(":id/aging")
  @RequirePerm("reports.view")
  aging(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Query(new ZodValidationPipe(PartyAgingQuerySchema)) query: { asOf?: Date }
  ) {
    return this.parties.aging(user, id, query);
  }

  @Get(":id/duplicates")
  @RequirePerm("masters.read")
  duplicates(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.parties.findDuplicates(user, id);
  }

  @Get(":id/statement")
  @RequirePerm("reports.view")
  statement(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Query(new ZodValidationPipe(PartyStatementQuerySchema)) query: any
  ) {
    return this.parties.statement(user, id, query);
  }

  @Get()
  @RequirePerm("masters.read")
  list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(ListPartyQuerySchema)) query: any) {
    return this.parties.list(user, query);
  }

  @Delete(":id")
  @RequirePerm("masters.write")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.parties.remove(user, id);
  }

  @Post(":id/restore")
  @RequirePerm("masters.write")
  restore(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.parties.restore(user, id);
  }
}
