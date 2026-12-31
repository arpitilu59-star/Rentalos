/**
 * Public, read-only city data for SEO pages and the sitemap. Uses the anon/publishable key on
 * purpose (not service-role): row-level security decides what is public, exactly as in browse.
 * Never selects landlord or tenant personal data.
 */
import { nonResidential, unitNumber } from "./property-types";
import { publicCityCache, rankedCities } from "./city-cache.server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { cityFromSlug, groupCities, isKnownCity, slugifyCity } from "@/lib/cities";

export function publicClient() {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type PublicCosts = {
  cleaning_amount:number|null;
  myr_deposit:number|null;
  electricity_per_unit:number|null;
  water_per_person:number|null;
  additional_charges:{label:string;amount:number}[]|null;
};
type RoomRow = PublicCosts & {
  id: string;
  room_number: string;
  rent_amount: number;
  myr_amenities: string[] | null;
  myr_photos: unknown;
  updated_at?: string;
  properties: {
    name: string;
    basis: string|null;
    unit: string|null;
    area_name: string|null;
    myr_city: string | null;
    city: string | null;
    myr_address: string | null;
    address: string | null;
    property_type: string | null;
    myr_cover_photos: unknown;
  } | null;
};

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export type CityPageData = {
  slug: string;
  city: string;
  known: boolean;
  total: number;
  minRent: number | null;
  maxRent: number | null;
  types: string[];
  localities: string[];
  rooms: Array<{
    id: string;
    title: string;
    rent: number;
    costs: PublicCosts;
    areaName: string|null;
    basis: string|null;
    type: string | null;
    locality: string | null;
    cover: string | null;
    amenities: string[];
  }>;
  otherCities: Array<{ slug: string; name: string; count: number }>;
};

export const loadCityCounts = publicCityCache(async () => {
  const {data,error} = await publicClient().rpc("rentalos_city_counts");
  if (error) throw new Error("City availability could not be loaded.");
  return data ?? [];
});

export async function loadCityPage(slugInput: string): Promise<CityPageData | null> {
  const slug = slugifyCity(slugInput);
  const city = cityFromSlug(slug);
  if (!slug || !city) return null;
  const db = publicClient();

  // Exact, case-insensitive match; the pattern only ever contains [a-z0-9 ] (from the slug).
  const pattern = city.replace(/[^A-Za-z0-9 ]/g, "");
  const [{ data, error }, counts] = await Promise.all([db
    .from("rooms")
    .select(
      "id, room_number, rent_amount, cleaning_amount, myr_deposit, electricity_per_unit, water_per_person, additional_charges, myr_amenities, myr_photos, properties!inner(basis:listing_details->>rent_basis, unit:listing_details->>rent_unit, area_name:location_details->>locality, name, myr_city, city, myr_address, address, property_type, myr_cover_photos)",
    )
    .eq("is_public", true)
    .eq("myr_available", true)
    .eq("properties.is_public_listing", true)
    .or(`myr_city.ilike.${pattern},city.ilike.${pattern}`, { foreignTable: "properties" })
    .order("rent_amount", { ascending: true })
    .limit(200), loadCityCounts().catch(() => [])]);
  if (error) throw new Error("City listings could not be loaded.");

  const rows = ((data ?? []) as unknown as RoomRow[]).filter(
    (r) => slugifyCity(r.properties?.myr_city || r.properties?.city || "") === slug,
  );

  const known = isKnownCity(slug);
  const otherCities = rankedCities(counts)
    .filter((c) => c.slug !== slug)
    .slice(0, 12);

  if (!rows.length && !known) return null; // unknown city with nothing listed: a real 404, not thin content

  const rents = rows.map((r) => Number(r.rent_amount)).filter((n) => Number.isFinite(n) && n > 0);
  const localities = [
    ...new Set(
      rows
        .map((r) => (r.properties?.myr_address || r.properties?.address || "").split(",")[0].trim())
        .filter((x) => x.length > 2 && x.length < 40),
    ),
  ].slice(0, 8);
  const types = [...new Set(rows.map((r) => r.properties?.property_type).filter((x): x is string => !!x))];

  return {
    slug,
    city,
    known,
    total: rows.length,
    minRent: rents.length ? Math.min(...rents) : null,
    maxRent: rents.length ? Math.max(...rents) : null,
    types,
    localities,
    rooms: rows.slice(0, 24).map((r) => ({
      id: r.id,
      title: `${r.properties?.name ?? "Property"} · ${nonResidential(r.properties?.property_type) ? "Unit" : "Room"} ${unitNumber(r.room_number)}`,
      rent: r.rent_amount,
      costs: {
        cleaning_amount:r.cleaning_amount,
        myr_deposit:r.myr_deposit,
        electricity_per_unit:r.electricity_per_unit,
        water_per_person:r.water_per_person,
        additional_charges:r.additional_charges,
      },
      areaName:r.properties?.area_name??null,
      basis:r.properties?.basis??r.properties?.unit??null,
      type: r.properties?.property_type ?? null,
      locality: (r.properties?.myr_address || r.properties?.address || "").split(",")[0].trim() || null,
      cover: strArr(r.myr_photos)[0] ?? strArr(r.properties?.myr_cover_photos)[0] ?? null,
      amenities: strArr(r.myr_amenities).slice(0, 4),
    })),
    otherCities,
  };
}

export async function loadSitemapData() {
  const db = publicClient();
  const { data } = await db
    .from("rooms")
    .select("id, updated_at, properties!inner(myr_city, city)")
    .eq("is_public", true)
    .eq("myr_available", true)
    .eq("properties.is_public_listing", true)
    .order("updated_at", { ascending: false })
    .limit(5000);
  const rows = (data ?? []) as unknown as Array<{
    id: string;
    updated_at: string;
    properties: { myr_city: string | null; city: string | null } | null;
  }>;
  return {
    rooms: rows.map((r) => ({ id: r.id, updatedAt: r.updated_at })),
    cities: groupCities(rows.map((r) => r.properties?.myr_city || r.properties?.city)),
  };
}

/** Use the city aggregate for totals. A partial page is never a locality ranking. */
export async function loadPostcard(slug:string){
 const count=rankedCities(await loadCityCounts()).find(row=>row.slug===slug)?.count??0
 const result={count,areas:[] as string[]}
 if(!count)return result
 const city=cityFromSlug(slug)
 if(!city||!isKnownCity(slug))return result
 const db=publicClient()
 const seen=new Set<string>(),areas=new Map<string,{name:string;total:number}>()
 let offset=0
 try{
  while(seen.size<count){
   const {data,error}=await db.from("rooms").select("id,capacity,occupied_count,properties!inner(myr_city,city,locality:location_details->>locality)")
   .eq("is_public",true).eq("myr_available",true).eq("properties.is_public_listing",true)
   .or("myr_city.ilike."+city+",city.ilike."+city,{foreignTable:"properties"})
   .order("id").range(offset,offset+499)
   if(error||!data?.length)return result
   offset+=data.length
   for(const {id,capacity,occupied_count,properties:p} of data){
    if(!p||occupied_count>=capacity||slugifyCity(p.myr_city?.trim()||p.city||"")!==slug||seen.has(id))continue
    seen.add(id)
    const area=typeof p.locality==="string"?p.locality.trim().replace(/\s+/g," "):""
    if(!area||area.length>100)return result
    const key=area.toLowerCase()
    const row=areas.get(key)??{name:area,total:0}
    row.total++
    areas.set(key,row)
   }
   if(seen.size>count)return result
  }
  result.areas=[...areas.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name)).slice(0,2).map(row=>row.name)
 }catch{/* Total remains valid even when locality data is unavailable. */}
 return result
}
