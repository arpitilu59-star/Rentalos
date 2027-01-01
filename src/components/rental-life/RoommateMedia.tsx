import { createElement, useEffect } from "react";
import { useCardMotion } from "./CardMotion";

const tag = "ros-roommate-card";
const source = "/rental-life/roommate/roommate.js";

export function RoommateMedia() {
  const reduceMotion = useCardMotion();

  useEffect(() => {
    // A classic script resolves its shadow styles and images relative to currentScript.
    if (
      !window.customElements ||
      customElements.get(tag) ||
      document.querySelector(`script[src="${source}"]`)
    )
      return;
    const script = document.createElement("script");
    script.src = source;
    script.defer = true;
    script.onerror = () => script.remove();
    document.head.append(script);
  }, []);

  return (
    <div className="scene">
      {createElement(
        tag,
        { motion: reduceMotion ? "off" : undefined },
        <div aria-label="Friends spending time together" className="picture friends" role="img" />,
      )}
    </div>
  );
}
