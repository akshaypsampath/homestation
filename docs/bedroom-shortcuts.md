# Bedroom light shortcuts

Keyboard shortcuts for the two bedroom bulbs (**Bedroom wall bubble**, `192.168.1.221`,
and **Above bed light**, `192.168.1.193`). Every shortcut is a thin caller of a plain
function in `homestation/server/scenes.js` / `animations.js` — the same functions are
also reachable over HTTP (`POST /api/scenes/...`, see below), so a phone, a Task
Scheduler timer, or anything else can trigger the exact same behavior.

Modifier is **`Alt` alone**. `Fn` was the original ask, but this keyboard swallows
`Fn+<number row/-/=/\`>` entirely before Windows ever sees it (confirmed by testing —
zero events reached even a raw keyboard-hook sniffer). `Ctrl+Shift` was the next idea,
but `Ctrl+Shift+-`/`Ctrl+Shift+=` turned out to be the literal zoom shortcut in most
apps (`+` is `Shift+=`). Plain `Alt+<key>` alone is intercepted; `Alt` combined with
`Ctrl` or `Shift` is left untouched (so `Ctrl+Alt+1`, `Alt+Tab`, `Alt+F4` etc. all still
work normally everywhere else). The one known trade-off: Chrome also binds `Alt+1-9`
to tab-switching, which these shortcuts override while `tv-hotkeys.ps1` is running —
`Ctrl+1-9` still works there as a fallback (Chrome treats them as synonyms).

| Shortcut | Effect | API route |
|---|---|---|
| `Alt+`` ` `` | Lights off | `POST /api/scenes/scene/off` |
| `Alt+-` | Color temp **down** 100K (warmer) — hold to repeat | `POST /api/scenes/scene/warmer` |
| `Alt+=` | Color temp **up** 100K (cooler) — hold to repeat | `POST /api/scenes/scene/cooler` |
| `Alt+1` | 15% brightness, very warm (2500K) | `POST /api/scenes/scene/preset1` |
| `Alt+2` | 30% brightness, warm (2700K) | `POST /api/scenes/scene/preset2` |
| `Alt+3` | 50% brightness, slightly warm (3200K) | `POST /api/scenes/scene/preset3` |
| `Alt+4` | 75% brightness, neutral (4000K) | `POST /api/scenes/scene/preset4` |
| `Alt+5` | 100% brightness, neutral/cool (5000K) | `POST /api/scenes/scene/preset5` |
| `Alt+6` | 35% brightness, two-tone blue + purple | `POST /api/scenes/scene/preset6` |
| `Alt+7` | Animation: slow bisexual-vibey magenta/purple/blue drift | `POST /api/scenes/animation/bi` |
| `Alt+8` | Animation: like water — slow cyan/blue drift, gentle brightness swell | `POST /api/scenes/animation/water` |
| `Alt+9` | Animation: warm light, brightness slowly breathing | `POST /api/scenes/animation/breathing` |
| `Alt+0` | Animation: brightness follows this PC's system audio level | `POST /api/scenes/animation/audio` |
| *(none)* | Stop any running animation | `POST /api/scenes/animation/stop` |
| *(none)* | Current bedroom light state + active animation | `GET /api/scenes/status` |

All `/api/scenes/*` routes need `Authorization: Bearer <HUB_API_TOKEN>` (see
`server/.env-example`), same as the rest of hub-api.

## How it's wired

- **The functions**: `homestation/server/scenes.js` (the numbered/off/temp-step scenes)
  and `homestation/server/animations.js` (the four `Alt+7`-`Alt+0` loops). Both operate
  on `BEDROOM_BULBS` from `homestation/server/kasa.js` — never the other two bulbs
  (Dining table, Living room).
- **The API**: `homestation/server/routes/scenes.js` exposes the functions above.
- **The keyboard shortcut**: `Code/tv/tv-hotkeys.ps1` — the same global low-level
  keyboard hook already used for TV/media-key shortcuts, extended with an `AltOnly()`
  check so it only fires on exactly `Alt+<key>` alone, leaving `Ctrl+Alt+...` and
  `Alt+Shift+...` untouched for everything else. It reads `HUB_API_TOKEN` from
  `C:\ProgramData\homestation\.env` at startup (never hardcoded in the script) and
  POSTs to `http://127.0.0.1:5174/api/...`.

## Known limitations

- **Bulb flakiness**: individual KLAP calls to these bulbs fail and need a retry
  fairly often (see `plan.md`). `kasa.js` retries each call up to twice and applies
  the two bedroom bulbs one at a time with a short gap rather than simultaneously
  (fully concurrent calls to both failed noticeably more often in testing). Even so,
  expect an occasional missed shortcut press.
- **Animations are a slow drift, not real-time**: each keyframe is one network call
  per bulb, roughly every 7 seconds, with the bulb doing its own ~6.5s hardware fade
  between keyframes. This is deliberate — frequent rapid calls made the flakiness
  above worse, and "slowly change colors in vibey ways" was the actual request.
- **`Alt+0` (audio-reactive)** needs `PyAudioWPatch` (installed) and WASAPI loopback
  on the default output device. If nothing is playing, or the default output device
  changes, it'll just read near-silence and sit at low brightness.
- **Not yet live**: `tv-hotkeys.ps1` needs a restart to pick these shortcuts up, and
  the currently-running instance is hung (Not Responding) and has resisted every kill
  attempt including an elevated one — needs a reboot to clear. See `plan.md`.
