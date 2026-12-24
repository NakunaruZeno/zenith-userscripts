// ==UserScript==
// @name         UIT Zenith Workspace
// @name:vi      UIT Zenith Workspace — Giao diện & Bộ công cụ UIT
// @namespace    http://tampermonkey.net/
// @version      1.0
// @license      MIT
// @description  Minimalist Obsidian & Washi Paper workspace and unified 6-in-1 automation suite for UIT students: Courses Themes, Portal Weekly Schedule Sync, Live Moodle Deadlines, Command Palette (Ctrl+K), Pomodoro/Notes/GPA, File Open/Download Toggle, Unified SSO Auto Login, Safe LimeSurvey Helper, DKHP Auto Enroll, and Quiz & H5P AI Bridge.
// @description:vi Giao diện Obsidian Dark & Giấy Washi chống chói cho UIT Courses, đồng bộ Lịch tuần Portal, Deadline Moodle trực tiếp, Command Palette (Ctrl+K), Pomodoro/Ghi chú/GPA, Mở/Tải file, Auto Login SSO, Khảo sát, ĐKHP tự động và Quiz & H5P AI Bridge.
// @author       NakunaruZeno
// @match        https://courses.uit.edu.vn/*
// @match        https://portal.uit.edu.vn/*
// @match        https://student.uit.edu.vn/*
// @match        https://daa.uit.edu.vn/*
// @match        https://sso.uit.edu.vn/*
// @match        https://dkhp.uit.edu.vn/*
// @match        https://survey.uit.edu.vn/*
// @match        https://www.google.com/search*
// @match        https://gemini.google.com/*
// @allFrames    true
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        window.close
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const IS_TOP = window.self === window.top;
    const HOST = window.location.hostname.toLowerCase();
    const PATH = window.location.pathname;

    const SITE = {
        courses: HOST.includes('courses.uit.edu.vn'),
        portal: HOST.includes('portal.uit.edu.vn'),
        student: HOST.includes('student.uit.edu.vn') || HOST.includes('daa.uit.edu.vn'),
        sso: HOST.includes('sso.uit.edu.vn'),
        dkhp: HOST.includes('dkhp.uit.edu.vn'),
        survey: HOST.includes('survey.uit.edu.vn'),
        google: HOST.includes('google.com') && PATH === '/search',
        gemini: HOST === 'gemini.google.com'
    };

    // Subframes only run inside Moodle Quiz/H5P (to attach Copy/Bridge controls inside H5P iframes)
    const IS_QUIZ_OR_H5P_FRAME =
        SITE.courses &&
        (PATH.startsWith('/mod/quiz/') ||
            PATH.startsWith('/mod/h5pactivity/') ||
            PATH.startsWith('/h5p/') ||
            PATH.includes('/pluginfile.php/') ||
            document.querySelector('.h5p-question, .h5p-content, div.que') !== null);

    if (!IS_TOP && !IS_QUIZ_OR_H5P_FRAME) return;

    // =========================================================================
    // 1. STORAGE & CONFIGURATION (CROSS-SUBDOMAIN VIA GM STORAGE)
    // =========================================================================
    const KEYS = {
        CONFIG: 'uit_zenith_config_v1',
        TKB: 'uit_zenith_tkb_v1',
        DEADLINES_CUSTOM: 'uit_zenith_deadlines_custom_v1',
        DEADLINES_DONE: 'uit_zenith_deadlines_done_v1',
        TODOS: 'uit_zenith_todos_v1',
        NOTES: 'uit_zenith_notes_v1',
        POMO: 'uit_zenith_pomo_v1',
        GPA: 'uit_zenith_gpa_v1',
        AUTH: 'uit_zenith_auth_v1',
        AUTH_KEY: 'uit_zenith_auth_key_v1',
        DKHP_CODES: 'uit_zenith_dkhp_codes_v1',
        BRIDGE_TASK: 'uit_zenith_bridge_task_v1',
        BRIDGE_RES: 'uit_zenith_bridge_res_v1',
        HB_GOOGLE: 'uit_zenith_hb_google_v1',
        HB_GEMINI: 'uit_zenith_hb_gemini_v1',
        LAST_GOOGLE: 'uit_zenith_last_google_v1',
        LAST_GEMINI: 'uit_zenith_last_gemini_v1'
    };

    const DEFAULT_CONFIG = {
        themeMode: 'dark', // 'dark' (Obsidian) | 'washi' (Warm Washi Paper) | 'native' (Moodle Default)
        dashboardHero: true,
        dashboardHeroCollapsed: false,
        fileMode: 'open', // 'open' | 'download'
        autoLogin: true,
        surveyHelper: true,
        surveyAutoAdvance: false,
        surveyScalePreset: '4-5', // '4-5' | '3-4' | 'max'
        surveyAutoClose: false,
        dkhpHelper: true,
        dkhpMinSec: 5,
        dkhpMaxSec: 8,
        quizBridge: true,
        quizBridgeTarget: 'google_ai', // 'google_ai' | 'gemini'
        quizAutoFill: true,
        quizCopyWithPrompt: false,
        quizGeminiUrl: '',
        profileName: '',
        profileId: ''
    };

    function clamp(val, min, max, fallback) {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function gmGet(key, fallback) {
        try {
            const val = GM_getValue(key, undefined);
            return val === undefined ? fallback : val;
        } catch {
            return fallback;
        }
    }

    function gmSet(key, val) {
        try {
            GM_setValue(key, val);
        } catch { }
    }

    function gmDel(key) {
        try {
            GM_deleteValue(key);
        } catch { }
    }

    function loadConfig() {
        const saved = gmGet(KEYS.CONFIG, {});
        const merged = Object.assign({}, DEFAULT_CONFIG, saved && typeof saved === 'object' ? saved : {});
        // Migrate legacy boolean darkTheme -> themeMode
        if (!['dark', 'washi', 'native'].includes(merged.themeMode)) {
            merged.themeMode = saved && saved.darkTheme === false ? 'washi' : 'dark';
        }
        delete merged.darkTheme;
        merged.fileMode = merged.fileMode === 'download' ? 'download' : 'open';
        merged.quizBridgeTarget = merged.quizBridgeTarget === 'gemini' ? 'gemini' : 'google_ai';
        merged.surveyScalePreset = ['4-5', '3-4', 'max'].includes(merged.surveyScalePreset)
            ? merged.surveyScalePreset
            : '4-5';
        merged.dkhpMinSec = Math.round(clamp(merged.dkhpMinSec, 2, 60, 5));
        merged.dkhpMaxSec = Math.round(clamp(merged.dkhpMaxSec, merged.dkhpMinSec + 1, 120, 8));
        for (const k of [
            'dashboardHero',
            'dashboardHeroCollapsed',
            'autoLogin',
            'surveyHelper',
            'surveyAutoAdvance',
            'surveyAutoClose',
            'dkhpHelper',
            'quizBridge',
            'quizAutoFill',
            'quizCopyWithPrompt'
        ]) {
            merged[k] = Boolean(merged[k]);
        }
        return merged;
    }

    let config = loadConfig();

    function saveConfig() {
        gmSet(KEYS.CONFIG, config);
    }

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function debounce(fn, wait = 180) {
        let timer = null;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), wait);
        };
    }

    function todayISO() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    // =========================================================================
    // 2. PURE DOM HELPERS & MONOCHROME SVG ICON SYSTEM (ZERO innerHTML / EMOJI)
    // =========================================================================
    const SVG_NS = 'http://www.w3.org/2000/svg';

    const ICONS = {
        zenith: [
            ['polygon', { points: '12 2 2 7 12 12 22 7 12 2' }],
            ['polyline', { points: '2 17 12 22 22 17' }],
            ['polyline', { points: '2 12 12 17 22 12' }]
        ],
        search: [
            ['circle', { cx: 11, cy: 11, r: 8 }],
            ['line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }]
        ],
        sun: [
            ['circle', { cx: 12, cy: 12, r: 4 }],
            ['path', { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' }]
        ],
        moon: [
            ['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }]
        ],
        download: [
            ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
            ['polyline', { points: '7 10 12 15 17 10' }],
            ['line', { x1: 12, y1: 15, x2: 12, y2: 3 }]
        ],
        external: [
            ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
            ['polyline', { points: '15 3 21 3 21 9' }],
            ['line', { x1: 10, y1: 14, x2: 21, y2: 3 }]
        ],
        calendar: [
            ['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2 }],
            ['line', { x1: 16, y1: 2, x2: 16, y2: 6 }],
            ['line', { x1: 8, y1: 2, x2: 8, y2: 6 }],
            ['line', { x1: 3, y1: 10, x2: 21, y2: 10 }]
        ],
        clock: [
            ['circle', { cx: 12, cy: 12, r: 10 }],
            ['polyline', { points: '12 6 12 12 16 14' }]
        ],
        check: [
            ['polyline', { points: '20 6 9 17 4 12' }]
        ],
        copy: [
            ['rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }],
            ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]
        ],
        plus: [
            ['line', { x1: 12, y1: 5, x2: 12, y2: 19 }],
            ['line', { x1: 5, y1: 12, x2: 19, y2: 12 }]
        ],
        x: [
            ['line', { x1: 18, y1: 6, x2: 6, y2: 18 }],
            ['line', { x1: 6, y1: 6, x2: 18, y2: 18 }]
        ],
        trash: [
            ['polyline', { points: '3 6 5 6 21 6' }],
            ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }],
            ['path', { d: 'M10 11v6M14 11v6' }]
        ],
        sliders: [
            ['line', { x1: 4, y1: 6, x2: 20, y2: 6 }],
            ['line', { x1: 4, y1: 12, x2: 20, y2: 12 }],
            ['line', { x1: 4, y1: 18, x2: 20, y2: 18 }],
            ['circle', { cx: 9, cy: 6, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 15, cy: 12, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 11, cy: 18, r: 2, fill: 'currentColor' }]
        ],
        key: [
            ['circle', { cx: 7.5, cy: 15.5, r: 5.5 }],
            ['path', { d: 'm21 2-9.6 9.6' }],
            ['path', { d: 'm15.5 7.5 3 3L22 7l-3-3' }]
        ],
        eye: [
            ['path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z' }],
            ['circle', { cx: 12, cy: 12, r: 3 }]
        ],
        eyeOff: [
            ['path', { d: 'M9.88 9.88a3 3 0 1 0 4.24 4.24' }],
            ['path', { d: 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68' }],
            ['path', { d: 'M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61' }],
            ['line', { x1: 2, y1: 2, x2: 22, y2: 22 }]
        ],
        refresh: [
            ['path', { d: 'M3 12a9 9 0 0 1 15.5-6.36L21 8' }],
            ['polyline', { points: '21 3 21 8 16 8' }],
            ['path', { d: 'M21 12a9 9 0 0 1-15.5 6.36L3 16' }],
            ['polyline', { points: '3 21 3 16 8 16' }]
        ],
        chevronDown: [
            ['polyline', { points: '6 9 12 15 18 9' }]
        ],
        chevronUp: [
            ['polyline', { points: '18 15 12 9 6 15' }]
        ],
        book: [
            ['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }]
        ],
        note: [
            ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
            ['polyline', { points: '14 2 14 8 20 8' }],
            ['line', { x1: 16, y1: 13, x2: 8, y2: 13 }],
            ['line', { x1: 16, y1: 17, x2: 8, y2: 17 }]
        ],
        calc: [
            ['rect', { x: 4, y: 2, width: 16, height: 20, rx: 2 }],
            ['line', { x1: 8, y1: 6, x2: 16, y2: 6 }],
            ['line', { x1: 8, y1: 11, x2: 8.01, y2: 11 }],
            ['line', { x1: 12, y1: 11, x2: 12.01, y2: 11 }],
            ['line', { x1: 16, y1: 11, x2: 16.01, y2: 11 }],
            ['line', { x1: 8, y1: 16, x2: 8.01, y2: 16 }],
            ['line', { x1: 12, y1: 16, x2: 16, y2: 16 }]
        ],
        zap: [
            ['polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' }]
        ],
        clipboard: [
            ['rect', { x: 8, y: 2, width: 8, height: 4, rx: 1 }],
            ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }]
        ],
        play: [
            ['polygon', { points: '6 4 20 12 6 20 6 4', fill: 'currentColor' }]
        ],
        pause: [
            ['rect', { x: 6, y: 4, width: 4, height: 16, fill: 'currentColor' }],
            ['rect', { x: 14, y: 4, width: 4, height: 16, fill: 'currentColor' }]
        ],
        spark: [
            ['path', { d: 'M12 3v3m0 12v3M3 12h3m12 0h3m-2.6-6.4-2.1 2.1m-6.6 6.6-2.1 2.1m0-10.8 2.1 2.1m6.6 6.6 2.1 2.1' }]
        ]
    };

    function createSvg(name, size = 15, strokeWidth = 1.75, doc = document) {
        const svg = doc.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', String(strokeWidth));
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const shapes = ICONS[name] || ICONS.zenith;
        for (const [tag, attrs] of shapes) {
            const el = doc.createElementNS(SVG_NS, tag);
            for (const [k, v] of Object.entries(attrs)) {
                el.setAttribute(k, String(v));
            }
            svg.appendChild(el);
        }
        return svg;
    }

    function clearEl(el) {
        while (el && el.firstChild) el.removeChild(el.firstChild);
    }

    function h(tag, props, children, doc = document) {
        const el = doc.createElement(tag);
        if (props) {
            for (const [k, v] of Object.entries(props)) {
                if (v === undefined || v === null) continue;
                if (k === 'className') el.className = v;
                else if (k === 'text') el.textContent = String(v);
                else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
                else if (k === 'dataset' && typeof v === 'object') {
                    for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = String(dv);
                } else if (k.startsWith('on') && typeof v === 'function') {
                    el.addEventListener(k.slice(2).toLowerCase(), v);
                } else {
                    el.setAttribute(k, String(v));
                }
            }
        }
        if (children !== undefined && children !== null) {
            const list = Array.isArray(children) ? children : [children];
            for (const child of list) {
                if (child === undefined || child === null || child === false) continue;
                if (typeof child === 'string' || typeof child === 'number') {
                    el.appendChild(doc.createTextNode(String(child)));
                } else {
                    el.appendChild(child);
                }
            }
        }
        return el;
    }

    function playChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') ctx.resume().catch(() => { });
            const now = ctx.currentTime;
            const notes = [587.33, 880.0];
            notes.forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + i * 0.14);
                gain.gain.setValueAtTime(0.18, now + i * 0.14);
                gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.38);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + i * 0.14);
                osc.stop(now + i * 0.14 + 0.4);
            });
        } catch { }
    }

    // =========================================================================
    // 3. TOAST NOTIFICATION SYSTEM (SHARED ACROSS ALL UIT PAGES)
    // =========================================================================
    let toastTimer = null;

    function ensureBaseZenithStyles() {
        if (document.getElementById('uit-zenith-core-css')) return;
        const css = `
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

            :root {
                --zn-canvas: #09090b;
                --zn-surface: #111114;
                --zn-elevated: #18181b;
                --zn-hover: #1f1f23;
                --zn-border: #27272a;
                --zn-border-hover: #3f3f46;
                --zn-border-subtle: rgba(255, 255, 255, 0.06);
                --zn-text: #fafafa;
                --zn-text-2: #a1a1aa;
                --zn-text-3: #8e8e98;
                --zn-accent: #38bdf8;
                --zn-accent-strong: #2563eb;
                --zn-accent-strong-hover: #1d4ed8;
                --zn-accent-soft: rgba(56, 189, 248, 0.12);
                --zn-success: #22c55e;
                --zn-success-fg: #4ade80;
                --zn-success-soft: rgba(34, 197, 94, 0.12);
                --zn-warn: #f59e0b;
                --zn-warn-fg: #fbbf24;
                --zn-warn-soft: rgba(245, 158, 11, 0.12);
                --zn-danger: #ef4444;
                --zn-danger-fg: #f87171;
                --zn-danger-soft: rgba(239, 68, 68, 0.12);
                --zn-info-fg: #7dd3fc;
                --zn-toast-bg: #141418;
                --zn-toast-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
                --zn-scroll-track: transparent;
                --zn-scroll-thumb: #27272a;
                --zn-scroll-thumb-hover: #3f3f46;
                --zn-font: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                --zn-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
                --zn-r-sm: 6px;
                --zn-r-md: 10px;
                --zn-r-lg: 12px;
                --zn-ease: cubic-bezier(0.2, 0, 0, 1);
            }

            /* Warm Japanese Washi Paper Tokens (Anti-Glare Light Mode) */
            html.uit-zenith-washi {
                --zn-canvas: #f3eee4;
                --zn-surface: #faf7f0;
                --zn-elevated: #ede7da;
                --zn-hover: #e5decb;
                --zn-border: #d7cebc;
                --zn-border-hover: #bfb39c;
                --zn-border-subtle: rgba(60, 48, 30, 0.09);
                --zn-text: #1f1c18;
                --zn-text-2: #575046;
                --zn-text-3: #6f675b;
                --zn-accent: #1d4ed8;
                --zn-accent-strong: #1e40af;
                --zn-accent-strong-hover: #1e3a8a;
                --zn-accent-soft: rgba(29, 78, 216, 0.10);
                --zn-success: #15803d;
                --zn-success-fg: #166534;
                --zn-success-soft: rgba(21, 128, 61, 0.11);
                --zn-warn: #b45309;
                --zn-warn-fg: #92400e;
                --zn-warn-soft: rgba(180, 83, 9, 0.12);
                --zn-danger: #b91c1c;
                --zn-danger-fg: #991b1b;
                --zn-danger-soft: rgba(185, 28, 28, 0.10);
                --zn-info-fg: #1d4ed8;
                --zn-toast-bg: #faf7f0;
                --zn-toast-shadow: 0 10px 28px rgba(45, 36, 22, 0.16);
                --zn-scroll-track: #ede7da;
                --zn-scroll-thumb: #cbc1ad;
                --zn-scroll-thumb-hover: #b2a58c;
            }

            /* Native Moodle Light Harmonization (when user chooses Moodle Default) */
            html.uit-zenith-native-light {
                --zn-canvas: #f8fafc;
                --zn-surface: #ffffff;
                --zn-elevated: #f1f5f9;
                --zn-hover: #e2e8f0;
                --zn-border: #cbd5e1;
                --zn-border-hover: #94a3b8;
                --zn-border-subtle: rgba(15, 23, 42, 0.08);
                --zn-text: #0f172a;
                --zn-text-2: #475569;
                --zn-text-3: #64748b;
                --zn-accent: #1d4ed8;
                --zn-accent-strong: #2563eb;
                --zn-accent-strong-hover: #1d4ed8;
                --zn-accent-soft: rgba(37, 99, 235, 0.10);
                --zn-success: #15803d;
                --zn-success-fg: #166534;
                --zn-success-soft: rgba(21, 128, 61, 0.10);
                --zn-warn: #b45309;
                --zn-warn-fg: #92400e;
                --zn-warn-soft: rgba(180, 83, 9, 0.11);
                --zn-danger: #dc2626;
                --zn-danger-fg: #b91c1c;
                --zn-danger-soft: rgba(220, 38, 38, 0.10);
                --zn-info-fg: #1d4ed8;
                --zn-toast-bg: #ffffff;
                --zn-toast-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);
                --zn-scroll-track: #f1f5f9;
                --zn-scroll-thumb: #cbd5e1;
                --zn-scroll-thumb-hover: #94a3b8;
            }

            .zn-root, .zn-root * {
                box-sizing: border-box;
                font-family: var(--zn-font);
            }
            .zn-root ::-webkit-scrollbar { width: 6px; height: 6px; }
            .zn-root ::-webkit-scrollbar-track { background: var(--zn-scroll-track); border-radius: 999px; }
            .zn-root ::-webkit-scrollbar-thumb { background: var(--zn-scroll-thumb); border-radius: 999px; }
            .zn-root ::-webkit-scrollbar-thumb:hover { background: var(--zn-scroll-thumb-hover); }
            .zn-root button:focus-visible,
            .zn-root input:focus-visible,
            .zn-root select:focus-visible,
            .zn-root textarea:focus-visible,
            .zn-root a:focus-visible {
                outline: 2px solid var(--zn-accent) !important;
                outline-offset: 2px !important;
            }
            .zn-mono {
                font-family: var(--zn-mono) !important;
                font-variant-numeric: tabular-nums;
            }

            /* Toast */
            #zn-toast {
                position: fixed;
                bottom: 20px;
                left: 50%;
                transform: translateX(-50%) translateY(10px);
                z-index: 2147483647;
                background: var(--zn-toast-bg);
                color: var(--zn-text);
                border: 1px solid var(--zn-border);
                border-radius: 999px;
                padding: 8px 14px;
                display: inline-flex;
                align-items: center;
                gap: 8px;
                font-family: var(--zn-font);
                font-size: 13px;
                font-weight: 500;
                box-shadow: var(--zn-toast-shadow);
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.16s var(--zn-ease), transform 0.16s var(--zn-ease);
                max-width: min(92vw, 480px);
            }
            #zn-toast.visible {
                opacity: 1;
                transform: translateX(-50%) translateY(0);
            }

            /* Navbar Controls (Courses) */
            #zn-nav-cluster {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                margin-right: 10px;
            }
            .zn-nav-btn {
                height: 32px;
                padding: 0 10px;
                border-radius: 8px;
                border: 1px solid var(--zn-border);
                background: var(--zn-surface);
                color: var(--zn-text);
                font-family: var(--zn-font);
                font-size: 12.5px;
                font-weight: 500;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                cursor: pointer;
                transition: background 0.15s var(--zn-ease), border-color 0.15s var(--zn-ease), color 0.15s var(--zn-ease);
                white-space: nowrap;
            }
            .zn-nav-btn:hover {
                background: var(--zn-hover);
                border-color: var(--zn-border-hover);
            }
            .zn-nav-btn[aria-pressed="true"] {
                border-color: var(--zn-accent);
                color: var(--zn-accent);
                background: var(--zn-accent-soft);
            }
            .zn-nav-icon-btn {
                width: 32px;
                height: 32px;
                padding: 0;
                justify-content: center;
            }
            .zn-kbd {
                font-family: var(--zn-mono);
                font-size: 10.5px;
                font-weight: 500;
                color: var(--zn-text-2);
                background: var(--zn-elevated);
                border: 1px solid var(--zn-border);
                border-radius: 4px;
                padding: 1px 5px;
                line-height: 1.3;
            }
            @media (max-width: 560px) {
                #zn-nav-cluster .zn-kbd {
                    display: none;
                }
                #zn-nav-cluster {
                    gap: 4px;
                    margin-right: 4px;
                }
            }
            .zn-dot {
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: var(--zn-success);
                flex-shrink: 0;
            }
            .zn-dot.warn { background: var(--zn-warn); }
            .zn-dot.danger { background: var(--zn-danger); }
            .zn-dot.info { background: var(--zn-accent); }
            .zn-dot.muted { background: var(--zn-text-3); }

            /* Compact Hero Workspace (Dashboard only) */
            #zn-hero {
                background: var(--zn-surface);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-lg);
                margin-bottom: 20px;
                color: var(--zn-text);
                overflow: hidden;
            }
            .zn-hero-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 10px 12px;
                padding: 12px 16px;
                border-bottom: 1px solid var(--zn-border-subtle);
            }
            @media (max-width: 640px) {
                .zn-hero-brand {
                    flex: 1 1 100%;
                    justify-content: space-between;
                }
                .zn-hero-actions {
                    width: 100%;
                    justify-content: flex-start;
                    flex-wrap: wrap;
                }
                .zn-hero-actions > button:last-child {
                    margin-left: auto;
                }
            }
            #zn-hero.collapsed .zn-hero-bar {
                border-bottom: none;
            }
            #zn-hero.collapsed .zn-hero-grid {
                display: none;
            }
            .zn-hero-brand {
                display: flex;
                align-items: center;
                gap: 10px;
                min-width: 0;
            }
            .zn-hero-heading {
                font-size: 14px;
                font-weight: 600;
                color: var(--zn-text);
                letter-spacing: -0.015em;
                margin: 0;
                white-space: nowrap;
            }
            .zn-hero-meta {
                font-size: 12px;
                color: var(--zn-text-2);
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .zn-hero-actions {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
            }
            .zn-hero-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
            }
            @media (max-width: 960px) {
                .zn-hero-grid {
                    grid-template-columns: 1fr;
                }
            }
            .zn-hero-col {
                padding: 16px;
                display: flex;
                flex-direction: column;
                gap: 12px;
                min-width: 0;
            }
            .zn-hero-col:first-child {
                border-right: 1px solid var(--zn-border-subtle);
            }
            @media (max-width: 960px) {
                .zn-hero-col:first-child {
                    border-right: none;
                    border-bottom: 1px solid var(--zn-border-subtle);
                }
            }
            .zn-col-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
            }
            .zn-col-title {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                font-size: 13px;
                font-weight: 600;
                color: var(--zn-text);
                margin: 0;
            }
            .zn-pill {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                font-size: 11px;
                font-weight: 500;
                padding: 2px 8px;
                border-radius: 999px;
                background: var(--zn-elevated);
                border: 1px solid var(--zn-border);
                color: var(--zn-text-2);
                white-space: nowrap;
            }
            .zn-pill.success { background: var(--zn-success-soft); border-color: rgba(34, 197, 94, 0.3); color: var(--zn-success-fg); }
            .zn-pill.warn { background: var(--zn-warn-soft); border-color: rgba(245, 158, 11, 0.32); color: var(--zn-warn-fg); }
            .zn-pill.danger { background: var(--zn-danger-soft); border-color: rgba(239, 68, 68, 0.3); color: var(--zn-danger-fg); }
            .zn-pill.info { background: var(--zn-accent-soft); border-color: rgba(56, 189, 248, 0.32); color: var(--zn-info-fg); }

            /* Clean List Rows (no nested card stacks, hairline borders only) */
            .zn-list {
                display: flex;
                flex-direction: column;
                gap: 8px;
                max-height: 270px;
                overflow-y: auto;
                padding-right: 4px;
                scrollbar-width: thin;
                scrollbar-color: var(--zn-scroll-thumb) var(--zn-scroll-track);
            }
            .zn-row-item {
                background: var(--zn-elevated);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-md);
                padding: 11px 13px;
                display: flex;
                flex-direction: column;
                gap: 6px;
                transition: background 0.15s var(--zn-ease), border-color 0.15s var(--zn-ease);
            }
            .zn-row-item:hover {
                background: var(--zn-hover);
                border-color: var(--zn-border-hover);
            }
            .zn-row-item.done {
                opacity: 0.52;
            }
            .zn-row-item.done .zn-row-title {
                text-decoration: line-through;
            }
            .zn-row-top {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 10px;
            }
            .zn-row-title {
                font-size: 13px;
                font-weight: 600;
                color: var(--zn-text);
                line-height: 1.4;
                text-decoration: none !important;
                word-break: break-word;
            }
            .zn-row-title:hover {
                color: var(--zn-accent);
            }
            .zn-row-sub {
                font-size: 12px;
                color: var(--zn-text-2);
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 8px;
            }

            /* Segmented Control */
            .zn-seg {
                display: flex;
                align-items: center;
                gap: 3px;
                background: var(--zn-canvas);
                border: 1px solid var(--zn-border);
                border-radius: 8px;
                padding: 3px;
            }
            .zn-seg-btn {
                flex: 1;
                border: none;
                background: transparent;
                color: var(--zn-text-2);
                font-family: var(--zn-font);
                font-size: 11.5px;
                font-weight: 500;
                padding: 5px 8px;
                border-radius: 6px;
                cursor: pointer;
                transition: background 0.15s var(--zn-ease), color 0.15s var(--zn-ease);
                white-space: nowrap;
            }
            .zn-seg-btn:hover {
                color: var(--zn-text);
            }
            .zn-seg-btn[aria-pressed="true"],
            .zn-seg-btn[aria-selected="true"] {
                background: var(--zn-elevated);
                color: var(--zn-text);
                box-shadow: inset 0 0 0 1px var(--zn-border);
            }

            /* Inline Add Deadline Form */
            .zn-inline-form {
                display: none;
                flex-direction: column;
                gap: 8px;
                padding: 10px;
                background: var(--zn-canvas);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-md);
            }
            .zn-inline-form.open {
                display: flex;
            }
            .zn-inline-row {
                display: flex;
                gap: 6px;
            }

            /* Shared Buttons & Inputs */
            .zn-btn {
                height: 30px;
                padding: 0 10px;
                border-radius: 7px;
                border: 1px solid var(--zn-border);
                background: var(--zn-elevated);
                color: var(--zn-text);
                font-family: var(--zn-font);
                font-size: 12px;
                font-weight: 500;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                cursor: pointer;
                text-decoration: none !important;
                transition: background 0.15s var(--zn-ease), border-color 0.15s var(--zn-ease), color 0.15s var(--zn-ease);
                white-space: nowrap;
            }
            .zn-btn:hover {
                background: var(--zn-hover);
                border-color: #3f3f46;
                color: var(--zn-text);
            }
            .zn-btn.primary {
                background: var(--zn-accent-strong);
                border-color: var(--zn-accent-strong);
                color: #ffffff;
            }
            .zn-btn.primary:hover {
                background: #1d4ed8;
                border-color: #1d4ed8;
            }
            .zn-btn.danger {
                background: var(--zn-danger-soft);
                border-color: rgba(239, 68, 68, 0.35);
                color: #fca5a5;
            }
            .zn-btn.danger:hover {
                background: rgba(239, 68, 68, 0.22);
            }
            .zn-btn.ghost {
                background: transparent;
                border-color: transparent;
                color: var(--zn-text-2);
            }
            .zn-btn.ghost:hover {
                background: var(--zn-hover);
                color: var(--zn-text);
            }
            .zn-btn.sm {
                height: 26px;
                padding: 0 8px;
                font-size: 11.5px;
            }
            .zn-btn:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }

            .zn-input, .zn-select, .zn-textarea {
                width: 100%;
                background: var(--zn-canvas);
                border: 1px solid var(--zn-border);
                border-radius: 7px;
                color: var(--zn-text);
                font-family: var(--zn-font);
                font-size: 12.5px;
                padding: 7px 10px;
                transition: border-color 0.15s var(--zn-ease);
                caret-color: var(--zn-accent);
            }
            .zn-input::placeholder, .zn-textarea::placeholder {
                color: var(--zn-text-3);
            }
            .zn-input:focus, .zn-select:focus, .zn-textarea:focus {
                border-color: var(--zn-accent);
                outline: none;
            }

            /* Empty state */
            .zn-empty {
                padding: 20px 14px;
                text-align: center;
                background: var(--zn-canvas);
                border: 1px dashed var(--zn-border);
                border-radius: var(--zn-r-md);
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 8px;
                color: var(--zn-text-2);
                font-size: 12.5px;
            }

            /* Command Palette (Ctrl+K) */
            #zn-cmd-backdrop {
                position: fixed;
                inset: 0;
                z-index: 2147483646;
                background: rgba(0, 0, 0, 0.65);
                backdrop-filter: blur(4px);
                display: none;
                align-items: flex-start;
                justify-content: center;
                padding-top: min(14vh, 110px);
            }
            #zn-cmd-backdrop.open {
                display: flex;
            }
            #zn-cmd-dialog {
                width: min(560px, 92vw);
                background: var(--zn-surface);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-lg);
                box-shadow: 0 24px 64px rgba(0, 0, 0, 0.7);
                overflow: hidden;
                display: flex;
                flex-direction: column;
            }
            .zn-cmd-search {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 12px 14px;
                border-bottom: 1px solid var(--zn-border);
                color: var(--zn-text-2);
            }
            .zn-cmd-search input {
                flex: 1;
                background: transparent;
                border: none;
                color: var(--zn-text);
                font-size: 14px;
                outline: none;
                caret-color: var(--zn-accent);
            }
            .zn-cmd-search input::placeholder {
                color: var(--zn-text-3);
            }
            .zn-cmd-results {
                max-height: 360px;
                overflow-y: auto;
                padding: 6px;
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .zn-cmd-group {
                font-size: 11px;
                font-weight: 600;
                color: var(--zn-text-3);
                padding: 8px 10px 4px;
            }
            .zn-cmd-item {
                width: 100%;
                border: none;
                background: transparent;
                color: var(--zn-text);
                padding: 8px 10px;
                border-radius: 7px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                cursor: pointer;
                text-align: left;
                font-size: 13px;
                transition: background 0.12s var(--zn-ease);
            }
            .zn-cmd-item:hover,
            .zn-cmd-item.selected {
                background: var(--zn-hover);
            }
            .zn-cmd-item-left {
                display: flex;
                align-items: center;
                gap: 9px;
                min-width: 0;
                color: var(--zn-text);
            }
            .zn-cmd-item-left svg {
                color: var(--zn-text-2);
                flex-shrink: 0;
            }
            .zn-cmd-item.selected .zn-cmd-item-left svg {
                color: var(--zn-accent);
            }
            .zn-cmd-item-label {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .zn-cmd-item-hint {
                font-size: 11.5px;
                color: var(--zn-text-3);
                white-space: nowrap;
                flex-shrink: 0;
            }
            .zn-cmd-footer {
                padding: 8px 14px;
                border-top: 1px solid var(--zn-border);
                display: flex;
                align-items: center;
                justify-content: space-between;
                font-size: 11px;
                color: var(--zn-text-3);
                background: var(--zn-canvas);
            }

            /* Slide-Over Workspace Drawer */
            #zn-drawer-backdrop {
                position: fixed;
                inset: 0;
                z-index: 2147483645;
                background: rgba(0, 0, 0, 0.52);
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.18s var(--zn-ease);
            }
            #zn-drawer-backdrop.open {
                opacity: 1;
                pointer-events: auto;
            }
            #zn-drawer {
                position: fixed;
                top: 0;
                right: 0;
                bottom: 0;
                width: min(460px, 95vw);
                z-index: 2147483646;
                background: var(--zn-surface);
                border-left: 1px solid var(--zn-border);
                box-shadow: -16px 0 48px rgba(0, 0, 0, 0.6);
                display: flex;
                flex-direction: column;
                transform: translateX(100%);
                transition: transform 0.2s var(--zn-ease);
                color: var(--zn-text);
            }
            #zn-drawer.open {
                transform: translateX(0);
            }
            .zn-drawer-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 14px 16px;
                border-bottom: 1px solid var(--zn-border);
            }
            .zn-drawer-tabs {
                padding: 10px 16px;
                border-bottom: 1px solid var(--zn-border-subtle);
            }
            .zn-drawer-body {
                flex: 1;
                overflow-y: auto;
                padding: 16px;
                display: flex;
                flex-direction: column;
                gap: 14px;
            }
            .zn-pane {
                display: none;
                flex-direction: column;
                gap: 12px;
            }
            .zn-pane.active {
                display: flex;
            }

            /* Switch Row (Settings) */
            .zn-switch-row {
                width: 100%;
                border: 1px solid var(--zn-border);
                background: var(--zn-elevated);
                border-radius: var(--zn-r-md);
                padding: 10px 12px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                cursor: pointer;
                text-align: left;
                color: var(--zn-text);
                transition: background 0.14s var(--zn-ease), border-color 0.14s var(--zn-ease);
            }
            .zn-switch-row:hover {
                background: var(--zn-hover);
                border-color: #3f3f46;
            }
            .zn-switch-text {
                display: flex;
                flex-direction: column;
                gap: 2px;
                min-width: 0;
            }
            .zn-switch-title {
                font-size: 13px;
                font-weight: 500;
                color: var(--zn-text);
            }
            .zn-switch-sub {
                font-size: 11.5px;
                color: var(--zn-text-2);
            }
            .zn-toggle {
                width: 34px;
                height: 19px;
                border-radius: 999px;
                background: #3f3f46;
                position: relative;
                flex-shrink: 0;
                transition: background 0.15s var(--zn-ease);
            }
            .zn-toggle::after {
                content: '';
                position: absolute;
                top: 2px;
                left: 2px;
                width: 15px;
                height: 15px;
                border-radius: 50%;
                background: #ffffff;
                transition: transform 0.15s var(--zn-ease);
            }
            .zn-switch-row[aria-checked="true"] .zn-toggle {
                background: var(--zn-accent-strong);
            }
            .zn-switch-row[aria-checked="true"] .zn-toggle::after {
                transform: translateX(15px);
            }

            /* Pomodoro Display */
            .zn-pomo-box {
                background: var(--zn-canvas);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-lg);
                padding: 24px 16px;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 14px;
            }
            .zn-pomo-time {
                font-family: var(--zn-mono);
                font-variant-numeric: tabular-nums;
                font-size: 46px;
                font-weight: 600;
                letter-spacing: -0.02em;
                color: var(--zn-text);
                line-height: 1;
            }

            /* Compact TKB Table inside Drawer */
            .zn-tkb-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .zn-tkb-table th {
                text-align: left;
                padding: 8px 8px;
                color: var(--zn-text-3);
                font-weight: 600;
                border-bottom: 1px solid var(--zn-border);
                font-size: 11px;
            }
            .zn-tkb-table td {
                padding: 9px 8px;
                border-bottom: 1px solid var(--zn-border-subtle);
                vertical-align: top;
                color: var(--zn-text);
            }
            .zn-tkb-table tr.is-today td {
                background: rgba(56, 189, 248, 0.06);
            }

            /* Modal (Auth & Confirmations) */
            #zn-auth-modal {
                position: fixed;
                inset: 0;
                z-index: 2147483647;
                background: rgba(0, 0, 0, 0.68);
                backdrop-filter: blur(4px);
                display: none;
                align-items: center;
                justify-content: center;
            }
            #zn-auth-modal.open {
                display: flex;
            }
            .zn-modal-card {
                width: min(360px, 92vw);
                background: var(--zn-surface);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-lg);
                padding: 20px;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
                display: flex;
                flex-direction: column;
                gap: 14px;
                color: var(--zn-text);
            }
            .zn-field {
                display: flex;
                flex-direction: column;
                gap: 5px;
            }
            .zn-field label {
                font-size: 12px;
                font-weight: 500;
                color: var(--zn-text-2);
            }
            .zn-pw-wrap {
                position: relative;
                display: flex;
                align-items: center;
            }
            .zn-pw-wrap input {
                padding-right: 36px;
            }
            .zn-pw-eye {
                position: absolute;
                right: 6px;
                width: 26px;
                height: 26px;
                border: none;
                background: transparent;
                color: var(--zn-text-2);
                border-radius: 5px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
            }
            .zn-pw-eye:hover {
                color: var(--zn-text);
                background: var(--zn-hover);
            }

            /* Floating Utility Widget (Survey / DKHP / Portal Sync) */
            .zn-float-panel {
                position: fixed;
                right: 18px;
                bottom: 18px;
                z-index: 2147483645;
                width: 300px;
                max-width: calc(100vw - 24px);
                background: var(--zn-surface);
                border: 1px solid var(--zn-border);
                border-radius: var(--zn-r-lg);
                box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
                color: var(--zn-text);
                overflow: hidden;
            }
            .zn-float-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 12px;
                border-bottom: 1px solid var(--zn-border-subtle);
                cursor: grab;
                user-select: none;
            }
            .zn-float-body {
                padding: 12px;
                display: flex;
                flex-direction: column;
                gap: 10px;
            }

            /* Reduced Motion */
            @media (prefers-reduced-motion: reduce) {
                #zn-toast, #zn-drawer, #zn-drawer-backdrop, .zn-btn, .zn-nav-btn, .zn-toggle, .zn-toggle::after {
                    transition: none !important;
                    animation: none !important;
                }
            }
        `;
        const style = document.createElement('style');
        style.id = 'uit-zenith-core-css';
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    function showToast(text, iconName = 'zenith', tone = 'info', duration = 2600) {
        if (!IS_TOP) return;
        ensureBaseZenithStyles();
        let el = document.getElementById('zn-toast');
        if (!el) {
            el = h('div', { id: 'zn-toast', role: 'status', 'aria-live': 'polite' });
            (document.body || document.documentElement).appendChild(el);
        }
        clearEl(el);
        const iconColor =
            tone === 'success'
                ? '#4ade80'
                : tone === 'danger'
                    ? '#f87171'
                    : tone === 'warn'
                        ? '#fbbf24'
                        : '#38bdf8';
        const iconWrap = h('span', { style: { display: 'inline-flex', color: iconColor } }, createSvg(iconName, 15));
        el.appendChild(iconWrap);
        el.appendChild(h('span', { text }));
        el.classList.add('visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('visible'), duration);
    }

    // =========================================================================
    // 4. OBSIDIAN / ZINC DARK THEME FOR COURSES.UIT.EDU.VN ONLY (TOGGLEABLE)
    // =========================================================================
    function injectCoursesDarkThemeCSS() {
        if (!SITE.courses || document.getElementById('uit-zenith-courses-theme-css')) return;
        const css = `
            html.uit-zenith-dark {
                color-scheme: dark;
                scroll-padding-top: 72px;
            }
            html.uit-zenith-dark ::selection {
                background: rgba(56, 189, 248, 0.28);
                color: #fafafa;
            }
            html.uit-zenith-dark body,
            html.uit-zenith-dark #page,
            html.uit-zenith-dark #page-wrapper,
            html.uit-zenith-dark #page-content,
            html.uit-zenith-dark #region-main,
            html.uit-zenith-dark .main-inner,
            html.uit-zenith-dark #region-main-box {
                background-color: #09090b !important;
                color: #fafafa !important;
                font-family: var(--zn-font) !important;
                -webkit-font-smoothing: antialiased;
            }

            /* Scrollbars */
            html.uit-zenith-dark ::-webkit-scrollbar { width: 7px; height: 7px; }
            html.uit-zenith-dark ::-webkit-scrollbar-track { background: #09090b; }
            html.uit-zenith-dark ::-webkit-scrollbar-thumb { background: #27272a; border-radius: 999px; }
            html.uit-zenith-dark ::-webkit-scrollbar-thumb:hover { background: #3f3f46; }

            /* Navbar */
            html.uit-zenith-dark .navbar.fixed-top,
            html.uit-zenith-dark nav.navbar {
                background-color: rgba(9, 9, 11, 0.92) !important;
                backdrop-filter: blur(12px);
                border-bottom: 1px solid #27272a !important;
                box-shadow: none !important;
            }
            html.uit-zenith-dark .navbar .nav-link,
            html.uit-zenith-dark .navbar-brand {
                color: #a1a1aa !important;
            }
            html.uit-zenith-dark .navbar .nav-link:hover,
            html.uit-zenith-dark .navbar .nav-link.active,
            html.uit-zenith-dark .moremenu .nav-link.active {
                color: #fafafa !important;
                border-bottom-color: #38bdf8 !important;
            }
            html.uit-zenith-dark .secondary-navigation,
            html.uit-zenith-dark .secondary-navigation .navigation {
                background-color: #09090b !important;
                border-bottom: 1px solid #27272a !important;
            }

            /* Drawers & Sidebars */
            html.uit-zenith-dark .drawer,
            html.uit-zenith-dark #theme_boost-drawers-courseindex,
            html.uit-zenith-dark #theme_boost-drawers-blocks,
            html.uit-zenith-dark .drawercontent,
            html.uit-zenith-dark .drawerheader {
                background-color: #111114 !important;
                color: #fafafa !important;
                border-color: #27272a !important;
            }
            html.uit-zenith-dark .courseindex-item,
            html.uit-zenith-dark .courseindex-item a,
            html.uit-zenith-dark .courseindex-link,
            html.uit-zenith-dark .courseindex-name {
                color: #a1a1aa !important;
                text-decoration: none !important;
            }
            html.uit-zenith-dark .courseindex-item:hover,
            html.uit-zenith-dark .courseindex-item a:hover {
                background-color: #1f1f23 !important;
                color: #fafafa !important;
                border-radius: 6px !important;
            }
            html.uit-zenith-dark .courseindex-item.pageitem,
            html.uit-zenith-dark .courseindex-item[aria-current="true"],
            html.uit-zenith-dark .courseindex-item.pageitem a {
                background-color: rgba(56, 189, 248, 0.14) !important;
                color: #7dd3fc !important;
                font-weight: 600 !important;
                border-radius: 6px !important;
            }

            /* Cards, Blocks, Activities, Course Boxes */
            html.uit-zenith-dark .card,
            html.uit-zenith-dark .block,
            html.uit-zenith-dark [data-block],
            html.uit-zenith-dark .block_myoverview,
            html.uit-zenith-dark .block_timeline,
            html.uit-zenith-dark .block_calendar_month,
            html.uit-zenith-dark .block_recentlyaccesseditems,
            html.uit-zenith-dark .list-group-item,
            html.uit-zenith-dark #intro,
            html.uit-zenith-dark .generalbox,
            html.uit-zenith-dark .activity-header,
            html.uit-zenith-dark .activity-information,
            html.uit-zenith-dark [data-region="activity-information"],
            html.uit-zenith-dark .course-section,
            html.uit-zenith-dark .bg-white,
            html.uit-zenith-dark .bg-light,
            html.uit-zenith-dark .dropdown-menu,
            html.uit-zenith-dark .popover-region-container,
            html.uit-zenith-dark .modal-content,
            html.uit-zenith-dark .moodle-dialogue-wrap {
                background-color: #111114 !important;
                color: #fafafa !important;
                border-color: #27272a !important;
            }
            html.uit-zenith-dark .card-body,
            html.uit-zenith-dark .card-footer,
            html.uit-zenith-dark .activity-item {
                background-color: transparent !important;
                color: #fafafa !important;
                border-color: #27272a !important;
            }
            html.uit-zenith-dark .course-card,
            html.uit-zenith-dark .dashboard-card {
                background-color: #111114 !important;
                border: 1px solid #27272a !important;
                border-radius: 10px !important;
                transition: border-color 0.15s ease, background-color 0.15s ease !important;
            }
            html.uit-zenith-dark .course-card:hover,
            html.uit-zenith-dark .dashboard-card:hover {
                border-color: #3f3f46 !important;
                background-color: #18181b !important;
            }

            /* Typography & Links */
            html.uit-zenith-dark h1,
            html.uit-zenith-dark h2,
            html.uit-zenith-dark h3,
            html.uit-zenith-dark h4,
            html.uit-zenith-dark h5,
            html.uit-zenith-dark h6,
            html.uit-zenith-dark .card-title,
            html.uit-zenith-dark .sectionname {
                color: #fafafa !important;
            }
            html.uit-zenith-dark .text-muted,
            html.uit-zenith-dark .dimmed_text,
            html.uit-zenith-dark small {
                color: #a1a1aa !important;
            }
            html.uit-zenith-dark a:not(.btn):not(.zn-btn):not(.qnbutton):not(.zn-row-title) {
                color: #7dd3fc !important;
            }
            html.uit-zenith-dark a:not(.btn):not(.zn-btn):not(.qnbutton):not(.zn-row-title):hover {
                color: #bae6fd !important;
            }
            html.uit-zenith-dark .dropdown-item {
                color: #e4e4e7 !important;
            }
            html.uit-zenith-dark .dropdown-item:hover {
                background-color: #1f1f23 !important;
                color: #fafafa !important;
            }

            /* Inputs & Buttons */
            html.uit-zenith-dark input.form-control,
            html.uit-zenith-dark select.form-select,
            html.uit-zenith-dark select.custom-select,
            html.uit-zenith-dark textarea.form-control {
                background-color: #09090b !important;
                border: 1px solid #27272a !important;
                color: #fafafa !important;
                border-radius: 7px !important;
            }
            html.uit-zenith-dark .btn-secondary,
            html.uit-zenith-dark .btn-outline-secondary {
                background-color: #18181b !important;
                border-color: #27272a !important;
                color: #e4e4e7 !important;
            }
            html.uit-zenith-dark .btn-secondary:hover,
            html.uit-zenith-dark .btn-outline-secondary:hover {
                background-color: #27272a !important;
                color: #fafafa !important;
            }
            html.uit-zenith-dark .btn-primary {
                background-color: #2563eb !important;
                border-color: #2563eb !important;
                color: #ffffff !important;
            }
            html.uit-zenith-dark .btn-primary:hover {
                background-color: #1d4ed8 !important;
            }

            /* Tables & Submission Status */
            html.uit-zenith-dark .generaltable,
            html.uit-zenith-dark .submissionstatustable table,
            html.uit-zenith-dark table.quizreviewsummary,
            html.uit-zenith-dark table.quizattemptsummary {
                background-color: #111114 !important;
                border: 1px solid #27272a !important;
                border-radius: 10px !important;
                overflow: hidden;
            }
            html.uit-zenith-dark .generaltable th,
            html.uit-zenith-dark .generaltable td,
            html.uit-zenith-dark .submissionstatustable th,
            html.uit-zenith-dark .submissionstatustable td,
            html.uit-zenith-dark table.quizreviewsummary th,
            html.uit-zenith-dark table.quizreviewsummary td {
                background-color: #111114 !important;
                color: #fafafa !important;
                border-color: #27272a !important;
            }
            html.uit-zenith-dark .generaltable .c0,
            html.uit-zenith-dark .submissionstatustable .c0,
            html.uit-zenith-dark table.quizreviewsummary th {
                background-color: #18181b !important;
                color: #a1a1aa !important;
            }
            html.uit-zenith-dark .submissionstatusdone,
            html.uit-zenith-dark .earlysubmission,
            html.uit-zenith-dark .table-success,
            html.uit-zenith-dark .table-success td,
            html.uit-zenith-dark .alert-success {
                background-color: rgba(34, 197, 94, 0.12) !important;
                color: #4ade80 !important;
                border-color: rgba(34, 197, 94, 0.3) !important;
            }
            html.uit-zenith-dark .latesubmission,
            html.uit-zenith-dark .table-danger,
            html.uit-zenith-dark .table-danger td,
            html.uit-zenith-dark .alert-danger {
                background-color: rgba(239, 68, 68, 0.12) !important;
                color: #f87171 !important;
                border-color: rgba(239, 68, 68, 0.3) !important;
            }

            /* Moodle Calendar */
            html.uit-zenith-dark .maincalendar td.day {
                background-color: #09090b !important;
                color: #a1a1aa !important;
                border-color: #27272a !important;
            }
            html.uit-zenith-dark .maincalendar td.today {
                background-color: rgba(56, 189, 248, 0.16) !important;
                color: #fafafa !important;
                border-color: #38bdf8 !important;
            }

            /* Quiz & Review (clean dark contrast, zero white flash) */
            html.uit-zenith-dark .que {
                display: flex !important;
                align-items: flex-start !important;
                gap: 14px !important;
                background: transparent !important;
                margin-bottom: 20px !important;
            }
            @media (max-width: 768px) {
                html.uit-zenith-dark .que { flex-direction: column !important; }
            }
            html.uit-zenith-dark .que .info {
                float: none !important;
                width: 136px !important;
                min-width: 136px !important;
                margin: 0 !important;
                background-color: #111114 !important;
                border: 1px solid #27272a !important;
                border-radius: 10px !important;
                padding: 12px !important;
                color: #a1a1aa !important;
            }
            @media (max-width: 768px) {
                html.uit-zenith-dark .que .info { width: 100% !important; min-width: 100% !important; }
            }
            html.uit-zenith-dark .que .info .no,
            html.uit-zenith-dark .que .info h3.no {
                color: #fafafa !important;
                font-weight: 600 !important;
            }
            html.uit-zenith-dark .que .content {
                float: none !important;
                margin: 0 !important;
                flex: 1 !important;
                min-width: 0 !important;
            }
            html.uit-zenith-dark .que .formulation {
                background-color: #111114 !important;
                border: 1px solid #27272a !important;
                border-radius: 10px !important;
                padding: 18px 20px !important;
                color: #fafafa !important;
            }
            html.uit-zenith-dark .que .qtext,
            html.uit-zenith-dark .que .qtext * {
                color: #fafafa !important;
            }
            html.uit-zenith-dark .que pre,
            html.uit-zenith-dark .que code,
            html.uit-zenith-dark #intro pre,
            html.uit-zenith-dark #intro code {
                background-color: #09090b !important;
                color: #7dd3fc !important;
                border: 1px solid #27272a !important;
                border-radius: 5px !important;
                padding: 2px 6px !important;
                font-family: var(--zn-mono) !important;
            }
            html.uit-zenith-dark .que .ablock .answer {
                background-color: #18181b !important;
                border: 1px solid #27272a !important;
                border-radius: 8px !important;
                padding: 6px !important;
            }
            html.uit-zenith-dark .que .ablock .answer > div {
                border-radius: 6px !important;
                padding: 7px 10px !important;
                color: #fafafa !important;
                border: 1px solid transparent !important;
            }
            html.uit-zenith-dark .que .ablock .answer > div:hover {
                background-color: #27272a !important;
            }
            html.uit-zenith-dark .que .ablock .answer > div.correct {
                background-color: rgba(34, 197, 94, 0.14) !important;
                border-color: rgba(34, 197, 94, 0.35) !important;
            }
            html.uit-zenith-dark .que .ablock .answer > div.incorrect {
                background-color: rgba(239, 68, 68, 0.14) !important;
                border-color: rgba(239, 68, 68, 0.35) !important;
            }
            html.uit-zenith-dark .que .outcome {
                background-color: #18181b !important;
                border: 1px solid #27272a !important;
                border-radius: 10px !important;
                color: #fafafa !important;
            }
            html.uit-zenith-dark .que .outcome .rightanswer {
                color: #4ade80 !important;
                font-weight: 600 !important;
            }
            html.uit-zenith-dark .qnbutton,
            html.uit-zenith-dark a.qnbutton {
                background-color: #18181b !important;
                border: 1px solid #27272a !important;
                color: #e4e4e7 !important;
                border-radius: 6px !important;
                font-family: var(--zn-mono) !important;
            }
            html.uit-zenith-dark .qnbutton.thispage {
                border-color: #38bdf8 !important;
                color: #fafafa !important;
            }
            html.uit-zenith-dark .qnbutton.correct {
                background-color: rgba(34, 197, 94, 0.16) !important;
                border-color: rgba(34, 197, 94, 0.45) !important;
                color: #4ade80 !important;
            }
            html.uit-zenith-dark .qnbutton.incorrect {
                background-color: rgba(239, 68, 68, 0.16) !important;
                border-color: rgba(239, 68, 68, 0.45) !important;
                color: #f87171 !important;
            }
            html.uit-zenith-dark .qnbutton.answersaved,
            html.uit-zenith-dark .qnbutton.complete {
                background-color: rgba(56, 189, 248, 0.14) !important;
                border-color: rgba(56, 189, 248, 0.4) !important;
                color: #7dd3fc !important;
            }
            html.uit-zenith-dark #quiz-timer,
            html.uit-zenith-dark .quiztimer {
                background-color: #18181b !important;
                border: 1px solid #38bdf8 !important;
                color: #fafafa !important;
                border-radius: 8px !important;
                font-family: var(--zn-mono) !important;
            }
            html.uit-zenith-dark footer,
            html.uit-zenith-dark #page-footer {
                background-color: #09090b !important;
                border-top: 1px solid #27272a !important;
                color: #a1a1aa !important;
            }

            /* === WASHI PAPER LIGHT MODE (WARM ANTI-GLARE KINARI WASHI) === */
            html.uit-zenith-washi {
                color-scheme: light;
                scroll-padding-top: 72px;
            }
            html.uit-zenith-washi ::selection {
                background: rgba(29, 78, 216, 0.18);
                color: #1f1c18;
            }
            html.uit-zenith-washi body,
            html.uit-zenith-washi #page,
            html.uit-zenith-washi #page-wrapper,
            html.uit-zenith-washi #page-content,
            html.uit-zenith-washi #region-main,
            html.uit-zenith-washi .main-inner,
            html.uit-zenith-washi #region-main-box {
                background-color: #f3eee4 !important;
                color: #1f1c18 !important;
                font-family: var(--zn-font) !important;
                -webkit-font-smoothing: antialiased;
            }
            html.uit-zenith-washi ::-webkit-scrollbar { width: 7px; height: 7px; }
            html.uit-zenith-washi ::-webkit-scrollbar-track { background: #ede7da; }
            html.uit-zenith-washi ::-webkit-scrollbar-thumb { background: #cbc1ad; border-radius: 999px; }
            html.uit-zenith-washi ::-webkit-scrollbar-thumb:hover { background: #b2a58c; }

            html.uit-zenith-washi .navbar.fixed-top,
            html.uit-zenith-washi nav.navbar {
                background-color: rgba(243, 238, 228, 0.94) !important;
                backdrop-filter: blur(12px);
                border-bottom: 1px solid #d7cebc !important;
                box-shadow: none !important;
            }
            html.uit-zenith-washi .navbar .nav-link,
            html.uit-zenith-washi .navbar-brand {
                color: #575046 !important;
            }
            html.uit-zenith-washi .navbar .nav-link:hover,
            html.uit-zenith-washi .navbar .nav-link.active,
            html.uit-zenith-washi .moremenu .nav-link.active {
                color: #1f1c18 !important;
                border-bottom-color: #1d4ed8 !important;
            }
            html.uit-zenith-washi .secondary-navigation,
            html.uit-zenith-washi .secondary-navigation .navigation {
                background-color: #f3eee4 !important;
                border-bottom: 1px solid #d7cebc !important;
            }

            html.uit-zenith-washi .drawer,
            html.uit-zenith-washi #theme_boost-drawers-courseindex,
            html.uit-zenith-washi #theme_boost-drawers-blocks,
            html.uit-zenith-washi .drawercontent,
            html.uit-zenith-washi .drawerheader {
                background-color: #ede7da !important;
                color: #1f1c18 !important;
                border-color: #d7cebc !important;
            }
            html.uit-zenith-washi .courseindex-item,
            html.uit-zenith-washi .courseindex-item a,
            html.uit-zenith-washi .courseindex-link,
            html.uit-zenith-washi .courseindex-name {
                color: #575046 !important;
                text-decoration: none !important;
            }
            html.uit-zenith-washi .courseindex-item:hover,
            html.uit-zenith-washi .courseindex-item a:hover {
                background-color: #e5decb !important;
                color: #1f1c18 !important;
                border-radius: 6px !important;
            }
            html.uit-zenith-washi .courseindex-item.pageitem,
            html.uit-zenith-washi .courseindex-item[aria-current="true"],
            html.uit-zenith-washi .courseindex-item.pageitem a {
                background-color: rgba(29, 78, 216, 0.12) !important;
                color: #1e40af !important;
                font-weight: 600 !important;
                border-radius: 6px !important;
            }

            html.uit-zenith-washi .card,
            html.uit-zenith-washi .block,
            html.uit-zenith-washi [data-block],
            html.uit-zenith-washi .block_myoverview,
            html.uit-zenith-washi .block_timeline,
            html.uit-zenith-washi .block_calendar_month,
            html.uit-zenith-washi .block_recentlyaccesseditems,
            html.uit-zenith-washi .list-group-item,
            html.uit-zenith-washi #intro,
            html.uit-zenith-washi .generalbox,
            html.uit-zenith-washi .activity-header,
            html.uit-zenith-washi .activity-information,
            html.uit-zenith-washi [data-region="activity-information"],
            html.uit-zenith-washi .course-section,
            html.uit-zenith-washi .bg-white,
            html.uit-zenith-washi .bg-light,
            html.uit-zenith-washi .dropdown-menu,
            html.uit-zenith-washi .popover-region-container,
            html.uit-zenith-washi .modal-content,
            html.uit-zenith-washi .moodle-dialogue-wrap {
                background-color: #faf7f0 !important;
                color: #1f1c18 !important;
                border-color: #d7cebc !important;
            }
            html.uit-zenith-washi .card-body,
            html.uit-zenith-washi .card-footer,
            html.uit-zenith-washi .activity-item {
                background-color: transparent !important;
                color: #1f1c18 !important;
                border-color: #d7cebc !important;
            }
            html.uit-zenith-washi .course-card,
            html.uit-zenith-washi .dashboard-card {
                background-color: #faf7f0 !important;
                border: 1px solid #d7cebc !important;
                border-radius: 10px !important;
                box-shadow: 0 1px 2px rgba(45, 36, 22, 0.04) !important;
                transition: border-color 0.15s ease, background-color 0.15s ease !important;
            }
            html.uit-zenith-washi .course-card:hover,
            html.uit-zenith-washi .dashboard-card:hover {
                border-color: #bfb39c !important;
                background-color: #f6f1e7 !important;
            }

            html.uit-zenith-washi h1,
            html.uit-zenith-washi h2,
            html.uit-zenith-washi h3,
            html.uit-zenith-washi h4,
            html.uit-zenith-washi h5,
            html.uit-zenith-washi h6,
            html.uit-zenith-washi .card-title,
            html.uit-zenith-washi .sectionname {
                color: #1f1c18 !important;
            }
            html.uit-zenith-washi .text-muted,
            html.uit-zenith-washi .dimmed_text,
            html.uit-zenith-washi small {
                color: #575046 !important;
            }
            html.uit-zenith-washi a:not(.btn):not(.zn-btn):not(.qnbutton):not(.zn-row-title) {
                color: #1d4ed8 !important;
            }
            html.uit-zenith-washi a:not(.btn):not(.zn-btn):not(.qnbutton):not(.zn-row-title):hover {
                color: #1e3a8a !important;
            }
            html.uit-zenith-washi .dropdown-item {
                color: #1f1c18 !important;
            }
            html.uit-zenith-washi .dropdown-item:hover {
                background-color: #ede7da !important;
            }

            html.uit-zenith-washi input.form-control,
            html.uit-zenith-washi select.form-select,
            html.uit-zenith-washi select.custom-select,
            html.uit-zenith-washi textarea.form-control {
                background-color: #f3eee4 !important;
                border: 1px solid #d7cebc !important;
                color: #1f1c18 !important;
                border-radius: 7px !important;
            }
            html.uit-zenith-washi .btn-secondary,
            html.uit-zenith-washi .btn-outline-secondary {
                background-color: #ede7da !important;
                border-color: #d7cebc !important;
                color: #1f1c18 !important;
            }
            html.uit-zenith-washi .btn-secondary:hover,
            html.uit-zenith-washi .btn-outline-secondary:hover {
                background-color: #e5decb !important;
            }
            html.uit-zenith-washi .btn-primary {
                background-color: #1e40af !important;
                border-color: #1e40af !important;
                color: #ffffff !important;
            }
            html.uit-zenith-washi .btn-primary:hover {
                background-color: #1e3a8a !important;
            }

            html.uit-zenith-washi .generaltable,
            html.uit-zenith-washi .submissionstatustable table,
            html.uit-zenith-washi table.quizreviewsummary,
            html.uit-zenith-washi table.quizattemptsummary {
                background-color: #faf7f0 !important;
                border: 1px solid #d7cebc !important;
                border-radius: 10px !important;
                overflow: hidden;
            }
            html.uit-zenith-washi .generaltable th,
            html.uit-zenith-washi .generaltable td,
            html.uit-zenith-washi .submissionstatustable th,
            html.uit-zenith-washi .submissionstatustable td,
            html.uit-zenith-washi table.quizreviewsummary th,
            html.uit-zenith-washi table.quizreviewsummary td {
                background-color: #faf7f0 !important;
                color: #1f1c18 !important;
                border-color: #d7cebc !important;
            }
            html.uit-zenith-washi .generaltable .c0,
            html.uit-zenith-washi .submissionstatustable .c0,
            html.uit-zenith-washi table.quizreviewsummary th {
                background-color: #ede7da !important;
                color: #575046 !important;
            }
            html.uit-zenith-washi .maincalendar td.day {
                background-color: #faf7f0 !important;
                color: #575046 !important;
                border-color: #e5decb !important;
            }
            html.uit-zenith-washi .maincalendar td.today {
                background-color: rgba(29, 78, 216, 0.14) !important;
                color: #1e40af !important;
                border-color: #1d4ed8 !important;
            }

            html.uit-zenith-washi .que {
                display: flex !important;
                align-items: flex-start !important;
                gap: 14px !important;
                background: transparent !important;
                margin-bottom: 20px !important;
            }
            @media (max-width: 768px) {
                html.uit-zenith-washi .que { flex-direction: column !important; }
            }
            html.uit-zenith-washi .que .info {
                float: none !important;
                width: 136px !important;
                min-width: 136px !important;
                margin: 0 !important;
                background-color: #ede7da !important;
                border: 1px solid #d7cebc !important;
                border-radius: 10px !important;
                padding: 12px !important;
                color: #575046 !important;
            }
            @media (max-width: 768px) {
                html.uit-zenith-washi .que .info { width: 100% !important; min-width: 100% !important; }
            }
            html.uit-zenith-washi .que .content {
                float: none !important;
                margin: 0 !important;
                flex: 1 !important;
                min-width: 0 !important;
            }
            html.uit-zenith-washi .que .formulation {
                background-color: #faf7f0 !important;
                border: 1px solid #d7cebc !important;
                border-radius: 10px !important;
                padding: 18px 20px !important;
                color: #1f1c18 !important;
            }
            html.uit-zenith-washi .que .ablock .answer {
                background-color: #f3eee4 !important;
                border: 1px solid #d7cebc !important;
                border-radius: 8px !important;
                padding: 6px !important;
            }
            html.uit-zenith-washi .que .ablock .answer > div {
                border-radius: 6px !important;
                padding: 7px 10px !important;
            }
            html.uit-zenith-washi .que .ablock .answer > div:hover {
                background-color: #e5decb !important;
            }
            html.uit-zenith-washi .que .outcome {
                background-color: #ede7da !important;
                border: 1px solid #d7cebc !important;
                border-radius: 10px !important;
                color: #1f1c18 !important;
            }
            html.uit-zenith-washi .qnbutton,
            html.uit-zenith-washi a.qnbutton {
                background-color: #faf7f0 !important;
                border: 1px solid #d7cebc !important;
                color: #1f1c18 !important;
                border-radius: 6px !important;
                font-family: var(--zn-mono) !important;
            }
            html.uit-zenith-washi .qnbutton.thispage {
                border-color: #1d4ed8 !important;
                color: #1e40af !important;
            }
            html.uit-zenith-washi #quiz-timer,
            html.uit-zenith-washi .quiztimer {
                background-color: #faf7f0 !important;
                border: 1px solid #1d4ed8 !important;
                color: #1f1c18 !important;
                border-radius: 8px !important;
                font-family: var(--zn-mono) !important;
            }
            html.uit-zenith-washi footer,
            html.uit-zenith-washi #page-footer {
                background-color: #ede7da !important;
                border-top: 1px solid #d7cebc !important;
                color: #575046 !important;
            }
        `;
        const style = document.createElement('style');
        style.id = 'uit-zenith-courses-theme-css';
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    function applyCoursesThemeState() {
        if (!SITE.courses) return;
        injectCoursesDarkThemeCSS();
        const root = document.documentElement;
        root.classList.toggle('uit-zenith-dark', config.themeMode === 'dark');
        root.classList.toggle('uit-zenith-washi', config.themeMode === 'washi');
        root.classList.toggle('uit-zenith-native-light', config.themeMode === 'native');
        if (config.themeMode === 'dark') cleanInlineLightStyles();
    }

    // Strip pasted Microsoft Word inline black-text / white-background spans inside Moodle boxes & quizzes
    function cleanInlineLightStyles() {
        if (!SITE.courses || config.themeMode !== 'dark') return;
        const roots = document.querySelectorAll(
            '#intro, .generalbox, .activity-description, .no-overflow, .que, .quizreviewsummary'
        );
        for (const root of roots) {
            const styled = root.querySelectorAll('[style]');
            for (const el of styled) {
                if (el.closest('.zn-root')) continue;
                const bg = (el.style.backgroundColor || '').replace(/\s+/g, '').toLowerCase();
                if (
                    bg &&
                    bg !== 'transparent' &&
                    (bg === 'white' ||
                        bg === '#fff' ||
                        bg === '#ffffff' ||
                        bg.startsWith('rgb(255,255,255') ||
                        bg.startsWith('rgb(248,') ||
                        bg.startsWith('rgb(245,') ||
                        bg.startsWith('rgb(240,'))
                ) {
                    el.style.setProperty('background-color', 'transparent', 'important');
                }
                const col = (el.style.color || '').replace(/\s+/g, '').toLowerCase();
                if (
                    col &&
                    (col === 'black' ||
                        col === '#000' ||
                        col === '#000000' ||
                        col === '#222' ||
                        col === '#333' ||
                        col === '#212529' ||
                        col.startsWith('rgb(0,0,0') ||
                        col.startsWith('rgb(33,37,41') ||
                        col.startsWith('rgb(34,34,34') ||
                        col.startsWith('rgb(51,51,51'))
                ) {
                    el.style.setProperty('color', '#fafafa', 'important');
                }
            }
        }
    }

    // =========================================================================
    // 5. UIT OFFICIAL PERIOD SCHEDULE & PORTAL TKB PARSER / SYNC
    // =========================================================================
    // UIT official 10-period timings (minutes from 00:00)
    const UIT_PERIODS = {
        1: [7 * 60 + 30, 8 * 60 + 15],
        2: [8 * 60 + 15, 9 * 60 + 0],
        3: [9 * 60 + 0, 9 * 60 + 45],
        4: [10 * 60 + 0, 10 * 60 + 45],
        5: [10 * 60 + 45, 11 * 60 + 30],
        6: [13 * 60 + 0, 13 * 60 + 45],
        7: [13 * 60 + 45, 14 * 60 + 30],
        8: [14 * 60 + 30, 15 * 60 + 15],
        9: [15 * 60 + 30, 16 * 60 + 15],
        10: [16 * 60 + 15, 17 * 60 + 0]
    };

    const DAY_LABELS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

    function fmtMins(total) {
        const hh = String(Math.floor(total / 60)).padStart(2, '0');
        const mm = String(total % 60).padStart(2, '0');
        return `${hh}:${mm}`;
    }

    function normalizeDayNum(str) {
        if (!str) return -1;
        const s = String(str).toLowerCase().trim();
        if (/(thứ\s*(hai|2)|\bt2\b|thu\s*(hai|2))/i.test(s)) return 1;
        if (/(thứ\s*(ba|3)|\bt3\b|thu\s*(ba|3))/i.test(s)) return 2;
        if (/(thứ\s*(tư|tu|bốn|bon|4)|\bt4\b|thu\s*(tư|tu|bốn|bon|4))/i.test(s)) return 3;
        if (/(thứ\s*(năm|nam|5)|\bt5\b|thu\s*(năm|nam|5))/i.test(s)) return 4;
        if (/(thứ\s*(sáu|sau|6)|\bt6\b|thu\s*(sáu|sau|6))/i.test(s)) return 5;
        if (/(thứ\s*(bảy|bay|7)|\bt7\b|thu\s*(bảy|bay|7))/i.test(s)) return 6;
        if (/(chủ\s*nhật|chu\s*nhat|\bcn\b)/i.test(s)) return 0;
        return -1;
    }

    function parsePeriodInfo(scheduleText) {
        const text = String(scheduleText || '');
        const match = text.match(/tiết\s*(\d{1,2})\s*(?:[-–to,]+\s*(\d{1,2}))?/i);
        let pStart = null;
        let pEnd = null;
        if (match) {
            pStart = parseInt(match[1], 10);
            pEnd = match[2] ? parseInt(match[2], 10) : pStart;
        } else {
            // Compact format like "1234" or "6789" after "tiết"
            const compact = text.match(/tiết\s*([1-9][0-9]*)/i);
            if (compact) {
                const digits = compact[1];
                pStart = parseInt(digits[0], 10);
                pEnd = digits.endsWith('10') ? 10 : parseInt(digits[digits.length - 1], 10);
            }
        }
        if (pStart && UIT_PERIODS[pStart]) {
            const endKey = pEnd && UIT_PERIODS[pEnd] ? pEnd : pStart;
            const startMin = UIT_PERIODS[pStart][0];
            const endMin = UIT_PERIODS[endKey][1];
            return {
                periodLabel: pStart === endKey ? `Tiết ${pStart}` : `Tiết ${pStart}–${endKey}`,
                startMin,
                endMin,
                timeRange: `${fmtMins(startMin)} – ${fmtMins(endMin)}`,
                session: startMin >= 12 * 60 ? 'afternoon' : 'morning'
            };
        }
        const isAfternoon = /chiều|tiết\s*(6|7|8|9|10)/i.test(text);
        return {
            periodLabel: isAfternoon ? 'Tiết 6–9' : 'Tiết 1–4',
            startMin: isAfternoon ? 13 * 60 : 7 * 60 + 30,
            endMin: isAfternoon ? 16 * 60 + 15 : 10 * 60 + 45,
            timeRange: isAfternoon ? '13:00 – 16:15' : '07:30 – 10:45',
            session: isAfternoon ? 'afternoon' : 'morning'
        };
    }

    function ddmmyyyyToISO(str) {
        const m = String(str || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
        if (!m) return '';
        return `${m[3]}-${m[2]}-${m[1]}`;
    }

    function isoToShortDate(iso) {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        return `${m[3]}/${m[2]}`;
    }

    function getMondayISOOfDate(d = new Date()) {
        const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const day = copy.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        copy.setDate(copy.getDate() + diff);
        const y = copy.getFullYear();
        const m = String(copy.getMonth() + 1).padStart(2, '0');
        const dd = String(copy.getDate()).padStart(2, '0');
        return `${y}-${m}-${dd}`;
    }

    function getSyncedTKB() {
        const data = gmGet(KEYS.TKB, null);
        if (!data || typeof data !== 'object') {
            return { weeks: {}, dkhpItems: [], items: [], syncedAt: 0, semester: '', activeWeekKey: '' };
        }
        return {
            weeks: data.weeks && typeof data.weeks === 'object' ? data.weeks : {},
            dkhpItems: Array.isArray(data.dkhpItems) ? data.dkhpItems : (Array.isArray(data.items) ? data.items : []),
            items: Array.isArray(data.items) ? data.items : [],
            syncedAt: data.syncedAt || 0,
            semester: data.semester || '',
            activeWeekKey: data.activeWeekKey || ''
        };
    }

    function resolveScheduleForToday() {
        const tkb = getSyncedTKB();
        const tIso = todayISO();
        const curMon = getMondayISOOfDate();
        const todayNum = new Date().getDay();

        // 1. Best source: synced "Lịch tuần" covering current week (exact dates!)
        const curWeek = tkb.weeks[curMon];
        if (curWeek && Array.isArray(curWeek.items)) {
            const todayClasses = curWeek.items
                .filter((it) => it.dateISO === tIso)
                .sort((a, b) => (a.startMin || 0) - (b.startMin || 0));
            return {
                source: 'week-exact',
                weekLabel: curWeek.label || '',
                classes: todayClasses,
                hasAnyData: true
            };
        }

        // 2. Check if another synced week contains exact todayISO
        for (const w of Object.values(tkb.weeks)) {
            if (!w || !Array.isArray(w.items)) continue;
            if (w.dates && w.dates.includes(tIso)) {
                return {
                    source: 'week-exact',
                    weekLabel: w.label || '',
                    classes: w.items.filter((it) => it.dateISO === tIso).sort((a, b) => (a.startMin || 0) - (b.startMin || 0)),
                    hasAnyData: true
                };
            }
        }

        // 3. Stale synced "Lịch tuần" exists (from a different week) -> warn & fall back to latest week or ĐKHP
        const weekKeys = Object.keys(tkb.weeks).sort().reverse();
        if (weekKeys.length > 0) {
            const latest = tkb.weeks[weekKeys[0]];
            return {
                source: 'week-stale',
                weekLabel: latest.label || weekKeys[0],
                classes: (latest.items || []).filter((it) => it.dayNum === todayNum).sort((a, b) => (a.startMin || 0) - (b.startMin || 0)),
                hasAnyData: true
            };
        }

        // 4. Fallback: ĐKHP list
        if (tkb.dkhpItems.length > 0) {
            return {
                source: 'dkhp',
                weekLabel: tkb.semester || 'Theo ĐKHP',
                classes: tkb.dkhpItems.filter((it) => it.dayNum === todayNum).sort((a, b) => (a.startMin || 0) - (b.startMin || 0)),
                hasAnyData: true
            };
        }

        return { source: 'empty', weekLabel: '', classes: [], hasAnyData: false };
    }

    function runPortalTKBSync() {
        if (!SITE.portal || !IS_TOP) return;
        ensureBaseZenithStyles();

        let lastWeekSig = '';
        let lastDkhpSig = '';
        let autoSwitchedToWeek = false;

        function detectPortalProfile() {
            const stickyHeader = document.querySelector('header.sticky, header');
            if (!stickyHeader) return;
            const lines = (stickyHeader.innerText || '')
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean);
            for (let i = 0; i < lines.length; i++) {
                if (/^(1[89]|2[0-9])\d{6}$/.test(lines[i])) {
                    if (!config.profileId) config.profileId = lines[i];
                    const prev = lines[i - 1] || '';
                    if (prev.length >= 4 && prev.length <= 50 && !/cổng thông tin/i.test(prev) && !config.profileName) {
                        config.profileName = prev;
                    }
                    saveConfig();
                    break;
                }
            }
        }

        function findWeekTabButton() {
            return Array.from(document.querySelectorAll('button[role="tab"], button')).find((b) =>
                (b.textContent || '').trim().includes('Lịch tuần')
            );
        }

        // Parse live "Lịch tuần" CSS Grid (style="grid-area: row / col / span N")
        function extractWeeklyGrid() {
            const cards = Array.from(document.querySelectorAll('[style*="grid-area"]')).filter((el) =>
                /[A-Z]{2,5}\d{2,4}/i.test(el.innerText || '')
            );
            const weekHeaderEl = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,span,p')).find(
                (el) => el.children.length === 0 && /^Tuần\s+\d{2}\/\d{2}/.test((el.textContent || '').trim())
            );
            const weekLabel = weekHeaderEl ? weekHeaderEl.textContent.trim() : '';

            // Find the 8-column header row ("Tiết", "Thứ 2 21/12/2026", ..., "Chủ nhật 27/12/2026")
            let headerRow = cards[0] && cards[0].parentElement ? cards[0].parentElement.previousElementSibling : null;
            if (!headerRow || headerRow.children.length < 7) {
                headerRow = Array.from(document.querySelectorAll('div.grid')).find((g) => {
                    const txt = g.textContent || '';
                    return txt.includes('Thứ 2') && txt.includes('Chủ nhật') && /\d{2}\/\d{2}\/\d{4}/.test(txt);
                }) || null;
            }
            if (!headerRow) return null;

            const colDates = {};
            const allDates = [];
            Array.from(headerRow.children).forEach((colEl, idx) => {
                if (idx === 0) return; // "Tiết" column
                const txt = (colEl.innerText || colEl.textContent || '').replace(/\s+/g, ' ').trim();
                const dateISO = ddmmyyyyToISO(txt);
                const dayNum = normalizeDayNum(txt);
                const gridCol = idx + 1; // gridColumnStart 2..8
                if (dateISO) {
                    colDates[gridCol] = { dateISO, dayNum, label: txt };
                    allDates.push(dateISO);
                }
            });

            if (allDates.length < 5) return null;
            const mondayISO = allDates[0];
            const items = [];
            const seen = new Set();

            cards.forEach((el) => {
                const colStart = parseInt(el.style.gridColumnStart || '', 10);
                const rowStart = parseInt(el.style.gridRowStart || '', 10);
                const spanMatch = (el.style.gridRowEnd || el.style.gridArea || '').match(/span\s+(\d+)/i);
                const rowSpan = spanMatch ? parseInt(spanMatch[1], 10) : 1;

                const colInfo = colDates[colStart];
                if (!colInfo) return;

                const code = (el.querySelector('.font-mono')?.textContent || '').trim();
                const name = (el.querySelector('.font-semibold')?.textContent || '').trim() || code;
                if (!/^[A-Z]{2,5}\d{2,4}/i.test(code)) return;

                const clockSvg = el.querySelector('svg.lucide-clock');
                const clockText = clockSvg && clockSvg.nextElementSibling ? clockSvg.nextElementSibling.textContent.trim() : '';
                const pinSvg = el.querySelector('svg.lucide-map-pin');
                const room = pinSvg && pinSvg.nextElementSibling ? pinSvg.nextElementSibling.textContent.trim() : '';
                const lectWrap = el.querySelector('div.border-t');
                const lecturer = lectWrap ? lectWrap.textContent.replace(/\s+/g, ' ').trim() : '';

                // Period timing from exact gridRowStart + rowSpan (verified against clockText)
                let pInfo;
                if (rowStart >= 1 && UIT_PERIODS[rowStart]) {
                    const pEnd = Math.min(10, rowStart + Math.max(1, rowSpan) - 1);
                    const startMin = UIT_PERIODS[rowStart][0];
                    const endMin = UIT_PERIODS[pEnd] ? UIT_PERIODS[pEnd][1] : UIT_PERIODS[rowStart][1];
                    pInfo = {
                        periodLabel: rowStart === pEnd ? `Tiết ${rowStart}` : `Tiết ${rowStart}–${pEnd}`,
                        startMin,
                        endMin,
                        timeRange: `${fmtMins(startMin)} – ${fmtMins(endMin)}`,
                        session: startMin >= 12 * 60 ? 'afternoon' : 'morning'
                    };
                } else {
                    pInfo = parsePeriodInfo(clockText);
                }

                const htgdMatch = clockText.match(/·\s*([A-Z0-9]+)/i);
                const htgd = htgdMatch ? htgdMatch[1].toUpperCase() : 'LT';
                const btnCls = (el.querySelector('button')?.className || '').toLowerCase();
                const fullTxt = (el.innerText || '').toLowerCase();

                let kind = 'regular';
                if (btnCls.includes('green') || btnCls.includes('emerald') || fullTxt.includes('lịch bù')) {
                    kind = 'makeup';
                } else if (htgd === 'HT2' || btnCls.includes('purple')) {
                    kind = 'ht2';
                } else if (fullTxt.includes('trực tuyến') || room.toLowerCase().includes('online')) {
                    kind = 'online';
                }

                const uniq = `${colInfo.dateISO}|${code}|${pInfo.periodLabel}`;
                if (seen.has(uniq)) return;
                seen.add(uniq);

                items.push({
                    code,
                    name,
                    htgd,
                    kind,
                    dateISO: colInfo.dateISO,
                    dayNum: colInfo.dayNum,
                    dayName: colInfo.dayNum >= 0 ? DAY_LABELS[colInfo.dayNum] : 'Khác',
                    period: pInfo.periodLabel,
                    startMin: pInfo.startMin,
                    endMin: pInfo.endMin,
                    timeRange: pInfo.timeRange,
                    session: pInfo.session,
                    room,
                    lecturer
                });
            });

            return { mondayISO, label: weekLabel || `Tuần ${isoToShortDate(mondayISO)}`, dates: allDates, items };
        }

        // Secondary fallback: parse "Theo ĐKHP" table if user hasn't opened "Lịch tuần" yet
        function extractDkhpTable() {
            const rows = document.querySelectorAll('table tbody tr, table tr');
            const items = [];
            const seen = new Set();

            rows.forEach((row) => {
                const cells = row.querySelectorAll('td');
                if (cells.length < 5) return;

                const col0 = (cells[0].textContent || '').trim();
                const hasIdxCol = /^\d+$/.test(col0);
                const off = hasIdxCol ? 1 : 0;
                const colCourse = cells[off];
                if (!colCourse) return;

                const col1Lines = (colCourse.innerText || colCourse.textContent || '')
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean);
                const firstLine = col1Lines[0] || '';
                const codeSplit = firstLine.match(/^([A-Z]{2,5}\d{2,4}(?:\.[A-Z0-9]+)*)\s*(.*)$/i);
                const code = codeSplit ? codeSplit[1].trim() : firstLine;
                const restOnFirst = codeSplit ? codeSplit[2].trim() : '';
                const name = [restOnFirst, ...col1Lines.slice(1)].filter(Boolean).join(' ') || code;

                if (!/^[A-Z]{2,5}\d{2,4}/i.test(code)) return;

                const tc = parseInt((cells[off + 1]?.textContent || '').trim(), 10) || 0;
                const htgd = (cells[off + 2]?.textContent || '').trim() || 'LT';
                const scheduleRaw = (cells[off + 3]?.innerText || cells[off + 3]?.textContent || '').replace(/\s+/g, ' ').trim();
                const lecturer = (cells[off + 4]?.textContent || '').replace(/\s+/g, ' ').trim();
                const size = (cells[off + 5]?.textContent || '').replace(/\s+/g, ' ').trim();

                const dayNum = normalizeDayNum(scheduleRaw);
                if (dayNum === -1 && !scheduleRaw) return;

                const pInfo = parsePeriodInfo(scheduleRaw);
                const roomMatch = scheduleRaw.match(/(?:phòng|p\.?\s*)?([A-E]\d+(?:\.\d+)?|Online|Sân)/i);
                const room = roomMatch ? roomMatch[1].toUpperCase() : (scheduleRaw.split(',').pop() || '').trim();
                const dateMatch = scheduleRaw.match(/\d{2}\/\d{2}\/\d{4}\s*[-–]\s*\d{2}\/\d{2}\/\d{4}/);

                const uniqKey = `${code}|${dayNum}|${pInfo.periodLabel}`;
                if (seen.has(uniqKey)) return;
                seen.add(uniqKey);

                items.push({
                    idx: parseInt(col0, 10) || items.length + 1,
                    code,
                    name,
                    tc,
                    htgd,
                    kind: htgd === 'HT2' ? 'ht2' : 'regular',
                    dayNum,
                    dayName: dayNum >= 0 ? DAY_LABELS[dayNum] : 'Khác',
                    period: pInfo.periodLabel,
                    startMin: pInfo.startMin,
                    endMin: pInfo.endMin,
                    timeRange: pInfo.timeRange,
                    session: pInfo.session,
                    room,
                    isAlternate: /cách\s*tuần/i.test(scheduleRaw),
                    dateRange: dateMatch ? dateMatch[0] : '',
                    lecturer,
                    size
                });
            });

            return items;
        }

        function extractAndSave(manual = false) {
            detectPortalProfile();
            const existing = getSyncedTKB();

            // 1. Priority: parse active "Lịch tuần" weekly grid
            const weekData = extractWeeklyGrid();
            if (weekData) {
                const sig = `${weekData.mondayISO}|${weekData.items.length}|${weekData.items.map((x) => x.code + x.dateISO).join(',')}`;
                if (sig !== lastWeekSig || manual) {
                    lastWeekSig = sig;
                    existing.weeks[weekData.mondayISO] = {
                        mondayISO: weekData.mondayISO,
                        label: weekData.label,
                        dates: weekData.dates,
                        items: weekData.items,
                        syncedAt: Date.now()
                    };
                    existing.activeWeekKey = weekData.mondayISO;
                    existing.syncedAt = Date.now();
                    gmSet(KEYS.TKB, existing);
                    showToast(
                        `Đã đồng bộ Lịch tuần (${weekData.label} · ${weekData.items.length} buổi)`,
                        'check',
                        'success',
                        3200
                    );
                }
                return true;
            }

            // 2. If user clicked sync manually while on "Theo ĐKHP" -> switch to "Lịch tuần" automatically!
            const weekTab = findWeekTabButton();
            if (manual && weekTab && weekTab.getAttribute('data-state') !== 'active' && weekTab.getAttribute('aria-selected') !== 'true') {
                weekTab.click();
                showToast('Đang chuyển sang Lịch tuần để đồng bộ chính xác...', 'calendar', 'info', 2000);
                setTimeout(() => extractAndSave(true), 700);
                return false;
            }

            // 3. Secondary passive backup: save ĐKHP table rows without overwriting synced weeks
            const dkhpItems = extractDkhpTable();
            if (dkhpItems.length > 0) {
                const sig = dkhpItems.map((x) => `${x.code}|${x.dayNum}`).join(',');
                if (sig !== lastDkhpSig || manual) {
                    lastDkhpSig = sig;
                    existing.dkhpItems = dkhpItems;
                    existing.items = dkhpItems;
                    existing.syncedAt = Date.now();
                    gmSet(KEYS.TKB, existing);
                    if (manual) {
                        showToast(`Đã lưu ${dkhpItems.length} môn ĐKHP (mở tab Lịch tuần để đồng bộ chuẩn theo ngày)`, 'calendar', 'info', 3600);
                    }
                }
                return true;
            }

            if (manual) {
                showToast('Chưa thấy dữ liệu Lịch tuần. Hãy mở mục Thời khóa biểu → Lịch tuần.', 'calendar', 'warn', 3200);
            }
            return false;
        }

        // Subtle floating sync button ONLY on Portal TKB page
        function mountPortalSyncPill() {
            if (!PATH.includes('tkb') || document.getElementById('zn-portal-sync-btn')) return;
            const btn = h(
                'button',
                {
                    id: 'zn-portal-sync-btn',
                    type: 'button',
                    className: 'zn-root zn-nav-btn',
                    style: {
                        position: 'fixed',
                        right: '18px',
                        bottom: '18px',
                        zIndex: '2147483640',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.45)'
                    },
                    onClick: () => extractAndSave(true)
                },
                [createSvg('refresh', 14), h('span', { text: 'Đồng bộ Lịch tuần sang Zenith' })]
            );
            document.body.appendChild(btn);
        }

        const wantAutoWeek = new URLSearchParams(window.location.search).get('zenith_sync') === 'week';

        const debouncedScan = debounce(() => {
            mountPortalSyncPill();
            if (wantAutoWeek && !autoSwitchedToWeek) {
                const weekTab = findWeekTabButton();
                if (weekTab) {
                    autoSwitchedToWeek = true;
                    if (weekTab.getAttribute('data-state') !== 'active' && weekTab.getAttribute('aria-selected') !== 'true') {
                        weekTab.click();
                        return;
                    }
                }
            }
            extractAndSave(false);
        }, 450);

        debouncedScan();
        const obs = new MutationObserver(debouncedScan);
        obs.observe(document.body, { childList: true, subtree: true });
    }

    // =========================================================================
    // 6. UNIFIED AUTO LOGIN (GM STORAGE AES-GCM, ANTI-LOOP, CAPTCHA-SAFE)
    // =========================================================================
    function bufToBase64(buf) {
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
        return window.btoa(bin);
    }

    function base64ToBuf(b64) {
        const bin = window.atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
    }

    async function getOrCreateCryptoKey() {
        const saved = gmGet(KEYS.AUTH_KEY, null);
        if (saved) {
            return crypto.subtle.importKey('jwk', saved, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
        }
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
        const jwk = await crypto.subtle.exportKey('jwk', key);
        gmSet(KEYS.AUTH_KEY, jwk);
        return key;
    }

    async function saveCredentials(username, password) {
        if (!window.crypto || !crypto.subtle) {
            gmSet(KEYS.AUTH, { u: username, plain: window.btoa(unescape(encodeURIComponent(password))) });
            return;
        }
        const key = await getOrCreateCryptoKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(password));
        gmSet(KEYS.AUTH, { u: username, cipher: bufToBase64(enc), iv: bufToBase64(iv) });
    }

    async function loadCredentials() {
        const data = gmGet(KEYS.AUTH, null);
        if (!data || !data.u) return null;
        try {
            if (data.cipher && data.iv && window.crypto && crypto.subtle) {
                const key = await getOrCreateCryptoKey();
                const dec = await crypto.subtle.decrypt(
                    { name: 'AES-GCM', iv: base64ToBuf(data.iv) },
                    key,
                    base64ToBuf(data.cipher)
                );
                return { username: data.u, password: new TextDecoder().decode(dec) };
            }
            if (data.plain) {
                return { username: data.u, password: decodeURIComponent(escape(window.atob(data.plain))) };
            }
        } catch {
            return null;
        }
        return null;
    }

    function clearCredentials() {
        gmDel(KEYS.AUTH);
        gmDel(KEYS.AUTH_KEY);
    }

    function openAuthModal(prefillUser = '', reason = '') {
        if (!IS_TOP) return Promise.resolve(null);
        ensureBaseZenithStyles();

        return new Promise((resolve) => {
            let modal = document.getElementById('zn-auth-modal');
            if (modal) modal.remove();

            const userInput = h('input', {
                id: 'zn-auth-user',
                type: 'text',
                className: 'zn-input',
                placeholder: 'MSSV hoặc username UIT',
                autocomplete: 'username',
                value: prefillUser
            });

            const passInput = h('input', {
                id: 'zn-auth-pass',
                type: 'password',
                className: 'zn-input',
                placeholder: 'Mật khẩu tài khoản UIT',
                autocomplete: 'current-password'
            });

            let pwShown = false;
            const eyeBtn = h(
                'button',
                {
                    type: 'button',
                    className: 'zn-pw-eye',
                    'aria-label': 'Hiện hoặc ẩn mật khẩu',
                    onClick: () => {
                        pwShown = !pwShown;
                        passInput.type = pwShown ? 'text' : 'password';
                        clearEl(eyeBtn);
                        eyeBtn.appendChild(createSvg(pwShown ? 'eyeOff' : 'eye', 15));
                    }
                },
                createSvg('eye', 15)
            );

            const closeWith = (val) => {
                modal.remove();
                resolve(val);
            };

            const onSubmit = async (e) => {
                e.preventDefault();
                const u = userInput.value.trim();
                const p = passInput.value;
                if (!u || !p) {
                    showToast('Vui lòng nhập đầy đủ tài khoản và mật khẩu', 'key', 'warn');
                    return;
                }
                await saveCredentials(u, p);
                showToast('Đã lưu tài khoản dùng chung cho toàn hệ thống UIT', 'check', 'success');
                closeWith({ username: u, password: p });
            };

            const form = h('form', { className: 'zn-modal-card', onSubmit }, [
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } }, [
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', fontSize: '14px' } }, [
                        createSvg('key', 16),
                        h('span', { text: 'Tài khoản UIT Auto Login' })
                    ]),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'zn-btn ghost sm',
                            'aria-label': 'Đóng',
                            onClick: () => closeWith(null)
                        },
                        createSvg('x', 15)
                    )
                ]),
                reason
                    ? h('div', {
                        className: 'zn-pill danger',
                        style: { borderRadius: '8px', padding: '7px 10px', whiteSpace: 'normal' },
                        text: reason
                    })
                    : h('div', {
                        style: { fontSize: '12px', color: 'var(--zn-text-2)', lineHeight: '1.45' },
                        text: 'Lưu 1 lần trong bộ nhớ riêng của trình quản lý userscript (mã hóa AES-GCM), dùng chung cho SSO, Courses, Portal, ĐKHP và DAA.'
                    }),
                h('div', { className: 'zn-field' }, [
                    h('label', { for: 'zn-auth-user', text: 'MSSV / Username' }),
                    userInput
                ]),
                h('div', { className: 'zn-field' }, [
                    h('label', { for: 'zn-auth-pass', text: 'Mật khẩu' }),
                    h('div', { className: 'zn-pw-wrap' }, [passInput, eyeBtn])
                ]),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '4px' } }, [
                    gmGet(KEYS.AUTH, null)
                        ? h('button', {
                            type: 'button',
                            className: 'zn-btn danger',
                            text: 'Xóa tài khoản',
                            onClick: () => {
                                clearCredentials();
                                showToast('Đã xóa tài khoản đã lưu', 'trash', 'warn');
                                closeWith(null);
                            }
                        })
                        : h('span'),
                    h('div', { style: { display: 'flex', gap: '6px' } }, [
                        h('button', {
                            type: 'button',
                            className: 'zn-btn',
                            text: 'Hủy',
                            onClick: () => closeWith(null)
                        }),
                        h('button', {
                            type: 'submit',
                            className: 'zn-btn primary',
                            text: 'Lưu & Dùng'
                        })
                    ])
                ])
            ]);

            modal = h(
                'div',
                {
                    id: 'zn-auth-modal',
                    className: 'zn-root open',
                    role: 'dialog',
                    'aria-modal': 'true',
                    onClick: (e) => {
                        if (e.target === modal) closeWith(null);
                    }
                },
                form
            );
            document.body.appendChild(modal);
            userInput.focus();
        });
    }

    function setNativeInputValue(input, value) {
        if (!input) return;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function hasLoginErrorBanner() {
        const selectors = [
            '.kc-feedback-text',
            '#input-error',
            '.alert-error',
            '.alert-danger',
            '.loginerrors',
            '.messages.error',
            '.messages--error',
            '[role="alert"].alert-danger'
        ];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el && el.offsetParent !== null && (el.textContent || '').trim().length > 2) {
                return (el.textContent || '').trim();
            }
        }
        return '';
    }

    function canAttemptAutoSubmit(scopeKey) {
        const key = `zn_autologin_last_${scopeKey}`;
        const last = parseInt(sessionStorage.getItem(key) || '0', 10);
        if (Date.now() - last < 6500) return false;
        sessionStorage.setItem(key, String(Date.now()));
        return true;
    }

    async function runUnifiedAutoLogin() {
        if (!IS_TOP || !config.autoLogin) return;

        // 1. Courses login page
        if (SITE.courses && PATH.startsWith('/login/index.php')) {
            const err = hasLoginErrorBanner();
            const ssoBtn = document.querySelector('a[href*="auth/oauth2/login.php"]');
            if (ssoBtn && !err && canAttemptAutoSubmit('courses_sso')) {
                ssoBtn.click();
                return;
            }
            const userInp = document.querySelector('#username');
            const passInp = document.querySelector('#password');
            const submitBtn = document.querySelector('#loginbtn');
            if (!userInp || !passInp || !submitBtn) return;

            if (err) {
                showToast('Đăng nhập thất bại — đã tạm dừng Auto Login để tránh khóa tài khoản', 'key', 'danger', 4500);
                return;
            }
            const acc = (await loadCredentials()) || (await openAuthModal());
            if (!acc) return;
            setNativeInputValue(userInp, acc.username);
            setNativeInputValue(passInp, acc.password);
            if (canAttemptAutoSubmit('courses_form')) {
                setTimeout(() => submitBtn.click(), 450);
            }
            return;
        }

        // 2. UIT SSO (Keycloak)
        if (SITE.sso) {
            const userInp = document.querySelector('#username');
            const passInp = document.querySelector('#password');
            const submitBtn = document.querySelector('#kc-login');
            if (!userInp || !passInp || !submitBtn) return;

            const err = hasLoginErrorBanner();
            if (err) {
                const existing = await loadCredentials();
                await openAuthModal(existing ? existing.username : '', 'Sai tài khoản/mật khẩu trên SSO — hãy cập nhật lại để tiếp tục.');
                return;
            }

            const acc = (await loadCredentials()) || (await openAuthModal());
            if (!acc) return;
            if (!userInp.value) setNativeInputValue(userInp, acc.username);
            setNativeInputValue(passInp, acc.password);

            if (canAttemptAutoSubmit('sso')) {
                setTimeout(() => submitBtn.click(), 450);
            }
            return;
        }

        // 3. Student / DAA Drupal 7 login
        if (SITE.student) {
            const userInp = document.querySelector('#user-login-form #edit-name, #user-login #edit-name, #edit-name');
            const loginForm = userInp?.closest('form');
            if (!loginForm) return;

            const passInp = loginForm.querySelector('#edit-pass, input[type="password"][name="pass"]');
            const submitBtn = loginForm.querySelector('input[type="submit"], button[type="submit"]');
            if (!passInp || !submitBtn) return;

            const captchaInp = loginForm.querySelector('#edit-english-captcha-answer, input[type="text"][name*="captcha" i]');
            const captchaImg = loginForm.querySelector('.english-captcha-image img');
            const err = hasLoginErrorBanner();

            let acc = await loadCredentials();
            if (!acc && !err) acc = await openAuthModal();
            if (!acc) return;

            setNativeInputValue(userInp, acc.username);
            setNativeInputValue(passInp, acc.password);

            if (captchaInp) {
                const alt = captchaImg?.getAttribute('alt') || '';
                const answer = alt.includes(':') ? alt.split(':')[1].trim() : '';

                if (!answer) {
                    captchaInp.focus();
                    showToast('Không lấy được đáp án CAPTCHA, vui lòng nhập tay', 'key', 'warn', 4000);
                    return;
                }
                setNativeInputValue(captchaInp, answer);
            }

            if (err) {
                showToast('Đăng nhập thất bại, đã dừng tự gửi để tránh khóa tài khoản', 'key', 'danger', 4500);
                return;
            }

            if (canAttemptAutoSubmit('student')) {
                setTimeout(() => submitBtn.click(), 600);
            }
        }
    }

    // =========================================================================
    // 7. UNIFIED FILE MODE (OPEN IN NEW TAB vs FORCE DOWNLOAD ACROSS COURSES)
    // =========================================================================
    function applyCoursesFileLinks() {
        if (!SITE.courses || !IS_TOP) return;
        const forceDownload = config.fileMode === 'download';

        // 1. All Moodle file / forcedownload links (Folder, Course View, Assign, Resource)
        const fileLinks = document.querySelectorAll('a[href*="forcedownload="], a[href*="pluginfile.php"]');
        fileLinks.forEach((link) => {
            if (link.closest('.zn-root')) return;
            try {
                const url = new URL(link.href, window.location.origin);
                if (!url.hostname.includes('courses.uit.edu.vn')) return;
                // Skip non-file endpoints (avatars, theme icons)
                if (url.pathname.includes('/user/icon/') || url.pathname.includes('/theme/image.php')) return;

                if (forceDownload) {
                    url.searchParams.set('forcedownload', '1');
                    link.removeAttribute('target');
                    link.removeAttribute('rel');
                } else {
                    if (url.searchParams.has('forcedownload')) {
                        url.searchParams.set('forcedownload', '0');
                    }
                    link.setAttribute('target', '_blank');
                    link.setAttribute('rel', 'noopener noreferrer');
                }
                if (link.href !== url.href) link.href = url.href;
            } catch { }
        });

        // 2. Standard activity / resource links open cleanly in new tab when in Open mode
        if (!forceDownload) {
            const activityLinks = document.querySelectorAll(
                '.activityinstance a, .aalink[href*="/mod/resource/"], .aalink[href*="/mod/folder/"], .block_recentlyaccesseditems a'
            );
            activityLinks.forEach((link) => {
                const href = link.getAttribute('href') || '';
                if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
                if (!link.getAttribute('target')) {
                    link.setAttribute('target', '_blank');
                    link.setAttribute('rel', 'noopener noreferrer');
                }
            });
        }
    }

    // =========================================================================
    // 8. COURSES.UIT.EDU.VN MINIMALIST WORKSPACE (TOPBAR + CMD+K + DRAWER + HERO)
    // =========================================================================
    const UIT_PORTALS = [
        { label: 'Courses LMS (Moodle)', hint: 'courses.uit.edu.vn', url: 'https://courses.uit.edu.vn/my/' },
        { label: 'Portal TKB Sinh viên', hint: 'Đồng bộ lịch học', url: 'https://portal.uit.edu.vn/sinh-vien/tkb' },
        { label: 'Cổng Đào tạo (Student / DAA)', hint: 'student.uit.edu.vn', url: 'https://student.uit.edu.vn/' },
        { label: 'Đăng ký học phần (ĐKHP)', hint: 'dkhp.uit.edu.vn', url: 'https://dkhp.uit.edu.vn/' },
        { label: 'Khảo sát môn học (Survey)', hint: 'survey.uit.edu.vn', url: 'https://survey.uit.edu.vn/' },
        { label: 'CTIM Đề cương môn học', hint: 'ctim.uit.edu.vn', url: 'https://ctim.uit.edu.vn/' },
        { label: 'Webmail Sinh viên UIT', hint: 'mail.google.com', url: 'https://mail.google.com/a/uit.edu.vn' },
        { label: 'Thư viện số UIT', hint: 'thuvien.uit.edu.vn', url: 'https://thuvien.uit.edu.vn/' },
        { label: 'Diễn đàn Sinh viên UIT', hint: 'forum.uit.edu.vn', url: 'https://forum.uit.edu.vn/' }
    ];

    function isCoursesDashboard() {
        if (!SITE.courses) return false;
        if (PATH === '/my' || PATH === '/my/' || PATH.startsWith('/my/index')) return true;
        if (document.body && (document.body.id === 'page-my-index' || document.body.classList.contains('pagelayout-mydashboard'))) {
            return true;
        }
        return false;
    }

    // Detect real student name/MSSV from Moodle DOM (never hardcoded!)
    function detectMoodleProfile() {
        const userText =
            document.querySelector('.usertext, .usermenu .userbutton, [aria-label*="User menu"]')?.textContent ||
            document.querySelector('#user-menu-toggle')?.getAttribute('aria-label') ||
            '';
        const cleaned = userText.replace(/\s+/g, ' ').trim();
        if (cleaned && cleaned.length >= 3 && cleaned.length <= 60 && !config.profileName) {
            config.profileName = cleaned;
            saveConfig();
        }
        const idMatch = cleaned.match(/\b(1[89]|2[0-9])\d{6}\b/);
        if (idMatch && !config.profileId) {
            config.profileId = idMatch[0];
            saveConfig();
        }
    }

    // Fetch real Moodle upcoming deadlines via AJAX (with DOM Timeline fallback)
    async function fetchRealMoodleDeadlines() {
        const results = [];
        const seen = new Set();

        // 1. Try Moodle internal webservice using active session key
        try {
            let sesskey =
                (document.querySelector('input[name="sesskey"]')?.value) ||
                ((document.querySelector('a[href*="sesskey="]')?.getAttribute('href') || '').match(/sesskey=([^&]+)/)?.[1]) ||
                '';
            if (!sesskey) {
                for (const sc of document.querySelectorAll('script')) {
                    const m = (sc.textContent || '').match(/"sesskey"\s*:\s*"([^"]+)"/);
                    if (m) {
                        sesskey = m[1];
                        break;
                    }
                }
            }

            if (sesskey) {
                const nowSec = Math.floor(Date.now() / 1000) - 86400; // include overdue within last 24h
                const res = await fetch(
                    `/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskey)}&info=core_calendar_get_action_events_by_timesort`,
                    {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify([
                            {
                                index: 0,
                                methodname: 'core_calendar_get_action_events_by_timesort',
                                args: {
                                    limitnum: 20,
                                    timesortfrom: nowSec,
                                    limittononsuspendedevents: true
                                }
                            }
                        ])
                    }
                );
                if (res.ok) {
                    const json = await res.json();
                    const events = json?.[0]?.data?.events;
                    if (Array.isArray(events)) {
                        for (const ev of events) {
                            const id = `moodle-${ev.id}`;
                            if (seen.has(id)) continue;
                            seen.add(id);
                            const dueMs = (ev.timesort || ev.timestart || 0) * 1000;
                            const actionUrl = (ev.action && ev.action.url) || ev.url || '#';
                            const rawName = (ev.activityname || ev.name || 'Nhiệm vụ LMS').trim();
                            const descHint = (ev.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                            const displayName =
                                rawName.toLowerCase() === 'nộp bài về nhà tới hạn' && descHint && descHint.length <= 70
                                    ? `${rawName} — ${descHint}`
                                    : rawName;
                            results.push({
                                id,
                                name: displayName,
                                course: (ev.course && (ev.course.fullname || ev.course.shortname)) || 'Courses UIT',
                                link: ev.url || actionUrl,
                                submitLink: actionUrl,
                                dueMs,
                                timeText: '',
                                isCustom: false
                            });
                        }
                    }
                }
            }
        } catch { }

        // 2. Fallback: scrape visible Moodle Timeline / Calendar DOM if AJAX returned 0
        if (results.length === 0) {
            const nodes = document.querySelectorAll('.timeline-event-list-item, [data-region="event-item"]');
            nodes.forEach((el, idx) => {
                const a = el.querySelector('a[data-action="view-event"], .event-name a, a[href*="/mod/"]');
                if (!a) return;
                const name = (a.getAttribute('title') || a.textContent || '').trim();
                const link = a.getAttribute('href') || '#';
                const id = `dom-${idx}-${name.slice(0, 24)}`;
                if (!name || seen.has(id)) return;
                seen.add(id);
                results.push({
                    id,
                    name,
                    course: (el.querySelector('small, .text-muted')?.textContent || 'Courses UIT').trim(),
                    link,
                    submitLink: link,
                    dueMs: 0,
                    timeText: (el.querySelector('time, .text-nowrap')?.textContent || 'Sắp tới hạn').trim(),
                    isCustom: false
                });
            });
        }

        return results;
    }

    function formatDeadlineTiming(item) {
        if (!item.dueMs) {
            return {
                label: item.timeText || 'Sắp tới hạn',
                level: item.level || 'normal',
                within24h: item.level === 'urgent',
                withinWeek: true
            };
        }
        const diffMs = item.dueMs - Date.now();
        const diffHrs = diffMs / 3600000;
        const d = new Date(item.dueMs);
        const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const ddmm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

        if (diffMs < 0) {
            return { label: `Quá hạn · ${ddmm}`, level: 'danger', within24h: true, withinWeek: true };
        }
        if (diffHrs <= 24) {
            const hrs = Math.max(1, Math.round(diffHrs));
            return { label: `Còn ${hrs}g · ${hhmm}`, level: 'danger', within24h: true, withinWeek: true };
        }
        if (diffHrs <= 72) {
            const days = Math.ceil(diffHrs / 24);
            return { label: `Còn ${days} ngày · ${ddmm}`, level: 'warn', within24h: false, withinWeek: true };
        }
        return {
            label: `${ddmm} · ${hhmm}`,
            level: 'normal',
            within24h: false,
            withinWeek: diffHrs <= 168
        };
    }

    // Shared Pomodoro Engine (reflected live in Navbar Pill + Drawer)
    const pomoState = {
        minutes: 25,
        secondsLeft: 25 * 60,
        running: false,
        timer: null,
        listeners: new Set()
    };

    function getTodayPomoStats() {
        const today = todayISO();
        const saved = gmGet(KEYS.POMO, { date: today, count: 0, totalMins: 0 });
        if (!saved || saved.date !== today) {
            return { date: today, count: 0, totalMins: 0 };
        }
        return saved;
    }

    function notifyPomoListeners() {
        pomoState.listeners.forEach((fn) => {
            try { fn(); } catch { }
        });
    }

    function setPomoPreset(mins) {
        if (pomoState.running) return;
        pomoState.minutes = mins;
        pomoState.secondsLeft = mins * 60;
        notifyPomoListeners();
    }

    function togglePomoRunning() {
        if (pomoState.running) {
            clearInterval(pomoState.timer);
            pomoState.timer = null;
            pomoState.running = false;
            notifyPomoListeners();
            return;
        }
        pomoState.running = true;
        notifyPomoListeners();
        pomoState.timer = setInterval(() => {
            if (pomoState.secondsLeft <= 1) {
                clearInterval(pomoState.timer);
                pomoState.timer = null;
                pomoState.running = false;
                const stats = getTodayPomoStats();
                stats.count += 1;
                stats.totalMins += pomoState.minutes;
                gmSet(KEYS.POMO, stats);
                pomoState.secondsLeft = pomoState.minutes * 60;
                playChime();
                showToast(`Hoàn thành phiên Pomodoro ${pomoState.minutes} phút (hôm nay: ${stats.count})`, 'check', 'success', 4500);
                notifyPomoListeners();
            } else {
                pomoState.secondsLeft -= 1;
                notifyPomoListeners();
            }
        }, 1000);
    }

    function resetPomo() {
        clearInterval(pomoState.timer);
        pomoState.timer = null;
        pomoState.running = false;
        pomoState.secondsLeft = pomoState.minutes * 60;
        notifyPomoListeners();
    }

    function formatPomoClock() {
        const m = String(Math.floor(pomoState.secondsLeft / 60)).padStart(2, '0');
        const s = String(pomoState.secondsLeft % 60).padStart(2, '0');
        return `${m}:${s}`;
    }

    // Drawer + Command Palette Controllers (Courses)
    let openDrawerFn = null;
    let openCmdPaletteFn = null;
    let syncNavbarControlsFn = null;
    let refreshHeroDeadlinesFn = null;
    let lastFocusedBeforeOverlay = null;

    function buildCoursesWorkspaceShell() {
        if (!SITE.courses || !IS_TOP) return;
        ensureBaseZenithStyles();
        detectMoodleProfile();

        // --- A. SLIDE-OVER DRAWER ---
        if (!document.getElementById('zn-drawer')) {
            let activeDrawerTab = 'tkb';

            const backdrop = h('div', {
                id: 'zn-drawer-backdrop',
                className: 'zn-root',
                onClick: () => closeDrawer()
            });

            const drawerBody = h('div', { className: 'zn-drawer-body' });

            // Pane 1: TKB (Weekly schedule prioritized + multi-week selector)
            const paneTkb = h('div', { className: 'zn-pane active', dataset: { pane: 'tkb' } });
            let selectedWeekKey = '';

            function renderTkbPane() {
                clearEl(paneTkb);
                const tkb = getSyncedTKB();
                const tIso = todayISO();
                const curMon = getMondayISOOfDate();
                const todayNum = new Date().getDay();
                const weekKeys = Object.keys(tkb.weeks).sort().reverse();

                if (!selectedWeekKey || !tkb.weeks[selectedWeekKey]) {
                    selectedWeekKey = tkb.weeks[curMon] ? curMon : (weekKeys[0] || '');
                }

                const activeWeek = selectedWeekKey ? tkb.weeks[selectedWeekKey] : null;
                const syncText = activeWeek
                    ? `${activeWeek.label} · ${activeWeek.items.length} buổi`
                    : tkb.syncedAt
                        ? `ĐKHP · Đồng bộ lúc ${new Date(tkb.syncedAt).toLocaleString('vi-VN')}`
                        : 'Chưa đồng bộ Lịch tuần từ Portal';

                paneTkb.appendChild(
                    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } }, [
                        h('span', { style: { fontSize: '12px', color: 'var(--zn-text-2)' }, text: syncText }),
                        h(
                            'a',
                            {
                                href: 'https://portal.uit.edu.vn/sinh-vien/tkb?zenith_sync=week',
                                target: '_blank',
                                rel: 'noopener noreferrer',
                                className: 'zn-btn sm primary'
                            },
                            [createSvg('refresh', 13), h('span', { text: 'Đồng bộ Lịch tuần' })]
                        )
                    ])
                );

                // Multi-week switcher if user synced >1 week on Portal
                if (weekKeys.length > 1) {
                    paneTkb.appendChild(
                        h(
                            'div',
                            { className: 'zn-seg' },
                            weekKeys.slice(0, 4).map((wk) =>
                                h('button', {
                                    type: 'button',
                                    className: 'zn-seg-btn zn-mono',
                                    'aria-pressed': String(wk === selectedWeekKey),
                                    text: isoToShortDate(wk),
                                    onClick: () => {
                                        selectedWeekKey = wk;
                                        renderTkbPane();
                                    }
                                })
                            )
                        )
                    );
                }

                const listToRender = activeWeek ? activeWeek.items : tkb.dkhpItems;
                if (!listToRender || !listToRender.length) {
                    paneTkb.appendChild(
                        h('div', { className: 'zn-empty' }, [
                            createSvg('calendar', 20),
                            h('div', { text: 'Chưa có dữ liệu Lịch tuần.' }),
                            h('div', {
                                style: { fontSize: '11.5px', color: 'var(--zn-text-3)' },
                                text: 'Bấm "Đồng bộ Lịch tuần" để mở Portal — Zenith sẽ tự chuyển sang tab Lịch tuần và đồng bộ đúng ngày thực tế.'
                            })
                        ])
                    );
                    return;
                }

                const tbody = h('tbody');
                const sorted = [...listToRender].sort((a, b) => {
                    if (a.dateISO && b.dateISO && a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
                    return (a.dayNum - b.dayNum) || ((a.startMin || 0) - (b.startMin || 0));
                });

                for (const item of sorted) {
                    const isToday = item.dateISO ? item.dateISO === tIso : item.dayNum === todayNum;
                    const kindPill =
                        item.kind === 'makeup'
                            ? h('span', { className: 'zn-pill success', style: { marginLeft: '5px' }, text: 'Lịch bù' })
                            : item.kind === 'ht2'
                                ? h('span', { className: 'zn-pill warn', style: { marginLeft: '5px' }, text: 'HT2' })
                                : item.kind === 'online'
                                    ? h('span', { className: 'zn-pill info', style: { marginLeft: '5px' }, text: 'Trực tuyến' })
                                    : null;

                    tbody.appendChild(
                        h('tr', { className: isToday ? 'is-today' : '' }, [
                            h('td', {}, [
                                h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap' } }, [
                                    h('span', { className: 'zn-mono', style: { fontWeight: '600', color: 'var(--zn-accent)' }, text: item.code }),
                                    kindPill
                                ]),
                                h('div', { style: { fontSize: '12px', marginTop: '2px' }, text: item.name }),
                                item.lecturer
                                    ? h('div', { style: { fontSize: '11px', color: 'var(--zn-text-3)', marginTop: '2px' }, text: item.lecturer })
                                    : null
                            ]),
                            h('td', { style: { whiteSpace: 'nowrap' } }, [
                                h('div', { style: { fontWeight: '600' }, text: item.dateISO ? `${item.dayName} (${isoToShortDate(item.dateISO)})` : (item.dayName || 'Khác') }),
                                h('div', { className: 'zn-mono', style: { fontSize: '11px', color: 'var(--zn-text-2)' }, text: `${item.period} · ${item.htgd || 'LT'}` }),
                                h('div', { className: 'zn-mono', style: { fontSize: '11px', color: 'var(--zn-text-3)' }, text: item.room || '-' })
                            ])
                        ])
                    );
                }

                paneTkb.appendChild(
                    h('table', { className: 'zn-tkb-table' }, [
                        h('thead', {}, h('tr', {}, [h('th', { text: 'Môn học' }), h('th', { text: 'Ngày / Tiết / Phòng' })])),
                        tbody
                    ])
                );

                paneTkb.appendChild(
                    h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, [
                        h('button', {
                            type: 'button',
                            className: 'zn-btn ghost sm',
                            text: 'Xóa cache TKB',
                            onClick: () => {
                                gmDel(KEYS.TKB);
                                selectedWeekKey = '';
                                renderTkbPane();
                                if (refreshHeroDeadlinesFn) refreshHeroDeadlinesFn();
                                showToast('Đã xóa cache TKB', 'trash', 'warn');
                            }
                        })
                    ])
                );
            }

            // Pane 2: Pomodoro
            const panePomo = h('div', { className: 'zn-pane', dataset: { pane: 'pomo' } });
            const pomoDigitsEl = h('div', { className: 'zn-pomo-time', text: formatPomoClock() });
            const pomoToggleBtn = h('button', {
                type: 'button',
                className: 'zn-btn primary',
                style: { minWidth: '120px' },
                onClick: togglePomoRunning
            });
            const pomoStatsEl = h('div', { style: { fontSize: '12px', color: 'var(--zn-text-2)' } });
            const presetBtns = [25, 50, 15, 5].map((mins) =>
                h('button', {
                    type: 'button',
                    className: 'zn-seg-btn',
                    'aria-pressed': String(pomoState.minutes === mins),
                    text: mins === 5 ? 'Nghỉ 5p' : `${mins}p`,
                    onClick: () => setPomoPreset(mins)
                })
            );

            function syncPomoPane() {
                pomoDigitsEl.textContent = formatPomoClock();
                clearEl(pomoToggleBtn);
                pomoToggleBtn.appendChild(createSvg(pomoState.running ? 'pause' : 'play', 13));
                pomoToggleBtn.appendChild(h('span', { text: pomoState.running ? 'Tạm dừng' : 'Bắt đầu' }));
                pomoToggleBtn.className = pomoState.running ? 'zn-btn danger' : 'zn-btn primary';
                presetBtns.forEach((btn, idx) => {
                    const mins = [25, 50, 15, 5][idx];
                    btn.setAttribute('aria-pressed', String(pomoState.minutes === mins));
                    btn.disabled = pomoState.running;
                });
                const st = getTodayPomoStats();
                pomoStatsEl.textContent = `Hôm nay: ${st.count} phiên · ${st.totalMins} phút tập trung`;
            }
            pomoState.listeners.add(syncPomoPane);

            panePomo.appendChild(
                h('div', { className: 'zn-pomo-box' }, [
                    h('div', { className: 'zn-seg', style: { width: '100%' } }, presetBtns),
                    pomoDigitsEl,
                    h('div', { style: { display: 'flex', gap: '8px' } }, [
                        pomoToggleBtn,
                        h('button', { type: 'button', className: 'zn-btn', text: 'Đặt lại', onClick: resetPomo })
                    ]),
                    pomoStatsEl
                ])
            );
            syncPomoPane();

            // Pane 3: Notes & To-Do
            const paneNotes = h('div', { className: 'zn-pane', dataset: { pane: 'notes' } });
            const todoInput = h('input', {
                type: 'text',
                className: 'zn-input',
                placeholder: 'Thêm việc học cần làm rồi nhấn Enter...'
            });
            const todoListEl = h('div', { className: 'zn-list', style: { maxHeight: '220px' } });

            function renderTodos() {
                clearEl(todoListEl);
                const list = gmGet(KEYS.TODOS, []);
                if (!Array.isArray(list) || list.length === 0) {
                    todoListEl.appendChild(
                        h('div', { className: 'zn-empty', style: { padding: '14px' }, text: 'Chưa có công việc nào.' })
                    );
                    return;
                }
                list.forEach((item, idx) => {
                    const cb = h('input', {
                        type: 'checkbox',
                        style: { accentColor: 'var(--zn-accent)', cursor: 'pointer', flexShrink: '0' },
                        onChange: () => {
                            list[idx].done = cb.checked;
                            gmSet(KEYS.TODOS, list);
                            renderTodos();
                        }
                    });
                    cb.checked = Boolean(item.done);

                    todoListEl.appendChild(
                        h('div', { className: `zn-row-item ${item.done ? 'done' : ''}`, style: { padding: '8px 10px' } }, [
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
                                cb,
                                h('span', { className: 'zn-row-title', style: { flex: '1', fontSize: '12.5px', fontWeight: '500' }, text: item.text }),
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'zn-btn ghost sm',
                                        'aria-label': 'Xóa việc',
                                        onClick: () => {
                                            list.splice(idx, 1);
                                            gmSet(KEYS.TODOS, list);
                                            renderTodos();
                                        }
                                    },
                                    createSvg('x', 13)
                                )
                            ])
                        ])
                    );
                });
            }

            function addTodo() {
                const text = todoInput.value.trim();
                if (!text) return;
                const list = gmGet(KEYS.TODOS, []);
                list.unshift({ text, done: false });
                gmSet(KEYS.TODOS, list);
                todoInput.value = '';
                renderTodos();
            }

            todoInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addTodo();
                }
            });

            const notesStatusEl = h('span', { style: { fontSize: '11px', color: 'var(--zn-success)' }, text: 'Tự động lưu' });
            const notesArea = h('textarea', {
                className: 'zn-textarea',
                style: { minHeight: '190px', resize: 'vertical' },
                placeholder: 'Ghi chú nhanh link lớp học, công thức, tài liệu ôn thi...'
            });
            notesArea.value = gmGet(KEYS.NOTES, '');
            const saveNotesDebounced = debounce(() => {
                gmSet(KEYS.NOTES, notesArea.value);
                notesStatusEl.textContent = 'Đã lưu';
            }, 350);
            notesArea.addEventListener('input', () => {
                notesStatusEl.textContent = 'Đang lưu...';
                saveNotesDebounced();
            });

            paneNotes.appendChild(
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
                    h('div', { style: { fontSize: '12.5px', fontWeight: '600' }, text: 'Danh sách việc cần làm' }),
                    h('div', { style: { display: 'flex', gap: '6px' } }, [
                        todoInput,
                        h('button', { type: 'button', className: 'zn-btn primary', text: 'Thêm', onClick: addTodo })
                    ]),
                    todoListEl
                ])
            );
            paneNotes.appendChild(
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' } }, [
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
                        h('span', { style: { fontSize: '12.5px', fontWeight: '600' }, text: 'Ghi chú nhanh' }),
                        notesStatusEl
                    ]),
                    notesArea
                ])
            );
            renderTodos();

            // Pane 4: GPA Calculator
            const paneGpa = h('div', { className: 'zn-pane', dataset: { pane: 'gpa' } });
            const savedGpa = gmGet(KEYS.GPA, { cur: '8.0', done: '60', now: '16', target: '8.5' });

            const gpaInputs = {
                cur: h('input', { type: 'number', step: '0.05', min: '0', max: '10', className: 'zn-input zn-mono', value: savedGpa.cur }),
                done: h('input', { type: 'number', step: '1', min: '0', max: '250', className: 'zn-input zn-mono', value: savedGpa.done }),
                now: h('input', { type: 'number', step: '1', min: '0', max: '40', className: 'zn-input zn-mono', value: savedGpa.now }),
                target: h('input', { type: 'number', step: '0.05', min: '0', max: '10', className: 'zn-input zn-mono', value: savedGpa.target })
            };
            const gpaOut10 = h('div', { className: 'zn-mono', style: { fontSize: '26px', fontWeight: '700', color: 'var(--zn-text)' } });
            const gpaOut4 = h('div', { className: 'zn-mono', style: { fontSize: '12.5px', color: 'var(--zn-accent)' } });

            function updateGpaCalc() {
                const cur = clamp(gpaInputs.cur.value, 0, 10, 0);
                const done = clamp(gpaInputs.done.value, 0, 300, 0);
                const now = clamp(gpaInputs.now.value, 0, 50, 0);
                const target = clamp(gpaInputs.target.value, 0, 10, 0);
                gmSet(KEYS.GPA, {
                    cur: gpaInputs.cur.value,
                    done: gpaInputs.done.value,
                    now: gpaInputs.now.value,
                    target: gpaInputs.target.value
                });
                const total = done + now;
                const g10 = total > 0 ? (cur * done + target * now) / total : 0;
                const g4 = (g10 / 10) * 4;
                const rank = g10 >= 9 ? 'Xuất sắc' : g10 >= 8 ? 'Giỏi' : g10 >= 7 ? 'Khá' : g10 >= 5 ? 'Trung bình' : 'Cần cải thiện';
                gpaOut10.textContent = `${g10.toFixed(2)} / 10.0`;
                gpaOut4.textContent = `${g4.toFixed(2)} / 4.0 · ${rank} (${total} TC)`;
            }
            Object.values(gpaInputs).forEach((inp) => inp.addEventListener('input', updateGpaCalc));

            paneGpa.appendChild(
                h('div', { className: 'zn-pomo-box', style: { padding: '16px', gap: '6px' } }, [
                    h('div', { style: { fontSize: '12px', color: 'var(--zn-text-2)' }, text: 'GPA tích lũy dự kiến' }),
                    gpaOut10,
                    gpaOut4
                ])
            );
            paneGpa.appendChild(
                h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } }, [
                    h('div', { className: 'zn-field' }, [h('label', { text: 'GPA hiện tại (thang 10)' }), gpaInputs.cur]),
                    h('div', { className: 'zn-field' }, [h('label', { text: 'Tín chỉ đã tích lũy' }), gpaInputs.done]),
                    h('div', { className: 'zn-field' }, [h('label', { text: 'Tín chỉ học kỳ này' }), gpaInputs.now]),
                    h('div', { className: 'zn-field' }, [h('label', { text: 'Điểm kỳ vọng kỳ này' }), gpaInputs.target])
                ])
            );
            updateGpaCalc();

            // Pane 5: Unified Module Settings
            const paneSettings = h('div', { className: 'zn-pane', dataset: { pane: 'settings' } });

            function buildSwitch(title, sub, getVal, onToggle) {
                const row = h(
                    'button',
                    {
                        type: 'button',
                        className: 'zn-switch-row',
                        role: 'switch',
                        'aria-checked': String(getVal()),
                        onClick: () => {
                            onToggle();
                            row.setAttribute('aria-checked', String(getVal()));
                        }
                    },
                    [
                        h('span', { className: 'zn-switch-text' }, [
                            h('span', { className: 'zn-switch-title', text: title }),
                            h('span', { className: 'zn-switch-sub', text: sub })
                        ]),
                        h('span', { className: 'zn-toggle', 'aria-hidden': 'true' })
                    ]
                );
                return row;
            }

            function renderSettingsPane() {
                clearEl(paneSettings);

                // 3-Mode Theme Picker (Obsidian Dark / Warm Washi Paper / Moodle Default)
                const themePicker = h('div', { className: 'zn-field' }, [
                    h('label', { text: 'Giao diện Courses UIT' }),
                    h(
                        'div',
                        { className: 'zn-seg' },
                        [
                            ['dark', 'Obsidian Tối'],
                            ['washi', 'Giấy Washi'],
                            ['native', 'Moodle Gốc']
                        ].map(([mode, label]) =>
                            h('button', {
                                type: 'button',
                                className: 'zn-seg-btn',
                                'aria-pressed': String(config.themeMode === mode),
                                text: label,
                                onClick: () => {
                                    config.themeMode = mode;
                                    saveConfig();
                                    applyCoursesThemeState();
                                    if (syncNavbarControlsFn) syncNavbarControlsFn();
                                    renderSettingsPane();
                                    const toastMap = {
                                        dark: ['Obsidian Dark Theme', 'moon'],
                                        washi: ['Washi Paper Light (chống chói)', 'sun'],
                                        native: ['Giao diện Moodle gốc', 'sun']
                                    };
                                    showToast(`Giao diện: ${toastMap[mode][0]}`, toastMap[mode][1], 'info');
                                }
                            })
                        )
                    )
                ]);
                paneSettings.appendChild(themePicker);

                paneSettings.appendChild(
                    buildSwitch(
                        'Dashboard Hero (Lịch & Deadline)',
                        'Hiển thị khung Lịch hôm nay + Deadline trên trang chủ LMS',
                        () => config.dashboardHero,
                        () => {
                            config.dashboardHero = !config.dashboardHero;
                            saveConfig();
                            const hero = document.getElementById('zn-hero');
                            if (hero) hero.style.display = config.dashboardHero ? 'block' : 'none';
                            else if (config.dashboardHero && isCoursesDashboard()) mountCoursesDashboardHero();
                        }
                    )
                );

                paneSettings.appendChild(
                    buildSwitch(
                        'Chế độ tải file trực tiếp',
                        config.fileMode === 'download' ? 'Đang ép tải xuống (forcedownload=1)' : 'Đang mở tài liệu trong tab mới',
                        () => config.fileMode === 'download',
                        () => {
                            config.fileMode = config.fileMode === 'download' ? 'open' : 'download';
                            saveConfig();
                            applyCoursesFileLinks();
                            if (syncNavbarControlsFn) syncNavbarControlsFn();
                            renderSettingsPane();
                            showToast(
                                config.fileMode === 'download' ? 'Chế độ file: Tải xuống' : 'Chế độ file: Mở tab mới',
                                config.fileMode === 'download' ? 'download' : 'external',
                                'info'
                            );
                        }
                    )
                );

                paneSettings.appendChild(
                    buildSwitch(
                        'Unified Auto Login (SSO / Courses / DAA)',
                        'Tự điền tài khoản dùng chung qua GM storage (không bypass CAPTCHA)',
                        () => config.autoLogin,
                        () => {
                            config.autoLogin = !config.autoLogin;
                            saveConfig();
                        }
                    )
                );

                paneSettings.appendChild(
                    h('div', { style: { display: 'flex', gap: '8px' } }, [
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'zn-btn',
                                style: { flex: '1' },
                                onClick: async () => {
                                    const cur = await loadCredentials();
                                    await openAuthModal(cur ? cur.username : '');
                                }
                            },
                            [createSvg('key', 13), h('span', { text: 'Quản lý tài khoản UIT' })]
                        )
                    ])
                );

                paneSettings.appendChild(
                    buildSwitch(
                        'Survey Helper (survey.uit.edu.vn)',
                        'Thanh công cụ hỗ trợ điền khảo sát LimeSurvey an toàn',
                        () => config.surveyHelper,
                        () => {
                            config.surveyHelper = !config.surveyHelper;
                            saveConfig();
                        }
                    )
                );

                paneSettings.appendChild(
                    buildSwitch(
                        'ĐKHP Auto Enroll (dkhp.uit.edu.vn)',
                        'Panel quét mã môn & F5 ngẫu nhiên trên cổng ĐKHP',
                        () => config.dkhpHelper,
                        () => {
                            config.dkhpHelper = !config.dkhpHelper;
                            saveConfig();
                        }
                    )
                );

                paneSettings.appendChild(
                    buildSwitch(
                        'Quiz & H5P AI Bridge',
                        'Click trái: Copy | Chuột phải / Shift+Click: Giải ngầm',
                        () => config.quizBridge,
                        () => {
                            config.quizBridge = !config.quizBridge;
                            saveConfig();
                            renderSettingsPane();
                        }
                    )
                );

                if (config.quizBridge) {
                    const targetRow = h('div', { className: 'zn-seg' }, [
                        h('button', {
                            type: 'button',
                            className: 'zn-seg-btn',
                            'aria-pressed': String(config.quizBridgeTarget === 'google_ai'),
                            text: 'Google AI (udm=50)',
                            onClick: () => {
                                config.quizBridgeTarget = 'google_ai';
                                saveConfig();
                                renderSettingsPane();
                            }
                        }),
                        h('button', {
                            type: 'button',
                            className: 'zn-seg-btn',
                            'aria-pressed': String(config.quizBridgeTarget === 'gemini'),
                            text: 'Gemini Web',
                            onClick: () => {
                                config.quizBridgeTarget = 'gemini';
                                saveConfig();
                                renderSettingsPane();
                            }
                        })
                    ]);
                    paneSettings.appendChild(targetRow);

                    paneSettings.appendChild(
                        buildSwitch(
                            'Tự động tích / điền đáp án Quiz',
                            'Chỉ tự chọn sau khi AI hoàn tất câu trả lời',
                            () => config.quizAutoFill,
                            () => {
                                config.quizAutoFill = !config.quizAutoFill;
                                saveConfig();
                            }
                        )
                    );

                    paneSettings.appendChild(
                        buildSwitch(
                            'Kèm prompt ngắn gọn khi Click trái Copy',
                            'Gắn sẵn hướng dẫn trả lời ngắn vào clipboard',
                            () => config.quizCopyWithPrompt,
                            () => {
                                config.quizCopyWithPrompt = !config.quizCopyWithPrompt;
                                saveConfig();
                            }
                        )
                    );

                    if (config.quizBridgeTarget === 'gemini') {
                        const urlInp = h('input', {
                            type: 'url',
                            className: 'zn-input',
                            placeholder: 'https://gemini.google.com/app/... (để trống = chat mới)',
                            value: config.quizGeminiUrl
                        });
                        urlInp.addEventListener('change', () => {
                            config.quizGeminiUrl = urlInp.value.trim();
                            saveConfig();
                            showToast('Đã lưu URL đoạn chat Gemini', 'check', 'success');
                        });
                        paneSettings.appendChild(
                            h('div', { className: 'zn-field' }, [
                                h('label', { text: 'URL đoạn chat Gemini cố định' }),
                                urlInp
                            ])
                        );
                    }
                }
            }

            drawerBody.appendChild(paneTkb);
            drawerBody.appendChild(panePomo);
            drawerBody.appendChild(paneNotes);
            drawerBody.appendChild(paneGpa);
            drawerBody.appendChild(paneSettings);

            const drawerTabDefs = [
                ['tkb', 'TKB'],
                ['pomo', 'Pomodoro'],
                ['notes', 'Ghi chú'],
                ['gpa', 'GPA'],
                ['settings', 'Cài đặt']
            ];
            const drawerTabBtns = {};
            const tabSeg = h(
                'div',
                { className: 'zn-seg', role: 'tablist' },
                drawerTabDefs.map(([id, label]) => {
                    const btn = h('button', {
                        type: 'button',
                        className: 'zn-seg-btn',
                        role: 'tab',
                        'aria-selected': String(id === activeDrawerTab),
                        text: label,
                        onClick: () => switchDrawerTab(id)
                    });
                    drawerTabBtns[id] = btn;
                    return btn;
                })
            );

            function switchDrawerTab(tabId) {
                activeDrawerTab = tabId;
                for (const [id, btn] of Object.entries(drawerTabBtns)) {
                    btn.setAttribute('aria-selected', String(id === tabId));
                }
                [paneTkb, panePomo, paneNotes, paneGpa, paneSettings].forEach((pane) => {
                    pane.classList.toggle('active', pane.dataset.pane === tabId);
                });
                if (tabId === 'tkb') renderTkbPane();
                if (tabId === 'settings') renderSettingsPane();
            }

            const drawer = h(
                'aside',
                { id: 'zn-drawer', className: 'zn-root', role: 'dialog', 'aria-label': 'UIT Zenith Workspace' },
                [
                    h('div', { className: 'zn-drawer-head' }, [
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', fontSize: '14px' } }, [
                            createSvg('zenith', 16),
                            h('span', { text: 'UIT Zenith Workspace' })
                        ]),
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'zn-btn ghost sm',
                                'aria-label': 'Đóng ngăn tiện ích',
                                onClick: () => closeDrawer()
                            },
                            createSvg('x', 15)
                        )
                    ]),
                    h('div', { className: 'zn-drawer-tabs' }, tabSeg),
                    drawerBody
                ]
            );

            function openDrawer(tabId = 'tkb') {
                lastFocusedBeforeOverlay = document.activeElement;
                switchDrawerTab(tabId);
                backdrop.classList.add('open');
                drawer.classList.add('open');
            }

            function closeDrawer() {
                backdrop.classList.remove('open');
                drawer.classList.remove('open');
                if (lastFocusedBeforeOverlay && lastFocusedBeforeOverlay.focus) {
                    lastFocusedBeforeOverlay.focus();
                }
            }

            openDrawerFn = openDrawer;
            document.body.appendChild(backdrop);
            document.body.appendChild(drawer);
        }

        // --- B. COMMAND PALETTE (CTRL+K) ---
        if (!document.getElementById('zn-cmd-backdrop')) {
            let cmdItems = [];
            let filtered = [];
            let selectedIdx = 0;

            const searchInput = h('input', {
                type: 'text',
                placeholder: 'Tìm môn học, cổng UIT, tiện ích hoặc cài đặt...',
                'aria-label': 'Tìm kiếm lệnh Zenith'
            });
            const resultsEl = h('div', { className: 'zn-cmd-results', role: 'listbox' });

            function collectCommandItems() {
                const items = [];

                // 1. Live Moodle enrolled courses from DOM
                const seenCourses = new Set();
                document.querySelectorAll('a[href*="/course/view.php?id="]').forEach((a) => {
                    const href = a.href;
                    const title = (a.getAttribute('title') || a.textContent || '').replace(/\s+/g, ' ').trim();
                    if (!title || title.length < 3 || seenCourses.has(href)) return;
                    seenCourses.add(href);
                    items.push({
                        group: 'Môn học trên LMS',
                        icon: 'book',
                        label: title,
                        hint: 'Mở môn',
                        run: () => window.open(href, '_self')
                    });
                });

                // 2. Quick Actions
                items.push(
                    {
                        group: 'Tác vụ nhanh',
                        icon: config.themeMode === 'dark' ? 'sun' : 'moon',
                        label: config.themeMode === 'dark' ? 'Chuyển sang Giấy Washi (Light chống chói)' : 'Chuyển sang Obsidian Dark Theme',
                        hint: 'Giao diện',
                        run: () => {
                            config.themeMode = config.themeMode === 'dark' ? 'washi' : 'dark';
                            saveConfig();
                            applyCoursesThemeState();
                            if (syncNavbarControlsFn) syncNavbarControlsFn();
                            showToast(
                                config.themeMode === 'dark' ? 'Giao diện: Obsidian Dark' : 'Giao diện: Giấy Washi (chống chói)',
                                config.themeMode === 'dark' ? 'moon' : 'sun',
                                'info'
                            );
                        }
                    },
                    {
                        group: 'Tác vụ nhanh',
                        icon: config.fileMode === 'download' ? 'external' : 'download',
                        label: config.fileMode === 'download' ? 'Chuyển file sang Mở tab mới' : 'Chuyển file sang Tải xuống',
                        hint: 'File Mode',
                        run: () => {
                            config.fileMode = config.fileMode === 'download' ? 'open' : 'download';
                            saveConfig();
                            applyCoursesFileLinks();
                            if (syncNavbarControlsFn) syncNavbarControlsFn();
                            showToast(
                                config.fileMode === 'download' ? 'Chế độ file: Tải xuống' : 'Chế độ file: Mở tab mới',
                                config.fileMode === 'download' ? 'download' : 'external',
                                'info'
                            );
                        }
                    },
                    { group: 'Tiện ích Zenith', icon: 'calendar', label: 'Mở Thời khóa biểu đầy đủ', hint: 'Drawer', run: () => openDrawerFn('tkb') },
                    { group: 'Tiện ích Zenith', icon: 'clock', label: 'Mở Đồng hồ Pomodoro', hint: formatPomoClock(), run: () => openDrawerFn('pomo') },
                    { group: 'Tiện ích Zenith', icon: 'note', label: 'Mở Sổ tay & To-Do', hint: 'Drawer', run: () => openDrawerFn('notes') },
                    { group: 'Tiện ích Zenith', icon: 'calc', label: 'Mở Dự toán GPA', hint: 'Drawer', run: () => openDrawerFn('gpa') },
                    { group: 'Tiện ích Zenith', icon: 'sliders', label: 'Cài đặt Module & Quiz Bridge', hint: 'Settings', run: () => openDrawerFn('settings') },
                    {
                        group: 'Tiện ích Zenith',
                        icon: 'key',
                        label: 'Đổi / Xóa tài khoản UIT Auto Login',
                        hint: 'SSO',
                        run: async () => {
                            const cur = await loadCredentials();
                            await openAuthModal(cur ? cur.username : '');
                        }
                    }
                );

                // 3. UIT Portals
                for (const p of UIT_PORTALS) {
                    items.push({
                        group: 'Cổng thông tin UIT',
                        icon: 'external',
                        label: p.label,
                        hint: p.hint,
                        run: () => window.open(p.url, '_blank', 'noopener,noreferrer')
                    });
                }

                return items;
            }

            function renderCmdResults() {
                clearEl(resultsEl);
                const q = searchInput.value.trim().toLowerCase();
                filtered = q
                    ? cmdItems.filter((it) => `${it.label} ${it.hint} ${it.group}`.toLowerCase().includes(q))
                    : cmdItems;

                if (selectedIdx >= filtered.length) selectedIdx = Math.max(0, filtered.length - 1);

                if (filtered.length === 0) {
                    resultsEl.appendChild(h('div', { className: 'zn-empty', style: { margin: '8px' }, text: 'Không tìm thấy lệnh phù hợp.' }));
                    return;
                }

                let lastGroup = '';
                filtered.forEach((item, idx) => {
                    if (item.group !== lastGroup) {
                        lastGroup = item.group;
                        resultsEl.appendChild(h('div', { className: 'zn-cmd-group', text: lastGroup }));
                    }
                    const btn = h(
                        'button',
                        {
                            type: 'button',
                            className: `zn-cmd-item ${idx === selectedIdx ? 'selected' : ''}`,
                            role: 'option',
                            'aria-selected': String(idx === selectedIdx),
                            onMouseenter: () => {
                                selectedIdx = idx;
                                resultsEl.querySelectorAll('.zn-cmd-item').forEach((n, i) => {
                                    n.classList.toggle('selected', i === selectedIdx);
                                    n.setAttribute('aria-selected', String(i === selectedIdx));
                                });
                            },
                            onClick: () => {
                                closeCmdPalette();
                                item.run();
                            }
                        },
                        [
                            h('span', { className: 'zn-cmd-item-left' }, [
                                createSvg(item.icon, 15),
                                h('span', { className: 'zn-cmd-item-label', text: item.label })
                            ]),
                            h('span', { className: 'zn-cmd-item-hint', text: item.hint })
                        ]
                    );
                    resultsEl.appendChild(btn);
                });
            }

            const cmdBackdrop = h(
                'div',
                {
                    id: 'zn-cmd-backdrop',
                    className: 'zn-root',
                    onClick: (e) => {
                        if (e.target === cmdBackdrop) closeCmdPalette();
                    }
                },
                h('div', { id: 'zn-cmd-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'UIT Zenith Command Palette' }, [
                    h('div', { className: 'zn-cmd-search' }, [
                        createSvg('search', 16),
                        searchInput,
                        h('span', { className: 'zn-kbd', text: 'ESC' })
                    ]),
                    resultsEl,
                    h('div', { className: 'zn-cmd-footer' }, [
                        h('span', { text: '↑↓ di chuyển · Enter chọn · Esc đóng' }),
                        h('span', { className: 'zn-mono', text: 'UIT Zenith v1.0' })
                    ])
                ])
            );

            searchInput.addEventListener('input', () => {
                selectedIdx = 0;
                renderCmdResults();
            });

            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (filtered.length) {
                        selectedIdx = (selectedIdx + 1) % filtered.length;
                        renderCmdResults();
                        resultsEl.querySelector('.zn-cmd-item.selected')?.scrollIntoView({ block: 'nearest' });
                    }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (filtered.length) {
                        selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
                        renderCmdResults();
                        resultsEl.querySelector('.zn-cmd-item.selected')?.scrollIntoView({ block: 'nearest' });
                    }
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filtered[selectedIdx]) {
                        const target = filtered[selectedIdx];
                        closeCmdPalette();
                        target.run();
                    }
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    closeCmdPalette();
                }
            });

            function openCmdPalette() {
                lastFocusedBeforeOverlay = document.activeElement;
                cmdItems = collectCommandItems();
                selectedIdx = 0;
                searchInput.value = '';
                renderCmdResults();
                cmdBackdrop.classList.add('open');
                searchInput.focus();
            }

            function closeCmdPalette() {
                cmdBackdrop.classList.remove('open');
                if (lastFocusedBeforeOverlay && lastFocusedBeforeOverlay.focus) {
                    lastFocusedBeforeOverlay.focus();
                }
            }

            openCmdPaletteFn = openCmdPalette;
            document.body.appendChild(cmdBackdrop);

            // Global Ctrl+K / Cmd+K & Escape handler
            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyK') {
                    e.preventDefault();
                    if (cmdBackdrop.classList.contains('open')) closeCmdPalette();
                    else openCmdPalette();
                    return;
                }
                if (e.key === 'Escape') {
                    if (cmdBackdrop.classList.contains('open')) closeCmdPalette();
                    const dr = document.getElementById('zn-drawer');
                    if (dr && dr.classList.contains('open')) {
                        dr.classList.remove('open');
                        document.getElementById('zn-drawer-backdrop')?.classList.remove('open');
                    }
                }
            });
        }

        // --- C. NAVBAR CONTROLS CLUSTER ---
        function mountNavbarCluster() {
            const navHost = document.querySelector('#usernavigation, .navbar-nav.ms-auto');
            if (!navHost || document.getElementById('zn-nav-cluster')) return;

            const pomoMiniText = h('span', { className: 'zn-mono', style: { fontSize: '11.5px', color: 'var(--zn-accent)' } });
            const cmdBtn = h(
                'button',
                {
                    type: 'button',
                    className: 'zn-nav-btn',
                    title: 'Mở Zenith Command Palette (Ctrl+K)',
                    onClick: () => openCmdPaletteFn && openCmdPaletteFn()
                },
                [createSvg('zenith', 14), h('span', { text: 'Zenith' }), pomoMiniText, h('span', { className: 'zn-kbd', text: 'Ctrl K' })]
            );

            const fileBtn = h('button', {
                type: 'button',
                className: 'zn-nav-btn zn-nav-icon-btn',
                onClick: () => {
                    config.fileMode = config.fileMode === 'download' ? 'open' : 'download';
                    saveConfig();
                    applyCoursesFileLinks();
                    syncNavbarControls();
                    showToast(
                        config.fileMode === 'download' ? 'Chế độ file: Ép tải xuống' : 'Chế độ file: Mở trong tab mới',
                        config.fileMode === 'download' ? 'download' : 'external',
                        'info'
                    );
                }
            });

            const themeBtn = h('button', {
                type: 'button',
                className: 'zn-nav-btn zn-nav-icon-btn',
                onClick: () => {
                    config.themeMode = config.themeMode === 'dark' ? 'washi' : 'dark';
                    saveConfig();
                    applyCoursesThemeState();
                    syncNavbarControls();
                    showToast(
                        config.themeMode === 'dark' ? 'Giao diện: Obsidian Dark' : 'Giao diện: Giấy Washi (chống chói)',
                        config.themeMode === 'dark' ? 'moon' : 'sun',
                        'info'
                    );
                }
            });

            const drawerBtn = h(
                'button',
                {
                    type: 'button',
                    className: 'zn-nav-btn zn-nav-icon-btn',
                    title: 'Mở ngăn tiện ích (TKB / Pomodoro / Ghi chú / GPA / Cài đặt)',
                    'aria-label': 'Mở ngăn tiện ích Zenith',
                    onClick: () => openDrawerFn && openDrawerFn('tkb')
                },
                createSvg('sliders', 14)
            );

            function syncNavbarControls() {
                const isDl = config.fileMode === 'download';
                clearEl(fileBtn);
                fileBtn.appendChild(createSvg(isDl ? 'download' : 'external', 14));
                fileBtn.setAttribute('aria-pressed', String(isDl));
                fileBtn.title = isDl ? 'File: Tải xuống (bấm để đổi sang Mở tab mới)' : 'File: Mở tab mới (bấm để đổi sang Tải xuống)';
                fileBtn.setAttribute('aria-label', fileBtn.title);

                clearEl(themeBtn);
                themeBtn.appendChild(createSvg(config.themeMode === 'dark' ? 'moon' : 'sun', 14));
                themeBtn.setAttribute('aria-pressed', String(config.themeMode !== 'native'));
                themeBtn.title =
                    config.themeMode === 'dark'
                        ? 'Đang dùng Obsidian Dark (bấm để sang Giấy Washi)'
                        : config.themeMode === 'washi'
                            ? 'Đang dùng Giấy Washi chống chói (bấm để sang Obsidian Dark)'
                            : 'Đang dùng Moodle gốc (bấm để bật Obsidian Dark)';
                themeBtn.setAttribute('aria-label', themeBtn.title);

                pomoMiniText.textContent = pomoState.running ? formatPomoClock() : '';
                pomoMiniText.style.display = pomoState.running ? 'inline' : 'none';
            }

            syncNavbarControlsFn = syncNavbarControls;
            pomoState.listeners.add(syncNavbarControls);
            syncNavbarControls();

            const cluster = h('div', { id: 'zn-nav-cluster', className: 'zn-root' }, [cmdBtn, fileBtn, themeBtn, drawerBtn]);
            navHost.insertBefore(cluster, navHost.firstChild);
        }

        mountNavbarCluster();
    }

    // --- D. COMPACT COLLAPSIBLE DASHBOARD HERO (TODAY'S SCHEDULE + REAL DEADLINES) ---
    async function mountCoursesDashboardHero() {
        if (!SITE.courses || !IS_TOP || !isCoursesDashboard() || !config.dashboardHero) return;
        if (document.getElementById('zn-hero')) return;

        const anchor = document.querySelector('.block_myoverview') || document.querySelector('#region-main, [role="main"]');
        if (!anchor) return;

        const now = new Date();
        const todayNum = now.getDay();
        const dateHeader = `${DAY_LABELS[todayNum]}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

        const scheduleListEl = h('div', { className: 'zn-list' });
        const scheduleCountPill = h('span', { className: 'zn-pill zn-mono' });

        function renderTodaySchedule() {
            clearEl(scheduleListEl);
            const resolved = resolveScheduleForToday();
            const curMins = new Date().getHours() * 60 + new Date().getMinutes();

            if (!resolved.hasAnyData) {
                scheduleCountPill.textContent = 'Chưa đồng bộ';
                scheduleListEl.appendChild(
                    h('div', { className: 'zn-empty' }, [
                        h('div', { text: 'Chưa có Lịch tuần. Mở Portal UIT 1 lần để tự đồng bộ chính xác theo ngày.' }),
                        h(
                            'a',
                            {
                                href: 'https://portal.uit.edu.vn/sinh-vien/tkb?zenith_sync=week',
                                target: '_blank',
                                rel: 'noopener noreferrer',
                                className: 'zn-btn sm primary'
                            },
                            [createSvg('refresh', 12), h('span', { text: 'Đồng bộ Lịch tuần' })]
                        )
                    ])
                );
                return;
            }

            const todayClasses = resolved.classes;
            scheduleCountPill.textContent =
                resolved.source === 'week-exact'
                    ? `${todayClasses.length} buổi · Lịch tuần`
                    : `${todayClasses.length} buổi`;

            // If synced schedule is from ĐKHP or an older week, show a sleek 1-click refresh strip
            if (resolved.source === 'week-stale' || resolved.source === 'dkhp') {
                scheduleListEl.appendChild(
                    h(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                padding: '7px 10px',
                                borderRadius: '8px',
                                background: 'var(--zn-warn-soft)',
                                border: '1px solid rgba(245, 158, 11, 0.28)',
                                fontSize: '11.5px',
                                color: 'var(--zn-warn-fg)'
                            }
                        },
                        [
                            h('span', {
                                text: resolved.source === 'dkhp'
                                    ? 'Đang hiện theo ĐKHP — đồng bộ Lịch tuần để chuẩn theo ngày'
                                    : `Lịch đang lưu thuộc ${resolved.weekLabel}`
                            }),
                            h(
                                'a',
                                {
                                    href: 'https://portal.uit.edu.vn/sinh-vien/tkb?zenith_sync=week',
                                    target: '_blank',
                                    rel: 'noopener noreferrer',
                                    className: 'zn-btn sm',
                                    text: 'Cập nhật'
                                }
                            )
                        ]
                    )
                );
            }

            if (todayClasses.length === 0) {
                scheduleListEl.appendChild(
                    h('div', { className: 'zn-empty' }, [
                        h('div', { text: 'Hôm nay không có lịch học trên lớp.' }),
                        h('button', {
                            type: 'button',
                            className: 'zn-btn sm',
                            text: 'Xem toàn bộ Lịch tuần',
                            onClick: () => openDrawerFn && openDrawerFn('tkb')
                        })
                    ])
                );
                return;
            }

            for (const c of todayClasses) {
                let statusText = 'Hôm nay';
                let statusTone = 'zn-pill';
                if (typeof c.startMin === 'number' && typeof c.endMin === 'number') {
                    if (curMins >= c.startMin && curMins <= c.endMin) {
                        statusText = 'Đang học';
                        statusTone = 'zn-pill success';
                    } else if (curMins < c.startMin) {
                        const wait = c.startMin - curMins;
                        statusText = wait <= 90 ? `Còn ${wait} phút` : `Lúc ${fmtMins(c.startMin)}`;
                        statusTone = 'zn-pill info';
                    } else {
                        statusText = 'Đã xong';
                        statusTone = 'zn-pill';
                    }
                }

                const kindTag =
                    c.kind === 'makeup'
                        ? h('span', { className: 'zn-pill success', text: 'Lịch bù' })
                        : c.kind === 'ht2'
                            ? h('span', { className: 'zn-pill warn', text: 'HT2' })
                            : c.kind === 'online'
                                ? h('span', { className: 'zn-pill info', text: 'Trực tuyến' })
                                : null;

                scheduleListEl.appendChild(
                    h('div', { className: 'zn-row-item' }, [
                        h('div', { className: 'zn-row-top' }, [
                            h('div', { style: { minWidth: '0' } }, [
                                h('div', { className: 'zn-row-title', text: c.name }),
                                h('div', { className: 'zn-row-sub', style: { marginTop: '3px' } }, [
                                    h('span', { className: 'zn-mono', style: { color: 'var(--zn-accent)' }, text: c.code }),
                                    h('span', { className: 'zn-mono', text: `${c.timeRange} (${c.period})` })
                                ])
                            ]),
                            h('span', { className: statusTone }, [
                                statusTone.includes('success') ? h('span', { className: 'zn-dot' }) : null,
                                h('span', { text: statusText })
                            ])
                        ]),
                        h('div', { className: 'zn-row-sub' }, [
                            c.room ? h('span', { className: 'zn-pill zn-mono', text: `P.${c.room}` }) : null,
                            h('span', { className: 'zn-pill', text: c.htgd === 'HT1' || c.htgd === 'HT2' ? `Thực hành (${c.htgd})` : 'Lý thuyết' }),
                            kindTag,
                            c.isAlternate ? h('span', { className: 'zn-pill warn', text: 'Cách tuần' }) : null,
                            c.lecturer ? h('span', { text: c.lecturer }) : null
                        ])
                    ])
                );
            }
        }

        // Right Column: Live Deadlines
        let activeFilter = 'all';
        let moodleDeadlines = [];
        const dlListEl = h('div', { className: 'zn-list' });
        const dlUrgentPill = h('span', { className: 'zn-pill zn-mono' });

        // Clean inline Add Deadline form (no blocking prompt/confirm!)
        const inpDlName = h('input', { type: 'text', className: 'zn-input', placeholder: 'Tên bài tập / deadline...' });
        const inpDlCourse = h('input', { type: 'text', className: 'zn-input', placeholder: 'Môn học (VD: IE104)' });
        const inpDlDue = h('input', { type: 'datetime-local', className: 'zn-input zn-mono' });
        const inlineForm = h('form', {
            className: 'zn-inline-form',
            onSubmit: (e) => {
                e.preventDefault();
                const name = inpDlName.value.trim();
                if (!name) return;
                const dueMs = inpDlDue.value ? new Date(inpDlDue.value).getTime() : 0;
                const customs = gmGet(KEYS.DEADLINES_CUSTOM, []);
                customs.push({
                    id: `custom-${Date.now()}`,
                    name,
                    course: inpDlCourse.value.trim() || 'Nhiệm vụ cá nhân',
                    link: '#',
                    submitLink: '#',
                    dueMs: Number.isFinite(dueMs) ? dueMs : 0,
                    timeText: dueMs ? '' : 'Cá nhân',
                    isCustom: true
                });
                gmSet(KEYS.DEADLINES_CUSTOM, customs);
                inpDlName.value = '';
                inpDlCourse.value = '';
                inpDlDue.value = '';
                inlineForm.classList.remove('open');
                renderDeadlines();
                showToast('Đã thêm deadline cá nhân', 'check', 'success');
            }
        }, [
            inpDlName,
            h('div', { className: 'zn-inline-row' }, [inpDlCourse, inpDlDue]),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px' } }, [
                h('button', {
                    type: 'button',
                    className: 'zn-btn sm ghost',
                    text: 'Hủy',
                    onClick: () => inlineForm.classList.remove('open')
                }),
                h('button', { type: 'submit', className: 'zn-btn sm primary', text: 'Lưu deadline' })
            ])
        ]);

        const filterBtns = {};
        const filterSeg = h(
            'div',
            { className: 'zn-seg' },
            [
                ['all', 'Tất cả'],
                ['urgent', 'Gấp ≤24h'],
                ['week', 'Tuần này']
            ].map(([fKey, label]) => {
                const btn = h('button', {
                    type: 'button',
                    className: 'zn-seg-btn',
                    'aria-pressed': String(activeFilter === fKey),
                    text: label,
                    onClick: () => {
                        activeFilter = fKey;
                        Object.entries(filterBtns).forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === activeFilter)));
                        renderDeadlines();
                    }
                });
                filterBtns[fKey] = btn;
                return btn;
            })
        );

        function renderDeadlines() {
            clearEl(dlListEl);
            const doneIds = gmGet(KEYS.DEADLINES_DONE, []);
            const customs = gmGet(KEYS.DEADLINES_CUSTOM, []);
            const combined = [...moodleDeadlines, ...customs].map((d) => ({
                ...d,
                meta: formatDeadlineTiming(d),
                done: doneIds.includes(d.id)
            }));

            combined.sort((a, b) => {
                if (a.done !== b.done) return a.done ? 1 : -1;
                if (a.dueMs && b.dueMs) return a.dueMs - b.dueMs;
                if (a.dueMs) return -1;
                if (b.dueMs) return 1;
                return 0;
            });

            const urgentCount = combined.filter((d) => !d.done && d.meta.within24h).length;
            dlUrgentPill.className = urgentCount > 0 ? 'zn-pill danger zn-mono' : 'zn-pill zn-mono';
            dlUrgentPill.textContent = urgentCount > 0 ? `${urgentCount} gấp` : `${combined.filter((d) => !d.done).length} việc`;

            const visible = combined.filter((d) => {
                if (activeFilter === 'urgent') return d.meta.within24h;
                if (activeFilter === 'week') return d.meta.withinWeek;
                return true;
            });

            if (visible.length === 0) {
                dlListEl.appendChild(
                    h('div', { className: 'zn-empty', text: 'Không có deadline nào trong mục này.' })
                );
                return;
            }

            for (const d of visible) {
                const cb = h('input', {
                    type: 'checkbox',
                    'aria-label': `Đánh dấu hoàn thành ${d.name}`,
                    style: { accentColor: 'var(--zn-accent)', marginTop: '3px', cursor: 'pointer', flexShrink: '0' },
                    onChange: () => {
                        let next = gmGet(KEYS.DEADLINES_DONE, []);
                        if (cb.checked) {
                            if (!next.includes(d.id)) next.push(d.id);
                        } else {
                            next = next.filter((id) => id !== d.id);
                        }
                        gmSet(KEYS.DEADLINES_DONE, next);
                        renderDeadlines();
                    }
                });
                cb.checked = d.done;

                const pillTone = d.meta.level === 'danger' ? 'zn-pill danger zn-mono' : d.meta.level === 'warn' ? 'zn-pill warn zn-mono' : 'zn-pill zn-mono';

                const actions = [];
                if (d.submitLink && d.submitLink !== '#') {
                    actions.push(
                        h(
                            'a',
                            {
                                href: d.submitLink,
                                target: '_blank',
                                rel: 'noopener noreferrer',
                                className: d.meta.level === 'danger' ? 'zn-btn sm primary' : 'zn-btn sm'
                            },
                            [h('span', { text: 'Mở bài' }), createSvg('external', 11)]
                        )
                    );
                }
                if (d.isCustom) {
                    actions.push(
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'zn-btn sm ghost',
                                'aria-label': 'Xóa deadline',
                                onClick: () => {
                                    const next = gmGet(KEYS.DEADLINES_CUSTOM, []).filter((x) => x.id !== d.id);
                                    gmSet(KEYS.DEADLINES_CUSTOM, next);
                                    renderDeadlines();
                                }
                            },
                            createSvg('trash', 12)
                        )
                    );
                }

                dlListEl.appendChild(
                    h('div', { className: `zn-row-item ${d.done ? 'done' : ''}` }, [
                        h('div', { className: 'zn-row-top' }, [
                            h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: '0', flex: '1' } }, [
                                cb,
                                d.link && d.link !== '#'
                                    ? h('a', { href: d.link, target: '_blank', rel: 'noopener noreferrer', className: 'zn-row-title', text: d.name })
                                    : h('span', { className: 'zn-row-title', text: d.name })
                            ]),
                            h('span', { className: pillTone, text: d.meta.label })
                        ]),
                        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingLeft: '22px' } }, [
                            h('span', {
                                style: { fontSize: '11.5px', color: 'var(--zn-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                                text: d.course
                            }),
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', flexShrink: '0' } }, actions)
                        ])
                    ])
                );
            }
        }

        const collapseBtn = h('button', {
            type: 'button',
            className: 'zn-btn sm ghost',
            'aria-expanded': String(!config.dashboardHeroCollapsed),
            onClick: () => {
                config.dashboardHeroCollapsed = !config.dashboardHeroCollapsed;
                saveConfig();
                hero.classList.toggle('collapsed', config.dashboardHeroCollapsed);
                collapseBtn.setAttribute('aria-expanded', String(!config.dashboardHeroCollapsed));
                clearEl(collapseBtn);
                collapseBtn.appendChild(createSvg(config.dashboardHeroCollapsed ? 'chevronDown' : 'chevronUp', 14));
            }
        }, createSvg(config.dashboardHeroCollapsed ? 'chevronDown' : 'chevronUp', 14));

        const hero = h(
            'section',
            {
                id: 'zn-hero',
                className: `zn-root ${config.dashboardHeroCollapsed ? 'collapsed' : ''}`,
                'aria-label': 'Tổng quan học tập UIT Zenith'
            },
            [
                h('div', { className: 'zn-hero-bar' }, [
                    h('div', { className: 'zn-hero-brand' }, [
                        createSvg('zenith', 16),
                        h('h2', { className: 'zn-hero-heading', text: config.profileName ? `Xin chào, ${config.profileName}` : 'UIT Zenith Workspace' }),
                        h('span', { className: 'zn-hero-meta', text: dateHeader })
                    ]),
                    h('div', { className: 'zn-hero-actions' }, [
                        h('button', { type: 'button', className: 'zn-btn sm', onClick: () => openDrawerFn && openDrawerFn('pomo') }, [
                            createSvg('clock', 12),
                            h('span', { text: 'Pomodoro' })
                        ]),
                        h('button', { type: 'button', className: 'zn-btn sm', onClick: () => openDrawerFn && openDrawerFn('notes') }, [
                            createSvg('note', 12),
                            h('span', { text: 'Ghi chú' })
                        ]),
                        h('button', { type: 'button', className: 'zn-btn sm', onClick: () => openDrawerFn && openDrawerFn('gpa') }, [
                            createSvg('calc', 12),
                            h('span', { text: 'GPA' })
                        ]),
                        collapseBtn
                    ])
                ]),
                h('div', { className: 'zn-hero-grid' }, [
                    h('div', { className: 'zn-hero-col' }, [
                        h('div', { className: 'zn-col-head' }, [
                            h('h3', { className: 'zn-col-title' }, [createSvg('calendar', 14), h('span', { text: 'Lịch học hôm nay' })]),
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [
                                scheduleCountPill,
                                h('button', {
                                    type: 'button',
                                    className: 'zn-btn sm ghost',
                                    text: 'TKB tuần',
                                    onClick: () => openDrawerFn && openDrawerFn('tkb')
                                })
                            ])
                        ]),
                        scheduleListEl
                    ]),
                    h('div', { className: 'zn-hero-col' }, [
                        h('div', { className: 'zn-col-head' }, [
                            h('h3', { className: 'zn-col-title' }, [createSvg('clock', 14), h('span', { text: 'Deadline sắp tới' })]),
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [
                                dlUrgentPill,
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'zn-btn sm',
                                        onClick: () => {
                                            inlineForm.classList.toggle('open');
                                            if (inlineForm.classList.contains('open')) inpDlName.focus();
                                        }
                                    },
                                    [createSvg('plus', 12), h('span', { text: 'Thêm' })]
                                )
                            ])
                        ]),
                        inlineForm,
                        filterSeg,
                        dlListEl
                    ])
                ])
            ]
        );

        if (anchor.classList.contains('block_myoverview') && anchor.parentNode) {
            anchor.parentNode.insertBefore(hero, anchor);
        } else {
            anchor.insertBefore(hero, anchor.firstChild);
        }

        renderTodaySchedule();
        dlListEl.appendChild(h('div', { className: 'zn-empty', text: 'Đang tải deadline từ Moodle...' }));

        refreshHeroDeadlinesFn = async () => {
            renderTodaySchedule();
            moodleDeadlines = await fetchRealMoodleDeadlines();
            renderDeadlines();
        };

        moodleDeadlines = await fetchRealMoodleDeadlines();
        renderDeadlines();

        // Refresh live class status every 60s
        setInterval(() => {
            if (document.getElementById('zn-hero')) renderTodaySchedule();
        }, 60000);
    }

    // =========================================================================
    // 9. SAFE LIMESURVEY HELPER (SURVEY.UIT.EDU.VN)
    // =========================================================================
    function makeDraggable(panel, handle) {
        let dragging = false;
        let sx = 0, sy = 0, left0 = 0, top0 = 0;

        handle.addEventListener('mousedown', (e) => {
            if (e.target.closest('button')) return;
            dragging = true;
            handle.style.cursor = 'grabbing';
            const r = panel.getBoundingClientRect();
            sx = e.clientX;
            sy = e.clientY;
            left0 = r.left;
            top0 = r.top;
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
            panel.style.left = `${Math.round(left0)}px`;
            panel.style.top = `${Math.round(top0)}px`;
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            const nx = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, left0 + (e.clientX - sx)));
            const ny = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, top0 + (e.clientY - sy)));
            panel.style.left = `${Math.round(nx)}px`;
            panel.style.top = `${Math.round(ny)}px`;
        });

        document.addEventListener('mouseup', () => {
            if (dragging) {
                dragging = false;
                handle.style.cursor = 'grab';
            }
        });
    }

    function runSurveyHelper() {
        if (!SITE.survey || !IS_TOP || !config.surveyHelper) return;
        ensureBaseZenithStyles();

        function findSurveyNav() {
            const nextBtn =
                document.getElementById('movenextbtn') ||
                document.querySelector('button[value="movenext"], .ls-move-next-btn, #ls-button-submit[value="movenext"]');
            const submitBtn =
                document.getElementById('movesubmitbtn') ||
                document.querySelector('button[value="movesubmit"], .ls-move-submit-btn');
            const groupEl = document.querySelector('.group-name, .group-title, .ls-group-title');
            return { nextBtn, submitBtn, groupName: (groupEl ? groupEl.textContent : '').replace(/\s+/g, ' ').trim() };
        }

        function isVerifiedSurveyCompleted() {
            const hasFormControls = Boolean(document.querySelector('input[type="radio"], textarea, #movenextbtn, #movesubmitbtn, button[value="movenext"], button[value="movesubmit"]'));
            if (hasFormControls) return false;
            const completedNode = document.querySelector('.completed-text, #completed-wrapper, .surveydone, .completed-wrapper');
            if (completedNode) return true;
            const txt = (document.body?.textContent || '').toLowerCase();
            return (
                txt.includes('cảm ơn bạn đã hoàn thành') ||
                txt.includes('cám ơn bạn đã hoàn thành') ||
                txt.includes('khảo sát đã được gửi') ||
                txt.includes('thank you for completing')
            );
        }

        function fillCurrentSurveyPage() {
            const { nextBtn, submitBtn, groupName } = findSurveyNav();
            const normGroup = groupName.toLowerCase();
            let filledCount = 0;

            // 1. General info / attendance radio choices
            const labels = document.querySelectorAll('label.answertext, .radio-list label, .answer-item label');
            labels.forEach((label) => {
                const t = (label.textContent || '').toLowerCase();
                if (t.includes('>80%') || t.includes('trên 90%') || t.includes('80% - 100%') || t.includes('trên 80%')) {
                    const forId = label.getAttribute('for');
                    const input = (forId && document.getElementById(forId)) || label.querySelector('input[type="radio"]');
                    if (input && !input.checked && !input.disabled) {
                        input.click();
                        filledCount++;
                    }
                }
            });

            // 2. Matrix / Likert rows (adapts to both 4-point and 5-point scales)
            const rows = document.querySelectorAll('tr.answers-list, .ls-answers tr[id^="javatbd"]');
            rows.forEach((row) => {
                const radios = Array.from(row.querySelectorAll('input[type="radio"]:not([disabled])')).filter((r) => {
                    const val = (r.value || '').toLowerCase();
                    return val !== '-oth-' && val !== '';
                });
                if (!radios.length) return;

                // Filter out "Không có ý kiến / N/A" usually at the very end if non-numeric
                const numericRadios = radios.filter((r) => {
                    const t = (r.getAttribute('title') || r.value || '').trim();
                    return /^[1-5]$/.test(t);
                });
                const pool = numericRadios.length >= 3 ? numericRadios : radios;
                const len = pool.length;

                let candidates = [];
                if (config.surveyScalePreset === 'max') {
                    candidates = [pool[len - 1]];
                } else if (config.surveyScalePreset === '3-4') {
                    const picked = pool.filter((r) => ['3', '4'].includes((r.getAttribute('title') || '').trim()));
                    candidates = picked.length ? picked : pool.slice(Math.max(0, len - 2));
                } else {
                    // Default '4-5' — on 4-point scale automatically falls back to top 2 (3-4)
                    const picked = pool.filter((r) => ['4', '5'].includes((r.getAttribute('title') || '').trim()));
                    candidates = picked.length >= 2 ? picked : pool.slice(Math.max(0, len - 2));
                }

                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                if (chosen && !chosen.checked) {
                    chosen.click();
                    filledCount++;
                }
            });

            // 3. Fallback: standalone single-choice question groups without matrix rows
            if (filledCount === 0 && !normGroup.includes('ý kiến')) {
                const lists = document.querySelectorAll('.answers-list.radio-list, ul.answers-list');
                lists.forEach((ul) => {
                    if (ul.querySelector('input[type="radio"]:checked')) return;
                    const radios = Array.from(ul.querySelectorAll('input[type="radio"]:not([disabled])'));
                    if (radios.length > 0) {
                        const pick = radios[Math.max(0, radios.length - 1)];
                        pick.click();
                        filledCount++;
                    }
                });
            }

            if (filledCount > 0) {
                showToast(`Đã điền ${filledCount} mục khảo sát`, 'check', 'success');
            } else if (nextBtn || submitBtn) {
                showToast('Trang này không có mục cần điền — sẵn sàng chuyển tiếp', 'clipboard', 'info');
            }

            return { filledCount, nextBtn, submitBtn };
        }

        // Check true completion screen
        if (isVerifiedSurveyCompleted()) {
            sessionStorage.removeItem('zn_survey_autorun');
            if (config.surveyAutoClose) {
                showToast('Đã hoàn thành khảo sát — tự đóng tab sau 2 giây...', 'check', 'success', 2000);
                setTimeout(() => {
                    try { window.close(); } catch { }
                }, 2000);
            } else {
                showToast('Khảo sát đã hoàn thành!', 'check', 'success', 3500);
            }
            return;
        }

        const nav = findSurveyNav();
        if (!nav.nextBtn && !nav.submitBtn && !nav.groupName) return; // Home/login page — do NOT inject or close!

        // Build minimalist floating Survey panel
        const statusEl = h('div', {
            style: { fontSize: '12px', color: 'var(--zn-text-2)' },
            text: nav.groupName ? `Mục: ${nav.groupName}` : 'Trang chào mừng khảo sát'
        });

        const scaleSeg = h(
            'div',
            { className: 'zn-seg' },
            [
                ['4-5', 'Mức 4–5'],
                ['3-4', 'Mức 3–4'],
                ['max', 'Tối đa']
            ].map(([val, label]) =>
                h('button', {
                    type: 'button',
                    className: 'zn-seg-btn',
                    'aria-pressed': String(config.surveyScalePreset === val),
                    text: label,
                    onClick: () => {
                        config.surveyScalePreset = val;
                        saveConfig();
                        scaleSeg.querySelectorAll('.zn-seg-btn').forEach((b, i) => {
                            b.setAttribute('aria-pressed', String(['4-5', '3-4', 'max'][i] === val));
                        });
                    }
                })
            )
        );

        const autoCloseCb = h('input', {
            type: 'checkbox',
            id: 'zn-survey-autoclose',
            style: { accentColor: 'var(--zn-accent)', cursor: 'pointer' },
            onChange: () => {
                config.surveyAutoClose = autoCloseCb.checked;
                saveConfig();
            }
        });
        autoCloseCb.checked = config.surveyAutoClose;

        const isAutoRunning = sessionStorage.getItem('zn_survey_autorun') === '1';

        const autoRunBtn = h('button', {
            type: 'button',
            className: isAutoRunning ? 'zn-btn danger' : 'zn-btn primary',
            style: { flex: '1' },
            text: isAutoRunning ? 'Dừng tự chạy' : 'Chạy toàn bộ',
            onClick: () => {
                if (sessionStorage.getItem('zn_survey_autorun') === '1') {
                    sessionStorage.removeItem('zn_survey_autorun');
                    autoRunBtn.textContent = 'Chạy toàn bộ';
                    autoRunBtn.className = 'zn-btn primary';
                    showToast('Đã dừng tự động chuyển trang khảo sát', 'clipboard', 'warn');
                    return;
                }
                sessionStorage.setItem('zn_survey_autorun', '1');
                autoRunBtn.textContent = 'Dừng tự chạy';
                autoRunBtn.className = 'zn-btn danger';
                const res = fillCurrentSurveyPage();
                const btn = res.submitBtn || res.nextBtn;
                if (btn) setTimeout(() => btn.click(), 650);
            }
        });

        const dragHead = h('div', { className: 'zn-float-head' }, [
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', fontSize: '13px', fontWeight: '600' } }, [
                createSvg('clipboard', 14),
                h('span', { text: 'Zenith Survey' })
            ]),
            h('span', { className: 'zn-pill', text: 'LimeSurvey' })
        ]);

        const panel = h('div', { id: 'zn-survey-panel', className: 'zn-root zn-float-panel' }, [
            dragHead,
            h('div', { className: 'zn-float-body' }, [
                statusEl,
                scaleSeg,
                h('div', { style: { display: 'flex', gap: '6px' } }, [
                    h('button', {
                        type: 'button',
                        className: 'zn-btn',
                        style: { flex: '1' },
                        text: 'Điền trang này',
                        onClick: () => fillCurrentSurveyPage()
                    }),
                    autoRunBtn
                ]),
                h('label', {
                    for: 'zn-survey-autoclose',
                    style: { display: 'flex', alignItems: 'center', gap: '7px', fontSize: '11.5px', color: 'var(--zn-text-2)', cursor: 'pointer' }
                }, [autoCloseCb, h('span', { text: 'Tự đóng tab khi hoàn thành khảo sát' })])
            ])
        ]);

        document.body.appendChild(panel);
        makeDraggable(panel, dragHead);

        // Continue multi-page auto-run ONLY if explicitly started by user in this tab
        if (isAutoRunning) {
            setTimeout(() => {
                if (sessionStorage.getItem('zn_survey_autorun') !== '1') return;
                const res = fillCurrentSurveyPage();
                const btn = res.submitBtn || res.nextBtn;
                if (btn) setTimeout(() => btn.click(), 650);
            }, 900);
        }
    }

    // =========================================================================
    // 10. SMART DKHP AUTO ENROLL (DKHP.UIT.EDU.VN)
    // =========================================================================
    function runDKHPHelper() {
        if (!SITE.dkhp || !IS_TOP || !config.dkhpHelper) return;
        ensureBaseZenithStyles();

        let countdownTimer = null;

        function escapeRegex(s) {
            return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }

        function getRowSearchText(row) {
            const cells = row.querySelectorAll('td, th, [role="cell"], [role="gridcell"]');
            if (cells.length > 0) {
                return Array.from(cells).map((c) => (c.textContent || '').trim()).join(' ');
            }
            return (row.textContent || '').replace(/\s+/g, ' ');
        }

        function rowMatchesExactCourseCode(row, code) {
            const text = getRowSearchText(row);
            const re = new RegExp(`(^|[^a-z0-9.])${escapeRegex(code)}([^a-z0-9.]|$)`, 'i');
            return re.test(text);
        }

        function findSubmitButton() {
            const direct = document.querySelector('#btnLuu, #btnDangKy, #btnLuuDKHP, .btn-dkhp-submit');
            if (direct && !direct.disabled) return direct;

            const buttons = Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"], a.btn'));
            return (
                buttons.find((btn) => {
                    if (btn.closest('.zn-root') || btn.disabled) return false;
                    const txt = (btn.textContent || btn.value || '').replace(/\s+/g, ' ').trim().toLowerCase();
                    return (
                        txt.includes('đăng ký') ||
                        txt.includes('lưu đăng ký') ||
                        txt.includes('xác nhận') ||
                        txt === 'lưu'
                    );
                }) || null
            );
        }

        async function waitForCourseRows(maxWaitMs = 12000) {
            const start = Date.now();
            while (Date.now() - start < maxWaitMs) {
                const rows = document.querySelectorAll('table tbody tr, .grid-row, .course-item, [role="row"]');
                const validRows = Array.from(rows).filter((r) => !r.closest('.zn-root') && r.querySelector('input[type="checkbox"]'));
                if (validRows.length > 0) return validRows;
                await sleep(300);
            }
            return [];
        }

        const isRunning = () => sessionStorage.getItem('zn_dkhp_running') === '1';

        const codesArea = h('textarea', {
            className: 'zn-textarea zn-mono',
            style: { minHeight: '78px', resize: 'vertical' },
            placeholder: 'Mỗi dòng 1 mã lớp chính xác, VD:\nIE104.R11.CNVN\nSE104.R12'
        });
        codesArea.value = gmGet(KEYS.DKHP_CODES, '');

        const minInp = h('input', {
            type: 'number',
            min: '2',
            max: '60',
            className: 'zn-input zn-mono',
            style: { width: '64px', textAlign: 'center', padding: '4px 6px' },
            value: String(config.dkhpMinSec)
        });
        const maxInp = h('input', {
            type: 'number',
            min: '3',
            max: '120',
            className: 'zn-input zn-mono',
            style: { width: '64px', textAlign: 'center', padding: '4px 6px' },
            value: String(config.dkhpMaxSec)
        });

        const statusEl = h('div', {
            style: { fontSize: '12px', color: 'var(--zn-text-2)', minHeight: '18px' },
            text: isRunning() ? 'Đang chờ bảng môn học tải xong...' : 'Sẵn sàng'
        });
        const chipsWrap = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });

        const toggleBtn = h('button', {
            type: 'button',
            className: isRunning() ? 'zn-btn danger' : 'zn-btn primary',
            style: { flex: '1' },
            text: isRunning() ? 'Dừng F5' : 'Bắt đầu săn slot'
        });

        function setStatus(msg, tone = 'muted') {
            statusEl.textContent = msg;
            statusEl.style.color =
                tone === 'success'
                    ? '#4ade80'
                    : tone === 'danger'
                        ? '#f87171'
                        : tone === 'warn'
                            ? '#fbbf24'
                            : tone === 'info'
                                ? '#38bdf8'
                                : 'var(--zn-text-2)';
        }

        function renderCodeChips(codes, matchedSet) {
            clearEl(chipsWrap);
            for (const c of codes) {
                const ok = matchedSet.has(c);
                chipsWrap.appendChild(
                    h('span', { className: ok ? 'zn-pill success zn-mono' : 'zn-pill zn-mono', text: ok ? `${c} ✓` : c })
                );
            }
        }

        function stopDKHP(msg = 'Đã dừng.') {
            clearInterval(countdownTimer);
            countdownTimer = null;
            sessionStorage.setItem('zn_dkhp_running', '0');
            toggleBtn.textContent = 'Bắt đầu săn slot';
            toggleBtn.className = 'zn-btn primary';
            setStatus(msg, 'muted');
        }

        async function runCycle() {
            const codes = codesArea.value
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean);

            if (!codes.length) {
                stopDKHP('Chưa nhập mã lớp nào!');
                setStatus('Chưa nhập mã lớp nào!', 'danger');
                return;
            }

            const matched = new Set();
            renderCodeChips(codes, matched);
            setStatus('Đang chờ bảng lớp học phần tải...', 'info');

            const rows = await waitForCourseRows(12000);
            if (!isRunning()) return;

            if (rows.length === 0) {
                setStatus('Không thấy bảng lớp (kiểm tra đăng nhập / đợt ĐKHP)', 'warn');
            } else {
                for (const code of codes) {
                    for (const row of rows) {
                        if (rowMatchesExactCourseCode(row, code)) {
                            const cb = row.querySelector('input[type="checkbox"]');
                            if (cb && !cb.disabled) {
                                if (!cb.checked) {
                                    cb.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    cb.click();
                                    await sleep(140);
                                }
                                matched.add(code);
                                break;
                            }
                        }
                    }
                }
            }

            renderCodeChips(codes, matched);

            if (matched.size > 0) {
                setStatus(`Đã tick ${matched.size}/${codes.length} lớp, đang gửi ĐK...`, 'success');
                await sleep(250);
                const submitBtn = findSubmitButton();
                if (submitBtn) {
                    submitBtn.click();
                    playChime();
                    stopDKHP(`Đã submit ${matched.size}/${codes.length} lớp!`);
                    setStatus(`Đã submit ${matched.size}/${codes.length} lớp!`, 'success');
                } else {
                    stopDKHP(`Đã tick ${matched.size} lớp nhưng chưa thấy nút Đăng ký`);
                    setStatus(`Đã tick ${matched.size} lớp — bấm nút Đăng ký thủ công!`, 'warn');
                    playChime();
                }
                return;
            }

            const minS = clamp(minInp.value, 2, 60, 5);
            const maxS = clamp(maxInp.value, minS + 1, 120, Math.max(minS + 3, 8));
            let remain = +(Math.random() * (maxS - minS) + minS).toFixed(1);

            clearInterval(countdownTimer);
            countdownTimer = setInterval(() => {
                if (!isRunning()) {
                    clearInterval(countdownTimer);
                    countdownTimer = null;
                    return;
                }
                remain = Math.max(0, +(remain - 0.2).toFixed(1));
                if (remain <= 0) {
                    clearInterval(countdownTimer);
                    countdownTimer = null;
                    setStatus('Đang tải lại trang...', 'info');
                    window.location.reload();
                } else {
                    setStatus(`Chưa có slot — F5 sau ${remain.toFixed(1)}s`, 'warn');
                }
            }, 200);
        }

        toggleBtn.addEventListener('click', () => {
            if (isRunning()) {
                stopDKHP('Đã dừng săn slot.');
            } else {
                const minS = Math.round(clamp(minInp.value, 2, 60, 5));
                const maxS = Math.round(clamp(maxInp.value, minS + 1, 120, Math.max(minS + 3, 8)));
                minInp.value = String(minS);
                maxInp.value = String(maxS);
                config.dkhpMinSec = minS;
                config.dkhpMaxSec = maxS;
                saveConfig();
                gmSet(KEYS.DKHP_CODES, codesArea.value);
                sessionStorage.setItem('zn_dkhp_running', '1');
                toggleBtn.textContent = 'Dừng F5';
                toggleBtn.className = 'zn-btn danger';
                runCycle();
            }
        });

        let collapsed = false;
        const bodyEl = h('div', { className: 'zn-float-body' }, [
            codesArea,
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: 'var(--zn-text-2)' } }, [
                h('span', { text: 'Khoảng F5 (giây):' }),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [minInp, h('span', { text: '–' }), maxInp])
            ]),
            chipsWrap,
            statusEl,
            h('div', { style: { display: 'flex', gap: '6px' } }, [
                toggleBtn,
                h('button', {
                    type: 'button',
                    className: 'zn-btn',
                    text: 'Xóa',
                    onClick: () => {
                        codesArea.value = '';
                        gmDel(KEYS.DKHP_CODES);
                        clearEl(chipsWrap);
                        setStatus('Đã xóa danh sách mã lớp', 'muted');
                    }
                })
            ])
        ]);

        const collapseBtn = h(
            'button',
            {
                type: 'button',
                className: 'zn-btn sm ghost',
                'aria-label': 'Thu gọn hoặc mở rộng',
                onClick: () => {
                    collapsed = !collapsed;
                    bodyEl.style.display = collapsed ? 'none' : 'flex';
                    clearEl(collapseBtn);
                    collapseBtn.appendChild(createSvg(collapsed ? 'chevronUp' : 'chevronDown', 14));
                }
            },
            createSvg('chevronDown', 14)
        );

        const dragHead = h('div', { className: 'zn-float-head' }, [
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', fontSize: '13px', fontWeight: '600' } }, [
                createSvg('zap', 14),
                h('span', { text: 'Zenith ĐKHP' })
            ]),
            collapseBtn
        ]);

        const panel = h('div', { id: 'zn-dkhp-panel', className: 'zn-root zn-float-panel' }, [dragHead, bodyEl]);
        document.body.appendChild(panel);
        makeDraggable(panel, dragHead);

        if (isRunning()) {
            runCycle();
        }
    }

    // =========================================================================
    // 11. CLEAN QUIZ & H5P AI BRIDGE (SCOPED WORKER TABS + FIXED AUTO-FILL)
    // =========================================================================
    const SHORT_PROMPT =
        'Trả lời cực kỳ ngắn gọn, chỉ ghi đúng đáp án (ví dụ: "d. font-size" hoặc "b. False"; nếu nhiều đáp án ghi "a, c"; nếu câu nối hoặc điền nhiều ô trống ghi mỗi dòng "1 -> nội dung"). Không giải thích gì thêm:\n\n';
    const DEFAULT_GEMINI_URL = 'https://gemini.google.com/app';

    function buildGoogleBridgeUrl(promptText) {
        return `https://www.google.com/search?udm=50&zenith_bridge=1&q=${encodeURIComponent(promptText)}`;
    }

    function buildGeminiBridgeUrl() {
        const saved = (config.quizGeminiUrl || '').trim();
        const base = saved.startsWith('https://gemini.google.com/') ? saved : DEFAULT_GEMINI_URL;
        return base.includes('#') ? base : `${base}#zenith-bridge`;
    }

    function dispatchClickSeq(el) {
        if (!el) return;
        const doc = el.ownerDocument || document;
        const win = doc.defaultView || window;
        const rect = el.getBoundingClientRect();
        const opts = {
            bubbles: true,
            cancelable: true,
            view: win,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
            button: 0,
            buttons: 1
        };
        try {
            if (typeof win.PointerEvent === 'function') {
                el.dispatchEvent(new win.PointerEvent('pointerdown', opts));
            }
            el.dispatchEvent(new win.MouseEvent('mousedown', opts));
            el.focus();
            if (typeof win.PointerEvent === 'function') {
                el.dispatchEvent(new win.PointerEvent('pointerup', opts));
            }
            el.dispatchEvent(new win.MouseEvent('mouseup', opts));
            el.dispatchEvent(new win.MouseEvent('click', opts));
        } catch {
            el.click();
        }
    }

    // --- 11A. GOOGLE AI WORKER (ONLY ON EXPLICIT ZENITH BRIDGE TABS — NEVER HIJACKS NORMAL SEARCH!) ---
    function runGoogleBridgeWorker() {
        if (!SITE.google || !IS_TOP || !config.quizBridge) return;

        const params = new URLSearchParams(window.location.search);
        const isTagged = params.get('zenith_bridge') === '1' || sessionStorage.getItem('zn_google_bridge_tab') === '1';
        if (!isTagged) return; // Leave normal Google searches 100% untouched!

        sessionStorage.setItem('zn_google_bridge_tab', '1');
        gmSet(KEYS.HB_GOOGLE, Date.now());
        setInterval(() => gmSet(KEYS.HB_GOOGLE, Date.now()), 1200);

        function extractGoogleAiAnswer() {
            const actionBtns = document.querySelectorAll(
                'button[aria-label*="Sao chép"], button[aria-label*="Copy"], button[aria-label*="Chia sẻ"], button[aria-label*="Share"]'
            );
            for (const btn of actionBtns) {
                let box = btn.parentElement;
                for (let i = 0; i < 7 && box; i++) {
                    const clone = box.cloneNode(true);
                    clone.querySelectorAll('button, svg, script, style, [role="button"], input, textarea').forEach((n) => n.remove());
                    const text = (clone.innerText || clone.textContent || '').trim();
                    if (
                        text &&
                        text.length >= 1 &&
                        text.length < 900 &&
                        !text.includes('Trả lời cực kỳ ngắn gọn') &&
                        !text.includes('Hỏi bất cứ điều gì')
                    ) {
                        return text;
                    }
                    box = box.parentElement;
                }
            }
            return '';
        }

        function pollResult(task) {
            let ticks = 0;
            let lastText = '';
            let stable = 0;
            const timer = setInterval(() => {
                ticks++;
                const ans = extractGoogleAiAnswer();
                if (ans) {
                    gmSet(KEYS.BRIDGE_RES, { id: task.id, questionId: task.questionId, answer: ans, done: false, timestamp: Date.now() });
                    if (ans === lastText) stable++;
                    else {
                        stable = 0;
                        lastText = ans;
                    }
                    if (stable >= 3) {
                        clearInterval(timer);
                        gmSet(KEYS.BRIDGE_RES, { id: task.id, questionId: task.questionId, answer: ans, done: true, timestamp: Date.now() });
                    }
                } else if (ticks >= 55) {
                    clearInterval(timer);
                }
            }, 380);
        }

        function handleTask(task) {
            if (!task || task.target !== 'google_ai') return;
            const lastId = gmGet(KEYS.LAST_GOOGLE, 0);
            if (task.id === lastId || Date.now() - task.timestamp > 60000) return;

            const currentQ = new URLSearchParams(window.location.search).get('q') || '';
            if (!currentQ.includes(task.snippet)) {
                window.location.replace(buildGoogleBridgeUrl(task.prompt));
                return;
            }
            gmSet(KEYS.LAST_GOOGLE, task.id);
            pollResult(task);
        }

        setTimeout(() => {
            const task = gmGet(KEYS.BRIDGE_TASK, null);
            if (task) handleTask(task);
        }, 500);

        GM_addValueChangeListener(KEYS.BRIDGE_TASK, (_n, _o, newVal, remote) => {
            if (remote && newVal && newVal.target === 'google_ai') {
                window.location.replace(buildGoogleBridgeUrl(newVal.prompt));
            }
        });
    }

    // --- 11B. GEMINI WEB WORKER (SCOPED TO BRIDGE TAB + FIXED STREAM COMPLETION) ---
    function runGeminiBridgeWorker() {
        if (!SITE.gemini || !IS_TOP || !config.quizBridge) return;

        const isTagged =
            window.location.hash.includes('zenith-bridge') ||
            sessionStorage.getItem('zn_gemini_bridge_tab') === '1';
        if (!isTagged) return; // Never hijack user's personal Gemini tabs!

        sessionStorage.setItem('zn_gemini_bridge_tab', '1');
        let isBusy = false;
        gmSet(KEYS.HB_GEMINI, Date.now());
        setInterval(() => gmSet(KEYS.HB_GEMINI, Date.now()), 1200);

        window.addEventListener('beforeunload', () => {
            isBusy = false;
        });

        function findEditor() {
            return (
                document.querySelector('rich-textarea div.ql-editor[contenteditable="true"]') ||
                document.querySelector('div.ql-editor[contenteditable="true"]') ||
                document.querySelector('div[contenteditable="true"][role="textbox"]')
            );
        }

        function findStopBtn() {
            for (const s of ['button[aria-label*="Stop"]', 'button[aria-label*="Dừng"]', 'button.stop-button', 'button:has(mat-icon[fonticon="stop"])']) {
                try {
                    const b = document.querySelector(s);
                    if (b && b.offsetParent !== null) return b;
                } catch { }
            }
            return null;
        }

        function findSendBtn() {
            if (findStopBtn()) return null;
            for (const s of [
                'button.send-button',
                '.send-button-container button',
                'button[aria-label*="Send"]',
                'button[aria-label*="Gửi"]',
                'button:has(mat-icon[fonticon="send"])',
                'button:has(mat-icon[fonticon="arrow_upward"])'
            ]) {
                try {
                    const b = document.querySelector(s);
                    if (b && b.offsetParent !== null && !b.disabled) return b;
                } catch { }
            }
            return null;
        }

        function executeTask(task) {
            if (!task || task.target !== 'gemini' || isBusy) return;
            const lastId = gmGet(KEYS.LAST_GEMINI, 0);
            if (task.id === lastId || Date.now() - task.timestamp > 60000) return;

            isBusy = true;
            gmSet(KEYS.LAST_GEMINI, task.id);

            const existingStop = findStopBtn();
            if (existingStop) dispatchClickSeq(existingStop);

            let wait = 0;
            const waitTimer = setInterval(() => {
                wait++;
                const editor = findEditor();
                if (!editor) {
                    if (wait >= 45) {
                        clearInterval(waitTimer);
                        isBusy = false;
                    }
                    return;
                }
                clearInterval(waitTimer);

                const oldNodes = Array.from(document.querySelectorAll('model-response message-content, .model-response-text'));
                const initCount = oldNodes.length;
                const initText = initCount > 0 ? oldNodes[initCount - 1].innerText.trim() : '';

                clearEl(editor);
                task.prompt.split('\n').forEach((line) => {
                    const p = document.createElement('p');
                    if (line.trim()) p.textContent = line;
                    else p.appendChild(document.createElement('br'));
                    editor.appendChild(p);
                });
                editor.classList.remove('ql-blank');
                editor.dispatchEvent(new Event('input', { bubbles: true }));

                setTimeout(() => {
                    const sendBtn = findSendBtn();
                    if (sendBtn) dispatchClickSeq(sendBtn);

                    let ticks = 0;
                    let last = '';
                    let stable = 0;
                    let sawStreaming = false;

                    const poll = setInterval(() => {
                        ticks++;
                        const stopNow = Boolean(findStopBtn());
                        if (stopNow) sawStreaming = true;

                        const curNodes = Array.from(document.querySelectorAll('model-response message-content, .model-response-text'));
                        const latest = curNodes.length > 0 ? curNodes[curNodes.length - 1] : null;
                        const txt = latest ? (latest.innerText || '').trim() : '';

                        if ((curNodes.length > initCount || txt !== initText) && txt) {
                            gmSet(KEYS.BRIDGE_RES, { id: task.id, questionId: task.questionId, answer: txt, done: false, timestamp: Date.now() });
                            if (txt === last) stable++;
                            else {
                                stable = 0;
                                last = txt;
                            }
                            const finished = (sawStreaming && !stopNow && stable >= 1) || stable >= 4;
                            if (finished) {
                                clearInterval(poll);
                                isBusy = false;
                                gmSet(KEYS.BRIDGE_RES, { id: task.id, questionId: task.questionId, answer: txt, done: true, timestamp: Date.now() });
                            }
                        } else if (ticks >= 70) {
                            clearInterval(poll);
                            isBusy = false;
                        }
                    }, 450);
                }, 260);
            }, 250);
        }

        const initialTask = gmGet(KEYS.BRIDGE_TASK, null);
        if (initialTask) executeTask(initialTask);

        GM_addValueChangeListener(KEYS.BRIDGE_TASK, (_n, _o, newVal, remote) => {
            if (remote && newVal) executeTask(newVal);
        });
    }

    // --- 11C. QUIZ & H5P COURSES CLIENT ---
    function runQuizAndH5PClient() {
        if (!SITE.courses || !IS_QUIZ_OR_H5P_FRAME || !config.quizBridge) return;

        let autoIdCounter = 0;

        function ensureQid(queEl) {
            if (!queEl.dataset.uitQid) {
                autoIdCounter += 1;
                queEl.dataset.uitQid = queEl.id || `zn-q-${Date.now()}-${autoIdCounter}`;
            }
            return queEl.dataset.uitQid;
        }

        function cleanLine(el) {
            if (!el) return '';
            const clone = el.cloneNode(true);
            clone
                .querySelectorAll('.accesshide, .visually-hidden, .aria-label, .h5p-hidden-read, .zn-quiz-ans, .zn-quiz-copy-btn, script, style')
                .forEach((n) => n.remove());
            return (clone.textContent || '').replace(/\s+/g, ' ').trim();
        }

        function cleanBlock(el) {
            if (!el) return '';
            const clone = el.cloneNode(true);
            clone
                .querySelectorAll('.accesshide, .visually-hidden, .aria-label, .h5p-hidden-read, .zn-quiz-ans, .zn-quiz-copy-btn, script, style')
                .forEach((n) => n.remove());
            clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
            clone.querySelectorAll('p, div, tr, li').forEach((b) => b.after('\n'));
            return (clone.innerText || clone.textContent || '')
                .replace(/\r\n/g, '\n')
                .replace(/[ \t]+\n/g, '\n')
                .replace(/\n{2,}/g, '\n')
                .trim();
        }

        function isH5P(el) {
            return (
                el.classList.contains('h5p-question') ||
                el.classList.contains('question-container') ||
                Boolean(el.querySelector('.h5p-question-introduction, .h5p-question-content'))
            );
        }

        function extractQuestion(queEl) {
            const questionId = ensureQid(queEl);

            if (isH5P(queEl)) {
                const introEl = queEl.querySelector('.h5p-question-introduction, .h5p-question-title') || queEl;
                const qText = cleanBlock(introEl);

                if (queEl.classList.contains('h5p-drag-text') || queEl.querySelector('.h5p-drag-droppable-words')) {
                    const taskClone = (queEl.querySelector('.h5p-drag-droppable-words, .h5p-question-content') || queEl).cloneNode(true);
                    taskClone.querySelectorAll('.h5p-drag-dropzone-container, [aria-dropeffect], .ui-droppable').forEach((dz, i) => {
                        dz.replaceWith(` [Ô trống ${i + 1}] `);
                    });
                    taskClone.querySelectorAll('.h5p-drag-draggables-container').forEach((n) => n.remove());
                    const para = cleanLine(taskClone);
                    const words = [];
                    const seen = new Set();
                    queEl.querySelectorAll('.h5p-drag-draggables-container [role="button"], .h5p-drag-draggable').forEach((d) => {
                        const w = cleanLine(d);
                        if (w && !seen.has(w)) {
                            seen.add(w);
                            words.push(w);
                        }
                    });
                    return {
                        questionId,
                        snippet: para.slice(0, 35),
                        rawText: `${qText}\nĐoạn văn: ${para}\nCác từ cho sẵn: ${words.join(', ')}`.trim()
                    };
                }

                if (queEl.classList.contains('h5p-blanks') || queEl.querySelector('input.h5p-text-input')) {
                    const contentClone = (queEl.querySelector('.h5p-question-content') || queEl).cloneNode(true);
                    contentClone.querySelectorAll('input.h5p-text-input').forEach((inp, i) => inp.replaceWith(` [Ô trống ${i + 1}] `));
                    const text = cleanBlock(contentClone);
                    return { questionId, snippet: text.slice(0, 35), rawText: `${qText}\n${text}`.trim() };
                }

                let optNodes = queEl.querySelectorAll('.h5p-true-false-answers .h5p-true-false-answer');
                if (!optNodes.length) optNodes = queEl.querySelectorAll('ul.h5p-answers > li.h5p-answer, .h5p-answers > li');
                const choices = [];
                const seen = new Set();
                optNodes.forEach((n) => {
                    const t = cleanLine(n.querySelector('.h5p-alternative-inner') || n);
                    if (t && !seen.has(t)) {
                        seen.add(t);
                        choices.push(`${String.fromCharCode(97 + choices.length)}. ${t}`);
                    }
                });
                return { questionId, snippet: qText.slice(0, 35), rawText: `${qText}${choices.length ? '\n' + choices.join('\n') : ''}`.trim() };
            }

            const qNo = (queEl.querySelector('.info .no, .info .qno, .info h3.no')?.textContent || '').match(/\d+/)?.[0] || '?';
            const qText = cleanBlock(queEl.querySelector('.formulation .qtext, .qtext, .formulation'));
            let optsText = '';

            if (queEl.classList.contains('match')) {
                const items = [];
                const choices = new Set();
                queEl.querySelectorAll('.ablock table.answer tr').forEach((row, i) => {
                    const it = cleanLine(row.querySelector('td.text'));
                    if (it) items.push(`  ${i + 1}. ${it}`);
                    row.querySelectorAll('td.control select option').forEach((o) => {
                        if (o.value !== '0' && o.textContent.trim()) choices.add(o.textContent.replace(/\s+/g, ' ').trim());
                    });
                });
                optsText = `Các mục:\n${items.join('\n')}\nLựa chọn:\n${Array.from(choices).map((c, i) => `  [${String.fromCharCode(65 + i)}] ${c}`).join('\n')}`;
            } else {
                const rows = queEl.querySelectorAll('.ablock .answer > div, .ablock .answer table tr');
                if (rows.length) {
                    const arr = [];
                    const seen = new Set();
                    rows.forEach((r) => {
                        const t = cleanLine(r.querySelector('[data-region="answer-label"]') || r);
                        if (t && !seen.has(t)) {
                            seen.add(t);
                            arr.push(t);
                        }
                    });
                    optsText = arr.join('\n');
                } else {
                    optsText = cleanBlock(queEl.querySelector('.ablock'));
                }
            }

            return { questionId, snippet: qText.slice(0, 35) || `Câu ${qNo}`, rawText: `Câu ${qNo}: ${qText}\n${optsText}`.trim() };
        }

        function norm(s) {
            return (s || '')
                .toLowerCase()
                .replace(/^[a-f][\.\)\:\-]\s*/i, '')
                .replace(/^["'`]|["'`]$/g, '')
                .replace(/\s+/g, ' ')
                .trim();
        }

        function parseMappings(aiText) {
            const map = new Map();
            aiText.split('\n').forEach((line) => {
                const m = line.match(/(?:ô\s*trống\s*)?(\d+)\s*(?:->|\:|\-|\.)\s*(.+)/i);
                if (m) {
                    const idx = parseInt(m[1], 10);
                    if (!Number.isNaN(idx) && m[2].trim()) map.set(idx, m[2].trim());
                }
            });
            return map;
        }

        async function autoFillQuestion(queEl, rawAns) {
            if (!queEl || !rawAns || !config.quizAutoFill) return;
            const aiText = rawAns.trim();

            if (isH5P(queEl)) {
                // H5P DragText — sequential async/await (fixes parallel race condition!)
                if (queEl.classList.contains('h5p-drag-text') || queEl.querySelector('.h5p-drag-droppable-words')) {
                    const mappings = parseMappings(aiText);
                    if (!mappings.size) return;
                    const dropzones = Array.from(queEl.querySelectorAll('.h5p-drag-dropzone-container .ui-droppable, [aria-dropeffect]'));
                    const draggables = Array.from(queEl.querySelectorAll('.h5p-drag-draggables-container [role="button"], .h5p-drag-draggable'));
                    for (const [idx1, targetWord] of mappings.entries()) {
                        const dz = dropzones[idx1 - 1];
                        if (!dz) continue;
                        const nt = norm(targetWord);
                        const dragEl = draggables.find((d) => {
                            const w = norm(cleanLine(d));
                            return w && (w === nt || nt.includes(w));
                        });
                        if (dragEl) {
                            dispatchClickSeq(dragEl);
                            await sleep(90);
                            dispatchClickSeq(dz);
                            await sleep(110);
                        }
                    }
                    return;
                }

                // H5P Blanks
                const blanks = Array.from(queEl.querySelectorAll('input.h5p-text-input'));
                if (blanks.length) {
                    const mappings = parseMappings(aiText);
                    if (mappings.size) {
                        mappings.forEach((val, idx1) => {
                            const inp = blanks[idx1 - 1];
                            if (inp) setNativeInputValue(inp, val.replace(/^["']|["']$/g, '').trim());
                        });
                    } else if (blanks.length === 1) {
                        setNativeInputValue(blanks[0], norm(aiText));
                    }
                    return;
                }

                // H5P True/False & Choice
                let opts = Array.from(queEl.querySelectorAll('.h5p-true-false-answers .h5p-true-false-answer'));
                if (!opts.length) opts = Array.from(queEl.querySelectorAll('ul.h5p-answers > li.h5p-answer, .h5p-answers > li'));
                if (opts.length) {
                    const first = aiText.split('\n')[0].trim();
                    const lm = first.match(/^([a-f])(?:[\.\)\:\-\s]|$)/i);
                    const na = norm(first);
                    let target = null;
                    if (lm) {
                        const idx = lm[1].toLowerCase().charCodeAt(0) - 97;
                        if (idx >= 0 && idx < opts.length) target = opts[idx];
                    }
                    if (!target && na) {
                        target = opts.find((n) => {
                            const ot = norm(cleanLine(n.querySelector('.h5p-alternative-inner') || n));
                            return ot && (ot === na || na.includes(ot));
                        });
                    }
                    if (target && target.getAttribute('aria-checked') !== 'true') dispatchClickSeq(target);
                }
                return;
            }

            // Moodle Match
            if (queEl.classList.contains('match')) {
                const mappings = parseMappings(aiText);
                queEl.querySelectorAll('.ablock table.answer tr').forEach((row, i) => {
                    const sel = row.querySelector('td.control select');
                    if (!sel || sel.disabled) return;
                    const raw = mappings.get(i + 1);
                    if (!raw) return;
                    const nt = norm(raw.replace(/^\[[a-z]\]\s*/i, ''));
                    for (const opt of sel.options) {
                        if (opt.value === '0') continue;
                        const on = norm(opt.textContent);
                        if (on && (on === nt || nt.includes(on) || on.includes(nt))) {
                            sel.value = opt.value;
                            sel.dispatchEvent(new Event('change', { bubbles: true }));
                            break;
                        }
                    }
                });
                return;
            }

            // Moodle Radio / Multi-Checkbox
            const ansRows = Array.from(queEl.querySelectorAll('.ablock .answer > div'));
            if (ansRows.length) {
                const isMulti = Boolean(queEl.querySelector('.ablock .answer input[type="checkbox"]'));
                const lines = aiText.split('\n').map((s) => s.trim()).filter(Boolean);

                if (isMulti) {
                    // Support "a, c" or multiple lines "a. ...\nc. ..."
                    const letters = new Set();
                    const commaList = lines[0]?.match(/^[a-f](?:\s*,\s*[a-f])+$/i);
                    if (commaList) {
                        commaList[0].split(',').forEach((ch) => letters.add(ch.trim().toLowerCase()));
                    } else {
                        lines.forEach((l) => {
                            const m = l.match(/^([a-f])(?:[\.\)\:\-\s]|$)/i);
                            if (m) letters.add(m[1].toLowerCase());
                        });
                    }
                    let clicked = 0;
                    letters.forEach((ch) => {
                        const idx = ch.charCodeAt(0) - 97;
                        const inp = ansRows[idx]?.querySelector('input[type="checkbox"]:not([disabled])');
                        if (inp && !inp.checked) {
                            dispatchClickSeq(inp);
                            clicked++;
                        }
                    });
                    if (clicked === 0) {
                        const normLines = lines.map(norm).filter(Boolean);
                        ansRows.forEach((row) => {
                            const ot = norm(cleanLine(row.querySelector('[data-region="answer-label"]') || row));
                            if (ot && normLines.some((nl) => nl === ot || nl.includes(ot))) {
                                const inp = row.querySelector('input[type="checkbox"]:not([disabled])');
                                if (inp && !inp.checked) dispatchClickSeq(inp);
                            }
                        });
                    }
                    return;
                }

                // Single Radio
                const first = lines[0] || '';
                const lm = first.match(/^([a-f])(?:[\.\)\:\-\s]|$)/i);
                const na = norm(first);
                let targetInp = null;
                if (lm) {
                    const idx = lm[1].toLowerCase().charCodeAt(0) - 97;
                    targetInp = ansRows[idx]?.querySelector('input[type="radio"]:not([disabled])') || null;
                }
                if (!targetInp && na) {
                    for (const row of ansRows) {
                        const ot = norm(cleanLine(row.querySelector('[data-region="answer-label"]') || row));
                        if (ot && (ot === na || na.includes(ot))) {
                            targetInp = row.querySelector('input[type="radio"]:not([disabled])');
                            break;
                        }
                    }
                }
                if (targetInp && !targetInp.checked) {
                    dispatchClickSeq(targetInp);
                    targetInp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }

            // Moodle Short Answer Text
            const textInp = queEl.querySelector('.ablock input[type="text"]:not([disabled])');
            if (textInp) setNativeInputValue(textInp, norm(aiText));
        }

        function injectQuizStyles(doc) {
            if (!doc || !doc.head || doc.getElementById('zn-quiz-bridge-css')) return;
            const style = doc.createElement('style');
            style.id = 'zn-quiz-bridge-css';
            style.textContent = `
                .que .formulation .qtext,
                .h5p-question .h5p-question-introduction { padding-right: 32px !important; }
                .zn-quiz-copy-btn {
                    position: absolute;
                    top: 8px;
                    right: 8px;
                    width: 26px;
                    height: 26px;
                    padding: 0;
                    border: 1px solid transparent;
                    border-radius: 6px;
                    background: transparent;
                    color: currentColor;
                    opacity: 0.42;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: opacity 0.14s ease, background-color 0.14s ease, border-color 0.14s ease;
                    z-index: 99;
                }
                .zn-quiz-copy-btn:hover {
                    opacity: 1;
                    background: rgba(128, 128, 128, 0.16);
                    border-color: rgba(128, 128, 128, 0.25);
                }
                .zn-quiz-copy-btn.copied {
                    opacity: 1;
                    color: #22c55e !important;
                }
                .zn-quiz-ans {
                    margin: 10px 0 2px;
                    padding-top: 8px;
                    border-top: 1px dashed rgba(128, 128, 128, 0.35);
                    font-size: 13px;
                    font-weight: 500;
                    white-space: pre-wrap;
                    line-height: 1.45;
                    cursor: pointer;
                    display: none;
                }
                .zn-quiz-ans.muted { opacity: 0.5; font-style: italic; }
            `;
            doc.head.appendChild(style);
        }

        function getAccessibleDocs(root = document) {
            const docs = [root];
            try {
                root.querySelectorAll('iframe').forEach((f) => {
                    try {
                        const d = f.contentDocument || (f.contentWindow && f.contentWindow.document);
                        if (d) docs.push(...getAccessibleDocs(d));
                    } catch { }
                });
            } catch { }
            return docs;
        }

        function findQuestionById(qid) {
            if (!qid) return null;
            for (const d of getAccessibleDocs(document)) {
                const el = d.querySelector(`[data-uit-qid="${qid}"]`) || d.getElementById(qid);
                if (el) return el;
            }
            return null;
        }

        function showInlineAnswer(qid, text, done) {
            const queEl = findQuestionById(qid);
            if (!queEl) return;
            const host = queEl.querySelector('.formulation, .h5p-question-main-content, .h5p-question-content') || queEl;
            const doc = host.ownerDocument || document;
            let ansEl = host.querySelector('.zn-quiz-ans');
            if (!ansEl) {
                ansEl = doc.createElement('div');
                ansEl.className = 'zn-quiz-ans';
                ansEl.title = 'Click để ẩn';
                ansEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    ansEl.style.display = 'none';
                });
                host.appendChild(ansEl);
            }
            ansEl.style.display = 'block';
            ansEl.classList.toggle('muted', !done);
            ansEl.textContent = text;

            // ONLY auto-click/fill once AI finishes streaming (done === true)!
            if (done && text && text !== '...') {
                autoFillQuestion(queEl, text);
            }
        }

        async function copyText(text) {
            try {
                await navigator.clipboard.writeText(text);
            } catch {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
        }

        async function handleTrigger(queEl, btn, mode) {
            const doc = btn.ownerDocument || document;
            const { questionId, snippet, rawText } = extractQuestion(queEl);
            const fullPrompt = SHORT_PROMPT + rawText;
            const toCopy = mode === 'solve' || config.quizCopyWithPrompt ? fullPrompt : rawText;

            await copyText(toCopy);
            btn.classList.add('copied');
            clearEl(btn);
            btn.appendChild(createSvg('check', 14, 2.2, doc));
            setTimeout(() => {
                btn.classList.remove('copied');
                clearEl(btn);
                btn.appendChild(createSvg('copy', 14, 1.8, doc));
            }, 900);

            if (mode === 'copy_only') return;

            const target = config.quizBridgeTarget;
            const task = {
                id: Date.now() + Math.floor(Math.random() * 1000),
                target,
                questionId,
                snippet,
                prompt: fullPrompt,
                timestamp: Date.now()
            };
            showInlineAnswer(questionId, '...', false);
            gmSet(KEYS.BRIDGE_TASK, task);

            if (target === 'google_ai') {
                if (Date.now() - gmGet(KEYS.HB_GOOGLE, 0) >= 3500) {
                    GM_openInTab(buildGoogleBridgeUrl(fullPrompt), { active: false, insert: true, setParent: true });
                }
            } else {
                if (Date.now() - gmGet(KEYS.HB_GEMINI, 0) >= 3500) {
                    GM_openInTab(buildGeminiBridgeUrl(), { active: true, insert: true, setParent: true });
                }
            }
        }

        GM_addValueChangeListener(KEYS.BRIDGE_RES, (_n, _o, newVal, remote) => {
            if (remote && newVal && newVal.answer) {
                showInlineAnswer(newVal.questionId, newVal.answer, Boolean(newVal.done));
            }
        });

        function attachButtonsInDoc(doc) {
            if (!doc || !doc.body) return;
            injectQuizStyles(doc);
            doc.querySelectorAll('div.que, .question-container.h5p-question, div.h5p-question').forEach((queEl) => {
                if (queEl.dataset.znBridgeReady === '1') return;
                const anchor = queEl.querySelector('.formulation, .h5p-question-main-content, .h5p-question-introduction') || queEl;
                queEl.dataset.znBridgeReady = '1';
                ensureQid(queEl);
                if ((doc.defaultView || window).getComputedStyle(anchor).position === 'static') {
                    anchor.style.position = 'relative';
                }
                const btn = doc.createElement('button');
                btn.type = 'button';
                btn.className = 'zn-quiz-copy-btn';
                btn.title = 'Click trái: Copy | Chuột phải hoặc Shift+Click: Giải ngầm & Tự chọn';
                btn.setAttribute('aria-label', btn.title);
                btn.appendChild(createSvg('copy', 14, 1.8, doc));
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleTrigger(queEl, btn, e.shiftKey ? 'solve' : 'copy_only');
                });
                btn.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleTrigger(queEl, btn, 'solve');
                });
                anchor.appendChild(btn);
            });
        }

        const scanQuiz = debounce(() => {
            getAccessibleDocs(document).forEach(attachButtonsInDoc);
        }, 350);

        scanQuiz();
        const obs = new MutationObserver(scanQuiz);
        obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
    }

    // =========================================================================
    // 12. TAMPERMONKEY MENU COMMANDS & SITE ROUTER
    // =========================================================================
    if (IS_TOP && typeof GM_registerMenuCommand === 'function') {
        if (SITE.courses) {
            GM_registerMenuCommand('Mở UIT Zenith Command Palette (Ctrl+K)', () => openCmdPaletteFn && openCmdPaletteFn());
            GM_registerMenuCommand('Mở Ngăn tiện ích & Cài đặt Zenith', () => openDrawerFn && openDrawerFn('settings'));
        }
        if (SITE.courses || SITE.sso || SITE.student || SITE.portal || SITE.dkhp) {
            GM_registerMenuCommand('Quản lý tài khoản UIT Auto Login', async () => {
                const cur = await loadCredentials();
                await openAuthModal(cur ? cur.username : '');
            });
        }
        GM_registerMenuCommand('Đổi luồng Quiz AI Bridge (Google AI <-> Gemini)', () => {
            config.quizBridgeTarget = config.quizBridgeTarget === 'google_ai' ? 'gemini' : 'google_ai';
            saveConfig();
            showToast(
                `Quiz Bridge: ${config.quizBridgeTarget === 'google_ai' ? 'Google AI (udm=50)' : 'Gemini Web'}`,
                'spark',
                'info'
            );
        });
    }

    function bootstrap() {
        // Cross-tab Bridge workers
        if (SITE.google) {
            runGoogleBridgeWorker();
            return;
        }
        if (SITE.gemini) {
            runGeminiBridgeWorker();
            return;
        }

        // Subframe (H5P inside courses.uit.edu.vn)
        if (!IS_TOP) {
            runQuizAndH5PClient();
            return;
        }

        // Portal UIT (TKB sync only — zero Moodle CSS leaks)
        if (SITE.portal) {
            runPortalTKBSync();
            return;
        }

        // SSO & Student / DAA Auto Login
        if (SITE.sso || SITE.student) {
            runUnifiedAutoLogin();
            return;
        }

        // LimeSurvey Helper
        if (SITE.survey) {
            runSurveyHelper();
            return;
        }

        // DKHP Auto Enroll
        if (SITE.dkhp) {
            runDKHPHelper();
            return;
        }

        // Courses UIT (Main Zenith Workspace + Obsidian/Washi Theme + File Mode + Auto Login + Quiz Bridge)
        if (SITE.courses) {
            applyCoursesThemeState();
            runUnifiedAutoLogin();
            buildCoursesWorkspaceShell();
            applyCoursesFileLinks();
            mountCoursesDashboardHero();
            runQuizAndH5PClient();

            const onCoursesMutate = debounce(() => {
                applyCoursesFileLinks();
                if (config.themeMode === 'dark') cleanInlineLightStyles();
                if (isCoursesDashboard() && config.dashboardHero && !document.getElementById('zn-hero')) {
                    mountCoursesDashboardHero();
                } else if (!isCoursesDashboard()) {
                    document.getElementById('zn-hero')?.remove();
                }
            }, 260);

            const obs = new MutationObserver(onCoursesMutate);
            obs.observe(document.body, { childList: true, subtree: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
    } else {
        bootstrap();
    }
})();
