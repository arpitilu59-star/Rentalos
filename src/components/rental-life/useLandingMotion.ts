import { useEffect, type RefObject } from "react";

export function useLandingMotion(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const directory = () => {
      if (location.hash === "#directory") {
        const d = root.querySelector<HTMLDetailsElement>("#directory details");
        if (d) d.open = true;
      }
    };
    directory();
    window.addEventListener("hashchange", directory);
    const motion = window.matchMedia("(prefers-reduced-motion:reduce)");
    const fine = window.matchMedia("(hover:hover) and (pointer:fine)");
    const cleanup: Array<() => void> = [];
    const phone = root.querySelector("#floatphone");
    if ("IntersectionObserver" in window && !motion.matches) {
      const observer = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            e.target.classList.remove("wait");
            if (e.target === phone) phone.classList.add("arrived");
            observer.unobserve(e.target);
          }),
        { rootMargin: "0px 0px 24px" },
      );
      root.querySelectorAll(".reveal").forEach((el) => {
        el.classList.add("wait");
        observer.observe(el);
      });
      if (phone) observer.observe(phone);
      cleanup.push(() => {
        observer.disconnect();
        root.querySelectorAll(".wait").forEach((el) => el.classList.remove("wait"));
      });
    } else phone?.classList.add("arrived");
    root.querySelectorAll<HTMLElement>(".tilt,.citybox,.stage3d").forEach((tile) => {
      const device = tile.querySelector<HTMLElement>("#device"),
        el = device ?? tile;
      let frame = 0;
      const reset = () => {
        cancelAnimationFrame(frame);
        el.style.removeProperty("--turn");
        el.style.removeProperty("--tip");
      };
      const move = (e: PointerEvent) => {
        if (motion.matches || !fine.matches || tile.closest("[data-magnetic]")) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const box = tile.getBoundingClientRect();
          el.style.setProperty(
            "--turn",
            ((e.clientX - box.x - box.width / 2) / box.width) * (device ? 34 : 11) + "deg",
          );
          el.style.setProperty(
            "--tip",
            (-(e.clientY - box.y - box.height / 2) / box.height) * (device ? 18 : 9) + "deg",
          );
        });
      };
      tile.addEventListener("pointermove", move);
      tile.addEventListener("pointerleave", reset);
      cleanup.push(() => {
        reset();
        tile.removeEventListener("pointermove", move);
        tile.removeEventListener("pointerleave", reset);
      });
    });
    // Rotate the entire linked story, never its controls or the room carousel.
    root.querySelectorAll<HTMLElement>(".stories .storyLink").forEach((tile) => {
      let raf = 0;
      let bounds: DOMRect | undefined;
      const reset = () => {
        cancelAnimationFrame(raf);
        bounds = undefined;
        tile.style.removeProperty("--magnet");
        tile.removeAttribute("data-follow");
      };
      const move = (event: PointerEvent) => {
        if (
          event.pointerType !== "mouse" ||
          !fine.matches ||
          !tile.parentElement?.dataset.magnetic ||
          motion.matches ||
          document.documentElement.dataset.motion === "off"
        )
          return;
        const { clientX, clientY } = event;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          bounds ??= tile.getBoundingClientRect();
          const clamp = (n: number) => Math.max(-1, Math.min(1, n));
          const x = clamp((2 * (clientX - bounds.left)) / bounds.width - 1);
          const y = clamp((2 * (clientY - bounds.top)) / bounds.height - 1);
          tile.dataset.follow = "on";
          tile.style.setProperty(
            "--magnet",
            "perspective(950px) translate3d(" +
              x * 5 +
              "px,-5px,0) rotateX(" +
              y * -4.5 +
              "deg) rotateY(" +
              x * 7 +
              "deg)",
          );
        });
      };
      const stop = ["pointerleave", "pointercancel", "focusin", "pointerdown", "blur"];
      for (const ev of stop) tile.addEventListener(ev, reset);
      tile.addEventListener("pointermove", move);
      motion.addEventListener("change", reset);
      window.addEventListener("resize", reset);
      window.addEventListener("scroll", reset, { passive: true });
      cleanup.push(() => {
        reset();
        for (const ev of stop) tile.removeEventListener(ev, reset);
        tile.removeEventListener("pointermove", move);
        motion.removeEventListener("change", reset);
        window.removeEventListener("resize", reset);
        window.removeEventListener("scroll", reset);
      });
    });
    return () => {
      window.removeEventListener("hashchange", directory);
      cleanup.forEach((fn) => fn());
    };
  }, [ref]);
}
