import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DEFAULT_IMAGE_MIB = 5;
// Images travel as base64 data URLs. Leave room for encoding and the RPC envelope.
export const MAX_IMAGE_MIB = 64;
export const imageLimitMiB = z.number().int().min(1).max(MAX_IMAGE_MIB);

export const genuiSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 1,
  schema: z.object({
    autoInstructions: z.boolean().default(true),
    skipSpawnedAgents: z.boolean().default(false),
    autoRepair: z.boolean().default(true),
    webLookups: z.boolean().default(true),
    maxImageMiB: imageLimitMiB.default(DEFAULT_IMAGE_MIB),
    extraFolders: z.string().default(""),
    sidebarItem: z.boolean().default(true),
  }),
});

export function parseFolders(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((folder) => folder.trim())
    .filter((folder) => folder !== "");
}
