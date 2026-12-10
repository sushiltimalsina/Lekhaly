import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { QuotationListQuerySchema, SaveQuotationDraftSchema, UpdateQuotationDraftSchema } from "./dto/quotation.schemas";
import { QuotationsService } from "./quotations.service";
import { QuotationStatus } from "@prisma/client";

@Controller("/quotations")
@Audit({ entityType: "quotation", idParam: "id" })
export class QuotationsController {
    constructor(private readonly quotations: QuotationsService) { }

    @Post()
    @RequirePerm("voucher.draft.create")
    create(
        @CurrentUser() user: AuthUser,
        @Body(new ZodValidationPipe(SaveQuotationDraftSchema)) body: any,
        @Headers("Idempotency-Key") idempotencyKey?: string
    ) {
        return this.quotations.create(user, body, idempotencyKey);
    }

    @Get()
    @RequirePerm("voucher.preview")
    list(
        @CurrentUser() user: AuthUser,
        @Query(new ZodValidationPipe(QuotationListQuerySchema)) query: any
    ) {
        return this.quotations.list(user, query);
    }

    @Get(":id")
    @RequirePerm("voucher.preview")
    getById(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.quotations.getById(user, id);
    }

    @Post(":id/draft")
    @RequirePerm("voucher.draft.edit")
    updateDraft(
        @CurrentUser() user: AuthUser,
        @Param("id") id: string,
        @Body(new ZodValidationPipe(UpdateQuotationDraftSchema)) body: any
    ) {
        return this.quotations.updateDraft(user, id, body);
    }

    @Patch(":id/status")
    @RequirePerm("voucher.draft.edit")
    updateStatus(
        @CurrentUser() user: AuthUser,
        @Param("id") id: string,
        @Body("status") status: QuotationStatus
    ) {
        return this.quotations.updateStatus(user, id, status);
    }

    @Delete(":id/draft")
    @RequirePerm("voucher.draft.create")
    deleteDraft(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.quotations.deleteDraft(user, id);
    }

    @Post(":id/convert-to-sales-order")
    @RequirePerm("voucher.draft.create")
    convertToSalesOrder(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.quotations.convertToSalesOrder(user, id);
    }
}
