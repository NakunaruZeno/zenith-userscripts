// ==UserScript==
// @name         YouTube Zenith Player
// @namespace    http://tampermonkey.net/
// @version      2.2
// @license      MIT
// @description  Advanced YouTube player suite (Skip OP/ED, Smart Screenshot + Copy to Clipboard, Speed Memory, Wheel Volume, OSD, Live Chat Auto Heart) + Smart Auto Scroll (pause on comments, Resume on Scroll Back, Loop single clip) & Hide Bottom UI for YouTube Shorts & Facebook Reels. Native YouTube player UI.
// @author       NakunaruZeno
// @match        *://*.youtube.com/*
// @match        *://*.facebook.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // Run only in the top window (parent reads iframe#chatframe directly)
    if (window.self !== window.top) return;

    // ==================== DEFAULT CONFIGURATION ====================
    const SHORT_SKIP_TIME = 5;        // Seek step with Arrow keys (seconds)
    const MEDIUM_SKIP_TIME = 5;       // Seek step with J / K keys (seconds)
    const VOLUME_STEP = 0.05;         // Volume step (5%)
    const SCROLL_COOLDOWN = 1500;     // Cooldown between consecutive auto-scrolls (ms)
    const URL_CHANGE_LOCK = 1500;     // Auto-scroll lock right after switching videos (ms)
    const SPEED_PRESETS = [1, 1.25, 1.5, 1.75, 2];
    const SHORT_RESUME_MAX_ENTRIES = 60;
    const SHORT_RESUME_TTL_MS = 30 * 60 * 1000;
    const SHORT_RESUME_MIN_TIME = 1.2;
    const SHORT_RESUME_END_MARGIN = 1.2;

    const STORAGE_KEY = 'zeno_youtube_qol_config_v2';

    const defaultConfig = {
        autoScroll: true,
        hideBottomUI: true,
        rememberShortPos: true,       // Resume Short/Reel at saved second when scrolling back
        opEdSkipSec: 90,              // OP / ED skip duration (5 - 300s)
        manualLockSec: 2.2,           // Lock duration after manual scroll (0.5 - 10s)
        pauseOnComments: true,        // Pause auto-scroll while comments panel is open
        wheelVolume: true,            // Mouse wheel volume (control bar / right edge / Shift+Wheel)
        commaFrameWhenPaused: true,   // Keep native , / . frame-stepping while paused
        jkSeek: true,                 // Use J / K to seek ±5s (disable to restore native K Play/Pause)
        screenshotMode: 'both',       // 'both' | 'copy' | 'download'
        showOSD: true,                // Show subtle OSD pill on seek / volume / speed changes
        rememberSpeed: true,          // Remember playback speed across videos
        playbackRate: 1,              // Saved playback rate (0.25 - 4)
        autoHeartDelayMs: 250         // Live chat Auto Heart base delay (100 - 5000 ms)
    };

    function clamp(val, min, max, fallback) {
        const num = Number(val);
        if (!Number.isFinite(num)) return fallback;
        return Math.min(max, Math.max(min, num));
    }

    function round1(val) {
        return Math.round(val * 10) / 10;
    }

    function round2(val) {
        return Math.round(val * 100) / 100;
    }

    function loadConfig() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
            const merged = Object.assign({}, defaultConfig, saved);
            merged.opEdSkipSec = Math.round(clamp(merged.opEdSkipSec, 5, 300, defaultConfig.opEdSkipSec));
            merged.manualLockSec = round1(clamp(merged.manualLockSec, 0.5, 10, defaultConfig.manualLockSec));
            merged.playbackRate = round2(clamp(merged.playbackRate, 0.25, 4, defaultConfig.playbackRate));
            merged.autoHeartDelayMs = Math.round(clamp(merged.autoHeartDelayMs, 100, 5000, defaultConfig.autoHeartDelayMs));
            if (!['both', 'copy', 'download'].includes(merged.screenshotMode)) {
                merged.screenshotMode = defaultConfig.screenshotMode;
            }
            for (const key of [
                'autoScroll',
                'hideBottomUI',
                'rememberShortPos',
                'pauseOnComments',
                'wheelVolume',
                'commaFrameWhenPaused',
                'jkSeek',
                'showOSD',
                'rememberSpeed'
            ]) {
                merged[key] = Boolean(merged[key]);
            }
            return merged;
        } catch {
            return Object.assign({}, defaultConfig);
        }
    }

    function saveConfig() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
        } catch { }
    }

    let config = loadConfig();
    let isSettingsOpen = false;
    let activeTab = 'quick';          // 'quick' | 'options'
    let activeTriggerEl = null;
    let activePlayerEl = null;
    let loopCurrentShort = false;     // Loop current Short/Reel (auto-resets on clip change)
    let isAutoHeartRunning = false;   // Runtime-only toggle (never auto-starts on load)
    let autoHeartCount = 0;
    let autoHeartMisses = 0;
    let autoHeartTimer = null;
    let autoHeartClickTimer = null;
    let isApplyingRate = false;
    let lastScrollTime = 0;
    let lastManualActionTime = 0;
    let lastUrlChangeTime = 0;
    let lastUrl = location.href;
    let lastAppliedSpeedKey = '';
    const videoProgressMap = new WeakMap();
    const videoSeekTimeMap = new WeakMap();
    const shortResumeMap = new Map();
    let pendingShortRestore = null;
    let shortRestorePollTimer = null;
    let isInternalResumeSeek = false;

    // ==================== PURE DOM SVG ICONS (TRUSTEDHTML SAFE) ====================
    const SVG_NS = 'http://www.w3.org/2000/svg';

    const ICON_DEFS = {
        qol: [
            ['line', { x1: 4, x2: 20, y1: 6, y2: 6 }],
            ['line', { x1: 4, x2: 20, y1: 12, y2: 12 }],
            ['line', { x1: 4, x2: 20, y1: 18, y2: 18 }],
            ['circle', { cx: 9, cy: 6, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 16, cy: 12, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 11, cy: 18, r: 2, fill: 'currentColor' }]
        ],
        scroll: [
            ['path', { d: 'm7 6 5 5 5-5' }],
            ['path', { d: 'm7 13 5 5 5-5' }]
        ],
        eyeOff: [
            ['path', { d: 'M9.88 9.88a3 3 0 1 0 4.24 4.24' }],
            ['path', { d: 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68' }],
            ['path', { d: 'M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61' }],
            ['line', { x1: 2, x2: 22, y1: 2, y2: 22 }]
        ],
        eye: [
            ['path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z' }],
            ['circle', { cx: 12, cy: 12, r: 3 }]
        ],
        sliders: [
            ['line', { x1: 4, x2: 20, y1: 9, y2: 9 }],
            ['line', { x1: 4, x2: 20, y1: 15, y2: 15 }],
            ['circle', { cx: 9, cy: 9, r: 2, fill: 'currentColor' }],
            ['circle', { cx: 15, cy: 15, r: 2, fill: 'currentColor' }]
        ],
        camera: [
            ['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }],
            ['circle', { cx: 12, cy: 13, r: 3 }]
        ],
        rewind: [
            ['polygon', { points: '11 19 2 12 11 5 11 19', fill: 'currentColor' }],
            ['polygon', { points: '22 19 13 12 22 5 22 19', fill: 'currentColor' }]
        ],
        forward: [
            ['polygon', { points: '13 19 22 12 13 5 13 19', fill: 'currentColor' }],
            ['polygon', { points: '2 19 11 12 2 5 2 19', fill: 'currentColor' }]
        ],
        repeat: [
            ['path', { d: 'm17 2 4 4-4 4' }],
            ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14' }],
            ['path', { d: 'm7 22-4-4 4-4' }],
            ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3' }]
        ],
        volume: [
            ['polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5', fill: 'currentColor' }],
            ['path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }],
            ['path', { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' }]
        ],
        volumeMute: [
            ['polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5', fill: 'currentColor' }],
            ['line', { x1: 22, x2: 16, y1: 9, y2: 15 }],
            ['line', { x1: 16, x2: 22, y1: 9, y2: 15 }]
        ],
        gauge: [
            ['path', { d: 'm12 14 4-4' }],
            ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0' }]
        ],
        comment: [
            ['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]
        ],
        keyboard: [
            ['rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }],
            ['path', { d: 'M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10' }]
        ],
        spark: [
            ['path', { d: 'M12 3v3m0 12v3M3 12h3m12 0h3m-2.6-6.4-2.1 2.1m-6.6 6.6-2.1 2.1m0-10.8 2.1 2.1m6.6 6.6 2.1 2.1' }]
        ],
        check: [
            ['polyline', { points: '20 6 9 17 4 12' }]
        ],
        reset: [
            ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
            ['path', { d: 'M3 3v5h5' }]
        ],
        minus: [
            ['line', { x1: 5, x2: 19, y1: 12, y2: 12 }]
        ],
        plus: [
            ['line', { x1: 12, x2: 12, y1: 5, y2: 19 }],
            ['line', { x1: 5, x2: 19, y1: 12, y2: 12 }]
        ],
        heart: [
            ['path', { d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' }]
        ],
        history: [
            ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
            ['path', { d: 'M3 3v5h5' }],
            ['path', { d: 'M12 7v5l3 2' }]
        ]
    };

    function createSvg(name, size = 16, strokeWidth = 2) {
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
    }

    function clearNode(el) {
        while (el.firstChild) el.removeChild(el.firstChild);
    }

    function getOverlayRoot() {
        return document.fullscreenElement || document.body;
    }

    // ==================== PAGE & VIDEO DETECTION ====================
    function isYouTube() {
        return window.location.hostname.includes('youtube.com');
    }

    function getShortPlatform() {
        const host = window.location.hostname;
        const path = window.location.pathname;
        if (host.includes('youtube.com') && path.includes('/shorts/')) return 'yt';
        if (host.includes('facebook.com') && (path.includes('/reel/') || path.includes('/reels'))) return 'fb';
        return null;
    }

    function getPageMode() {
        const shortPlatform = getShortPlatform();
        if (shortPlatform === 'yt') return 'yt-shorts';
        if (shortPlatform === 'fb') return 'fb-reels';
        if (isYouTube()) {
            const path = window.location.pathname;
            if (path.startsWith('/watch') || path.startsWith('/live') || path.startsWith('/embed')) {
                return 'yt-watch';
            }
            if (document.querySelector('.html5-video-player video')) {
                return 'yt-inline';
            }
        }
        return null;
    }

    function isTyping() {
        let active = document.activeElement;
        while (active && active.shadowRoot && active.shadowRoot.activeElement) {
            active = active.shadowRoot.activeElement;
        }
        if (!active) return false;
        const tag = active.tagName;
        return Boolean(
            tag === 'INPUT' ||
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            active.isContentEditable ||
            active.getAttribute('role') === 'textbox'
        );
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.height > 10;
    }

    function isReadingComments() {
        if (!config.pauseOnComments) return false;
        if (isTyping()) return true;

        const platform = getShortPlatform();
        if (platform === 'yt') {
            const expandedPanels = document.querySelectorAll(
                'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]'
            );
            for (const panel of expandedPanels) {
                if (isElementVisible(panel)) return true;
            }
            return false;
        }

        if (platform === 'fb') {
            const commentInputs = document.querySelectorAll(
                '[contenteditable="true"][aria-label*="comment" i], [contenteditable="true"][aria-label*="bình luận" i], [role="dialog"] [contenteditable="true"]'
            );
            for (const box of commentInputs) {
                if (isElementVisible(box)) return true;
            }
        }
        return false;
    }

    function isVideoCenteredInViewport(video) {
        const rect = video.getBoundingClientRect();
        if (rect.width < 100 || rect.height < 100) return false;
        const videoCenterY = rect.top + rect.height / 2;
        const viewportCenterY = window.innerHeight / 2;
        return Math.abs(videoCenterY - viewportCenterY) < window.innerHeight * 0.35;
    }

    function getActiveVideo(preferredPlayer = null) {
        if (preferredPlayer) {
            const pv = preferredPlayer.querySelector('video.html5-main-video') || preferredPlayer.querySelector('video');
            if (pv) return pv;
        }

        const videos = Array.from(document.querySelectorAll('video')).filter((v) => {
            const r = v.getBoundingClientRect();
            return r.width > 100 && r.height > 100;
        });
        if (!videos.length) return document.querySelector('video');

        if (getShortPlatform()) {
            const viewportCenterY = window.innerHeight / 2;
            videos.sort((a, b) => {
                const ra = a.getBoundingClientRect();
                const rb = b.getBoundingClientRect();
                const da = Math.abs((ra.top + ra.height / 2) - viewportCenterY);
                const db = Math.abs((rb.top + rb.height / 2) - viewportCenterY);
                return da - db;
            });
            return videos[0];
        }

        return (
            document.querySelector('#movie_player video.html5-main-video') ||
            document.querySelector('video.html5-main-video') ||
            videos[0]
        );
    }

    function getYouTubePlayerApi(preferredPlayer = null) {
        if (preferredPlayer && typeof preferredPlayer.setVolume === 'function') {
            return preferredPlayer;
        }
        const video = getActiveVideo(preferredPlayer);
        const closestPlayer = video && video.closest ? video.closest('.html5-video-player') : null;
        if (closestPlayer && typeof closestPlayer.setVolume === 'function') {
            return closestPlayer;
        }
        const mainPlayer = document.getElementById('movie_player');
        if (mainPlayer && typeof mainPlayer.setVolume === 'function') {
            return mainPlayer;
        }
        return null;
    }

    // ==================== YOUTUBE-STYLE OSD PILL ====================
    function showOSD(text, iconName, opts = {}) {
        if (!config.showOSD && !opts.force) return;

        const root = getOverlayRoot();
        let osd = document.getElementById('zeno-qol-osd');
        if (!osd) {
            osd = document.createElement('div');
            osd.id = 'zeno-qol-osd';
        }
        if (osd.parentElement !== root) root.appendChild(osd);
        clearNode(osd);

        if (iconName) {
            const iconEl = document.createElement('span');
            iconEl.className = 'zeno-osd-icon';
            if (opts.accentColor) iconEl.style.color = opts.accentColor;
            iconEl.appendChild(createSvg(iconName, 16, 2));
            osd.appendChild(iconEl);
        }

        const label = document.createElement('span');
        label.className = 'zeno-osd-text';
        label.textContent = text;
        osd.appendChild(label);

        if (typeof opts.progress === 'number') {
            const track = document.createElement('span');
            track.className = 'zeno-osd-bar';
            const fill = document.createElement('span');
            fill.className = 'zeno-osd-bar-fill';
            fill.style.width = `${Math.round(clamp(opts.progress, 0, 100, 0))}%`;
            track.appendChild(fill);
            osd.appendChild(track);
        }

        // Position OSD near upper-center of active video (avoids subtitles & center faces)
        const video = getActiveVideo(opts.player || null);
        if (video) {
            const r = video.getBoundingClientRect();
            if (r.width > 120 && r.height > 120) {
                const cx = Math.min(Math.max(80, r.left + r.width / 2), window.innerWidth - 80);
                const topY = Math.min(
                    Math.max(20, r.top + Math.min(88, Math.max(36, r.height * 0.14))),
                    window.innerHeight - 60
                );
                osd.style.left = `${Math.round(cx)}px`;
                osd.style.top = `${Math.round(topY)}px`;
            } else {
                osd.style.left = '50%';
                osd.style.top = '72px';
            }
        } else {
            osd.style.left = '50%';
            osd.style.top = '72px';
        }

        osd.classList.add('visible');
        clearTimeout(osd.hideTimer);
        osd.hideTimer = setTimeout(() => osd.classList.remove('visible'), opts.duration || 780);
    }

    // ==================== ZENITH PLAYER ACTIONS ====================
    function skipTime(seconds, preferredPlayer = null, silent = false) {
        const video = getActiveVideo(preferredPlayer);
        if (!video || !isFinite(video.duration)) return;
        video.currentTime = Math.min(Math.max(0, video.currentTime + seconds), video.duration);
        if (!silent) {
            const sign = seconds > 0 ? '+' : '';
            showOSD(`${sign}${seconds}s`, seconds > 0 ? 'forward' : 'rewind', {
                player: preferredPlayer
            });
        }
    }

    function changeVolume(delta, preferredPlayer = null) {
        const playerApi = getYouTubePlayerApi(preferredPlayer);
        const video = getActiveVideo(preferredPlayer);
        let pct = null;

        if (playerApi && typeof playerApi.getVolume === 'function' && typeof playerApi.setVolume === 'function') {
            const muted = typeof playerApi.isMuted === 'function' && playerApi.isMuted();
            const curPct = muted ? 0 : Math.round(playerApi.getVolume());
            pct = Math.round(clamp(curPct + delta * 100, 0, 100, curPct));
            if (pct > 0 && muted && typeof playerApi.unMute === 'function') {
                playerApi.unMute();
            }
            playerApi.setVolume(pct);
            if (pct === 0 && typeof playerApi.mute === 'function') {
                playerApi.mute();
            }
        } else if (video) {
            const curPct = video.muted ? 0 : Math.round(video.volume * 100);
            pct = Math.round(clamp(curPct + delta * 100, 0, 100, curPct));
            video.volume = pct / 100;
            video.muted = pct === 0;
        }

        if (pct !== null) {
            showOSD(
                pct === 0 ? 'Muted' : `${pct}%`,
                pct === 0 ? 'volumeMute' : 'volume',
                {
                    player: preferredPlayer,
                    progress: pct,
                    accentColor: pct === 0 ? '#f87171' : '#f1f1f1'
                }
            );
        }
    }

    function setPlaybackRate(rate, preferredPlayer = null, opts = {}) {
        const cleanRate = round2(clamp(rate, 0.25, 4, 1));
        const video = getActiveVideo(preferredPlayer);
        const playerApi = getYouTubePlayerApi(preferredPlayer);

        isApplyingRate = true;
        try {
            if (playerApi && typeof playerApi.setPlaybackRate === 'function') {
                playerApi.setPlaybackRate(cleanRate);
            }
            if (video && Math.abs(video.playbackRate - cleanRate) > 0.001) {
                video.playbackRate = cleanRate;
            }
        } finally {
            setTimeout(() => { isApplyingRate = false; }, 120);
        }

        if (opts.persist !== false) {
            config.playbackRate = cleanRate;
            saveConfig();
        }
        syncSettingsPanelUI();

        if (!opts.silent) {
            showOSD(`${cleanRate}x`, 'gauge', {
                player: preferredPlayer,
                accentColor: cleanRate === 1 ? '#f1f1f1' : '#60a5fa'
            });
        }
    }

    function applyRememberedSpeedIfNeeded() {
        if (!config.rememberSpeed) return;
        const mode = getPageMode();
        if (mode !== 'yt-watch') return;

        const video = getActiveVideo();
        if (!video) return;

        const speedKey = `${location.href}|${video.currentSrc || ''}`;
        if (lastAppliedSpeedKey === speedKey && Math.abs(video.playbackRate - config.playbackRate) < 0.01) {
            return;
        }
        lastAppliedSpeedKey = speedKey;

        if (Math.abs(video.playbackRate - config.playbackRate) >= 0.01) {
            setPlaybackRate(config.playbackRate, null, { persist: false, silent: true });
        }
    }

    function formatTimestampForFile(secFloat) {
        const total = Math.max(0, Math.floor(secFloat || 0));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const pad = (n) => String(n).padStart(2, '0');
        return h > 0 ? `${h}h${pad(m)}m${pad(s)}s` : `${pad(m)}m${pad(s)}s`;
    }

    function getCleanVideoTitle() {
        const selectors = [
            'ytd-watch-metadata h1 yt-formatted-string',
            '#title h1 yt-formatted-string',
            'ytd-reel-video-renderer[is-active] h2',
            'yt-shorts-video-title-view-model'
        ];
        let raw = '';
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el && el.textContent && el.textContent.trim()) {
                raw = el.textContent.trim();
                break;
            }
        }
        if (!raw) {
            raw = (document.title || 'youtube-frame')
                .replace(/^\(\d+\)\s*/, '')
                .replace(/\s*-\s*YouTube\s*$/i, '')
                .trim();
        }
        const sanitized = raw
            .replace(/[\\/:*?"<>|]+/g, '')
            .replace(/\s+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 60);
        return sanitized || 'yt-frame';
    }

    function triggerBlobDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    function takeScreenshot(preferredPlayer = null) {
        const video = getActiveVideo(preferredPlayer);
        if (!video || !video.videoWidth || !video.videoHeight) return;

        try {
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const timeLabel = formatTimestampForFile(video.currentTime);
            const filename = `${getCleanVideoTitle()}_${timeLabel}.png`;
            const mode = config.screenshotMode;

            canvas.toBlob(async (blob) => {
                if (!blob) {
                    showToast('Failed to capture video frame', 'camera', '#f87171');
                    return;
                }

                let copied = false;
                if (mode === 'copy' || mode === 'both') {
                    try {
                        if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
                            await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
                            copied = true;
                        }
                    } catch {
                        copied = false;
                    }
                }

                if (mode === 'download' || mode === 'both' || (mode === 'copy' && !copied)) {
                    triggerBlobDownload(blob, filename);
                }

                if (mode === 'both' && copied) {
                    showToast(`Saved & copied frame (${timeLabel})`, 'camera', '#60a5fa');
                } else if (mode === 'copy' && copied) {
                    showToast(`Copied frame to Clipboard (${timeLabel})`, 'camera', '#4ade80');
                } else if (mode === 'copy' && !copied) {
                    showToast(`Clipboard unavailable, downloaded (${timeLabel})`, 'camera', '#facc15');
                } else {
                    showToast(`Saved frame (${timeLabel})`, 'camera', '#60a5fa');
                }
            }, 'image/png');
        } catch {
            showToast('Failed to capture video frame', 'camera', '#f87171');
        }
    }

    // ==================== NATIVE YOUTUBE PLAYER, POPUP & OSD STYLES ====================
    function injectStyles() {
        if (document.getElementById('zeno-qol-styles')) return;
        const style = document.createElement('style');
        style.id = 'zeno-qol-styles';
        style.textContent = `
            /* --- HIDE YOUTUBE SHORTS BOTTOM OVERLAY --- */
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer #metapanel,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer .metadata-container,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer .overlay-metadata,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer ytd-reel-player-header-renderer,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer reel-player-header-renderer,
            html.zeno-hide-bottom yt-reel-metapanel-view-model,
            html.zeno-hide-bottom yt-reel-channel-bar-view-model,
            html.zeno-hide-bottom yt-shorts-video-title-view-model,
            html.zeno-hide-bottom yt-shorts-suggested-action-view-model,
            html.zeno-hide-bottom ytd-suggested-action-renderer,
            html.zeno-hide-bottom .suggested-action,
            html.zeno-hide-bottom reel-multi-format-link-view-model,
            html.zeno-hide-bottom ytd-reel-video-renderer .ytp-gradient-bottom,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer #scrim,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer .scrim,
            html.zeno-hide-bottom ytd-reel-player-overlay-renderer .reel-player-overlay-scrim {
                opacity: 0 !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }

            /* --- HIDE FACEBOOK REELS BOTTOM OVERLAY --- */
            html.zeno-hide-bottom [data-zeno-fb-bottom="true"] {
                opacity: 0 !important;
                visibility: hidden !important;
                pointer-events: none !important;
            }

            /* --- NATIVE BUTTON INSIDE YOUTUBE PLAYER CONTROLS (.ytp-right-controls) --- */
            .ytp-chrome-controls .ytp-button.zeno-ytp-btn {
                position: relative !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                vertical-align: top !important;
                padding: 0 !important;
                color: #ffffff !important;
                opacity: 0.92;
                transition: opacity 0.12s ease !important;
                overflow: visible !important;
                box-sizing: border-box !important;
            }
            .ytp-chrome-controls .ytp-button.zeno-ytp-btn:hover,
            .ytp-chrome-controls .ytp-button.zeno-ytp-btn.zeno-open {
                opacity: 1 !important;
            }
            .zeno-ytp-icon-wrap {
                position: relative;
                width: 24px;
                height: 24px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                pointer-events: none;
            }
            .zeno-ytp-btn svg.zeno-ytp-svg {
                width: 20px !important;
                height: 20px !important;
                margin: 0 !important;
                padding: 0 !important;
                display: block !important;
                pointer-events: none !important;
                filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.5));
                transition: transform 0.18s cubic-bezier(0.2, 0, 0, 1);
            }
            .zeno-ytp-btn.zeno-open svg.zeno-ytp-svg {
                transform: scale(1.06);
            }
            .zeno-ytp-dot {
                position: absolute;
                top: 0px;
                left: 0px;
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: #4ade80;
                box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 6px rgba(74, 222, 128, 0.65);
                transition: background 0.16s ease, box-shadow 0.16s ease;
                pointer-events: none;
            }
            .zeno-ytp-btn.zeno-open .zeno-ytp-dot {
                background: #facc15;
                box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 6px rgba(250, 204, 21, 0.7);
            }
            .zeno-ytp-btn.zeno-looping .zeno-ytp-dot {
                background: #c084fc;
                box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 7px rgba(192, 132, 252, 0.85);
            }
            .zeno-ytp-btn.zeno-paused-comments .zeno-ytp-dot {
                background: #facc15;
                box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 6px rgba(250, 204, 21, 0.7);
            }
            .zeno-ytp-btn.zeno-dot-muted .zeno-ytp-dot {
                background: rgba(255, 255, 255, 0.45);
                box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85);
            }
            @keyframes zenoHeartPulse {
                0%, 100% {
                    transform: scale(1);
                    box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 6px rgba(244, 63, 94, 0.85);
                }
                50% {
                    transform: scale(1.22);
                    box-shadow: 0 0 0 1.5px rgba(15, 15, 15, 0.85), 0 0 10px rgba(251, 113, 133, 1);
                }
            }
            .zeno-ytp-btn.zeno-heart-active .zeno-ytp-dot {
                background: #fb7185;
                animation: zenoHeartPulse 1.1s ease-in-out infinite;
            }
            .zeno-ytp-badge {
                position: absolute;
                top: -2px;
                right: -6px;
                font-family: Roboto, Arial, sans-serif;
                font-size: 7.5px;
                font-weight: 700;
                letter-spacing: 0.2px;
                line-height: 1;
                padding: 1.5px 3px;
                border-radius: 3px;
                background: rgba(255, 255, 255, 0.22);
                color: #ffffff;
                text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);
                pointer-events: none;
                white-space: nowrap;
            }
            .html5-video-player.ytp-small-mode .zeno-ytp-badge,
            .zeno-ytp-btn.zeno-compact .zeno-ytp-badge {
                display: none !important;
            }
            .html5-video-player.ytp-big-mode .zeno-ytp-btn svg.zeno-ytp-svg {
                width: 23px !important;
                height: 23px !important;
            }
            .html5-video-player.ytp-big-mode .zeno-ytp-icon-wrap {
                width: 26px;
                height: 26px;
            }

            /* Native YouTube-style floating tooltip (mounted outside pill to avoid clipping) */
            #zeno-ytp-floating-tooltip {
                position: fixed;
                background: rgba(28, 28, 28, 0.92);
                color: #eeeeee;
                font-family: Roboto, Arial, sans-serif;
                font-size: 12px;
                font-weight: 500;
                line-height: 1.25;
                padding: 5px 9px;
                border-radius: 4px;
                white-space: nowrap;
                pointer-events: none;
                opacity: 0;
                transform: translateY(3px);
                transition: opacity 0.12s ease, transform 0.12s ease;
                box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
                z-index: 2147483647;
            }
            #zeno-ytp-floating-tooltip.visible {
                opacity: 1;
                transform: translateY(0);
            }

            /* --- NATIVE YOUTUBE SHORTS ACTION BUTTON (#actions rail) --- */
            .zeno-shorts-action-item {
                display: flex;
                flex-direction: column;
                align-items: center;
                margin-top: 12px;
                margin-bottom: 4px;
                user-select: none;
            }
            .zeno-shorts-circle-btn {
                position: relative;
                width: 48px;
                height: 48px;
                border-radius: 50%;
                border: none;
                outline: none;
                cursor: pointer;
                background: var(--yt-spec-additive-background, rgba(255, 255, 255, 0.1));
                color: var(--yt-spec-text-primary, #ffffff);
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background 0.16s ease, transform 0.12s ease;
                padding: 0;
            }
            .zeno-shorts-circle-btn:hover {
                background: var(--yt-spec-button-chip-background-hover, rgba(255, 255, 255, 0.2));
            }
            .zeno-shorts-circle-btn:active {
                transform: scale(0.94);
            }
            .zeno-shorts-circle-btn.zeno-open {
                background: rgba(255, 255, 255, 0.24);
            }
            .zeno-shorts-circle-btn .zeno-shorts-dot {
                position: absolute;
                top: 9px;
                right: 9px;
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #4ade80;
                box-shadow: 0 0 0 2px rgba(15, 15, 15, 0.75);
            }
            .zeno-shorts-circle-btn.zeno-looping .zeno-shorts-dot {
                background: #c084fc;
                box-shadow: 0 0 0 2px rgba(15, 15, 15, 0.75), 0 0 8px rgba(192, 132, 252, 0.85);
            }
            .zeno-shorts-circle-btn.zeno-paused-comments .zeno-shorts-dot {
                background: #facc15;
                box-shadow: 0 0 0 2px rgba(15, 15, 15, 0.75), 0 0 7px rgba(250, 204, 21, 0.75);
            }
            .zeno-shorts-circle-btn.zeno-dot-muted .zeno-shorts-dot {
                background: rgba(255, 255, 255, 0.35);
            }
            .zeno-shorts-action-label {
                margin-top: 4px;
                font-family: Roboto, Arial, sans-serif;
                font-size: 12px;
                font-weight: 500;
                line-height: 16px;
                color: var(--yt-spec-text-primary, #ffffff);
                text-align: center;
            }

            /* --- COMPACT FALLBACK TRIGGER (FB REELS & SHORTS FALLBACK) --- */
            #zeno-fallback-trigger {
                position: fixed;
                right: 18px;
                bottom: 18px;
                z-index: 2147483645;
                height: 40px;
                padding: 0 12px;
                border-radius: 999px;
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: rgba(20, 20, 22, 0.82);
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                color: #f1f1f1;
                font-family: Roboto, system-ui, -apple-system, sans-serif;
                font-size: 12.5px;
                font-weight: 500;
                display: none;
                align-items: center;
                gap: 7px;
                cursor: pointer;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
                opacity: 0.68;
                transition: opacity 0.16s ease, background 0.16s ease, transform 0.12s ease;
                user-select: none;
            }
            #zeno-fallback-trigger.visible {
                display: inline-flex;
            }
            #zeno-fallback-trigger:hover,
            #zeno-fallback-trigger.zeno-open {
                opacity: 1;
                background: rgba(28, 28, 30, 0.94);
            }
            #zeno-fallback-trigger .zeno-fb-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #4ade80;
                box-shadow: 0 0 6px rgba(74, 222, 128, 0.6);
            }
            #zeno-fallback-trigger.zeno-looping .zeno-fb-dot {
                background: #c084fc;
                box-shadow: 0 0 8px rgba(192, 132, 252, 0.85);
            }
            #zeno-fallback-trigger.zeno-paused-comments .zeno-fb-dot {
                background: #facc15;
                box-shadow: 0 0 7px rgba(250, 204, 21, 0.75);
            }
            #zeno-fallback-trigger.zeno-dot-muted .zeno-fb-dot {
                background: rgba(255, 255, 255, 0.35);
                box-shadow: none;
            }

            /* --- NATIVE YOUTUBE POPUP MENU (.ytp-popup style) --- */
            @keyframes zenoPopIn {
                from {
                    opacity: 0;
                    transform: translateY(6px) scale(0.98);
                }
                to {
                    opacity: 1;
                    transform: translateY(0) scale(1);
                }
            }
            #zeno-settings-panel {
                position: fixed;
                z-index: 2147483647;
                width: 294px;
                max-height: min(520px, calc(100vh - 24px));
                display: none;
                flex-direction: column;
                padding: 8px 0 6px;
                background: rgba(28, 28, 28, 0.93);
                backdrop-filter: blur(18px) saturate(160%);
                -webkit-backdrop-filter: blur(18px) saturate(160%);
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 12px;
                box-shadow: 0 8px 32px rgba(0, 0, 0, 0.62);
                font-family: Roboto, Arial, system-ui, -apple-system, sans-serif;
                color: #f1f1f1;
                user-select: none;
                box-sizing: border-box;
                overflow: hidden;
            }
            #zeno-settings-panel.open {
                display: flex;
                animation: zenoPopIn 0.14s cubic-bezier(0.2, 0, 0, 1) forwards;
            }
            .zeno-panel-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                padding: 4px 12px 9px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                flex-shrink: 0;
            }
            .zeno-panel-title {
                font-size: 13px;
                font-weight: 500;
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                white-space: nowrap;
            }
            .zeno-tab-group {
                display: inline-flex;
                align-items: center;
                background: rgba(255, 255, 255, 0.08);
                border-radius: 999px;
                padding: 2px;
                gap: 2px;
            }
            .zeno-tab-btn {
                border: none;
                background: transparent;
                color: #b5b5b5;
                font-family: inherit;
                font-size: 11px;
                font-weight: 500;
                padding: 3px 9px;
                border-radius: 999px;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease;
                white-space: nowrap;
            }
            .zeno-tab-btn:hover {
                color: #ffffff;
            }
            .zeno-tab-btn.active {
                background: #f1f1f1;
                color: #0f0f0f;
                font-weight: 600;
            }
            .zeno-reset-btn {
                border: none;
                background: transparent;
                color: #aaaaaa;
                border-radius: 999px;
                width: 26px;
                height: 26px;
                padding: 0;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background 0.14s ease, color 0.14s ease;
                flex-shrink: 0;
            }
            .zeno-reset-btn:hover {
                background: rgba(255, 255, 255, 0.14);
                color: #ffffff;
            }

            .zeno-panel-scroll {
                overflow-y: auto;
                overscroll-behavior: contain;
                scrollbar-width: thin;
                scrollbar-color: rgba(255, 255, 255, 0.22) transparent;
            }
            .zeno-panel-scroll::-webkit-scrollbar {
                width: 5px;
            }
            .zeno-panel-scroll::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.22);
                border-radius: 999px;
            }
            .zeno-tab-pane {
                display: none;
            }
            .zeno-tab-pane.active {
                display: block;
            }

            /* Quick Actions Row */
            .zeno-quick-actions {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 6px;
                padding: 10px 12px 8px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            }
            .zeno-quick-actions.two-cols {
                grid-template-columns: 1.4fr 1fr;
            }
            .zeno-quick-actions.one-col {
                grid-template-columns: 1fr;
            }
            .zeno-quick-btn {
                border: none;
                outline: none;
                height: 32px;
                border-radius: 8px;
                background: rgba(255, 255, 255, 0.09);
                color: #f1f1f1;
                font-family: inherit;
                font-size: 12px;
                font-weight: 500;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                padding: 0 8px;
                transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
                white-space: nowrap;
            }
            .zeno-quick-btn:hover {
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
            }
            .zeno-quick-btn:active {
                background: rgba(255, 255, 255, 0.24);
            }
            .zeno-quick-btn.active-loop {
                background: rgba(192, 132, 252, 0.24);
                color: #e9d5ff;
                box-shadow: inset 0 0 0 1px rgba(192, 132, 252, 0.55);
            }
            .zeno-quick-btn.active-heart {
                background: rgba(244, 63, 94, 0.22);
                color: #fecdd3;
                box-shadow: inset 0 0 0 1px rgba(251, 113, 133, 0.55);
            }
            .zeno-heart-section {
                padding: 10px 12px 10px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            }
            .zeno-heart-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                margin-bottom: 8px;
            }
            .zeno-heart-status {
                font-size: 11px;
                font-weight: 500;
                color: #a8a8a8;
                white-space: nowrap;
            }
            .zeno-heart-status.running {
                color: #fda4af;
            }
            .zeno-heart-toggle-btn {
                width: 100%;
                margin-bottom: 8px;
            }

            /* Native YouTube Menu Toggle Row (.ytp-menuitem style) */
            .zeno-menu-section {
                padding: 4px 0;
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            }
            .zeno-menu-section:last-child {
                border-bottom: none;
            }
            .zeno-menu-row {
                width: 100%;
                border: none;
                background: transparent;
                color: #f1f1f1;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 8px 14px;
                cursor: pointer;
                font-family: inherit;
                text-align: left;
                box-sizing: border-box;
                transition: background 0.12s ease;
            }
            .zeno-menu-row:hover {
                background: rgba(255, 255, 255, 0.1);
            }
            .zeno-menu-row-left {
                display: inline-flex;
                align-items: center;
                gap: 10px;
                min-width: 0;
            }
            .zeno-menu-row-icon {
                color: #e4e4e7;
                display: inline-flex;
                align-items: center;
                flex-shrink: 0;
            }
            .zeno-menu-row-text {
                display: flex;
                flex-direction: column;
                gap: 1px;
                min-width: 0;
            }
            .zeno-menu-row-title {
                font-size: 12.5px;
                font-weight: 400;
                color: #f1f1f1;
                line-height: 1.25;
            }
            .zeno-menu-row-sub {
                font-size: 10.5px;
                color: #aaaaaa;
                line-height: 1.2;
            }

            /* Native YouTube Toggle Switch */
            .zeno-yt-switch {
                position: relative;
                width: 34px;
                height: 14px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.28);
                transition: background 0.16s ease;
                flex-shrink: 0;
            }
            .zeno-yt-switch::after {
                content: '';
                position: absolute;
                top: -3px;
                left: 0;
                width: 20px;
                height: 20px;
                border-radius: 50%;
                background: #bdbdbd;
                box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
                transition: transform 0.16s cubic-bezier(0.2, 0, 0, 1), background 0.16s ease;
            }
            .zeno-menu-row[aria-checked="true"] .zeno-yt-switch {
                background: rgba(255, 0, 51, 0.55);
            }
            .zeno-menu-row[aria-checked="true"] .zeno-yt-switch::after {
                transform: translateX(14px);
                background: #ff0033;
            }

            /* Stepper & Chip Blocks */
            .zeno-settings-body {
                padding: 10px 14px 6px;
            }
            .zeno-setting-block {
                margin-bottom: 11px;
            }
            .zeno-setting-block:last-child {
                margin-bottom: 2px;
            }
            .zeno-setting-label-row {
                display: flex;
                align-items: baseline;
                justify-content: space-between;
                margin-bottom: 6px;
            }
            .zeno-setting-label {
                font-size: 12px;
                font-weight: 500;
                color: #f1f1f1;
            }
            .zeno-setting-hint {
                font-size: 10.5px;
                color: #aaaaaa;
            }
            .zeno-stepper {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .zeno-step-btn {
                width: 28px;
                height: 28px;
                border: none;
                background: rgba(255, 255, 255, 0.1);
                color: #f1f1f1;
                border-radius: 999px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background 0.14s ease;
                padding: 0;
            }
            .zeno-step-btn:hover {
                background: rgba(255, 255, 255, 0.2);
                color: #ffffff;
            }
            .zeno-num-wrap {
                flex: 1;
                display: flex;
                align-items: center;
                background: rgba(255, 255, 255, 0.07);
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 8px;
                padding: 0 8px;
                height: 28px;
                box-sizing: border-box;
                transition: border-color 0.14s ease;
            }
            .zeno-num-wrap:focus-within {
                border-color: rgba(255, 255, 255, 0.5);
            }
            .zeno-num-input {
                width: 100%;
                border: none;
                outline: none;
                background: transparent;
                color: #ffffff;
                font-size: 12.5px;
                font-weight: 600;
                text-align: center;
                font-family: inherit;
                -moz-appearance: textfield;
            }
            .zeno-num-input::-webkit-outer-spin-button,
            .zeno-num-input::-webkit-inner-spin-button {
                -webkit-appearance: none;
                margin: 0;
            }
            .zeno-unit {
                font-size: 11px;
                color: #aaaaaa;
                margin-left: 3px;
            }
            .zeno-presets {
                display: flex;
                gap: 5px;
                margin-top: 6px;
            }
            .zeno-presets.no-top {
                margin-top: 0;
            }
            .zeno-chip {
                flex: 1;
                border: none;
                background: rgba(255, 255, 255, 0.08);
                color: #e4e4e7;
                border-radius: 8px;
                padding: 5px 2px;
                font-size: 11px;
                font-weight: 500;
                font-family: inherit;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease;
                white-space: nowrap;
            }
            .zeno-chip:hover {
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
            }
            .zeno-chip.selected {
                background: #f1f1f1;
                color: #0f0f0f;
                font-weight: 600;
            }

            .zeno-panel-footer {
                padding: 7px 12px 2px;
                border-top: 1px solid rgba(255, 255, 255, 0.08);
                margin-top: 4px;
                font-size: 10.5px;
                color: #9e9e9e;
                text-align: center;
                letter-spacing: 0.1px;
                flex-shrink: 0;
            }

            /* --- YOUTUBE-STYLE OSD PILL --- */
            #zeno-qol-osd {
                position: fixed;
                transform: translateX(-50%) scale(0.96);
                background: rgba(20, 20, 22, 0.84);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                color: #ffffff;
                border: 1px solid rgba(255, 255, 255, 0.12);
                padding: 7px 14px;
                border-radius: 999px;
                font-family: Roboto, Arial, system-ui, sans-serif;
                font-size: 14px;
                font-weight: 600;
                font-variant-numeric: tabular-nums;
                z-index: 2147483646;
                pointer-events: none;
                box-shadow: 0 4px 18px rgba(0, 0, 0, 0.45);
                display: inline-flex;
                align-items: center;
                gap: 8px;
                opacity: 0;
                transition: opacity 0.14s ease, transform 0.14s ease;
            }
            #zeno-qol-osd.visible {
                opacity: 1;
                transform: translateX(-50%) scale(1);
            }
            .zeno-osd-icon {
                display: inline-flex;
                align-items: center;
            }
            .zeno-osd-bar {
                width: 58px;
                height: 4px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.24);
                overflow: hidden;
                display: inline-block;
            }
            .zeno-osd-bar-fill {
                height: 100%;
                display: block;
                background: #ffffff;
                border-radius: 999px;
                transition: width 0.08s linear;
            }

            /* --- YOUTUBE-STYLE TOAST NOTIFICATION --- */
            #zeno-qol-toast {
                position: fixed;
                top: 24px;
                left: 50%;
                transform: translateX(-50%);
                background: rgba(28, 28, 28, 0.92);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                color: #f1f1f1;
                border: 1px solid rgba(255, 255, 255, 0.12);
                padding: 8px 14px;
                border-radius: 999px;
                font-size: 13px;
                font-weight: 500;
                z-index: 2147483647;
                transition: opacity 0.2s ease;
                pointer-events: none;
                font-family: Roboto, Arial, system-ui, sans-serif;
                box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
                display: inline-flex;
                align-items: center;
                gap: 8px;
                opacity: 0;
            }
            #zeno-qol-toast .zeno-toast-icon {
                display: inline-flex;
                align-items: center;
            }
        `;
        document.head.appendChild(style);
    }

    function showToast(msg, iconName = 'check', accentColor = '#4ade80') {
        const root = getOverlayRoot();
        let toast = document.getElementById('zeno-qol-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'zeno-qol-toast';
        }
        if (toast.parentElement !== root) {
            root.appendChild(toast);
        }
        clearNode(toast);

        const iconWrap = document.createElement('span');
        iconWrap.className = 'zeno-toast-icon';
        iconWrap.style.color = accentColor;
        iconWrap.appendChild(createSvg(iconName, 14));

        const textSpan = document.createElement('span');
        textSpan.textContent = msg;

        toast.appendChild(iconWrap);
        toast.appendChild(textSpan);
        toast.style.opacity = '1';

        clearTimeout(toast.hideTimer);
        toast.hideTimer = setTimeout(() => { toast.style.opacity = '0'; }, 1800);
    }

    // ==================== HIDE FACEBOOK REELS BOTTOM OVERLAY ====================
    function tagFacebookBottomOverlays() {
        if (getShortPlatform() !== 'fb' || !config.hideBottomUI) return;

        const activeVideo = getActiveVideo();
        if (!activeVideo) return;
        const vRect = activeVideo.getBoundingClientRect();

        let stage = activeVideo.parentElement;
        for (let i = 0; i < 12 && stage && stage !== document.body; i++) {
            const parent = stage.parentElement;
            if (!parent || parent === document.body) break;
            if (parent.querySelector('[contenteditable="true"]')) break;
            stage = parent;
        }
        if (!stage) return;

        const candidates = stage.querySelectorAll('a, [role="button"], span, div');
        const bottomThresholdTop = vRect.top + vRect.height * 0.58;

        for (const el of candidates) {
            if (el.dataset.zenoFbBottom === 'true') continue;
            if (
                el.closest('#zeno-fallback-trigger') ||
                el.closest('#zeno-settings-panel') ||
                el.contains(activeVideo) ||
                el === activeVideo
            ) continue;

            const rect = el.getBoundingClientRect();
            if (rect.width < 20 || rect.height < 12) continue;

            const inBottomZone =
                rect.top >= bottomThresholdTop &&
                rect.bottom <= vRect.bottom + 35 &&
                rect.left >= vRect.left - 35 &&
                rect.right <= vRect.right + 35 &&
                rect.height <= vRect.height * 0.42;

            if (!inBottomZone) continue;

            const hasContent =
                el.tagName === 'A' ||
                el.getAttribute('role') === 'button' ||
                (el.childElementCount === 0 && el.textContent.trim().length > 0) ||
                window.getComputedStyle(el).backgroundImage.includes('gradient');

            if (!hasContent) continue;

            let target = el;
            while (target.parentElement && target.parentElement !== stage) {
                const p = target.parentElement;
                if (p.contains(activeVideo)) break;
                const pRect = p.getBoundingClientRect();
                const parentStillInBottom =
                    pRect.top >= bottomThresholdTop - 25 &&
                    pRect.bottom <= vRect.bottom + 35 &&
                    pRect.left >= vRect.left - 40 &&
                    pRect.right <= vRect.right + 40 &&
                    pRect.height <= vRect.height * 0.45;

                if (parentStillInBottom) target = p;
                else break;
            }
            target.dataset.zenoFbBottom = 'true';
        }
    }

    // ==================== NATIVE YOUTUBE PLAYER BUTTON INTEGRATION ====================
    function findRightControlsInsertionPoint(player) {
        const rightControls = player.querySelector('.ytp-right-controls');
        if (!rightControls) return null;

        const anchorSelectors = [
            '.ytp-subtitles-button',
            '.ytp-settings-button',
            '.ytp-overflow-button',
            '.ytp-size-button',
            '.ytp-fullscreen-button'
        ];
        for (const sel of anchorSelectors) {
            const anchor = rightControls.querySelector(sel);
            if (anchor && anchor.parentElement) {
                return { parent: anchor.parentElement, before: anchor };
            }
        }

        const leftSub = rightControls.querySelector('.ytp-right-controls-left');
        if (leftSub) return { parent: leftSub, before: leftSub.firstChild };
        return { parent: rightControls, before: rightControls.firstChild };
    }

    function closeNativeYouTubeSettingsIfOpen(player) {
        if (!player) return;
        const ytMenu = player.querySelector('.ytp-settings-menu');
        const ytBtn = player.querySelector('.ytp-settings-button');
        if (ytMenu && ytBtn && ytMenu.style.display !== 'none' && ytMenu.offsetHeight > 0) {
            ytBtn.click();
        }
    }

    function showFloatingTooltip(anchorEl, text) {
        if (isSettingsOpen) return;
        const root = getOverlayRoot();
        let tip = document.getElementById('zeno-ytp-floating-tooltip');
        if (!tip) {
            tip = document.createElement('div');
            tip.id = 'zeno-ytp-floating-tooltip';
        }
        if (tip.parentElement !== root) root.appendChild(tip);
        tip.textContent = text;
        tip.classList.add('visible');

        const rect = anchorEl.getBoundingClientRect();
        const tipW = tip.offsetWidth || 120;
        const tipH = tip.offsetHeight || 26;
        const left = Math.min(
            Math.max(8, rect.left + rect.width / 2 - tipW / 2),
            window.innerWidth - tipW - 8
        );
        const top = Math.max(8, rect.top - tipH - 10);
        tip.style.left = `${Math.round(left)}px`;
        tip.style.top = `${Math.round(top)}px`;
    }

    function hideFloatingTooltip() {
        const tip = document.getElementById('zeno-ytp-floating-tooltip');
        if (tip) tip.classList.remove('visible');
    }

    function getButtonTooltipText() {
        const mode = getPageMode();
        const isShortMode = mode === 'yt-shorts' || mode === 'fb-reels';
        if (isShortMode) {
            if (loopCurrentShort) return 'Zenith Player (Looping clip • Hold to stop)';
            if (config.autoScroll && isReadingComments()) return 'Zenith Player (Paused: comments open • Hold to loop)';
            return `Zenith Player (Auto Scroll: ${config.autoScroll ? 'ON' : 'OFF'} • Hold to loop)`;
        }
        if (isAutoHeartRunning) {
            return `Zenith Player (Auto Heart ON: ${autoHeartCount} • Alt+H)`;
        }
        if (hasLiveChatReactionContext()) {
            return `Zenith Player (OP ${config.opEdSkipSec}s • Live Heart: Alt+H)`;
        }
        return `Zenith Player (OP ${config.opEdSkipSec}s • ${config.playbackRate}x)`;
    }

    function bindLongPressLoop(btn, onNormalClick) {
        let pressTimer = null;
        let longPressed = false;

        btn.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            longPressed = false;
            if (!getShortPlatform()) return;
            clearTimeout(pressTimer);
            pressTimer = setTimeout(() => {
                longPressed = true;
                hideFloatingTooltip();
                toggleLoopCurrentShort();
            }, 450);
        });

        const cancelPress = () => {
            clearTimeout(pressTimer);
            pressTimer = null;
        };

        btn.addEventListener('pointerup', cancelPress);
        btn.addEventListener('pointerleave', cancelPress);
        btn.addEventListener('pointercancel', cancelPress);
        btn.addEventListener('mousedown', (e) => e.stopPropagation());
        btn.addEventListener('dblclick', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            cancelPress();
            if (longPressed) {
                longPressed = false;
                return;
            }
            hideFloatingTooltip();
            onNormalClick();
        });
    }

    function createYouTubePlayerButton(player) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ytp-button zeno-ytp-btn';
        btn.setAttribute('aria-label', 'YouTube Zenith Player');
        btn.setAttribute('aria-haspopup', 'true');
        btn.setAttribute('aria-expanded', 'false');

        const iconWrap = document.createElement('span');
        iconWrap.className = 'zeno-ytp-icon-wrap';

        const svg = createSvg('qol', 20, 2);
        svg.classList.add('zeno-ytp-svg');

        const dot = document.createElement('span');
        dot.className = 'zeno-ytp-dot';

        const badge = document.createElement('span');
        badge.className = 'zeno-ytp-badge';
        badge.textContent = 'ZEN';

        iconWrap.appendChild(svg);
        iconWrap.appendChild(dot);
        iconWrap.appendChild(badge);
        btn.appendChild(iconWrap);

        btn.addEventListener('mouseenter', () => showFloatingTooltip(btn, getButtonTooltipText()));
        btn.addEventListener('mouseleave', hideFloatingTooltip);
        btn.addEventListener('blur', hideFloatingTooltip);

        bindLongPressLoop(btn, () => {
            const isSame = isSettingsOpen && activeTriggerEl === btn;
            if (isSame) {
                setSettingsOpen(false);
            } else {
                closeNativeYouTubeSettingsIfOpen(player);
                setSettingsOpen(true, btn, player);
            }
        });

        return btn;
    }

    function ensureYouTubePlayerButtons() {
        if (!isYouTube()) return;
        const players = document.querySelectorAll('.html5-video-player');
        for (const player of players) {
            let btn = player.querySelector('.zeno-ytp-btn');
            if (!btn) {
                const target = findRightControlsInsertionPoint(player);
                if (!target) continue;
                btn = createYouTubePlayerButton(player);
                target.parent.insertBefore(btn, target.before);
            }
            const rect = player.getBoundingClientRect();
            btn.classList.toggle('zeno-compact', rect.width > 0 && rect.width < 520);
        }
    }

    function hasVisibleYouTubeShortsControlButton() {
        const shortsPlayer = document.querySelector('#shorts-player');
        if (!shortsPlayer) return false;
        const btn = shortsPlayer.querySelector('.zeno-ytp-btn');
        return isElementVisible(btn);
    }

    function findVisibleShortsActionRail(activeReel) {
        const railSelectors = [
            '#actions',
            'reel-action-bar-view-model',
            '.action-container',
            'ytd-reel-player-header-supported-actions-renderer',
            '#button-bar'
        ];
        const roots = [activeReel, document.querySelector('ytd-shorts'), document].filter(Boolean);
        for (const root of roots) {
            for (const sel of railSelectors) {
                const candidates = root.querySelectorAll(sel);
                for (const el of candidates) {
                    if (!isElementVisible(el)) continue;
                    // Avoid matching the horizontal top player controls or comments header
                    if (el.closest('ytd-engagement-panel-section-list-renderer')) continue;
                    const r = el.getBoundingClientRect();
                    if (r.height > r.width && r.height > 120) {
                        return el;
                    }
                }
            }
        }
        return null;
    }

    function ensureYouTubeShortsActionButton() {
        if (getShortPlatform() !== 'yt') return false;
        if (hasVisibleYouTubeShortsControlButton()) return true;

        const activeReel =
            document.querySelector('ytd-reel-video-renderer[is-active]') ||
            document.querySelector('ytd-reel-video-renderer');
        const actionsRail = findVisibleShortsActionRail(activeReel);
        if (!actionsRail) return false;

        if (!actionsRail.querySelector('.zeno-shorts-action-item')) {
            const item = document.createElement('div');
            item.className = 'zeno-shorts-action-item';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'zeno-shorts-circle-btn';
            btn.setAttribute('aria-label', 'YouTube Zenith Player');
            btn.setAttribute('aria-haspopup', 'true');
            btn.setAttribute('aria-expanded', 'false');

            btn.appendChild(createSvg('qol', 22, 2));

            const dot = document.createElement('span');
            dot.className = 'zeno-shorts-dot';
            btn.appendChild(dot);

            btn.addEventListener('mouseenter', () => showFloatingTooltip(btn, getButtonTooltipText()));
            btn.addEventListener('mouseleave', hideFloatingTooltip);
            btn.addEventListener('blur', hideFloatingTooltip);

            bindLongPressLoop(btn, () => {
                const isSame = isSettingsOpen && activeTriggerEl === btn;
                setSettingsOpen(!isSame, isSame ? null : btn, activeReel || actionsRail);
            });

            const label = document.createElement('span');
            label.className = 'zeno-shorts-action-label';
            label.textContent = 'Zenith';

            item.appendChild(btn);
            item.appendChild(label);
            actionsRail.appendChild(item);
        }
        return true;
    }

    function ensureFallbackTrigger() {
        let btn = document.getElementById('zeno-fallback-trigger');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'zeno-fallback-trigger';
            btn.type = 'button';
            btn.setAttribute('aria-label', 'Zenith Player');

            const dot = document.createElement('span');
            dot.className = 'zeno-fb-dot';

            const label = document.createElement('span');
            label.textContent = 'Zenith';

            btn.appendChild(dot);
            btn.appendChild(createSvg('qol', 15, 2));
            btn.appendChild(label);

            btn.addEventListener('mouseenter', () => showFloatingTooltip(btn, getButtonTooltipText()));
            btn.addEventListener('mouseleave', hideFloatingTooltip);
            btn.addEventListener('blur', hideFloatingTooltip);

            bindLongPressLoop(btn, () => {
                const isSame = isSettingsOpen && activeTriggerEl === btn;
                setSettingsOpen(!isSame, isSame ? null : btn, null);
            });

            document.body.appendChild(btn);
        }
        return btn;
    }

    // ==================== NATIVE YOUTUBE POPUP SETTINGS PANEL ====================
    function positionSettingsPanel() {
        const panel = document.getElementById('zeno-settings-panel');
        if (!panel || !isSettingsOpen || !activeTriggerEl || !activeTriggerEl.isConnected) return;

        const root = getOverlayRoot();
        if (panel.parentElement !== root) {
            root.appendChild(panel);
        }

        const tRect = activeTriggerEl.getBoundingClientRect();
        const pWidth = panel.offsetWidth || 294;
        const pHeight = panel.offsetHeight || 300;
        const margin = 10;

        const isShortsSideRail = activeTriggerEl.classList.contains('zeno-shorts-circle-btn');
        let left;
        let top;

        if (isShortsSideRail) {
            left = tRect.left - pWidth - 12;
            if (left < margin) left = Math.min(window.innerWidth - pWidth - margin, tRect.right + 12);
            top = Math.min(Math.max(margin, tRect.bottom - pHeight), window.innerHeight - pHeight - margin);
        } else {
            left = tRect.right - pWidth;
            left = Math.min(Math.max(margin, left), window.innerWidth - pWidth - margin);

            const spaceAbove = tRect.top - margin;
            if (spaceAbove >= pHeight + 10) {
                top = tRect.top - pHeight - 12;
            } else {
                top = Math.min(tRect.bottom + 10, window.innerHeight - pHeight - margin);
                top = Math.max(margin, top);
            }
        }

        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
    }

    function clearOpenButtonHighlights() {
        document.querySelectorAll('.zeno-ytp-btn.zeno-open, .zeno-shorts-circle-btn.zeno-open, #zeno-fallback-trigger.zeno-open').forEach((el) => {
            el.classList.remove('zeno-open');
            el.setAttribute('aria-expanded', 'false');
        });
    }

    function setActiveTab(tab) {
        activeTab = tab === 'options' ? 'options' : 'quick';
        document.querySelectorAll('#zeno-settings-panel .zeno-tab-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.tab === activeTab);
        });
        document.querySelectorAll('#zeno-settings-panel .zeno-tab-pane').forEach((p) => {
            p.classList.toggle('active', p.dataset.pane === activeTab);
        });
        if (isSettingsOpen) positionSettingsPanel();
    }

    function setSettingsOpen(open, triggerEl = null, playerEl = null) {
        const panel = document.getElementById('zeno-settings-panel');
        clearOpenButtonHighlights();

        isSettingsOpen = Boolean(open);
        activeTriggerEl = open ? triggerEl : null;
        activePlayerEl = open ? playerEl : null;

        if (open && activeTriggerEl) {
            activeTriggerEl.classList.add('zeno-open');
            activeTriggerEl.setAttribute('aria-expanded', 'true');
        }

        if (panel) {
            panel.classList.toggle('open', isSettingsOpen);
            if (isSettingsOpen) {
                syncSettingsPanelUI();
                positionSettingsPanel();
            }
        }
    }

    function updateOpEdSkip(val) {
        config.opEdSkipSec = Math.round(clamp(val, 5, 300, defaultConfig.opEdSkipSec));
        saveConfig();
        syncSettingsPanelUI();
        applyUIState();
    }

    function updateManualLock(val) {
        config.manualLockSec = round1(clamp(val, 0.5, 10, defaultConfig.manualLockSec));
        saveConfig();
        syncSettingsPanelUI();
    }

    function updateAutoHeartDelay(val) {
        config.autoHeartDelayMs = Math.round(clamp(val, 100, 5000, defaultConfig.autoHeartDelayMs));
        saveConfig();
        syncSettingsPanelUI();
    }

    // ==================== LIVE CHAT AUTO HEART ENGINE ====================
    function getLiveChatDocument() {
        const iframe = document.querySelector('iframe#chatframe');
        if (iframe) {
            try {
                if (iframe.contentDocument && iframe.contentDocument.body) {
                    return iframe.contentDocument;
                }
            } catch { }
        }
        return document;
    }

    function isReactionButtonUsable(btn) {
        if (!btn || !btn.isConnected) return false;
        if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
        const r = btn.getBoundingClientRect();
        return r.width > 4 && r.height > 4;
    }

    function isHeartLikeElement(el) {
        if (!el) return false;
        const label = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`.toLowerCase();
        if (label.includes('heart') || label.includes('❤') || label.includes('♥') || label.includes('love') || label.includes('thả tim') || /\btim\b/.test(label)) {
            return true;
        }
        const img = el.tagName === 'IMG' ? el : el.querySelector && el.querySelector('img');
        if (img) {
            const alt = `${img.getAttribute('alt') || ''}`.toLowerCase();
            const src = `${img.getAttribute('src') || ''}`;
            if (alt.includes('❤') || alt.includes('♥') || alt.includes('heart') || alt.includes('send ❤') || src.includes('2764')) {
                return true;
            }
        }
        return false;
    }

    function getLiveChatHeartButton() {
        const chatDoc = getLiveChatDocument();

        // 1. Direct reaction button view-model (prefer heart when multiple reaction buttons exist)
        const directButtons = Array.from(
            chatDoc.querySelectorAll('yt-reaction-control-panel-button-view-model button')
        ).filter(isReactionButtonUsable);
        const directHeart = directButtons.find(isHeartLikeElement);
        if (directHeart) return { btn: directHeart, doc: chatDoc };
        if (directButtons.length > 0) return { btn: directButtons[0], doc: chatDoc };

        // 2. Heart image match inside reaction panel
        const imgs = chatDoc.querySelectorAll(
            'img[alt*="Send ❤"], img[alt*="❤"], img[alt*="heart" i], img[src*="2764"]'
        );
        for (const img of imgs) {
            const btn = img.closest('button, [role="button"]');
            if (isReactionButtonUsable(btn)) {
                return { btn, doc: chatDoc };
            }
        }

        // 3. Modern overlay & legacy reaction panel fallback
        const fallbackButtons = Array.from(
            chatDoc.querySelectorAll(
                'yt-reaction-control-panel-overlay-view-model button, #reaction-control-panel-overlay button, yt-reaction-control-panel-view-model button, #reaction-control-panel button'
            )
        ).filter(isReactionButtonUsable);
        const fallbackHeart = fallbackButtons.find(isHeartLikeElement);
        if (fallbackHeart) return { btn: fallbackHeart, doc: chatDoc };
        if (fallbackButtons.length > 0) return { btn: fallbackButtons[0], doc: chatDoc };

        return null;
    }

    function hasLiveChatReactionContext() {
        if (!isYouTube()) return false;
        const path = window.location.pathname;
        if (path.startsWith('/live_chat')) return true;
        if (path.startsWith('/live')) return true;
        if (document.querySelector('iframe#chatframe, ytd-live-chat-frame')) return true;
        return Boolean(getLiveChatHeartButton());
    }

    function updateAutoHeartStatusUI() {
        const statusEl = document.getElementById('zeno-heart-status');
        const toggleBtn = document.getElementById('zeno-btn-auto-heart');
        const toggleText = document.getElementById('zeno-heart-btn-text');

        if (statusEl) {
            statusEl.classList.toggle('running', isAutoHeartRunning);
            if (isAutoHeartRunning) {
                statusEl.textContent = `Running • ${autoHeartCount}`;
            } else if (autoHeartCount > 0) {
                statusEl.textContent = `Stopped • ${autoHeartCount}`;
            } else {
                statusEl.textContent = getLiveChatHeartButton() ? 'Ready' : 'No panel';
            }
        }
        if (toggleBtn) {
            toggleBtn.classList.toggle('active-heart', isAutoHeartRunning);
        }
        if (toggleText) {
            toggleText.textContent = isAutoHeartRunning ? 'Stop Auto Heart (Alt+H)' : 'Start Auto Heart (Alt+H)';
        }
    }

    function dispatchHeartClick(btn, chatDoc) {
        const view = chatDoc.defaultView || window;
        const rect = btn.getBoundingClientRect();
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top + rect.height / 2;

        const baseOpts = {
            bubbles: true,
            cancelable: true,
            composed: true,
            view,
            clientX,
            clientY
        };
        const pointerOpts = Object.assign({}, baseOpts, {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true
        });
        const PointerCtor = typeof view.PointerEvent === 'function' ? view.PointerEvent : null;
        const MouseCtor = typeof view.MouseEvent === 'function' ? view.MouseEvent : MouseEvent;

        if (PointerCtor) {
            btn.dispatchEvent(new PointerCtor('pointerdown', Object.assign({}, pointerOpts, { button: 0, buttons: 1 })));
        }
        btn.dispatchEvent(new MouseCtor('mousedown', Object.assign({}, baseOpts, { button: 0, buttons: 1 })));

        clearTimeout(autoHeartClickTimer);
        autoHeartClickTimer = setTimeout(() => {
            autoHeartClickTimer = null;
            if (!isAutoHeartRunning || !btn.isConnected) return;
            if (PointerCtor) {
                btn.dispatchEvent(new PointerCtor('pointerup', Object.assign({}, pointerOpts, { button: 0, buttons: 0 })));
            }
            btn.dispatchEvent(new MouseCtor('mouseup', Object.assign({}, baseOpts, { button: 0, buttons: 0 })));
            btn.dispatchEvent(new MouseCtor('click', Object.assign({}, baseOpts, { button: 0, buttons: 0 })));
            autoHeartCount += 1;
            if (isSettingsOpen) updateAutoHeartStatusUI();
        }, 30);
    }

    function scheduleNextHeartTick() {
        clearTimeout(autoHeartTimer);
        autoHeartTimer = null;
        if (!isAutoHeartRunning) return;

        const jitter = Math.floor(Math.random() * 200);
        const delay = config.autoHeartDelayMs + jitter;

        autoHeartTimer = setTimeout(() => {
            autoHeartTimer = null;
            if (!isAutoHeartRunning) return;

            const found = getLiveChatHeartButton();
            if (!found) {
                autoHeartMisses += 1;
                if (autoHeartMisses >= 20) {
                    stopAutoHeart(true);
                    showToast('Auto Heart stopped: reaction button not found', 'heart', '#f87171');
                    return;
                }
            } else {
                autoHeartMisses = 0;
                try {
                    dispatchHeartClick(found.btn, found.doc);
                } catch { }
            }
            scheduleNextHeartTick();
        }, delay);
    }

    function startAutoHeart() {
        if (isAutoHeartRunning) return;
        const found = getLiveChatHeartButton();
        if (!found) {
            showToast('Live chat heart button not found', 'heart', '#f87171');
            updateAutoHeartStatusUI();
            return;
        }
        isAutoHeartRunning = true;
        autoHeartMisses = 0;
        syncSettingsPanelUI();
        applyUIState();
        showToast('Auto Heart: ON (Alt+H)', 'heart', '#fb7185');
        scheduleNextHeartTick();
    }

    function stopAutoHeart(silent = false) {
        const wasRunning = isAutoHeartRunning;
        isAutoHeartRunning = false;
        autoHeartMisses = 0;
        clearTimeout(autoHeartTimer);
        autoHeartTimer = null;
        clearTimeout(autoHeartClickTimer);
        autoHeartClickTimer = null;
        syncSettingsPanelUI();
        applyUIState();
        if (wasRunning && !silent) {
            showToast(`Auto Heart: OFF (${autoHeartCount} sent)`, 'heart', '#d4d4d8');
        }
    }

    function toggleAutoHeart() {
        if (isAutoHeartRunning) {
            stopAutoHeart(false);
        } else {
            startAutoHeart();
        }
    }

    function toggleBooleanConfig(key, label, iconName) {
        config[key] = !config[key];
        if (key === 'rememberShortPos' && !config.rememberShortPos) {
            pendingShortRestore = null;
            clearInterval(shortRestorePollTimer);
            shortRestorePollTimer = null;
            shortResumeMap.clear();
        }
        saveConfig();
        syncSettingsPanelUI();
        applyUIState();
        showToast(
            `${label}: ${config[key] ? 'ON' : 'OFF'}`,
            iconName,
            config[key] ? '#4ade80' : '#f87171'
        );
    }

    function toggleLoopCurrentShort() {
        if (!getShortPlatform()) return;
        loopCurrentShort = !loopCurrentShort;
        const video = getActiveVideo();
        if (video && !video.loop) {
            // Always keep native loop enabled on Shorts/Reels so YouTube's player UI never stalls at 100%
            video.loop = true;
        }
        syncSettingsPanelUI();
        applyUIState();
        showToast(
            loopCurrentShort ? 'Loop this clip: ON (resets on next clip)' : 'Loop this clip: OFF',
            'repeat',
            loopCurrentShort ? '#c084fc' : '#d4d4d8'
        );
    }

    function syncSettingsPanelUI() {
        const mode = getPageMode();
        const isShortMode = mode === 'yt-shorts' || mode === 'fb-reels';
        const isFbMode = mode === 'fb-reels';

        const titleEl = document.getElementById('zeno-panel-title-text');
        if (titleEl) {
            titleEl.textContent = 'Zenith';
        }

        // Quick action rows: Watch mode vs Shorts/Reels mode
        const watchActions = document.getElementById('zeno-watch-actions');
        const shortActions = document.getElementById('zeno-short-actions');
        if (watchActions) watchActions.style.display = isShortMode ? 'none' : 'grid';
        if (shortActions) {
            shortActions.style.display = isShortMode ? 'grid' : 'none';
            shortActions.classList.toggle('two-cols', !isFbMode);
            shortActions.classList.toggle('one-col', isFbMode);
            const shortShotBtn = document.getElementById('zeno-short-shot-btn');
            if (shortShotBtn) shortShotBtn.style.display = isFbMode ? 'none' : 'inline-flex';
        }

        const backLabel = document.getElementById('zeno-quick-back-label');
        const fwdLabel = document.getElementById('zeno-quick-fwd-label');
        if (backLabel) backLabel.textContent = `-${config.opEdSkipSec}s`;
        if (fwdLabel) fwdLabel.textContent = `+${config.opEdSkipSec}s`;

        const loopBtn = document.getElementById('zeno-btn-loop-short');
        const loopText = document.getElementById('zeno-loop-btn-text');
        if (loopBtn) loopBtn.classList.toggle('active-loop', loopCurrentShort);
        if (loopText) loopText.textContent = loopCurrentShort ? 'Looping clip' : 'Loop clip';

        // Shorts toggles section visible in Quick tab on Shorts/Reels (and always toggleable)
        const shortToggleSec = document.getElementById('zeno-short-toggles');
        if (shortToggleSec) {
            shortToggleSec.style.display = isShortMode ? 'block' : 'none';
        }

        // Live Chat Auto Heart section visible on watch/live pages when chat context exists or running
        const heartSec = document.getElementById('zeno-heart-section');
        if (heartSec) {
            const showHeart = !isShortMode && (isAutoHeartRunning || hasLiveChatReactionContext());
            heartSec.style.display = showHeart ? 'block' : 'none';
            if (showHeart) updateAutoHeartStatusUI();
        }

        // Speed chips
        const curVideo = getActiveVideo(activePlayerEl);
        const curRate = curVideo ? round2(curVideo.playbackRate) : config.playbackRate;
        const speedHint = document.getElementById('zeno-speed-hint');
        if (speedHint) {
            speedHint.textContent = config.rememberSpeed ? `${curRate}x • Saved` : `${curRate}x`;
        }
        document.querySelectorAll('#zeno-settings-panel .zeno-chip[data-type="speed"]').forEach((chip) => {
            chip.classList.toggle('selected', Math.abs(Number(chip.dataset.val) - curRate) < 0.02);
        });

        // Context-aware steppers
        const opBlock = document.getElementById('zeno-block-oped');
        const lockBlock = document.getElementById('zeno-block-lock');
        if (opBlock) opBlock.style.display = isFbMode ? 'none' : 'block';
        if (lockBlock) lockBlock.style.display = isShortMode ? 'block' : 'none';

        // Sync toggle rows
        const toggleStates = {
            'zeno-row-scroll': config.autoScroll,
            'zeno-row-hide': config.hideBottomUI,
            'zeno-row-resume': config.rememberShortPos,
            'zeno-opt-scroll': config.autoScroll,
            'zeno-opt-hide': config.hideBottomUI,
            'zeno-opt-resume': config.rememberShortPos,
            'zeno-opt-comments': config.pauseOnComments,
            'zeno-opt-wheel': config.wheelVolume,
            'zeno-opt-osd': config.showOSD,
            'zeno-opt-speed-mem': config.rememberSpeed,
            'zeno-opt-comma': config.commaFrameWhenPaused,
            'zeno-opt-jk': config.jkSeek
        };
        for (const [id, val] of Object.entries(toggleStates)) {
            const row = document.getElementById(id);
            if (row) row.setAttribute('aria-checked', String(val));
        }

        for (const hideId of ['zeno-row-hide', 'zeno-opt-hide']) {
            const rowHide = document.getElementById(hideId);
            const iconWrap = rowHide && rowHide.querySelector('.zeno-menu-row-icon');
            if (iconWrap) {
                clearNode(iconWrap);
                iconWrap.appendChild(createSvg(config.hideBottomUI ? 'eyeOff' : 'eye', 16));
            }
        }

        // Watch-only Shorts quick toggles inside Options tab
        const optShortsSection = document.getElementById('zeno-opt-shorts-extra');
        if (optShortsSection) {
            optShortsSection.style.display = isShortMode ? 'none' : 'block';
        }

        // Screenshot mode chips
        document.querySelectorAll('#zeno-settings-panel .zeno-chip[data-type="shotmode"]').forEach((chip) => {
            chip.classList.toggle('selected', chip.dataset.val === config.screenshotMode);
        });

        // Number inputs & chips
        const opInput = document.getElementById('zeno-input-oped');
        const lockInput = document.getElementById('zeno-input-lock');
        const optLockInput = document.getElementById('zeno-input-lock-opt');
        const heartInput = document.getElementById('zeno-input-heart-delay');
        if (opInput && document.activeElement !== opInput) opInput.value = String(config.opEdSkipSec);
        if (lockInput && document.activeElement !== lockInput) lockInput.value = String(config.manualLockSec);
        if (optLockInput && document.activeElement !== optLockInput) optLockInput.value = String(config.manualLockSec);
        if (heartInput && document.activeElement !== heartInput) heartInput.value = String(config.autoHeartDelayMs);

        document.querySelectorAll('#zeno-settings-panel .zeno-chip[data-type="oped"]').forEach((chip) => {
            chip.classList.toggle('selected', Number(chip.dataset.val) === config.opEdSkipSec);
        });
        document.querySelectorAll('#zeno-settings-panel .zeno-chip[data-type="lock"]').forEach((chip) => {
            chip.classList.toggle('selected', Number(chip.dataset.val) === config.manualLockSec);
        });
        document.querySelectorAll('#zeno-settings-panel .zeno-chip[data-type="heartdelay"]').forEach((chip) => {
            chip.classList.toggle('selected', Number(chip.dataset.val) === config.autoHeartDelayMs);
        });

        // Footer
        const footer = document.getElementById('zeno-panel-footer');
        if (footer) {
            if (isShortMode) {
                footer.textContent = 'Alt+Shift+S Scroll  •  H Hide UI  •  L Loop clip';
            } else if (hasLiveChatReactionContext() || isAutoHeartRunning) {
                footer.textContent = '[ / ] OP  •  Shift+S Shot  •  Alt+H Heart';
            } else {
                footer.textContent = '[ / ] Skip OP  •  Shift+S Shot  •  , / . Vol';
            }
        }
    }

    function buildToggleRow({ id, icon, title, subtitle, checked, onClick }) {
        const row = document.createElement('button');
        row.id = id;
        row.type = 'button';
        row.className = 'zeno-menu-row';
        row.setAttribute('role', 'menuitemcheckbox');
        row.setAttribute('aria-checked', String(checked));

        const left = document.createElement('span');
        left.className = 'zeno-menu-row-left';

        const iconWrap = document.createElement('span');
        iconWrap.className = 'zeno-menu-row-icon';
        iconWrap.appendChild(createSvg(icon, 16));

        const textWrap = document.createElement('span');
        textWrap.className = 'zeno-menu-row-text';

        const titleEl = document.createElement('span');
        titleEl.className = 'zeno-menu-row-title';
        titleEl.textContent = title;

        const subEl = document.createElement('span');
        subEl.className = 'zeno-menu-row-sub';
        subEl.textContent = subtitle;

        textWrap.appendChild(titleEl);
        textWrap.appendChild(subEl);
        left.appendChild(iconWrap);
        left.appendChild(textWrap);

        const toggle = document.createElement('span');
        toggle.className = 'zeno-yt-switch';

        row.appendChild(left);
        row.appendChild(toggle);
        row.addEventListener('click', (e) => {
            e.stopPropagation();
            onClick();
        });

        return row;
    }

    function buildSettingBlock({ blockId, id, label, hint, unit, min, max, step, presets, type, getVal, onChange }) {
        const block = document.createElement('div');
        if (blockId) block.id = blockId;
        block.className = 'zeno-setting-block';

        const labelRow = document.createElement('div');
        labelRow.className = 'zeno-setting-label-row';

        const lbl = document.createElement('span');
        lbl.className = 'zeno-setting-label';
        lbl.textContent = label;

        const hintEl = document.createElement('span');
        hintEl.className = 'zeno-setting-hint';
        hintEl.textContent = hint;

        labelRow.appendChild(lbl);
        labelRow.appendChild(hintEl);

        const stepper = document.createElement('div');
        stepper.className = 'zeno-stepper';

        const btnMinus = document.createElement('button');
        btnMinus.type = 'button';
        btnMinus.className = 'zeno-step-btn';
        btnMinus.setAttribute('aria-label', `Decrease by ${step}${unit}`);
        btnMinus.appendChild(createSvg('minus', 13));
        btnMinus.addEventListener('click', () => onChange(getVal() - step));

        const numWrap = document.createElement('div');
        numWrap.className = 'zeno-num-wrap';

        const input = document.createElement('input');
        input.id = id;
        input.type = 'number';
        input.className = 'zeno-num-input';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(getVal());
        input.addEventListener('change', () => onChange(input.value));
        input.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                onChange(input.value);
                input.blur();
            }
        });

        const unitEl = document.createElement('span');
        unitEl.className = 'zeno-unit';
        unitEl.textContent = unit;

        numWrap.appendChild(input);
        numWrap.appendChild(unitEl);

        const btnPlus = document.createElement('button');
        btnPlus.type = 'button';
        btnPlus.className = 'zeno-step-btn';
        btnPlus.setAttribute('aria-label', `Increase by ${step}${unit}`);
        btnPlus.appendChild(createSvg('plus', 13));
        btnPlus.addEventListener('click', () => onChange(getVal() + step));

        stepper.appendChild(btnMinus);
        stepper.appendChild(numWrap);
        stepper.appendChild(btnPlus);

        const presetRow = document.createElement('div');
        presetRow.className = 'zeno-presets';
        for (const p of presets) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'zeno-chip';
            chip.dataset.type = type;
            chip.dataset.val = String(p);
            chip.textContent = `${p}${unit}`;
            chip.addEventListener('click', () => onChange(p));
            presetRow.appendChild(chip);
        }

        block.appendChild(labelRow);
        block.appendChild(stepper);
        block.appendChild(presetRow);
        return block;
    }

    function createSettingsPanel() {
        if (document.getElementById('zeno-settings-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'zeno-settings-panel';
        panel.setAttribute('role', 'menu');

        panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setSettingsOpen(false);
                return;
            }
            e.stopPropagation();
        });
        panel.addEventListener('mousedown', (e) => e.stopPropagation());
        panel.addEventListener('click', (e) => e.stopPropagation());
        panel.addEventListener('dblclick', (e) => e.stopPropagation());
        panel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

        // Header (Title + Tabs + Reset)
        const header = document.createElement('div');
        header.className = 'zeno-panel-header';

        const title = document.createElement('span');
        title.className = 'zeno-panel-title';
        title.appendChild(createSvg('qol', 15));
        const titleText = document.createElement('span');
        titleText.id = 'zeno-panel-title-text';
        titleText.textContent = 'Zenith';
        title.appendChild(titleText);

        const tabGroup = document.createElement('div');
        tabGroup.className = 'zeno-tab-group';

        const tabQuick = document.createElement('button');
        tabQuick.type = 'button';
        tabQuick.className = 'zeno-tab-btn active';
        tabQuick.dataset.tab = 'quick';
        tabQuick.textContent = 'Quick';
        tabQuick.addEventListener('click', () => setActiveTab('quick'));

        const tabOptions = document.createElement('button');
        tabOptions.type = 'button';
        tabOptions.className = 'zeno-tab-btn';
        tabOptions.dataset.tab = 'options';
        tabOptions.textContent = 'Options';
        tabOptions.addEventListener('click', () => setActiveTab('options'));

        tabGroup.appendChild(tabQuick);
        tabGroup.appendChild(tabOptions);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'zeno-reset-btn';
        resetBtn.setAttribute('aria-label', 'Reset to defaults');
        resetBtn.appendChild(createSvg('reset', 13));
        resetBtn.addEventListener('mouseenter', () => showFloatingTooltip(resetBtn, 'Reset to defaults'));
        resetBtn.addEventListener('mouseleave', hideFloatingTooltip);
        resetBtn.addEventListener('click', () => {
            stopAutoHeart(true);
            autoHeartCount = 0;
            config = Object.assign({}, defaultConfig);
            saveConfig();
            setPlaybackRate(1, activePlayerEl, { persist: true, silent: true });
            syncSettingsPanelUI();
            applyUIState();
            showToast('Reset all settings to defaults', 'reset', '#facc15');
        });

        header.appendChild(title);
        header.appendChild(tabGroup);
        header.appendChild(resetBtn);
        panel.appendChild(header);

        // Scrollable Body
        const scrollWrap = document.createElement('div');
        scrollWrap.className = 'zeno-panel-scroll';

        // ================= TAB 1: QUICK =================
        const paneQuick = document.createElement('div');
        paneQuick.className = 'zeno-tab-pane active';
        paneQuick.dataset.pane = 'quick';

        // Watch Quick Actions (-OP / +OP / Screenshot)
        const watchActions = document.createElement('div');
        watchActions.id = 'zeno-watch-actions';
        watchActions.className = 'zeno-quick-actions';

        const btnBack = document.createElement('button');
        btnBack.type = 'button';
        btnBack.className = 'zeno-quick-btn';
        btnBack.appendChild(createSvg('rewind', 13, 1.8));
        const backLabel = document.createElement('span');
        backLabel.id = 'zeno-quick-back-label';
        backLabel.textContent = `-${config.opEdSkipSec}s`;
        btnBack.appendChild(backLabel);
        btnBack.addEventListener('click', () => skipTime(-config.opEdSkipSec, activePlayerEl));

        const btnFwd = document.createElement('button');
        btnFwd.type = 'button';
        btnFwd.className = 'zeno-quick-btn';
        btnFwd.appendChild(createSvg('forward', 13, 1.8));
        const fwdLabel = document.createElement('span');
        fwdLabel.id = 'zeno-quick-fwd-label';
        fwdLabel.textContent = `+${config.opEdSkipSec}s`;
        btnFwd.appendChild(fwdLabel);
        btnFwd.addEventListener('click', () => skipTime(config.opEdSkipSec, activePlayerEl));

        const btnShot = document.createElement('button');
        btnShot.type = 'button';
        btnShot.className = 'zeno-quick-btn';
        btnShot.appendChild(createSvg('camera', 13, 2));
        const shotLabel = document.createElement('span');
        shotLabel.textContent = 'Shot';
        btnShot.appendChild(shotLabel);
        btnShot.addEventListener('click', () => takeScreenshot(activePlayerEl));

        watchActions.appendChild(btnBack);
        watchActions.appendChild(btnFwd);
        watchActions.appendChild(btnShot);
        paneQuick.appendChild(watchActions);

        // Shorts / Reels Quick Actions (Loop clip + Screenshot)
        const shortActions = document.createElement('div');
        shortActions.id = 'zeno-short-actions';
        shortActions.className = 'zeno-quick-actions two-cols';

        const btnLoop = document.createElement('button');
        btnLoop.id = 'zeno-btn-loop-short';
        btnLoop.type = 'button';
        btnLoop.className = 'zeno-quick-btn';
        btnLoop.appendChild(createSvg('repeat', 13, 2));
        const loopText = document.createElement('span');
        loopText.id = 'zeno-loop-btn-text';
        loopText.textContent = 'Loop clip';
        btnLoop.appendChild(loopText);
        btnLoop.addEventListener('click', toggleLoopCurrentShort);

        const shortShotBtn = document.createElement('button');
        shortShotBtn.id = 'zeno-short-shot-btn';
        shortShotBtn.type = 'button';
        shortShotBtn.className = 'zeno-quick-btn';
        shortShotBtn.appendChild(createSvg('camera', 13, 2));
        const shortShotText = document.createElement('span');
        shortShotText.textContent = 'Shot';
        shortShotBtn.appendChild(shortShotText);
        shortShotBtn.addEventListener('click', () => takeScreenshot(activePlayerEl));

        shortActions.appendChild(btnLoop);
        shortActions.appendChild(shortShotBtn);
        paneQuick.appendChild(shortActions);

        // Live Chat Auto Heart Section (Watch / Live only when chat context exists)
        const heartSection = document.createElement('div');
        heartSection.id = 'zeno-heart-section';
        heartSection.className = 'zeno-heart-section';
        heartSection.style.display = 'none';

        const heartHead = document.createElement('div');
        heartHead.className = 'zeno-heart-head';
        const heartTitle = document.createElement('span');
        heartTitle.className = 'zeno-setting-label';
        heartTitle.textContent = 'Live Auto Heart';
        const heartStatus = document.createElement('span');
        heartStatus.id = 'zeno-heart-status';
        heartStatus.className = 'zeno-heart-status';
        heartStatus.textContent = 'Ready';
        heartHead.appendChild(heartTitle);
        heartHead.appendChild(heartStatus);

        const heartToggleBtn = document.createElement('button');
        heartToggleBtn.id = 'zeno-btn-auto-heart';
        heartToggleBtn.type = 'button';
        heartToggleBtn.className = 'zeno-quick-btn zeno-heart-toggle-btn';
        heartToggleBtn.appendChild(createSvg('heart', 13, 2));
        const heartBtnText = document.createElement('span');
        heartBtnText.id = 'zeno-heart-btn-text';
        heartBtnText.textContent = 'Start Auto Heart (Alt+H)';
        heartToggleBtn.appendChild(heartBtnText);
        heartToggleBtn.addEventListener('click', toggleAutoHeart);

        heartSection.appendChild(heartHead);
        heartSection.appendChild(heartToggleBtn);
        heartSection.appendChild(
            buildSettingBlock({
                id: 'zeno-input-heart-delay',
                label: 'Base Interval',
                hint: '+0–200ms jitter',
                unit: 'ms',
                min: 100,
                max: 5000,
                step: 50,
                presets: [150, 250, 500],
                type: 'heartdelay',
                getVal: () => config.autoHeartDelayMs,
                onChange: updateAutoHeartDelay
            })
        );
        paneQuick.appendChild(heartSection);

        // Shorts / Reels Toggles
        const shortToggles = document.createElement('div');
        shortToggles.id = 'zeno-short-toggles';
        shortToggles.className = 'zeno-menu-section';

        shortToggles.appendChild(
            buildToggleRow({
                id: 'zeno-row-scroll',
                icon: 'scroll',
                title: 'Auto Scroll',
                subtitle: 'Alt + Shift + S',
                checked: config.autoScroll,
                onClick: toggleAutoScroll
            })
        );

        shortToggles.appendChild(
            buildToggleRow({
                id: 'zeno-row-hide',
                icon: config.hideBottomUI ? 'eyeOff' : 'eye',
                title: 'Hide Bottom UI',
                subtitle: 'Alt + Shift + H',
                checked: config.hideBottomUI,
                onClick: toggleHideBottomUI
            })
        );

        shortToggles.appendChild(
            buildToggleRow({
                id: 'zeno-row-resume',
                icon: 'history',
                title: 'Resume on Scroll Back',
                subtitle: 'Keep timestamp if scrolled away',
                checked: config.rememberShortPos,
                onClick: () => toggleBooleanConfig('rememberShortPos', 'Resume on Scroll Back', 'history')
            })
        );
        paneQuick.appendChild(shortToggles);

        // Quick Body: Speed + OP/ED + Lock
        const quickBody = document.createElement('div');
        quickBody.className = 'zeno-settings-body';

        // Speed block
        const speedBlock = document.createElement('div');
        speedBlock.className = 'zeno-setting-block';

        const speedLabelRow = document.createElement('div');
        speedLabelRow.className = 'zeno-setting-label-row';
        const speedLbl = document.createElement('span');
        speedLbl.className = 'zeno-setting-label';
        speedLbl.textContent = 'Playback Speed';
        const speedHint = document.createElement('span');
        speedHint.id = 'zeno-speed-hint';
        speedHint.className = 'zeno-setting-hint';
        speedHint.textContent = `${config.playbackRate}x`;
        speedLabelRow.appendChild(speedLbl);
        speedLabelRow.appendChild(speedHint);

        const speedRow = document.createElement('div');
        speedRow.className = 'zeno-presets no-top';
        for (const r of SPEED_PRESETS) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'zeno-chip';
            chip.dataset.type = 'speed';
            chip.dataset.val = String(r);
            chip.textContent = `${r}x`;
            chip.addEventListener('click', () => {
                setPlaybackRate(r, activePlayerEl, { persist: getPageMode() !== 'yt-shorts' && getPageMode() !== 'fb-reels' });
            });
            speedRow.appendChild(chip);
        }

        speedBlock.appendChild(speedLabelRow);
        speedBlock.appendChild(speedRow);
        quickBody.appendChild(speedBlock);

        // OP / ED block
        quickBody.appendChild(
            buildSettingBlock({
                blockId: 'zeno-block-oped',
                id: 'zeno-input-oped',
                label: 'Skip OP / ED',
                hint: 'Keys [ / ]',
                unit: 's',
                min: 5,
                max: 300,
                step: 5,
                presets: [85, 90, 105],
                type: 'oped',
                getVal: () => config.opEdSkipSec,
                onChange: updateOpEdSkip
            })
        );

        // Manual lock block (Shorts/Reels)
        quickBody.appendChild(
            buildSettingBlock({
                blockId: 'zeno-block-lock',
                id: 'zeno-input-lock',
                label: 'Anti Double-Scroll Lock',
                hint: 'Shorts & Reels',
                unit: 's',
                min: 0.5,
                max: 10,
                step: 0.2,
                presets: [1.5, 2.2, 3.5],
                type: 'lock',
                getVal: () => config.manualLockSec,
                onChange: updateManualLock
            })
        );

        paneQuick.appendChild(quickBody);
        scrollWrap.appendChild(paneQuick);

        // ================= TAB 2: OPTIONS =================
        const paneOptions = document.createElement('div');
        paneOptions.className = 'zeno-tab-pane';
        paneOptions.dataset.pane = 'options';

        // Screenshot mode chips
        const shotWrap = document.createElement('div');
        shotWrap.className = 'zeno-settings-body';
        shotWrap.style.borderBottom = '1px solid rgba(255, 255, 255, 0.08)';
        shotWrap.style.paddingBottom = '10px';

        const shotHeader = document.createElement('div');
        shotHeader.className = 'zeno-setting-label-row';
        const shotTitle = document.createElement('span');
        shotTitle.className = 'zeno-setting-label';
        shotTitle.textContent = 'Screenshot Mode';
        const shotHint = document.createElement('span');
        shotHint.className = 'zeno-setting-hint';
        shotHint.textContent = 'Shift + S';
        shotHeader.appendChild(shotTitle);
        shotHeader.appendChild(shotHint);

        const shotChips = document.createElement('div');
        shotChips.className = 'zeno-presets no-top';
        const shotModes = [
            ['both', 'Save + Copy'],
            ['copy', 'Copy Only'],
            ['download', 'Save Only']
        ];
        for (const [val, text] of shotModes) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'zeno-chip';
            chip.dataset.type = 'shotmode';
            chip.dataset.val = val;
            chip.textContent = text;
            chip.addEventListener('click', () => {
                config.screenshotMode = val;
                saveConfig();
                syncSettingsPanelUI();
                showToast(`Screenshot: ${text}`, 'camera', '#60a5fa');
            });
            shotChips.appendChild(chip);
        }
        shotWrap.appendChild(shotHeader);
        shotWrap.appendChild(shotChips);
        paneOptions.appendChild(shotWrap);

        // Power-user QoL toggles
        const optSection = document.createElement('div');
        optSection.className = 'zeno-menu-section';

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-speed-mem',
                icon: 'gauge',
                title: 'Remember Playback Speed',
                subtitle: 'Keep speed across next videos',
                checked: config.rememberSpeed,
                onClick: () => toggleBooleanConfig('rememberSpeed', 'Remember Playback Speed', 'gauge')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-wheel',
                icon: 'volume',
                title: 'Mouse Wheel Volume',
                subtitle: 'Bottom bar / right edge / Shift+Wheel',
                checked: config.wheelVolume,
                onClick: () => toggleBooleanConfig('wheelVolume', 'Mouse Wheel Volume', 'volume')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-osd',
                icon: 'spark',
                title: 'Show Keypress OSD',
                subtitle: 'Display +90s, volume, and speed',
                checked: config.showOSD,
                onClick: () => toggleBooleanConfig('showOSD', 'Keypress OSD', 'spark')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-comma',
                icon: 'keyboard',
                title: ', / . Frame-Step When Paused',
                subtitle: 'Playing: Volume • Paused: Frame',
                checked: config.commaFrameWhenPaused,
                onClick: () => toggleBooleanConfig('commaFrameWhenPaused', ', / . Frame-Step When Paused', 'keyboard')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-jk',
                icon: 'keyboard',
                title: 'J / K Quick Seek ±5s',
                subtitle: 'Disable to restore native K Play/Pause',
                checked: config.jkSeek,
                onClick: () => toggleBooleanConfig('jkSeek', 'J / K Quick Seek ±5s', 'keyboard')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-comments',
                icon: 'comment',
                title: 'Pause Scroll on Comments',
                subtitle: 'Keep Shorts & Reels from skipping',
                checked: config.pauseOnComments,
                onClick: () => toggleBooleanConfig('pauseOnComments', 'Pause Scroll on Comments', 'comment')
            })
        );

        optSection.appendChild(
            buildToggleRow({
                id: 'zeno-opt-resume',
                icon: 'history',
                title: 'Resume Short on Scroll Back',
                subtitle: 'Restore timestamp if accidentally scrolled',
                checked: config.rememberShortPos,
                onClick: () => toggleBooleanConfig('rememberShortPos', 'Resume on Scroll Back', 'history')
            })
        );

        paneOptions.appendChild(optSection);

        // Extra Shorts controls when opened on Watch page
        const optShortsExtra = document.createElement('div');
        optShortsExtra.id = 'zeno-opt-shorts-extra';

        const extraToggles = document.createElement('div');
        extraToggles.className = 'zeno-menu-section';
        extraToggles.appendChild(
            buildToggleRow({
                id: 'zeno-opt-scroll',
                icon: 'scroll',
                title: 'Auto Scroll Shorts/Reels',
                subtitle: 'Alt + Shift + S',
                checked: config.autoScroll,
                onClick: toggleAutoScroll
            })
        );
        extraToggles.appendChild(
            buildToggleRow({
                id: 'zeno-opt-hide',
                icon: config.hideBottomUI ? 'eyeOff' : 'eye',
                title: 'Hide Shorts/Reels Bottom UI',
                subtitle: 'Alt + Shift + H',
                checked: config.hideBottomUI,
                onClick: toggleHideBottomUI
            })
        );
        optShortsExtra.appendChild(extraToggles);

        const extraLockWrap = document.createElement('div');
        extraLockWrap.className = 'zeno-settings-body';
        extraLockWrap.appendChild(
            buildSettingBlock({
                id: 'zeno-input-lock-opt',
                label: 'Anti Double-Scroll Lock',
                hint: 'Shorts & Reels',
                unit: 's',
                min: 0.5,
                max: 10,
                step: 0.2,
                presets: [1.5, 2.2, 3.5],
                type: 'lock',
                getVal: () => config.manualLockSec,
                onChange: updateManualLock
            })
        );
        optShortsExtra.appendChild(extraLockWrap);
        paneOptions.appendChild(optShortsExtra);

        scrollWrap.appendChild(paneOptions);
        panel.appendChild(scrollWrap);

        // Footer
        const footer = document.createElement('div');
        footer.id = 'zeno-panel-footer';
        footer.className = 'zeno-panel-footer';
        panel.appendChild(footer);

        document.body.appendChild(panel);
    }

    function applyUIState() {
        const mode = getPageMode();
        const isShortMode = mode === 'yt-shorts' || mode === 'fb-reels';

        if (isShortMode && config.hideBottomUI) {
            document.documentElement.classList.add('zeno-hide-bottom');
            if (mode === 'fb-reels') tagFacebookBottomOverlays();
        } else {
            document.documentElement.classList.remove('zeno-hide-bottom');
        }

        const muted = isShortMode && !loopCurrentShort && !config.autoScroll && !config.hideBottomUI;
        const pausedByComments = isShortMode && !loopCurrentShort && config.autoScroll && isReadingComments();

        if (isYouTube()) {
            ensureYouTubePlayerButtons();
            document.querySelectorAll('.zeno-ytp-btn').forEach((btn) => {
                btn.classList.toggle('zeno-looping', isShortMode && loopCurrentShort);
                btn.classList.toggle('zeno-paused-comments', pausedByComments);
                btn.classList.toggle('zeno-heart-active', !isShortMode && isAutoHeartRunning);
                btn.classList.toggle('zeno-dot-muted', muted);
            });
        }

        const shortsAnchored = mode === 'yt-shorts' ? ensureYouTubeShortsActionButton() : false;
        document.querySelectorAll('.zeno-shorts-circle-btn').forEach((btn) => {
            btn.classList.toggle('zeno-looping', loopCurrentShort);
            btn.classList.toggle('zeno-paused-comments', pausedByComments);
            btn.classList.toggle('zeno-dot-muted', muted);
        });

        const fallbackBtn = ensureFallbackTrigger();
        const showFallback = mode === 'fb-reels' || (mode === 'yt-shorts' && !shortsAnchored);
        fallbackBtn.classList.toggle('visible', showFallback);
        fallbackBtn.classList.toggle('zeno-looping', loopCurrentShort);
        fallbackBtn.classList.toggle('zeno-paused-comments', pausedByComments);
        fallbackBtn.classList.toggle('zeno-dot-muted', muted);

        if (isSettingsOpen) {
            if (!activeTriggerEl || !activeTriggerEl.isConnected) {
                setSettingsOpen(false);
            } else {
                syncSettingsPanelUI();
                positionSettingsPanel();
            }
        }
    }

    function toggleAutoScroll() {
        config.autoScroll = !config.autoScroll;
        saveConfig();
        applyUIState();
        showToast(
            `Auto Scroll: ${config.autoScroll ? 'ON' : 'OFF'}`,
            'scroll',
            config.autoScroll ? '#4ade80' : '#f87171'
        );
    }

    function toggleHideBottomUI() {
        config.hideBottomUI = !config.hideBottomUI;
        saveConfig();
        applyUIState();
        showToast(
            `Hide Bottom UI: ${config.hideBottomUI ? 'ON' : 'OFF'}`,
            config.hideBottomUI ? 'eyeOff' : 'eye',
            config.hideBottomUI ? '#60a5fa' : '#d4d4d8'
        );
    }

    function toggleBoth() {
        const nextState = !(config.autoScroll && config.hideBottomUI);
        config.autoScroll = nextState;
        config.hideBottomUI = nextState;
        saveConfig();
        applyUIState();
        showToast(
            `All Shorts/Reels modes: ${nextState ? 'ON' : 'OFF'}`,
            'sliders',
            nextState ? '#4ade80' : '#f87171'
        );
    }

    // ==================== SHORTS / REELS RESUME POSITION MEMORY ====================
    function getShortClipKey(urlStr = location.href) {
        try {
            const u = new URL(urlStr, location.origin);
            const host = u.hostname.toLowerCase();
            if (host.includes('youtube.com')) {
                const m = u.pathname.match(/\/shorts\/([A-Za-z0-9_-]{6,})/);
                return m ? `yt:${m[1]}` : null;
            }
            if (host.includes('facebook.com')) {
                const m = u.pathname.match(/\/reels?\/([^/?#]+)/);
                return m ? `fb:${m[1]}` : null;
            }
        } catch { }
        return null;
    }

    function formatShortClock(secFloat) {
        const total = Math.max(0, Math.floor(secFloat || 0));
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    function clearShortPosition(key) {
        if (key) shortResumeMap.delete(key);
    }

    function saveShortPosition(video, explicitKey = null) {
        if (!config.rememberShortPos) return;
        const key = explicitKey || getShortClipKey();
        if (!key || !video) return;

        // Avoid overwriting saved timestamp with ~0s while a scroll-back restore is still in flight
        if (pendingShortRestore && pendingShortRestore.key === key) {
            if (Math.abs(video.currentTime - pendingShortRestore.targetTime) > 1.5) return;
        }

        const dur = video.duration;
        const cur = video.currentTime;
        if (!dur || !isFinite(dur) || dur < 3 || !isFinite(cur)) return;

        // Clear when clip is near its end so rewatching later starts cleanly at 0:00
        if (dur - cur <= SHORT_RESUME_END_MARGIN) {
            shortResumeMap.delete(key);
            return;
        }

        if (cur < SHORT_RESUME_MIN_TIME) {
            const lastSeek = videoSeekTimeMap.get(video) || 0;
            if (!isInternalResumeSeek && Date.now() - lastSeek < 1200) {
                shortResumeMap.delete(key);
            }
            return;
        }

        shortResumeMap.delete(key);
        shortResumeMap.set(key, {
            time: cur,
            duration: dur,
            updatedAt: Date.now()
        });

        while (shortResumeMap.size > SHORT_RESUME_MAX_ENTRIES) {
            const oldestKey = shortResumeMap.keys().next().value;
            shortResumeMap.delete(oldestKey);
        }
    }

    function snapshotCurrentShortPosition() {
        if (!config.rememberShortPos || !getShortPlatform()) return;
        const key = getShortClipKey(lastUrl) || getShortClipKey();
        if (!key || key !== getShortClipKey()) return;
        const video = getActiveVideo();
        if (video && isVideoCenteredInViewport(video)) {
            saveShortPosition(video, key);
        }
    }

    function stopShortRestorePolling() {
        clearInterval(shortRestorePollTimer);
        shortRestorePollTimer = null;
    }

    function attemptPendingShortRestore(video) {
        if (!pendingShortRestore) {
            stopShortRestorePolling();
            return false;
        }
        if (!config.rememberShortPos) {
            pendingShortRestore = null;
            stopShortRestorePolling();
            return false;
        }

        const currentKey = getShortClipKey();
        if (!currentKey || currentKey !== pendingShortRestore.key) {
            pendingShortRestore = null;
            stopShortRestorePolling();
            return false;
        }

        const now = Date.now();
        if (
            (pendingShortRestore.appliedAt === 0 && now - pendingShortRestore.createdAt > 4000) ||
            (pendingShortRestore.appliedAt > 0 && now - pendingShortRestore.appliedAt > 1200)
        ) {
            pendingShortRestore = null;
            stopShortRestorePolling();
            return false;
        }

        const targetVideo = video || getActiveVideo();
        if (!targetVideo || !isVideoCenteredInViewport(targetVideo)) return false;
        if (targetVideo.readyState < 1 || !isFinite(targetVideo.duration) || targetVideo.duration < 3) return false;

        // Verify the player buffer actually belongs to this clip (duration matches saved clip)
        if (Math.abs(targetVideo.duration - pendingShortRestore.expectedDuration) > 1.2) {
            return false;
        }

        const target = Math.min(pendingShortRestore.targetTime, Math.max(0, targetVideo.duration - 1));
        const cur = targetVideo.currentTime;

        if (Math.abs(cur - target) <= 1.2) {
            if (pendingShortRestore.appliedAt === 0) {
                pendingShortRestore = null;
                stopShortRestorePolling();
            }
            return true;
        }

        // Wait for outgoing clip buffer to swap/reset to ~0s before issuing the initial restore seek
        if (pendingShortRestore.appliedAt === 0 && cur >= 1.5) {
            return false;
        }

        if (pendingShortRestore.attempts >= 5) {
            pendingShortRestore = null;
            stopShortRestorePolling();
            return false;
        }

        pendingShortRestore.attempts += 1;
        if (!pendingShortRestore.appliedAt) {
            pendingShortRestore.appliedAt = now;
        }

        isInternalResumeSeek = true;
        try {
            videoSeekTimeMap.set(targetVideo, now);
            videoProgressMap.set(targetVideo, target);
            targetVideo.currentTime = target;
        } catch { }
        setTimeout(() => { isInternalResumeSeek = false; }, 150);

        if (!pendingShortRestore.notified) {
            pendingShortRestore.notified = true;
            showOSD(`Resumed ${formatShortClock(target)}`, 'history', {
                accentColor: '#60a5fa',
                duration: 1100
            });
        }
        return true;
    }

    function queueShortRestore(key) {
        pendingShortRestore = null;
        stopShortRestorePolling();
        if (!config.rememberShortPos || !key) return;

        const saved = shortResumeMap.get(key);
        if (!saved) return;

        if (Date.now() - saved.updatedAt > SHORT_RESUME_TTL_MS) {
            shortResumeMap.delete(key);
            return;
        }

        if (
            !isFinite(saved.time) ||
            !isFinite(saved.duration) ||
            saved.time < SHORT_RESUME_MIN_TIME ||
            saved.duration - saved.time <= SHORT_RESUME_END_MARGIN
        ) {
            shortResumeMap.delete(key);
            return;
        }

        pendingShortRestore = {
            key,
            targetTime: saved.time,
            expectedDuration: saved.duration,
            createdAt: Date.now(),
            appliedAt: 0,
            attempts: 0,
            notified: false
        };

        attemptPendingShortRestore(getActiveVideo());
        let ticks = 0;
        shortRestorePollTimer = setInterval(() => {
            ticks += 1;
            if (!pendingShortRestore || ticks > 28) {
                stopShortRestorePolling();
                return;
            }
            attemptPendingShortRestore(getActiveVideo());
        }, 120);
    }

    // ==================== ANTI DOUBLE-SCROLL & WHEEL VOLUME ====================
    function markManualNavigation() {
        snapshotCurrentShortPosition();
        lastManualActionTime = Date.now();
    }

    function isAutoScrollBlocked() {
        if (loopCurrentShort) return true;
        if (isSettingsOpen) return true;
        if (isReadingComments()) return true;
        const now = Date.now();
        if (now - lastScrollTime < SCROLL_COOLDOWN) return true;
        if (now - lastManualActionTime < config.manualLockSec * 1000) return true;
        if (now - lastUrlChangeTime < URL_CHANGE_LOCK) return true;
        return false;
    }

    // Mouse wheel: lock auto-scroll on Shorts/Reels + adjust volume on YouTube player
    window.addEventListener('wheel', (e) => {
        if (!e.isTrusted) return;

        if (getShortPlatform()) {
            const t = e.target;
            // Scrolling inside comments / engagement panel / Zenith menu is NOT changing videos
            if (
                t &&
                t.closest &&
                t.closest('ytd-engagement-panel-section-list-renderer, #comments, [role="dialog"], #zeno-settings-panel')
            ) {
                return;
            }
            if (Math.abs(e.deltaY) > 10) markManualNavigation();
            return;
        }

        if (!isYouTube() || !config.wheelVolume || e.ctrlKey) return;
        const target = e.target;
        if (!target || !target.closest) return;
        if (
            target.closest('#zeno-settings-panel') ||
            target.closest('.ytp-popup') ||
            target.closest('.ytp-settings-menu') ||
            target.closest('.ytp-playlist-menu')
        ) return;

        const player = target.closest('.html5-video-player');
        if (!player) return;

        const rect = player.getBoundingClientRect();
        if (rect.width < 160 || rect.height < 100) return;

        const onControlBar = Boolean(target.closest('.ytp-chrome-bottom'));
        const onRightVolumeZone = e.clientX >= rect.right - rect.width * 0.25;
        if (!e.shiftKey && !onControlBar && !onRightVolumeZone) return;

        if (Math.abs(e.deltaY) < 2) return;
        e.preventDefault();
        e.stopPropagation();
        changeVolume(e.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP, player);
    }, { passive: false, capture: true });

    window.addEventListener('touchmove', (e) => {
        if (e.isTrusted && getShortPlatform()) {
            markManualNavigation();
        }
    }, { passive: true, capture: true });

    window.addEventListener('click', (e) => {
        if (!e.isTrusted || !getShortPlatform()) return;
        const target = e.target;
        if (
            target &&
            target.closest &&
            target.closest(
                '#navigation-button-down, #navigation-button-up, [aria-label="Next Card"], [aria-label="Thẻ tiếp theo"], [aria-label="Previous Card"], [aria-label="Thẻ trước"], [aria-label="Next video"], [aria-label="Video tiếp theo"]'
            )
        ) {
            markManualNavigation();
        }
    }, { capture: true });

    document.addEventListener('mousedown', (e) => {
        if (!isSettingsOpen) return;
        const panel = document.getElementById('zeno-settings-panel');
        if (
            panel &&
            !panel.contains(e.target) &&
            !(activeTriggerEl && activeTriggerEl.contains(e.target))
        ) {
            setSettingsOpen(false);
        }
    });

    window.addEventListener('resize', () => {
        if (isSettingsOpen) positionSettingsPanel();
    });

    document.addEventListener('fullscreenchange', () => {
        hideFloatingTooltip();
        if (isSettingsOpen) positionSettingsPanel();
        const root = getOverlayRoot();
        for (const id of ['zeno-qol-toast', 'zeno-qol-osd']) {
            const el = document.getElementById(id);
            if (el && el.parentElement !== root) root.appendChild(el);
        }
    });

    // ==================== UNIFIED KEYBOARD SHORTCUT HANDLER ====================
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isSettingsOpen) {
            e.preventDefault();
            e.stopPropagation();
            setSettingsOpen(false);
            return;
        }

        if (isTyping()) return;

        const shortPlatform = getShortPlatform();
        const noMod = !e.ctrlKey && !e.altKey && !e.metaKey;

        // 0. Record manual keyboard navigation on Shorts/Reels
        if (e.isTrusted && shortPlatform && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.code)) {
            markManualNavigation();
        }

        // 1. SHORTS & REELS SHORTCUTS (Alt + Shift + S / H / A / L)
        if (shortPlatform && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
            if (e.code === 'KeyS') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleAutoScroll();
                return;
            }
            if (e.code === 'KeyH') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleHideBottomUI();
                return;
            }
            if (e.code === 'KeyA') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleBoth();
                return;
            }
            if (e.code === 'KeyL') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleLoopCurrentShort();
                return;
            }
        }

        // 2. YOUTUBE ZENITH PLAYER SHORTCUTS
        if (!isYouTube()) return;

        // Live Chat Auto Heart: Alt + H (without Shift/Ctrl/Meta)
        if (e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyH') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            toggleAutoHeart();
            return;
        }

        // Screenshot: Shift + S (without Alt/Ctrl/Meta)
        if (e.code === 'KeyS' && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            takeScreenshot();
            return;
        }

        // Skip OP / ED (+/- configured seconds; includes Telex fallback keys)
        if (noMod && !e.shiftKey && (e.code === 'BracketRight' || e.key === ']' || e.key === 'ư')) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(config.opEdSkipSec);
            return;
        }
        if (noMod && !e.shiftKey && (e.code === 'BracketLeft' || e.key === '[' || e.key === 'ơ')) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(-config.opEdSkipSec);
            return;
        }

        // Seek with Left / Right arrow keys
        if (noMod && !e.shiftKey && e.code === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(SHORT_SKIP_TIME);
            return;
        }
        if (noMod && !e.shiftKey && e.code === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(-SHORT_SKIP_TIME);
            return;
        }

        // Quick seek with J / K (optional to avoid overriding native K Play/Pause)
        if (config.jkSeek && noMod && !e.shiftKey && e.code === 'KeyJ') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(-MEDIUM_SKIP_TIME);
            return;
        }
        if (config.jkSeek && noMod && !e.shiftKey && e.code === 'KeyK') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipTime(MEDIUM_SKIP_TIME);
            return;
        }

        // Volume with , / . (preserves native frame-step when paused if enabled)
        if (noMod && !e.shiftKey && (e.code === 'Comma' || e.key === ',')) {
            const v = getActiveVideo();
            if (config.commaFrameWhenPaused && v && v.paused) return;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            changeVolume(-VOLUME_STEP);
            return;
        }
        if (noMod && !e.shiftKey && (e.code === 'Period' || e.key === '.')) {
            const v = getActiveVideo();
            if (config.commaFrameWhenPaused && v && v.paused) return;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            changeVolume(VOLUME_STEP);
        }
    }, { capture: true });

    // ==================== AUTO-SCROLL ENGINE ====================
    function scrollToNextShortFallback(prevReel) {
        const currentReel =
            prevReel ||
            document.querySelector('ytd-reel-video-renderer[is-active]') ||
            document.querySelector('ytd-reel-video-renderer');
        if (currentReel && currentReel.nextElementSibling) {
            currentReel.nextElementSibling.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return true;
        }

        const shortsContainer = document.querySelector('#shorts-container') || document.querySelector('ytd-shorts');
        if (shortsContainer) {
            shortsContainer.scrollBy({ top: window.innerHeight, behavior: 'smooth' });
            return true;
        }
        return false;
    }

    function triggerNextYouTubeShort() {
        if (isAutoScrollBlocked()) return;
        lastScrollTime = Date.now();

        const prevUrl = location.href;
        const prevReel = document.querySelector('ytd-reel-video-renderer[is-active]');

        const nextBtnSelectors = [
            '#navigation-button-down button',
            '#navigation-button-down yt-button-shape button',
            'ytd-shorts #navigation-button-down button',
            'button[aria-label="Next video"]',
            'button[aria-label="Video tiếp theo"]'
        ];

        for (const selector of nextBtnSelectors) {
            const candidates = document.querySelectorAll(selector);
            for (const btn of candidates) {
                const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
                if (!disabled && isElementVisible(btn)) {
                    btn.click();
                    // Verify navigation actually happened; otherwise fall back to scrolling
                    setTimeout(() => {
                        const stillSameUrl = location.href === prevUrl;
                        const activeNow = document.querySelector('ytd-reel-video-renderer[is-active]');
                        const stillSameReel = prevReel && activeNow === prevReel;
                        if (getShortPlatform() === 'yt' && stillSameUrl && (stillSameReel || !activeNow)) {
                            scrollToNextShortFallback(prevReel);
                        }
                    }, 500);
                    return;
                }
            }
        }

        scrollToNextShortFallback(prevReel);
    }

    function triggerNextFacebookReel(videoElement) {
        if (isAutoScrollBlocked()) return;
        lastScrollTime = Date.now();

        const fbNextSelectors = [
            '[aria-label="Next Card"]',
            '[aria-label="Thẻ tiếp theo"]',
            '[aria-label="Next video"]',
            '[aria-label="Video tiếp theo"]',
            '[aria-label="Next"]'
        ];

        for (const sel of fbNextSelectors) {
            const btn = document.querySelector(sel);
            if (btn) {
                const clickable = btn.closest('[role="button"]') || btn.closest('div[tabindex="0"]') || btn;
                clickable.click();
                return;
            }
        }

        let parent = videoElement ? videoElement.parentElement : document.body;
        while (parent && parent !== document.body) {
            const style = window.getComputedStyle(parent);
            if ((style.overflowY === 'scroll' || style.overflowY === 'auto' || style.overflowY === 'hidden') && parent.scrollHeight > parent.clientHeight) {
                parent.scrollBy({ top: window.innerHeight, behavior: 'smooth' });
                return;
            }
            parent = parent.parentElement;
        }

        window.scrollBy({ top: window.innerHeight, behavior: 'smooth' });
    }

    function attachVideoMonitor(video) {
        if (video.dataset.zenoMonitored) return;
        video.dataset.zenoMonitored = 'true';

        // Sync playback rate when changed from native YouTube menu or on video load
        video.addEventListener('ratechange', () => {
            if (isApplyingRate) return;
            if (getPageMode() === 'yt-watch' && config.rememberSpeed) {
                const r = round2(clamp(video.playbackRate, 0.25, 4, 1));
                if (Math.abs(config.playbackRate - r) >= 0.01) {
                    config.playbackRate = r;
                    saveConfig();
                }
            }
            if (isSettingsOpen) syncSettingsPanelUI();
        });

        video.addEventListener('loadedmetadata', () => {
            applyRememberedSpeedIfNeeded();
            if (getShortPlatform()) attemptPendingShortRestore(video);
        });

        video.addEventListener('canplay', () => {
            if (getShortPlatform()) attemptPendingShortRestore(video);
        });

        video.addEventListener('play', () => {
            applyRememberedSpeedIfNeeded();
            if (getShortPlatform()) attemptPendingShortRestore(video);
        });

        video.addEventListener('playing', () => {
            if (getShortPlatform()) attemptPendingShortRestore(video);
        });

        video.addEventListener('pause', () => {
            if (getShortPlatform() && isVideoCenteredInViewport(video) && location.href === lastUrl) {
                saveShortPosition(video);
            }
        });

        // Track manual seek operations so scrubbing backwards doesn't trigger auto-scroll
        video.addEventListener('seeking', () => {
            videoSeekTimeMap.set(video, Date.now());
            if (isInternalResumeSeek) return;
            // Cancel pending auto-restore only if user intentionally scrubbed elsewhere (not player reset-to-0)
            if (pendingShortRestore && isVideoCenteredInViewport(video)) {
                const cur = video.currentTime;
                const nearTarget = Math.abs(cur - pendingShortRestore.targetTime) <= 1.5;
                if (cur > 1.0 && !nearTarget) {
                    pendingShortRestore = null;
                    stopShortRestorePolling();
                }
            }
        });

        // Monitor Shorts / Reels auto-scroll without turning off native video.loop
        // (turning off video.loop breaks YouTube Shorts UI at 100% when blocked by comments or cooldown)
        video.addEventListener('timeupdate', () => {
            const platform = getShortPlatform();
            if (!platform) return;
            if (!isVideoCenteredInViewport(video)) return;

            if (pendingShortRestore) {
                attemptPendingShortRestore(video);
            }

            const dur = video.duration;
            const cur = video.currentTime;
            if (!dur || isNaN(dur) || dur < 1) return;

            if (location.href === lastUrl) {
                saveShortPosition(video);
            }

            // Keep native loop ON at all times on Shorts / Reels to prevent 100% stall / broken Play button overlay
            if (!video.loop) video.loop = true;

            if (video.paused) return;

            const prevTime = videoProgressMap.get(video) || 0;
            videoProgressMap.set(video, cur);

            if (!config.autoScroll || loopCurrentShort || isReadingComments()) return;
            if (isAutoScrollBlocked()) return;

            const lastSeek = videoSeekTimeMap.get(video) || 0;
            const recentSeek = Date.now() - lastSeek < 1200;
            const isAtEnd = (dur - cur <= 0.35) && cur > 0.5;
            const isLoopedBack = !recentSeek && (prevTime > dur * 0.78) && (cur < 0.85);

            if (isAtEnd || isLoopedBack) {
                videoProgressMap.set(video, 0);
                clearShortPosition(getShortClipKey());
                if (platform === 'yt') triggerNextYouTubeShort();
                else if (platform === 'fb') triggerNextFacebookReel(video);
            }
        });

        video.addEventListener('ended', () => {
            const platform = getShortPlatform();
            if (!platform || !isVideoCenteredInViewport(video)) return;

            videoProgressMap.set(video, 0);
            clearShortPosition(getShortClipKey());
            if (!video.loop) video.loop = true;

            if (config.autoScroll && !isAutoScrollBlocked()) {
                if (platform === 'yt') triggerNextYouTubeShort();
                else if (platform === 'fb') triggerNextFacebookReel(video);
                return;
            }

            // Recover gracefully instead of freezing at 100% with desynced Play overlay
            try {
                video.currentTime = 0;
                const p = video.play();
                if (p && typeof p.catch === 'function') p.catch(() => { });
            } catch { }
        });
    }

    // ==================== BOOTSTRAP & DOM OBSERVER ====================
    let scanTimer = null;
    let fbScanTimer = null;

    function handleUrlChangeIfNeeded() {
        if (location.href !== lastUrl) {
            const prevUrl = lastUrl;
            const nextKey = getShortClipKey(location.href);
            lastUrl = location.href;
            lastUrlChangeTime = Date.now();
            loopCurrentShort = false;
            lastAppliedSpeedKey = '';
            if (isAutoHeartRunning) {
                stopAutoHeart(true);
            }
            autoHeartCount = 0;
            if (isSettingsOpen) setSettingsOpen(false);
            if (nextKey && nextKey !== getShortClipKey(prevUrl)) {
                queueShortRestore(nextKey);
            } else {
                pendingShortRestore = null;
                stopShortRestorePolling();
            }
            applyUIState();
            applyRememberedSpeedIfNeeded();
        }
    }

    function scanAll() {
        handleUrlChangeIfNeeded();
        applyUIState();

        document.querySelectorAll('video').forEach(attachVideoMonitor);
        applyRememberedSpeedIfNeeded();

        if (getShortPlatform() === 'fb' && config.hideBottomUI) {
            clearTimeout(fbScanTimer);
            fbScanTimer = setTimeout(tagFacebookBottomOverlays, 180);
        }
    }

    function scheduleScan() {
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            scanAll();
        }, 160);
    }

    injectStyles();
    createSettingsPanel();
    scanAll();

    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    window.addEventListener('yt-navigate-start', snapshotCurrentShortPosition);
    window.addEventListener('popstate', snapshotCurrentShortPosition);
    window.addEventListener('yt-navigate-finish', scanAll);

    setInterval(() => {
        handleUrlChangeIfNeeded();
        if (isYouTube()) {
            ensureYouTubePlayerButtons();
            if (getShortPlatform() === 'yt') {
                ensureYouTubeShortsActionButton();
                // Safety net: keep active Short from staying stuck at 100% / ended
                const activeVideo = getActiveVideo();
                if (activeVideo && isVideoCenteredInViewport(activeVideo)) {
                    if (!activeVideo.loop) activeVideo.loop = true;
                    if (activeVideo.ended) {
                        if (config.autoScroll && !isAutoScrollBlocked()) {
                            triggerNextYouTubeShort();
                        } else {
                            try {
                                activeVideo.currentTime = 0;
                                const p = activeVideo.play();
                                if (p && typeof p.catch === 'function') p.catch(() => { });
                            } catch { }
                        }
                    }
                }
            }
            applyRememberedSpeedIfNeeded();
        }
        if (getShortPlatform() === 'fb' && config.hideBottomUI) {
            tagFacebookBottomOverlays();
        }
    }, 1500);
})();
