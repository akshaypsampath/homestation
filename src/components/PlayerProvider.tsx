import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import bundledStations from "../config/radio-stations.json";
import stationsMirror from "../config/stations-mirror.json";
import { PlayerContext, type PlayerState, type Station, type YouTubeStation } from "../services/player-context";
import RemotePlayer from "./RemotePlayer";
import { loadYouTubeApi, type YTPlayer } from "../services/youtube-api";
import { useMediaSession } from "../services/media-session";

/**
 * Plays the selected station: radio streams through an <audio> element,
 * YouTube stations through the YouTube IFrame player that RadioPanel gives a
 * home to. Only one plays at a time.
 *
 * Stations come from src/config/radio-stations.json: bundled into the build
 * as a fallback, and read/written live through hub-api (server/stations.js).
 *
 * Three ways a page plays:
 * - Opened on this PC (the TV kiosk): plays here, and is also the player that
 *   phones on Tailscale control -- it obeys commands relayed by hub-api and
 *   reports what it's playing (server/routes/device.js "Radio remote").
 * - Opened from another device where hub-api answers (Tailscale): a remote
 *   (RemotePlayer.tsx). Nothing plays on that device; it drives the TV.
 * - Anywhere else (GitHub Pages): plays on that device, on its own.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ON_THIS_PC = LOCAL_HOSTS.has(window.location.hostname);

/** A saved position closer than this to the end restarts the video instead. */
const RESTART_IF_LEFT_S = 5 * 60;
/** Add ?muted=1 to the dashboard URL to load it silently (for checking changes without a second radio playing). */
const MUTED = new URLSearchParams(window.location.search).has("muted");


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

