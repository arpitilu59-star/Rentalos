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
        if (motion.matches || !fine.matches) return;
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
    return () => {
      window.removeEventListener("hashchange", directory);
      cleanup.forEach((fn) => fn());
    };
  }, [ref]);
}
