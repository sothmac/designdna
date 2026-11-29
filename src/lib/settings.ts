import { z } from "zod";
import { AnalysisSettingsSchema } from "@/schemas/common";

export const AppSettingsSchema = AnalysisSettingsSchema.extend({ theme: z.enum(["dark", "light"]).default("dark") });
export type AppSettings = z.infer<typeof AppSettingsSchema>;
