import { env } from "./config";
import { getJson, HttpError, type Fetch } from "./http";

export const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/calendar.app.created",
];

export const redirectUri = () => new URL("/api/google/callback", env("APP_URL")).toString();

export function consentUrl(state: string): string {
  const query = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
}

interface TokenReply {
  access_token: string;
  refresh_token?: string;
  scope?: string;
}

const token = (params: Record<string, string>, fetcher: Fetch = fetch) =>
  getJson<TokenReply>(fetcher, "Google sign-in", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      ...params,
    }),
  });

export async function exchangeCode(code: string): Promise<string> {
  const reply = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  const granted = new Set(reply.scope?.split(" "));
  if (!SCOPES.every((s) => granted.has(s))) throw new Error("Both calendar permissions must be ticked");
  if (!reply.refresh_token) throw new Error("Google did not return a refresh token");
  return reply.refresh_token;
}

export class Reconnect extends Error {
  constructor() {
    super("Google access has expired or been revoked: reconnect on the status page");
  }
}

export async function accessToken(refreshToken: string): Promise<string> {
  try {
    return (await token({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token;
  } catch (error) {
    if (error instanceof HttpError && error.body.includes("invalid_grant")) throw new Reconnect();
    throw error;
  }
}
