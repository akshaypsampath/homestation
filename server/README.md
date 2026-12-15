# hub-api

Local backend for the homestation dashboard. See [`../plan.md`](../plan.md) for the
full plan; this is just the run-it instructions.

Binds to `127.0.0.1` only — nothing here is reachable from the LAN. Jellyfin is
the one service in the plan allowed to listen on the LAN, and it's set up
separately.

## Status

Scaffold only. `/api/health` works. `/api/alarms` and `/api/lights` are stubs
(in-memory / `501 Not Implemented`) — see the comments at the top of each file
in `routes/` for exactly what's left to wire up.

## First-time setup

```bash
cd server
npm install
```

Set the two env vars. **Don't put real secrets in a `.env` file inside this
repo** — it's gitignored, but the repo folder is synced by Dropbox, so an
ignored file still leaves your device. Prefer setting them outside Dropbox,
e.g. `C:\ProgramData\homestation\.env`, and either point `HUB_API_ENV_FILE`
there (not yet implemented — for now, export the vars in your shell or
Task Scheduler action) or just set them as real environment variables.

```
PORT=5174
HUB_API_TOKEN=<a long random string>
```

Generate a token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Running it

Build the dashboard first, then start hub-api:

```bash
cd ..
npm run build
cd server
npm start
```

Open `http://127.0.0.1:5174/homestation/`.

`/api/*` (other than `/api/health`) requires the token:

```bash
curl -H "Authorization: Bearer <token>" http://127.0.0.1:5174/api/health
```

## Lights (done)

`routes/lights.js` controls four real KL125/KL110 bulbs via
`kasa_control.py` (python-kasa, Python 3.12 at
`C:\Users\Akshay\AppData\Local\Programs\Python\Python312`). Tested end-to-end
2026-09-22.

**Requires `KASA_USERNAME` / `KASA_PASSWORD` as environment variables in
hub-api's own process** (persistent Windows user vars set via `setx` -- never
written to any file, per the user's explicit call). This means hub-api
**must run in this Windows user's own logon session**, not as a LocalSystem
service -- LocalSystem's HKCU is a different, empty hive and won't see them.
When setting up the "At log on" Task Scheduler entry (still pending), make
sure it runs as this user, not SYSTEM.

If a bulb ever shows `reachable: false` after DHCP hands it a new address,
its host in `KNOWN_BULBS` (top of `routes/lights.js`) needs updating --
DHCP reservations for all four bulbs are still on plan.md's checklist to
prevent this.

## Running persistently (done)

hub-api runs via a Task Scheduler **"At log on"** entry named
`HomestationHubApi`, running `start-hub-api.ps1` as this Windows user --
**deliberately not** a `LocalSystem` service like Jellyfin. Two reasons,
both explained in more detail in plan.md:

1. Making it a service would mean promoting `KASA_USERNAME`/`KASA_PASSWORD`
   to Machine-scope env vars, readable by any account on the PC.
2. It serves files out of the Dropbox-synced repo, which Dropbox's sync
   agent (running as this user) manages -- a SYSTEM process risks hitting
   cloud-placeholder files it can't resolve.

To check on it: `Get-ScheduledTask -TaskName HomestationHubApi | Get-ScheduledTaskInfo`,
or just `Invoke-WebRequest http://127.0.0.1:5174/api/health`. Logs are at
`C:\ProgramData\homestation\logs\hub-api.log`. To restart after a code
change: `Stop-ScheduledTask -TaskName HomestationHubApi` then
`Start-ScheduledTask -TaskName HomestationHubApi` (or just log off/on).

## Google auth (code done; one-time setup below)

`routes/google-auth.js` keeps a Google **refresh token** on this PC and hands the
dashboard a fresh access token from `/auth/token` whenever it needs one. This
replaces the browser popup flow, which only ever got a one-hour token and
couldn't renew it overnight (browsers block popups nobody clicked). Design and
reasoning: [`../docs/server-auth-plan.md`](../docs/server-auth-plan.md).

Where the dashboard isn't served by hub-api (GitHub Pages, `npm run dev`) it
falls back to the old popup flow automatically.

One-time setup:

1. **Google Cloud Console → your OAuth client** (the one whose ID is
   `VITE_GOOGLE_CLIENT_ID`): add `http://localhost:5174/auth/callback` under
   *Authorized redirect URIs*. The existing JavaScript origins stay as they are.
2. **Publish the consent screen** (Google Auth Platform → Audience → *Publish
   app*). While it's in *Testing*, Google expires refresh tokens after 7 days.
   Personal use is fine; you'll just see the "unverified app" warning once.
3. Copy the client's **secret** and add both values to
   `C:\ProgramData\homestation\.env` (the file `start-hub-api.ps1` already
   loads -- not the repo, which Dropbox syncs):
   ```
   GOOGLE_CLIENT_ID=<same client ID as VITE_GOOGLE_CLIENT_ID>
   GOOGLE_CLIENT_SECRET=<the client secret>
   ```
4. Rebuild the dashboard and restart hub-api (it only builds `dist/` if missing):
   ```powershell
   cd C:\Users\Akshay\Dropbox\PC\Documents\Code\homestation; npm run build
   Stop-ScheduledTask HomestationHubApi; Start-ScheduledTask HomestationHubApi
   ```
