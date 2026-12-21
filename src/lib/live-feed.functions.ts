import { z } from "zod";
import { assertOwnedVideoPath, EMPTY_VIDEO_ASSETS, mediaPaths } from "./video-media";
import { createServerFn } from "@tanstack/react-start";
import { requireEntitlement } from "@/lib/subscription/entitlements";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

export type LiveFeedTarget =
  | { kind: "myr_listing"; id: string }
  | { kind: "myr_room"; id: string }
  | { kind: "property"; id: string }
  | { kind: "room"; id: string };

const MAX_DISTANCE_M = 50;

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const submitLiveVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        target: z.object({
          kind: z.enum(["myr_listing", "myr_room", "property", "room"]),
          id: z.string().uuid(),
        }),
        storage_path: z.string().max(200),
        captured_lat: z.number().finite().min(-90).max(90),
        captured_lng: z.number().finite().min(-180).max(180),
        random_prompt: z.string().min(1).max(200),
        duration_seconds: z.number().finite().min(5).max(45),
        mime_type: z.string().max(100).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await requireEntitlement(userId, "live_feed_video");
    const {
      target,
      storage_path,
      captured_lat,
      captured_lng,
      random_prompt,
      duration_seconds,
      mime_type,
    } = data;

    if (duration_seconds < 5 || duration_seconds > 45) {
      throw new Error("Video duration must be 5-45 seconds.");
    }

    assertOwnedVideoPath(storage_path, userId);

    let target_lat: number | null = null;
    let target_lng: number | null = null;
    const targetCol: Record<LiveFeedTarget["kind"], string> = {
      myr_listing: "myr_listing_id",
      myr_room: "myr_room_id",
      property: "property_id",
      room: "room_id",
    };

    if (target.kind === "property") {
      const { data: p, error } = await supabase
        .from("properties")
        .select("id, latitude, longitude")
        .eq("id", target.id)
        .eq("owner_id", userId)
        .maybeSingle();
      if (error || !p) throw new Error("Property not found or not yours");
      target_lat = p.latitude as number | null;
      target_lng = p.longitude as number | null;
    } else if (target.kind === "room") {
      const { data: r, error } = await supabase
        .from("rooms")
        .select("id, property_id, properties(latitude, longitude)")
        .eq("id", target.id)
        .eq("owner_id", userId)
        .maybeSingle();
      if (error || !r) throw new Error("Room not found or not yours");
      const prop = (
        r as unknown as { properties: { latitude: number | null; longitude: number | null } | null }
      ).properties;
      target_lat = prop?.latitude ?? null;
      target_lng = prop?.longitude ?? null;
    } else if (target.kind === "myr_listing") {
      const { data: l, error } = await supabase
        .from("myr_listings")
        .select("id, landlord_id")
        .eq("landlord_id", userId)
        .eq("id", target.id)
        .maybeSingle();
      if (error || !l) throw new Error("Listing not found or not yours");
    } else if (target.kind === "myr_room") {
      const { data: r, error } = await supabase
        .from("myr_listing_rooms")
        .select("id, myr_listings!inner(landlord_id)")
        .eq("myr_listings.landlord_id", userId)
        .eq("id", target.id)
        .maybeSingle();
      if (error || !r) throw new Error("Room not found or not yours");
    }

    let distance_m: number | null = null;
    let verification_status: "pending" | "verified" | "flagged" = "pending";
    if (target_lat != null && target_lng != null) {
      distance_m = haversineMeters(captured_lat, captured_lng, target_lat, target_lng);
      if (distance_m > MAX_DISTANCE_M) verification_status = "flagged";
    }

    const insertRow = {
      owner_id: userId,
      storage_path,
      mime_type: mime_type ?? "video/webm",
      duration_seconds: Math.round(duration_seconds),
      captured_lat,
      captured_lng,
      target_lat,
      target_lng,
      distance_m,
      random_prompt,
      verification_status,
      [targetCol[target.kind]]: target.id,
    } as unknown as Database["public"]["Tables"]["live_feed_videos"]["Insert"];

    const { data: row, error: insErr } = await supabase
      .from("live_feed_videos")
      .insert(insertRow)
      .select("id, verification_status, distance_m")
      .single();
    if (insErr) throw insErr;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { processLiveVideo } = await import("./video-processing.server");
    await processLiveVideo(supabaseAdmin, row.id, userId);

    return {
      id: row.id as string,
      status: row.verification_status as string,
      distance_m: row.distance_m as number | null,
    };
  });

export const listMyLiveVideos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { target: LiveFeedTarget }) => d)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const col = {
      myr_listing: "myr_listing_id",
      myr_room: "myr_room_id",
      property: "property_id",
      room: "room_id",
    }[data.target.kind];
    const { data: rows, error } = await supabase
      .from("live_feed_videos")
      .select(
        "id, storage_path, verification_status, distance_m, random_prompt, duration_seconds, created_at, processing_status, processing_error",
      )
      .eq("owner_id", context.userId)
      .eq(col, data.target.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return rows ?? [];
  });

