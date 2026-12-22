import { Controller, Get, Header, Injectable, Logger, type OnModuleDestroy, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { Client } from "pg";
import { CurrentUser, RequirePerm } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { PrismaService } from "../../common/prisma/prisma.service";

@Injectable()
export class BalanceSheetUpdates implements OnModuleDestroy {
  private readonly logger = new Logger(BalanceSheetUpdates.name);
  private readonly waiters = new Map<string, Set<() => void>>();
  private connection?: Client;
  private listening?: Promise<void>;
  private closing = false;

  constructor(private readonly prisma: PrismaService) {}

  private listen() {
    if (this.closing || this.listening) return this.listening;
    const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3_000 });
    this.connection = client;
    client.on("notification", ({ payload }) => {
      if (payload) this.waiters.get(payload)?.forEach((wake) => wake());
    });
    const disconnected = () => {
      if (this.connection !== client) return;
      this.connection = undefined;
      this.listening = undefined;
      this.waiters.forEach((waiters) => waiters.forEach((wake) => wake()));
    };
    client.on("error", disconnected);
    client.on("end", disconnected);
    this.listening = client.connect().then(async () => {
      await client.query("LISTEN lekhaly_balance_sheet");
    }).catch(() => {
      this.logger.warn("Balance Sheet notifications are temporarily unavailable");
      disconnected();
      void client.end().catch(() => undefined);
    });
    return this.listening;
  }

  async wait(companyId: string, since: string | undefined, response: Response) {
    const read = async () => {
      const [row] = await this.prisma.$queryRaw<{ revision: string }[]>`
        SELECT "revision" FROM "BalanceSheetRevision" WHERE "companyId" = ${companyId}
      `;
      return row?.revision ?? "0";
    };
    if (since === undefined) return { revision: await read() };

    await this.listen();
    const waiters = this.waiters.get(companyId) ?? new Set<() => void>();
    let wake!: () => void;
    const changed = new Promise<void>((resolve) => { wake = resolve; });
    const timeout = setTimeout(wake, 20_000);
    waiters.add(wake);
    this.waiters.set(companyId, waiters);
    response.once("close", wake);
    try {
      const revision = await read();
      if (revision !== since || response.destroyed) return { revision };
      await changed;
      return { revision: response.destroyed ? revision : await read() };
    } finally {
      response.off("close", wake);
      clearTimeout(timeout);
      waiters.delete(wake);
      if (!waiters.size) this.waiters.delete(companyId);
    }
  }

  async onModuleDestroy() {
    this.closing = true;
    this.waiters.forEach((waiters) => waiters.forEach((wake) => wake()));
    await this.connection?.end();
  }
}

@Controller("reports/balance-sheet/updates")
export class BalanceSheetUpdatesController {
  constructor(private readonly updates: BalanceSheetUpdates) {}

  @Get()
  @RequirePerm("reports.view")
  @Header("Cache-Control", "no-store")
  wait(@CurrentUser() user: AuthUser, @Query("since") since: string | undefined, @Res({ passthrough: true }) response: Response) {
    return this.updates.wait(user.companyId, since, response);
  }
}
