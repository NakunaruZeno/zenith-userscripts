// ==UserScript==
// @name         Comix.to Zenith Reader
// @namespace    http://tampermonkey.net/
// @version      3.0
// @license      MIT
// @description  Advanced reader for Comix: Native floatctl UI & SVG icons, Auto-scroll + Auto Next Chapter + Smart Pause, Auto-Resume Position, Night Presets & Auto Night, Auto Retry Broken Images, Page Counter, Screenshot, Realistic Boss Key (VS Code / Excel / Word / Google + Tab Title & Favicon Spoof), 20-20-20 Timer.
// @author       NakunaruZeno
// @include      /^https?:\/\/([a-z0-9-]+\.)*comix\.(li|st|ws|to)(\/.*)?$/
// @grant        none
// @downloadURL https://update.greasyfork.org/scripts/594273/Comixto%20Zenith%20Reader.user.js
// @updateURL https://update.greasyfork.org/scripts/594273/Comixto%20Zenith%20Reader.meta.js
// ==/UserScript==

(function () {
    'use strict';

    // ==========================================
    // DEFAULT CONFIGURATION
    // ==========================================
    const STORAGE_KEY = 'zenith_reader_config';
    const POSITIONS_KEY = 'zenith_reader_positions_v1';

    const NIGHT_PRESETS = {
        normal: { label: 'Normal', brightness: 1.0, sepia: 0.0, contrast: 1.0 },
        soft: { label: 'Soft', brightness: 0.86, sepia: 0.1, contrast: 0.98 },
        night: { label: 'Night', brightness: 0.68, sepia: 0.22, contrast: 0.94 },
        oled: { label: 'OLED', brightness: 0.52, sepia: 0.12, contrast: 0.9 }
    };

    const DEFAULT_CONFIG = {
        timer: {
            workMinutes: 20,
            workSeconds: 0,
            breakMinutes: 0,
            breakSeconds: 20,
            soundAlert: true
        },
        scroll: {
            defaultSpeed: 1.5,
            progressBarColor: '#38bdf8',
            overlapPx: 50,
            autoNextChapter: true,
            autoNextDelaySec: 3,
            smartPause: true,
            rememberPosition: true
        },
        visual: {
            brightness: 1.0,
            sepia: 0.0,
            contrast: 1.0,
            autoNight: false,
            nightStartHour: 22,
            nightEndHour: 6
        },
        display: {
            forceWidth: false,
            fitScale: 100,
            autoRetryImages: true,
            showPageBadge: true
        },
        bossKey: {
            enabled: true,
            preset: 'vscode', // 'vscode' | 'excel' | 'word' | 'blur'
            spoofTab: true,
            fullscreen: true
        },
        shortcuts: {
            toggleSettings: 'F2',
            toggleAutoScroll: 'a',
            toggleZenMode: 'z',
            toggleComments: 'c',
            bossKey: '`',
            speedUp: '+',
            speedDown: '-',
            prevChapter: 'arrowleft',
            nextChapter: 'arrowright',
            scrollToTop: 'home',
            scrollToBottom: 'end'
        }
    };

    // ==========================================
    // CONFIG & POSITION STORAGE
    // ==========================================
    const deepMerge = (target, source) => {
        const result = { ...target };
        for (const key of Object.keys(source)) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                result[key] = deepMerge(target[key] || {}, source[key]);
            } else {
                result[key] = source[key];
            }
        }
        return result;
    };

    const loadConfig = () => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) return deepMerge(DEFAULT_CONFIG, JSON.parse(saved));
        } catch { }
        return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    };

    let userConfig = loadConfig();

    const saveConfig = () => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(userConfig));
        } catch { }
    };

    const loadPositions = () => {
        try {
            return JSON.parse(localStorage.getItem(POSITIONS_KEY)) || {};
        } catch {
            return {};
        }
    };

    const savePositions = (map) => {
        try {
            const entries = Object.entries(map)
                .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
                .slice(0, 50);
            localStorage.setItem(POSITIONS_KEY, JSON.stringify(Object.fromEntries(entries)));
        } catch { }
    };

    // ==========================================
    // PURE SVG ICON SYSTEM (MATCHES COMIX 18px / 1.8 STROKE)
    // ==========================================
    const SVG_NS = 'http://www.w3.org/2000/svg';

    const ICON_DEFS = {
        zenith: [
            ['line', { x1: 4, y1: 6, x2: 20, y2: 6 }],
            ['line', { x1: 4, y1: 12, x2: 20, y2: 12 }],
            ['line', { x1: 4, y1: 18, x2: 20, y2: 18 }],
            ['circle', { cx: 9, cy: 6, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 16, cy: 12, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 11, cy: 18, r: 2, fill: 'currentColor' }]
        ],
        eye: [
            ['path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z' }],
            ['circle', { cx: 12, cy: 12, r: 3 }]
        ],
        coffee: [
            ['path', { d: 'M17 8h1a4 4 0 1 1 0 8h-1' }],
            ['path', { d: 'M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z' }],
            ['line', { x1: 6, y1: 2, x2: 6, y2: 4 }],
            ['line', { x1: 10, y1: 2, x2: 10, y2: 4 }],
            ['line', { x1: 14, y1: 2, x2: 14, y2: 4 }]
        ],
        play: [
            ['polygon', { points: '7 4 20 12 7 20', fill: 'currentColor', stroke: 'none' }]
        ],
        pause: [
            ['rect', { x: 6, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor', stroke: 'none' }],
            ['rect', { x: 14, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor', stroke: 'none' }]
        ],
        stop: [
            ['rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor', stroke: 'none' }]
        ],
        zen: [
            ['polyline', { points: '9 4 4 4 4 9' }],
            ['polyline', { points: '15 4 20 4 20 9' }],
            ['polyline', { points: '4 15 4 20 9 20' }],
            ['polyline', { points: '20 15 20 20 15 20' }]
        ],
        moon: [
            ['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }]
        ],
        sun: [
            ['circle', { cx: 12, cy: 12, r: 4 }],
            ['path', { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' }]
        ],
        contrast: [
            ['circle', { cx: 12, cy: 12, r: 9 }],
            ['path', { d: 'M12 3a9 9 0 0 1 0 18Z', fill: 'currentColor', stroke: 'none' }]
        ],
        fitWidth: [
            ['path', { d: 'M4 4v16M20 4v16' }],
            ['path', { d: 'M8 12h8' }],
            ['polyline', { points: '10 9 7 12 10 15' }],
            ['polyline', { points: '14 9 17 12 14 15' }]
        ],
        shield: [
            ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z' }]
        ],
        lock: [
            ['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }],
            ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }]
        ],
        camera: [
            ['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }],
            ['circle', { cx: 12, cy: 13, r: 3 }]
        ],
        imageRefresh: [
            ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }],
            ['circle', { cx: 8.5, cy: 8.5, r: 1.5 }],
            ['path', { d: 'm21 15-5-5L5 21' }]
        ],
        bookmark: [
            ['path', { d: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z' }]
        ],
        layers: [
            ['polygon', { points: '12 2 2 7 12 12 22 7 12 2' }],
            ['polyline', { points: '2 12 12 17 22 12' }],
            ['polyline', { points: '2 17 12 22 22 17' }]
        ],
        comment: [
            ['path', { d: 'M21 15a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9Z' }]
        ],
        clock: [
            ['circle', { cx: 12, cy: 12, r: 9 }],
            ['polyline', { points: '12 7 12 12 15 14' }]
        ],
        bell: [
            ['path', { d: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9' }],
            ['path', { d: 'M10.3 21a1.94 1.94 0 0 0 3.4 0' }]
        ],
        keyboard: [
            ['rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }],
            ['path', { d: 'M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10' }]
        ],
        bolt: [
            ['polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' }]
        ],
        reset: [
            ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
            ['path', { d: 'M3 3v5h5' }]
        ],
        skip: [
            ['polygon', { points: '5 4 15 12 5 20 5 4' }],
            ['line', { x1: 19, y1: 5, x2: 19, y2: 19 }]
        ],
        minus: [
            ['line', { x1: 5, y1: 12, x2: 19, y2: 12 }]
        ],
        plus: [
            ['line', { x1: 12, y1: 5, x2: 12, y2: 19 }],
            ['line', { x1: 5, y1: 12, x2: 19, y2: 12 }]
        ],
        close: [
            ['line', { x1: 18, y1: 6, x2: 6, y2: 18 }],
            ['line', { x1: 6, y1: 6, x2: 18, y2: 18 }]
        ],
        check: [
            ['polyline', { points: '20 6 9 17 4 12' }]
        ],
        globe: [
            ['circle', { cx: 12, cy: 12, r: 9 }],
            ['line', { x1: 3, y1: 12, x2: 21, y2: 12 }],
            ['path', { d: 'M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18' }]
        ]
    };

    const createSvg = (name, size = 18, strokeWidth = 1.8) => {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', String(strokeWidth));
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.style.display = 'block';
        svg.style.flexShrink = '0';

        const shapes = ICON_DEFS[name] || [];
        for (const [tag, attrs] of shapes) {
            const node = document.createElementNS(SVG_NS, tag);
            for (const [k, v] of Object.entries(attrs)) {
                node.setAttribute(k, String(v));
            }
            svg.appendChild(node);
        }
        return svg;
    };

    const clearNode = (el) => {
        while (el && el.firstChild) el.removeChild(el.firstChild);
    };

    // ==========================================
    // STATE VARIABLES
    // ==========================================
    let autoScrollRaf = null;
    let lastScrollFrameTs = 0;
    let scrollRemainder = 0;
    let scrollSpeed = userConfig.scroll.defaultSpeed;
    let smartPauseUntil = 0;
    let bottomReachedSince = 0;
    let autoNextTimer = null;
    let autoNextCountdownSec = 0;
    let pendingAutoScrollResume = false;

    let isZenMode = false;
    let isReaderActive = false;
    let isPanelOpen = false;
    let activeTab = 'quick';
    let lastChapterPath = '';
    let userHasScrolledThisChapter = false;
    let savePosTimer = null;

    // Timer state
    let timeLeft = (userConfig.timer.workMinutes * 60) + userConfig.timer.workSeconds;
    let isBreak = false;
    let isTimerRunning = true;
    let timerInterval = null;
    let toastTimeout = null;
    let osdTimeout = null;

    // Boss Key state
    let isBossKeyActive = false;
    let bossEnteredFullscreen = false;
    let bossKeyOverlay = null;
    let savedDocTitle = '';
    let savedFavicons = [];
    let spoofedFaviconEl = null;

    // Observers & Element references
    let fitWidthObserver = null;
    let floatCtlObserver = null;
    let floatCtlScanTimer = null;
    let currentActiveSlide = null;

    let progressBar = null;
    let pageBadge = null;
    let autoNextBar = null;
    let osdEl = null;
    let toast = null;
    let restOverlay = null;
    let restCountdownEl = null;
    let settingsPanel = null;
    let fallbackTrigger = null;
    let visualFilterStyle = null;
    let activeAnchorBtn = null;

    // ==========================================
    // UTILITY FUNCTIONS
    // ==========================================
    const isReaderPage = () => /chapter/i.test(window.location.pathname);

    const clamp = (val, min, max, fallback) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    };

    const roundHalf = (val) => Math.round(val * 2) / 2;

    const formatTime = (totalSec) => {
        const safe = Math.max(0, Math.floor(totalSec));
        const m = Math.floor(safe / 60).toString().padStart(2, '0');
        const s = (safe % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const isTyping = (target) => {
        const el = target || document.activeElement;
        if (!el) return false;
        return Boolean(
            el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable
        );
    };

    const isCommentsPanelOpen = () => {
        const panels = document.querySelectorAll('.rpage-cmpanel');
        for (const p of panels) {
            const st = window.getComputedStyle(p);
            const r = p.getBoundingClientRect();
            if (st.display !== 'none' && st.visibility !== 'hidden' && r.width > 80 && r.height > 80) {
                return true;
            }
        }
        return false;
    };

    const isInNightHours = () => {
        const h = new Date().getHours();
        const start = userConfig.visual.nightStartHour ?? 22;
        const end = userConfig.visual.nightEndHour ?? 6;
        if (start > end) return h >= start || h < end;
        return h >= start && h < end;
    };

    // ==========================================
    // INJECT STYLES (NATIVE COMIX FLOATCTL THEME)
    // ==========================================
    const injectStyles = () => {
        if (document.getElementById('qol-zenith-styles')) return;
        const style = document.createElement('style');
        style.id = 'qol-zenith-styles';
        style.textContent = `
            :root {
                --zen-font: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
                --zen-accent: #38bdf8;
                --zen-accent-soft: rgba(56, 189, 248, 0.16);
                --zen-accent-border: rgba(56, 189, 248, 0.42);
                --zen-bar-color: ${userConfig.scroll.progressBarColor};
                --zen-surface: rgba(28, 32, 38, 0.96);
                --zen-surface-hover: rgba(255, 255, 255, 0.08);
                --zen-border: rgba(255, 255, 255, 0.09);
                --zen-text: #e6edf3;
                --zen-text-dim: #9aa4b2;
                --zen-text-muted: #6e7781;
                --zen-success: #22c55e;
                --zen-warning: #facc15;
                --zen-danger: #ef4444;
            }

            /* ===== Progress Bar ===== */
            #qol-progress-bar {
                position: fixed; top: 0; left: 0; height: 3px; width: 0%;
                background: var(--zen-bar-color);
                z-index: 99999; transition: width 0.08s linear; pointer-events: none;
                box-shadow: 0 0 8px var(--zen-bar-color);
            }

            /* ===== Page Counter Badge ===== */
            #zen-page-badge {
                position: fixed; left: 14px; bottom: 14px; z-index: 99990;
                padding: 5px 10px; border-radius: 8px;
                background: rgba(24, 28, 34, 0.78);
                border: 1px solid var(--zen-border);
                backdrop-filter: blur(10px);
                color: var(--zen-text-dim);
                font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
                font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums;
                display: none; align-items: center; gap: 6px;
                opacity: 0.65; transition: opacity 0.16s ease;
                user-select: none; pointer-events: none;
            }
            #zen-page-badge.visible { display: inline-flex; }
            .zen-mode #zen-page-badge { display: none !important; }

            /* ===== Auto Next Chapter Banner ===== */
            #zen-autonext-bar {
                position: fixed; left: 50%; bottom: 26px;
                transform: translateX(-50%) translateY(16px);
                z-index: 2147483643;
                background: var(--zen-surface);
                border: 1px solid var(--zen-accent-border);
                border-radius: 12px;
                padding: 10px 14px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
                backdrop-filter: blur(14px);
                color: var(--zen-text);
                font-family: var(--zen-font);
                font-size: 13px;
                display: none; align-items: center; gap: 12px;
                opacity: 0; transition: opacity 0.2s ease, transform 0.2s ease;
            }
            #zen-autonext-bar.active {
                display: inline-flex; opacity: 1; transform: translateX(-50%) translateY(0);
            }
            .zen-autonext-btn {
                border: 1px solid var(--zen-border);
                background: rgba(255, 255, 255, 0.08);
                color: var(--zen-text);
                border-radius: 7px; padding: 5px 10px;
                font-size: 12px; font-weight: 600; font-family: inherit;
                cursor: pointer; transition: background 0.14s ease;
            }
            .zen-autonext-btn:hover { background: rgba(255, 255, 255, 0.16); }
            .zen-autonext-btn.primary {
                background: var(--zen-accent); border-color: var(--zen-accent); color: #0b1220;
            }

            /* ===== Native Buttons Inside .rpage-floatctl__col ===== */
            .zen-floatctl-sep {
                height: 1px; margin: 4px 8px;
                background: rgba(255, 255, 255, 0.09); flex-shrink: 0;
            }
            .rpage-floatctl__btn.zen-float-btn { position: relative; }
            .rpage-floatctl__btn.zen-float-btn.zen-open {
                color: var(--zen-accent) !important;
                background: var(--zen-accent-soft) !important;
            }
            .zen-float-dot {
                position: absolute; top: 7px; right: 7px;
                width: 6px; height: 6px; border-radius: 50%;
                background: transparent; pointer-events: none;
                transition: background 0.16s ease, box-shadow 0.16s ease;
            }
            .rpage-floatctl__btn.zen-float-btn.zen-active .zen-float-dot {
                background: var(--zen-accent);
                box-shadow: 0 0 6px rgba(56, 189, 248, 0.8);
            }
            .rpage-floatctl__btn.zen-float-btn.zen-open .zen-float-dot {
                background: var(--zen-warning);
                box-shadow: 0 0 6px rgba(250, 204, 21, 0.8);
            }
            .rpage-floatctl__btn.zen-float-timer-btn {
                display: flex !important; flex-direction: column !important;
                align-items: center !important; justify-content: center !important;
                gap: 2px !important; height: auto !important;
                min-height: 40px !important; padding: 6px 2px !important;
                position: relative;
            }
            .zen-float-timer-text {
                font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
                font-size: 9.5px; font-weight: 600; line-height: 1;
                letter-spacing: -0.2px; font-variant-numeric: tabular-nums; opacity: 0.9;
            }
            .rpage-floatctl__btn.zen-float-timer-btn.timer-break {
                color: var(--zen-success) !important;
                background: rgba(34, 197, 94, 0.14) !important;
                animation: zen-pulse 2s ease-in-out infinite;
            }
            .rpage-floatctl__btn.zen-float-timer-btn.timer-paused { opacity: 0.55; }
            @keyframes zen-pulse {
                0%, 100% { box-shadow: inset 0 0 0 1px rgba(34, 197, 94, 0.28); }
                50% { box-shadow: inset 0 0 0 1px rgba(34, 197, 94, 0.72); }
            }

            /* ===== Fallback Trigger ===== */
            #zen-fallback-btn {
                position: fixed; right: 16px; bottom: 20px; z-index: 99998;
                width: 40px; height: 40px; border-radius: 10px;
                border: 1px solid var(--zen-border); background: var(--zen-surface);
                color: var(--zen-text-dim); display: none;
                align-items: center; justify-content: center; cursor: pointer;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45); backdrop-filter: blur(12px);
            }
            #zen-fallback-btn.visible { display: inline-flex; }
            #zen-fallback-btn:hover, #zen-fallback-btn.zen-open {
                color: var(--zen-accent); border-color: var(--zen-accent-border);
            }

            /* ===== OSD & Toast ===== */
            #zen-osd {
                position: fixed; top: 56px; left: 50%;
                transform: translateX(-50%) scale(0.95);
                z-index: 2147483645;
                background: rgba(20, 24, 29, 0.88);
                border: 1px solid var(--zen-border);
                backdrop-filter: blur(12px);
                color: #ffffff; padding: 7px 14px; border-radius: 999px;
                font-family: var(--zen-font); font-size: 13.5px; font-weight: 600;
                font-variant-numeric: tabular-nums;
                display: inline-flex; align-items: center; gap: 7px;
                opacity: 0; pointer-events: none;
                transition: opacity 0.14s ease, transform 0.14s ease;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
            }
            #zen-osd.visible { opacity: 1; transform: translateX(-50%) scale(1); }

            #qol-toast {
                position: fixed; bottom: 26px; left: 50%;
                transform: translateX(-50%) translateY(14px);
                background: var(--zen-surface); color: var(--zen-text);
                padding: 8px 14px; border-radius: 999px; z-index: 2147483646;
                font-weight: 500; font-family: var(--zen-font); font-size: 13px;
                opacity: 0; transition: opacity 0.22s ease, transform 0.22s ease;
                pointer-events: none; border: 1px solid var(--zen-border);
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
                backdrop-filter: blur(14px);
                display: inline-flex; align-items: center; gap: 8px; white-space: nowrap;
            }
            #qol-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
            .zen-toast-icon { display: inline-flex; align-items: center; }

            /* ===== Rest Overlay ===== */
            #qol-rest-overlay {
                position: fixed; inset: 0; background: rgba(14, 17, 21, 0.95);
                backdrop-filter: blur(16px); z-index: 2147483645;
                display: flex; flex-direction: column; justify-content: center; align-items: center;
                color: var(--zen-success); font-family: var(--zen-font);
                opacity: 0; pointer-events: none; transition: opacity 0.35s ease;
            }
            #qol-rest-overlay.active { opacity: 1; pointer-events: auto; }
            .zen-rest-icon {
                width: 56px; height: 56px; border-radius: 16px;
                background: rgba(34, 197, 94, 0.14);
                border: 1px solid rgba(34, 197, 94, 0.35);
                display: inline-flex; align-items: center; justify-content: center;
                color: var(--zen-success); margin-bottom: 16px;
            }
            #qol-rest-overlay h2 { font-size: 24px; margin: 0 0 8px; color: var(--zen-text); font-weight: 600; }
            #qol-rest-overlay p { font-size: 14px; color: var(--zen-text-dim); margin: 0 0 22px; max-width: 440px; text-align: center; line-height: 1.55; }
            #qol-rest-countdown {
                font-size: 46px; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
                font-weight: 700; color: var(--zen-success); font-variant-numeric: tabular-nums;
            }
            #qol-rest-skip {
                margin-top: 22px; padding: 8px 18px; border: 1px solid var(--zen-border);
                background: rgba(255, 255, 255, 0.05); color: var(--zen-text-dim);
                border-radius: 8px; font-family: var(--zen-font); font-size: 13px; font-weight: 500;
                cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
                transition: all 0.16s ease;
            }
            #qol-rest-skip:hover { border-color: var(--zen-accent-border); color: var(--zen-text); background: var(--zen-accent-soft); }

            /* ===== Zen Mode ===== */
            .zen-mode header, .zen-mode footer, .zen-mode .rpage-bottombar, .zen-mode .rpage-floatctl { display: none !important; }
            .zen-mode .rpage, .zen-mode .rpage-main { width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; }

            /* ===== Force Fit-Width ===== */
            body.force-fit #app-root .rpage.rpage--pb-left { padding-left: 0 !important; }
            body.force-fit #app-root .rpage {
                --rpage-max-w: var(--manga-w) !important;
                max-width: var(--manga-w) !important;
                width: 100% !important; margin: 0 auto !important;
                display: flex !important; flex-direction: column !important; align-items: center !important;
            }
            body.force-fit #app-root .rpage-main,
            body.force-fit #app-root .rpage-swiper,
            body.force-fit #app-root .swiper-wrapper { width: 100% !important; max-width: 100% !important; }
            body.force-fit #app-root .swiper-slide {
                overflow-y: auto !important; overflow-x: hidden !important;
                height: 100vh !important; height: 100dvh !important; width: 100% !important;
                display: flex !important; justify-content: center !important; align-items: flex-start !important;
            }
            body.force-fit #app-root .rpage-view,
            body.force-fit #app-root .swiper-zoom-container,
            body.force-fit #app-root .rpage-zoom-container,
            body.force-fit #app-root .rpage-page {
                width: 100% !important; max-width: 100% !important;
                height: auto !important; min-height: unset !important;
                margin: 0 auto !important; align-items: flex-start !important; flex-shrink: 0 !important;
            }
            body.force-fit #app-root .rpage-page__img,
            body.force-fit #app-root canvas.rpage-page__img {
                width: 100% !important; max-width: 100% !important;
                height: auto !important; display: block !important;
                object-fit: contain !important; margin: 0 auto !important;
            }
            body.force-fit #app-root .swiper-slide::-webkit-scrollbar { width: 5px; }
            body.force-fit #app-root .swiper-slide::-webkit-scrollbar-thumb { background: var(--zen-accent); border-radius: 10px; }

            /* ===== Native Comix Popover Panel ===== */
            @keyframes zenPanelIn {
                from { opacity: 0; transform: translateX(8px) scale(0.985); }
                to { opacity: 1; transform: translateX(0) scale(1); }
            }
            #zen-settings-panel {
                position: fixed; z-index: 2147483644;
                width: 324px; max-height: min(580px, calc(100vh - 24px));
                display: none; flex-direction: column;
                background: var(--zen-surface);
                backdrop-filter: blur(18px) saturate(140%);
                border: 1px solid var(--zen-border); border-radius: 12px;
                color: var(--zen-text); box-shadow: 0 14px 40px rgba(0, 0, 0, 0.58);
                font-family: var(--zen-font); user-select: none; overflow: hidden;
                box-sizing: border-box;
            }
            #zen-settings-panel.open {
                display: flex; animation: zenPanelIn 0.14s cubic-bezier(0.2, 0, 0, 1) forwards;
            }
            .zen-panel-header {
                display: flex; align-items: center; justify-content: space-between; gap: 6px;
                padding: 10px 12px; border-bottom: 1px solid var(--zen-border);
                background: rgba(18, 21, 26, 0.65); flex-shrink: 0;
            }
            .zen-panel-title {
                font-size: 13px; font-weight: 600; color: var(--zen-text);
                display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
            }
            .zen-panel-title svg { color: var(--zen-accent); }
            .zen-tab-group {
                display: inline-flex; align-items: center; gap: 2px;
                background: rgba(255, 255, 255, 0.06); padding: 2px; border-radius: 8px;
            }
            .zen-tab-btn {
                border: none; background: transparent; color: var(--zen-text-dim);
                font-family: inherit; font-size: 11px; font-weight: 600;
                padding: 4px 9px; border-radius: 6px; cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease;
            }
            .zen-tab-btn:hover { color: var(--zen-text); }
            .zen-tab-btn.active { background: rgba(255, 255, 255, 0.14); color: #ffffff; }
            .zen-icon-btn {
                border: none; background: transparent; color: var(--zen-text-dim);
                width: 26px; height: 26px; border-radius: 6px; padding: 0; cursor: pointer;
                display: inline-flex; align-items: center; justify-content: center;
                transition: background 0.14s ease, color 0.14s ease;
            }
            .zen-icon-btn:hover { background: var(--zen-surface-hover); color: var(--zen-text); }

            .zen-panel-body {
                padding: 12px; overflow-y: auto; overscroll-behavior: contain;
                scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, 0.18) transparent;
            }
            .zen-panel-body::-webkit-scrollbar { width: 5px; }
            .zen-panel-body::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.18); border-radius: 999px; }
            .zen-tab-pane { display: none; }
            .zen-tab-pane.active { display: block; }

            .zen-quick-grid {
                display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px;
            }
            .zen-tile-btn {
                border: 1px solid var(--zen-border); background: rgba(255, 255, 255, 0.04);
                color: var(--zen-text); border-radius: 8px; padding: 7px 9px;
                font-family: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
                display: inline-flex; align-items: center; gap: 7px;
                transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
                white-space: nowrap;
            }
            .zen-tile-btn:hover { background: var(--zen-surface-hover); }
            .zen-tile-btn.active {
                background: var(--zen-accent-soft); border-color: var(--zen-accent-border); color: #e0f2fe;
            }
            .zen-tile-btn.active svg { color: var(--zen-accent); }

            .zen-card {
                background: rgba(255, 255, 255, 0.03); border: 1px solid var(--zen-border);
                border-radius: 9px; padding: 10px 11px; margin-bottom: 10px;
            }
            .zen-card:last-child { margin-bottom: 0; }
            .zen-card-head {
                display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;
            }
            .zen-card-title {
                display: inline-flex; align-items: center; gap: 6px;
                font-size: 11px; font-weight: 600; color: var(--zen-text-dim);
                text-transform: uppercase; letter-spacing: 0.4px;
            }
            .zen-card-hint { font-size: 10px; color: var(--zen-text-muted); }

            .zen-chip-row { display: flex; gap: 5px; margin-bottom: 9px; }
            .zen-chip {
                flex: 1; border: 1px solid var(--zen-border);
                background: rgba(255, 255, 255, 0.04); color: var(--zen-text-dim);
                border-radius: 7px; padding: 4px 2px; font-family: inherit;
                font-size: 11px; font-weight: 500; cursor: pointer; white-space: nowrap;
                transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
            }
            .zen-chip:hover { background: var(--zen-surface-hover); color: var(--zen-text); }
            .zen-chip.selected {
                background: var(--zen-accent-soft); border-color: var(--zen-accent-border);
                color: #e0f2fe; font-weight: 600;
            }

            .zen-stepper { display: flex; align-items: center; gap: 6px; }
            .zen-step-btn {
                width: 28px; height: 28px; border-radius: 7px;
                border: 1px solid var(--zen-border); background: rgba(255, 255, 255, 0.05);
                color: var(--zen-text); cursor: pointer;
                display: inline-flex; align-items: center; justify-content: center; padding: 0;
                transition: background 0.14s ease;
            }
            .zen-step-btn:hover { background: rgba(255, 255, 255, 0.14); }
            .zen-step-val {
                flex: 1; text-align: center; font-size: 12.5px; font-weight: 600;
                font-variant-numeric: tabular-nums; color: var(--zen-text);
            }

            .zen-slider-row { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; }
            .zen-slider-row:last-child { margin-bottom: 0; }
            .zen-slider-lbl {
                min-width: 72px; font-size: 11.5px; color: var(--zen-text-dim);
                display: inline-flex; align-items: center; gap: 5px;
            }
            .zen-slider-row input[type="range"] {
                flex: 1; -webkit-appearance: none; appearance: none;
                height: 4px; background: rgba(255, 255, 255, 0.14); border-radius: 999px; outline: none; cursor: pointer;
            }
            .zen-slider-row input[type="range"]::-webkit-slider-thumb {
                -webkit-appearance: none; width: 13px; height: 13px; border-radius: 50%;
                background: var(--zen-accent); cursor: pointer; box-shadow: 0 0 6px rgba(56, 189, 248, 0.45);
            }
            .zen-slider-row input[type="range"]::-moz-range-thumb {
                width: 13px; height: 13px; border-radius: 50%; border: none; background: var(--zen-accent); cursor: pointer;
            }
            .zen-slider-num {
                min-width: 36px; text-align: right; font-size: 11.5px; font-weight: 600;
                color: var(--zen-accent); font-variant-numeric: tabular-nums;
            }

            .zen-timer-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .zen-timer-readout {
                display: inline-flex; align-items: center; gap: 8px;
                font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
                font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums;
            }
            .zen-timer-readout.break { color: var(--zen-success); }
            .zen-timer-actions { display: inline-flex; align-items: center; gap: 5px; }

            .zen-toggle-row {
                display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 0;
            }
            .zen-toggle-label {
                display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--zen-text);
            }
            .zen-toggle-label svg { color: var(--zen-text-dim); }
            .zen-switch {
                position: relative; width: 34px; height: 18px; border-radius: 999px;
                border: none; padding: 0; cursor: pointer;
                background: rgba(255, 255, 255, 0.18); transition: background 0.16s ease; flex-shrink: 0;
            }
            .zen-switch::after {
                content: ''; position: absolute; top: 2px; left: 2px;
                width: 14px; height: 14px; border-radius: 50%;
                background: #cbd5e1; transition: transform 0.16s ease, background 0.16s ease;
            }
            .zen-switch[aria-checked="true"] { background: var(--zen-accent); }
            .zen-switch[aria-checked="true"]::after { transform: translateX(16px); background: #0f172a; }

            .zen-field { margin-top: 7px; margin-bottom: 6px; }
            .zen-field:last-child { margin-bottom: 0; }
            .zen-field-lbl { display: block; font-size: 11px; color: var(--zen-text-dim); margin-bottom: 4px; font-weight: 500; }
            .zen-input-row { display: flex; gap: 6px; align-items: center; }
            .zen-input, .zen-select {
                width: 100%; box-sizing: border-box;
                background: rgba(15, 18, 22, 0.72); border: 1px solid var(--zen-border);
                color: var(--zen-text); border-radius: 7px; padding: 6px 9px;
                font-size: 12px; font-family: inherit; outline: none; transition: border-color 0.14s ease;
            }
            .zen-input:focus, .zen-select:focus { border-color: var(--zen-accent); }
            .zen-color-input {
                width: 34px; height: 30px; padding: 2px; border-radius: 7px;
                border: 1px solid var(--zen-border); background: transparent; cursor: pointer; flex-shrink: 0;
            }
            .zen-sc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
            .zen-sc-item label { display: block; font-size: 10.5px; color: var(--zen-text-dim); margin-bottom: 3px; }

            .zen-panel-footer {
                padding: 7px 12px; border-top: 1px solid var(--zen-border);
                background: rgba(18, 21, 26, 0.55); font-size: 10.5px; color: var(--zen-text-muted);
                display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
            }

            /* ===== Boss Key Overlay ===== */
            #qol-boss-overlay {
                position: fixed; inset: 0; z-index: 2147483647; display: none;
                overflow: hidden;
            }
            #qol-boss-overlay.active { display: block; }
            #qol-boss-overlay .bk-excel-cell {
                border: 1px solid #e1dfdd; padding: 3px 7px; font-size: 12px;
                white-space: nowrap; height: 22px; box-sizing: border-box; cursor: cell;
                color: #201f1e; background: #ffffff;
            }
            #qol-boss-overlay .bk-excel-cell.bk-selected {
                outline: 2px solid #107c41; outline-offset: -2px; position: relative; z-index: 2;
                background: #f3faf6;
            }
            #qol-boss-overlay .bk-vsc-tab {
                display: inline-flex; align-items: center; gap: 6px; padding: 0 12px;
                height: 35px; font-size: 12px; border-right: 1px solid #252526;
                cursor: pointer; color: #969696; background: #181818; user-select: none;
            }
            #qol-boss-overlay .bk-vsc-tab.active {
                background: #1f1f1f; color: #ffffff; box-shadow: inset 0 1px 0 #0078d4;
            }
        `;
        document.head.appendChild(style);
    };

    // ==========================================
    // TOAST & OSD (PURE DOM + SVG)
    // ==========================================
    const showToast = (message, iconName = 'bolt', accentColor = '#38bdf8') => {
        if (!toast) return;
        clearNode(toast);

        const iconWrap = document.createElement('span');
        iconWrap.className = 'zen-toast-icon';
        iconWrap.style.color = accentColor;
        iconWrap.appendChild(createSvg(iconName, 15, 1.9));

        const textSpan = document.createElement('span');
        textSpan.textContent = message;

        toast.appendChild(iconWrap);
        toast.appendChild(textSpan);
        toast.classList.add('show');

        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            if (toast) toast.classList.remove('show');
        }, 2000);
    };

    const showOSD = (message, iconName = 'bolt', accentColor = '#38bdf8') => {
        if (!osdEl) return;
        clearNode(osdEl);

        const iconWrap = document.createElement('span');
        iconWrap.style.display = 'inline-flex';
        iconWrap.style.color = accentColor;
        iconWrap.appendChild(createSvg(iconName, 15, 1.9));

        const textSpan = document.createElement('span');
        textSpan.textContent = message;

        osdEl.appendChild(iconWrap);
        osdEl.appendChild(textSpan);
        osdEl.classList.add('visible');

        clearTimeout(osdTimeout);
        osdTimeout = setTimeout(() => {
            if (osdEl) osdEl.classList.remove('visible');
        }, 800);
    };

    // ==========================================
    // AUDIO ALERT
    // ==========================================
    const playAlertSound = (isBreakMode) => {
        if (!userConfig.timer.soundAlert) return;
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(isBreakMode ? 600 : 800, ctx.currentTime);
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            osc.start();
            osc.stop(ctx.currentTime + 0.3);
        } catch { }
    };

    // ==========================================
    // SCROLL HELPERS, AUTO NEXT CHAPTER & AUTO-RESUME
    // ==========================================
    const getScrollContainer = () => {
        const main = document.querySelector('.rpage-main');
        const rpage = document.querySelector('.rpage');
        if (main && main.scrollHeight > main.clientHeight) return main;
        if (rpage && rpage.scrollHeight > rpage.clientHeight) return rpage;
        return window;
    };

    const getScrollMetrics = () => {
        const container = getScrollContainer();
        const scrollY = container === window ? window.scrollY : container.scrollTop;
        const maxScroll = container === window
            ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
            : Math.max(0, container.scrollHeight - container.clientHeight);
        return { container, scrollY, maxScroll };
    };

    const cancelAutoNextCountdown = () => {
        if (autoNextTimer) {
            clearInterval(autoNextTimer);
            autoNextTimer = null;
        }
        bottomReachedSince = 0;
        if (autoNextBar) autoNextBar.classList.remove('active');
    };

    const triggerAutoNextCountdown = () => {
        if (autoNextTimer || !userConfig.scroll.autoNextChapter) return;
        autoNextCountdownSec = Math.round(clamp(userConfig.scroll.autoNextDelaySec, 1, 10, 3));

        const renderBanner = () => {
            if (!autoNextBar) return;
            const label = autoNextBar.querySelector('#zen-autonext-text');
            if (label) label.textContent = `Next chapter in ${autoNextCountdownSec}s...`;
        };

        renderBanner();
        if (autoNextBar) autoNextBar.classList.add('active');

        autoNextTimer = setInterval(() => {
            autoNextCountdownSec--;
            if (autoNextCountdownSec <= 0) {
                cancelAutoNextCountdown();
                stopAutoScroll(true);
                pendingAutoScrollResume = true;
                if (!navigateChapter('next')) {
                    pendingAutoScrollResume = false;
                    showToast('Reached latest chapter', 'check', '#22c55e');
                }
            } else {
                renderBanner();
            }
        }, 1000);
    };

    const stopAutoScroll = (silent = false) => {
        cancelAutoNextCountdown();
        if (autoScrollRaf !== null) {
            cancelAnimationFrame(autoScrollRaf);
            autoScrollRaf = null;
            lastScrollFrameTs = 0;
            scrollRemainder = 0;
            syncAllUI();
            if (!silent) showToast('Auto-scroll: OFF', 'stop', '#9aa4b2');
        }
    };

    const startAutoScroll = (silent = false) => {
        if (!isReaderActive || isBreak || autoScrollRaf !== null) return;
        lastScrollFrameTs = 0;
        scrollRemainder = 0;
        bottomReachedSince = 0;

        const step = (ts) => {
            if (autoScrollRaf === null) return;
            if (!isReaderActive || isBreak || isBossKeyActive) {
                stopAutoScroll(true);
                return;
            }
            if (
                document.hidden ||
                isPanelOpen ||
                (userConfig.scroll.smartPause && (Date.now() < smartPauseUntil || isCommentsPanelOpen()))
            ) {
                lastScrollFrameTs = 0;
                autoScrollRaf = requestAnimationFrame(step);
                return;
            }

            if (lastScrollFrameTs === 0) {
                lastScrollFrameTs = ts;
            } else {
                const dt = Math.min(64, ts - lastScrollFrameTs);
                lastScrollFrameTs = ts;
                scrollRemainder += scrollSpeed * (dt / 16.667);
                const px = Math.floor(scrollRemainder);
                if (px >= 1) {
                    scrollRemainder -= px;
                    const { container, scrollY, maxScroll } = getScrollMetrics();
                    if (maxScroll > 250 && scrollY >= maxScroll - 6) {
                        if (!bottomReachedSince) bottomReachedSince = Date.now();
                        if (Date.now() - bottomReachedSince > 450 && userConfig.scroll.autoNextChapter) {
                            triggerAutoNextCountdown();
                        }
                    } else {
                        bottomReachedSince = 0;
                        if (autoNextTimer) cancelAutoNextCountdown();
                        if (container === window) window.scrollBy(0, px);
                        else container.scrollTop += px;
                    }
                }
            }
            autoScrollRaf = requestAnimationFrame(step);
        };

        autoScrollRaf = requestAnimationFrame(step);
        syncAllUI();
        if (!silent) showToast(`Auto-scroll: ON (Speed ${scrollSpeed})`, 'play', '#38bdf8');
    };

    const toggleAutoScroll = () => {
        if (!isReaderActive || isBreak) return;
        if (autoScrollRaf !== null) stopAutoScroll();
        else startAutoScroll();
    };

    const changeScrollSpeed = (delta) => {
        const step = delta > 0
            ? (scrollSpeed < 5 ? 0.5 : 1)
            : (scrollSpeed <= 5 ? -0.5 : -1);
        const next = roundHalf(clamp(scrollSpeed + (Math.abs(delta) === 0.5 ? delta : step), 0.5, 20, scrollSpeed));
        scrollSpeed = next;
        userConfig.scroll.defaultSpeed = next;
        saveConfig();
        syncAllUI();
        showOSD(`Speed ${scrollSpeed}`, 'bolt', '#38bdf8');
    };

    // Auto-resume scroll position per chapter
    const scheduleSavePosition = () => {
        if (!userConfig.scroll.rememberPosition || !isReaderActive) return;
        if (savePosTimer) return;
        savePosTimer = setTimeout(() => {
            savePosTimer = null;
            const { scrollY, maxScroll } = getScrollMetrics();
            if (maxScroll < 300) return;
            const pct = scrollY / maxScroll;
            const map = loadPositions();
            map[window.location.pathname] = { pct: Math.round(pct * 1000) / 1000, y: Math.round(scrollY), ts: Date.now() };
            savePositions(map);
        }, 700);
    };

    const tryRestoreChapterPosition = () => {
        if (!userConfig.scroll.rememberPosition || !isReaderActive) return;
        const path = window.location.pathname;
        const saved = loadPositions()[path];
        if (!saved || saved.pct < 0.03 || saved.pct > 0.96) return;

        const attempt = (notify) => {
            if (userHasScrolledThisChapter || window.location.pathname !== path) return;
            const { container, maxScroll } = getScrollMetrics();
            if (maxScroll < 400) return;
            const targetY = Math.round(maxScroll * saved.pct);
            if (container === window) window.scrollTo({ top: targetY, behavior: 'auto' });
            else container.scrollTop = targetY;
            if (notify) {
                showToast(`Resumed reading at ${Math.round(saved.pct * 100)}%`, 'bookmark', '#38bdf8');
            }
        };

        setTimeout(() => attempt(true), 500);
        setTimeout(() => attempt(false), 1200);
    };

    // ==========================================
    // PAGE COUNTER & SCREENSHOT
    // ==========================================
    const getMangaPageElements = () => {
        const imgs = Array.from(document.querySelectorAll('.rpage-page__img, .rpage-page img, .rpage-page canvas')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 120 && r.height > 120;
        });
        return imgs;
    };

    const updatePageBadgeAndProgress = () => {
        if (!isReaderActive) return;
        const { scrollY, maxScroll } = getScrollMetrics();
        const pct = maxScroll > 0 ? Math.min(100, Math.max(0, (scrollY / maxScroll) * 100)) : 0;
        if (progressBar) progressBar.style.width = `${pct}%`;

        if (pageBadge) {
            if (!userConfig.display.showPageBadge) {
                pageBadge.classList.remove('visible');
                return;
            }
            const pages = getMangaPageElements();
            if (!pages.length) {
                pageBadge.classList.remove('visible');
                return;
            }
            const midY = window.innerHeight * 0.42;
            let bestIdx = 0;
            let bestDist = Infinity;
            for (let i = 0; i < pages.length; i++) {
                const r = pages[i].getBoundingClientRect();
                const cy = r.top + r.height / 2;
                const d = Math.abs(cy - midY);
                if (d < bestDist) {
                    bestDist = d;
                    bestIdx = i;
                }
            }
            pageBadge.textContent = `${bestIdx + 1} / ${pages.length}  ·  ${Math.round(pct)}%`;
            pageBadge.classList.add('visible');
        }
    };

    const captureCurrentMangaPage = async () => {
        const pages = getMangaPageElements();
        if (!pages.length) {
            showToast('No manga page found to capture', 'camera', '#ef4444');
            return;
        }
        const midY = window.innerHeight * 0.45;
        let target = pages[0];
        let bestIdx = 0;
        let bestDist = Infinity;
        pages.forEach((el, idx) => {
            const r = el.getBoundingClientRect();
            const d = Math.abs((r.top + r.height / 2) - midY);
            if (d < bestDist) {
                bestDist = d;
                target = el;
                bestIdx = idx;
            }
        });

        const slug = (document.title || 'comix')
            .replace(/[\\/:*?"<>|]+/g, '')
            .replace(/\s+/g, '_')
            .slice(0, 48);
        const filename = `${slug}_p${bestIdx + 1}.png`;

        const handleBlob = async (blob) => {
            let copied = false;
            try {
                if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
                    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
                    copied = true;
                }
            } catch {
                copied = false;
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);

            showToast(
                copied ? `Saved & copied page ${bestIdx + 1}` : `Saved page ${bestIdx + 1}`,
                'camera',
                '#38bdf8'
            );
        };

        try {
            if (target.tagName === 'CANVAS') {
                target.toBlob((blob) => {
                    if (blob) handleBlob(blob);
                    else showToast('Failed to export canvas', 'camera', '#ef4444');
                }, 'image/png');
                return;
            }

            if (target.tagName === 'IMG' && target.src) {
                try {
                    const res = await fetch(target.src, { mode: 'cors' });
                    if (res.ok) {
                        const rawBlob = await res.blob();
                        const bmp = await createImageBitmap(rawBlob);
                        const canvas = document.createElement('canvas');
                        canvas.width = bmp.width;
                        canvas.height = bmp.height;
                        canvas.getContext('2d').drawImage(bmp, 0, 0);
                        canvas.toBlob((pngBlob) => {
                            if (pngBlob) handleBlob(pngBlob);
                        }, 'image/png');
                        return;
                    }
                } catch { }

                // Fallback direct canvas draw if same-origin
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = target.naturalWidth || target.width;
                    canvas.height = target.naturalHeight || target.height;
                    canvas.getContext('2d').drawImage(target, 0, 0);
                    canvas.toBlob((blob) => {
                        if (blob) handleBlob(blob);
                        else window.open(target.src, '_blank', 'noopener');
                    }, 'image/png');
                    return;
                } catch {
                    window.open(target.src, '_blank', 'noopener');
                    showToast(`Opened original image for page ${bestIdx + 1} (CORS)`, 'camera', '#facc15');
                }
            }
        } catch {
            showToast('Failed to capture this page', 'camera', '#ef4444');
        }
    };

    // ==========================================
    // AUTO RETRY BROKEN IMAGES
    // ==========================================
    const reloadSingleImage = (img) => {
        if (!img || !img.src || img.src.startsWith('data:')) return false;
        const count = parseInt(img.dataset.zenRetry || '0', 10);
        if (count >= 3) return false;
        img.dataset.zenRetry = String(count + 1);
        try {
            const url = new URL(img.src, location.href);
            url.searchParams.set('_zretry', `${count + 1}_${Date.now()}`);
            img.src = url.toString();
            return true;
        } catch {
            return false;
        }
    };

    const retryBrokenImages = (manual = false) => {
        const imgs = document.querySelectorAll('.rpage-page__img, .rpage img');
        let retried = 0;
        for (const img of imgs) {
            if (img.tagName !== 'IMG') continue;
            if (img.complete && img.naturalWidth === 0 && img.src) {
                if (manual) img.dataset.zenRetry = '0';
                if (reloadSingleImage(img)) retried++;
            }
        }
        if (manual) {
            showToast(
                retried > 0 ? `Retrying ${retried} broken image(s)` : 'All images loaded properly',
                'imageRefresh',
                retried > 0 ? '#38bdf8' : '#22c55e'
            );
        }
    };

    // ==========================================
    // VISUAL FILTERS (NIGHT READING + PRESETS)
    // ==========================================
    const applyVisualFilters = () => {
        const { brightness, sepia, contrast = 1.0 } = userConfig.visual;
        const filterStr = `brightness(${brightness}) sepia(${sepia}) contrast(${contrast})`;
        const styleId = 'qol-visual-filter-style';
        let el = document.getElementById(styleId);
        if (!el) {
            el = document.createElement('style');
            el.id = styleId;
            document.head.appendChild(el);
        }
        visualFilterStyle = el;
        el.textContent = `
            .rpage-page__img,
            canvas.rpage-page__img {
                filter: ${filterStr} !important;
                transition: filter 0.2s ease;
            }
        `;
    };

    const applyNightPreset = (key) => {
        const p = NIGHT_PRESETS[key];
        if (!p) return;
        userConfig.visual.brightness = p.brightness;
        userConfig.visual.sepia = p.sepia;
        userConfig.visual.contrast = p.contrast;
        saveConfig();
        applyVisualFilters();
        syncAllUI();
        showToast(`Filter preset: ${p.label}`, key === 'normal' ? 'sun' : 'moon', '#38bdf8');
    };

    const applyAutoNightIfNeeded = () => {
        if (!userConfig.visual.autoNight) return;
        if (isInNightHours() && userConfig.visual.brightness >= 0.95) {
            const p = NIGHT_PRESETS.night;
            userConfig.visual.brightness = p.brightness;
            userConfig.visual.sepia = p.sepia;
            userConfig.visual.contrast = p.contrast;
            applyVisualFilters();
        }
    };

    // ==========================================
    // FORCE FIT-WIDTH
    // ==========================================
    const unlockScroll = (e) => {
        if (userConfig.display.forceWidth) e.stopPropagation();
    };

    const applyFitWidth = () => {
        const screenWidth = document.documentElement.clientWidth || window.innerWidth;
        const targetPx = Math.floor(screenWidth * (userConfig.display.fitScale / 100));
        document.documentElement.style.setProperty('--manga-w', targetPx + 'px');

        if (userConfig.display.forceWidth) {
            document.body.classList.add('force-fit');
            window.addEventListener('wheel', unlockScroll, { capture: true, passive: true });
            window.addEventListener('touchmove', unlockScroll, { capture: true, passive: true });
            const nativeRange = document.querySelector('.rpage-zoom__range');
            if (nativeRange) {
                nativeRange.setAttribute('max', '9999');
                nativeRange.value = targetPx;
            }
        } else {
            document.body.classList.remove('force-fit');
            window.removeEventListener('wheel', unlockScroll, { capture: true });
            window.removeEventListener('touchmove', unlockScroll, { capture: true });
        }
        setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    };

    const initFitWidthObserver = () => {
        if (fitWidthObserver) return;
        fitWidthObserver = new MutationObserver((mutations) => {
            if (!userConfig.display.forceWidth) return;
            for (const mutation of mutations) {
                if (mutation.attributeName === 'class' && mutation.target.classList) {
                    if (mutation.target.classList.contains('swiper-slide-active')) {
                        if (currentActiveSlide !== mutation.target) {
                            currentActiveSlide = mutation.target;
                            currentActiveSlide.scrollTop = 0;
                        }
                    }
                }
            }
        });
        fitWidthObserver.observe(document.body, {
            attributes: true, attributeFilter: ['class'], subtree: true
        });
    };

    // ==========================================
    // REALISTIC BOSS KEY CAMOUFLAGE + TAB SPOOFING
    // ==========================================
    const svgInline = (paths, size = 16, sw = 1.8) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;flex-shrink:0;">${paths}</svg>`;

    const makeFaviconDataUri = (bg, letter) =>
        `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${bg}"/><text x="16" y="22" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="18" font-weight="700" fill="#fff">${letter}</text></svg>`)}`;

    const BOSS_TAB_META = {
        vscode: {
            title: 'useMetricsQuery.ts - analytics-platform - Visual Studio Code',
            icon: makeFaviconDataUri('#007acc', 'V')
        },
        excel: {
            title: 'Q3_Operations_Forecast_2026.xlsx - Excel',
            icon: makeFaviconDataUri('#107c41', 'X')
        },
        word: {
            title: 'Q3_Architecture_Review_v2.4.docx - Word',
            icon: makeFaviconDataUri('#185abd', 'W')
        },
        blur: {
            title: 'typescript react abortcontroller retry pattern - Google Search',
            icon: makeFaviconDataUri('#4285f4', 'G')
        }
    };

    const applyTabSpoof = (preset) => {
        if (!userConfig.bossKey.spoofTab) return;
        const meta = BOSS_TAB_META[preset] || BOSS_TAB_META.vscode;
        savedDocTitle = document.title;
        document.title = meta.title;

        savedFavicons = Array.from(document.querySelectorAll('link[rel*="icon"]'));
        savedFavicons.forEach((link) => {
            link.dataset.zenOrigHref = link.getAttribute('href') || '';
            link.href = meta.icon;
        });
        if (!savedFavicons.length) {
            spoofedFaviconEl = document.createElement('link');
            spoofedFaviconEl.rel = 'icon';
            spoofedFaviconEl.href = meta.icon;
            document.head.appendChild(spoofedFaviconEl);
        }
    };

    const restoreTabSpoof = () => {
        if (savedDocTitle) {
            document.title = savedDocTitle;
            savedDocTitle = '';
        }
        savedFavicons.forEach((link) => {
            if (link.dataset.zenOrigHref) {
                link.href = link.dataset.zenOrigHref;
                delete link.dataset.zenOrigHref;
            }
        });
        savedFavicons = [];
        if (spoofedFaviconEl) {
            spoofedFaviconEl.remove();
            spoofedFaviconEl = null;
        }
    };

    const BOSS_PRESETS = {
        vscode: () => {
            const files = [
                { id: 'metrics', name: 'useMetricsQuery.ts', badge: 'TS', color: '#3178c6', git: 'M', active: true },
                { id: 'chart', name: 'RevenueChart.tsx', badge: 'TX', color: '#38bdf8', git: '' },
                { id: 'client', name: 'apiClient.ts', badge: 'TS', color: '#3178c6', git: 'M' },
                { id: 'types', name: 'metrics.types.ts', badge: 'TS', color: '#3178c6', git: '' }
            ];

            const codeLines = [
                `<span style="color:#c586c0;">import</span> <span style="color:#d4d4d4;">{</span> <span style="color:#9cdcfe;">useCallback</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">useEffect</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">useRef</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">useState</span> <span style="color:#d4d4d4;">}</span> <span style="color:#c586c0;">from</span> <span style="color:#ce9178;">'react'</span><span style="color:#d4d4d4;">;</span>`,
                `<span style="color:#c586c0;">import</span> <span style="color:#d4d4d4;">{</span> <span style="color:#9cdcfe;">apiClient</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">isRetryableError</span> <span style="color:#d4d4d4;">}</span> <span style="color:#c586c0;">from</span> <span style="color:#ce9178;">'../services/apiClient'</span><span style="color:#d4d4d4;">;</span>`,
                `<span style="color:#c586c0;">import type</span> <span style="color:#d4d4d4;">{</span> <span style="color:#4ec9b0;">MetricsFilter</span><span style="color:#d4d4d4;">,</span> <span style="color:#4ec9b0;">MetricsSeries</span><span style="color:#d4d4d4;">,</span> <span style="color:#4ec9b0;">QueryResult</span> <span style="color:#d4d4d4;">}</span> <span style="color:#c586c0;">from</span> <span style="color:#ce9178;">'../types/metrics.types'</span><span style="color:#d4d4d4;">;</span>`,
                ``,
                `<span style="color:#c586c0;">const</span> <span style="color:#4fc1ff;">MAX_RETRIES</span> <span style="color:#d4d4d4;">=</span> <span style="color:#b5cea8;">3</span><span style="color:#d4d4d4;">;</span>`,
                `<span style="color:#c586c0;">const</span> <span style="color:#4fc1ff;">BASE_BACKOFF_MS</span> <span style="color:#d4d4d4;">=</span> <span style="color:#b5cea8;">350</span><span style="color:#d4d4d4;">;</span>`,
                `<span style="color:#c586c0;">const</span> <span style="color:#4fc1ff;">CACHE_TTL_MS</span> <span style="color:#d4d4d4;">=</span> <span style="color:#b5cea8;">60_000</span><span style="color:#d4d4d4;">;</span>`,
                ``,
                `<span style="color:#c586c0;">interface</span> <span style="color:#4ec9b0;">CacheEntry</span> <span style="color:#d4d4d4;">{</span>`,
                `  <span style="color:#9cdcfe;">payload</span><span style="color:#d4d4d4;">:</span> <span style="color:#4ec9b0;">MetricsSeries</span><span style="color:#d4d4d4;">[];</span>`,
                `  <span style="color:#9cdcfe;">fetchedAt</span><span style="color:#d4d4d4;">:</span> <span style="color:#4ec9b0;">number</span><span style="color:#d4d4d4;">;</span>`,
                `<span style="color:#d4d4d4;">}</span>`,
                ``,
                `<span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">memoryCache</span> <span style="color:#d4d4d4;">=</span> <span style="color:#c586c0;">new</span> <span style="color:#4ec9b0;">Map</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">string</span><span style="color:#d4d4d4;">,</span> <span style="color:#4ec9b0;">CacheEntry</span><span style="color:#d4d4d4;">&gt;();</span>`,
                ``,
                `<span style="color:#6a9955;">/** Normalizes filter parameters into a stable cache key. */</span>`,
                `<span style="color:#c586c0;">function</span> <span style="color:#dcdcaa;">buildCacheKey</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">:</span> <span style="color:#4ec9b0;">MetricsFilter</span><span style="color:#d4d4d4;">):</span> <span style="color:#4ec9b0;">string</span> <span style="color:#d4d4d4;">{</span>`,
                `  <span style="color:#c586c0;">return</span> <span style="color:#d4d4d4;">[</span><span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">region</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">granularity</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">from</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">to</span><span style="color:#d4d4d4;">].</span><span style="color:#dcdcaa;">join</span><span style="color:#d4d4d4;">(</span><span style="color:#ce9178;">':'</span><span style="color:#d4d4d4;">);</span>`,
                `<span style="color:#d4d4d4;">}</span>`,
                ``,
                `<span style="color:#c586c0;">export function</span> <span style="color:#dcdcaa;">useMetricsQuery</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">:</span> <span style="color:#4ec9b0;">MetricsFilter</span><span style="color:#d4d4d4;">):</span> <span style="color:#4ec9b0;">QueryResult</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">MetricsSeries</span><span style="color:#d4d4d4;">[]&gt; {</span>`,
                `  <span style="color:#c586c0;">const</span> <span style="color:#d4d4d4;">[</span><span style="color:#9cdcfe;">data</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">setData</span><span style="color:#d4d4d4;">] =</span> <span style="color:#dcdcaa;">useState</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">MetricsSeries</span><span style="color:#d4d4d4;">[]&gt;([]);</span>`,
                `  <span style="color:#c586c0;">const</span> <span style="color:#d4d4d4;">[</span><span style="color:#9cdcfe;">loading</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">setLoading</span><span style="color:#d4d4d4;">] =</span> <span style="color:#dcdcaa;">useState</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">boolean</span><span style="color:#d4d4d4;">&gt;(</span><span style="color:#569cd6;">true</span><span style="color:#d4d4d4;">);</span>`,
                `  <span style="color:#c586c0;">const</span> <span style="color:#d4d4d4;">[</span><span style="color:#9cdcfe;">error</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">setError</span><span style="color:#d4d4d4;">] =</span> <span style="color:#dcdcaa;">useState</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">Error</span> <span style="color:#d4d4d4;">|</span> <span style="color:#4ec9b0;">null</span><span style="color:#d4d4d4;">&gt;(</span><span style="color:#569cd6;">null</span><span style="color:#d4d4d4;">);</span>`,
                `  <span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">abortRef</span> <span style="color:#d4d4d4;">=</span> <span style="color:#dcdcaa;">useRef</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">AbortController</span> <span style="color:#d4d4d4;">|</span> <span style="color:#4ec9b0;">null</span><span style="color:#d4d4d4;">&gt;(</span><span style="color:#569cd6;">null</span><span style="color:#d4d4d4;">);</span>`,
                ``,
                `  <span style="color:#c586c0;">const</span> <span style="color:#dcdcaa;">execute</span> <span style="color:#d4d4d4;">=</span> <span style="color:#dcdcaa;">useCallback</span><span style="color:#d4d4d4;">(</span><span style="color:#c586c0;">async</span> <span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">forceRefresh</span> <span style="color:#d4d4d4;">=</span> <span style="color:#569cd6;">false</span><span style="color:#d4d4d4;">)</span> <span style="color:#c586c0;">=&gt;</span> <span style="color:#d4d4d4;">{</span>`,
                `    <span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">key</span> <span style="color:#d4d4d4;">=</span> <span style="color:#dcdcaa;">buildCacheKey</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">);</span>`,
                `    <span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">cached</span> <span style="color:#d4d4d4;">=</span> <span style="color:#9cdcfe;">memoryCache</span><span style="color:#d4d4d4;">.</span><span style="color:#dcdcaa;">get</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">key</span><span style="color:#d4d4d4;">);</span>`,
                `    <span style="color:#c586c0;">if</span> <span style="color:#d4d4d4;">(!</span><span style="color:#9cdcfe;">forceRefresh</span> <span style="color:#d4d4d4;">&amp;&amp;</span> <span style="color:#9cdcfe;">cached</span> <span style="color:#d4d4d4;">&amp;&amp;</span> <span style="color:#4ec9b0;">Date</span><span style="color:#d4d4d4;">.</span><span style="color:#dcdcaa;">now</span><span style="color:#d4d4d4;">() -</span> <span style="color:#9cdcfe;">cached</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">fetchedAt</span> <span style="color:#d4d4d4;">&lt;</span> <span style="color:#4fc1ff;">CACHE_TTL_MS</span><span style="color:#d4d4d4;">) {</span>`,
                `      <span style="color:#dcdcaa;">setData</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">cached</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">payload</span><span style="color:#d4d4d4;">);</span>`,
                `      <span style="color:#dcdcaa;">setLoading</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">false</span><span style="color:#d4d4d4;">);</span>`,
                `      <span style="color:#c586c0;">return</span><span style="color:#d4d4d4;">;</span>`,
                `    <span style="color:#d4d4d4;">}</span>`,
                ``,
                `    <span style="color:#9cdcfe;">abortRef</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">current</span><span style="color:#d4d4d4;">?.</span><span style="color:#dcdcaa;">abort</span><span style="color:#d4d4d4;">();</span>`,
                `    <span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">controller</span> <span style="color:#d4d4d4;">=</span> <span style="color:#c586c0;">new</span> <span style="color:#4ec9b0;">AbortController</span><span style="color:#d4d4d4;">();</span>`,
                `    <span style="color:#9cdcfe;">abortRef</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">current</span> <span style="color:#d4d4d4;">=</span> <span style="color:#9cdcfe;">controller</span><span style="color:#d4d4d4;">;</span>`,
                `    <span style="color:#dcdcaa;">setLoading</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">true</span><span style="color:#d4d4d4;">);</span>`,
                `    <span style="color:#dcdcaa;">setError</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">null</span><span style="color:#d4d4d4;">);</span>`,
                ``,
                `    <span style="color:#c586c0;">for</span> <span style="color:#d4d4d4;">(</span><span style="color:#c586c0;">let</span> <span style="color:#9cdcfe;">attempt</span> <span style="color:#d4d4d4;">=</span> <span style="color:#b5cea8;">0</span><span style="color:#d4d4d4;">;</span> <span style="color:#9cdcfe;">attempt</span> <span style="color:#d4d4d4;">&lt;=</span> <span style="color:#4fc1ff;">MAX_RETRIES</span><span style="color:#d4d4d4;">;</span> <span style="color:#9cdcfe;">attempt</span><span style="color:#d4d4d4;">++) {</span>`,
                `      <span style="color:#c586c0;">try</span> <span style="color:#d4d4d4;">{</span>`,
                `        <span style="color:#c586c0;">const</span> <span style="color:#9cdcfe;">res</span> <span style="color:#d4d4d4;">=</span> <span style="color:#c586c0;">await</span> <span style="color:#9cdcfe;">apiClient</span><span style="color:#d4d4d4;">.</span><span style="color:#dcdcaa;">get</span><span style="color:#d4d4d4;">&lt;</span><span style="color:#4ec9b0;">MetricsSeries</span><span style="color:#d4d4d4;">[]&gt;(</span><span style="color:#ce9178;">'/v2/metrics/series'</span><span style="color:#d4d4d4;">, {</span>`,
                `          <span style="color:#9cdcfe;">params</span><span style="color:#d4d4d4;">:</span> <span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">,</span>`,
                `          <span style="color:#9cdcfe;">signal</span><span style="color:#d4d4d4;">:</span> <span style="color:#9cdcfe;">controller</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">signal</span>`,
                `        <span style="color:#d4d4d4;">});</span>`,
                `        <span style="color:#9cdcfe;">memoryCache</span><span style="color:#d4d4d4;">.</span><span style="color:#dcdcaa;">set</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">key</span><span style="color:#d4d4d4;">, {</span> <span style="color:#9cdcfe;">payload</span><span style="color:#d4d4d4;">:</span> <span style="color:#9cdcfe;">res</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">data</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">fetchedAt</span><span style="color:#d4d4d4;">:</span> <span style="color:#4ec9b0;">Date</span><span style="color:#d4d4d4;">.</span><span style="color:#dcdcaa;">now</span><span style="color:#d4d4d4;">() });</span>`,
                `        <span style="color:#dcdcaa;">setData</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">res</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">data</span><span style="color:#d4d4d4;">);</span>`,
                `        <span style="color:#dcdcaa;">setLoading</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">false</span><span style="color:#d4d4d4;">);</span>`,
                `        <span style="color:#c586c0;">return</span><span style="color:#d4d4d4;">;</span>`,
                `      <span style="color:#d4d4d4;">}</span> <span style="color:#c586c0;">catch</span> <span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">err</span><span style="color:#d4d4d4;">) {</span>`,
                `        <span style="color:#c586c0;">if</span> <span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">controller</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">signal</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">aborted</span><span style="color:#d4d4d4;">)</span> <span style="color:#c586c0;">return</span><span style="color:#d4d4d4;">;</span>`,
                `        <span style="color:#c586c0;">if</span> <span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">attempt</span> <span style="color:#d4d4d4;">===</span> <span style="color:#4fc1ff;">MAX_RETRIES</span> <span style="color:#d4d4d4;">|| !</span><span style="color:#dcdcaa;">isRetryableError</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">err</span><span style="color:#d4d4d4;">)) {</span>`,
                `          <span style="color:#dcdcaa;">setError</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">err</span> <span style="color:#c586c0;">as</span> <span style="color:#4ec9b0;">Error</span><span style="color:#d4d4d4;">);</span>`,
                `          <span style="color:#dcdcaa;">setLoading</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">false</span><span style="color:#d4d4d4;">);</span>`,
                `          <span style="color:#c586c0;">return</span><span style="color:#d4d4d4;">;</span>`,
                `        <span style="color:#d4d4d4;">}</span>`,
                `        <span style="color:#c586c0;">await new</span> <span style="color:#4ec9b0;">Promise</span><span style="color:#d4d4d4;">((</span><span style="color:#9cdcfe;">r</span><span style="color:#d4d4d4;">)</span> <span style="color:#c586c0;">=&gt;</span> <span style="color:#dcdcaa;">setTimeout</span><span style="color:#d4d4d4;">(</span><span style="color:#9cdcfe;">r</span><span style="color:#d4d4d4;">,</span> <span style="color:#4fc1ff;">BASE_BACKOFF_MS</span> <span style="color:#d4d4d4;">*</span> <span style="color:#b5cea8;">2</span> <span style="color:#d4d4d4;">**</span> <span style="color:#9cdcfe;">attempt</span><span style="color:#d4d4d4;">));</span>`,
                `      <span style="color:#d4d4d4;">}</span>`,
                `    <span style="color:#d4d4d4;">}</span>`,
                `  <span style="color:#d4d4d4;">}, [</span><span style="color:#9cdcfe;">filter</span><span style="color:#d4d4d4;">]);</span>`,
                ``,
                `  <span style="color:#dcdcaa;">useEffect</span><span style="color:#d4d4d4;">(()</span> <span style="color:#c586c0;">=&gt;</span> <span style="color:#d4d4d4;">{</span>`,
                `    <span style="color:#dcdcaa;">execute</span><span style="color:#d4d4d4;">();</span>`,
                `    <span style="color:#c586c0;">return</span> <span style="color:#d4d4d4;">()</span> <span style="color:#c586c0;">=&gt;</span> <span style="color:#9cdcfe;">abortRef</span><span style="color:#d4d4d4;">.</span><span style="color:#9cdcfe;">current</span><span style="color:#d4d4d4;">?.</span><span style="color:#dcdcaa;">abort</span><span style="color:#d4d4d4;">();</span>`,
                `  <span style="color:#d4d4d4;">}, [</span><span style="color:#dcdcaa;">execute</span><span style="color:#d4d4d4;">]);</span>`,
                ``,
                `  <span style="color:#c586c0;">return</span> <span style="color:#d4d4d4;">{</span> <span style="color:#9cdcfe;">data</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">loading</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">error</span><span style="color:#d4d4d4;">,</span> <span style="color:#9cdcfe;">refetch</span><span style="color:#d4d4d4;">: ()</span> <span style="color:#c586c0;">=&gt;</span> <span style="color:#dcdcaa;">execute</span><span style="color:#d4d4d4;">(</span><span style="color:#569cd6;">true</span><span style="color:#d4d4d4;">) };</span>`,
                `<span style="color:#d4d4d4;">}</span>`
            ];

            const tree = [
                { name: 'src', dir: true, indent: 0, open: true },
                { name: 'components', dir: true, indent: 1, open: true },
                { name: 'RevenueChart.tsx', badge: 'TX', color: '#38bdf8', indent: 2 },
                { name: 'FilterToolbar.tsx', badge: 'TX', color: '#38bdf8', indent: 2 },
                { name: 'KpiSummaryGrid.tsx', badge: 'TX', color: '#38bdf8', indent: 2 },
                { name: 'hooks', dir: true, indent: 1, open: true },
                { name: 'useMetricsQuery.ts', badge: 'TS', color: '#3178c6', indent: 2, active: true, git: 'M' },
                { name: 'useDebouncedValue.ts', badge: 'TS', color: '#3178c6', indent: 2 },
                { name: 'services', dir: true, indent: 1, open: true },
                { name: 'apiClient.ts', badge: 'TS', color: '#3178c6', indent: 2, git: 'M' },
                { name: 'authSession.ts', badge: 'TS', color: '#3178c6', indent: 2 },
                { name: 'types', dir: true, indent: 1, open: false },
                { name: 'tests', dir: true, indent: 0, open: true },
                { name: 'metrics.test.ts', badge: 'TS', color: '#22c55e', indent: 1, git: 'U' },
                { name: 'package.json', badge: '{}', color: '#facc15', indent: 0 },
                { name: 'tsconfig.json', badge: '{}', color: '#facc15', indent: 0 },
                { name: 'vite.config.ts', badge: 'TS', color: '#3178c6', indent: 0 }
            ];

            const chevDown = svgInline('<polyline points="6 9 12 15 18 9"/>', 12);
            const chevRight = svgInline('<polyline points="9 18 15 12 9 6"/>', 12);
            const actExplorer = svgInline('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><polyline points="14 2 14 8 20 8"/>', 21, 1.5);
            const actSearch = svgInline('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>', 20, 1.5);
            const actGit = svgInline('<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 9v6a3 3 0 0 0 3 3h6"/>', 20, 1.5);
            const actDebug = svgInline('<polygon points="5 3 19 12 5 21 5 3"/>', 19, 1.5);
            const actExt = svgInline('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>', 19, 1.5);

            const renderedLines = codeLines.map((line, i) => {
                const isActive = i === 29;
                return `<div style="display:flex;background:${isActive ? 'rgba(255,255,255,0.04)' : 'transparent'};border-left:2px solid ${isActive ? '#0078d4' : 'transparent'};padding-right:16px;"><span style="width:46px;text-align:right;padding-right:18px;color:${isActive ? '#c6c6c6' : '#6e7681'};user-select:none;flex-shrink:0;">${i + 1}</span><span style="white-space:pre;">${line || ' '}</span></div>`;
            }).join('');

            const minimapBars = codeLines.map((l, idx) => {
                const len = Math.min(52, Math.max(8, (l.replace(/<[^>]+>/g, '').length) * 0.72));
                const col = idx % 7 === 0 ? '#569cd6' : idx % 5 === 0 ? '#ce9178' : '#7a7a7a';
                return `<div style="height:2px;margin:2px 0;width:${len}px;background:${col};opacity:0.45;"></div>`;
            }).join('');

            const winControls = `<div style="display:flex;align-items:center;height:100%;margin-left:8px;color:#cccccc;">
                <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="12" x2="18" y2="12"/>', 12, 1.6)}</span>
                <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<rect x="6" y="6" width="12" height="12" rx="1"/>', 11, 1.6)}</span>
                <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 12, 1.6)}</span>
            </div>`;

            return `
                <div style="width:100vw;height:100vh;background:#1f1f1f;color:#cccccc;font-family:'Segoe UI',system-ui,sans-serif;display:flex;flex-direction:column;font-size:12px;">
                    <div style="height:34px;background:#181818;border-bottom:1px solid #2b2b2b;display:flex;align-items:center;padding:0 0 0 12px;gap:14px;flex-shrink:0;">
                        <span style="color:#0078d4;font-weight:700;">VS</span>
                        <div style="display:flex;gap:12px;color:#cccccc;font-size:12px;">
                            <span>File</span><span>Edit</span><span>Selection</span><span>View</span><span>Go</span><span>Run</span><span>Terminal</span><span>Help</span>
                        </div>
                        <div style="margin:0 auto;background:#252526;border:1px solid #3c3c3c;border-radius:6px;padding:3px 90px;color:#9d9d9d;font-size:11.5px;">analytics-platform</div>
                        ${winControls}
                    </div>
                    <div style="flex:1;display:flex;min-height:0;">
                        <div style="width:48px;background:#181818;border-right:1px solid #2b2b2b;display:flex;flex-direction:column;align-items:center;padding:8px 0;gap:18px;flex-shrink:0;">
                            <div style="width:100%;display:flex;justify-content:center;color:#ffffff;border-left:2px solid #0078d4;padding:4px 0;">${actExplorer}</div>
                            <div style="color:#858585;">${actSearch}</div>
                            <div style="color:#858585;position:relative;">${actGit}<span style="position:absolute;right:-5px;bottom:-4px;background:#0078d4;color:#fff;font-size:9px;font-weight:700;padding:0 4px;border-radius:999px;">3</span></div>
                            <div style="color:#858585;">${actDebug}</div>
                            <div style="color:#858585;">${actExt}</div>
                        </div>
                        <div style="width:236px;background:#181818;border-right:1px solid #2b2b2b;display:flex;flex-direction:column;flex-shrink:0;">
                            <div style="padding:9px 14px;font-size:11px;letter-spacing:0.6px;color:#bbbbbb;text-transform:uppercase;">Explorer</div>
                            <div style="padding:4px 10px;font-size:11px;font-weight:700;color:#cccccc;display:flex;align-items:center;gap:4px;">${chevDown}<span>ANALYTICS-PLATFORM</span></div>
                            <div style="flex:1;overflow-y:auto;padding:2px 0;">
                                ${tree.map((n) => `
                                    <div style="display:flex;align-items:center;gap:6px;padding:3px 10px 3px ${12 + n.indent * 14}px;background:${n.active ? '#2a2d2e' : 'transparent'};color:${n.git === 'M' ? '#e2c08d' : n.git === 'U' ? '#73c991' : '#cccccc'};cursor:pointer;">
                                        ${n.dir ? `<span style="color:#858585;">${n.open ? chevDown : chevRight}</span>` : `<span style="font-size:9px;font-weight:700;color:${n.color};width:14px;text-align:center;">${n.badge}</span>`}
                                        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${n.name}</span>
                                        ${n.git ? `<span style="font-size:10px;font-weight:700;">${n.git}</span>` : ''}
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                        <div style="flex:1;display:flex;flex-direction:column;min-width:0;background:#1f1f1f;">
                            <div style="height:35px;background:#181818;border-bottom:1px solid #2b2b2b;display:flex;align-items:center;overflow:hidden;">
                                ${files.map((f) => `<div class="bk-vsc-tab ${f.active ? 'active' : ''}"><span style="font-size:9.5px;font-weight:700;color:${f.color};">${f.badge}</span><span>${f.name}</span>${f.git ? '<span style="color:#e2c08d;font-size:10px;">M</span>' : ''}</div>`).join('')}
                            </div>
                            <div style="height:22px;padding:0 16px;display:flex;align-items:center;gap:6px;font-size:11.5px;color:#9d9d9d;background:#1f1f1f;">
                                <span>src</span><span>&rsaquo;</span><span>hooks</span><span>&rsaquo;</span><span style="color:#cccccc;">useMetricsQuery.ts</span><span>&rsaquo;</span><span style="color:#dcdcaa;">useMetricsQuery</span>
                            </div>
                            <div style="flex:1;display:flex;min-height:0;overflow:hidden;">
                                <div style="flex:1;overflow:auto;font-family:'Cascadia Code','Fira Code',Consolas,monospace;font-size:13px;line-height:20px;padding:6px 0;">
                                    ${renderedLines}
                                </div>
                                <div style="width:74px;background:#1f1f1f;border-left:1px solid #2b2b2b;padding:8px 8px;overflow:hidden;flex-shrink:0;">
                                    ${minimapBars}
                                </div>
                            </div>
                            <div style="height:164px;background:#181818;border-top:1px solid #2b2b2b;display:flex;flex-direction:column;flex-shrink:0;">
                                <div style="display:flex;align-items:center;gap:18px;padding:6px 14px;font-size:11px;color:#858585;border-bottom:1px solid #252526;">
                                    <span>PROBLEMS <span style="background:#333;padding:0 5px;border-radius:99px;color:#ccc;">0</span></span>
                                    <span>OUTPUT</span>
                                    <span>DEBUG CONSOLE</span>
                                    <span style="color:#ffffff;border-bottom:1px solid #0078d4;padding-bottom:4px;">TERMINAL</span>
                                    <span>PORTS</span>
                                    <span style="margin-left:auto;color:#9d9d9d;">pwsh</span>
                                </div>
                                <div style="flex:1;padding:8px 14px;font-family:'Cascadia Code',Consolas,monospace;font-size:12px;line-height:1.55;color:#cccccc;overflow:auto;">
                                    <div style="color:#858585;">PS D:\\workspace\\analytics-platform&gt; <span style="color:#dcdcaa;">npm test -- --run</span></div>
                                    <div style="color:#38bdf8;"> RUN  <span style="color:#9d9d9d;">v2.1.8 D:/workspace/analytics-platform</span></div>
                                    <div><span style="color:#4ade80;"> &#10003;</span> tests/metrics.test.ts <span style="color:#858585;">(14 tests) 182ms</span></div>
                                    <div><span style="color:#4ade80;"> &#10003;</span> tests/apiClient.test.ts <span style="color:#858585;">(9 tests) 94ms</span></div>
                                    <div><span style="color:#4ade80;"> &#10003;</span> tests/revenueChart.test.tsx <span style="color:#858585;">(6 tests) 241ms</span></div>
                                    <div style="margin-top:4px;"><span style="color:#9d9d9d;"> Test Files</span>  <span style="color:#4ade80;font-weight:700;">3 passed</span> <span style="color:#858585;">(3)</span> &nbsp; <span style="color:#9d9d9d;">Tests</span>  <span style="color:#4ade80;font-weight:700;">29 passed</span> <span style="color:#858585;">(29)</span></div>
                                    <div>PS D:\\workspace\\analytics-platform&gt; <span style="display:inline-block;width:7px;height:13px;background:#cccccc;vertical-align:middle;"></span></div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div style="height:22px;background:#181818;border-top:1px solid #2b2b2b;display:flex;align-items:center;font-size:11px;color:#cccccc;flex-shrink:0;">
                        <div style="background:#0078d4;color:#ffffff;padding:0 10px;height:100%;display:flex;align-items:center;font-weight:600;">main*</div>
                        <div style="padding:0 12px;color:#9d9d9d;">0 errors  0 warnings</div>
                        <div style="margin-left:auto;display:flex;gap:14px;padding:0 12px;color:#9d9d9d;">
                            <span>Ln 30, Col 41</span><span>Spaces: 2</span><span>UTF-8</span><span>CRLF</span><span>TypeScript React</span><span>Prettier</span>
                        </div>
                    </div>
                </div>`;
        },

        excel: () => {
            const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'];
            const rowsData = [
                ['Department / Region', 'Q1 Actual', 'Q2 Actual', 'Q3 Forecast', 'Operating Cost', 'Net Margin', 'YoY %', 'Owner', 'Status', 'Last Sync'],
                ['APAC Enterprise', '$412,800', '$448,200', '$495,000', '$268,400', '$226,600', '+14.2%', 'M. Chen', 'Approved', '2026-10-18'],
                ['North America Core', '$685,400', '$712,900', '$760,000', '$421,500', '$338,500', '+11.8%', 'J. Miller', 'Approved', '2026-10-19'],
                ['EMEA Commercial', '$324,100', '$339,500', '$362,000', '$214,200', '$147,800', '+8.6%', 'L. Weber', 'In Review', '2026-10-19'],
                ['LATAM Growth', '$148,900', '$164,200', '$188,500', '$119,600', '$68,900', '+19.4%', 'C. Silva', 'Approved', '2026-10-17'],
                ['Cloud Platform SaaS', '$529,000', '$584,600', '$642,000', '$312,000', '$330,000', '+21.3%', 'S. Patel', 'Approved', '2026-10-20'],
                ['Managed Services', '$218,500', '$224,800', '$231,000', '$158,900', '$72,100', '+4.9%', 'D. Nguyen', 'Pending', '2026-10-16'],
                ['Enterprise Licensing', '$194,200', '$201,400', '$215,000', '$84,200', '$130,800', '+9.7%', 'K. Sato', 'Approved', '2026-10-18'],
                ['Partner Channel', '$162,700', '$179,100', '$196,400', '$112,800', '$83,600', '+13.1%', 'R. Brooks', 'In Review', '2026-10-20'],
                ['R&D Infrastructure', '$0', '$0', '$0', '$194,500', '-$194,500', '-2.4%', 'T. Tran', 'Budget OK', '2026-10-15'],
                ['Security & Compliance', '$0', '$0', '$0', '$86,300', '-$86,300', '+1.2%', 'E. Park', 'Budget OK', '2026-10-15'],
                ['Total Consolidated', '$2,675,600', '$2,854,700', '$3,089,900', '$1,972,400', '$1,117,500', '+12.8%', 'Finance', 'Verified', '2026-10-20']
            ];

            const totalRows = 38;
            let thead = `<tr><th style="width:36px;background:#f3f2f1;border:1px solid #d2d0ce;color:#605e5c;font-size:11px;"></th>`;
            cols.forEach((c) => {
                thead += `<th style="background:#f3f2f1;border:1px solid #d2d0ce;color:#323130;font-weight:500;font-size:11.5px;min-width:${c === 'A' ? 168 : 96}px;padding:3px 6px;">${c}</th>`;
            });
            thead += '</tr>';

            let tbody = '';
            for (let r = 0; r < totalRows; r++) {
                const rowVals = rowsData[r] || [];
                const isHdr = r === 0;
                const isTotal = r === rowsData.length - 1;
                tbody += `<tr><td style="background:#f3f2f1;border:1px solid #d2d0ce;color:#605e5c;text-align:center;font-size:11px;user-select:none;">${r + 1}</td>`;
                for (let c = 0; c < cols.length; c++) {
                    const val = rowVals[c] || '';
                    const isNum = /^[-+$]/.test(val);
                    const cellId = `${cols[c]}${r + 1}`;
                    const formula = isTotal && isNum
                        ? `=SUM(${cols[c]}2:${cols[c]}11)`
                        : (c === 5 && r >= 1 && r <= 10 ? `=D${r + 1}-E${r + 1}` : val);
                    const selectedClass = cellId === 'F6' ? ' bk-selected' : '';
                    let extraStyle = '';
                    if (isHdr) extraStyle = 'background:#e8f3ec;font-weight:700;color:#107c41;border-bottom:2px solid #107c41;';
                    else if (isTotal) extraStyle = 'background:#f8f9fa;font-weight:700;border-top:1.5px solid #323130;border-bottom:3px double #323130;';
                    if (isNum) extraStyle += 'text-align:right;font-variant-numeric:tabular-nums;';
                    if (val === 'Approved' || val === 'Verified') extraStyle += 'color:#107c41;font-weight:600;';
                    else if (val === 'In Review' || val === 'Pending') extraStyle += 'color:#b45309;font-weight:600;';

                    tbody += `<td class="bk-excel-cell${selectedClass}" data-cell="${cellId}" data-formula="${formula}" style="${extraStyle}">${val}</td>`;
                }
                tbody += '</tr>';
            }

            return `
                <div style="width:100vw;height:100vh;background:#ffffff;color:#201f1e;font-family:'Segoe UI',Calibri,Arial,sans-serif;display:flex;flex-direction:column;">
                    <div style="height:40px;background:#107c41;color:#fff;display:flex;align-items:center;padding:0 0 0 14px;gap:14px;flex-shrink:0;">
                        <span style="font-weight:700;font-size:15px;">Excel</span>
                        <span style="font-size:12px;opacity:0.9;">Q3_Operations_Forecast_2026.xlsx</span>
                        <span style="font-size:11px;background:rgba(255,255,255,0.16);padding:2px 8px;border-radius:4px;">Saved</span>
                        <div style="margin:0 auto;background:rgba(255,255,255,0.18);border-radius:4px;padding:4px 80px 4px 12px;font-size:12px;color:rgba(255,255,255,0.85);">Search (Alt+Q)</div>
                        <span style="font-size:12px;background:#fff;color:#107c41;padding:3px 10px;border-radius:4px;font-weight:600;">Share</span>
                        <div style="display:flex;align-items:center;height:100%;margin-left:6px;color:rgba(255,255,255,0.92);">
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="12" x2="18" y2="12"/>', 12, 1.6)}</span>
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<rect x="6" y="6" width="12" height="12" rx="1"/>', 11, 1.6)}</span>
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 12, 1.6)}</span>
                        </div>
                    </div>
                    <div style="background:#f3f2f1;border-bottom:1px solid #e1dfdd;padding:4px 14px 0;display:flex;gap:18px;font-size:12.5px;color:#323130;flex-shrink:0;">
                        <span>File</span>
                        <span style="font-weight:600;color:#107c41;border-bottom:2px solid #107c41;padding-bottom:5px;">Home</span>
                        <span>Insert</span><span>Page Layout</span><span>Formulas</span><span>Data</span><span>Review</span><span>View</span><span>Automate</span>
                    </div>
                    <div style="background:#faf9f8;border-bottom:1px solid #d2d0ce;padding:6px 14px;display:flex;align-items:center;gap:14px;font-size:12px;color:#323130;flex-shrink:0;">
                        <span style="border:1px solid #d2d0ce;background:#fff;padding:2px 10px;border-radius:3px;">Calibri</span>
                        <span style="border:1px solid #d2d0ce;background:#fff;padding:2px 8px;border-radius:3px;">11</span>
                        <span style="font-weight:700;">B</span><span style="font-style:italic;">I</span><span style="text-decoration:underline;">U</span>
                        <span style="color:#d2d0ce;">|</span>
                        <span>Wrap Text</span><span>Merge &amp; Center</span>
                        <span style="color:#d2d0ce;">|</span>
                        <span>Currency ($)</span><span>%</span><span>,</span>
                        <span style="color:#d2d0ce;">|</span>
                        <span>Conditional Formatting</span><span>Format as Table</span>
                    </div>
                    <div style="height:28px;background:#ffffff;border-bottom:1px solid #d2d0ce;display:flex;align-items:center;flex-shrink:0;font-size:12px;">
                        <div id="bk-excel-namebox" style="width:78px;padding:0 10px;border-right:1px solid #d2d0ce;text-align:center;color:#323130;">F6</div>
                        <div style="padding:0 10px;color:#605e5c;font-style:italic;border-right:1px solid #d2d0ce;">fx</div>
                        <div id="bk-excel-formula" style="flex:1;padding:0 10px;font-family:Consolas,monospace;color:#201f1e;">=D6-E6</div>
                    </div>
                    <div style="flex:1;overflow:auto;">
                        <table style="border-collapse:collapse;table-layout:fixed;width:max-content;min-width:100%;">
                            <thead>${thead}</thead>
                            <tbody>${tbody}</tbody>
                        </table>
                    </div>
                    <div style="height:28px;background:#f3f2f1;border-top:1px solid #d2d0ce;display:flex;align-items:center;padding:0 12px;gap:4px;font-size:11.5px;flex-shrink:0;">
                        <span style="background:#fff;color:#107c41;font-weight:600;padding:4px 12px;border-bottom:2px solid #107c41;border-right:1px solid #d2d0ce;">Q3 Summary</span>
                        <span style="color:#605e5c;padding:4px 12px;">Regional Breakdown</span>
                        <span style="color:#605e5c;padding:4px 12px;">Cost Ledger</span>
                        <span style="color:#605e5c;padding:4px 12px;">Forecast Model</span>
                        <span style="margin-left:auto;color:#605e5c;">Average: $111,750 &nbsp;&nbsp; Count: 10 &nbsp;&nbsp; Sum: $1,117,500 &nbsp;&nbsp; 100%</span>
                    </div>
                </div>`;
        },

        word: () => {
            return `
                <div style="width:100vw;height:100vh;background:#edebe9;color:#201f1e;font-family:'Segoe UI',system-ui,sans-serif;display:flex;flex-direction:column;">
                    <div style="height:40px;background:#185abd;color:#fff;display:flex;align-items:center;padding:0 0 0 14px;gap:14px;flex-shrink:0;">
                        <span style="font-weight:700;font-size:15px;">Word</span>
                        <span style="font-size:12px;opacity:0.92;">Q3_Architecture_Review_v2.4.docx</span>
                        <span style="font-size:11px;background:rgba(255,255,255,0.16);padding:2px 8px;border-radius:4px;">Saved</span>
                        <div style="margin:0 auto;background:rgba(255,255,255,0.18);border-radius:4px;padding:4px 80px 4px 12px;font-size:12px;color:rgba(255,255,255,0.85);">Search</div>
                        <span style="font-size:12px;background:#fff;color:#185abd;padding:3px 10px;border-radius:4px;font-weight:600;">Share</span>
                        <div style="display:flex;align-items:center;height:100%;margin-left:6px;color:rgba(255,255,255,0.92);">
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="12" x2="18" y2="12"/>', 12, 1.6)}</span>
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<rect x="6" y="6" width="12" height="12" rx="1"/>', 11, 1.6)}</span>
                            <span style="width:42px;height:100%;display:inline-flex;align-items:center;justify-content:center;">${svgInline('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 12, 1.6)}</span>
                        </div>
                    </div>
                    <div style="background:#f3f2f1;border-bottom:1px solid #e1dfdd;padding:4px 14px 0;display:flex;gap:18px;font-size:12.5px;color:#323130;flex-shrink:0;">
                        <span>File</span>
                        <span style="font-weight:600;color:#185abd;border-bottom:2px solid #185abd;padding-bottom:5px;">Home</span>
                        <span>Insert</span><span>Layout</span><span>References</span><span>Review</span><span>View</span>
                    </div>
                    <div style="background:#faf9f8;border-bottom:1px solid #d2d0ce;padding:6px 14px;display:flex;align-items:center;gap:14px;font-size:12px;color:#323130;flex-shrink:0;">
                        <span style="border:1px solid #d2d0ce;background:#fff;padding:2px 12px;border-radius:3px;">Aptos</span>
                        <span style="border:1px solid #d2d0ce;background:#fff;padding:2px 8px;border-radius:3px;">11</span>
                        <span style="font-weight:700;">B</span><span style="font-style:italic;">I</span><span style="text-decoration:underline;">U</span>
                        <span style="color:#d2d0ce;">|</span>
                        <span style="border:1px solid #185abd;background:#eef4fc;color:#185abd;padding:2px 8px;border-radius:3px;">Normal</span>
                        <span style="padding:2px 8px;color:#185abd;">Heading 1</span>
                        <span style="padding:2px 8px;color:#185abd;">Heading 2</span>
                    </div>
                    <div style="flex:1;overflow:auto;display:flex;justify-content:center;padding:26px 16px;">
                        <div style="background:#ffffff;width:794px;min-height:1050px;padding:68px 78px;box-shadow:0 2px 12px rgba(0,0,0,0.14);color:#201f1e;line-height:1.7;font-size:13.5px;font-family:'Segoe UI',Calibri,sans-serif;">
                            <div style="font-size:11px;color:#185abd;font-weight:600;text-transform:uppercase;letter-spacing:0.8px;">Engineering Architecture Review — Internal</div>
                            <h1 style="font-size:24px;font-weight:700;margin:6px 0 4px;color:#111827;">Q3 Platform Reliability &amp; Caching Architecture</h1>
                            <div style="font-size:12px;color:#605e5c;margin-bottom:24px;padding-bottom:14px;border-bottom:1px solid #e1dfdd;">Author: Platform Engineering &nbsp;|&nbsp; Version 2.4 &nbsp;|&nbsp; Status: Ready for Review</div>
                            <h2 style="font-size:16px;font-weight:700;color:#185abd;margin:20px 0 8px;">1. Executive Summary</h2>
                            <p style="margin:0 0 12px;">During Q3, p99 read latency across the primary analytics API decreased from 412ms to 168ms following the rollout of regional read-through caching and request coalescing. Error budgets remained within SLO targets across all Tier-1 services (99.97% availability).</p>
                            <p style="margin:0 0 16px;">This document outlines the updated retry-backoff policy, schema migration checkpoints, and operational cost reductions planned for the Q4 release window.</p>
                            <h2 style="font-size:16px;font-weight:700;color:#185abd;margin:20px 0 10px;">2. Key Service Level Metrics</h2>
                            <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:12.5px;">
                                <thead>
                                    <tr style="background:#f3f6fb;color:#185abd;">
                                        <th style="border:1px solid #d2d0ce;padding:6px 10px;text-align:left;">Service</th>
                                        <th style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">p95 Latency</th>
                                        <th style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">Availability</th>
                                        <th style="border:1px solid #d2d0ce;padding:6px 10px;text-align:left;">Owner</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr><td style="border:1px solid #d2d0ce;padding:6px 10px;">Metrics Query Gateway</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">84 ms</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">99.98%</td><td style="border:1px solid #d2d0ce;padding:6px 10px;">Core API</td></tr>
                                    <tr><td style="border:1px solid #d2d0ce;padding:6px 10px;">Event Ingestion Pipeline</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">112 ms</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">99.96%</td><td style="border:1px solid #d2d0ce;padding:6px 10px;">Data Infra</td></tr>
                                    <tr><td style="border:1px solid #d2d0ce;padding:6px 10px;">Reporting Export Worker</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">240 ms</td><td style="border:1px solid #d2d0ce;padding:6px 10px;text-align:right;">99.94%</td><td style="border:1px solid #d2d0ce;padding:6px 10px;">Reporting</td></tr>
                                </tbody>
                            </table>
                            <h2 style="font-size:16px;font-weight:700;color:#185abd;margin:20px 0 8px;">3. Q4 Action Items</h2>
                            <ul style="margin:0;padding-left:22px;">
                                <li style="margin-bottom:6px;">Consolidate duplicate Redis cluster shards in ap-southeast-1 to reduce monthly compute overhead by 18%.</li>
                                <li style="margin-bottom:6px;">Complete zero-downtime migration of legacy reporting endpoints to the v2 streaming cursor API.</li>
                                <li style="margin-bottom:6px;">Enable automated canary rollbacks when 5xx error ratio exceeds 0.35% over a 5-minute sliding window.</li>
                            </ul>
                        </div>
                    </div>
                    <div style="height:24px;background:#f3f2f1;border-top:1px solid #d2d0ce;display:flex;align-items:center;padding:0 14px;gap:18px;font-size:11px;color:#605e5c;flex-shrink:0;">
                        <span>Page 1 of 4</span><span>1,482 words</span><span>English (United States)</span>
                        <span style="margin-left:auto;">Print Layout &nbsp;&nbsp; 100%</span>
                    </div>
                </div>`;
        },

        blur: () => {
            const results = [
                {
                    site: 'developer.mozilla.org',
                    crumb: 'https://developer.mozilla.org › Web › API › AbortController',
                    title: 'AbortController - Web APIs | MDN',
                    desc: 'The AbortController interface represents a controller object that allows you to abort one or more Web requests as and when desired. Pass controller.signal to fetch() to cancel in-flight requests cleanly on unmount.'
                },
                {
                    site: 'react.dev',
                    crumb: 'https://react.dev › reference › react › useEffect',
                    title: 'Fetching data with Effects and cleanup – React Documentation',
                    desc: 'To avoid race conditions when dependencies change rapidly, cancel or ignore stale requests inside the useEffect cleanup function using AbortController or a local boolean flag.'
                },
                {
                    site: 'stackoverflow.com',
                    crumb: 'https://stackoverflow.com › questions › retry-fetch-exponential-backoff',
                    title: 'How to implement exponential backoff retry with fetch and AbortSignal in TypeScript?',
                    desc: 'When retrying transient 502/503 responses, check signal.aborted before awaiting the backoff timer so cancelled component requests terminate immediately without leaking promises.'
                },
                {
                    site: 'tanstack.com',
                    crumb: 'https://tanstack.com › query › latest › docs › guides › query-cancellation',
                    title: 'Query Cancellation & Retry Delay | TanStack Query Docs',
                    desc: 'Provides automatic AbortSignal propagation into query functions alongside configurable retry counts, exponential backoff defaults, and stale-while-revalidate caching.'
                }
            ];

            return `
                <div style="width:100vw;height:100vh;background:#202124;color:#e8eaed;font-family:Arial,sans-serif;display:flex;flex-direction:column;overflow:auto;">
                    <div style="padding:18px 28px 0;border-bottom:1px solid #3c4043;background:#202124;">
                        <div style="display:flex;align-items:center;gap:28px;margin-bottom:14px;">
                            <span style="font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                                <span style="color:#8ab4f8;">G</span><span style="color:#f28b82;">o</span><span style="color:#fdd663;">o</span><span style="color:#8ab4f8;">g</span><span style="color:#81c995;">l</span><span style="color:#f28b82;">e</span>
                            </span>
                            <div style="flex:1;max-width:640px;height:42px;background:#303134;border-radius:24px;display:flex;align-items:center;padding:0 18px;font-size:14px;color:#e8eaed;box-shadow:0 1px 3px rgba(0,0,0,0.3);">
                                typescript react abortcontroller retry pattern
                            </div>
                        </div>
                        <div style="display:flex;gap:22px;padding-left:108px;font-size:13px;color:#9aa0a6;">
                            <span style="color:#8ab4f8;border-bottom:3px solid #8ab4f8;padding-bottom:10px;">All</span>
                            <span>Docs</span><span>Videos</span><span>Images</span><span>Forums</span><span>More</span>
                        </div>
                    </div>
                    <div style="padding:14px 28px 40px 136px;max-width:740px;">
                        <div style="font-size:12px;color:#9aa0a6;margin-bottom:18px;">About 1,420,000 results (0.34 seconds)</div>
                        ${results.map((r) => `
                            <div style="margin-bottom:24px;">
                                <div style="font-size:12px;color:#bdc1c6;margin-bottom:3px;">${r.crumb}</div>
                                <div style="font-size:19px;color:#8ab4f8;margin-bottom:5px;cursor:pointer;">${r.title}</div>
                                <div style="font-size:13.5px;color:#bdc1c6;line-height:1.58;">${r.desc}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>`;
        }
    };

    const bindBossOverlayInteractions = () => {
        if (!bossKeyOverlay) return;
        // Interactive cell selection in Excel preset
        bossKeyOverlay.querySelectorAll('.bk-excel-cell').forEach((cell) => {
            cell.addEventListener('click', () => {
                bossKeyOverlay.querySelectorAll('.bk-excel-cell.bk-selected').forEach((c) => c.classList.remove('bk-selected'));
                cell.classList.add('bk-selected');
                const nb = bossKeyOverlay.querySelector('#bk-excel-namebox');
                const fb = bossKeyOverlay.querySelector('#bk-excel-formula');
                if (nb) nb.textContent = cell.dataset.cell || 'A1';
                if (fb) fb.textContent = cell.dataset.formula || '';
            });
        });
        // Interactive tab click in VS Code preset
        bossKeyOverlay.querySelectorAll('.bk-vsc-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                bossKeyOverlay.querySelectorAll('.bk-vsc-tab').forEach((t) => t.classList.remove('active'));
                tab.classList.add('active');
            });
        });
    };

    const showBossKeyOverlay = () => {
        if (!bossKeyOverlay) {
            bossKeyOverlay = document.createElement('div');
            bossKeyOverlay.id = 'qol-boss-overlay';
            document.body.appendChild(bossKeyOverlay);
        }
        const preset = userConfig.bossKey.preset || 'vscode';
        const generator = BOSS_PRESETS[preset] || BOSS_PRESETS.vscode;
        bossKeyOverlay.innerHTML = generator();
        bossKeyOverlay.classList.add('active');
        bindBossOverlayInteractions();
        applyTabSpoof(preset);
        stopAutoScroll(true);

        bossEnteredFullscreen = false;
        if (userConfig.bossKey.fullscreen && !document.fullscreenElement) {
            const req = document.documentElement.requestFullscreen;
            if (typeof req === 'function') {
                bossEnteredFullscreen = true;
                req.call(document.documentElement, { navigationUI: 'hide' }).catch(() => {
                    bossEnteredFullscreen = false;
                });
            }
        }
    };

    const hideBossKeyOverlay = (skipExitFullscreen = false) => {
        if (bossKeyOverlay) bossKeyOverlay.classList.remove('active');
        restoreTabSpoof();
        const shouldExit = bossEnteredFullscreen && !skipExitFullscreen;
        bossEnteredFullscreen = false;
        if (shouldExit && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
            document.exitFullscreen().catch(() => { });
        }
    };

    const toggleBossKey = () => {
        if (!userConfig.bossKey.enabled) return;
        isBossKeyActive = !isBossKeyActive;
        if (isBossKeyActive) showBossKeyOverlay();
        else hideBossKeyOverlay();
    };

    // ==========================================
    // NATIVE INTEGRATION INTO .rpage-floatctl__col
    // ==========================================
    const ensureFloatCtlButtons = () => {
        if (!isReaderActive) return false;
        const col = document.querySelector('.rpage-floatctl__col');
        if (!col) return false;

        if (!col.querySelector('.zen-floatctl-sep')) {
            const sep = document.createElement('div');
            sep.className = 'zen-floatctl-sep';
            col.appendChild(sep);
        }

        if (!col.querySelector('.zen-float-btn')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rpage-floatctl__btn zen-float-btn';
            btn.setAttribute('aria-label', 'Zenith Reader');
            btn.title = `Zenith Reader (${userConfig.shortcuts.toggleSettings})`;
            btn.appendChild(createSvg('zenith', 18, 1.8));

            const dot = document.createElement('span');
            dot.className = 'zen-float-dot';
            btn.appendChild(dot);

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleSettingsPanel(btn);
            });
            col.appendChild(btn);
        }

        if (!col.querySelector('.zen-float-timer-btn')) {
            const tBtn = document.createElement('button');
            tBtn.type = 'button';
            tBtn.className = 'rpage-floatctl__btn zen-float-timer-btn';
            tBtn.setAttribute('aria-label', '20-20-20 Eye Timer');
            tBtn.title = '20-20-20 Timer (Click: Pause/Resume • Shift+Click: Reset)';

            const iconWrap = document.createElement('span');
            iconWrap.className = 'zen-float-timer-icon';
            iconWrap.appendChild(createSvg('eye', 14, 1.8));

            const txt = document.createElement('span');
            txt.className = 'zen-float-timer-text';
            txt.textContent = formatTime(timeLeft);

            tBtn.appendChild(iconWrap);
            tBtn.appendChild(txt);

            tBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.shiftKey) resetTimer();
                else toggleTimerRunning();
            });
            col.appendChild(tBtn);
        }

        return true;
    };

    const ensureFallbackButton = () => {
        if (!fallbackTrigger) {
            fallbackTrigger = document.createElement('button');
            fallbackTrigger.id = 'zen-fallback-btn';
            fallbackTrigger.type = 'button';
            fallbackTrigger.setAttribute('aria-label', 'Zenith Reader');
            fallbackTrigger.title = `Zenith Reader (${userConfig.shortcuts.toggleSettings})`;
            fallbackTrigger.appendChild(createSvg('zenith', 18, 1.8));
            fallbackTrigger.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleSettingsPanel(fallbackTrigger);
            });
            document.body.appendChild(fallbackTrigger);
        }
        return fallbackTrigger;
    };

    // ==========================================
    // TIMER CONTROLS & DISPLAY SYNC
    // ==========================================
    const toggleTimerRunning = () => {
        isTimerRunning = !isTimerRunning;
        updateTimerDisplay();
        showToast(
            isTimerRunning ? 'Timer resumed' : 'Timer paused',
            isTimerRunning ? 'play' : 'pause',
            isTimerRunning ? '#38bdf8' : '#9aa4b2'
        );
    };

    const resetTimer = () => {
        isBreak = false;
        isTimerRunning = true;
        timeLeft = (userConfig.timer.workMinutes * 60) + userConfig.timer.workSeconds;
        if (restOverlay) restOverlay.classList.remove('active');
        updateTimerDisplay();
        showToast('Timer reset', 'reset', '#38bdf8');
    };

    const updateTimerDisplay = () => {
        const timeStr = formatTime(timeLeft);
        const iconName = isTimerRunning ? (isBreak ? 'coffee' : 'eye') : 'pause';

        document.querySelectorAll('.zen-float-timer-btn').forEach((btn) => {
            btn.classList.toggle('timer-break', isBreak);
            btn.classList.toggle('timer-paused', !isTimerRunning);
            const iconWrap = btn.querySelector('.zen-float-timer-icon');
            if (iconWrap && iconWrap.dataset.icon !== iconName) {
                iconWrap.dataset.icon = iconName;
                clearNode(iconWrap);
                iconWrap.appendChild(createSvg(iconName, 14, 1.8));
            }
            const txt = btn.querySelector('.zen-float-timer-text');
            if (txt) txt.textContent = timeStr;
        });

        const panelTimerText = document.getElementById('zen-panel-timer-val');
        const panelTimerWrap = document.getElementById('zen-panel-timer-readout');
        const panelTimerToggle = document.getElementById('zen-panel-timer-toggle');
        if (panelTimerText) panelTimerText.textContent = timeStr;
        if (panelTimerWrap) panelTimerWrap.classList.toggle('break', isBreak);
        if (panelTimerToggle) {
            clearNode(panelTimerToggle);
            panelTimerToggle.appendChild(createSvg(isTimerRunning ? 'pause' : 'play', 14, 1.8));
            panelTimerToggle.title = isTimerRunning ? 'Pause timer' : 'Resume timer';
        }

        if (isBreak && restCountdownEl) restCountdownEl.textContent = timeStr;
    };

    // ==========================================
    // NATIVE COMIX POPOVER PANEL (ALL SVG, LIVE APPLY)
    // ==========================================
    const positionSettingsPanel = () => {
        if (!settingsPanel || !isPanelOpen) return;
        const pW = settingsPanel.offsetWidth || 324;
        const pH = settingsPanel.offsetHeight || 440;
        const margin = 12;

        if (activeAnchorBtn && activeAnchorBtn.isConnected) {
            const rect = activeAnchorBtn.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                let left = rect.left - pW - 12;
                if (left < margin) left = Math.min(window.innerWidth - pW - margin, rect.right + 12);
                const top = Math.min(
                    Math.max(margin, rect.top + rect.height / 2 - pH / 2),
                    window.innerHeight - pH - margin
                );
                settingsPanel.style.left = `${Math.round(left)}px`;
                settingsPanel.style.top = `${Math.round(top)}px`;
                return;
            }
        }

        settingsPanel.style.left = `${Math.round(Math.max(margin, (window.innerWidth - pW) / 2))}px`;
        settingsPanel.style.top = `${Math.round(Math.max(margin, (window.innerHeight - pH) / 2))}px`;
    };

    const setActiveTab = (tab) => {
        activeTab = tab === 'settings' ? 'settings' : 'quick';
        if (!settingsPanel) return;
        settingsPanel.querySelectorAll('.zen-tab-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.tab === activeTab);
        });
        settingsPanel.querySelectorAll('.zen-tab-pane').forEach((p) => {
            p.classList.toggle('active', p.dataset.pane === activeTab);
        });
        positionSettingsPanel();
    };

    const setPanelOpen = (open, anchorBtn = null) => {
        isPanelOpen = Boolean(open);
        activeAnchorBtn = open ? (anchorBtn || document.querySelector('.zen-float-btn') || fallbackTrigger) : null;
        if (settingsPanel) {
            settingsPanel.classList.toggle('open', isPanelOpen);
            if (isPanelOpen) {
                syncAllUI();
                positionSettingsPanel();
            }
        }
        syncAllUI();
    };

    const toggleSettingsPanel = (anchorBtn = null) => {
        if (!settingsPanel) createSettingsPanel();
        setPanelOpen(!isPanelOpen, anchorBtn);
    };

    const buildSwitchRow = (id, iconName, labelText, initialVal, onToggle) => {
        const row = document.createElement('div');
        row.className = 'zen-toggle-row';

        const lbl = document.createElement('span');
        lbl.className = 'zen-toggle-label';
        lbl.appendChild(createSvg(iconName, 14, 1.8));
        const txt = document.createElement('span');
        txt.textContent = labelText;
        lbl.appendChild(txt);

        const sw = document.createElement('button');
        sw.id = id;
        sw.type = 'button';
        sw.className = 'zen-switch';
        sw.setAttribute('role', 'switch');
        sw.setAttribute('aria-checked', String(Boolean(initialVal)));
        sw.addEventListener('click', () => {
            const next = sw.getAttribute('aria-checked') !== 'true';
            sw.setAttribute('aria-checked', String(next));
            onToggle(next);
        });

        row.appendChild(lbl);
        row.appendChild(sw);
        return row;
    };

    const createSettingsPanel = () => {
        if (settingsPanel) return;

        settingsPanel = document.createElement('div');
        settingsPanel.id = 'zen-settings-panel';
        settingsPanel.setAttribute('role', 'dialog');
        settingsPanel.setAttribute('aria-label', 'Zenith Reader');

        settingsPanel.addEventListener('mousedown', (e) => e.stopPropagation());
        settingsPanel.addEventListener('click', (e) => e.stopPropagation());
        settingsPanel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

        // Header
        const header = document.createElement('div');
        header.className = 'zen-panel-header';

        const title = document.createElement('span');
        title.className = 'zen-panel-title';
        title.appendChild(createSvg('zenith', 16, 1.9));
        const titleTxt = document.createElement('span');
        titleTxt.textContent = 'Zenith';
        title.appendChild(titleTxt);

        const tabs = document.createElement('div');
        tabs.className = 'zen-tab-group';

        const tabQuick = document.createElement('button');
        tabQuick.type = 'button';
        tabQuick.className = 'zen-tab-btn active';
        tabQuick.dataset.tab = 'quick';
        tabQuick.textContent = 'Quick';
        tabQuick.addEventListener('click', () => setActiveTab('quick'));

        const tabSettings = document.createElement('button');
        tabSettings.type = 'button';
        tabSettings.className = 'zen-tab-btn';
        tabSettings.dataset.tab = 'settings';
        tabSettings.textContent = 'Settings';
        tabSettings.addEventListener('click', () => setActiveTab('settings'));

        tabs.appendChild(tabQuick);
        tabs.appendChild(tabSettings);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'zen-icon-btn';
        closeBtn.title = 'Close (Esc)';
        closeBtn.appendChild(createSvg('close', 15, 2));
        closeBtn.addEventListener('click', () => setPanelOpen(false));

        header.appendChild(title);
        header.appendChild(tabs);
        header.appendChild(closeBtn);
        settingsPanel.appendChild(header);

        const body = document.createElement('div');
        body.className = 'zen-panel-body';

        // ================= TAB 1: QUICK =================
        const paneQuick = document.createElement('div');
        paneQuick.className = 'zen-tab-pane active';
        paneQuick.dataset.pane = 'quick';

        const quickGrid = document.createElement('div');
        quickGrid.className = 'zen-quick-grid';

        const makeTile = (id, icon, label, onClick) => {
            const btn = document.createElement('button');
            btn.id = id;
            btn.type = 'button';
            btn.className = 'zen-tile-btn';
            const iconWrap = document.createElement('span');
            iconWrap.className = 'zen-tile-icon';
            iconWrap.appendChild(createSvg(icon, 15, 1.8));
            const txt = document.createElement('span');
            txt.textContent = label;
            btn.appendChild(iconWrap);
            btn.appendChild(txt);
            btn.addEventListener('click', onClick);
            return btn;
        };

        quickGrid.appendChild(makeTile('zen-tile-scroll', 'play', 'Auto-scroll', toggleAutoScroll));
        quickGrid.appendChild(makeTile('zen-tile-zen', 'zen', 'Zen Mode', toggleZenMode));
        quickGrid.appendChild(makeTile('zen-tile-fit', 'fitWidth', 'Fit Width', () => {
            userConfig.display.forceWidth = !userConfig.display.forceWidth;
            saveConfig();
            applyFitWidth();
            syncAllUI();
            showToast(
                userConfig.display.forceWidth ? `Fit Width: ON (${userConfig.display.fitScale}%)` : 'Fit Width: OFF',
                'fitWidth',
                userConfig.display.forceWidth ? '#38bdf8' : '#9aa4b2'
            );
        }));
        quickGrid.appendChild(makeTile('zen-tile-boss', 'shield', 'Boss Key', () => {
            if (!userConfig.bossKey.enabled) {
                showToast('Boss Key is disabled in Settings', 'shield', '#facc15');
                return;
            }
            setPanelOpen(false);
            toggleBossKey();
        }));
        quickGrid.appendChild(makeTile('zen-tile-shot', 'camera', 'Capture Page', () => {
            setPanelOpen(false);
            captureCurrentMangaPage();
        }));
        quickGrid.appendChild(makeTile('zen-tile-retry', 'imageRefresh', 'Retry Images', () => {
            retryBrokenImages(true);
        }));
        paneQuick.appendChild(quickGrid);

        // Scroll Speed Card (0.5 step + Shift+Wheel)
        const speedCard = document.createElement('div');
        speedCard.className = 'zen-card';
        const speedHead = document.createElement('div');
        speedHead.className = 'zen-card-head';
        const speedTitle = document.createElement('span');
        speedTitle.className = 'zen-card-title';
        speedTitle.appendChild(createSvg('bolt', 13, 1.9));
        const speedTitleTxt = document.createElement('span');
        speedTitleTxt.textContent = 'Scroll Speed';
        speedTitle.appendChild(speedTitleTxt);
        const speedHint = document.createElement('span');
        speedHint.className = 'zen-card-hint';
        speedHint.textContent = 'Shift + Wheel';
        speedHead.appendChild(speedTitle);
        speedHead.appendChild(speedHint);
        speedCard.appendChild(speedHead);

        const speedStepper = document.createElement('div');
        speedStepper.className = 'zen-stepper';
        const btnSpDown = document.createElement('button');
        btnSpDown.type = 'button';
        btnSpDown.className = 'zen-step-btn';
        btnSpDown.appendChild(createSvg('minus', 14, 2));
        btnSpDown.addEventListener('click', () => changeScrollSpeed(-0.5));
        const speedVal = document.createElement('span');
        speedVal.id = 'zen-quick-speed-val';
        speedVal.className = 'zen-step-val';
        speedVal.textContent = `Speed ${scrollSpeed}`;
        const btnSpUp = document.createElement('button');
        btnSpUp.type = 'button';
        btnSpUp.className = 'zen-step-btn';
        btnSpUp.appendChild(createSvg('plus', 14, 2));
        btnSpUp.addEventListener('click', () => changeScrollSpeed(0.5));
        speedStepper.appendChild(btnSpDown);
        speedStepper.appendChild(speedVal);
        speedStepper.appendChild(btnSpUp);
        speedCard.appendChild(speedStepper);
        paneQuick.appendChild(speedCard);

        // Night Filters + 1-click Presets + Fit Scale
        const visualCard = document.createElement('div');
        visualCard.className = 'zen-card';
        const visualHead = document.createElement('div');
        visualHead.className = 'zen-card-head';
        const visualTitle = document.createElement('span');
        visualTitle.className = 'zen-card-title';
        visualTitle.appendChild(createSvg('moon', 13, 1.9));
        const visualTitleTxt = document.createElement('span');
        visualTitleTxt.textContent = 'Display & Night Filters';
        visualTitle.appendChild(visualTitleTxt);
        visualHead.appendChild(visualTitle);
        visualCard.appendChild(visualHead);

        const presetRow = document.createElement('div');
        presetRow.className = 'zen-chip-row';
        Object.entries(NIGHT_PRESETS).forEach(([key, preset]) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'zen-chip';
            chip.dataset.nightPreset = key;
            chip.textContent = preset.label;
            chip.addEventListener('click', () => applyNightPreset(key));
            presetRow.appendChild(chip);
        });
        visualCard.appendChild(presetRow);

        const makeSliderRow = (id, valId, icon, label, min, max, value, onInput) => {
            const row = document.createElement('div');
            row.className = 'zen-slider-row';
            const lbl = document.createElement('span');
            lbl.className = 'zen-slider-lbl';
            lbl.appendChild(createSvg(icon, 13, 1.8));
            const lblTxt = document.createElement('span');
            lblTxt.textContent = label;
            lbl.appendChild(lblTxt);

            const input = document.createElement('input');
            input.id = id;
            input.type = 'range';
            input.min = String(min);
            input.max = String(max);
            input.value = String(value);
            input.addEventListener('input', () => onInput(parseInt(input.value, 10)));

            const valEl = document.createElement('span');
            valEl.id = valId;
            valEl.className = 'zen-slider-num';
            valEl.textContent = `${value}%`;

            row.appendChild(lbl);
            row.appendChild(input);
            row.appendChild(valEl);
            return row;
        };

        visualCard.appendChild(makeSliderRow(
            'zen-sl-brightness', 'zen-val-brightness', 'sun', 'Brightness', 30, 100,
            Math.round(userConfig.visual.brightness * 100),
            (v) => { userConfig.visual.brightness = v / 100; saveConfig(); applyVisualFilters(); syncAllUI(); }
        ));
        visualCard.appendChild(makeSliderRow(
            'zen-sl-sepia', 'zen-val-sepia', 'moon', 'Sepia', 0, 100,
            Math.round(userConfig.visual.sepia * 100),
            (v) => { userConfig.visual.sepia = v / 100; saveConfig(); applyVisualFilters(); syncAllUI(); }
        ));
        visualCard.appendChild(makeSliderRow(
            'zen-sl-contrast', 'zen-val-contrast', 'contrast', 'Contrast', 70, 115,
            Math.round((userConfig.visual.contrast ?? 1) * 100),
            (v) => { userConfig.visual.contrast = v / 100; saveConfig(); applyVisualFilters(); syncAllUI(); }
        ));
        const scaleRow = makeSliderRow(
            'zen-sl-fitscale', 'zen-val-fitscale', 'fitWidth', 'Fit Scale', 30, 100,
            userConfig.display.fitScale,
            (v) => { userConfig.display.fitScale = v; saveConfig(); applyFitWidth(); syncAllUI(); }
        );
        scaleRow.id = 'zen-row-fitscale';
        visualCard.appendChild(scaleRow);
        paneQuick.appendChild(visualCard);

        // Timer Card
        const timerCard = document.createElement('div');
        timerCard.className = 'zen-card';
        const timerBar = document.createElement('div');
        timerBar.className = 'zen-timer-bar';

        const timerReadout = document.createElement('span');
        timerReadout.id = 'zen-panel-timer-readout';
        timerReadout.className = 'zen-timer-readout';
        timerReadout.appendChild(createSvg('eye', 15, 1.8));
        const timerVal = document.createElement('span');
        timerVal.id = 'zen-panel-timer-val';
        timerVal.textContent = formatTime(timeLeft);
        timerReadout.appendChild(timerVal);

        const timerActions = document.createElement('div');
        timerActions.className = 'zen-timer-actions';

        const btnTimerToggle = document.createElement('button');
        btnTimerToggle.id = 'zen-panel-timer-toggle';
        btnTimerToggle.type = 'button';
        btnTimerToggle.className = 'zen-step-btn';
        btnTimerToggle.appendChild(createSvg('pause', 14, 1.8));
        btnTimerToggle.addEventListener('click', toggleTimerRunning);

        const btnTimerReset = document.createElement('button');
        btnTimerReset.type = 'button';
        btnTimerReset.className = 'zen-step-btn';
        btnTimerReset.title = 'Reset Timer';
        btnTimerReset.appendChild(createSvg('reset', 14, 1.8));
        btnTimerReset.addEventListener('click', resetTimer);

        timerActions.appendChild(btnTimerToggle);
        timerActions.appendChild(btnTimerReset);
        timerBar.appendChild(timerReadout);
        timerBar.appendChild(timerActions);
        timerCard.appendChild(timerBar);
        paneQuick.appendChild(timerCard);

        body.appendChild(paneQuick);

        // ================= TAB 2: SETTINGS =================
        const paneSettings = document.createElement('div');
        paneSettings.className = 'zen-tab-pane';
        paneSettings.dataset.pane = 'settings';

        // Smart Reader QoL Toggles Card
        const cfgReadCard = document.createElement('div');
        cfgReadCard.className = 'zen-card';
        const cfgReadHead = document.createElement('div');
        cfgReadHead.className = 'zen-card-head';
        const cfgReadTitle = document.createElement('span');
        cfgReadTitle.className = 'zen-card-title';
        cfgReadTitle.appendChild(createSvg('bolt', 13, 1.9));
        const cfgReadTitleTxt = document.createElement('span');
        cfgReadTitleTxt.textContent = 'Smart Reading';
        cfgReadTitle.appendChild(cfgReadTitleTxt);
        cfgReadHead.appendChild(cfgReadTitle);
        cfgReadCard.appendChild(cfgReadHead);

        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-autonext', 'skip', 'Auto Next Chapter at Bottom', userConfig.scroll.autoNextChapter,
            (val) => { userConfig.scroll.autoNextChapter = val; saveConfig(); }
        ));
        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-smartpause', 'pause', 'Smart Pause on Scroll-Up', userConfig.scroll.smartPause,
            (val) => { userConfig.scroll.smartPause = val; saveConfig(); }
        ));
        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-resume', 'bookmark', 'Remember Chapter Position', userConfig.scroll.rememberPosition,
            (val) => { userConfig.scroll.rememberPosition = val; saveConfig(); }
        ));
        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-autoretry', 'imageRefresh', 'Auto Retry Broken Images', userConfig.display.autoRetryImages,
            (val) => { userConfig.display.autoRetryImages = val; saveConfig(); }
        ));
        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-pagebadge', 'layers', 'Show Page Counter Badge', userConfig.display.showPageBadge,
            (val) => { userConfig.display.showPageBadge = val; saveConfig(); updatePageBadgeAndProgress(); }
        ));
        cfgReadCard.appendChild(buildSwitchRow(
            'zen-cfg-autonight', 'moon', 'Auto Night Filter (22:00–06:00)', userConfig.visual.autoNight,
            (val) => { userConfig.visual.autoNight = val; saveConfig(); if (val) applyAutoNightIfNeeded(); syncAllUI(); }
        ));

        const scrollNumsRow = document.createElement('div');
        scrollNumsRow.className = 'zen-sc-grid';
        scrollNumsRow.style.marginTop = '8px';

        const delayItem = document.createElement('div');
        delayItem.className = 'zen-sc-item';
        const delayLbl = document.createElement('label');
        delayLbl.textContent = 'Next Delay (sec)';
        const delayIn = document.createElement('input');
        delayIn.id = 'zen-cfg-nextdelay';
        delayIn.type = 'number';
        delayIn.className = 'zen-input';
        delayIn.min = '1';
        delayIn.max = '10';
        delayIn.value = String(userConfig.scroll.autoNextDelaySec);
        delayIn.addEventListener('change', () => {
            userConfig.scroll.autoNextDelaySec = Math.round(clamp(delayIn.value, 1, 10, 3));
            delayIn.value = String(userConfig.scroll.autoNextDelaySec);
            saveConfig();
        });
        delayItem.appendChild(delayLbl);
        delayItem.appendChild(delayIn);

        const ovItem = document.createElement('div');
        ovItem.className = 'zen-sc-item';
        const ovLbl = document.createElement('label');
        ovLbl.textContent = 'Page-Down Overlap (px)';
        const ovIn = document.createElement('input');
        ovIn.id = 'zen-cfg-overlap';
        ovIn.type = 'number';
        ovIn.className = 'zen-input';
        ovIn.min = '0';
        ovIn.max = '200';
        ovIn.value = String(userConfig.scroll.overlapPx);
        ovIn.addEventListener('change', () => {
            userConfig.scroll.overlapPx = Math.round(clamp(ovIn.value, 0, 200, 50));
            ovIn.value = String(userConfig.scroll.overlapPx);
            saveConfig();
        });
        ovItem.appendChild(ovLbl);
        ovItem.appendChild(ovIn);

        scrollNumsRow.appendChild(delayItem);
        scrollNumsRow.appendChild(ovItem);
        cfgReadCard.appendChild(scrollNumsRow);

        const colorField = document.createElement('div');
        colorField.className = 'zen-field';
        const colorLbl = document.createElement('label');
        colorLbl.className = 'zen-field-lbl';
        colorLbl.textContent = 'Progress Bar Color';
        const colorRow = document.createElement('div');
        colorRow.className = 'zen-input-row';
        const colorPicker = document.createElement('input');
        colorPicker.id = 'zen-cfg-color-pick';
        colorPicker.type = 'color';
        colorPicker.className = 'zen-color-input';
        colorPicker.value = /^#[0-9a-f]{6}$/i.test(userConfig.scroll.progressBarColor)
            ? userConfig.scroll.progressBarColor : '#38bdf8';
        const colorText = document.createElement('input');
        colorText.id = 'zen-cfg-color-txt';
        colorText.type = 'text';
        colorText.className = 'zen-input';
        colorText.value = userConfig.scroll.progressBarColor;
        const updateBarColor = (hex) => {
            userConfig.scroll.progressBarColor = hex;
            document.documentElement.style.setProperty('--zen-bar-color', hex);
            saveConfig();
        };
        colorPicker.addEventListener('input', () => { colorText.value = colorPicker.value; updateBarColor(colorPicker.value); });
        colorText.addEventListener('change', () => {
            const val = colorText.value.trim() || '#38bdf8';
            colorText.value = val;
            if (/^#[0-9a-f]{6}$/i.test(val)) colorPicker.value = val;
            updateBarColor(val);
        });
        colorRow.appendChild(colorPicker);
        colorRow.appendChild(colorText);
        colorField.appendChild(colorLbl);
        colorField.appendChild(colorRow);
        cfgReadCard.appendChild(colorField);
        paneSettings.appendChild(cfgReadCard);

        // Boss Key Card
        const cfgBossCard = document.createElement('div');
        cfgBossCard.className = 'zen-card';
        const cfgBossHead = document.createElement('div');
        cfgBossHead.className = 'zen-card-head';
        const cfgBossTitle = document.createElement('span');
        cfgBossTitle.className = 'zen-card-title';
        cfgBossTitle.appendChild(createSvg('shield', 13, 1.9));
        const cfgBossTitleTxt = document.createElement('span');
        cfgBossTitleTxt.textContent = 'Boss Key (Camouflage)';
        cfgBossTitle.appendChild(cfgBossTitleTxt);
        cfgBossHead.appendChild(cfgBossTitle);
        cfgBossCard.appendChild(cfgBossHead);

        cfgBossCard.appendChild(buildSwitchRow(
            'zen-cfg-boss-en', 'lock', 'Enable Middle-Click / Hotkey', userConfig.bossKey.enabled,
            (val) => { userConfig.bossKey.enabled = val; saveConfig(); }
        ));
        cfgBossCard.appendChild(buildSwitchRow(
            'zen-cfg-boss-fs', 'zen', 'Auto Fullscreen (Hide URL Bar)', userConfig.bossKey.fullscreen,
            (val) => { userConfig.bossKey.fullscreen = val; saveConfig(); }
        ));
        cfgBossCard.appendChild(buildSwitchRow(
            'zen-cfg-boss-spoof', 'globe', 'Spoof Tab Title & Favicon', userConfig.bossKey.spoofTab,
            (val) => { userConfig.bossKey.spoofTab = val; saveConfig(); }
        ));

        const presetField = document.createElement('div');
        presetField.className = 'zen-field';
        const presetLbl = document.createElement('label');
        presetLbl.className = 'zen-field-lbl';
        presetLbl.textContent = 'Camouflage Screen';
        const presetSel = document.createElement('select');
        presetSel.id = 'zen-cfg-boss-preset';
        presetSel.className = 'zen-select';
        [
            ['vscode', 'VS Code — IDE + Terminal + Explorer'],
            ['excel', 'Excel — Interactive Spreadsheet'],
            ['word', 'Word — Technical A4 Document'],
            ['blur', 'Google — Search Results Page']
        ].forEach(([val, label]) => {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = label;
            if (userConfig.bossKey.preset === val) opt.selected = true;
            presetSel.appendChild(opt);
        });
        presetSel.addEventListener('change', () => { userConfig.bossKey.preset = presetSel.value; saveConfig(); });
        presetField.appendChild(presetLbl);
        presetField.appendChild(presetSel);
        cfgBossCard.appendChild(presetField);
        paneSettings.appendChild(cfgBossCard);

        // Timer Config Card
        const cfgTimerCard = document.createElement('div');
        cfgTimerCard.className = 'zen-card';
        const cfgTimerHead = document.createElement('div');
        cfgTimerHead.className = 'zen-card-head';
        const cfgTimerTitle = document.createElement('span');
        cfgTimerTitle.className = 'zen-card-title';
        cfgTimerTitle.appendChild(createSvg('clock', 13, 1.9));
        const cfgTimerTitleTxt = document.createElement('span');
        cfgTimerTitleTxt.textContent = '20-20-20 Eye Timer';
        cfgTimerTitle.appendChild(cfgTimerTitleTxt);
        cfgTimerHead.appendChild(cfgTimerTitle);
        cfgTimerCard.appendChild(cfgTimerHead);

        const makeMinSecField = (label, minId, secId, minVal, secVal, maxMin, onChange) => {
            const field = document.createElement('div');
            field.className = 'zen-field';
            const lbl = document.createElement('label');
            lbl.className = 'zen-field-lbl';
            lbl.textContent = label;
            const row = document.createElement('div');
            row.className = 'zen-input-row';

            const inM = document.createElement('input');
            inM.id = minId;
            inM.type = 'number';
            inM.className = 'zen-input';
            inM.min = '0';
            inM.max = String(maxMin);
            inM.value = String(minVal);

            const inS = document.createElement('input');
            inS.id = secId;
            inS.type = 'number';
            inS.className = 'zen-input';
            inS.min = '0';
            inS.max = '59';
            inS.value = String(secVal);

            const handler = () => {
                const m = Math.round(clamp(inM.value, 0, maxMin, 0));
                const s = Math.round(clamp(inS.value, 0, 59, 0));
                inM.value = String(m);
                inS.value = String(s);
                onChange(m, s);
            };
            inM.addEventListener('change', handler);
            inS.addEventListener('change', handler);

            row.appendChild(inM);
            row.appendChild(inS);
            field.appendChild(lbl);
            field.appendChild(row);
            return field;
        };

        cfgTimerCard.appendChild(makeMinSecField(
            'Work Duration (Min : Sec)', 'zen-cfg-wm', 'zen-cfg-ws',
            userConfig.timer.workMinutes, userConfig.timer.workSeconds, 120,
            (m, s) => {
                userConfig.timer.workMinutes = m;
                userConfig.timer.workSeconds = s;
                saveConfig();
                if (!isBreak) { timeLeft = m * 60 + s; updateTimerDisplay(); }
            }
        ));
        cfgTimerCard.appendChild(makeMinSecField(
            'Break Duration (Min : Sec)', 'zen-cfg-bm', 'zen-cfg-bs',
            userConfig.timer.breakMinutes, userConfig.timer.breakSeconds, 60,
            (m, s) => { userConfig.timer.breakMinutes = m; userConfig.timer.breakSeconds = s; saveConfig(); }
        ));
        cfgTimerCard.appendChild(buildSwitchRow(
            'zen-cfg-sound', 'bell', 'Audio Chimes', userConfig.timer.soundAlert,
            (val) => { userConfig.timer.soundAlert = val; saveConfig(); }
        ));
        paneSettings.appendChild(cfgTimerCard);

        // Shortcuts Card
        const cfgScCard = document.createElement('div');
        cfgScCard.className = 'zen-card';
        const cfgScHead = document.createElement('div');
        cfgScHead.className = 'zen-card-head';
        const cfgScTitle = document.createElement('span');
        cfgScTitle.className = 'zen-card-title';
        cfgScTitle.appendChild(createSvg('keyboard', 13, 1.9));
        const cfgScTitleTxt = document.createElement('span');
        cfgScTitleTxt.textContent = 'Shortcuts';
        cfgScTitle.appendChild(cfgScTitleTxt);

        const resetAllBtn = document.createElement('button');
        resetAllBtn.type = 'button';
        resetAllBtn.className = 'zen-icon-btn';
        resetAllBtn.title = 'Reset all to defaults';
        resetAllBtn.appendChild(createSvg('reset', 13, 1.9));
        resetAllBtn.addEventListener('click', () => {
            userConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
            saveConfig();
            scrollSpeed = userConfig.scroll.defaultSpeed;
            document.documentElement.style.setProperty('--zen-bar-color', userConfig.scroll.progressBarColor);
            applyVisualFilters();
            applyFitWidth();
            resetTimer();
            syncAllUI();
            showToast('Reset all settings to defaults', 'reset', '#facc15');
        });
        cfgScHead.appendChild(cfgScTitle);
        cfgScHead.appendChild(resetAllBtn);
        cfgScCard.appendChild(cfgScHead);

        const scGrid = document.createElement('div');
        scGrid.className = 'zen-sc-grid';
        const scDefs = [
            ['toggleSettings', 'Open Zenith'],
            ['bossKey', 'Boss Key'],
            ['toggleAutoScroll', 'Auto-scroll'],
            ['toggleZenMode', 'Zen Mode'],
            ['toggleComments', 'Comments'],
            ['prevChapter', 'Prev Chapter'],
            ['nextChapter', 'Next Chapter']
        ];
        scDefs.forEach(([key, lblText]) => {
            const item = document.createElement('div');
            item.className = 'zen-sc-item';
            const lbl = document.createElement('label');
            lbl.textContent = lblText;
            const inp = document.createElement('input');
            inp.id = `zen-sc-${key}`;
            inp.type = 'text';
            inp.className = 'zen-input';
            inp.value = userConfig.shortcuts[key];
            inp.addEventListener('change', () => {
                const raw = inp.value.trim();
                const val = key === 'toggleSettings' ? (raw || 'F2') : raw.toLowerCase();
                userConfig.shortcuts[key] = val;
                inp.value = val;
                saveConfig();
            });
            item.appendChild(lbl);
            item.appendChild(inp);
            scGrid.appendChild(item);
        });
        cfgScCard.appendChild(scGrid);
        paneSettings.appendChild(cfgScCard);

        body.appendChild(paneSettings);
        settingsPanel.appendChild(body);

        // Footer
        const footer = document.createElement('div');
        footer.className = 'zen-panel-footer';
        const fLeft = document.createElement('span');
        fLeft.textContent = 'Zenith v4.0 • Shift+S Capture';
        const fRight = document.createElement('span');
        fRight.textContent = 'Auto-saved';
        footer.appendChild(fLeft);
        footer.appendChild(fRight);
        settingsPanel.appendChild(footer);

        document.body.appendChild(settingsPanel);
    };

    const syncAllUI = () => {
        const hasCol = ensureFloatCtlButtons();
        const fb = ensureFallbackButton();
        fb.classList.toggle('visible', isReaderActive && !hasCol && !isZenMode);
        fb.classList.toggle('zen-open', isPanelOpen && activeAnchorBtn === fb);

        const hasActiveMods = Boolean(
            autoScrollRaf !== null ||
            userConfig.display.forceWidth ||
            userConfig.visual.brightness < 0.99 ||
            userConfig.visual.sepia > 0.01
        );

        document.querySelectorAll('.zen-float-btn').forEach((btn) => {
            btn.classList.toggle('zen-open', isPanelOpen);
            btn.classList.toggle('zen-active', hasActiveMods);
            btn.title = `Zenith Reader (${userConfig.shortcuts.toggleSettings})`;
        });

        updateTimerDisplay();
        if (!settingsPanel) return;

        const tileScroll = document.getElementById('zen-tile-scroll');
        if (tileScroll) {
            const running = autoScrollRaf !== null;
            tileScroll.classList.toggle('active', running);
            const iconWrap = tileScroll.querySelector('.zen-tile-icon');
            if (iconWrap) {
                clearNode(iconWrap);
                iconWrap.appendChild(createSvg(running ? 'pause' : 'play', 15, 1.8));
            }
        }
        const tileZen = document.getElementById('zen-tile-zen');
        if (tileZen) tileZen.classList.toggle('active', isZenMode);

        const tileFit = document.getElementById('zen-tile-fit');
        if (tileFit) tileFit.classList.toggle('active', userConfig.display.forceWidth);

        const speedVal = document.getElementById('zen-quick-speed-val');
        if (speedVal) speedVal.textContent = `Speed ${scrollSpeed}`;

        // Night preset chip highlight
        settingsPanel.querySelectorAll('.zen-chip[data-night-preset]').forEach((chip) => {
            const p = NIGHT_PRESETS[chip.dataset.nightPreset];
            const match = p &&
                Math.abs(userConfig.visual.brightness - p.brightness) < 0.02 &&
                Math.abs(userConfig.visual.sepia - p.sepia) < 0.02 &&
                Math.abs((userConfig.visual.contrast ?? 1) - p.contrast) < 0.02;
            chip.classList.toggle('selected', Boolean(match));
        });

        const bPct = Math.round(userConfig.visual.brightness * 100);
        const sPct = Math.round(userConfig.visual.sepia * 100);
        const cPct = Math.round((userConfig.visual.contrast ?? 1) * 100);
        const syncSl = (slId, valId, val) => {
            const sl = document.getElementById(slId);
            const vl = document.getElementById(valId);
            if (sl) sl.value = String(val);
            if (vl) vl.textContent = `${val}%`;
        };
        syncSl('zen-sl-brightness', 'zen-val-brightness', bPct);
        syncSl('zen-sl-sepia', 'zen-val-sepia', sPct);
        syncSl('zen-sl-contrast', 'zen-val-contrast', cPct);
        syncSl('zen-sl-fitscale', 'zen-val-fitscale', userConfig.display.fitScale);

        const rowF = document.getElementById('zen-row-fitscale');
        if (rowF) {
            rowF.style.opacity = userConfig.display.forceWidth ? '1' : '0.4';
            rowF.style.pointerEvents = userConfig.display.forceWidth ? 'auto' : 'none';
        }

        const syncSw = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.setAttribute('aria-checked', String(Boolean(val)));
        };
        syncSw('zen-cfg-autonext', userConfig.scroll.autoNextChapter);
        syncSw('zen-cfg-smartpause', userConfig.scroll.smartPause);
        syncSw('zen-cfg-resume', userConfig.scroll.rememberPosition);
        syncSw('zen-cfg-autoretry', userConfig.display.autoRetryImages);
        syncSw('zen-cfg-pagebadge', userConfig.display.showPageBadge);
        syncSw('zen-cfg-autonight', userConfig.visual.autoNight);
        syncSw('zen-cfg-boss-en', userConfig.bossKey.enabled);
        syncSw('zen-cfg-boss-fs', userConfig.bossKey.fullscreen);
        syncSw('zen-cfg-boss-spoof', userConfig.bossKey.spoofTab);
        syncSw('zen-cfg-sound', userConfig.timer.soundAlert);

        const syncIn = (id, val) => {
            const el = document.getElementById(id);
            if (el && document.activeElement !== el) el.value = String(val);
        };
        syncIn('zen-cfg-nextdelay', userConfig.scroll.autoNextDelaySec);
        syncIn('zen-cfg-overlap', userConfig.scroll.overlapPx);
        syncIn('zen-cfg-color-txt', userConfig.scroll.progressBarColor);
        syncIn('zen-cfg-wm', userConfig.timer.workMinutes);
        syncIn('zen-cfg-ws', userConfig.timer.workSeconds);
        syncIn('zen-cfg-bm', userConfig.timer.breakMinutes);
        syncIn('zen-cfg-bs', userConfig.timer.breakSeconds);
        const presetSel = document.getElementById('zen-cfg-boss-preset');
        if (presetSel) presetSel.value = userConfig.bossKey.preset;

        for (const key of ['toggleSettings', 'bossKey', 'toggleAutoScroll', 'toggleZenMode', 'toggleComments', 'prevChapter', 'nextChapter']) {
            syncIn(`zen-sc-${key}`, userConfig.shortcuts[key]);
        }
    };

    // ==========================================
    // ACTIONS
    // ==========================================
    const toggleZenMode = () => {
        isZenMode = !isZenMode;
        document.body.classList.toggle('zen-mode', isZenMode);
        syncAllUI();
        showToast(isZenMode ? 'Zen Mode: ON' : 'Zen Mode: OFF', 'zen', isZenMode ? '#38bdf8' : '#9aa4b2');
    };

    const toggleComments = () => {
        const nativeBtn = document.querySelector('.rpage-floatctl__btn[aria-label="Toggle comments"]');
        if (nativeBtn) {
            nativeBtn.click();
            return;
        }
        const comments = document.querySelectorAll('.rpage-cmpanel, .rpage-strip-comments');
        comments.forEach((el) => { el.style.display = el.style.display === 'none' ? '' : 'none'; });
        showToast('Comments toggled', 'comment', '#38bdf8');
    };

    const navigateChapter = (direction) => {
        const buttons = document.querySelectorAll('.rpage-chap-ending__nav-btn, .rpage-floatctl__btn, .rpage-topbar__nav');
        for (const btn of buttons) {
            const text = btn.textContent.trim().toLowerCase();
            const label = (btn.getAttribute('aria-label') || '').toLowerCase();
            const title = (btn.getAttribute('title') || '').toLowerCase();
            if ((direction === 'prev' && (text.includes('prev') || label.includes('previous') || title.includes('prev'))) ||
                (direction === 'next' && (text.includes('next') || label.includes('next') || title.includes('next')))) {
                btn.click();
                return true;
            }
        }
        return false;
    };

    // ==========================================
    // INITIALIZE READER MODE
    // ==========================================
    const onChapterEntered = () => {
        const path = window.location.pathname;
        if (path === lastChapterPath) return;
        lastChapterPath = path;
        userHasScrolledThisChapter = false;
        cancelAutoNextCountdown();

        if (pendingAutoScrollResume) {
            pendingAutoScrollResume = false;
            setTimeout(() => {
                if (isReaderActive && !userHasScrolledThisChapter && !isBossKeyActive) {
                    startAutoScroll(true);
                    showToast(`Resumed Auto-scroll (Speed ${scrollSpeed})`, 'play', '#38bdf8');
                }
            }, 1300);
        } else {
            tryRestoreChapterPosition();
        }
        setTimeout(updatePageBadgeAndProgress, 500);
    };

    const initReaderMode = () => {
        if (isReaderActive) return;
        isReaderActive = true;
        injectStyles();
        document.documentElement.style.setProperty('--zen-bar-color', userConfig.scroll.progressBarColor);
        applyAutoNightIfNeeded();
        applyVisualFilters();
        applyFitWidth();
        initFitWidthObserver();

        progressBar = document.createElement('div');
        progressBar.id = 'qol-progress-bar';
        document.body.appendChild(progressBar);

        pageBadge = document.createElement('div');
        pageBadge.id = 'zen-page-badge';
        document.body.appendChild(pageBadge);

        osdEl = document.createElement('div');
        osdEl.id = 'zen-osd';
        document.body.appendChild(osdEl);

        toast = document.createElement('div');
        toast.id = 'qol-toast';
        document.body.appendChild(toast);

        // Auto-Next Banner
        autoNextBar = document.createElement('div');
        autoNextBar.id = 'zen-autonext-bar';
        autoNextBar.appendChild(createSvg('skip', 16, 1.9));
        const nextText = document.createElement('span');
        nextText.id = 'zen-autonext-text';
        nextText.textContent = 'Next chapter...';
        const btnCancelNext = document.createElement('button');
        btnCancelNext.type = 'button';
        btnCancelNext.className = 'zen-autonext-btn';
        btnCancelNext.textContent = 'Cancel';
        btnCancelNext.addEventListener('click', () => {
            cancelAutoNextCountdown();
            stopAutoScroll(true);
        });
        const btnGoNext = document.createElement('button');
        btnGoNext.type = 'button';
        btnGoNext.className = 'zen-autonext-btn primary';
        btnGoNext.textContent = 'Next Now';
        btnGoNext.addEventListener('click', () => {
            cancelAutoNextCountdown();
            stopAutoScroll(true);
            pendingAutoScrollResume = true;
            navigateChapter('next');
        });
        autoNextBar.appendChild(nextText);
        autoNextBar.appendChild(btnCancelNext);
        autoNextBar.appendChild(btnGoNext);
        document.body.appendChild(autoNextBar);

        // Rest Overlay
        const initialBreakSec = (userConfig.timer.breakMinutes * 60) + userConfig.timer.breakSeconds;
        restOverlay = document.createElement('div');
        restOverlay.id = 'qol-rest-overlay';

        const restIcon = document.createElement('div');
        restIcon.className = 'zen-rest-icon';
        restIcon.appendChild(createSvg('coffee', 28, 1.8));
        const restTitle = document.createElement('h2');
        restTitle.textContent = 'Rest Your Eyes';
        const restDesc = document.createElement('p');
        restDesc.textContent = 'Look at an object at least 20 feet (6 meters) away to relax your eye muscles.';
        restCountdownEl = document.createElement('div');
        restCountdownEl.id = 'qol-rest-countdown';
        restCountdownEl.textContent = formatTime(initialBreakSec);

        const skipBtn = document.createElement('button');
        skipBtn.id = 'qol-rest-skip';
        skipBtn.type = 'button';
        const skipTxt = document.createElement('span');
        skipTxt.textContent = 'Skip Break';
        skipBtn.appendChild(skipTxt);
        skipBtn.appendChild(createSvg('skip', 14, 1.9));
        skipBtn.addEventListener('click', () => {
            isBreak = false;
            timeLeft = (userConfig.timer.workMinutes * 60) + userConfig.timer.workSeconds;
            restOverlay.classList.remove('active');
            updateTimerDisplay();
            showToast('Break skipped', 'skip', '#38bdf8');
        });

        restOverlay.appendChild(restIcon);
        restOverlay.appendChild(restTitle);
        restOverlay.appendChild(restDesc);
        restOverlay.appendChild(restCountdownEl);
        restOverlay.appendChild(skipBtn);
        document.body.appendChild(restOverlay);

        createSettingsPanel();
        ensureFallbackButton();

        floatCtlObserver = new MutationObserver(() => {
            if (floatCtlScanTimer) return;
            floatCtlScanTimer = setTimeout(() => {
                floatCtlScanTimer = null;
                syncAllUI();
                updatePageBadgeAndProgress();
            }, 180);
        });
        floatCtlObserver.observe(document.body, { childList: true, subtree: true });

        timeLeft = (userConfig.timer.workMinutes * 60) + userConfig.timer.workSeconds;
        isBreak = false;
        isTimerRunning = true;
        syncAllUI();

        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            if (!isReaderActive || !isTimerRunning) return;
            if (timeLeft > 0) {
                timeLeft--;
                updateTimerDisplay();
            } else {
                isBreak = !isBreak;
                playAlertSound(isBreak);
                if (isBreak) {
                    stopAutoScroll(true);
                    if (restOverlay) restOverlay.classList.add('active');
                } else if (restOverlay) {
                    restOverlay.classList.remove('active');
                }
                timeLeft = isBreak
                    ? (userConfig.timer.breakMinutes * 60) + userConfig.timer.breakSeconds
                    : (userConfig.timer.workMinutes * 60) + userConfig.timer.workSeconds;
                updateTimerDisplay();
            }
        }, 1000);

        onChapterEntered();
        setTimeout(() => showToast(`Zenith Reader v4.0 (${userConfig.shortcuts.toggleSettings})`, 'zenith', '#38bdf8'), 450);
    };

    // ==========================================
    // DESTROY / CLEANUP
    // ==========================================
    const destroyReaderMode = () => {
        if (!isReaderActive) return;
        isReaderActive = false;
        lastChapterPath = '';

        stopAutoScroll(true);
        clearInterval(timerInterval);
        clearTimeout(floatCtlScanTimer);
        clearTimeout(savePosTimer);
        floatCtlScanTimer = null;
        savePosTimer = null;
        restoreTabSpoof();

        document.querySelectorAll('.zen-floatctl-sep, .zen-float-btn, .zen-float-timer-btn').forEach((el) => el.remove());

        if (progressBar) { progressBar.remove(); progressBar = null; }
        if (pageBadge) { pageBadge.remove(); pageBadge = null; }
        if (autoNextBar) { autoNextBar.remove(); autoNextBar = null; }
        if (osdEl) { osdEl.remove(); osdEl = null; }
        if (toast) { toast.remove(); toast = null; }
        if (restOverlay) { restOverlay.remove(); restOverlay = null; }
        if (settingsPanel) { settingsPanel.remove(); settingsPanel = null; isPanelOpen = false; }
        if (fallbackTrigger) { fallbackTrigger.remove(); fallbackTrigger = null; }
        if (bossKeyOverlay) { bossKeyOverlay.remove(); bossKeyOverlay = null; isBossKeyActive = false; }
        if (visualFilterStyle) { visualFilterStyle.remove(); visualFilterStyle = null; }

        if (fitWidthObserver) { fitWidthObserver.disconnect(); fitWidthObserver = null; }
        if (floatCtlObserver) { floatCtlObserver.disconnect(); floatCtlObserver = null; }
        document.body.classList.remove('force-fit');

        if (isZenMode) {
            isZenMode = false;
            document.body.classList.remove('zen-mode');
        }
    };

    // ==========================================
    // URL CHANGE HANDLING (SPA)
    // ==========================================
    const handleUrlChange = () => {
        if (isReaderPage()) {
            initReaderMode();
            onChapterEntered();
            syncAllUI();
        } else {
            destroyReaderMode();
        }
    };

    const patchHistoryState = (method) => {
        const original = history[method];
        return function (...args) {
            const result = original.apply(this, args);
            window.dispatchEvent(new Event('locationchange'));
            return result;
        };
    };

    history.pushState = patchHistoryState('pushState');
    history.replaceState = patchHistoryState('replaceState');

    window.addEventListener('popstate', () => window.dispatchEvent(new Event('locationchange')));
    window.addEventListener('locationchange', handleUrlChange);
    handleUrlChange();

    // ==========================================
    // GLOBAL EVENT LISTENERS
    // ==========================================
    // Auto-retry broken manga images when load error occurs
    document.addEventListener('error', (e) => {
        if (!isReaderActive || !userConfig.display.autoRetryImages) return;
        const target = e.target;
        if (!target || target.tagName !== 'IMG') return;
        if (!target.classList.contains('rpage-page__img') && !target.closest('.rpage')) return;
        const count = parseInt(target.dataset.zenRetry || '0', 10);
        if (count >= 3) return;
        const delay = count === 0 ? 1400 : count === 1 ? 3200 : 5500;
        setTimeout(() => {
            if (isReaderActive && target.isConnected && target.naturalWidth === 0) {
                reloadSingleImage(target);
            }
        }, delay);
    }, true);

    window.addEventListener('scroll', () => {
        if (!isReaderActive) return;
        updatePageBadgeAndProgress();
        scheduleSavePosition();
    }, true);

    window.addEventListener('wheel', (e) => {
        if (!isReaderActive || !e.isTrusted || isBossKeyActive) return;
        userHasScrolledThisChapter = true;

        // Shift + Wheel: adjust Auto-scroll speed in 0.5 increments
        if (e.shiftKey && !e.ctrlKey && Math.abs(e.deltaY) >= 2) {
            if (e.target && e.target.closest && e.target.closest('#zen-settings-panel')) return;
            e.preventDefault();
            e.stopPropagation();
            changeScrollSpeed(e.deltaY < 0 ? 0.5 : -0.5);
            return;
        }

        // Scroll up while Auto-scroll is running: pause briefly & cancel next-chapter countdown
        if (e.deltaY < -5) {
            if (autoNextTimer) cancelAutoNextCountdown();
            if (autoScrollRaf !== null && userConfig.scroll.smartPause) {
                smartPauseUntil = Date.now() + 2000;
            }
        }
    }, { passive: false, capture: true });

    window.addEventListener('touchstart', (e) => {
        if (!isReaderActive || !e.isTrusted) return;
        userHasScrolledThisChapter = true;
        if (autoScrollRaf !== null && userConfig.scroll.smartPause) {
            smartPauseUntil = Date.now() + 2200;
        }
    }, { passive: true, capture: true });

    window.addEventListener('resize', () => {
        if (isPanelOpen) positionSettingsPanel();
    });

    document.addEventListener('fullscreenchange', () => {
        if (isBossKeyActive && bossEnteredFullscreen && !document.fullscreenElement) {
            isBossKeyActive = false;
            hideBossKeyOverlay(true);
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (isPanelOpen && settingsPanel && !settingsPanel.contains(e.target)) {
            if (!(activeAnchorBtn && activeAnchorBtn.contains(e.target))) {
                setPanelOpen(false);
            }
        }
    });

    window.addEventListener('mousedown', (e) => {
        if (!isReaderActive || isBreak) return;
        if (e.button === 1 && userConfig.bossKey.enabled) {
            if (!isBossKeyActive && e.target && e.target.closest && e.target.closest('a, button, input, select, textarea, #zen-settings-panel')) {
                return;
            }
            e.preventDefault();
            toggleBossKey();
            return;
        }
        if (e.button === 3 || e.button === 4) e.preventDefault();
    });

    window.addEventListener('mouseup', (e) => {
        if (!isReaderActive || isBreak || isBossKeyActive) return;
        if (e.button === 3) {
            e.preventDefault();
            navigateChapter('prev');
        } else if (e.button === 4) {
            e.preventDefault();
            navigateChapter('next');
        }
    });

    // ==========================================
    // UNIFIED KEYBOARD ROUTER
    // ==========================================
    window.addEventListener('keydown', (e) => {
        if (!isReaderActive) return;

        // Boss Key shortcut (works to toggle ON and OFF)
        const bossKeySc = (userConfig.shortcuts.bossKey || '').toLowerCase();
        if (bossKeySc && e.key.toLowerCase() === bossKeySc && !e.ctrlKey && !e.altKey && !e.metaKey) {
            if (!isTyping(e.target) && userConfig.bossKey.enabled) {
                e.preventDefault();
                toggleBossKey();
                return;
            }
        }

        if (e.key === 'Escape') {
            if (isBossKeyActive) {
                e.preventDefault();
                toggleBossKey();
                return;
            }
            if (autoNextTimer) {
                e.preventDefault();
                cancelAutoNextCountdown();
                return;
            }
            if (isPanelOpen) {
                setPanelOpen(false);
                return;
            }
        }

        if (isBossKeyActive) return;

        const settingsKey = userConfig.shortcuts.toggleSettings;
        if (e.key === settingsKey || e.key.toLowerCase() === settingsKey.toLowerCase()) {
            if (!isTyping(e.target)) {
                e.preventDefault();
                toggleSettingsPanel();
                return;
            }
        }

        if (isPanelOpen || isTyping(e.target) || isBreak) return;

        // Screenshot current manga page: Shift + S
        if (e.code === 'KeyS' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            captureCurrentMangaPage();
            return;
        }

        const pressedKey = e.key.toLowerCase();
        const sc = userConfig.shortcuts;

        if (pressedKey === ' ' && autoNextTimer) {
            e.preventDefault();
            cancelAutoNextCountdown();
            stopAutoScroll(true);
            showToast('Cancelled auto next chapter', 'stop', '#9aa4b2');
            return;
        }

        if (pressedKey === sc.prevChapter) {
            navigateChapter('prev');
        } else if (pressedKey === sc.nextChapter) {
            navigateChapter('next');
        } else if (pressedKey === sc.scrollToTop) {
            e.preventDefault();
            userHasScrolledThisChapter = true;
            getScrollContainer().scrollTo({ top: 0, behavior: 'smooth' });
        } else if (pressedKey === sc.scrollToBottom) {
            e.preventDefault();
            userHasScrolledThisChapter = true;
            const container = getScrollContainer();
            const targetTop = container === window ? document.body.scrollHeight : container.scrollHeight;
            container.scrollTo({ top: targetTop, behavior: 'smooth' });
        } else if (pressedKey === 'pagedown' || pressedKey === ' ') {
            e.preventDefault();
            userHasScrolledThisChapter = true;
            const container = getScrollContainer();
            const scrollAmount = window.innerHeight - (userConfig.scroll.overlapPx || 50);
            if (container === window) window.scrollBy({ top: scrollAmount, behavior: 'smooth' });
            else container.scrollBy({ top: scrollAmount, behavior: 'smooth' });
        } else if (pressedKey === 'pageup') {
            e.preventDefault();
            userHasScrolledThisChapter = true;
            const container = getScrollContainer();
            const scrollAmount = window.innerHeight - (userConfig.scroll.overlapPx || 50);
            if (container === window) window.scrollBy({ top: -scrollAmount, behavior: 'smooth' });
            else container.scrollBy({ top: -scrollAmount, behavior: 'smooth' });
        } else if (pressedKey === sc.toggleAutoScroll) {
            toggleAutoScroll();
        } else if (pressedKey === sc.speedUp || pressedKey === '=') {
            changeScrollSpeed(0.5);
        } else if (pressedKey === sc.speedDown || pressedKey === '_') {
            changeScrollSpeed(-0.5);
        } else if (pressedKey === sc.toggleZenMode) {
            toggleZenMode();
        } else if (pressedKey === sc.toggleComments) {
            toggleComments();
        }
    });
})();
