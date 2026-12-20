import { useEffect, useRef } from "react";

/**
 * Lock screen / control center for a phone playing audio itself: shows the
 * station's name and routes the play and pause buttons there through the app,
 * so it knows (a paused live radio restarts live rather than from a stale
 * buffer). Off when `active` is false, e.g. on the kiosk.
 */
export const APP_NAME = import.meta.env.BASE_URL === "/radioplayer/" ? "RadioPlayer" : "HomeStation";

export function useMediaSession({
  active,
  title,
  playing,
  onPlay,
  onPause,
}: {
  active: boolean;
  title: string;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
}) {
  // The latest handlers, so the ones registered below never go stale.
  const handlers = useRef({ onPlay, onPause });
  handlers.current = { onPlay, onPause };
  const ms = typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;

  useEffect(() => {
    if (!ms || !active) return;
    ms.setActionHandler("play", () => handlers.current.onPlay());
    ms.setActionHandler("pause", () => handlers.current.onPause());
    return () => {
      ms.setActionHandler("play", null);
      ms.setActionHandler("pause", null);
      ms.metadata = null;
      ms.playbackState = "none";
    };
  }, [ms, active]);

  useEffect(() => {
    if (!ms || !active) return;
    ms.metadata = new MediaMetadata({ title, artist: APP_NAME });
  }, [ms, active, title]);

  useEffect(() => {
    if (!ms || !active) return;
    ms.playbackState = playing ? "playing" : "paused";
  }, [ms, active, playing]);
}
