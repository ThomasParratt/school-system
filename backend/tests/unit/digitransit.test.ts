import { describe, expect, it } from "vitest";
import { CachedTravelService, DigitransitService, TravelServiceUnavailable } from "../../src/lib/travel.js";

// Checks how the client reads Digitransit's answers, with fetch faked. Requests are
// recorded so the tests can see what was sent.

type Recorded = { url: string; init: RequestInit };

function fakeFetch(answer: unknown, status = 200) {
  const calls: Recorded[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fetchFn, calls };
}

const FROM = { latitude: 60.17, longitude: 24.94 };
const TO = { latitude: 60.2, longitude: 24.95 };
const DEPART = new Date("2026-12-07T10:45:00.000Z");

const plan = (ends: string[], routingErrors: string[] = []) => ({
  edges: ends.map(end => ({ node: { end } })),
  routingErrors: routingErrors.map(code => ({ code })),
});

describe("DigitransitService", () => {
  it("answers the earliest arrival of walking and public transport, and sends the key", async () => {
    const { fetchFn, calls } = fakeFetch({
      data: {
        walk: plan(["2026-12-07T13:30:00+02:00"]),
        transit: plan(["2026-12-07T13:20:00+02:00", "2026-12-07T13:25:00+02:00"]),
      },
    });

    const estimate = await new DigitransitService("secret", fetchFn).earliestArrival(FROM, TO, DEPART);

    expect(estimate).toEqual({ arrival: new Date("2026-12-07T11:20:00.000Z"), complete: true });
    const sent = calls[0]!;
    expect(sent.url).toBe("https://api.digitransit.fi/routing/v2/finland/gtfs/v1");
    expect((sent.init.headers as Record<string, string>)["digitransit-subscription-key"]).toBe("secret");
    expect(JSON.parse(String(sent.init.body)).variables).toEqual({
      origin: FROM, destination: TO, departAt: "2026-12-07T10:45:00.000Z",
    });
  });

  it("uses walking when it's quicker", async () => {
    const { fetchFn } = fakeFetch({
      data: { walk: plan(["2026-12-07T12:55:00+02:00"]), transit: plan([], ["WALKING_BETTER_THAN_TRANSIT"]) },
    });

    const estimate = await new DigitransitService("key", fetchFn).earliestArrival(FROM, TO, DEPART);

    expect(estimate).toEqual({ arrival: new Date("2026-12-07T10:55:00.000Z"), complete: true });
  });

  it("says the answer is incomplete when the date is past the timetables", async () => {
    const { fetchFn } = fakeFetch({
      data: { walk: plan(["2026-12-07T14:00:00+02:00"]), transit: plan([], ["OUTSIDE_SERVICE_PERIOD"]) },
    });

    const estimate = await new DigitransitService("key", fetchFn).earliestArrival(FROM, TO, DEPART);

    expect(estimate.complete).toBe(false);
  });

  it("answers no arrival when there is no route", async () => {
    const { fetchFn } = fakeFetch({ data: { walk: plan([]), transit: plan([], ["NO_TRANSIT_CONNECTION"]) } });

    expect(await new DigitransitService("key", fetchFn).earliestArrival(FROM, TO, DEPART))
      .toEqual({ arrival: null, complete: true });
  });

  it.each([
    ["an HTTP error (e.g. the rate limit)", fakeFetch({}, 403).fetchFn],
    ["a GraphQL error", fakeFetch({ errors: [{ message: "Validation error" }] }).fetchFn],
    ["a network failure", (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch],
  ])("is unavailable on %s", async (_case, fetchFn) => {
    await expect(new DigitransitService("key", fetchFn).earliestArrival(FROM, TO, DEPART))
      .rejects.toBeInstanceOf(TravelServiceUnavailable);
  });

  it("geocodes an address within Finland, reading GeoJSON's longitude-first order", async () => {
    const { fetchFn, calls } = fakeFetch({
      features: [{ geometry: { coordinates: [24.9414, 60.1710] }, properties: { label: "Kaivokatu 1, Helsinki" } }],
    });

    const found = await new DigitransitService("key", fetchFn).geocode("Kaivokatu 1");

    expect(found).toEqual({ latitude: 60.171, longitude: 24.9414, label: "Kaivokatu 1, Helsinki" });
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://api.digitransit.fi/geocoding/v1/search");
    expect(url.searchParams.get("text")).toBe("Kaivokatu 1");
    expect(url.searchParams.get("boundary.rect.min_lat")).toBe("59.5");
  });

  it("answers null for an address it can't find", async () => {
    const { fetchFn } = fakeFetch({ features: [] });

    expect(await new DigitransitService("key", fetchFn).geocode("Nowhere")).toBeNull();
  });
});

describe("CachedTravelService", () => {
  it("asks once for the same trip and departure", async () => {
    const { fetchFn, calls } = fakeFetch({ data: { walk: plan(["2026-12-07T13:30:00+02:00"]), transit: plan([]) } });
    const cached = new CachedTravelService(new DigitransitService("key", fetchFn));

    await cached.earliestArrival(FROM, TO, DEPART);
    await cached.earliestArrival(FROM, TO, DEPART);
    await cached.earliestArrival(FROM, TO, new Date("2026-12-07T11:00:00.000Z"));

    expect(calls).toHaveLength(2);
  });
});
