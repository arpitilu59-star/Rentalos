// The web app and standalone Expo projects share this file via scripts/sync-locales.mjs.
export const PROPERTY_TYPES = ["flat", "house", "room", "pg", "hostel", "shared", "shop", "office", "showroom", "godown", "plot"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_NAMES: Record<PropertyType, string> = {
  flat: "Apartment / Flat", house: "House / Villa", room: "Room", pg: "Paying guest (PG)",
  hostel: "Hostel", shared: "Shared room", shop: "Shop", office: "Office", showroom: "Showroom",
  godown: "Godown / Warehouse", plot: "Plot / Land",
};
export const isPropertyType = (type: unknown): type is PropertyType =>
  typeof type === "string" && (PROPERTY_TYPES as readonly string[]).includes(type);
export const propertyName = (type: unknown) => isPropertyType(type) ? PROPERTY_NAMES[type] : "";
export const nonResidential = (type: unknown) => isPropertyType(type) && ["shop","office","showroom","godown","plot"].includes(type);
export const fullHome = (type: unknown) => type === "flat" || type === "house";
export const homeSize = (size: unknown) => typeof size === "string" && ["1rk","1bhk","2bhk","3bhk","4bhk_plus"].includes(size);

type Field = { key: string; label: string; options?: readonly string[] };
const area: Field = { key: "area", label: "Area (sq ft)" };
const floor: Field = { key: "floor", label: "Floor", options: ["Basement","Ground floor","First floor","Second floor","Third floor or above"] };
const furnishing: Field = { key: "furnishing", label: "Furnishing", options: ["Unfurnished","Semi-furnished","Fully furnished"] };
const storage: Field = { key: "storage", label: "Storage type", options: ["Dry storage","Cold storage","Open yard"] };
const access: Field = { key: "loading", label: "Loading access", options: ["Truck access","Small vehicle access","Manual loading only"] };
const usage: Field = { key: "use", label: "Permitted use", options: ["Commercial","Residential","Industrial","Agricultural"] };
const required: Record<PropertyType, Field[]> = {
  flat: [furnishing], house: [furnishing], room: [], shared: [], hostel: [], pg: [],
  shop: [area,floor], showroom: [area,floor], office: [area,floor,furnishing],
  godown: [area,storage,access], plot: [area,usage],
};
export type ListingDetails = Record<string,string>;
export const fieldsFor = (type: unknown): Field[] => isPropertyType(type) ? required[type] : [];
export function detailsFor(type: unknown, input: unknown): ListingDetails {
  const result: ListingDetails = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return result;
  for (const field of fieldsFor(type)) {
    const value = (input as Record<string,unknown>)[field.key];
    if (typeof value === "string") result[field.key] = value.trim();
  }
  return result;
}
export function propertyIssue(type: unknown, input: unknown): string | null {
  if (!isPropertyType(type)) return "Select property type";
  const values = detailsFor(type,input);
  for (const {key,options} of fieldsFor(type)) {
    const value = values[key];
    if (!value || (options && !options.includes(value))) return "Complete the required property details.";
    if (key === "area" && (!/^[0-9]{1,9}(\.[0-9]{1,2})?$/.test(value) || Number(value) <= 0)) return "Enter a valid area in square feet.";
  }
  return null;
}
export function propertySummary(type: unknown, input: unknown, t: (s:string)=>string = s=>s) {
  const values = detailsFor(type,input);
  return [propertyName(type) && t(propertyName(type)), ...fieldsFor(type).map(({key, label}) =>
    values[key] && (key === "area" ? t(label) + " · " + values[key] : t(values[key])))].filter(Boolean).join(" · ");
}
export function propertyPayload(property_type: unknown, details: unknown) {
  const error = propertyIssue(property_type,details);
  if (error || !isPropertyType(property_type)) throw new Error(error ?? "Select property type");
  return {property_type, listing_details: detailsFor(property_type,details)};
}
