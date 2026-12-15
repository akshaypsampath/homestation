import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import bundledStations from "../config/radio-stations.json";
import { PlayerContext, type PlayerState, type Station, type YouTubeStation } from "../services/player-context";

/**
 * Plays the selected station: radio streams through an <audio> element,
 * YouTube stations through the YouTube IFrame player that RadioPanel gives a
 * home to. Only one plays at a time.
 *
 * Stations come from src/config/radio-stations.json: bundled into the build
 * as a fallback, and read/written live through hub-api (server/stations.js).
 */

/** A saved position closer than this to the end restarts the video instead. */
const RESTART_IF_LEFT_S = 5 * 60;
/** Add ?muted=1 to the dashboard URL to load it silently (for checking changes without a second radio playing). */
const MUTED = new URLSearchParams(window.location.search).has("muted");

// Minimal slice of the YouTube IFrame API that this uses.
interface YTPlayer {
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setVolume(v: number): void;
  mute(): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: {
        onReady: () => void;
        onStateChange: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApi: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (!ytApi) {
    ytApi = new Promise((resolve) => {
      if (window.YT?.Player) return resolve(window.YT);
      window.onYouTubeIframeAPIReady = () => resolve(window.YT as YTNamespace);
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  }
  return ytApi;
}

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
        }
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
