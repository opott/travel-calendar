import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewer } from "@/lib/auth";
import { env } from "@/lib/config";
import { exchangeCode } from "@/lib/google";
import { message } from "@/lib/run";
import { saveRefreshToken } from "@/lib/store";

export async function GET(request: Request) {
  if (!(await viewer()).isOwner) return new Response("Forbidden", { status: 403 });
  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const expected = jar.get("google_state")?.value;
  jar.delete("google_state");
  const code = params.get("code");
  if (!expected || params.get("state") !== expected || !code) {
    return new Response("Google connection failed or expired. Go back and try again.", { status: 400 });
  }
  try {
    await saveRefreshToken(await exchangeCode(code));
  } catch (error) {
    return new Response(`Google connection failed: ${message(error)}`, { status: 502 });
  }
  return NextResponse.redirect(env("APP_URL"));
}
