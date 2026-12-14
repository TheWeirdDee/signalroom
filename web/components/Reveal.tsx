"use client";
import { useEffect } from "react";

/** Adds the `enter-ready` class once hydrated and reveals `[data-enter]` elements as they
 *  scroll into view, with the CSS-driven stagger (`--enter-i`). No effect under reduced motion. */
export function Reveal() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("enter-ready");
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-enter]"));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.setAttribute("data-entered", ""));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).setAttribute("data-entered", "");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.1 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}
