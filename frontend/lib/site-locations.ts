export const siteLocationFields = {
  site: "Project site",
  office: "Site office",
  store: "Site store",
} as const;

export type SiteLocationKey = keyof typeof siteLocationFields;
export type SitePin = { lat: number; lng: number };
export type SiteLocations = Partial<Record<SiteLocationKey, SitePin>>;
export const siteLocationKeys = Object.keys(siteLocationFields) as SiteLocationKey[];

export function isSitePin(value: unknown): value is SitePin {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { lat, lng } = value as Partial<SitePin>;
  return typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90
    && typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

export function parseSitePin(value: string): SitePin | null {
  const match = value.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))$/);
  if (!match) return null;
  const pin = { lat: Number(match[1]), lng: Number(match[2]) };
  return isSitePin(pin) ? pin : null;
}

export function siteDistanceKm(from: SitePin, to: SitePin) {
  const radians = Math.PI / 180;
  const lat = (to.lat - from.lat) * radians;
  const lng = (to.lng - from.lng) * radians;
  const a = Math.sin(lat / 2) ** 2
    + Math.cos(from.lat * radians) * Math.cos(to.lat * radians) * Math.sin(lng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, a)));
}
