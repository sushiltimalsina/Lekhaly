import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import { TradeTypesService } from "./trade-types.service";

const Scope = z.enum(["both", "sales", "purchases"]);
const CreateSchema = z.object({ name: z.string().trim().min(1).max(100), appliesTo: Scope.default("both"), isActive: z.boolean().optional() });
const UpdateSchema = CreateSchema.partial();
const ListSchema = z.object({ appliesTo: Scope.optional(), isActive: z.enum(["true", "false"]).optional(), take: z.string().transform(Number).optional() });
const ReorderSchema = z.array(z.object({ id: z.string().uuid(), sortOrder: z.number().int() }));

@Controller("trade-types")
export class TradeTypesController {
  constructor(private readonly service: TradeTypesService) {}

  @Get()
  @RequirePerm("masters.read")
  list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(ListSchema)) query: any) { return this.service.list(user, query); }

  @Post()
  @RequirePerm("masters.write")
  create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(CreateSchema)) body: any) { return this.service.create(user, body); }

  @Patch("reorder")
  @RequirePerm("masters.write")
  reorder(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(ReorderSchema)) body: any) { return this.service.reorder(user, body); }

  @Patch(":id")
  @RequirePerm("masters.write")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body(new ZodValidationPipe(UpdateSchema)) body: any) { return this.service.update(user, id, body); }

  @Delete(":id")
  @RequirePerm("masters.write")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) { return this.service.remove(user, id); }
}
