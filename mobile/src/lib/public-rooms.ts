import { infiniteQueryOptions } from "@tanstack/react-query";
import { locationSearch } from "./property-types";
import { supabase } from "./supabase";
import type { RoomRow } from "./rooms";

// Home and Explore share the first page and media cache. Never prefetch private rooms.
export function publicRooms(applied = "", occ: string | null = null, size: string | null = null, type: string | null = null) {
const PAGE = 20;
  return infiniteQueryOptions({
    staleTime: 30000,
    queryKey: ["rooms", applied, occ, size,type],
    initialPageParam: 0,
    getNextPageParam: (last: RoomRow[], all) =>
      last.length === PAGE ? all.length * PAGE : undefined,
    queryFn: async ({ pageParam, signal }) => {
      let s = supabase
        .from("rooms")
        .select(
          "id, room_number, capacity, occupied_count, rent_amount, occupant_type, room_size, myr_photos, properties!inner(name, property_type, myr_city, city, myr_cover_photos, verification_status, myr_lat, myr_lng, latitude, longitude)",
        )
        .eq("is_public", true)
        .eq("myr_available", true)
        .eq("properties.is_public_listing",true)
        .order("rent_amount", { ascending: true })
        .order("id")
        .range(pageParam, pageParam + PAGE - 1);
      if (applied) {
        s = s.or(locationSearch(applied), { foreignTable: "properties" });
      }
      if (type) s = s.eq("properties.property_type",type);
      if (occ) s = s.in("occupant_type", [occ, "anyone"]);
      if (size) s = s.eq("room_size", size);
      const { data, error } = await s.abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as RoomRow[];
    },
  });
}
