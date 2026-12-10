import { Body, Controller, Delete, Get, Headers, Param, Post, Put, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { SalesOrderListQuerySchema, SaveSalesOrderSchema, UpdateSalesOrderDraftSchema } from "./dto/sales-order.schemas";
import { SalesOrdersService } from "./sales-orders.service";

@Controller("/sales-orders")
@Audit({ entityType: "sales-order", idParam: "id" })
export class SalesOrdersController {
    constructor(private salesOrders: SalesOrdersService) { }

    @Post()
    @RequirePerm("voucher.draft.create")
    create(
        @CurrentUser() user: AuthUser,
        @Body(new ZodValidationPipe(SaveSalesOrderSchema)) body: any,
        @Headers("Idempotency-Key") idempotencyKey?: string
    ) {
        return this.salesOrders.create(user, body, idempotencyKey);
    }

    @Get()
    @RequirePerm("voucher.preview")
    list(
        @CurrentUser() user: AuthUser,
        @Query(new ZodValidationPipe(SalesOrderListQuerySchema)) query: any
    ) {
        return this.salesOrders.list(user, query);
    }

    @Put(":id")
    @RequirePerm("voucher.draft.create")
    update(
        @CurrentUser() user: AuthUser,
        @Param("id") id: string,
        @Body(new ZodValidationPipe(UpdateSalesOrderDraftSchema)) body: any
    ) {
        return this.salesOrders.update(user, id, body);
    }

    @Get(":id")
    @RequirePerm("voucher.preview")
    getById(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.salesOrders.getById(user, id);
    }

    @Delete(":id/draft")
    @RequirePerm("voucher.draft.create")
    deleteDraft(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.salesOrders.deleteDraft(user, id);
    }

    @Post(":id/cancel")
    @RequirePerm("voucher.void")
    cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.salesOrders.cancel(user, id);
    }

    @Post(":id/convert-to-invoice")
    @RequirePerm("voucher.draft.create")
    convertToInvoice(@CurrentUser() user: AuthUser, @Param("id") id: string) {
        return this.salesOrders.convertToInvoice(user, id);
    }
}