5. Authorize once: open `http://localhost:5174/auth/start` in **any** browser on
   this PC, approve, and you land back on the dashboard. (The kiosk shows an
   orange icon at the top-left of the calendar until this is done; clicking it
   does the same thing.)

The refresh token is stored at
`C:\ProgramData\homestation\google-refresh-token.json` (override with
`GOOGLE_TOKEN_FILE`), restricted to this Windows user. Delete that file, or
revoke access at https://myaccount.google.com/permissions, and the dashboard
goes back to showing the orange authorize icon.

Routes (all `localhost`-only; `/auth/token` also refuses cross-site browser
requests and sends no CORS headers):

| Route | What |
|---|---|
| `GET /auth/status` | `{ configured, authorized }` |
| `GET /auth/start` | redirects to Google's consent screen (offline access) |
| `GET /auth/callback` | stores the refresh token, redirects to the dashboard |
| `GET /auth/token` | `{ access_token, expires_in }`; `?force=1` skips the cache |

## Minimize / close buttons

The two buttons at the top right of the dashboard call `POST /window/minimize`
and `/window/close` (`routes/window.js` -> `kiosk-window.ps1`). They act only on
Edge windows using the kiosk profile. **Close also stops the `HomestationKiosk`
task**, so the dashboard stays closed until the next morning task, Fn+F2, the
next logon, or `Start-ScheduledTask HomestationKiosk`.

## TV / volume / brightness buttons

The header buttons next to the night-mode and Now/Tmrw toggles mirror the
hotkeys in `Code\hotkeys\tv-hotkeys.ps1` (`routes/device.js`, same localhost +
same-origin guards as `/window`):

| Button | Route | Does what the hotkey does |
|---|---|---|
| TV on | `POST /device/tv/on` | Browser Home: `tv.ps1 on` (wake + HDMI 3) |
| TV off | `POST /device/tv/off` | Fn+Esc: `tv.ps1 off` |
| Brightness +/− | `POST /device/brightness/up\|down` | Alt+] / Alt+[: software gamma ±5% (20-100%) |
| Volume +/− | `POST /device/volume/up\|down` | Volume keys: Roku ECP keypress |
| Mute | `POST /device/volume/mute` | Mute key |
| Bedroom lights row | `/device/scenes/...` | Alt+`, Alt+1..6, Alt+-/=, plus dashboard-only brighter/dimmer (10% steps) and four sunset colours (deepred, amber, pink, magenta): the `routes/scenes.js` router itself, mounted a second time without the token (POSTs same-origin only) |

`tv.ps1` is called in place (override with `TV_SCRIPT`); the TV address
defaults to `192.168.1.4:8060` (`TV_HOST`). Brightness runs
`screen_gamma.py`, which reads the level back from the live gamma ramp, so it
and the Alt+[ / Alt+] hotkeys step from the same value instead of drifting
apart. A dim level set from the dashboard stays until something raises it.

## Remote access over Tailscale

The full dashboard, buttons included, is reachable from your own devices on
your tailnet, and from nowhere else:

```
tailscale serve --bg --https=8443 http://127.0.0.1:5174
```

Then open `https://<this-pc>.<tailnet>.ts.net:8443/homestation/` on a phone or
laptop signed in to the same Tailscale account. The port-80 serve rule that
already exists for 127.0.0.1:8765 is a separate app; leave it alone.

- hub-api still listens only on 127.0.0.1. `tailscale serve` forwards to it,
  and Tailscale only lets tailnet devices in. Nothing is port-forwarded.
- `server/local-only.js` reads this PC's Tailscale name at startup and accepts
  it as a Host for `/device` and `/auth`. `/window` (minimize/close the kiosk)
  stays localhost-only, so those buttons hide off the kiosk.
- HTTPS is required, not optional. Browsers send `Sec-Fetch-Site` (which the
  POST routes check) only over HTTPS, and Google sign-in needs an HTTPS
  origin. Turn on HTTPS certificates for the tailnet in the Tailscale admin
  console the first time.
- Any device on the tailnet can use these routes, so this is only as private
  as the tailnet: don't share this machine with other Tailscale users.
- Set up on this PC: `https://desktop-b5a1ssc.tailca8d19.ts.net:8443/homestation/`.
  The serve setting persists across reboots; if Tailscale isn't up when
  hub-api starts, hub-api keeps checking every 30s until it is.
- Over Tailscale the radio is a **remote for the TV**: the page plays
  nothing itself; its player buttons are relayed to the kiosk page
  (`/device/player/*` in routes/device.js) and the kiosk's playback streams
  back. Only a page opened on this PC can be the player. The GitHub Pages
  copy can't reach hub-api, so it plays on whatever device opens it.
- `HUB_ALLOWED_HOSTS` (comma-separated) adds more hostnames; `HUB_TAILSCALE=0`
  turns the automatic Tailscale name off.

## Not done yet (see plan.md for the order)

- Alarms: wrap `Register-ScheduledTask` / `Unregister-ScheduledTask`, plus a
  player script with an explicit audio device (don't rely on whatever's
  selected, since the TV won't always be on).
