import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";

@Injectable()
export class PrintStudioService {
  constructor(private prisma: PrismaService) {}

  async get(user: AuthUser) {
    const company = await this.prisma.company.findUnique({
      where: { id: user.companyId },
      select: { printStudioSettings: true },
    });
    return company?.printStudioSettings ?? null;
  }

  async save(user: AuthUser, settings: unknown) {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      throw new BadRequestException("Print Studio settings must be an object");
    }
    const serialized = JSON.stringify(settings);
    if (serialized.length > 1_000_000) throw new BadRequestException("Print Studio settings exceed the 1 MB limit");
    const company = await this.prisma.company.update({
      where: { id: user.companyId },
      data: { printStudioSettings: settings as Prisma.InputJsonValue },
      select: { printStudioSettings: true },
    });
    return company.printStudioSettings;
  }
}
