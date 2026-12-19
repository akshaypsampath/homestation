import { Box, Text } from "@chakra-ui/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import bundledStations from "../config/radio-stations.json";
import { PlayerContext, type PlayerState, type Station, type YouTubeStation } from "../services/player-context";
import { loadYouTubeApi, type YTPlayer } from "../services/youtube-api";

/**
 * Player for a page opened from another device over Tailscale: it plays
 * nothing itself. Every button becomes a command that hub-api relays to the
 * kiosk page on this PC (POST /device/player/command), and what the kiosk is
 * playing streams back (GET /device/player/stream?role=remote), so the
 * now-playing card, scrubber and station highlight show the TV.
 *
 * "Listen here too" (the headphones button) makes this device a second
 * speaker: it plays the same station as the TV, starting and stopping with it.
 * Videos are kept within a couple of seconds of the TV; live radio can't be
 * synced, so it runs a few seconds apart.
 */

// A video more than this far from the TV's time is moved to match it.
const DRIFT_S = 2.5;
// If a video hasn't started this long after it should have, the browser
// (iPhones especially) wants a tap on the video itself: it's shown for that.
const BLOCKED_AFTER_MS = 5000;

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

  // --- Listen here too ---
  const [listening, setListening] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const streamSrc = useRef<string | null>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const yt = useRef<YTPlayer | null>(null);
  const [ytReady, setYtReady] = useState(false);
  const ytState = useRef(-1);
  const ytVideo = useRef<string | null>(null);
  const lastSeek = useRef(0);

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

  const current = stations.find((s) => s.id === kiosk.currentId) ?? stations[0];
  // This device should be making sound right now.
  const want = listening && kiosk.connected && !!kiosk.isPlaying;

  // The YouTube player is made up front, so that the tap on the headphones
  // button can start a video straight away (browsers only allow sound that
  // starts from a tap).
  useEffect(() => {
    const el = ytHostRef.current;
    if (!el) return;
    const host = document.createElement("div");
    el.appendChild(host);
    let gone = false;
    loadYouTubeApi().then((YT) => {
      if (gone) return;
      yt.current = new YT.Player(host, {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            yt.current?.setVolume(100);
            setYtReady(true);
          },
          onStateChange: (e) => {
            ytState.current = e.data;
            if (e.data === 1) setNeedsTap(false);
          },
          onError: (e) => console.error("YouTube player error", e.data),
        },
      });
    });
    return () => {
      gone = true;
      yt.current?.destroy();
      yt.current = null;
      setYtReady(false);
    };
  }, []);

  // Radio: a fresh connection each time it starts, so it's live rather than
  // carrying on from where it paused.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (want && current.type === "stream") {
      if (streamSrc.current !== current.url || a.paused) {
        a.src = current.url;
        streamSrc.current = current.url;
        a.play().catch(() => setNeedsTap(true));
      }
    } else if (streamSrc.current) {
      a.pause();
      a.removeAttribute("src");
      a.load();
      streamSrc.current = null;
    }
  }, [want, current]);

  // Video: the same one as the TV, at the TV's time, playing when it plays.
  useEffect(() => {
    const p = yt.current;
    if (!ytReady || !p) return;
    if (!listening || current.type !== "youtube") {
      if (ytVideo.current) p.pauseVideo();
      return;
    }
    if (ytVideo.current !== current.videoId) {
      ytVideo.current = current.videoId;
      lastSeek.current = Date.now();
      const opts = { videoId: current.videoId, startSeconds: (kiosk.time ?? 0) + (want ? 1 : 0) };
      if (want) p.loadVideoById(opts);
      else p.cueVideoById(opts);
    } else if (want) {
      p.seekTo((kiosk.time ?? 0) + 1, true);
      lastSeek.current = Date.now();
      p.playVideo();
    } else {
      p.pauseVideo();
    }
    // kiosk.time is read when starting, not followed: the drift check below does that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytReady, listening, want, current]);

  // Keep the video within DRIFT_S of the TV (its time arrives once a second).
  useEffect(() => {
    const p = yt.current;
    if (!want || current.type !== "youtube" || !p || ytState.current !== 1) return;
    if (Date.now() - lastSeek.current < 4000) return;
    const tv = kiosk.time ?? 0;
    if (Math.abs(p.getCurrentTime() - tv) > DRIFT_S) {
      p.seekTo(tv + 0.5, true);
      lastSeek.current = Date.now();
    }
  }, [kiosk.time, want, current]);

  // A video that should be playing but hasn't started is waiting for a tap.
  useEffect(() => {
    if (!want || current.type !== "youtube") return;
    const t = window.setTimeout(() => {
      if (ytState.current !== 1 && ytState.current !== 3) setNeedsTap(true);
    }, BLOCKED_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [want, current, ytReady]);

  const blocked = needsTap && want;

  const state = useMemo<PlayerState>(() => {
    const send = (cmd: Command) => postJson("player/command", cmd).catch((err) => console.error("Remote command failed:", err));
    // Runs inside the tap, which is what lets the browser start sound.
    const toggleListening = () => {
      const turnOn = !listening || needsTap;
      setNeedsTap(false);
      if (!turnOn) {
        setListening(false);
        return;
      }
      setListening(true);
      const a = audioRef.current;
      if (current.type === "stream" && a) {
        a.src = current.url;
        streamSrc.current = current.url;
        // Starting it here unlocks this element for later starts; if the TV is paused, stop again.
        a.play()
          .then(() => {
            if (!(kiosk.connected && kiosk.isPlaying)) {
              a.pause();
              a.removeAttribute("src");
              a.load();
              streamSrc.current = null;
            }
          })
          .catch(() => setNeedsTap(true));
      } else if (current.type === "youtube" && yt.current && ytReady && kiosk.connected && kiosk.isPlaying) {
        ytVideo.current = current.videoId;
        lastSeek.current = Date.now();
        yt.current.loadVideoById({ videoId: current.videoId, startSeconds: (kiosk.time ?? 0) + 1 });
      }
    };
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
      remote: { connected: kiosk.connected, listening, blocked, toggleListening },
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
  }, [stations, current, kiosk, dragVolume, listening, needsTap, blocked, ytReady]);

  const showVideo = blocked && current.type === "youtube";
  return (
    <PlayerContext.Provider value={state}>
      <audio ref={audioRef} preload="none" playsInline onPlaying={() => setNeedsTap(false)} />
      {children}
      {/* This device's copy of the TV's video: hidden, unless the browser wants a tap on it to start. */}
      <Box
        position="fixed"
        zIndex={1000}
        {...(showVideo
          ? { left: "50%", bottom: "24px", transform: "translateX(-50%)", w: "280px", bg: "gray.900", p: "8px", borderRadius: "16px", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }
          : { left: 0, bottom: 0, w: "1px", h: "1px", overflow: "hidden", opacity: 0, pointerEvents: "none" })}
        aria-hidden={!showVideo}
      >
        {showVideo && (
          <Text color="white" fontSize="13px" textAlign="center" mb="6px">
            Tap the video once to play it on this phone too
          </Text>
        )}
        <Box ref={ytHostRef} w={showVideo ? "264px" : "1px"} h={showVideo ? "149px" : "1px"} borderRadius="10px" overflow="hidden" />
      </Box>
    </PlayerContext.Provider>
  );
}
