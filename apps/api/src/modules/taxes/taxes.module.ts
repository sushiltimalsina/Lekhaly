import { Module } from "@nestjs/common";
import { PrismaModule } from "../../common/prisma/prisma.module";
import { TaxesController } from "./taxes.controller";
import { TaxesService } from "./taxes.service";
import { VouchersModule } from "../vouchers/vouchers.module";

@Module({
  imports: [PrismaModule, VouchersModule],
  controllers: [TaxesController],
  providers: [TaxesService]
})
export class TaxesModule {}
