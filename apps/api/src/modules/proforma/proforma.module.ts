import { Module } from "@nestjs/common";
import { InvoicesModule } from "../invoices/invoices.module";
import { ProformaController } from "./proforma.controller";
import { ProformaService } from "./proforma.service";

@Module({
  imports: [InvoicesModule],
  controllers: [ProformaController],
  providers: [ProformaService],
  exports: [ProformaService],
})
export class ProformaModule {}
