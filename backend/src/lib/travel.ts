// Travel times and address lookups, from Digitransit (Finland's journey planner).
// Routes and tests use getTravelService(), so tests can swap in a fake with
// setTravelService() and never call the real API.

export type Coordinates = { latitude: number; longitude: number };

export type GeocodeResult = Coordinates & { label: string };

/** The service couldn't answer: no API key, a network error, a rate limit, an error reply. */
export class TravelServiceUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TravelServiceUnavailable";
  }
}

/**
 * The earliest arrival found, or null when there is no route. `complete` is false when
 * the public transport search couldn't run, typically because the date is past the
 * published timetables: then only walking was checked, and a late arrival isn't proof
 * that the trip can't be made.
 */
export type TravelEstimate = { arrival: Date | null; complete: boolean };

export interface TravelService {
  /**
   * The address's coordinates and its full form (the label), or null when it can't be
   * found as a real street address. `near` ranks matches close to it first, so an
   * address without a city finds the one near the school.
   */
  geocode(address: string, near?: Coordinates): Promise<GeocodeResult | null>;
  /**
   * When someone leaving `from` at `departAt` can be at `to` at the earliest, by public
   * transport or on foot, whichever arrives first.
   */
  earliestArrival(from: Coordinates, to: Coordinates, departAt: Date): Promise<TravelEstimate>;
}

const ROUTING_URL = "https://api.digitransit.fi/routing/v2/finland/gtfs/v1";
const GEOCODING_URL = "https://api.digitransit.fi/geocoding/v1/search";
const KEY_HEADER = "digitransit-subscription-key";
const TIMEOUT_MS = 8000;

// Finland's bounding box, so an address can't match somewhere abroad.
const FINLAND = { minLat: 59.5, maxLat: 70.1, minLon: 19.0, maxLon: 31.6 };

// Two searches in one request: walking only, and public transport (which walks to and
// from stops). The walking search on its own is what tells us whether walking wins.
const PLAN_QUERY = `
query Travel($origin: PlanCoordinateInput!, $destination: PlanCoordinateInput!, $departAt: OffsetDateTime!) {
  walk: planConnection(
    origin: { location: { coordinate: $origin } }
    destination: { location: { coordinate: $destination } }
    dateTime: { earliestDeparture: $departAt }
    modes: { directOnly: true, direct: [WALK] }
    first: 1
  ) { edges { node { end } } }
  transit: planConnection(
    origin: { location: { coordinate: $origin } }
    destination: { location: { coordinate: $destination } }
    dateTime: { earliestDeparture: $departAt }
    modes: { transitOnly: true }
    first: 5
  ) { edges { node { end } } routingErrors { code } }
}`;

// Transit search errors that mean "no answer", not "no route": the date is past the
// published timetables, or a place is outside the area Digitransit covers.
const INCONCLUSIVE_TRANSIT_ERRORS = new Set(["OUTSIDE_SERVICE_PERIOD", "OUTSIDE_BOUNDS", "LOCATION_NOT_FOUND"]);

type PlanResult = {
  edges?: { node?: { end?: string | null } | null }[] | null;
  routingErrors?: { code?: string }[] | null;
} | null;
type PlanResponse = {
  data?: { walk?: PlanResult; transit?: PlanResult } | null;
  errors?: { message?: string }[];
};

type GeocodeFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { label?: string; layer?: string; street?: string; housenumber?: string };
};

type GeocodeResponse = { features?: GeocodeFeature[] };

