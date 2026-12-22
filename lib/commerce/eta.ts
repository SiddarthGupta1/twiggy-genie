/** About 30 km/h by scooter. */
export const MINUTES_PER_KM = 2;
/** Pickup and handover. */
export const HANDOVER_MINUTES = 5;

const EARTH_RADIUS_KM = 6371;

export type Point = { lat: number; lng: number };

export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Delivery ETA in whole minutes, rounded up so we never promise early. */
export function etaMinutes(prepMinutes: number, from: Point, to: Point): number {
  return Math.ceil(prepMinutes + distanceKm(from, to) * MINUTES_PER_KM + HANDOVER_MINUTES);
}
