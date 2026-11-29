"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Poll an endpoint until `done(data)` says stop. */
export function usePoll<T>(url: string | null, done: (d: T) => boolean, intervalMs = 600) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const doneRef = useRef(done);
  useEffect(() => { doneRef.current = done; });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const d = await api<T>(url);
        if (stop) return;
        setData(d); setError(null);
        if (!doneRef.current(d)) timer = setTimeout(run, intervalMs);
      } catch (e) { if (!stop) { setError((e as Error).message); timer = setTimeout(run, intervalMs * 3); } }
    };
    void run();
    return () => { stop = true; clearTimeout(timer); };
  }, [url, intervalMs, tick]);
  return { data, error, refresh: useCallback(() => setTick((t) => t + 1), []) };
}
