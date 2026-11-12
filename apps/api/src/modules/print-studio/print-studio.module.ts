import { Module } from "@nestjs/common";
import { PrismaModule } from "../../common/prisma/prisma.module";
import { PrintStudioController } from "./print-studio.controller";
import { PrintStudioService } from "./print-studio.service";

@Module({ imports: [PrismaModule], controllers: [PrintStudioController], providers: [PrintStudioService] })
export class PrintStudioModule {}
