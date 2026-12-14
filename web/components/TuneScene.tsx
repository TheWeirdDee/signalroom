"use client";
import { useEffect, useRef } from "react";

const BARS = 16;
const CENTER = 8;

/** A pinned scroll scene: as you scroll, a static row of signal bars "tunes in" to a single
 *  frequency and the readout locks to "connected". Reduced motion shows the tuned state. */
export function TuneScene() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Deterministic per-bar "noise" so it does not jitter on re-render.
    const noise = Array.from({ length: BARS }, (_, i) => 0.12 + 0.28 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1));
    const target = Array.from({ length: BARS }, (_, i) => {
      const d = Math.abs(i - CENTER);
      return d === 0 ? 1 : d === 1 ? 0.5 : d === 2 ? 0.26 : 0.1;
    });
    const bars = Array.from(el.querySelectorAll<HTMLElement>(".tune .bar"));
    const read = el.querySelector<HTMLElement>(".tune .freq-read b");
    const ease = (p: number) => 1 - Math.pow(1 - p, 3);

    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        const total = el.offsetHeight - window.innerHeight;
        const p = Math.max(0, Math.min(1, -rect.top / (total || 1)));
        const q = ease(p);
        bars.forEach((b, i) => {
          b.style.transform = `scaleY(${(noise[i] + (target[i] - noise[i]) * q).toFixed(3)})`;
        });
        if (read) read.textContent = p >= 1 ? "4.470 MHz" : `${(2 + q * 2.47).toFixed(3)} MHz`;
        el.setAttribute("data-tuned", p > 0.9 ? "true" : "false");
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section className="scene" ref={ref} aria-labelledby="tune-title">
      <div className="scene-stage">
        <div className="tune">
          <p className="kicker" data-enter>One connection, held in common</p>
          <h2 id="tune-title">Tune to the frequency you both hold.</h2>
          <div className="bars" aria-hidden>
            {Array.from({ length: BARS }).map((_, i) => <span className="bar" key={i} style={{ "--b": i === CENTER ? 1 : 0.18 } as any} />)}
          </div>
          <p className="freq-read"><b>4.470 MHz</b> <span className="connected-mark">● connected</span></p>
        </div>
      </div>
    </section>
  );
}
