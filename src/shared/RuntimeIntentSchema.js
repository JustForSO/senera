import { z } from "zod";

export const RuntimeIntentProfileSchema = z.object({
  labels: z.array(z.string().min(1)).default([]),
  verbs: z.array(z.string().min(1)).default([]),
  subjects: z.array(z.string().min(1)).default([]),
  domains: z.array(z.string().min(1)).default([]),
  scenarios: z.array(z.string().min(1)).default([]),
  operations: z.array(z.string().min(1)).default([]),
  stateScopes: z.array(z.string().min(1)).default([])
});

