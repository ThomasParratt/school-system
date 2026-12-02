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

  const address = (label: string, street: string, housenumber: string, coordinates: [number, number] = [24.93, 60.17]) => ({
    geometry: { coordinates },
    properties: { layer: "address", label, street, housenumber },
  });

  it("geocodes an address within Finland, reading GeoJSON's longitude-first order", async () => {
    const { fetchFn, calls } = fakeFetch({
      features: [address("Kansakoulukatu 3, Helsinki", "Kansakoulukatu", "3", [24.933662, 60.167949])],
    });

    const found = await new DigitransitService("key", fetchFn).geocode("kansakoulukatu 3", { latitude: 60.1, longitude: 24.9 });

    expect(found).toEqual({ latitude: 60.167949, longitude: 24.933662, label: "Kansakoulukatu 3, Helsinki" });
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://api.digitransit.fi/geocoding/v1/search");
    expect(url.searchParams.get("text")).toBe("kansakoulukatu 3");
    expect(url.searchParams.get("layers")).toBe("address");
    expect(url.searchParams.get("boundary.rect.min_lat")).toBe("59.5");
    expect(url.searchParams.get("focus.point.lat")).toBe("60.1");
  });

  it("answers null for an address it can't find", async () => {
    const { fetchFn } = fakeFetch({ features: [] });

    expect(await new DigitransitService("key", fetchFn).geocode("Nowhere")).toBeNull();
  });

  // Digitransit's search answers its best guess for any text. These are real answers.
  it.each([
    ["a business with a similar name", "ddd",
      { geometry: { coordinates: [24.95, 60.16] }, properties: { layer: "venue", label: "Nina Dodd, Tehtaankatu 14, Helsinki" } }],
    ["a street without a house number", "Kansakoulukatu, Helsinki",
      { geometry: { coordinates: [24.93, 60.17] }, properties: { layer: "street", label: "Kansakoulukatu, Helsinki", street: "Kansakoulukatu" } }],
    ["another house on the street", "Kansakoulukatu 999, Helsinki", address("Kansakoulukatu 8, Helsinki", "Kansakoulukatu", "8")],
    ["another street with the same number", "Skolhusgatan 3, Helsingfors", address("Skutholminkaari 3, Helsinki", "Skutholminkaari", "3")],
  ])("rejects %s", async (_case, typed, feature) => {
    const { fetchFn } = fakeFetch({ features: [feature] });

    expect(await new DigitransitService("key", fetchFn).geocode(typed)).toBeNull();
  });

  it("takes the first result that is the typed address", async () => {
    const { fetchFn } = fakeFetch({
      features: [
        address("Hämeenkatu 15, Tampere", "Hämeenkatu", "15"),
        address("Hämeenkatu 10 A 15, Tampere", "Hämeenkatu", "10 A 15", [23.76, 61.5]),
      ],
    });

    // Typed without the umlaut; the building number is the 10 of "10 A 15".
    const found = await new DigitransitService("key", fetchFn).geocode("Hameenkatu 10 A 5, Tampere");

    expect(found).toEqual({ latitude: 61.5, longitude: 23.76, label: "Hämeenkatu 10 A 15, Tampere" });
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