export default function PlayerProvider({ children }: { children: ReactNode }) {
  // Away from this PC, start as a remote (which never makes sound) until it's
  // clear hub-api isn't there, then fall back to playing locally.
  const [mode, setMode] = useState<"kiosk" | "remote" | "local">(ON_THIS_PC ? "kiosk" : "remote");
  useEffect(() => {
    if (ON_THIS_PC) return;
    fetch("/device/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => setMode(body?.available === true ? "remote" : "local"))
      .catch(() => setMode("local"));
  }, []);
  if (mode === "remote") return <RemotePlayer>{children}</RemotePlayer>;
  return <LocalPlayer kiosk={mode === "kiosk"}>{children}</LocalPlayer>;
}

function LocalPlayer({ children, kiosk }: { children: ReactNode; kiosk: boolean }) {
  const [stations, setStations] = useState<Station[]>(bundledStations.stations as Station[]);
  const [canEdit, setCanEdit] = useState(false);
  // `n` changes on every click, so picking the current station again re-runs the effect below.
  const [selection, setSelection] = useState({ id: stations[0].id, n: 0 });
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(0.7);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement>(null);
  const yt = useRef<YTPlayer | null>(null);
  const ytReady = useRef(false);
  const pendingVideo = useRef<YouTubeStation | null>(null);
  // Set when a video is loaded from a saved position; checked once it starts playing.
  const resumeFrom = useRef<number | null>(null);
  const volumeRef = useRef(volume);

  const current = stations.find((s) => s.id === selection.id) ?? stations[0];
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    fetch("/device/stations")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.stations) && data.stations.length) {
          setStations(data.stations);
          setCanEdit(true);
          return;
        }
        // No hub-api (RadioPlayer): HomeStation's latest list, from the gist it keeps updated.
        if (!stationsMirror.gist) return;
        return fetch(`https://api.github.com/gists/${stationsMirror.gist}`, { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : null))
          .then((gist) => {
            const list = JSON.parse(gist?.files?.["radio-stations.json"]?.content ?? "null")?.stations;
            if (Array.isArray(list) && list.length) setStations(list);
          });
      })
      .catch(() => {});
  }, []);

  const loadVideo = useCallback((st: YouTubeStation) => {
    if (!yt.current || !ytReady.current) {
      pendingVideo.current = st;
      return;
    }
    resumeFrom.current = st.position;
    setTime(st.position);
    yt.current.loadVideoById({ videoId: st.videoId, startSeconds: st.position });
  }, []);

  // Switching stations: stop whichever player isn't needed, start the other.
  useEffect(() => {
    const st = currentRef.current;
    if (st.type === "stream") {
      if (ytReady.current) yt.current?.pauseVideo();
      setTime(0);
      setDuration(0);
      audioRef.current?.play().catch(() => {});
    } else {
      audioRef.current?.pause();
      loadVideo(st);
    }
  }, [selection, loadVideo]);

  // Scrubber position while a video plays.
  useEffect(() => {
    if (current.type !== "youtube") return;
    const timer = window.setInterval(() => {
      if (!ytReady.current || !yt.current) return;
      setTime(yt.current.getCurrentTime() || 0);
      setDuration(yt.current.getDuration() || 0);
    }, 500);
    return () => window.clearInterval(timer);
  }, [current.type]);

  const attachVideo = useCallback(
    (el: HTMLElement | null) => {
      if (!el) {
        yt.current?.destroy();
        yt.current = null;
        ytReady.current = false;
        return;
      }
      if (yt.current) return;
      // The API replaces the node it's given, so give it one React doesn't own.
      const host = document.createElement("div");
      el.appendChild(host);
      loadYouTubeApi().then((YT) => {
        yt.current = new YT.Player(host, {
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: () => {
              ytReady.current = true;
              if (MUTED) yt.current?.mute();
              yt.current?.setVolume(volumeRef.current * 100);
              const pending = pendingVideo.current;
              pendingVideo.current = null;
              if (pending && currentRef.current.id === pending.id) loadVideo(pending);
            },
            onStateChange: (e) => {
              if (currentRef.current.type !== "youtube") return;
              if (e.data === 1) {
                setIsPlaying(true);
                // Play from the saved spot, unless that's within 5 minutes of the end.
                const from = resumeFrom.current;
                resumeFrom.current = null;
                const length = yt.current?.getDuration() || 0;
                if (from && length && length - from < RESTART_IF_LEFT_S) yt.current?.seekTo(0, true);
              } else if (e.data === 2 || e.data === 0) {
                setIsPlaying(false);
              }
            },
            onError: (e) => {
              console.error("YouTube player error", e.data);
              setIsPlaying(false);
            },
          },
        });
      });
    },
    [loadVideo],
  );

  // Leaving a video (picking another station) keeps where it was, so picking it
  // again carries on from there. Updated locally right away, and saved to the
  // config file in the background.
  const rememberPosition = useCallback((st: Station) => {
    if (st.type !== "youtube" || !ytReady.current || !yt.current) return;
    const seconds = Math.floor(yt.current.getCurrentTime() || 0);
    if (!seconds) return;
    setStations((list) => list.map((s) => (s.id === st.id && s.type === "youtube" ? { ...s, position: seconds } : s)));
    postJson(`stations/${encodeURIComponent(st.id)}/position`, { seconds }).catch((err) => console.error("Saving position failed:", err));
  }, []);

  // Also on closing/reloading the page (the kiosk restarts), so the spot isn't lost.
  useEffect(() => {
    const onHide = () => {
      const st = currentRef.current;
      if (st.type !== "youtube" || !ytReady.current || !yt.current) return;
      const seconds = Math.floor(yt.current.getCurrentTime() || 0);
      if (!seconds) return;
      navigator.sendBeacon(
        `/device/stations/${encodeURIComponent(st.id)}/position`,
        new Blob([JSON.stringify({ seconds })], { type: "application/json" }),
      );
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const state = useMemo<PlayerState>(() => {
    const select = (id: string) => {
      const leaving = currentRef.current;
      if (leaving.id === id && leaving.type === "youtube") {
        // Tapping the video that's already on just resumes it if paused.
        if (!isPlaying && ytReady.current) yt.current?.playVideo();
        return;
      }
      rememberPosition(leaving);
      setSelection((sel) => ({ id, n: sel.n + 1 }));
    };
    const step = (dir: 1 | -1) => {
      const i = stations.findIndex((s) => s.id === current.id);
      select(stations[(i + dir + stations.length) % stations.length].id);
    };
    return {
      stations,
      current,
      isPlaying,
      volume,
      time,
      duration,
      canEdit,
      remote: null,
      attachVideo,
      select,
      next: () => step(1),
      prev: () => step(-1),
      togglePlay: () => {
        if (current.type === "stream") {
          const a = audioRef.current;
          if (!a) return;
          if (a.paused) a.play().catch(() => {});
          else a.pause();
        } else if (ytReady.current && yt.current) {
          if (isPlaying) yt.current.pauseVideo();
          else yt.current.playVideo();
        }
      },
      setVolume: (v) => {
        volumeRef.current = v;
        setVolumeState(v);
        if (audioRef.current) audioRef.current.volume = v;
        if (ytReady.current) yt.current?.setVolume(v * 100);
      },
      seek: (seconds) => {
        if (!ytReady.current || !yt.current) return;
        yt.current.seekTo(seconds, true);
        setTime(seconds);
      },
      savePosition: async () => {
        if (current.type !== "youtube") return;
        const saved = await postJson<YouTubeStation>(`stations/${encodeURIComponent(current.id)}/position`, { seconds: Math.floor(time) });
        setStations((list) => list.map((s) => (s.id === saved.id ? saved : s)));
      },
      addYouTube: async (url) => {
        const added = await postJson<YouTubeStation>("stations/youtube", { url });
        setStations((list) => (list.some((s) => s.id === added.id) ? list : [...list, added]));
        return added;
      },
      removeStation: async (id) => {
        await postJson(`stations/${encodeURIComponent(id)}/remove`);
        if (currentRef.current.id === id) {
          if (ytReady.current) yt.current?.pauseVideo();
          setSelection((sel) => ({ id: stations[0].id, n: sel.n + 1 }));
        }
        setStations((list) => list.filter((s) => s.id !== id));
      },
      openSpotify: async () => {
        await postJson("spotify");
      },
    };
  }, [stations, current, isPlaying, volume, time, duration, canEdit, attachVideo, rememberPosition]);

  // --- Kiosk: the player phones control over Tailscale ---------------------------
  const stateRef = useRef(state);
  stateRef.current = state;
  // Bumped each time the command stream (re)connects, so the state is re-sent
  // after a hub-api restart even if nothing else changed.
  const [streamEpoch, setStreamEpoch] = useState(0);

  useEffect(() => {
    if (!kiosk) return;
    const es = new EventSource("/device/player/stream?role=kiosk");
    es.addEventListener("open", () => setStreamEpoch((n) => n + 1));
    es.addEventListener("command", (e) => {
      let cmd: { type?: string; id?: string; value?: number };
      try {
        cmd = JSON.parse((e as MessageEvent).data);
      } catch {
        return;
      }
      const p = stateRef.current;
      switch (cmd.type) {
        case "select":
          if (cmd.id && p.stations.some((s) => s.id === cmd.id)) p.select(cmd.id);
          break;
        case "toggle":
          p.togglePlay();
          break;
        case "setVolume":
          if (typeof cmd.value === "number") p.setVolume(Math.min(1, Math.max(0, cmd.value)));
          break;
        case "seek":
          if (typeof cmd.value === "number") p.seek(Math.max(0, cmd.value));
          break;
        case "savePosition":
          p.savePosition().catch((err) => console.error(err));
          break;
        case "reloadStations":
          fetch("/device/stations")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              const list: Station[] | undefined = data?.stations;
              if (!Array.isArray(list) || !list.length) return;
              setStations(list);
              // The playing video was removed from a phone: move to the first station.
              if (!list.some((s) => s.id === currentRef.current.id)) {
                if (ytReady.current) yt.current?.pauseVideo();
                setSelection((sel) => ({ id: list[0].id, n: sel.n + 1 }));
              }
            })
            .catch(() => {});
          break;
      }
    });
    return () => es.close();
  }, [kiosk]);

  const wholeTime = Math.floor(time);
  const wholeDuration = Math.floor(duration);
  useEffect(() => {
    if (!kiosk) return;
    // `exact` + `at` (this PC's clock) let a phone playing along work out where the TV is right now.
    const exact = current.type === "youtube" && yt.current && ytReady.current ? yt.current.getCurrentTime() || 0 : wholeTime;
    postJson("player/state", { currentId: current.id, isPlaying, volume, time: wholeTime, exact, at: Date.now(), duration: wholeDuration }).catch(() => {});
  }, [kiosk, current.id, current.type, isPlaying, volume, wholeTime, wholeDuration, streamEpoch]);

  // A phone playing radio itself (RadioPlayer): station name and play/pause on
  // the lock screen. Play reconnects, so it's live rather than a stale buffer.
  useMediaSession({
    active: !kiosk && current.type === "stream",
    title: current.name,
    playing: isPlaying,
    onPlay: () => {
      const a = audioRef.current;
      if (!a) return;
      a.load();
      a.play().catch(() => {});
    },
    onPause: () => audioRef.current?.pause(),
  });

  return (
    <PlayerContext.Provider value={state}>
      <audio
        ref={audioRef}
        src={current.type === "stream" ? current.url : undefined}
        autoPlay={current.type === "stream"}
        muted={MUTED}
        preload="auto"
        onPlay={() => currentRef.current.type === "stream" && setIsPlaying(true)}
        onPause={() => currentRef.current.type === "stream" && setIsPlaying(false)}
      />
      {children}
    </PlayerContext.Provider>
  );
}
