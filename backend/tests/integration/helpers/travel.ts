import { afterEach } from "vitest";
import {
  setTravelService,
  TravelServiceUnavailable,
  type Coordinates,
  type GeocodeResult,
  type TravelEstimate,
  type TravelService,
} from "../../../src/lib/travel.js";

const key = (from: Coordinates, to: Coordinates) =>
  `${from.latitude},${from.longitude}->${to.latitude},${to.longitude}`;

/**
 * Stands in for Digitransit. Travel takes the minutes set with setMinutes (the same
 * both ways); a pair without minutes has no route.
 */
export class FakeTravelService implements TravelService {
  /** Throw TravelServiceUnavailable, as when Digitransit can't be reached. */
  unavailable = false;
  /** Answer as if the date were past the published timetables. */
  timetablesMissing = false;
  routeCalls = 0;
  geocodeCalls = 0;
  /** The `near` of the last lookup. */
  lastNear: Coordinates | undefined;

  private readonly addresses = new Map<string, GeocodeResult>();
  private readonly minutes = new Map<string, number>();

  /** An address the fake finds, answering `label` as its full form (the typed text by default). */
  addAddress(address: string, coordinates: Coordinates, label = address) {
    this.addresses.set(address, { ...coordinates, label });
  }

  setMinutes(a: Coordinates, b: Coordinates, minutes: number) {
    this.minutes.set(key(a, b), minutes);
    this.minutes.set(key(b, a), minutes);
  }

  async geocode(address: string, near?: Coordinates): Promise<GeocodeResult | null> {
    this.geocodeCalls += 1;
    this.lastNear = near;
    if (this.unavailable) throw new TravelServiceUnavailable("Digitransit could not be reached");
    return this.addresses.get(address) ?? null;
  }

  async earliestArrival(from: Coordinates, to: Coordinates, departAt: Date): Promise<TravelEstimate> {
    this.routeCalls += 1;
    if (this.unavailable) throw new TravelServiceUnavailable("Digitransit could not be reached");
    const minutes = this.minutes.get(key(from, to));
    return {
      arrival: minutes === undefined ? null : new Date(departAt.getTime() + minutes * 60 * 1000),
      complete: !this.timetablesMissing,
    };
  }
}

/** A fresh fake for each test in the file. */
export function useFakeTravel(): FakeTravelService {
  const fake = new FakeTravelService();
  afterEach(() => {
    fake.unavailable = false;
    fake.timetablesMissing = false;
    fake.routeCalls = 0;
    fake.geocodeCalls = 0;
  });
  setTravelService(fake);
  return fake;
}
