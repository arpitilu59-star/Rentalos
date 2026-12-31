import { RoomMediaPlaceholder } from "./RoomMediaPlaceholder";
import { recordRoomEvent } from "@/lib/room-engagement";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Play, ShieldCheck, Clock, Video, RefreshCw } from "lucide-react";
import { ResilientVideo } from "./ResilientVideo";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import {
  getCoverVideoId,
  getVerifiedVideoUrl,
  type LiveFeedTarget,
} from "@/lib/live-feed.functions";
import { EMPTY_VIDEO_ASSETS, type VideoAssets } from "@/lib/video-media";

type Props = {
  target: LiveFeedTarget;
  fallback?: string | null;
  alt?: string;
  aspectClass?: string;
  className?: string;
  mode?: "preview" | "full";
  priority?: boolean;
  /** Warm a short public preview on first arrival, before the first scroll. */
  preloadPreview?: boolean;
  onVerification?: (at: string | null) => void;
  expandOnClick?: boolean;
  /** Side covers share poster resolution but never start a video decoder. */
  posterOnly?: boolean;
  decorative?: boolean;
};

export function LiveFeedCover({
  target,
  fallback,
  alt,
  aspectClass = "aspect-[4/5]",
  className = "",
  mode = "preview",
  priority = false,
  preloadPreview = false,
  onVerification,
  expandOnClick = true,
  posterOnly = false,
  decorative = false,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const getId = useServerFn(getCoverVideoId),
    getUrl = useServerFn(getVerifiedVideoUrl);
  const api = useRef({ getId, getUrl, onVerification });
  api.current = { getId, getUrl, onVerification };
  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    if (!preloadPreview || mode !== "preview" || window.scrollY > window.innerHeight) return;
    setPreparing(true);
    const stop = () => setPreparing(false);
    const timer = window.setTimeout(stop, 12000);
    window.addEventListener("scroll", stop, { passive: true, once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", stop);
    };
  }, [preloadPreview, mode]);
  const [near, setNear] = useState(false),
    [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(true),
    [visible, setVisible] = useState(true);
  const warm = preloadPreview && mode === "preview" && (preparing || near) && !reduced && visible;
  const [expanded, setExpanded] = useState(false),
    [retry, setRetry] = useState(0);
  const [state, setState] = useState<{
    key: string;
    id: string | null;
    assets: VideoAssets;
    error: boolean;
    loaded: boolean;
  }>({
    key: "",
    id: null,
    assets: EMPTY_VIDEO_ASSETS,
    error: false,
    loaded: false,
  });
  useEffect(() => {
    if (target.kind !== "room" || !(expanded || mode === "full")) return;
    const timer = setTimeout(() => {
      if (!document.hidden) void recordRoomEvent(target.id, "view");
    }, 3000);
    return () => clearTimeout(timer);
  }, [expanded, mode, target.kind, target.id]);
  const completed = () => {
    if (target.kind === "room") void recordRoomEvent(target.id, "video_complete");
  };
  const key = `${target.kind}:${target.id}`;
  const isFull = mode === "full";
  const current =
    state.key === key
      ? state
      : { id: null, assets: EMPTY_VIDEO_ASSETS, error: false, loaded: false };
  const poster = current.assets.posterUrl || fallback;

  useEffect(() => {
    const el = root.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const network = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } })
      .connection;
    const motion = () => setReduced(mq.matches || network?.saveData === true);
    network?.addEventListener("change", motion);
    const visibility = () => setVisible(!document.hidden);
    motion();
    visibility();
    mq.addEventListener("change", motion);
    document.addEventListener("visibilitychange", visibility);
    let nearObserver: IntersectionObserver | undefined,
      viewObserver: IntersectionObserver | undefined;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      setInView(true);
    } else {
      nearObserver = new IntersectionObserver(
        (entries) => {
          setNear(entries[0]?.isIntersecting ?? false);
        },
        { rootMargin: "600px 320px" },
      );
      viewObserver = new IntersectionObserver(
        (entries) => setInView((entries[0]?.intersectionRatio ?? 0) >= 0.4),
        { threshold: 0.4 },
      );
      nearObserver.observe(el);
      viewObserver.observe(el);
    }
    return () => {
      network?.removeEventListener("change", motion);
      nearObserver?.disconnect();
      viewObserver?.disconnect();
      mq.removeEventListener("change", motion);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  const resolved = useRef({ key: "", at: 0, retry: 0 });
  // Cache successful lookups briefly on this card only. Always honor upload events.
  // Do not cache a missing video for the entire browser session.
  useEffect(() => {
    if ((!near && !warm) || !visible) return;
    let cancelled = false;
    let request = 0;
    const load = async (force = false) => {
      const last = resolved.current;
      if (!force && last.key === key && last.retry === retry && Date.now() - last.at < 30000)
        return;
      const serial = ++request;
      try {
        const {
          id,
          assets: signed,
          verifiedAt,
        } = await api.current.getId({
          data: { target: { kind: target.kind, id: target.id }, withAssets: true },
        });
        const assets =
          signed ?? (id ? await api.current.getUrl({ data: { id } }) : { ...EMPTY_VIDEO_ASSETS });
        if (cancelled || serial !== request) return;
        api.current.onVerification?.(id && assets.url ? (verifiedAt ?? null) : null);
        resolved.current = { key, at: assets.url || assets.posterUrl ? Date.now() : 0, retry };
        setState((old) => ({
          key,
          id,
          // A newly signed URL for the same recording must not remount/reset the player.
          // Expired URL retries are handled by ResilientVideo; a changed ID replaces media.
          assets:
            old.key === key && old.id === id && old.assets.url && assets.url ? old.assets : assets,
          error: !!id && !assets.url,
          loaded: true,
        }));
      } catch {
        if (!cancelled && serial === request)
          setState((old) => ({
            ...(old.key === key ? old : { key, id: null, assets: EMPTY_VIDEO_ASSETS }),
            error: true,
            loaded: true,
          }));
      }
    };
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const uploaded = () => void load(true);
    window.addEventListener("focus", refresh);
    window.addEventListener("room-video-updated", uploaded);
    const timer = setInterval(refresh, 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("room-video-updated", uploaded);
    };
  }, [near, warm, visible, key, target.id, target.kind, retry]);

  const fresh = useCallback(
    async (preview: boolean) => {
      if (!current.id) return null;
      const assets = await api.current.getUrl({ data: { id: current.id } });
      return preview ? assets.previewUrl : assets.url;
    },
    [current.id],
  );
  const source = posterOnly ? null : isFull ? current.assets.url : current.assets.previewUrl;
  const canExpand = !isFull && expandOnClick && !!current.assets.url;

  return (
    <>
      <div
        ref={root}
        data-missing={current.loaded && !poster && !source}
        className={`relative overflow-hidden bg-muted ${aspectClass} ${className}`}
      >
        {poster && (
          <img
            src={poster}
            alt={alt || ""}
            onError={decorative ? (event) => { event.currentTarget.style.visibility="hidden" } : undefined}
            onLoad={decorative ? (event) => { event.currentTarget.style.visibility="visible" } : undefined}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : "auto"}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {source ? (
          (isFull || ((near || warm) && visible && !reduced)) && (
            <ResilientVideo
              key={`${key}:${mode}`}
              src={source}
              warm={warm}
              getFreshUrl={() => fresh(!isFull)}
              poster={poster}
              muted={!isFull}
              loop={!isFull}
              controls={isFull}
              onComplete={isFull ? completed : undefined}
              playing={isFull ? undefined : inView && visible && !reduced && !expanded}
              ariaLabel={alt ? `Video of ${alt}` : "Room video"}
              className={`absolute inset-0 w-full h-full ${isFull ? "object-contain bg-black" : "object-cover"}`}
            />
          )
        ) : current.error && !decorative ? (
          <div
            className="absolute inset-0 grid place-items-center bg-black/60 text-white text-center p-3"
            role="status"
          >
            <div>
              <p className="text-sm">Could not load this video.</p>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setRetry((n) => n + 1);
                }}
                className="inline-flex min-h-11 items-center gap-2 px-3 focus-visible:outline focus-visible:outline-2"
              >
                <RefreshCw className="size-4" />
                Try again
              </button>
            </div>
          </div>
        ) : (
          !poster &&
          (target.kind === "room" ? (
            <RoomMediaPlaceholder loading={!current.loaded} />
          ) : (
            <div className="absolute inset-0 grid place-items-center text-muted-foreground text-xs p-3">
              {!current.loaded && near ? (
                <span role="status">Loading video...</span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Video className="size-4" />
                  No photo or video available
                </span>
              )}
            </div>
          ))
        )}
        {source && !decorative && (
          <div className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/70 text-white text-[10px]">
            <ShieldCheck className="size-3 text-green-400" />
            Room video
          </div>
        )}
        {canExpand && (
          <button
            type="button"
            aria-label="Watch full room video"
            onClick={() => setExpanded(true)}
            className="absolute bottom-2 right-2 min-h-11 min-w-11 grid place-items-center rounded-full bg-black/70 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <Play className="size-5" />
          </button>
        )}
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="max-w-xl bg-black text-white border-white/20">
          <DialogTitle>Full room video</DialogTitle>
          {expanded && current.assets.url && (
            <div className="relative aspect-[4/5] max-h-[75vh] overflow-hidden">
              <ResilientVideo
                src={current.assets.url}
                getFreshUrl={() => fresh(false)}
                controls
                autoPlay
                poster={poster}
                onComplete={completed}
                ariaLabel="Full room video"
                className="absolute inset-0 w-full h-full object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
