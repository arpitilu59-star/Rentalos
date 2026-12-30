import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { clock } from "./clock";
import { LAUNCH } from "./timeline";

// The film's scissors close at 00:34. The local clip begins at 00:29.
const intro = LAUNCH - 5000;
type Cue = "ribbon" | "welcome";
export function useFilmSound(gate: boolean, moment: { kind: string; start: number } | null) {
  const [enabled, enable] = useState(false);
  const ref = useRef<HTMLAudioElement | null>(null);
  const live = gate || moment?.kind === "live";
  const active = live || !!moment;
  const stop = useCallback(() => {
    const audio = ref.current;
    ref.current = null;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
  }, []);
  const play = useCallback(
    (cue: Cue, start: number) => {
      if (document.hidden) return;
      const length = cue === "ribbon" ? 11.25 : 2.8;
      const audio = ref.current ?? new Audio();
      ref.current = audio;
      if (audio.dataset.cue === cue && !audio.paused) return;
      audio.dataset.cue = cue;
      audio.src = "/season27/" + cue + ".m4a";
      audio.volume = 0.72;
      audio.onloadedmetadata = () => {
        if (ref.current !== audio) return;
        const elapsed = Math.max(0, (clock.now() - start) / 1000);
        if (elapsed >= length) {
          stop();
          return;
        }
        if (elapsed > 0.04) audio.currentTime = elapsed;
      };
      void audio.play().catch(() => {
        if (ref.current === audio && audio.dataset.cue === cue) {
          stop();
          enable(false);
        }
      });
    },
    [stop],
  );
  useEffect(() => {
    if (!active || !enabled) {
      stop();
      return;
    }
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    let timer: number;
    const wait = () => {
      const remaining = intro - clock.now();
      if (remaining > 0) timer = window.setTimeout(wait, Math.min(remaining, 1000));
      else play("ribbon", intro);
    };
    if (live && !document.hidden) wait();
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [active, live, enabled, play, stop]);
  useEffect(() => stop, [stop]);
  const toggle = () => {
    enable(!enabled);
    if (enabled) {
      stop();
      return;
    }
    const now = clock.now();
    // The user gesture starts playback, even on browsers with autoplay restrictions.
    if (live && now >= intro) play("ribbon", intro);
    else play("welcome", moment?.start ?? now);
  };
  return (
    <button
      type="button"
      className="ros-sound"
      aria-label="Celebration sound"
      title={enabled ? "Mute celebration" : "Play celebration sound"}
      aria-pressed={enabled}
      onClick={toggle}
    >
      {enabled ? <Volume2 /> : <VolumeX />}
    </button>
  );
}
