export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const sourceCalendars = () =>
  (process.env.SOURCE_CALENDAR_IDS || "primary").split(",").map((s) => s.trim()).filter(Boolean);

export const userAgent = () => `travel-calendar/0.1.0 (+${env("REPO_URL")})`;
