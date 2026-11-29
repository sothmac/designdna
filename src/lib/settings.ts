import { z } from "zod";
import { AnalysisSettingsSchema } from "@/schemas/common";
import { LOCALES } from "@/lib/locales";

export const AppSettingsSchema = AnalysisSettingsSchema.extend({
  uiLanguage: z.enum(LOCALES).default("en"),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;
