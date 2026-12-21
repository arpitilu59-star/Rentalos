import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { EMPTY_VIDEO_ASSETS } from "./video-media";

// Read through public RLS even for requests coming from the native server.
// A verified room photo is usable when there is no playable walkthrough.
export async function verifiedPhotoCover(roomId: string, publicClient?: SupabaseClient<Database>) {
  const client =
    publicClient ??
    createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  const { data: photo } = await client
    .from("live_feed_photos")
    .select("storage_path")
    .eq("room_id", roomId)
    .eq("verification_status", "verified")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const posterUrl = photo?.storage_path
    ? client.storage.from("live-feed-photos").getPublicUrl(photo.storage_path).data.publicUrl
    : null;
  return { ...EMPTY_VIDEO_ASSETS, posterUrl };
}
