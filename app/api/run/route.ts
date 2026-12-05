import { after } from "next/server";
import { runNow } from "@/lib/app";
import { env } from "@/lib/config";
import { sameSecret } from "@/lib/crypto";
import { message } from "@/lib/run";

export const maxDuration = 300;

async function handle(request: Request) {
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${env("CRON_SECRET")}`)) {
    return new Response("Unauthorised", { status: 401 });
  }
  // Answer at once: schedulers give up long before a slow run finishes.
  after(async () => {
    try {
      await runNow(false);
    } catch (error) {
      console.error("Run failed:", message(error));
    }
  });
  return Response.json({ accepted: true }, { status: 202 });
}

export const GET = handle;
export const POST = handle;
