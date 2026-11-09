import { z } from "zod";

export const CreateIntegrityBatchSchema = z.object({
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date()
});

export const IntegrityPeriodQuerySchema = z.object({
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date().optional()
});

export const AnchorIntegrityBatchSchema = z.object({
  mechanism: z.enum(["offline_export", "external_timestamp", "signed_root", "immutable_storage"]),
  anchorRef: z.string().trim().max(500).optional(),
  signedPayload: z.string().trim().max(100000).optional()
});
