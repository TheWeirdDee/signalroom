"use client";
import { useEffect, useState } from "react";
export type RecentMatch = { id: string; mode: string; phase: number; rating: number };
export const HISTORY_KEY = "signalroom.recent.v1";
export function RecentMatches() {
  const [items, setItems] = useState<RecentMatch[]>([]);
  useEffect(() => { try { setItems(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]")); } catch { /* storage is optional */ } }, []);
  if (!items.length) return null;
  return <section className="section"><div className="wrap"><h2>Your recent matches on this device</h2><p>Resume unfinished rounds or inspect past receipts. These local records are not a ranked leaderboard.</p><ul>{items.map(r => <li key={r.id}><a href={`/${r.phase === 6 ? "receipt" : "play"}?room=${r.id}`}>Room {r.id} · {r.mode} · {r.phase === 6 ? `${r.rating}/6` : r.phase === 7 ? "closed" : "resume"}</a></li>)}</ul></div></section>;
}
