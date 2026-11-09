import { z } from "zod";

export const TrainAnomalyModelSchema = z.object({
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  contamination: z.number().min(0.001).max(0.49).optional()
});

export const ReviewAnomalySchema = z.object({
  status: z.enum(["legitimate", "dismissed", "escalated", "resolved"]),
  notes: z.string().trim().max(2000).optional()
});
