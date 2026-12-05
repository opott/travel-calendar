"use server";

import { revalidatePath } from "next/cache";
import { runNow } from "@/lib/app";
import { viewer } from "@/lib/auth";
import { dayAndClock } from "@/lib/format";
import { message } from "@/lib/run";

export interface Report {
  heading: string;
  lines: string[];
}

export async function refresh(_previous: Report | null, form: FormData): Promise<Report> {
  if (!(await viewer()).isOwner) throw new Error("Forbidden");
  const dryRun = form.get("intent") === "preview";
  try {
    const result = await runNow(dryRun);
    const verbs = { create: "Create", update: "Update", delete: "Delete", touch: "No change" };
    const lines = result.changes.map((c) => `${verbs[c.type]}: ${c.event.title} (${dayAndClock(c.event.start)})`);
    if (!dryRun) revalidatePath("/");
    return {
      heading: dryRun ? "Preview: nothing was written to your calendar" : "Refreshed",
      lines: [...(lines.length ? lines : ["Nothing was due."]), ...result.errors.map((e) => `Error: ${e}`)],
    };
  } catch (error) {
    return { heading: "Run failed", lines: [message(error)] };
  }
}
