import { createClerkClient } from "@clerk/nextjs/server";
import type { Buckets } from "./budget";
import { env } from "./config";
import { decrypt, encrypt } from "./crypto";

export interface State {
  lastRunAt?: string;
  errors: string[];
  buckets: Buckets;
}

const users = () => createClerkClient({ secretKey: env("CLERK_SECRET_KEY") }).users;

export async function load() {
  const user = await users().getUser(env("ALLOWED_USER_ID"));
  const data = user.privateMetadata as { refresh?: string; calendarId?: string; state?: string };
  return {
    refreshToken: data.refresh ? decrypt(data.refresh, env("TOKEN_KEY")) : undefined,
    calendarId: data.calendarId,
    state: { errors: [], buckets: {}, ...(data.state ? JSON.parse(data.state) : {}) } as State,
  };
}

// Metadata updates deep-merge, so state is kept as one string and replaced whole.
const write = (privateMetadata: Record<string, string | null>) =>
  users().updateUserMetadata(env("ALLOWED_USER_ID"), { privateMetadata });

export const saveRefreshToken = (value: string) => write({ refresh: encrypt(value, env("TOKEN_KEY")) });
export const saveCalendarId = (calendarId: string) => write({ calendarId });
export const saveState = (state: State) =>
  write({
    state: JSON.stringify({ ...state, errors: state.errors.slice(0, 10).map((e) => e.slice(0, 200)) }),
  });
