"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { runs } from "./api";
import type { RunDetail, RunEvent } from "./types";

/**
 * Live run events over Server-Sent Events. The browser reconnects by itself and sends
 * Last-Event-ID, so the server replays anything missed; a page reload replays from the start.
 */
export function useRunEvents(runId: string) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const seen = useRef(new Set<number>());

  useEffect(() => {
    seen.current = new Set();
    setEvents([]);
    setEnded(false);
    const source = new EventSource(runs.eventsUrl(runId), { withCredentials: true });
    const onMessage = (e: MessageEvent<string>) => {
      try {
        const event = JSON.parse(e.data) as RunEvent;
        if (seen.current.has(event.seq)) return;
        seen.current.add(event.seq);
        setEvents((list) => [...list, event]);
      } catch {
        /* keep-alive or malformed line */
      }
    };
    const types = [
      "run.status",
      "run.resumed",
      "run.partial",
      "node.queued",
      "node.started",
      "node.finished",
      "plan.ready",
      "plan.edited",
      "checkpoint.waiting",
      "checkpoint.resolved",
      "tool.call",
      "source.added",
      "note.added",
      "research.gap",
      "report.draft",
      "review.result",
      "error",
    ];
    for (const t of types) source.addEventListener(t, onMessage as EventListener);
    source.addEventListener("end", () => {
      setEnded(true);
      source.close();
    });
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    return () => source.close();
  }, [runId]);

  return { events, connected, ended };
}

/** Run detail, refreshed while the run is moving and whenever `trigger` changes. */
export function useRun(runId: string, trigger: unknown = null) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setRun(await runs.get(runId, signal));
        setError(null);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Could not load the run.");
      }
    },
    [runId],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, trigger]);

  return { run, error, reload: load };
}

export function useInterval(fn: () => void, ms: number | null) {
  const saved = useRef(fn);
  useEffect(() => {
    saved.current = fn;
  }, [fn]);
  useEffect(() => {
    if (ms === null) return;
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}
