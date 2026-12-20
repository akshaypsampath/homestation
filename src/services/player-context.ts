import { createContext, useContext } from "react";

/**
 * Shared radio/YouTube player state. PlayerProvider owns the playback; the
 * small radio box (RadioPlayer) and the radio panel (RadioPanel) both read and
 * control it through usePlayer().
 */

export type StreamStation = { id: string; type: "stream"; name: string; url: string };
export type YouTubeStation = {
  id: string;
  type: "youtube";
  name: string;
  videoId: string;
  url: string;
  /** Play-from point in seconds: saved when you switch away from the video (or close the page), or with the panel's save button. */
  position: number;
};
export type Station = StreamStation | YouTubeStation;

export interface PlayerState {
  stations: Station[];
  current: Station;
  isPlaying: boolean;
  volume: number;
  /** Current time / length of the playing YouTube video, in seconds (0 for radio). */
  time: number;
  duration: number;
  select: (id: string) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  setVolume: (v: number) => void;
  seek: (seconds: number) => void;
  /** Saves the current YouTube position as that station's play-from point. */
  savePosition: () => Promise<void>;
  addYouTube: (url: string) => Promise<YouTubeStation>;
  /** Removes a YouTube station; if it was playing, switches to the first station. */
  removeStation: (id: string) => Promise<void>;
  openSpotify: () => Promise<void>;
  /** RadioPanel hands over the element the YouTube player should live in. */
  attachVideo: (el: HTMLElement | null) => void;
  /** Whether stations can be added/saved (hub-api is serving the page). */
  canEdit: boolean;
  /**
   * Set when this page is a remote for the TV kiosk's player (opened over
   * Tailscale): everything above reflects and controls the kiosk, and nothing
   * plays here. `connected` is false while the kiosk page isn't open.
   * `listening`: this device also plays the TV's audio ("listen here too");
   * `blocked`: it should be, but the browser wants a tap first.
   */
  remote: {
    connected: boolean;
    listening?: boolean;
    blocked?: boolean;
    toggleListening?: () => void;
    /** This device's video timing tweak in ms (+ = plays earlier than the TV). */
    syncMs?: number;
    nudgeSync?: (deltaMs: number) => void;
  } | null;
}

export const PlayerContext = createContext<PlayerState | null>(null);

export function usePlayer(): PlayerState {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}
