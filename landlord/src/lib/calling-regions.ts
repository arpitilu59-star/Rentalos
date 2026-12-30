import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import data from "./calling-regions.json";
export const regions = data;
export function searchRegions(query: string) {
  const q = query.trim().toLowerCase();
  return regions.filter(
    (r) =>
      r.name.toLowerCase().includes(q) || r.iso.toLowerCase().startsWith(q) || r.dial.includes(q),
  );
}
export function normalizeLoginPhone(input: string, iso: string) {
  const raw = input
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");
  if (!/^\+?\d+$/.test(raw) || !regions.some((r) => r.iso === iso)) return null;
  const n = parsePhoneNumberFromString(raw, iso as CountryCode);
  return n?.isPossible() && /^\+[1-9]\d{7,14}$/.test(n.number) ? n.number : null;
}
