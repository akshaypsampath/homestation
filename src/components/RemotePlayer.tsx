import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import bundledStations from "../config/radio-stations.json";
import { PlayerContext, type PlayerState, type Station, type YouTubeStation } from "../services/player-context";

/**
 * Player for a page opened from another device over Tailscale: it plays
 * nothing itself. Every button becomes a command that hub-api relays to the
 * kiosk page on this PC (POST /device/player/command), and what the kiosk is
 * playing streams back (GET /device/player/stream?role=remote), so the
 * now-playing card, scrubber and station highlight show the TV.
 */

async function postJson<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/device/${path}`, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `${path}: ${res.status}`);
  return data as T;
}

type KioskState = { connected: boolean; currentId?: string; isPlaying?: boolean; volume?: number; time?: number; duration?: number };

type Command = { type: "select" | "toggle" | "setVolume" | "seek" | "savePosition" | "reloadStations"; id?: string; value?: number };

export default function RemotePlayer({ children }: { children: ReactNode }) {
  const [stations, setStations] = useState<Station[]>(bundledStations.stations as Station[]);
  const [kiosk, setKiosk] = useState<KioskState>({ connected: false });
  // While dragging the volume slider, show the finger's value rather than the TV's (which lags a beat).
  const [dragVolume, setDragVolume] = useState<number | null>(null);
  const dragTimer = useRef<number | undefined>(undefined);
  const volumeSend = useRef<{ timer?: number; value?: number }>({});

  const loadStations = () =>
    fetch("/device/stations")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.stations) && data.stations.length) setStations(data.stations);
      })
      .catch(() => {});

  useEffect(() => {
    loadStations();
    const es = new EventSource("/device/player/stream?role=remote");
    es.addEventListener("state", (e) => {
      try {
        setKiosk(JSON.parse((e as MessageEvent).data));
      } catch {
        // ignore a garbled event
      }
    });
    return () => es.close();
  }, []);

  useEffect(() => () => window.clearTimeout(dragTimer.current), []);

  const state = useMemo<PlayerState>(() => {
    const send = (cmd: Command) => postJson("player/command", cmd).catch((err) => console.error("Remote command failed:", err));
    const current = stations.find((s) => s.id === kiosk.currentId) ?? stations[0];
    const select = (id: string) => send({ type: "select", id });
    const step = (dir: 1 | -1) => {
      const i = stations.findIndex((s) => s.id === current.id);
      select(stations[(i + dir + stations.length) % stations.length].id);
    };
    return {
      stations,
      current,
      isPlaying: !!kiosk.isPlaying,
      volume: dragVolume ?? kiosk.volume ?? 0.7,
      time: kiosk.time ?? 0,
      duration: kiosk.duration ?? 0,
      canEdit: true,
      remote: { connected: kiosk.connected },
      attachVideo: () => {},
      select,
      next: () => step(1),
      prev: () => step(-1),
      togglePlay: () => send({ type: "toggle" }),
      // Sent at most every 150ms while dragging, plus the final value.
      setVolume: (v) => {
        setDragVolume(v);
        window.clearTimeout(dragTimer.current);
        dragTimer.current = window.setTimeout(() => setDragVolume(null), 1500);
        const q = volumeSend.current;
        q.value = v;
        if (q.timer) return;
        send({ type: "setVolume", value: v });
        q.timer = window.setTimeout(() => {
          q.timer = undefined;
          if (q.value !== v) send({ type: "setVolume", value: q.value });
        }, 150);
      },
      seek: (seconds) => send({ type: "seek", value: seconds }),
      savePosition: async () => {
        await postJson("player/command", { type: "savePosition" });
      },
      addYouTube: async (url) => {
        const added = await postJson<YouTubeStation>("stations/youtube", { url });
        setStations((list) => (list.some((s) => s.id === added.id) ? list : [...list, added]));
        send({ type: "reloadStations" });
        return added;
      },
      removeStation: async (id) => {
        await postJson(`stations/${encodeURIComponent(id)}/remove`);
        setStations((list) => list.filter((s) => s.id !== id));
        send({ type: "reloadStations" });
      },
      openSpotify: async () => {
        await postJson("spotify");
      },
    };
  }, [stations, kiosk, dragVolume]);

  return <PlayerContext.Provider value={state}>{children}</PlayerContext.Provider>;
}
