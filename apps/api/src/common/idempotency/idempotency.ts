import { BadRequestException, ConflictException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "../auth/auth.types";

type IdempotencyRecord = { requestHash: string | null; responseJson: Prisma.JsonValue };

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, child]) => child !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, canonicalize(child)])
    );
  }
  return value;
}

export function idempotencyRequestHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(payload))).digest("hex");
}

export function requireIdempotencyKey(key?: string): string {
  const normalized = key?.trim();
  if (!normalized || normalized.length > 200) {
    throw new BadRequestException("A valid Idempotency-Key header is required");
  }
  return normalized;
}

export async function lockIdempotencyKey(
  tx: Prisma.TransactionClient,
  companyId: string,
  action: string,
  key: string
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${companyId}), hashtext(${`${action}:${key}`}))`;
}

export async function findIdempotentResponse(
  db: Pick<Prisma.TransactionClient, "apiIdempotency"> | { apiIdempotency: any },
  user: AuthUser,
  action: string,
  key: string,
  payloadHash: string
): Promise<any | null> {
  const existing = await db.apiIdempotency.findUnique({
    where: { companyId_key_action: { companyId: user.companyId, key, action } }
  }) as IdempotencyRecord | null;
  if (!existing) return null;
  if (existing.requestHash !== payloadHash) {
    throw new ConflictException("Idempotency key reused with different payload");
  }
  return existing.responseJson as any;
}

export async function storeIdempotentResponse(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  action: string,
  key: string,
  payloadHash: string,
  response: unknown
) {
  await tx.apiIdempotency.create({
    data: {
      companyId: user.companyId,
      userId: user.sub,
      key,
      action,
      requestHash: payloadHash,
      responseJson: JSON.parse(JSON.stringify(response)) as Prisma.InputJsonValue
    }
  });
}
