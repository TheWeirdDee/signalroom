"use client";
import { useEffect } from "react";

/** Observe new route content as well as the initial document. */
export function Reveal() {
  useEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window) || !("MutationObserver" in window)) return;
    root.classList.add("enter-ready");
    const tracked = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.setAttribute("data-entered", "");
        observer.unobserve(entry.target); tracked.delete(entry.target);
      }
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0.1 });
    const elements = (node: Node): Element[] => node instanceof Element ? [...(node.matches("[data-enter]") ? [node] : []), ...node.querySelectorAll("[data-enter]")] : [];
    const add = (element: Element) => {
      if (!element.hasAttribute("data-entered") && !tracked.has(element)) { tracked.add(element); observer.observe(element); }
    };
    document.querySelectorAll("[data-enter]").forEach(add);
    const mutations = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.removedNodes) for (const element of elements(node)) { observer.unobserve(element); tracked.delete(element); }
        for (const node of record.addedNodes) elements(node).forEach(add);
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); mutations.disconnect(); root.classList.remove("enter-ready"); };
  }, []);
  return null;
}
