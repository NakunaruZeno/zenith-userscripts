<div align="center">

<img src="./assets/banner-suite.svg" alt="Zenith Userscripts Banner" width="100%">

<br>

![License: MIT](https://img.shields.io/badge/License-MIT-334155?style=flat-square)
![Tampermonkey](https://img.shields.io/badge/Manager-Tampermonkey%20%2F%20Violentmonkey-0f172a?style=flat-square)
![Privacy](https://img.shields.io/badge/Tracking-None-15803d?style=flat-square)

**A cohesive suite of native-feeling, distraction-free userscripts crafted by [NakunaruZeno](https://github.com/NakunaruZeno).**

</div>

---

## Scripts

| Script | Version | Target Sites | Install | Source |
| :--- | :---: | :--- | :---: | :---: |
| **YouTube Zenith Player** | `v2.2` | `youtube.com` · `facebook.com` (Reels) | [Greasy Fork](https://greasyfork.org/en/scripts/593355) | [`youtube-zenith-player.user.js`](./youtube-zenith-player.user.js) |
| **Comix.to Zenith Reader** | `v3.0` | `comix.li` · `comix.st` · `comix.ws` · `comix.to` | [Greasy Fork](https://greasyfork.org/en/scripts/594273) | [`comix-zenith-reader.user.js`](./comix-zenith-reader.user.js) |
| **Knowt Zenith Learner** | `v2.0` | `knowt.com` | [Greasy Fork](https://greasyfork.org/en/scripts/599804-knowt-zenith-leaner) | [`knowt-zenith-learner.user.js`](./knowt-zenith-learner.user.js) |
| **UIT Zenith Workspace** | `v1.0` | `*.uit.edu.vn` (`courses` · `portal` · `student` · `daa` · `sso` · `dkhp` · `survey`) | [Greasy Fork](https://greasyfork.org/en/scripts/612777-uit-zenith-workspace) | [`uit-zenith-workspace.user.js`](./uit-zenith-workspace.user.js) |

---

### YouTube Zenith Player
Native YouTube control-bar integration (`ZEN` button inside `.ytp-right-controls` & Shorts action rail) with full Fullscreen support and `@grant none`.

- **Skip OP / ED (`[` / `]`):** Customizable duration (`85s` / `90s` / `105s` or `5–300s`) with Vietnamese Telex fallback.
- **Smart Screenshot (`Shift + S`):** Clean PNG named `Title_01m11s.png` with Save + Copy to Clipboard modes.
- **Playback Speed & Volume:** Speed memory (`1x–2x`), synced player volume (`,` / `.`), wheel volume on bottom bar / right edge / `Shift + Wheel`, and paused frame-step preservation.
- **Shorts & Reels Autopilot:** Auto Scroll (auto-pauses on comments, loop-safe recovery), **Resume on Scroll Back** (remembers exact timestamp if you accidentally scroll away and clears it once finished), Hide Bottom UI, anti-double-scroll lock, and Single-Clip Loop (`Alt + Shift + L` or hold button `0.45s`).
- **Live Chat Auto Heart (`Alt + H`):** Native Quick-tab toggle on live streams and popout `/live_chat` with custom interval (`100–5000ms` + jitter), live counter, pulsing rose dot, and auto-stop on navigation.

### Comix.to Zenith Reader
Built directly into Comix's floating toolbar (`.rpage-floatctl__col`) using monochrome SVG icons matching the native UI.

- **Hands-Free Reading:** `requestAnimationFrame` auto-scroll (`0.5` step precision + `Shift + Wheel`), Smart Pause on scroll-up/comments, and Auto Next Chapter countdown.
- **Night Filters & Recovery:** 1-click presets (`Normal`, `Soft`, `Night`, `OLED`), scheduled Auto-Night (`22:00–06:00`), Force Fit-Width (`30%–100%`), and Auto Retry Broken Images.
- **Memory & Capture:** Auto-resume position for 50 recent chapters, compact page/progress badge, and `Shift + S` page capture + clipboard copy.
- **Fullscreen Boss Key (`` ` `` / Middle-Click):** Auto-fullscreen + tab title/favicon spoofing with interactive **VS Code**, **Excel**, **Word**, and **Google Search** camouflage (`Esc` to exit).
- **20-20-20 Eye Timer:** Integrated work/break countdown with optional audio chimes.

### Knowt Zenith Learner
Fullscreen Zen focus workspace for Knowt (`Learn`, `Test`, `Review`, `Flashcards`).

- **Zen Focus & Smart Navbar:** Centers active card, hides popups/ads/chatbots, reveals top navbar on hover, live font scaling (`[` / `]`).
- **Quick Dictionary:** Instant Jisho API & Mazii lookup (`D`, `Shift + 1–4` for answer options, or highlight text).
- **Study Accelerators:** Furigana Blur/Peek (`B`), Auto TTS with Japanese Web Speech fallback (`R`), Speed Drill Timer (`3s / 5s / 10s`), Auto-Star missed cards (`S`), and optional One-Hand Mouse Mode (`M`).

### UIT Zenith Workspace
Minimalist Obsidian & Washi workspace plus unified 6-in-1 automation suite for UIT students (`courses`, `portal`, `student`, `daa`, `sso`, `dkhp`, `survey`).

- **3 LMS Theme Modes:** Switch between **Obsidian Dark** (`#09090b`), anti-glare warm Japanese **Washi Paper Light** (`#f3eee4`), or **Native Moodle** with full card, table, quiz, and scrollbar harmonization.
- **Portal `Lịch tuần` Sync & Live Deadlines:** Parses the live `portal.uit.edu.vn` weekly schedule grid (exact dates, rooms, `HT2`/makeup/online badges) and pairs Today's classes with live Moodle AJAX deadlines + custom deadlines on the collapsible Dashboard Hero.
- **Command Palette (`Ctrl + K`) & 5-Tab Drawer:** Instant course/action search plus a slide-over drawer for Weekly TKB, Pomodoro timer with audio chime, Notes & To-Do, GPA calculator, and Settings.
- **Unified File Mode & Auto Login:** One-click toggle between **Open in New Tab** and **Force Download** for Moodle files, plus Web Crypto AES-GCM local GM credential storage with anti-loop error detection.
- **Safe LimeSurvey & Smart ĐKHP Enroll:** Draggable Survey helper (`4–5` / `3–4` / `Max` presets + verified completion guard) and async-safe `dkhp.uit.edu.vn` auto-enroll with exact course-code boundary matching and randomized reload delay.
- **Clean Quiz & H5P AI Bridge:** Subtle copy/solve trigger on Moodle Quiz & H5P iframes (`Left-Click` copies clean text; `Right-Click` / `Shift + Click` dispatches to a dedicated scoped Google AI `udm=50` or Gemini worker tab with auto-fill).

---

## Repository Layout

```text
.
├── youtube-zenith-player.user.js   # YouTube Watch, Shorts & FB Reels
├── comix-zenith-reader.user.js     # Comix manga/manhwa reader
├── knowt-zenith-learner.user.js    # Knowt Zen study suite
├── uit-zenith-workspace.user.js    # UIT unified workspace & 6-in-1 suite
├── assets/
│   └── banner-suite.svg            # Self-hosted hero banner
├── greasyfork/
│   ├── youtube.html                # Greasy Fork Additional Info (HTML)
│   ├── comix.html                  # Greasy Fork Additional Info (HTML)
│   ├── knowt.html                  # Greasy Fork Additional Info (HTML)
│   ├── uit.html                    # Greasy Fork Additional Info (EN)
│   └── uit.vi.html                 # Greasy Fork Additional Info (VI)
├── LICENSE                         # MIT License
└── README.md
```

---

## Installation

1. Install a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Install any script from the **Greasy Fork** or **Raw Install** links in the table above (or open any `.user.js` file on GitHub and click **Raw**).

---

## License

Released under the [MIT License](./LICENSE) © 2026 **NakunaruZeno**.
