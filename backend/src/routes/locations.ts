import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { LOCATION_ORDER } from "../lib/order.js";
import { TravelServiceUnavailable } from "../lib/travel.js";
import { lookUpAddress } from "../lib/schedule.js";

const router = Router();

const LOCATION_SELECT = {
  id: true,
  name: true,
  address: true,
  latitude: true,
  longitude: true,
  isSchool: true,
} as const;

/** What a request can set. Which location is the school is fixed (made by a migration). */
type LocationFields = { name: string; address: string | null };

type Coordinates = { latitude: number | null; longitude: number | null };

type Geocoded =
  | { address: string | null; coordinates: Coordinates; warning?: string }
  | { notFound: true };

/**
 * Looks the address up. A found address is saved in full as Digitransit has it, e.g.
 * "kansakoulukatu 3" as "Kansakoulukatu 3, Helsinki", so the admin sees what was
 * matched. If Digitransit can't be asked, the location is saved as typed, without
 * coordinates.
 */
async function geocode(address: string | null): Promise<Geocoded> {
  if (address === null) return { address, coordinates: { latitude: null, longitude: null } };
  try {
    const found = await lookUpAddress(address);
    if (!found) return { notFound: true };
    return { address: found.label, coordinates: { latitude: found.latitude, longitude: found.longitude } };
  } catch (err) {
    if (!(err instanceof TravelServiceUnavailable)) throw err;
    return {
      address,
      coordinates: { latitude: null, longitude: null },
      warning: `The address couldn't be looked up (${err.message}). Travel times to and from this location ` +
        "will be checked once it can be.",
    };
  }
}

const ADDRESS_NOT_FOUND = "Digitransit couldn't find this street address in Finland. Enter the street name in " +
  "Finnish, the house number and the city, e.g. \"Kansakoulukatu 3, Helsinki\".";

function saveLocation(id: number | null, data: LocationFields & Partial<Coordinates>) {
  return id === null
    ? prisma.location.create({ data, select: LOCATION_SELECT })
    : prisma.location.update({ where: { id }, data, select: LOCATION_SELECT });
}

// GET /locations
router.get("/", requireAuth, requireRole("admin", "instructor"), async (_req, res) => {
  try {
    const locations = await prisma.location.findMany({ orderBy: LOCATION_ORDER, select: LOCATION_SELECT });
    return res.status(200).json({ data: locations });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch locations", "FETCH_LOCATIONS_ERROR");
  }
});

// POST /locations
router.post("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const { name, address } = req.body;
    const location: LocationFields = { name: name.trim(), address: address?.trim() ?? null };

    const geocoded = await geocode(location.address);
    if ("notFound" in geocoded) return errorResponse(res, 400, ADDRESS_NOT_FOUND, "ADDRESS_NOT_FOUND");

    const created = await saveLocation(null, { ...location, address: geocoded.address, ...geocoded.coordinates });
    return res.status(201).json({
      data: created,
      ...(geocoded.warning && { warnings: [geocoded.warning] }),
    });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2002")) {
      return errorResponse(res, 409, "A location with this name already exists", "LOCATION_EXISTS");
    }
    return errorResponse(res, 500, "Failed to create location", "CREATE_LOCATION_ERROR");
  }
});

// PATCH /locations/:id
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, address } = req.body;
    if (name === undefined && address === undefined) {
      return errorResponse(res, 400, "No valid fields provided", "EMPTY_UPDATE");
    }

    const current = await prisma.location.findUnique({ where: { id }, select: LOCATION_SELECT });
    if (!current) return errorResponse(res, 404, "Location not found", "LOCATION_NOT_FOUND");

    const location: LocationFields = {
      name: name?.trim() ?? current.name,
      address: address === undefined ? current.address : address?.trim() ?? null,
    };

    // Only a new address is looked up again.
    let coordinates: Partial<Coordinates> = {};
    let warning: string | undefined;
    if (location.address !== current.address) {
      const geocoded = await geocode(location.address);
      if ("notFound" in geocoded) return errorResponse(res, 400, ADDRESS_NOT_FOUND, "ADDRESS_NOT_FOUND");
      location.address = geocoded.address;
      coordinates = geocoded.coordinates;
      warning = geocoded.warning;
    }

    const updated = await saveLocation(id, { ...location, ...coordinates });
    return res.status(200).json({ data: updated, ...(warning && { warnings: [warning] }) });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2002")) {
      return errorResponse(res, 409, "A location with this name already exists", "LOCATION_EXISTS");
    }
    if (isPrismaError(err, "P2025")) return errorResponse(res, 404, "Location not found", "LOCATION_NOT_FOUND");
    return errorResponse(res, 500, "Failed to update location", "UPDATE_LOCATION_ERROR");
  }
});

// DELETE /locations/:id
router.delete("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);

    const location = await prisma.location.findUnique({ where: { id }, select: { isSchool: true } });
    if (!location) return errorResponse(res, 404, "Location not found", "LOCATION_NOT_FOUND");
    if (location.isSchool) {
      return errorResponse(res, 409, "The school can't be deleted. Change its address instead.", "SCHOOL_LOCATION");
    }

    const sessions = await prisma.classSession.count({ where: { locationId: id } });
    if (sessions > 0) {
      return errorResponse(res, 409,
        `${sessions} session${sessions === 1 ? "" : "s"} take${sessions === 1 ? "s" : ""} place here. ` +
        "Move them to another location first.",
        "LOCATION_IN_USE");
    }

    await prisma.location.delete({ where: { id } });
    return res.status(200).json({ data: { message: "Location deleted successfully" } });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2025")) return errorResponse(res, 404, "Location not found", "LOCATION_NOT_FOUND");
    // A session added between the count and the delete.
    if (isPrismaError(err, "P2003")) {
      return errorResponse(res, 409, "Sessions take place here. Move them to another location first.", "LOCATION_IN_USE");
    }
    return errorResponse(res, 500, "Failed to delete location", "DELETE_LOCATION_ERROR");
  }
});

export default router;
