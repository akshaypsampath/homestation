# Home Station Plan: one PC that serves and displays the dashboard, and hosts Jellyfin

Status: **Rollout started 2026-09-22.** Power figures are estimates for this class of hardware, not measurements; section 8 covers measuring.

**Progress so far:**
- **`server/` (hub-api) scaffolded and smoke-tested**: Express app bound to `127.0.0.1`, serves the built dashboard at `/homestation/`, `/api/health` (open), `/api/alarms` and `/api/lights` (stubs, token-gated). See `server/README.md`. Alarms and lights are not yet wired to Task Scheduler or python-kasa — that's still ahead.
- **Vite dev server moved to port 5175**; port 5174 is now reserved for hub-api serving the production build (an already-Google-authorized origin). The stray dev server that had been running since 9/19 was stopped.
- **Ethernet dropped as a requirement** — staying on Wi-Fi per your call; see section 5.3 and 7.
- **TV confirmed not dedicated**: shared with normal TV use, not on all the time. Display-off savings are back in the power picture (section 7); the alarm's audio-device gotcha is now the default case to design around, not an edge case.
- **Jellyfin fully set up and verified**: v12.1.0, admin account created by you, library **"My Videos and Photos"** → `C:\Users\Akshay\Videos` only (**Downloads folder deliberately excluded** — don't re-propose adding it). **Quick Sync confirmed working**: forced a test transcode (420 kbps cap on a ~28 Mbps source clip) and the server-side log showed `h264 (native) -> hevc (hevc_qsv)` — genuine Intel QSV hardware encoding, not software. Test playback's "watched" mark was reverted afterward.
- **Running as a real Windows service** (`JellyfinServer`, LocalSystem, Automatic start — survives reboot with nobody logged in). Data now lives at **`C:\ProgramData\Jellyfin\Server`**, not the user profile: the service initially failed because LocalSystem can't reach into `C:\Users\Akshay\AppData\...` (confirmed via nssm's own error log: `CreateFile() failed ... The system cannot find the path specified`), so the data (config/library/admin account/Quick Sync settings) was migrated to ProgramData, the conventional service-accessible location, and the old copy under AppData was deleted. `server/install-jellyfin-service.ps1` documents the exact nssm setup if it ever needs redoing.
- **Bulbs fully wired and verified 2026-09-22.** All four found and confirmed via `kasa discover list`, not just the original two:
  - `192.168.1.194` Dining table lamp (KL125)
  - `192.168.1.221` Bedroom wall bubble (KL125) — this is the actual "bedroom" bulb; it is *not* the one below
  - `192.168.1.192` Living room lamp (KL110) — newly discovered, wasn't in the original survey
  - `192.168.1.193` Above bed light (KL125) — this was the "unconfirmed third bulb" from the original scan, and also the fourth bulb the user switched on at the wall
  - **Real gotcha found and fixed:** KLAP auth kept failing with correct credentials until "Third-Party Compatibility" was enabled in the Kasa app (a single app-wide toggle, not per-device, despite the name). This is apparently required on top of correct credentials for local third-party tools like python-kasa to authenticate at all.
  - **Credentials:** `KASA_USERNAME` / `KASA_PASSWORD` are **persistent Windows user environment variables** (set via `setx`, at the user's explicit insistence — never written to any file, plaintext or otherwise). `server/kasa_control.py` reads them from its own process environment. **This constrains how hub-api can ever be deployed persistently**: it must run in this Windows user's own logon session (e.g. the "At log on" Task Scheduler entry the kiosk chain already needs), never as a LocalSystem service the way Jellyfin is — LocalSystem's HKCU is a different, empty registry hive and won't see these vars.
  - **Stack:** installed Python 3.12.10 (already present at `C:\Users\Akshay\AppData\Local\Programs\Python\Python312`, unused) instead of the ancient Windows-Store Python 3.7.9, since python-kasa's current version needs 3.9+; `python-kasa` 0.10.2 installed there. `server/kasa_control.py` wraps it (using `Discover.discover_single`, not a hand-built `DeviceConfig` — the latter reproducibly failed the KLAP challenge even with correct credentials, for reasons not fully understood; discovery-based connect works and costs about 1-2s per call). `server/routes/lights.js` shells out to it, with one retry on failure per the original design, and is no longer a stub — `GET /api/lights` and `POST /api/lights/:id` both tested end-to-end against all four real bulbs (including a live brightness change, reverted after).
- **hub-api now runs persistently, 2026-09-22**, via a Task Scheduler **"At log on"** entry (`HomestationHubApi`, `server/start-hub-api.ps1`), started and verified end-to-end against all four real bulbs. This settles a question the plan flagged earlier: whether to make hub-api a `LocalSystem` service like Jellyfin, for a uniform deployment story. **Decided against it** — considered, then rejected two ways in:
  1. Would require promoting `KASA_USERNAME`/`KASA_PASSWORD` from user-scope to **Machine-scope** env vars, which by default any local account can read (not just Akshay) — a real widening of exposure the user explicitly didn't want, for a personal single-user PC.
  2. hub-api serves files out of the **Dropbox-synced repo**. Dropbox's sync agent runs as the logged-in user, not SYSTEM; a `LocalSystem` service risks hitting cloud-placeholder files it can't fetch. (Note: unlike the original Jellyfin failure, this repo folder's ACLs *do* grant SYSTEM full control, so it might have worked — but the Dropbox-placeholder risk was still judged not worth it for zero real benefit.)

  **So: two different persistence patterns on this machine, intentionally.** Jellyfin is a `LocalSystem` service (needs to survive reboot with nobody logged in, has no per-user secrets, and its data was moved off the user profile). hub-api is a per-user "At log on" task (needs the user's own `HKCU` env vars for Kasa auth, and serves out of the user's own Dropbox folder). This asymmetry is deliberate, not an inconsistency to "fix" later — `server/README.md`'s Lights section and `start-hub-api.ps1`'s comments both explain it, so it doesn't get "simplified" back into a LocalSystem service by mistake down the line.
  - `start-hub-api.ps1` also builds `dist/` on first run if missing, and loads `C:\ProgramData\homestation\.env` (for `HUB_API_TOKEN`) into its process environment before starting `node index.js`.
  - **Bulb flakiness observed:** individual KLAP calls failed and needed a retry fairly often during testing, occasionally even after one retry (especially under concurrent multi-bulb requests). `lights.js` now retries twice, not once.
- **Bedroom light keyboard shortcuts built 2026-09-22**, per a separate detailed request — see **`docs/bedroom-shortcuts.md`** for the full cheat sheet and design notes. Summary:
  - `server/scenes.js` (static presets/off/temp-step) and `server/animations.js` (four slow color-drift loops, one of them audio-reactive via `server/audio_level.py` + `PyAudioWPatch`, WASAPI loopback) are plain async functions, each usable directly, over HTTP (`server/routes/scenes.js`, `/api/scenes/...`), or from a keyboard shortcut — per the original requirement that they not be tied to any one caller.
  - Bulbs support hardware-side smooth fades (`transitionMs` added to `kasa_control.py`'s `do_set`), so animations push one keyframe roughly every 7s and let the bulb fade itself, rather than stepping color from Node repeatedly — deliberately chosen given the bulb flakiness below.
  - **Modifier saga**: the original ask was `Fn+<key>`, which testing proved this keyboard swallows entirely before Windows sees it (empirically confirmed with a raw keyboard-hook sniffer — zero events for any `Fn` combo, while a plain key worked fine). `Ctrl+Alt` → `Alt` → `Ctrl+Shift` → back to **`Alt`** (final), after ruling out `Ctrl+Shift+-`/`=` (literal zoom shortcut, since `+` is `Shift+=`) and accepting `Alt`'s one known trade-off: it overrides Chrome's `Alt+1-9` tab-switching while the hook runs (`Ctrl+1-9` still works there as a fallback).
  - **Found and reused existing infrastructure**: `Code\tv\tv-hotkeys.ps1`, a pre-existing global low-level keyboard hook (found via the `tv-hotkeys` Startup shortcut) already handling TV/media-key shortcuts. Extended it in place with an `AltOnly()`-gated bedroom-key map, rather than building a second competing hook.
  - **Found, and had to fix twice, a bulb reliability issue**: fully concurrent KLAP calls to both bedroom bulbs failed noticeably more than sequential ones (looks like an auth collision, possibly TP-Link cloud-side rate limiting). `kasa.js`'s `setBedroom`/`setBedroomEach` now apply to the two bulbs one at a time with a ~350ms gap; retries bumped from one to two. Still not perfectly reliable — noted as a known limitation, not fully solved.
  - **Blocked on a hung process, not code**: the *pre-existing* `tv-hotkeys.ps1` instance (PID 28976, running since before any of today's edits) is hung — `tasklist` shows **Not Responding** — and has resisted six separate termination attempts: `Stop-Process -Force` (mine and the user's own, separately), `.Kill()`, `taskkill`, `wmic process delete`, an **elevated** `Stop-Process -Force`, and running the script again (which should self-detect "already running" and exit). All failed the same way, or worse: that last attempt actually compiled and ran a **second, live, competing** keyboard hook rather than detecting the existing one and backing off (the named-mutex "already running" check apparently doesn't reliably detect a hung-but-not-exited holder). That second instance was healthy (not hung) and was stopped cleanly via its own `-Stop` signal immediately after discovery.
  - **Practical upshot**: the code itself is verified — compiles cleanly, and the HTTP-API layer underneath it was tested directly and works (`/api/scenes/scene/preset1`, `/preset6`, `/warmer` all confirmed against the real bulbs). But **`tv-hotkeys.ps1` must not be run again until the machine is rebooted** (which clears the hung PID 28976) — running it again risks creating another live competing hook rather than safely detecting the existing one. A live in-keyboard test of the new `Alt+` shortcuts is blocked until that reboot.
- **Reboot completed 2026-09-23**, verified clean: fresh uptime, Jellyfin running, `HomestationHubApi` and `HomestationKiosk` both fired at logon and are up (hub-api responding, kiosk visible), `HomeStation-Low` power scheme persisted, and `tv-hotkeys.ps1` came up correctly from its new location (see below) with no hung duplicate. The old hung PID and its stale folder are gone.
- **`tv-hotkeys.ps1` moved: `Code\tv` → `Code\hotkeys`.** A separate Claude Code session hit the same hung-process problem independently (a different experiment) and worked around it the same way -- new folder, Startup shortcut repointed, a one-shot logon task to delete the old locked folder once freed (all confirmed working post-reboot). That session's copy already had my bedroom-light code and added its own screen-brightness shortcuts (`Alt+[`/`Alt+]`, software gamma dim, since the TV has no DDC/CI). `Code\hotkeys\tv-hotkeys.ps1` is the live file going forward.
- **Lock key fixed 2026-09-23.** The K400r's dedicated lock key was meant to double as a low-power shortcut, but turned out to send a genuine Win+L -- confirmed via a raw keyboard-hook sniffer that our hook *does* see and swallow the keydown, yet Windows locks anyway, because Win+L is a protected system shortcut no app can block (same category as Ctrl+Alt+Del). Logi Options+ doesn't recognize the K400r, so no vendor-level remap was available either. Landed on **`Fn+Esc`** instead, which -- unlike `Fn+<number row>/-/=/`` (fully swallowed by this keyboard before Windows sees them) -- does produce a real, repeatable, otherwise-unused event (`VK=0xFF`, `scan=0x5E`, no standard name). Wired to the existing `tv.ps1 off` action. Tested and confirmed working; the lock key itself still locks Windows as before.
- **Not started yet**: the 2 TB drive, server-side Google auth, auto-logon, LAN firewall rule for 8096, DHCP reservations (now needed for the PC *and* all four bulbs), UPS.

This file sits untracked inside your `homestation` git repo. I have not touched git or any project file. Move or ignore it if you don't want it committed.

## 0. Scope and what changed

**Confirmed components:** the existing React dashboard served locally, a small Node backend ("hub-api"), Windows Task Scheduler for timed jobs, **Jellyfin** (confirmed by you), KLAP-capable bulb control, and an optional Tailscale for remote access.

**Still cut, and why:** Home Assistant, Node-RED, Docker/WSL2/Hyper-V (nothing here needs a VM or container runtime), Caddy and local HTTPS (not needed at this scale), the overnight-sleep alarm design (conflicts with a visible screen), and the Raspberry Pi (out).

**Jellyfin is back, and it flips several things I had simplified:** the "everything binds to localhost" rule now has one exception, the HDD spin-down advice changes again, GPU choice matters again, the power table grows, and the security section has a LAN-facing service to account for. Each is reworked below rather than restored from the old text.

## 1. What this machine is, and what is on it

| Item | Finding |
|---|---|
| CPU / RAM | i7-11700K (8C/16T), 32 GB |
| Display | **One monitor: a TCL 32S335 (32-inch TV), 1280x720, 60 Hz**, attached to the **Intel UHD 750 iGPU**. The RTX 2060 has no display attached |
| Disks | 1 TB NVMe (**C:**, ~705 GB free) and a **2 TB Seagate HDD that is currently RAW: no partitions, no drive letter, no filesystem** (see below). (`G:` is Google Drive's virtual drive, not a physical disk) |
| Network | Wi-Fi in use, Ethernet present but unplugged. Router Verizon CR1000A, PC at 192.168.1.250, network profile **Public** |
| Software | Python installed, Node v24, Edge and Chrome installed. RDP enabled |
| OS | Windows 10 Pro, past end of support (section 9) |

### The 2 TB drive and the existing media (found, read-only)

- **The 2 TB Seagate is new and empty (you confirmed), and you want to hold off on setting it up.** Windows reports it Online, Healthy and `RAW`, with no partitions, which is what a new disk looks like. No recovery concern, nothing to preserve. **It is earmarked for your video project, not for Jellyfin.** Leave it uninitialized until you decide how you'll use it (section 5.2 and 7.1).
- **The media that exists today is small and on the SSD (C:), roughly 40 GB:**
  - `Videos`: about 97 video files, ~30 GB, in a few project-style folders (stand-up sets, an ad, a "fitz and giggles" series, "Industry Room"). Looks like your own footage rather than a purchased library.
  - `Downloads`: 8 video files, ~8.7 GB, looks like a few downloaded films.
  - `Music`, `Desktop`, `Pictures`, Dropbox: no video and essentially no audio. OneDrive: a few files, ~1 GB. Google Drive (G:) is virtual and I did not scan it.
- **Plan:** the **Jellyfin library stays on the SSD (C:)** for now. ~40 GB fits easily among 705 GB free, and it means the HDD is never woken by media. The 2 TB drive is a **later option** if the library outgrows the SSD; it is not the assumed destination.

## 2. Architecture

```
  Edge/Chrome kiosk (this PC)  ->  http://localhost:5174/homestation/   (built dashboard)
                                    http://localhost:5174/api/...        (hub-api, localhost only)
                                          |  Task Scheduler jobs, KLAP bulb control, Google token
                                          +--> Jellyfin (localhost) for a "now playing / recent" widget

  Phones / TVs on the LAN  ->  http://<pc-ip>:8096   (Jellyfin only, LAN only)
  Away from home           ->  Tailscale -> Jellyfin  (never the internet)
```

The dashboard API stays on `127.0.0.1`. **Jellyfin is the one exception that listens on the LAN.** If the dashboard shows Jellyfin data, hub-api calls Jellyfin over localhost server-side, so the Jellyfin API key never reaches the browser.

## 3. Serving the dashboard locally (unchanged from last version)

Serve `dist` from hub-api at `/homestation/` on `localhost:5174` (an already-authorized Google origin; move the dev server to another port). That removes the mixed-content problem and lets Google sign-in work on a localhost origin. Put the token endpoint from `docs/server-auth-plan.md` in hub-api rather than a Cloudflare Worker (display and server are the same PC now), with the one-time consent redirecting to `http://localhost:5174/auth/callback`. Keep the GitHub Pages deploy untouched for now and disable it once server-side auth ships (the Pages bundle would lose its sign-in). Never leave the Vite dev server running: `usePolling: true` on a tree inside Dropbox is a steady wake-up source, and it is running today. Refresh tokens and secrets live in `C:\ProgramData\homestation\`, not Dropbox.

## 4. Kiosk, alarm, bulbs

**The TV is shared, not dedicated** — it's used as a normal TV on other inputs and is not on all the time. This actually simplifies the kiosk: it doesn't need to "yield" to anything, because switching the TV to another input (a console, the tuner, a streaming app) is orthogonal to what's running on the PC. The kiosk browser just sits there, fullscreen, whenever someone switches the TV back to this PC's input. No lockdown/anti-switch logic needed.

- **Kiosk:** Edge `--kiosk` with a dedicated profile, `--autoplay-policy=no-user-gesture-required` (for the radio player and alarm sound), one "At log on" Task Scheduler chain that starts hub-api, waits for the port, launches the browser inside a relaunch-on-exit wrapper, plus a periodic restart (e.g. nightly) to clear any slow leak. Focus assist on, screensaver/auto-lock off, Update reboots scheduled. **RDP takes over and locks the console, blanking whatever the TV shows on this input**, so disable RDP unless needed.
- **Watching Jellyfin:** the kiosk is fullscreen, so play Jellyfin from the TV's own app, a phone (cast), or a second browser window; don't expect to switch inside the kiosk dashboard itself.
- **Alarm:** Task Scheduler is the source of truth for "when" (survives a browser or Node crash). hub-api wraps `Register-ScheduledTask` with **fixed parameters only**. **Now that the TV genuinely won't always be on, audio-out is the real risk, not a hypothetical:** if audio is set to go out over HDMI to the TV, an alarm firing while the TV is off, asleep, or switched to another input is likely **silent**, because Windows can drop or redirect the audio endpoint. Test that exact case, don't assume. If it's unreliable, give the alarm its own audio path independent of the TV — a small USB or 3.5mm speaker on the PC that's always powered — and set that as the default playback device, or set it explicitly in the player script rather than relying on whatever Windows currently has selected. Also test with RDP open (RDP redirects audio to the remote device) and after a reboot. "Run only when user is logged on" is required for audible sound.
- **Bulbs:** two TP-Link Kasa **KL125** at **192.168.1.194 and .221**, hardware v4.0, **KLAP protocol only, discoverable on UDP 20002, not the legacy 9999 API**. **KLAP support is a hard requirement** for whatever controls them. Use **python-kasa** (Python is installed; it supports KLAP). Node's `tplink-smarthome-api` is legacy-only and will not work. As I understand python-kasa's docs, KLAP devices provisioned via the Kasa app need your TP-Link account email and password for local auth (confirm in its docs); that is a secret you enter yourself and keep outside Dropbox. Make DHCP reservations for the bulbs.
- **Fourth bulb, "Above bed light":** recorded as **switched off at the wall**, which is why it never answered. Nothing to fix. Smart bulbs only respond while their wall switch stays on, so it will appear once switched on. Give it a reservation then. (ARP also showed `.193` with the same MAC prefix as `.194`; that may be the third bulb, unconfirmed.)

## 5. Jellyfin (confirmed)

**Why Jellyfin:** free, no account or cloud dependency, hardware transcoding included, native Windows installer that runs as a service and starts at boot without anyone logging in. Trade-off: some TV apps are less polished than Plex's, and Plex's hardware transcoding needs a paid pass.

**Install shape:** Windows installer, **as a service**. Give the service account read access to the library folder. Keep Jellyfin's **data, metadata, cache and transcode temp on the SSD (C:)**, never on the HDD: transcoding writes constantly and the HDD is the slow, spin-down disk.

### 5.1 Transcoding: Quick Sync, and reconciling it with the display

**Is Quick Sync available? Yes, very likely.** The Intel UHD 750 is present, reports OK, has a current driver (31.0.101.5334), and Windows is already using it to drive the TV, so it is definitely enabled in firmware. That is the same recommendation as "drive the display from the iGPU", so there is no conflict: the iGPU is now both the display adapter and the transcoder.

What must be true for Jellyfin to actually use it:
1. **iGPU stays enabled** in BIOS (ASUS "iGPU Multi-Monitor" on) while the RTX 2060 is installed. Don't disable it. [BIOS, no change needed today]
2. **Intel graphics driver stays current** (it is).
3. In Jellyfin: Dashboard, Playback, Transcoding, **Hardware acceleration = Intel QuickSync (QSV)**, with decoding ticked for H.264, HEVC and HEVC 10-bit.
4. **Verify it, don't assume:** force a transcode (client quality below the source) and confirm the ffmpeg log shows a QSV encoder (`*_qsv`) on the **Intel** adapter, not the NVIDIA one, and Task Manager's Intel GPU shows Video Decode / Video Processing activity while the CPU stays low.
5. **Limits:** neither the UHD 750 nor the RTX 2060 decodes AV1, so AV1 files fall back to software (CPU heavy). HDR-to-SDR tone mapping in hardware works on some content and falls back to CPU on others; test with your own files.

**Which GPU, and why: pick Quick Sync.** It adds roughly +8 to 15 W while transcoding and lets the RTX 2060 keep sitting idle with no display. The RTX 2060's NVENC is excellent and handles more simultaneous streams, but it wakes the discrete card out of its low-power state (about +25 to 45 W while transcoding). Keep it as the **fallback** if Quick Sync misbehaves or you regularly need several concurrent transcodes. Jellyfin uses one acceleration type at a time, so switching is a setting change. Most playback should be **direct play** and need no transcode at all, which is why LAN clients with good codec support matter more than the GPU.

### 5.2 Library location, scans, and HDD spin-down (simplified)

- **The library lives on the SSD**, so browsing, playback and scans never touch the 2 TB drive. Scans are cheap on an NVMe; a single nightly library scan (e.g. 03:30) is still tidy but not critical.
- **HDD spin-down is not worth optimizing.** A spinning 3.5-inch drive idles at about 4 to 6 W and about 0.5 W spun down, so the saving is only about **$4 to $6 a year**, and aggressive spin-down is annoying and hard on the drive during video editing. **Leave the disk timeout at Windows' default or never** (section 7.1); the low-power profile no longer sets a 30-minute HDD sleep.
- **If the library later moves to the 2 TB drive** (it outgrows the SSD, and you've set the drive up): keep Jellyfin's data, cache and transcode temp on the SSD, pin scans to one nightly window, and turn off real-time monitoring for that library. Even then, don't tune spin-down beyond that.

### 5.3 Access: the minimum that re-opens (and what stays closed)

**Only Jellyfin listens beyond localhost, and only on the LAN. hub-api and the dashboard stay on `127.0.0.1`.**

- **Windows Firewall:** the profile is **Public**, so inbound is blocked and phones/TVs can't connect until you allow it. Add **one inbound rule: TCP 8096, remote address = local subnet only** (`192.168.1.0/24`). Don't flip the network to Private. Check whether the Jellyfin installer added its own rules (`Get-NetFirewallRule -DisplayName *Jellyfin*`) and narrow any that allow all addresses. Optional: UDP 7359 (local-network auto-discovery) if you want apps to find the server by themselves. Otherwise enter its address by hand. **Admin required.**
- **Jellyfin settings:** leave HTTPS off on the LAN unless you need it, turn **automatic port mapping (UPnP) off**, turn **DLNA off** unless you use it, and keep "allow remote connections" limited to local network (Dashboard, Networking). Create strong per-person accounts; there is no anonymous access.
- **Stable address:** phones and TV apps remember an address. Give this PC a **DHCP reservation** (router change you make) targeting the **Wi-Fi adapter's MAC** (staying on Wi-Fi, per your call). The AX201 links at 324 Mbps, well above what even 4K streaming needs, so this is fine; the only trade-off versus wired is a small reliability margin under sustained load, which is worth knowing about but not worth requiring. Reaching it by name (`desktop-b5a1ssc.local:8096`) may work on some devices; the reserved address is more reliable.
- **Remote (away from home): Tailscale, not port-forwarding.** Install it on the PC and on the phone/laptop; Jellyfin apps can connect to the PC's Tailscale name or address, and `tailscale serve` can add HTTPS on your tailnet name. **Do not forward 8096 or 8920, and do not expose Jellyfin, the dashboard API, or RDP to the internet.** Jellyfin's login is its only defense, and media servers are a common target.

## 6. Home automation: bulbs only for now

Home Assistant stays cut. On this PC it would need Docker or a VM (3 to 8 W idle, VT-x in BIOS, no USB passthrough on Hyper-V) to control a handful of bulbs, which isn't justified. Revisit only if the device count grows past roughly ten or several brands appear; then run it on a dedicated small box and have hub-api call its API. Bulb control is two hub-api endpoints (`GET /api/lights`, `POST /api/lights/:id`) over python-kasa, plus a "sunrise" ramp an alarm can trigger. Retry once on failure and show "unreachable" instead of hanging.

## 7. Power: display baseline plus idle Jellyfin and occasional transcoding

**Revised: the TV is not a dedicated dashboard display.** You confirmed it stays a regular TV (other inputs, normal watching) and will not be on all the time. That reinstates the earlier "display-off is the biggest single saving" finding, so:

| Component | Estimate |
|---|---|
| PC excluding display, with hub-api + Tailscale + kiosk browser | 38 to 55 W |
| Jellyfin service, idle (one process, light wake-ups, ~300 to 500 MB RAM) | +1 to 3 W |
| **PC total, idle** | **about 40 to 58 W** |
| TCL 32-inch TV, on | 25 to 40 W (check label or measure) |
| TV off/standby | ~0.5 to 1 W |
| **Whole setup while the TV is actually on** | **about 65 to 98 W, typically ~78 W** |
| **Whole setup while the TV is off (PC still running the hub)** | **about 40 to 58 W** |

Real-world cost now depends on how many hours a day the TV is actually on, which you know better than I do. As a range: at 4 hours/day of TV use the yearly total is roughly **$55 to $75**; at 12+ hours/day (closer to "always on") it approaches the **$82 to $115** figure from the previous pass. The PC itself still runs 24/7 for the hub, alarm and Jellyfin regardless of the TV's state, so there's no scenario where the PC portion goes away — only the TV's contribution varies. This also means the **PC's own display-off timeout is back to being useful**: if the PC ever drives a second, dedicated monitor later, a short display-off timeout there is worth restoring; on the TV itself, just let the TV's own standby do the job when someone turns it off with the remote.

Extra while Jellyfin is working (over the idle baseline):

| Activity | Added power | Effect on the year |
|---|---|---|
| Direct play (no transcode), HDD spun up | +3 to 8 W | Negligible |
| **Quick Sync transcode** | **+8 to 15 W** | e.g. 3 h/week is about 2 kWh, roughly $0.30 to $0.35 a year |
| RTX 2060 (NVENC) transcode instead | +25 to 45 W | Several times more, still small in dollars |
| Software (CPU) transcode fallback | +60 to 100 W while active | Only if hardware transcode fails or AV1 |
| Nightly scan (about 30 minutes) | +10 to 20 W briefly | About $1 a year |

**Yearly cost at $0.12 to $0.17/kWh:** about **$82 to $115** for display-on 24/7 with idle Jellyfin (typical ~78 W). Jellyfin itself adds only about **$2 to $5 a year**. The display remains the dominant cost: an always-on TV is about **$30 to $45 a year** more than the old "display off after 5 minutes" plan. Turning the TV off overnight saves about $11 to $15 a year if it wakes reliably (test it first; TVs can switch inputs or ignore a no-signal wake, and HDMI audio disappears while off).

**Power scheme (`HomeStation-Low`, commands as in earlier versions, nothing applied):** display never off, sleep never, HDD timeout left alone (not worth tuning, see 5.2), turbo left on (max 100%), EPP about 60, ASPM max savings, USB selective suspend off, Fast Startup off. Turbo stays on partly because software transcodes and the web UI need the headroom. Scheme tuning is worth about 5 to 15 W. Also: BIOS **Restore AC Power Loss = Power On**, C-states on, iGPU on. Trim startup apps: Surfshark (its kill switch can block LAN/bulb/Jellyfin traffic), GoogleDriveFS listed three times, Figma Agent, Logitech updaters, ASUS Armoury/AURA/ROG.

**Does Jellyfin change the always-on recommendation? No.** The PC is already always on for the kiosk and alarm, so Jellyfin only adds about 1 to 3 W of idle load and a few dollars a year. What it changes is what *must* work: the LAN binding and firewall rule exist, and the security posture matters more (section 9). Staying on Wi-Fi is your call; if streams ever stutter under load, wired is the fallback to reach for. It does not push toward sleep or any different schedule. If anything it strengthens the earlier once-only pushback: an **N100-class mini PC** (about 6 to 10 W, Quick Sync included, roughly $130 to $180) would run the dashboard, hub-api and Jellyfin and let this PC sleep, saving about $50 to $90 a year. You've said this PC is the plan, so it stays the plan.

**Performance headroom:** rendering a 720p dashboard while serving it and doing Jellyfin work is trivial for an 11700K; the concern is idle wake-ups, not speed. Keep dashboard animations minimal (`framer-motion` is in your dependencies) and browser hardware acceleration on.

### 7.1 The high-performance profile: video editing and rendering

This is the concrete case for "switch to high performance when needed". The RTX 2060 earns its keep here even though Jellyfin doesn't use it: GPU-accelerated effects, NVENC hardware export, and CUDA-based tools (Premiere, DaVinci Resolve and similar; I don't know your editor). The UHD 750 keeps driving the TV, so the RTX 2060 can render without owning the display. Confirm in your editor which GPU it uses.

**`HomeStation-High`** (a clone of the built-in High performance scheme, nothing applied):
- Processor min **100%**, max **100%**, full turbo. No cap, EPP toward performance (about 0).
- **Cooling policy active**, PCIe link state **off** (no ASPM), USB selective suspend off.
- **HDD never sleeps** (`DISKIDLE 0`) so a spun-down drive never stalls a render or an import.
- **Display timeout off, sleep and hibernate off**, so an unattended render is never interrupted.
- Also, in the editor, not the power scheme: keep the project, cache and render output on the **NVMe**, not the HDD (below).

**Scratch and cache (Premiere, mostly 4K with some 1080p):** point Premiere's Media Cache, Media Cache Files, and Video/Audio Previews (Preferences > Media Cache; Project Settings > Scratch Disks) at the **NVMe**, not the 2 TB HDD. 4K footage is demanding on sustained read throughput during scrubbing and export, which is exactly where a spinning disk falls short; keep the **active project's media** on the SSD too, while it's being cut. The 2 TB is fine once a project is finished, as archive/source storage that doesn't need to keep up with real-time 4K playback. Watch free space on C: (705 GB today) as 4K cache and previews accumulate; Premiere's cache can be pruned from its own settings.

**The real tension: a long render on a box that is also the dashboard and Jellyfin server.** Full load means more heat, louder fans on a machine in a living space (it drives a TV), and slower Jellyfin streams and possibly alarm and dashboard responsiveness, because a render competes for CPU. How the switch scripts should handle it:
- **`high.ps1`** does more than `powercfg /setactive`: set the scheme, then lower the render process priority to Below Normal (or set the editor's render process affinity to leave two threads free) so Jellyfin, hub-api and the kiosk browser stay responsive, and optionally pause Jellyfin's nightly tasks for the duration. Reversible; no admin needed for priority on your own processes.
- **`low.ps1`** restores the scheme and priorities. Give the render a **time limit** as a safety net: a scheduled task that runs `low.ps1` after, say, 2 hours (about double a typical export), so the box can't stay in High by accident if something hangs.
- **Warn the dashboard:** hub-api should show a "High performance mode: render in progress" indicator, so a slow stream or a noisy fan has an obvious explanation.
- **At about an hour a render, overnight scheduling is optional, not necessary.** A single 4K export is short enough to just run interactively when you export: kick off `high.ps1`, export, `low.ps1` runs after (or the timer catches it). The earlier "schedule long renders overnight" advice was written for multi-hour jobs; at this length the Jellyfin/dashboard contention is brief (roughly the length of the export) and probably tolerable in the evening. If you export late and want zero impact on anyone watching, queue it for the 03:30 window instead. Expect a 250 W-class draw while rendering, roughly $0.03 to $0.04 an hour above nothing (about 0.25 kWh), so a 1-hour render costs about $0.03 to $0.04 in electricity — negligible either way.
- **Thermals:** a sustained all-core render pushes the 11700K hard. Check temperatures once with HWiNFO under a long load before trusting overnight runs, and keep the fan curve (ASUS fan control) responsive rather than silent-first during High. A UPS also helps a render survive a brief power blip.
- **Power scheme switching cost:** switching is instant and free; the scheme only changes behavior while it is active. The low profile remains the default state.

## 8. Measuring

A **metered smart plug** on the PC and another on the TV is the only honest way to know. Record a baseline first, then after each change: idle with kiosk running, playback direct, a forced Quick Sync transcode, and the nightly scan. `powercfg /requests` shows what blocks display-off or sleep, HWiNFO shows package power, and Task Manager's per-engine GPU view confirms the Intel iGPU is doing the transcode.

## 9. Security, and the always-logged-in question

**Attack surface, honestly:** hub-api and the dashboard are localhost-only. Jellyfin now listens on the **LAN** (port 8096 to your subnet only). That is a real, modest increase, and it lands on an **unpatched OS**: Windows 10 is past end of support and, as I understand it, consumer ESU ends around **13 October 2026** (verify). Recommendations, in order:
1. **Upgrade this PC to Windows 11** before or shortly after that date. The 11700K is supported; check **TPM 2.0 / Intel PTT and Secure Boot** (I couldn't read TPM without admin), back up first, update the 2021 BIOS first.
2. Keep Jellyfin **updated** (media servers ship security fixes regularly), LAN-only, behind strong passwords, no UPnP, no port-forwards.
3. **Disable RDP** unless needed; also note 445 (SMB) listens on all interfaces. Keep Malwarebytes and Defender current.
4. **No internet exposure of anything.** Remote access is Tailscale.

**Auto-logon:** the earlier "stay logged in but locked" advice doesn't work for a visible dashboard, which needs an **unlocked** session, and the kiosk and alarm need a session after any reboot. Jellyfin itself does **not** need a session (it is a service), so a reboot brings Jellyfin back even if nobody logs in. Auto-logon is a physical-access risk, not a remote one, and BitLocker doesn't cover it (a TPM-only setup boots straight into the session). Never use the plaintext registry method; use **Sysinternals Autologon** (LSA secret; admin needed). The safer shape is a **separate standard-user "kiosk" account** that auto-logs in and runs the kiosk and hub-api, so only a low-value credential is stored. The trade-off is that your own account then switches sessions on the same TV, and I'd want the alarm tested in that arrangement. **Your decision**: dedicated TV, private home, use the kiosk account; if this is also your main desk, skip auto-logon and sign in after rare reboots.

**hub-api hardening:** fixed parameters only (it can schedule tasks in your session), a long random token even on localhost, secrets in `C:\ProgramData\homestation\` with restricted permissions and out of Dropbox and git, never run as administrator. **Kasa and Jellyfin secrets:** you enter them yourself; I won't handle them in plain text.

## 10. Thermals, UPS

24/7 operation is fine; keep a quiet fan curve (ASUS fan control is installed) and clean filters about every six months. A sustained High-profile render is the main thermal load (section 7.1). A USB-connected 600 to 1000 VA UPS (rated watts well above ~200 W) gives a clean shutdown at low battery; after power returns the BIOS restores power, Jellyfin's service starts at boot, and with auto-logon the kiosk chain restarts unattended. A static UI on an LCD is fine; on an OLED it would risk burn-in.

## 11. Ordered checklist

Legend: **[R]** reversible, **[A]** needs admin, **[B]** BIOS or reboot, **[D]** your decision.

1. **Confirm decisions:** TV dedicated to the dashboard or shared with your desk? Auto-logon into a kiosk account? Comfortable entering the Kasa password yourself? [D]
2. **Baseline** with metered plugs on the PC and the TV. [R]
3. **Stop the Vite dev server**; move dev to another port; move secrets/runtime state out of Dropbox. [R]
4. **Disable Surfshark auto-start** (or enable LAN bypass) — staying on Wi-Fi otherwise. [R]
5. **Leave the 2 TB drive uninitialized** for now. When you're ready for the video project, initialize it (NTFS, drive letter) [A] (formatting a new disk is safe, but decide the use first).
6. ~~Install Jellyfin as a service, Quick Sync on, verify with a forced transcode.~~ **Done 2026-09-22.** Service data at `C:\ProgramData\Jellyfin\Server`. [A] [R]
7. **Jellyfin settings:** UPnP and DLNA off; optionally one nightly scan at 03:30. No HDD tuning needed. [R]
8. **Add the LAN firewall rule** for TCP 8096 to `192.168.1.0/24` only; make the router DHCP reservation for the PC (Wi-Fi MAC) and for the bulbs. [A] [D]
9. **Build and serve the dashboard locally** (`npm run build`, hub-api on `localhost:5174`); confirm Google sign-in on that origin. [R]
10. **Alarm:** Task Scheduler plus player script plus hub-api endpoints; run the test matrix (TV on, TV off, RDP, after reboot). [R]
11. ~~Bulbs: python-kasa, verify KLAP, add endpoints.~~ **Done 2026-09-22** (all four bulbs, see progress note above). Still open: DHCP reservations for all four hosts, and a dashboard panel to actually use `/api/lights`. [R]
12. **Server-side Google auth in hub-api**, 24-hour no-lapse test, then disable the GitHub Pages deploy. [R]
13. **Kiosk chain** (log-on task, relaunch wrapper, nightly restart, autoplay flag, Focus assist, lock off); reboot test. [R]
14. **Auto-logon** in the shape you chose. [A] [D]
15. **Power:** create `HomeStation-Low` (display never off, sleep never, turbo on, HDD untouched) and `HomeStation-High` (section 7.1), plus `low.ps1` / `high.ps1` with process-priority handling and a time limit; Fast Startup off; BIOS pass; then scheduled TV off/on only if the TV wakes reliably. Test a render in High: check temperatures and that streams and the dashboard stay responsive. [A] [B] [R]
16. **Security:** disable RDP if unused; plan the Windows 11 upgrade before the ESU date; Tailscale for remote access. [A] [D]
17. **UPS, then re-measure** against step 2, and roll back anything that saved less than it cost in reliability. [R]

## 12. Open questions for you

1. ~~What editor, project size, render length?~~ Answered: **Premiere, mostly 4K with some 1080p, ~1 hour renders.** Scratch/cache goes on the NVMe (section 7.1); at this render length overnight scheduling is optional rather than required.
2. Is the TCL 32S335 a dedicated dashboard screen, or also your main desk? Should it stay on all day or go dark overnight?
3. Comfortable with auto-logon into a separate kiosk account?
4. Who besides you will use Jellyfin, and on what devices (phones, a TV app, a browser)? That decides whether HTTPS on the LAN is worth doing.
5. Where does your cron alarm run today?
