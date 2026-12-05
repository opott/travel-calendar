import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewer } from "@/lib/auth";
import { consentUrl } from "@/lib/google";

export async function GET() {
  if (!(await viewer()).isOwner) return new Response("Forbidden", { status: 403 });
  const state = randomBytes(24).toString("hex");
  (await cookies()).set("google_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return NextResponse.redirect(consentUrl(state));
}
