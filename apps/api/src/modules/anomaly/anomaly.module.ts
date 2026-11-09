import { Module } from "@nestjs/common";
import { PrismaModule } from "../../common/prisma/prisma.module";
import { AnomalyController } from "./anomaly.controller";
import { AnomalyService } from "./anomaly.service";

@Module({
  imports: [PrismaModule],
  controllers: [AnomalyController],
  providers: [AnomalyService]
})
export class AnomalyModule {}
