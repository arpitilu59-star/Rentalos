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

export const LOCATION_FIELDS = [
  ["area", "Nearby area"], ["landmark", "Landmark"], ["locality", "Locality"],
  ["district", "District"], ["state", "State"], ["pincode", "PIN code"],
] as const;
export function addressParts(raw: unknown): ListingDetails {
  const src = raw && typeof raw==="object" ? raw as Record<string,unknown> : {};
  return Object.fromEntries(LOCATION_FIELDS.map(([k])=>[k,typeof src[k]==="string" ? src[k].trim() : ""]));
}
export function addressIssue(parts: unknown, city: unknown, address: unknown, lat: unknown, lng: unknown) {
  if (typeof lat!=="number" || typeof lng!=="number" || !Number.isFinite(lat) || !Number.isFinite(lng)
    || Math.abs(lat)>90 || Math.abs(lng)>180 || (!lat && !lng)) return "Use GPS at the property to confirm its location.";
  if (typeof city!=="string" || city.trim().length<2 || typeof address!=="string" || address.trim().length<3)
    return "Enter the city and complete address.";
  const values=addressParts(parts);
  if (LOCATION_FIELDS.some(([k])=>values[k].length<2 || values[k].length>100)) return "Complete all the address fields.";
  if (!/^[1-9][0-9]{5}$/.test(values.pincode)) return "Enter a valid six-digit PIN code.";
  return null;
}
export function pgRent(beds: number, value: string, mode: "bed"|"room"="bed") {
  if (!Number.isInteger(beds)||beds<1||beds>50||!/^\d{1,8}(\.\d{1,2})?$/.test(value.trim())) return null;
  const paise=Math.round(Number(value)*100);
  if (!paise || (mode==="room" && paise%beds)) return null;
  const bed=mode==="room"?paise/beds:paise;
  return {bed:bed/100,room:bed*beds/100};
}
export function bedSummary(beds: number, taken: number, t:(s:string)=>string=s=>s) {
  return [beds+" "+t(beds===1 ? "bed" : "beds"),taken+" "+t("occupied"), Math.max(0,beds-taken)+" "+t("available")].join(" · ");
}
// Allocate any residual paise in stable tenant ID order, so all shares sum to the room cost.
export function meterShare(delta:number,rate:number,count=1,index=0) {
  if (!Number.isInteger(count) || count<1 || !Number.isInteger(index)||index<0 ||index>=count)
    throw new Error("Check current occupants.");
  const paise=Math.round((Math.max(0,delta)*rate+Number.EPSILON)*100);
  return {units:Math.round(Math.max(0,delta)/count*1e6)/1e6,
    amount:(Math.floor(paise/count)+(index<paise%count?1:0))/100};
}

// Preserve identifiers like 009. Remove only redundant UI prefixes.
export function unitNumber(raw: string) {
  const label = String(raw ?? "").trim();
  return label.replace(/^(?:(?:room|unit|कमरा|रूम)\s*[-:#.]?\s+(?=\S))+/iu, "") || label;
}
const aliases: Record<string, string> = {
  "जयपुर": "Jaipur", "दिल्ली": "Delhi", "मुंबई": "Mumbai", "पुणे": "Pune",
  "मानसरोवर": "Mansarovar", "जोधपुर": "Jodhpur", "उदयपुर": "Udaipur",
  "कोटा": "Kota", "अजमेर": "Ajmer", "गुरुग्राम": "Gurugram", "नोएडा": "Noida",
};
export function locationSearch(raw:string, cityOnly=false) {
  const clean=raw.normalize("NFC").replace(/[\u0000-\u001f\\"%_*]/g," ").replace(/\s+/g," ").trim().slice(0,80);
  if(!clean) return 'id.is.null';
  const fields=cityOnly ? ["myr_city","city"] : [
    "name","myr_address","address","myr_city","city","location_details->>locality",
    "location_details->>landmark","location_details->>area","location_details->>district","location_details->>pincode"
  ];
  const mapped=Object.prototype.hasOwnProperty.call(aliases,clean) ? aliases[clean] : null;
  return (mapped?[clean,mapped]:[clean]).flatMap(value=>fields.map(field=>field+'.ilike."%'+value+'%"')).join(",");
}
