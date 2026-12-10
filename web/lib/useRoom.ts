"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readChallenge, readRoom, type Challenge, type Room, explainError } from "./chain";
import { Phase } from "./rules";

export type RoomState = {
  room?: Room;
  current?: Challenge;
  past: Challenge[]; // settled challenges before the current one
  error?: string;
  loading: boolean;
  refresh: () => Promise<void>;
};

/** Polls the room from the chain. The chain is the only source of truth: refreshing the page resumes from it. */
export function useRoom(id: bigint | null, intervalMs = 3500): RoomState {
  const [room, setRoom] = useState<Room>();
  const [current, setCurrent] = useState<Challenge>();
  const [past, setPast] = useState<Challenge[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const pastCache = useRef<Map<number, Challenge>>(new Map());

  const refresh = useCallback(async () => {
    if (id === null) return;
    try {
      const r = await readRoom(id);
      if (r.phase === Phase.None) { setRoom(r); setError("This room does not exist on the contract."); setLoading(false); return; }
      const idxs = Array.from({ length: r.challengeIndex }, (_, i) => i).filter((i) => !pastCache.current.has(i));
      const [cur, ...more] = await Promise.all([r.phase === Phase.Waiting ? Promise.resolve(undefined) : readChallenge(id, r.challengeIndex), ...idxs.map((i) => readChallenge(id, i))]);
      idxs.forEach((i, k) => pastCache.current.set(i, more[k] as Challenge));
      setRoom(r);
      setCurrent(cur as Challenge | undefined);
      setPast(Array.from({ length: r.challengeIndex }, (_, i) => pastCache.current.get(i)!));
      setError(undefined);
    } catch (e) {
      setError(`Could not read the room from Sepolia: ${explainError(e)}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id === null) return;
    refresh();
    const t = setInterval(refresh, intervalMs);
    const vis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [id, intervalMs, refresh]);

  return { room, current, past, error, loading, refresh };
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
