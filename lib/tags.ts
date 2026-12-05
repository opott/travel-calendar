import type { Mode, TravelTags } from "./types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** Google Calendar may store descriptions as HTML. */
export function plainText(description: string): string {
  return description
    .replace(/<\s*(br|\/p|\/div|\/li)\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name: string) => ENTITIES[name]!);
}

export type TagResult = { tags: TravelTags } | { error: string } | null;

export function parseTags(description: string): TagResult {
  const lines = plainText(description).split(/\r?\n/).map((line) => line.trim());
  const marker = lines.findIndex((line) => /(^|\s)#travel(\s|$)/i.test(line));
  if (marker === -1) return null;

  const values = new Map<string, string>();
  for (const line of lines.slice(marker + 1)) {
    const match = /^(from|to|mode|buffer|return)\s*:\s*(.*)$/i.exec(line);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (value && !values.has(key)) values.set(key, value);
  }

  const mode = values.get("mode")?.toLowerCase();
  if (!mode) return { error: "mode is missing (use drive, walk or transit)" };
  if (mode !== "drive" && mode !== "walk" && mode !== "transit") {
    return { error: `mode "${mode}" is not drive, walk or transit` };
  }

  const bufferText = values.get("buffer") ?? "10";
  if (!/^\d+$/.test(bufferText) || Number(bufferText) > 240) {
    return { error: `buffer "${bufferText}" must be a number of minutes from 0 to 240` };
  }

  const returnText = (values.get("return") ?? "no").toLowerCase();
  if (returnText !== "yes" && returnText !== "no") return { error: `return "${returnText}" must be yes or no` };

  return {
    tags: {
      from: values.get("from") ?? "home",
      to: values.get("to"),
      mode: mode as Mode,
      buffer: Number(bufferText),
      returnTrip: returnText === "yes",
    },
  };
}
