export class HttpError extends Error {
  constructor(public service: string, public status: number, public body: string) {
    super(`${service} returned ${status}`);
  }
}

export type Fetch = typeof fetch;

/** Never put the URL in an error: some carry API keys. */
export async function getJson<T>(fetcher: Fetch, service: string, url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!response.ok) throw new HttpError(service, response.status, (await response.text()).slice(0, 500));
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
