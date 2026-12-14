"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { publicClient, readChallenge, readRoom, type Challenge, type Room, explainError } from "./chain";
import { Phase } from "./rules";
export type RoomState = { room?: Room; current?: Challenge; past: Challenge[]; error?: string; loading: boolean; lastUpdated?: number; refresh: () => Promise<void> };
export function useRoom(id: bigint | null, intervalMs = 3500): RoomState {
  const [state, setState] = useState<Omit<RoomState, "refresh">>({ past: [], loading: true });
  const generation = useRef(0);
  const active = useRef(id); active.current = id;
  const refresh = useCallback(async () => {
    if (id === null) return;
    const request = ++generation.current;
    const valid = () => request === generation.current && active.current === id;
    try {
      const block = await publicClient.getBlockNumber({ cacheTime: 0 });
      const room = await readRoom(id, block);
      const drawn = room.phase !== Phase.None && room.phase !== Phase.Waiting && !(room.phase === Phase.Expired && room.playerB === "0x0000000000000000000000000000000000000000" && !room.ghost);
      const challenges = drawn ? await Promise.all(Array.from({ length: room.challengeIndex + 1 }, (_, i) => readChallenge(id, i, block))) : [];
      if (valid()) setState({ room, current: challenges.at(-1), past: challenges.slice(0, -1), loading: false, lastUpdated: Date.now(), error: room.phase === Phase.None ? "This room does not exist on the contract." : undefined });
    } catch (e) {
      if (valid()) setState(s => ({ ...s, loading: false, error: `Could not read Sepolia: ${explainError(e)}` }));
    }
  }, [id]);
  useEffect(() => {
    generation.current++; setState({ past: [], loading: id !== null });
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => { await refresh(); if (!stopped) timer = setTimeout(poll, intervalMs); };
    void poll();
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { stopped = true; generation.current++; clearTimeout(timer); document.removeEventListener("visibilitychange", visible); };
  }, [id, intervalMs, refresh]);
  if (state.room && state.room.id !== id) return { past: [], loading: true, refresh };
  return { ...state, refresh };
}
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
