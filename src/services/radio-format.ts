/** Shared by RadioPanel and NowPlayingCard. */

// One colour per radio tile, in order.
export const RADIO_TILE_COLORS = [
  "linear-gradient(135deg, #e0453a, #a3182b)",
  "linear-gradient(135deg, #2f7de1, #173f99)",
  "linear-gradient(135deg, #f0a030, #b4561a)",
  "linear-gradient(135deg, #2fb58f, #137058)",
];

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
