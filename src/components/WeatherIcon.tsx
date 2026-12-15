/**
 * Multicolor weather glyphs in the style of Apple Weather's icons (flat white
 * cloud, solid yellow sun, slanted blue rain strokes) -- drawn here rather than
 * copied, since Apple's SF Symbols are licensed for Apple platforms only. Used
 * by the hourly cards (Weather.tsx) and the weekly forecast (WeeklyForecast.tsx).
 */

type Kind =
  | "sun"
  | "moon"
  | "partlySun"
  | "partlyMoon"
  | "cloud"
  | "rain"
  | "storm"
  | "snow"
  | "fog"
  | "wind";

/** Picks a glyph from NWS's condition text, in priority order so e.g. "Showers And Thunderstorms" is a storm, not rain. */
function kindFor(shortForecast: string, isDaytime: boolean): Kind {
  const s = (shortForecast || "").toLowerCase();
  if (s.includes("thunder") || s.includes("tstorm")) return "storm";
  if (s.includes("snow") || s.includes("flurries") || s.includes("sleet") || s.includes("wintry")) return "snow";
  if (s.includes("rain") || s.includes("shower") || s.includes("drizzle")) return "rain";
  if (s.includes("fog") || s.includes("haze") || s.includes("mist")) return "fog";
  if (s.includes("wind")) return "wind";
  if (s.includes("overcast") || s.includes("mostly cloudy") || s === "cloudy") return "cloud";
  if (s.includes("partly") || s.includes("mostly sunny") || s.includes("mostly clear")) return isDaytime ? "partlySun" : "partlyMoon";
  if (s.includes("cloudy")) return "cloud";
  if (s.includes("clear") || s.includes("sunny")) return isDaytime ? "sun" : "moon";
  return isDaytime ? "partlySun" : "partlyMoon";
}

const YELLOW = "#FFCC00";
const WHITE = "#FFFFFF";
const BLUE = "#33AAFF";
const MOON = "#F2F2F7";
const FOG = "#D9DEE5";

function Sun({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return (
          <line
            key={i}
            x1={cx + Math.cos(a) * (r + r * 0.42)}
            y1={cy + Math.sin(a) * (r + r * 0.42)}
            x2={cx + Math.cos(a) * (r + r * 0.82)}
            y2={cy + Math.sin(a) * (r + r * 0.82)}
            stroke={YELLOW}
            strokeWidth={r * 0.34}
            strokeLinecap="round"
          />
        );
      })}
      <circle cx={cx} cy={cy} r={r} fill={YELLOW} />
    </g>
  );
}

function Moon({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  // Crescent: a disc with an offset disc cut out of it.
  const id = `moon-${cx}-${cy}-${r}`;
  return (
    <g>
      <mask id={id}>
        <rect width="64" height="64" fill="white" />
        <circle cx={cx + r * 0.6} cy={cy - r * 0.45} r={r * 0.82} fill="black" />
      </mask>
      <circle cx={cx} cy={cy} r={r} fill={MOON} mask={`url(#${id})`} />
    </g>
  );
}

/** Flat puffy cloud built from overlapping shapes; (dx, dy) shifts it, s scales it about its centre. */
function Cloud({ dx = 0, dy = 0, s = 1 }: { dx?: number; dy?: number; s?: number }) {
  return (
    <g transform={`translate(${32 + dx} ${34 + dy}) scale(${s}) translate(-32 -34)`} fill={WHITE}>
      <circle cx="21" cy="35" r="9" />
      <circle cx="33" cy="27" r="13" />
      <circle cx="45" cy="34" r="10" />
      <rect x="12" y="33" width="43" height="11" rx="5.5" />
    </g>
  );
}

/** Slanted rain strokes under a raised cloud. */
function Rain({ count = 3 }: { count?: number }) {
  const xs = count === 3 ? [22, 32, 42] : [26, 38];
  return (
    <g stroke={BLUE} strokeWidth={3.6} strokeLinecap="round">
      {xs.map((x) => (
        <line key={x} x1={x} y1={49} x2={x - 3} y2={57} />
      ))}
    </g>
  );
}

function Glyph({ kind }: { kind: Kind }) {
  switch (kind) {
    case "sun":
      return <Sun cx={32} cy={32} r={12} />;
    case "moon":
      return <Moon cx={32} cy={32} r={17} />;
    case "partlySun":
      return (
        <>
          <Sun cx={41} cy={21} r={8.5} />
          <Cloud dx={-3} dy={4} s={0.92} />
        </>
      );
    case "partlyMoon":
      return (
        <>
          <Moon cx={41} cy={20} r={11} />
          <Cloud dx={-3} dy={5} s={0.92} />
        </>
      );
    case "cloud":
      return <Cloud dy={-1} />;
    case "rain":
      return (
        <>
          <Cloud dy={-8} />
          <Rain />
        </>
      );
    case "storm":
      return (
        <>
          <Cloud dy={-8} />
          <path d="M34 41 l-9 11 h7 l-4 10 l12 -13 h-7 l4 -8 z" fill={YELLOW} />
        </>
      );
    case "snow":
      return (
        <>
          <Cloud dy={-8} />
          <g fill={WHITE}>
            {[
              [22, 51],
              [32, 56],
              [42, 51],
            ].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r={2.6} />
            ))}
          </g>
        </>
      );
    case "fog":
      return (
        <>
          <Cloud dy={-9} />
          <g stroke={FOG} strokeWidth={3.6} strokeLinecap="round">
            <line x1="14" y1="47" x2="50" y2="47" />
            <line x1="18" y1="55" x2="46" y2="55" />
          </g>
        </>
      );
    case "wind":
      return (
        <g fill="none" stroke={WHITE} strokeWidth={4} strokeLinecap="round">
          <path d="M10 25 h28 a6.5 6.5 0 1 0 -6.5 -6.5" />
          <path d="M10 35 h36 a6.5 6.5 0 1 1 -6.5 6.5" />
          <path d="M10 45 h18" />
        </g>
      );
  }
}

// Soft shadow keeps the white shapes readable on light backgrounds.
const SHADOW = "drop-shadow(0 1px 2px rgba(0,0,0,0.28))";

export function WeatherIcon({ forecast, isDaytime, size }: { forecast: string; isDaytime: boolean; size: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} style={{ filter: SHADOW, display: "block" }} role="img" aria-label={forecast}>
      <Glyph kind={kindFor(forecast, isDaytime)} />
    </svg>
  );
}

/** Raindrop shown beside a precipitation percentage. */
export function PrecipDrop({ size }: { size: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ display: "inline-block" }} aria-hidden="true">
      <path d="M12 2.5 C8 8 5.5 11.5 5.5 15 a6.5 6.5 0 0 0 13 0 C18.5 11.5 16 8 12 2.5 z" fill={BLUE} />
    </svg>
  );
}
