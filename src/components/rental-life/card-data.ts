import { unitNumber, nonResidential } from "@/lib/property-types";
export type Listing = {
  id: string;
  room_number?: string;
  title?: string;
  capacity?: number;
  occupied_count?: number;
  rent_amount: number | null;
  myr_photos: unknown;
  properties: {
    name: string;
    myr_city?: string | null;
    city: string | null;
    property_type: string | null;
    myr_cover_photos?: unknown;
    verification_status?: string | null;
    listing_details?: unknown;
    locality?: string | null;
  } | null;
  cleaning_amount?: number | null;
  additional_charges?:
    { label: string; amount: number; active?: boolean; frequency?: string }[] | null;
  water_per_person?: number | null;
  electricity_per_unit?: number | null;
  myr_deposit?: number | null;
};
export const valid = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
export const money = (n: unknown) =>
  valid(n) ? "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "Not listed";
export function title(r: Listing) {
  return (
    r.title ||
    [
      r.properties?.name,
      r.room_number &&
        (nonResidential(r.properties?.property_type) ? "Unit " : "Room ") +
          unitNumber(r.room_number),
    ]
      .filter(Boolean)
      .join(" · ") ||
    "Rental"
  );
}
export function terms(r: Listing) {
  const fields = r.properties?.listing_details as {
    rent_basis?: string;
    rent_unit?: string;
  } | null;
  const value = fields?.rent_basis ?? fields?.rent_unit;
  const unit =
    value === "bed" || value === "per_bed"
      ? "bed"
      : value === "home" || value === "per_home"
        ? "home"
        : value === "room" || value === "per_room"
          ? "room"
          : null;
  const charges = Array.isArray(r.additional_charges)
    ? r.additional_charges.filter(
        (c) => c && c.active !== false && (!c.frequency || c.frequency === "monthly"),
      )
    : null;
  const fixed =
    charges && charges.every((c) => valid(c.amount)) && valid(r.cleaning_amount)
      ? charges.reduce((sum, c) => sum + c.amount, r.cleaning_amount)
      : null;
  const cost =
    unit && valid(r.rent_amount) && valid(fixed) ? money(r.rent_amount + fixed) : "Check terms";
  return {
    unit,
    fields: {
      "Rent unit": unit ?? "Check terms",
      "Monthly rent": money(r.rent_amount),
      "Listed deposit": money(r.myr_deposit),
      "Fixed charges": money(fixed),
      "Electricity / unit": money(r.electricity_per_unit),
      "Water / person": money(r.water_per_person),
      "Fixed monthly cost": cost,
    },
  };
}
export function positions(length: number, index: number) {
  return length < 2
    ? [index]
    : length === 2
      ? [0, 1]
      : [(index + length - 1) % length, index, (index + 1) % length];
}
