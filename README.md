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
| **YouTube Zenith Player** | `v2.0` | `youtube.com` · `facebook.com` (Reels) | [Greasy Fork](https://greasyfork.org/en/scripts/593355) | [`youtube-zenith-player.user.js`](./youtube-zenith-player.user.js) |
| **Comix.to Zenith Reader** | `v3.0` | `comix.li` · `comix.st` · `comix.ws` · `comix.to` | [Greasy Fork](https://greasyfork.org/en/scripts/594273) | [`comix-zenith-reader.user.js`](./comix-zenith-reader.user.js) |
| **Knowt Zenith Learner** | `v2.0` | `knowt.com` | [Greasy Fork](https://greasyfork.org/en/scripts/599804-knowt-zenith-leaner) | [`knowt-zenith-learner.user.js`](./knowt-zenith-learner.user.js) |

---

### YouTube Zenith Player
Native YouTube control-bar integration (`ZEN` button inside `.ytp-right-controls` & Shorts action rail) with full Fullscreen support and `@grant none`.

- **Skip OP / ED (`[` / `]`):** Customizable duration (`85s` / `90s` / `105s` or `5–300s`) with Vietnamese Telex fallback.
- **Smart Screenshot (`Shift + S`):** Clean PNG named `Title_01m11s.png` with Save + Copy to Clipboard modes.
- **Playback Speed & Volume:** Speed memory (`1x–2x`), synced player volume (`,` / `.`), wheel volume on bottom bar / right edge / `Shift + Wheel`, and paused frame-step preservation.
- **Shorts & Reels Autopilot:** Auto Scroll (auto-pauses on comments), Hide Bottom UI, anti-double-scroll lock, and Single-Clip Loop (`Alt + Shift + L` or hold button `0.45s`).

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

---

## Repository Layout

```text
.
├── youtube-zenith-player.user.js   # YouTube Watch, Shorts & FB Reels
├── comix-zenith-reader.user.js     # Comix manga/manhwa reader
├── knowt-zenith-learner.user.js    # Knowt Zen study suite
├── assets/
│   └── banner-suite.svg            # Self-hosted hero banner
├── greasyfork/
│   ├── youtube.html                # Greasy Fork Additional Info (HTML)
│   ├── comix.html                  # Greasy Fork Additional Info (HTML)
│   └── knowt.html                  # Greasy Fork Additional Info (HTML)
├── LICENSE                         # MIT License
└── README.md
```

---

## Installation

1. Install a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Install any script from the **Greasy Fork** links in the table above (or open a `.user.js` file on GitHub and click **Raw**).

> **Tip for Greasy Fork Syncing:** Once pushed to GitHub, open each script's **Admin → Script syncing** tab on Greasy Fork and paste the raw `.user.js` URL:
> `https://raw.githubusercontent.com/<username>/<repo>/main/<script-name>.user.js`
> Greasy Fork will automatically pull future updates whenever you bump `@version` and push.

---

## License

Released under the [MIT License](./LICENSE) © 2026 **NakunaruZeno**.