/** Lower case without accents, so "Hameenkatu" and "Hämeenkatu" compare equal. */
function normalise(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Whether a search result is the address that was typed. The search is fuzzy and
 * answers its best guess for any text: "ddd" finds a café called "Nina Dodd", and
 * "Kansakoulukatu 999" finds Kansakoulukatu 8. So a result counts only if it is a
 * street address, its street name is in the text, and its building number is one of
 * the numbers in the text ("10" of "10 A 15" for "Hämeenkatu 10 A 5").
 */
export function matchesTypedAddress(typed: string, feature: GeocodeFeature): boolean {
  const { layer, street, housenumber } = feature.properties ?? {};
  if (layer !== "address" || !street || !housenumber) return false;
  const building = /^\d+/.exec(housenumber)?.[0];
  const typedNumbers: string[] = typed.match(/\d+/g) ?? [];
  return building !== undefined &&
    typedNumbers.includes(building) &&
    normalise(typed).includes(normalise(street));
}

/** The Digitransit API, with the subscription key from DIGITRANSIT_API_KEY. */
export class DigitransitService implements TravelService {
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async geocode(address: string, near?: Coordinates): Promise<GeocodeResult | null> {
    const params = new URLSearchParams({
      text: address,
      // Several, since the best-ranked one may be another house on the same street.
      size: "10",
      lang: "fi",
      layers: "address",
      "boundary.rect.min_lat": String(FINLAND.minLat),
      "boundary.rect.max_lat": String(FINLAND.maxLat),
      "boundary.rect.min_lon": String(FINLAND.minLon),
      "boundary.rect.max_lon": String(FINLAND.maxLon),
      ...(near && { "focus.point.lat": String(near.latitude), "focus.point.lon": String(near.longitude) }),
    });
    const body = await this.request<GeocodeResponse>(`${GEOCODING_URL}?${params}`, { method: "GET" });

    const feature = body.features?.find(candidate => matchesTypedAddress(address, candidate));
    const coordinates = feature?.geometry?.coordinates;
    if (!feature || !coordinates) return null;
    // GeoJSON order: longitude first.
    const [longitude, latitude] = coordinates;
    return { latitude, longitude, label: feature.properties?.label ?? address };
  }

  async earliestArrival(from: Coordinates, to: Coordinates, departAt: Date): Promise<TravelEstimate> {
    const body = await this.request<PlanResponse>(ROUTING_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: PLAN_QUERY,
        variables: { origin: from, destination: to, departAt: departAt.toISOString() },
      }),
    });

    if (body.errors?.length) {
      throw new TravelServiceUnavailable(`Digitransit answered an error: ${body.errors[0]?.message ?? "unknown"}`);
    }

    const arrivals = [body.data?.walk, body.data?.transit]
      .flatMap(result => result?.edges ?? [])
      .map(edge => edge.node?.end)
      .filter((end): end is string => typeof end === "string")
      .map(end => new Date(end))
      .filter(end => !Number.isNaN(end.getTime()));

    const complete = !(body.data?.transit?.routingErrors ?? [])
      .some(error => error.code !== undefined && INCONCLUSIVE_TRANSIT_ERRORS.has(error.code));
    const arrival = arrivals.length === 0 ? null : new Date(Math.min(...arrivals.map(end => end.getTime())));
    return { arrival, complete };
  }

  private async request<T>(url: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), [KEY_HEADER]: this.apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new TravelServiceUnavailable(`Digitransit could not be reached: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) {
      // 403 is also what Digitransit answers when the rate limit or quota is used up.
      throw new TravelServiceUnavailable(`Digitransit answered HTTP ${res.status}`);
    }
    try {
      return (await res.json()) as T;
    } catch {
      throw new TravelServiceUnavailable("Digitransit answered something other than JSON");
    }
  }
}

/** Used when DIGITRANSIT_API_KEY isn't set: every call is "unavailable". */
class UnconfiguredService implements TravelService {
  geocode(): Promise<GeocodeResult | null> {
    return Promise.reject(new TravelServiceUnavailable("DIGITRANSIT_API_KEY is not set"));
  }
  earliestArrival(): Promise<TravelEstimate> {
    return Promise.reject(new TravelServiceUnavailable("DIGITRANSIT_API_KEY is not set"));
  }
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 1000;

/**
 * Remembers route answers, keyed by the two places and the departure time, so moving
 * a session back and forth doesn't ask Digitransit again. Failures aren't remembered.
 */
export class CachedTravelService implements TravelService {
  private readonly estimates = new Map<string, { estimate: TravelEstimate; expires: number }>();

  constructor(private readonly inner: TravelService) {}

  geocode(address: string, near?: Coordinates) {
    return this.inner.geocode(address, near);
  }

  async earliestArrival(from: Coordinates, to: Coordinates, departAt: Date): Promise<TravelEstimate> {
    const key = `${from.latitude},${from.longitude}|${to.latitude},${to.longitude}|${departAt.toISOString()}`;
    const hit = this.estimates.get(key);
    if (hit && hit.expires > Date.now()) return hit.estimate;

    const estimate = await this.inner.earliestArrival(from, to, departAt);
    if (this.estimates.size >= CACHE_MAX_ENTRIES) {
      // Maps iterate in insertion order, so this drops the oldest entry.
      const oldest = this.estimates.keys().next().value;
      if (oldest !== undefined) this.estimates.delete(oldest);
    }
    this.estimates.set(key, { estimate, expires: Date.now() + CACHE_TTL_MS });
    return estimate;
  }
}

function defaultService(): TravelService {
  const key = process.env.DIGITRANSIT_API_KEY?.trim();
  return key ? new CachedTravelService(new DigitransitService(key)) : new UnconfiguredService();
}

let service: TravelService | null = null;

export function getTravelService(): TravelService {
  service ??= defaultService();
  return service;
}

/** For tests: replace the service, or pass null to go back to the default. */
export function setTravelService(next: TravelService | null): void {
  service = next;
}