export const deleteLiveVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: readError } = await supabase
      .from("live_feed_videos")
      .select("storage_path, playback_path, preview_path, poster_path")
      .eq("id", data.id)
      .eq("owner_id", userId)
      .maybeSingle();
    if (readError || !row) throw new Error("Video not found.");
    const { error } = await supabase
      .from("live_feed_videos")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", userId);
    if (error) throw error;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.storage.from("live-feed-videos").remove(mediaPaths(row));
    return { ok: true };
  });

export const getVerifiedVideoUrl = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data }) => {
    const supabasePublic = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_PUBLISHABLE_KEY!,
      { auth: { storage: undefined, persistSession: false, autoRefreshToken: false } },
    );
    const { data: row } = await supabasePublic
      .from("live_feed_videos")
      .select(
        "playback_path, preview_path, poster_path, processing_status, verification_status, expires_at",
      )
      .eq("id", data.id)
      .maybeSingle();
    const notExpired = row?.expires_at ? new Date(row.expires_at).getTime() > Date.now() : false;
    if (!row || row.verification_status !== "verified" || !notExpired)
      return { ...EMPTY_VIDEO_ASSETS };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { signVideoAssets } = await import("./video-processing.server");
    return signVideoAssets(supabaseAdmin, row);
  });

export const getCoverVideoId = createServerFn({ method: "GET" })
  .inputValidator((d: { target: LiveFeedTarget; withAssets?: boolean }) => d)
  .handler(async ({ data }) => {
    const supabasePublic = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_PUBLISHABLE_KEY!,
      { auth: { storage: undefined, persistSession: false, autoRefreshToken: false } },
    );
    const col = {
      myr_listing: "myr_listing_id",
      myr_room: "myr_room_id",
      property: "property_id",
      room: "room_id",
    }[data.target.kind];
    const nowIso = new Date().toISOString();
    const { data: row, error } = await supabasePublic
      .from("live_feed_videos")
      .select("id, reviewed_at, created_at, playback_path, preview_path, poster_path, processing_status")
      .eq(col, data.target.id)
      .eq("verification_status", "verified")
      .eq("processing_status", "ready")
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error("Could not load the room video. Please try again.");
    // Use the already-authorized, verified and unexpired result. Never return storage paths.
    let assets = null;
    if (row && data.withAssets) {
      const [{ supabaseAdmin },{ signVideoAssets }] = await Promise.all([
        import("@/integrations/supabase/client.server"), import("./video-processing.server"),
      ]);
      assets = await signVideoAssets(supabaseAdmin,row);
    } else if (!row && data.withAssets && data.target.kind === "room") {
      const { verifiedPhotoCover } = await import("./room-cover.server");
      assets = await verifiedPhotoCover(data.target.id, supabasePublic);
    }
    return {
      assets,
      id: (row?.id as string | undefined) ?? null,
      verifiedAt:
        (row?.reviewed_at as string | undefined) ?? (row?.created_at as string | undefined) ?? null,
    };
  });

// Owner-only — lets the recording's owner watch their OWN video regardless
// of verification_status (pending / flagged / verified / rejected).
// Deliberately separate from getVerifiedVideoUrl (public path) rather than
// adding a bypass flag to it, so the public function's guarantees never
// change. Ownership is checked twice, on purpose:
//   1. Implicitly — the "owner manages own live feed videos" RLS policy
//      already means this select only ever returns a row if it's yours.
//   2. Explicitly — we re-check row.owner_id === userId after the fetch,
//      so a missing/renamed RLS policy would fail closed (empty result),
//      never silently grant access to someone else's video.
// The signed URL itself still comes from the service-role client (same
// pattern already used for admin review), since that's the reliable way
// to sign a private-bucket object regardless of storage RLS nuances.
export const getOwnLiveFeedVideoUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("live_feed_videos")
      .select(
        "id, owner_id, storage_path, verification_status, processing_status, processing_error, playback_path, preview_path, poster_path",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Video not found.");
    if (row.owner_id !== userId)
      throw new Error("Forbidden — this recording does not belong to you.");
    if (!row.storage_path)
      throw new Error("This recording has no stored file (upload may have failed).");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (row.processing_status === "failed")
      throw new Error(row.processing_error || "Please record this video again.");
    const { signVideoAssets, processLiveVideo } = await import("./video-processing.server");
    const ready =
      row.processing_status === "ready"
        ? row
        : await processLiveVideo(supabaseAdmin, row.id, userId);
    const assets = await signVideoAssets(supabaseAdmin, ready, 3600);
    if (!assets.url) throw new Error("Your video is still processing. Please refresh shortly.");
    return { ...assets, url: assets.url, status: row.verification_status as string };
  });
