import { getJson, type Fetch } from "./http";
import { NoRoute } from "./routing/errors";
import type { Point } from "./types";

export function parsePlaces(json: string | undefined): Map<string, string> {
  if (!json) return new Map();
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("PLACES is not valid JSON");
  }
  return new Map(Object.entries(value as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
}

const COORDINATES = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

export function placeResolver(places: Map<string, string>, key: string, fetcher: Fetch = fetch) {
  const cache = new Map<string, Promise<Point>>();

  const lookup = async (name: string): Promise<Point> => {
    const address = places.get(name.toLowerCase()) ?? name;
    if (address.toLowerCase() === "home" && !places.has("home")) throw new Error('Add "home" to PLACES');
    const literal = COORDINATES.exec(address);
    if (literal) return { lat: Number(literal[1]), lon: Number(literal[2]) };
    // Results are biased towards central Birmingham.
    const query = new URLSearchParams({ key, limit: "1", countrySet: "GB", lat: "52.48", lon: "-1.90" });
    const data = await getJson<{ results?: { position: Point }[] }>(
      fetcher,
      "TomTom search",
      `https://api.tomtom.com/search/2/search/${encodeURIComponent(address)}.json?${query}`,
    );
    const position = data.results?.[0]?.position;
    if (!position) throw new NoRoute(`Could not find "${name}"`);
    return { lat: position.lat, lon: position.lon };
  };

  return (name: string): Promise<Point> => {
    let found = cache.get(name);
    if (!found) cache.set(name, (found = lookup(name)));
    return found;
  };
}
