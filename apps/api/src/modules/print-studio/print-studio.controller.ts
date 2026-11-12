import { Body, Controller, Get, Patch } from "@nestjs/common";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { PrintStudioService } from "./print-studio.service";

@Controller("print-studio")
export class PrintStudioController {
  constructor(private printStudio: PrintStudioService) {}

  @Get()
  @RequirePerm("masters.read")
  get(@CurrentUser() user: AuthUser) {
    return this.printStudio.get(user);
  }

  @Patch()
  @RequirePerm("masters.write")
  save(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.printStudio.save(user, body);
  }
}
