import { Module } from "@nestjs/common";
import { PrismaModule } from "../../common/prisma/prisma.module";
import { IntegrityController } from "./integrity.controller";
import { IntegrityService } from "./integrity.service";

@Module({
  imports: [PrismaModule],
  controllers: [IntegrityController],
  providers: [IntegrityService]
})
export class IntegrityModule {}
