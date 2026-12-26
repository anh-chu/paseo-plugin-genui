import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const genuiSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 1,
  schema: z.object({
    autoInstructions: z.boolean().default(true),
    skipSpawnedAgents: z.boolean().default(false),
    autoRepair: z.boolean().default(true),
    webLookups: z.boolean().default(true),
    imageSearchProvider: z.enum(["auto", "deepseek", "commons"]).default("auto"),
    deepseekApiKey: z.string().default(""),
    extraFolders: z.string().default(""),
    sidebarItem: z.boolean().default(true),
  }),
});

/** Where ImageSearch photos come from: DeepSeek first with Commons fallback, DeepSeek only, or Commons only. */
export type ImageSearchProvider = "auto" | "deepseek" | "commons";

export function parseFolders(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((folder) => folder.trim())
    .filter((folder) => folder !== "");
}
