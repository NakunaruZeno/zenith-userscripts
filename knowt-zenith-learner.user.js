// ==UserScript==
// @name         Knowt Zenith Leaner
// @namespace    http://tampermonkey.net/
// @version      2.0
// @author       NakunaruZeno
// @license      MIT
// @description  Fullscreen Zen study mode for Knowt (Learn, Test, Review) with Auto TTS, Furigana Peek, Quick Dictionary (Jisho/Mazii), Speed Drill Timer, Auto-Star Missed Cards, Audio/Visual Feedback, and One-Hand Mouse Controls.
// @match        https://knowt.com/*
// @grant        GM_xmlhttpRequest
// @connect      jisho.org
// @connect      mazii.net
// @run-at       document-end
// @downloadURL https://update.greasyfork.org/scripts/599804/Knowt%20Zenith%20Leaner.user.js
// @updateURL https://update.greasyfork.org/scripts/599804/Knowt%20Zenith%20Leaner.meta.js
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // 1. CONFIGURATION & STATE PERSISTENCE MODULE
    // =========================================================================
    const STORAGE_KEY_PREFIX = 'knowt_zen_';

    const getStored = (key, fallback) => {
        const val = localStorage.getItem(STORAGE_KEY_PREFIX + key);
        if (val === null) return fallback;
        try { return JSON.parse(val); } catch (e) { return val; }
    };

    const setStored = (key, val) => {
        localStorage.setItem(STORAGE_KEY_PREFIX + key, JSON.stringify(val));
    };

    const state = {
        enabled: getStored('enabled', true),
        zenMode: getStored('zenmode', true),
        fontSize: parseFloat(getStored('fontsize', 2.8)) || 2.8,
        autoTTS: getStored('autotts', true),
        furiganaBlur: getStored('furigana', true),
        timerDuration: parseInt(getStored('timer', 0), 10) || 0, // 0 = off, 3, 5, 10
        autoStar: getStored('autostar', true),
        autoAdvance: getStored('autoadvance', true),
        audioFeedback: getStored('audiofeedback', true),
        dictSource: getStored('dictsource', 'jisho'), // 'jisho' | 'mazii'
        oneHandMouse: getStored('onehandmouse', false) // false = normal mouse, true = buttons 0/1/2 trigger options
    };

    // Runtime state tracking
    let currentCardSignature = '';
    let currentTimerId = null;
    let timerStartTime = 0;
    let hasAnsweredCurrentCard = false;
    let lastMiddleClickTime = 0;
    let activeCardElement = null;

    // =========================================================================
    // 2. ROUTE & MODE DETECTION MODULE
    // =========================================================================
    function isStudyRoute() {
        const path = window.location.pathname.toLowerCase();
        // True only for active study sessions (e.g. /study/..., /learn, /test, /review)
        if (path.includes('/study/')) return true;
        if (path.endsWith('/learn') || path.endsWith('/test') || path.endsWith('/review') || path.endsWith('/practice-test')) return true;
        // Exclude deck landing/overview page (/flashcards/<id> without /study/)
        if (path.startsWith('/flashcards/') && !path.includes('/study/')) {
            return false;
        }
        // Fallback: Check if study card element is present in DOM
        if (document.querySelector('.studyPage-module__2Yqjuq__flashcardCard, div[data-virtuoso-scroller="true"]')) {
            return true;
        }
        return false;
    }

    function getStudyMode() {
        const path = window.location.pathname.toLowerCase();
        if (path.includes('/test')) return 'test';
        if (path.includes('/learn')) return 'learn';
        if (path.includes('/review')) return 'review';
        if (path.includes('/study/flashcards')) return 'flashcards';
        return isStudyRoute() ? 'study' : 'none';
    }

    function syncZenMode() {
        const active = state.enabled && state.zenMode && isStudyRoute();
        document.body.classList.toggle('zen-focus-mode', active);
        const mode = getStudyMode();
        document.body.classList.toggle('zen-mode-test', mode === 'test');
        if (hudBar) {
            hudBar.style.display = (state.enabled && isStudyRoute()) ? 'flex' : 'none';
        }
    }

    // =========================================================================
    // 3. STYLE INJECTION & THEME MODULE
    // =========================================================================
    const styleEl = document.createElement('style');
    styleEl.id = 'knowt-zen-suite-styles';
    document.head.appendChild(styleEl);

    function updateStyles() {
        styleEl.textContent = `
            /* ================= Focus Mode Container Overrides ================= */
            body.zen-focus-mode:not(.zen-mode-test) {
                overflow: hidden !important;
            }

            body.zen-focus-mode.zen-mode-test {
                overflow-y: auto !important;
            }

            /* Auto-hide top navbar; revealed smoothly on hover */
            body.zen-focus-mode .studyNavbar-module__ci9FBa__container {
                position: fixed !important;
                top: 0 !important;
                left: 0 !important;
                width: 100% !important;
                opacity: 0 !important;
                pointer-events: none !important;
                transform: translateY(-100%);
                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease !important;
                z-index: 999999 !important;
            }

            body.zen-focus-mode .studyNavbar-module__ci9FBa__container:hover {
                opacity: 1 !important;
                pointer-events: auto !important;
                transform: translateY(0) !important;
            }

            /* Hide extraneous widgets, popups, and decorative elements */
            body.zen-focus-mode button[aria-label="Knowt button"]:has(svg.lucide-keyboard),
            body.zen-focus-mode .intercom-lightweight-app,
            body.zen-focus-mode #popups-container,
            body.zen-focus-mode div[id*="knowt-shield"],
            body.zen-focus-mode button:has(span:contains("Remove ads")),
            body.zen-focus-mode div[id*="rightrail"],
            body.zen-focus-mode div[class*="ad_"] {
                display: none !important;
            }

            /* ================= Learn & Review Layout ================= */
            body.zen-focus-mode .studyPage-module__2Yqjuq__container {
                position: fixed !important;
                top: 0 !important;
                left: 0 !important;
                width: 100vw !important;
                height: 100vh !important;
                max-width: 100vw !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: center !important;
                align-items: center !important;
                background-color: var(--color-bgPrimary) !important;
                z-index: 9999 !important;
                padding: 2rem !important;
                box-sizing: border-box !important;
            }

            /* ================= Practice Test (/test) Zen Layout ================= */
            body.zen-focus-mode .container-module__9FL0WW__mainContainer {
                width: 100% !important;
                max-width: 100vw !important;
                margin: 0 !important;
                padding: 2rem 1rem !important;
                display: flex !important;
                justify-content: center !important;
                align-items: flex-start !important;
                background-color: var(--color-bgPrimary) !important;
                box-sizing: border-box !important;
                overflow-y: auto !important;
                min-height: 100vh !important;
            }

            body.zen-focus-mode .container-module__9FL0WW__innerContainerWidth {
                width: min(92vw, 1100px) !important;
                max-width: 1100px !important;
                margin: 0 auto !important;
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                justify-content: flex-start !important;
            }

            body.zen-focus-mode div[data-virtuoso-scroller="true"] {
                width: 100% !important;
                display: flex !important;
                justify-content: center !important;
                overflow: visible !important;
            }

            /* Test Sidebar: Sleek floating drawer on the left edge */
            body.zen-focus-mode .container-module__9FL0WW__mainContainer > div.breakpoints-module__zbexiG__mdDownDisplayNone {
                position: fixed !important;
                left: 0 !important;
                top: 50% !important;
                transform: translateY(-50%) translateX(-86%);
                transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease !important;
                z-index: 99999 !important;
                opacity: 0.28 !important;
                box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5) !important;
                border-radius: 0 1.6rem 1.6rem 0 !important;
                overflow: hidden !important;
            }

            body.zen-focus-mode .container-module__9FL0WW__mainContainer > div.breakpoints-module__zbexiG__mdDownDisplayNone:hover {
                transform: translateY(-50%) translateX(0) !important;
                opacity: 1 !important;
            }

            /* ================= Universal Flashcard Card ================= */
            body.zen-focus-mode .studyPage-module__2Yqjuq__flashcardCard {
                width: min(92vw, 1100px) !important;
                min-height: min(85vh, 780px) !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: space-between !important;
                box-shadow: 0 12px 35px rgba(0, 0, 0, 0.45) !important;
                position: relative !important;
                transition: box-shadow 0.25s ease, border-color 0.25s ease, transform 0.2s ease !important;
                border: 2px solid transparent !important;
                box-sizing: border-box !important;
            }

            /* Dynamic typography adjustments */
            body.zen-focus-mode .studyPage-module__2Yqjuq__flashcardCard .ProseMirror {
                font-size: ${state.fontSize}rem !important;
                line-height: 1.4 !important;
            }

            body.zen-focus-mode .studyPage-module__2Yqjuq__flashcardCard span.boldGreyText {
                font-size: 1.4rem !important;
                opacity: 0.7;
            }

            /* Enlarged answer buttons */
            body.zen-focus-mode div[class*="optionTemplateColumn"] button,
            body.zen-focus-mode .flashcardWithAnswerInput-module__IzbJIa__optionTemplateColumn button,
            body.zen-focus-mode button[id*="MC_OPTION_"],
            body.zen-focus-mode button[id*="TF_OPTION_"],
            body.zen-focus-mode button.strippedBtn {
                font-size: 1.85rem !important;
                padding: 1.2rem 1.6rem !important;
                transition: transform 0.15s ease, background-color 0.15s ease !important;
            }

            /* Universal Text Selection Unlocked on All Answer Options & Cards */
            button.strippedBtn,
            button.strippedBtn *,
            button[id*="OPTION"],
            button[id*="OPTION"] *,
            div[class*="optionTemplateColumn"] button,
            div[class*="optionTemplateColumn"] button *,
            .studyPage-module__2Yqjuq__flashcardCard,
            .studyPage-module__2Yqjuq__flashcardCard * {
                user-select: text !important;
                -webkit-user-select: text !important;
            }

            /* Text selection cursor for option text areas */
            button.strippedBtn .ProseMirror,
            button.strippedBtn .ProseMirror *,
            button[id*="OPTION"] .ProseMirror,
            button[id*="OPTION"] .ProseMirror *,
            div[class*="optionTemplateColumn"] button .ProseMirror,
            div[class*="optionTemplateColumn"] button .ProseMirror * {
                cursor: text !important;
            }

            /* Keep option number badges, tags, and action buttons non-selectable */
            button.strippedBtn > span:first-child,
            button[id*="OPTION"] > span:first-child,
            .zen-opt-dict-btn,
            .zen-hud-badge {
                user-select: none !important;
                -webkit-user-select: none !important;
                cursor: pointer !important;
            }

            body.zen-focus-mode div[class*="optionTemplateColumn"] button:hover,
            body.zen-focus-mode button[id*="MC_OPTION_"]:hover {
                transform: translateY(-2px) !important;
            }

            /* Option dictionary lookup icon */
            .zen-opt-dict-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                margin-left: auto;
                font-size: 1.3rem;
                padding: 3px 7px;
                border-radius: 6px;
                background: rgba(255, 255, 255, 0.08);
                opacity: 0;
                transition: opacity 0.2s ease, transform 0.15s ease, background 0.15s ease;
                cursor: pointer;
                user-select: none !important;
                -webkit-user-select: none !important;
                color: #ccc;
                flex-shrink: 0;
            }

            button:hover .zen-opt-dict-btn {
                opacity: 0.8;
            }

            .zen-opt-dict-btn:hover {
                opacity: 1 !important;
                background: #50d2c2 !important;
                color: #111 !important;
                transform: scale(1.15);
            }

            /* Floating Quick Search Bubble on Highlighted Text */
            #zen-sel-bubble {
                position: fixed;
                z-index: 99999999;
                display: flex;
                align-items: center;
                gap: 6px;
                background: rgba(18, 24, 38, 0.95);
                border: 1.5px solid #50d2c2;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
                border-radius: 20px;
                padding: 6px 14px;
                color: #fff;
                font-size: 1.3rem;
                font-weight: 600;
                cursor: pointer;
                backdrop-filter: blur(8px);
                transition: transform 0.15s ease, background-color 0.15s ease;
                user-select: none !important;
                -webkit-user-select: none !important;
                animation: zenFadeIn 0.18s ease-out;
            }

            #zen-sel-bubble:hover {
                background: #50d2c2;
                color: #0b0f19;
                transform: scale(1.06);
            }

            /* ================= Feature 2: Furigana Peek / Blur ================= */
            .zen-furigana-blur {
                filter: blur(5.5px) !important;
                opacity: 0.28 !important;
                transition: filter 0.22s ease, opacity 0.22s ease !important;
                cursor: pointer !important;
                user-select: none !important;
                display: inline-block !important;
                padding: 0 2px !important;
                border-radius: 4px !important;
            }

            .zen-furigana-blur:hover,
            .zen-card-revealed .zen-furigana-blur,
            body.zen-furigana-disabled .zen-furigana-blur {
                filter: blur(0) !important;
                opacity: 1 !important;
                user-select: text !important;
            }

            /* ================= Feature 4: Speed Drill / Flash Timer ================= */
            #zen-timer-bar {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 6px;
                background: rgba(255, 255, 255, 0.08);
                border-radius: 2rem 2rem 0 0;
                overflow: hidden;
                z-index: 100;
                pointer-events: none;
            }

            #zen-timer-fill {
                height: 100%;
                width: 100%;
                background: linear-gradient(90deg, #50d2c2, #4f79e5);
                box-shadow: 0 0 10px rgba(80, 210, 194, 0.7);
                transform-origin: left;
                transition: width 0.05s linear;
            }

            #zen-timer-fill.warning {
                background: linear-gradient(90deg, #ffcc33, #fe9923) !important;
                box-shadow: 0 0 12px rgba(254, 153, 35, 0.8) !important;
            }

            #zen-timer-fill.danger {
                background: linear-gradient(90deg, #f24646, #c83e80) !important;
                box-shadow: 0 0 14px rgba(242, 70, 70, 0.9) !important;
            }

            /* ================= Feature 6: Visual Feedback Animations ================= */
            @keyframes zenPulseCorrect {
                0% { box-shadow: 0 0 0 0 rgba(29, 168, 151, 0.85); border-color: rgba(29, 168, 151, 0.9); }
                60% { box-shadow: 0 0 0 25px rgba(29, 168, 151, 0); border-color: rgba(29, 168, 151, 0.4); }
                100% { box-shadow: 0 0 0 0 rgba(29, 168, 151, 0); border-color: transparent; }
            }

            .zen-correct-pulse {
                animation: zenPulseCorrect 0.65s ease-out !important;
            }

            @keyframes zenShakeIncorrect {
                0%, 100% { transform: translateX(0); }
                15%, 55% { transform: translateX(-9px); }
                35%, 75% { transform: translateX(9px); }
            }

            .zen-incorrect-shake {
                animation: zenShakeIncorrect 0.45s ease-in-out !important;
                border-color: rgba(242, 70, 70, 0.85) !important;
            }

            /* ================= Feature 3: Quick Dictionary Overlay ================= */
            #zen-dict-modal {
                position: fixed;
                top: 50%;
                right: 32px;
                transform: translateY(-50%) scale(0.97);
                width: 480px;
                max-width: 92vw;
                height: 620px;
                max-height: 86vh;
                background: rgba(18, 20, 26, 0.96);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border: 1px solid rgba(255, 255, 255, 0.14);
                border-radius: 18px;
                box-shadow: 0 25px 60px rgba(0, 0, 0, 0.7);
                z-index: 99999999;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                color: #f7f8fa;
                font-family: var(--knowt-font-name, system-ui, -apple-system, sans-serif);
                transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
                opacity: 0;
                pointer-events: none;
            }

            #zen-dict-modal.active {
                opacity: 1;
                pointer-events: auto;
                transform: translateY(-50%) scale(1);
            }

            .zen-dict-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 14px 18px;
                background: rgba(255, 255, 255, 0.04);
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            }

            .zen-dict-title {
                font-size: 1.4rem;
                font-weight: 700;
                display: flex;
                align-items: center;
                gap: 8px;
                color: #50d2c2;
            }

            .zen-dict-actions {
                display: flex;
                align-items: center;
                gap: 8px;
            }

            .zen-dict-tab-btn {
                background: rgba(255, 255, 255, 0.08);
                border: none;
                color: #bbb;
                padding: 5px 10px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 1.2rem;
                transition: background 0.2s, color 0.2s;
            }

            .zen-dict-tab-btn.active, .zen-dict-tab-btn:hover {
                background: #50d2c2;
                color: #111;
                font-weight: 700;
            }

            .zen-dict-close-btn {
                background: transparent;
                border: none;
                color: #888;
                font-size: 1.8rem;
                cursor: pointer;
                padding: 0 6px;
                line-height: 1;
            }

            .zen-dict-close-btn:hover {
                color: #fff;
            }

            .zen-dict-search-box {
                padding: 10px 18px;
                background: rgba(0, 0, 0, 0.2);
                border-bottom: 1px solid rgba(255, 255, 255, 0.06);
                display: flex;
                gap: 8px;
            }

            .zen-dict-input {
                flex: 1;
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 8px;
                padding: 8px 12px;
                color: #fff;
                font-size: 1.4rem;
                outline: none;
            }

            .zen-dict-input:focus {
                border-color: #50d2c2;
            }

            .zen-dict-chips-container {
                padding: 8px 18px;
                background: rgba(0, 0, 0, 0.35);
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                align-items: center;
            }

            .zen-dict-chips-label {
                font-size: 1.15rem;
                color: #888;
                margin-right: 4px;
            }

            .zen-dict-chip {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.12);
                color: #e0e0e0;
                padding: 3px 8px;
                border-radius: 6px;
                font-size: 1.25rem;
                cursor: pointer;
                transition: background 0.15s, color 0.15s, border-color 0.15s;
                user-select: none;
            }

            .zen-dict-chip:hover {
                background: rgba(80, 210, 194, 0.25);
                border-color: #50d2c2;
                color: #50d2c2;
            }

            .zen-dict-content {
                flex: 1;
                overflow-y: auto;
                padding: 16px 18px;
                font-size: 1.4rem;
                line-height: 1.6;
            }

            .zen-dict-entry {
                background: rgba(255, 255, 255, 0.04);
                border-radius: 10px;
                padding: 14px;
                margin-bottom: 12px;
                border: 1px solid rgba(255, 255, 255, 0.06);
            }

            .zen-dict-word {
                font-size: 2.2rem;
                font-weight: 700;
                color: #fff;
                margin-bottom: 4px;
            }

            .zen-dict-reading {
                font-size: 1.4rem;
                color: #50d2c2;
                margin-bottom: 8px;
            }

            .zen-dict-badge {
                display: inline-block;
                background: rgba(79, 121, 229, 0.25);
                color: #a4cae9;
                padding: 2px 8px;
                border-radius: 4px;
                font-size: 1.1rem;
                font-weight: 700;
                margin-right: 6px;
                margin-bottom: 6px;
            }

            .zen-dict-sense {
                margin-top: 8px;
                padding-left: 14px;
                position: relative;
            }

            .zen-dict-sense::before {
                content: "•";
                position: absolute;
                left: 0;
                color: #50d2c2;
            }

            .zen-dict-links {
                display: flex;
                gap: 8px;
                margin-top: 12px;
            }

            .zen-dict-link-btn {
                flex: 1;
                text-align: center;
                background: rgba(255, 255, 255, 0.06);
                border: 1px solid rgba(255, 255, 255, 0.1);
                color: #a4cae9;
                text-decoration: none;
                padding: 8px 12px;
                border-radius: 8px;
                font-size: 1.25rem;
                font-weight: 600;
                transition: background 0.2s;
            }

            .zen-dict-link-btn:hover {
                background: rgba(80, 210, 194, 0.2);
                color: #fff;
            }

            /* ================= Minimalist Interactive HUD ================= */
            #zen-hud-bar {
                position: fixed;
                bottom: 12px;
                right: 18px;
                background: rgba(16, 18, 24, 0.84);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                border: 1px solid rgba(255, 255, 255, 0.1);
                color: #aaa;
                padding: 6px 12px;
                border-radius: 12px;
                font-size: 12px;
                font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
                z-index: 9999998;
                display: flex;
                align-items: center;
                gap: 8px;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
                transition: opacity 0.3s ease;
                opacity: 0.45;
                user-select: none;
            }

            #zen-hud-bar:hover {
                opacity: 1 !important;
            }

            .zen-hud-badge {
                padding: 3px 8px;
                border-radius: 6px;
                background: rgba(255, 255, 255, 0.06);
                cursor: pointer;
                transition: background 0.18s, color 0.18s;
                display: inline-flex;
                align-items: center;
                gap: 4px;
            }

            .zen-hud-badge:hover {
                background: rgba(255, 255, 255, 0.16);
                color: #fff;
            }

            .zen-hud-badge.active {
                background: rgba(80, 210, 194, 0.22);
                color: #50d2c2;
                font-weight: bold;
            }

            /* Brief floating notification toast */
            #zen-toast {
                position: fixed;
                top: 24px;
                left: 50%;
                transform: translateX(-50%) translateY(-20px);
                background: rgba(20, 24, 33, 0.92);
                backdrop-filter: blur(10px);
                border: 1px solid rgba(80, 210, 194, 0.4);
                color: #fff;
                padding: 8px 20px;
                border-radius: 30px;
                font-size: 13px;
                font-family: sans-serif;
                font-weight: 600;
                z-index: 99999999;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
                opacity: 0;
                pointer-events: none;
                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease;
            }

            #zen-toast.show {
                opacity: 1;
                transform: translateX(-50%) translateY(0);
            }
        `;
    }

    // Apply Zen class
    if (state.zenMode) {
        document.body.classList.add('zen-focus-mode');
    }
    if (!state.furiganaBlur) {
        document.body.classList.add('zen-furigana-disabled');
    }
    updateStyles();

    // Toast notification helper
    let toastTimeout = null;
    function showToast(msg) {
        let toast = document.getElementById('zen-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'zen-toast';
            document.body.appendChild(toast);
        }
        toast.textContent = msg;
        toast.classList.add('show');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
        }, 2200);
    }

    // =========================================================================
    // 4. SYNTHETIC AUDIO FEEDBACK MODULE (Web Audio API)
    // =========================================================================
    let audioCtx = null;
    function getAudioContext() {
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) audioCtx = new AudioContextClass();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        return audioCtx;
    }

    function playAudio(type) {
        if (!state.audioFeedback) return;
        try {
            const ctx = getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;

            if (type === 'correct') {
                // Dual chime: D5 (587Hz) -> A5 (880Hz)
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(587.33, now);
                osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
                gain.gain.setValueAtTime(0.12, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.29);
            } else if (type === 'incorrect') {
                // Subtle soft buzz: A3 (220Hz) -> 140Hz
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(220, now);
                osc.frequency.linearRampToValueAtTime(140, now + 0.22);
                gain.gain.setValueAtTime(0.16, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.25);
            } else if (type === 'timeout') {
                // Warning alert beep
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(440, now);
                osc.frequency.setValueAtTime(554.37, now + 0.1);
                gain.gain.setValueAtTime(0.14, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.25);
            }
        } catch (e) {
            // Audio context not allowed without interaction
        }
    }

    // =========================================================================
    // 5. CARD OBSERVER & LIFECYCLE CONTROLLER
    // =========================================================================

    // Query active card element across modes (Learn, Test, Review, Flashcards)
    function getActiveCard() {
        const mode = getStudyMode();

        if (mode === 'test') {
            const virtuosoCards = Array.from(document.querySelectorAll('.studyPage-module__2Yqjuq__flashcardCard'));
            for (const c of virtuosoCards) {
                const rect = c.getBoundingClientRect();
                if (rect.top >= -100 && rect.bottom <= window.innerHeight + 250) {
                    return c;
                }
            }
            if (virtuosoCards.length > 0) return virtuosoCards[0];
        }

        if (mode === 'flashcards') {
            const swiperActive = document.querySelector('.swiper-slide-active .studyPage-module__2Yqjuq__flashcardCard');
            if (swiperActive) return swiperActive;
        }

        return document.querySelector('.studyPage-module__2Yqjuq__flashcardCard') ||
            document.querySelector('div[class*="flashcardCard"]');
    }

    // Query active question options (multiple-choice or True/False)
    function getAnswerOptions() {
        const card = getActiveCard();
        if (!card) return [];

        const container = card.querySelector('div[class*="optionTemplateColumn"]') ||
            card.querySelector('div[class*="flashcardWithAnswerInput"]') ||
            card;

        const allButtons = Array.from(container.querySelectorAll('button[id*="MC_OPTION_"], button[id*="TF_OPTION_"], button[class*="strippedBtn"]'));

        // Filter to ensure only choice buttons are targeted
        return allButtons.filter(b => {
            const id = b.id || '';
            const cls = b.className || '';
            return id.includes('OPTION') || cls.includes('strippedBtn');
        });
    }

    // Speech Synthesis Engine for reliable Japanese pronunciation
    function speakJapanese(text) {
        if (!window.speechSynthesis) return;
        try {
            window.speechSynthesis.cancel();
            const clean = extractSearchTerm(text);
            if (!clean) return;
            const u = new SpeechSynthesisUtterance(clean);
            u.lang = 'ja-JP';
            u.rate = 0.95;
            const voices = window.speechSynthesis.getVoices();
            const jaVoice = voices.find(v => v.lang.startsWith('ja') || v.lang.includes('JP'));
            if (jaVoice) u.voice = jaVoice;
            window.speechSynthesis.speak(u);
        } catch (e) {
            console.error('[Knowt Zenith] Speech synthesis error:', e);
        }
    }

    // Feature 1: Trigger Speaker / Text-to-Speech (Native Knowt + Web Speech fallback)
    function triggerTTS(card) {
        if (!state.enabled || !isStudyRoute()) return;
        const target = card || getActiveCard();
        if (!target) return;

        // Try Knowt's native audio speaker button
        const volBtn = target.querySelector('button:has(svg.lucide-volume2), button:has(svg.lucide-volume-2), button:has(svg[class*="volume"]), button[aria-label*="audio"], button[aria-label*="sound"]');
        let triggeredNative = false;
        if (volBtn) {
            volBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
            volBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
            volBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            if (typeof volBtn.click === 'function') volBtn.click();
            triggeredNative = true;
        }

        // If no native button or in test mode, speak Japanese directly
        if (!triggeredNative) {
            const termEl = target.querySelector('.ProseMirror') || target.querySelector('div[style*="font-size"]');
            if (termEl) {
                speakJapanese(termEl.innerText);
            }
        }
    }

    // Feature 5: Auto-Star Missed Cards
    function starCard(card) {
        if (!state.autoStar) return;
        const target = card || getActiveCard();
        if (!target) return;

        const starBtn = target.querySelector('button:has(svg.lucide-star), button:has(svg[class*="star"])');
        if (!starBtn) return;

        const svg = starBtn.querySelector('svg');
        const fill = svg ? (svg.getAttribute('fill') || '') : '';
        const isStarred = fill && fill !== 'transparent' && fill !== 'none';

        if (!isStarred) {
            starBtn.click();
            showToast('⭐ Auto-starred missed term!');
        }
    }

    // Feature 2: Furigana Peek / Blur text node replacement
    // Requires at least one Japanese kana character inside brackets so English notes like [one's mind] are preserved
    const FURIGANA_REGEX = /([（\(\[［【]\s*[^）\)\]］】]*[\u3040-\u309f\u30a0-\u30ff][^）\)\]］】]*\s*[）\)\]］】])/g;

    let isBlurring = false;
    function applyFuriganaBlur(card) {
        if (!state.furiganaBlur || isBlurring) return;

        const targetCards = card ? [card] : Array.from(document.querySelectorAll('.studyPage-module__2Yqjuq__flashcardCard, div[class*="flashcardCard"]'));
        if (targetCards.length === 0) return;

        isBlurring = true;
        try {
            targetCards.forEach(targetCard => {
                const walker = document.createTreeWalker(
                    targetCard,
                    NodeFilter.SHOW_TEXT,
                    {
                        acceptNode: function (node) {
                            const val = node.nodeValue;
                            if (!val || !val.trim()) return NodeFilter.FILTER_REJECT;

                            const parent = node.parentElement;
                            if (!parent) return NodeFilter.FILTER_REJECT;

                            // Skip if already inside a blurred span or utility elements
                            if (
                                parent.classList.contains('zen-furigana-blur') ||
                                parent.closest('.zen-furigana-blur') ||
                                parent.closest('#zen-dict-modal') ||
                                parent.closest('#zen-hud-bar') ||
                                parent.closest('#zen-timer-bar') ||
                                parent.closest('#zen-toast')
                            ) {
                                return NodeFilter.FILTER_REJECT;
                            }

                            FURIGANA_REGEX.lastIndex = 0;
                            if (FURIGANA_REGEX.test(val)) {
                                FURIGANA_REGEX.lastIndex = 0;
                                return NodeFilter.FILTER_ACCEPT;
                            }
                            FURIGANA_REGEX.lastIndex = 0;
                            return NodeFilter.FILTER_SKIP;
                        }
                    },
                    false
                );

                const nodesToProcess = [];
                let node;
                while ((node = walker.nextNode())) {
                    nodesToProcess.push(node);
                }

                nodesToProcess.forEach(textNode => {
                    const text = textNode.nodeValue;
                    FURIGANA_REGEX.lastIndex = 0;
                    if (!FURIGANA_REGEX.test(text)) return;
                    FURIGANA_REGEX.lastIndex = 0;

                    const fragment = document.createDocumentFragment();
                    let lastIndex = 0;
                    let match;

                    while ((match = FURIGANA_REGEX.exec(text)) !== null) {
                        if (match.index > lastIndex) {
                            fragment.appendChild(document.createTextNode(text.substring(lastIndex, match.index)));
                        }

                        const blurSpan = document.createElement('span');
                        blurSpan.className = 'zen-furigana-blur';
                        blurSpan.title = 'Hover to reveal reading';
                        blurSpan.textContent = match[0];
                        blurSpan.addEventListener('click', (e) => {
                            e.stopPropagation();
                            blurSpan.style.filter = 'blur(0)';
                            blurSpan.style.opacity = '1';
                        });
                        fragment.appendChild(blurSpan);

                        lastIndex = FURIGANA_REGEX.lastIndex;
                    }

                    if (lastIndex < text.length) {
                        fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
                    }

                    if (textNode.parentNode) {
                        textNode.parentNode.replaceChild(fragment, textNode);
                    }
                });
            });
        } catch (e) {
            console.error('[Knowt Zenith] Furigana blur error:', e);
        } finally {
            isBlurring = false;
        }
    }

    // Feature 4: Speed Drill / Flash Timer countdown
    function startTimer(card, durationSec) {
        stopTimer();
        if (!card || durationSec <= 0) return;

        let bar = card.querySelector('#zen-timer-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'zen-timer-bar';
            bar.innerHTML = '<div id="zen-timer-fill"></div>';
            card.appendChild(bar);
        }

        const fill = bar.querySelector('#zen-timer-fill');
        if (!fill) return;

        fill.className = '';
        fill.style.width = '100%';
        timerStartTime = performance.now();
        const totalMs = durationSec * 1000;

        function tick(now) {
            if (hasAnsweredCurrentCard) {
                stopTimer();
                return;
            }

            const elapsed = now - timerStartTime;
            const remaining = Math.max(0, totalMs - elapsed);
            const percent = (remaining / totalMs) * 100;

            fill.style.width = percent.toFixed(1) + '%';

            if (percent <= 25) {
                fill.className = 'danger';
            } else if (percent <= 50) {
                fill.className = 'warning';
            }

            if (remaining <= 0) {
                stopTimer();
                playAudio('timeout');
                card.classList.add('zen-incorrect-shake');
                setTimeout(() => card.classList.remove('zen-incorrect-shake'), 600);
                showToast('⏰ Speed drill time out!');
                return;
            }

            currentTimerId = requestAnimationFrame(tick);
        }

        currentTimerId = requestAnimationFrame(tick);
    }

    function stopTimer() {
        if (currentTimerId) {
            cancelAnimationFrame(currentTimerId);
            currentTimerId = null;
        }
        const fill = document.getElementById('zen-timer-fill');
        if (fill) fill.style.width = '0%';
    }

    // Advance to next card / question across all modes
    function triggerNext() {
        if (!state.enabled || !isStudyRoute()) return;
        const mode = getStudyMode();

        // 1. Check for standard Next buttons
        const nextBtn = document.querySelector('button:has(svg.lucide-send)') ||
            document.querySelector('button:has(svg.lucide-arrow-right)') ||
            Array.from(document.querySelectorAll('button')).find(b => {
                const txt = (b.innerText || '').trim().toLowerCase();
                return txt === 'next' || txt === 'tiếp tục' || txt === 'continue';
            });

        if (nextBtn) {
            nextBtn.click();
            return;
        }

        // 2. Check for "Press any key to continue" bar (shown in image-2)
        const continueBar = Array.from(document.querySelectorAll('div, button, span')).find(el => {
            const txt = (el.innerText || '').trim().toLowerCase();
            return txt.includes('press any key to continue') || txt.includes('nhấn phím bất kỳ');
        });

        if (continueBar) {
            const btnInside = continueBar.closest('div').querySelector('button') || continueBar.querySelector('button');
            if (btnInside) { btnInside.click(); return; }
            continueBar.click();
            return;
        }

        // 3. Test Mode: Advance via sidebar question buttons OR scrolling to next question card
        if (mode === 'test') {
            // A. Sidebar buttons
            const sidebar = document.querySelector('.breakpoints-module__zbexiG__mdDownDisplayNone') ||
                document.querySelector('.container-module__9FL0WW__mainContainer > div');
            if (sidebar) {
                const qButtons = Array.from(sidebar.querySelectorAll('button')).filter(b => /^\d+$/.test(b.innerText.trim()));
                if (qButtons.length > 0) {
                    const activeIdx = qButtons.findIndex(b => {
                        return b.classList.contains('knowt-4mbq5n') ||
                            b.getAttribute('aria-current') === 'true';
                    });
                    if (activeIdx !== -1 && activeIdx + 1 < qButtons.length) {
                        qButtons[activeIdx + 1].click();
                        return;
                    }
                }
            }

            // B. Scroll to next card in test list
            const allCards = Array.from(document.querySelectorAll('.studyPage-module__2Yqjuq__flashcardCard, div[id*="qNo#"]'));
            if (allCards.length > 1) {
                const activeCard = getActiveCard();
                const activeIdx = allCards.findIndex(c => c === activeCard || c.contains(activeCard));
                if (activeIdx !== -1 && activeIdx + 1 < allCards.length) {
                    allCards[activeIdx + 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
                    return;
                }
            }

            // C. Smooth scroll down viewport if Virtuoso renders dynamically
            window.scrollBy({ top: window.innerHeight * 0.75, behavior: 'smooth' });
            return;
        }

        // 4. Keyboard Fallback (Space & Enter)
        ['Space', 'Enter'].forEach(code => {
            const ev = new KeyboardEvent('keydown', {
                key: code === 'Space' ? ' ' : 'Enter',
                code: code,
                keyCode: code === 'Space' ? 32 : 13,
                which: code === 'Space' ? 32 : 13,
                bubbles: true,
                cancelable: true
            });
            window.dispatchEvent(ev);
            document.dispatchEvent(ev);
        });
    }

    // Helper: Attach subtle dictionary icon button 🔍 to each answer choice
    function attachDictButtonsToOptions(card) {
        if (!card) return;
        const options = getAnswerOptions();
        options.forEach((opt, idx) => {
            if (opt.querySelector('.zen-opt-dict-btn')) return;
            const btn = document.createElement('span');
            btn.className = 'zen-opt-dict-btn';
            btn.title = `Look up option ${idx + 1} [Shift + ${idx + 1}]`;
            btn.textContent = '';
            btn.addEventListener('mousedown', (e) => {
                e.stopPropagation();
            });
            btn.addEventListener('mouseup', (e) => {
                e.stopPropagation();
            });
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                const term = extractSearchTerm(opt.innerText);
                if (term) openDictionary(term);
            });
            opt.appendChild(btn);
        });
    }

    // Attach answer result monitor on card options
    function attachAnswerMonitor(card) {
        if (!card) return;
        attachDictButtonsToOptions(card);
        const options = getAnswerOptions();

        options.forEach(opt => {
            if (opt.dataset.zenMonitored) return;
            opt.dataset.zenMonitored = 'true';

            opt.addEventListener('click', () => {
                hasAnsweredCurrentCard = true;
                stopTimer();

                // Reveal furigana on card answer
                card.classList.add('zen-card-revealed');

                // Inspect result after Knowt updates state
                setTimeout(() => {
                    checkAnswerFeedback(card);
                }, 220);
            });
        });
    }

    // Feature 5 & 6: Detect Correct/Incorrect and trigger feedback
    function checkAnswerFeedback(card) {
        if (!card) return;

        // Check for Incorrect indicators
        const hasIncorrectText = Array.from(card.querySelectorAll('div, span, p')).some(el => {
            const t = (el.innerText || '').toLowerCase();
            return t.includes('incorrect') || t.includes('study this term') || t.includes('không chính xác');
        });

        const hasDangerBorder = Array.from(card.querySelectorAll('button')).some(b => {
            const style = window.getComputedStyle(b);
            const bc = style.borderColor || '';
            const bg = style.backgroundColor || '';
            return bc.includes('242, 70, 70') || bg.includes('242, 70, 70') ||
                bc.includes('f24646') || bg.includes('f24646');
        });

        const isIncorrect = hasIncorrectText || hasDangerBorder;

        // Check for Correct indicators
        const hasSuccess = Array.from(card.querySelectorAll('button')).some(b => {
            const style = window.getComputedStyle(b);
            const bc = style.borderColor || '';
            const bg = style.backgroundColor || '';
            return bc.includes('29, 168, 151') || bg.includes('29, 168, 151') ||
                bc.includes('1da897') || bg.includes('1da897');
        }) || Array.from(card.querySelectorAll('div, span, p')).some(el => {
            const t = (el.innerText || '').toLowerCase();
            return t.includes('correct') || t.includes('chính xác');
        });

        if (isIncorrect) {
            playAudio('incorrect');
            card.classList.add('zen-incorrect-shake');
            setTimeout(() => card.classList.remove('zen-incorrect-shake'), 600);
            starCard(card);
        } else if (hasSuccess) {
            playAudio('correct');
            card.classList.add('zen-correct-pulse');
            setTimeout(() => card.classList.remove('zen-correct-pulse'), 700);

            // Auto-advance on correct if enabled
            if (state.autoAdvance) {
                setTimeout(() => {
                    triggerNext();
                }, 550);
            }
        }
    }

    // Lifecycle tick: Detects new question arrival
    function handleCardCycle() {
        const card = getActiveCard();
        if (!card) return;

        const termEl = card.querySelector('.ProseMirror') || card.querySelector('div[style*="font-size"]');
        const signature = (termEl ? termEl.innerText.trim() : '') + '_' + getStudyMode();

        if (signature && signature !== currentCardSignature) {
            currentCardSignature = signature;
            hasAnsweredCurrentCard = false;
            activeCardElement = card;

            // Reset card feedback state
            card.classList.remove('zen-correct-pulse', 'zen-incorrect-shake', 'zen-card-revealed');

            // Apply Furigana Blur
            applyFuriganaBlur(card);

            // Trigger Auto TTS with gentle debounce
            if (state.autoTTS) {
                setTimeout(() => {
                    triggerTTS(card);
                }, 260);
            }

            // Start Speed Drill Timer if enabled
            if (state.timerDuration > 0) {
                startTimer(card, state.timerDuration);
            }

            // Bind option monitoring
            attachAnswerMonitor(card);
        }
    }

    // Unified MutationObserver
    let mutationThrottle = null;
    const observer = new MutationObserver(() => {
        if (isBlurring) return;
        if (!mutationThrottle) {
            mutationThrottle = setTimeout(() => {
                mutationThrottle = null;
                handleCardCycle();
                if (state.furiganaBlur) {
                    applyFuriganaBlur();
                }
                attachDictButtonsToOptions(getActiveCard());
            }, 75);
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // =========================================================================
    // 6. QUICK DICTIONARY LOOKUP MODULE (Jisho API + Mazii / Jisho Web)
    // =========================================================================
    let dictModal = null;

    // Helper: Extract clean Japanese search term (strip option numbers, status icons, furigana brackets, spaces)
    function extractSearchTerm(rawText) {
        if (!rawText) return '';
        let text = rawText;
        // Strip option prefixes like "1 ", "2. ", "3  ", or status icons like "❌ ", "✔ "
        text = text.replace(/^[\s❌✔✓✕✖\d.)、\-]+/, '');
        // Strip furigana / reading brackets
        text = text.replace(/[（\(\[［【][\s\S]*?[）\)\]］】]/g, '');
        // Strip non-breaking spaces
        text = text.replace(/\u00a0/g, ' ');
        return text.trim();
    }

    // Track mouse hovered option button for instant lookup on [D]
    let currentHoveredOptionText = '';
    document.addEventListener('mouseover', (e) => {
        const optBtn = e.target.closest('button[id*="MC_OPTION_"], button[id*="TF_OPTION_"], button.strippedBtn, div[class*="optionTemplateColumn"] button');
        if (optBtn) {
            currentHoveredOptionText = extractSearchTerm(optBtn.innerText);
        } else {
            currentHoveredOptionText = '';
        }
    }, { passive: true });

    function createDictionaryModal() {
        dictModal = document.createElement('div');
        dictModal.id = 'zen-dict-modal';
        dictModal.innerHTML = `
            <div class="zen-dict-header">
                <div class="zen-dict-title">
                    <span>📖 Quick Dictionary</span>
                </div>
                <div class="zen-dict-actions">
                    <button class="zen-dict-tab-btn ${state.dictSource === 'jisho' ? 'active' : ''}" id="zen-tab-jisho">Jisho</button>
                    <button class="zen-dict-tab-btn ${state.dictSource === 'mazii' ? 'active' : ''}" id="zen-tab-mazii">Mazii</button>
                    <button class="zen-dict-close-btn" id="zen-dict-close" title="Close [Esc]">×</button>
                </div>
            </div>
            <div class="zen-dict-search-box">
                <input type="text" class="zen-dict-input" id="zen-dict-query" placeholder="Search Japanese term (Kanji, Kana, Romaji)..." />
                <button class="zen-dict-tab-btn active" id="zen-dict-search-btn">Search</button>
            </div>
            <div class="zen-dict-chips-container" id="zen-dict-chips-bar" style="display: none;"></div>
            <div class="zen-dict-content" id="zen-dict-body">
                <div style="color: #888; text-align: center; margin-top: 40px;">Loading dictionary data...</div>
            </div>
        `;
        document.body.appendChild(dictModal);

        // Events
        dictModal.querySelector('#zen-dict-close').onclick = closeDictionary;

        dictModal.querySelector('#zen-tab-jisho').onclick = () => {
            state.dictSource = 'jisho';
            setStored('dictsource', 'jisho');
            updateDictTabs();
            lookupWord(dictModal.querySelector('#zen-dict-query').value);
        };

        dictModal.querySelector('#zen-tab-mazii').onclick = () => {
            state.dictSource = 'mazii';
            setStored('dictsource', 'mazii');
            updateDictTabs();
            lookupWord(dictModal.querySelector('#zen-dict-query').value);
        };

        const input = dictModal.querySelector('#zen-dict-query');
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                lookupWord(input.value);
            }
        });

        dictModal.querySelector('#zen-dict-search-btn').onclick = () => {
            lookupWord(input.value);
        };
    }

    function updateDictTabs() {
        if (!dictModal) return;
        dictModal.querySelector('#zen-tab-jisho').classList.toggle('active', state.dictSource === 'jisho');
        dictModal.querySelector('#zen-tab-mazii').classList.toggle('active', state.dictSource === 'mazii');
    }

    // Populate quick word chips from current card options & term
    function updateDictWordChips() {
        if (!dictModal) return;
        const chipsBar = dictModal.querySelector('#zen-dict-chips-bar');
        if (!chipsBar) return;

        const card = getActiveCard();
        if (!card) {
            chipsBar.style.display = 'none';
            return;
        }

        const words = [];
        const termEl = card.querySelector('.ProseMirror') || card.querySelector('div[style*="font-size"]');
        if (termEl) {
            const clean = extractSearchTerm(termEl.innerText);
            if (clean && /[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9faf]/.test(clean)) {
                words.push({ label: 'Term: ' + clean, term: clean });
            }
        }

        const options = getAnswerOptions();
        options.forEach((opt, idx) => {
            const clean = extractSearchTerm(opt.innerText);
            if (clean && /[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9faf]/.test(clean)) {
                words.push({ label: (idx + 1) + '. ' + clean, term: clean });
            }
        });

        if (words.length === 0) {
            chipsBar.style.display = 'none';
            return;
        }

        chipsBar.style.display = 'flex';
        chipsBar.innerHTML = `<span class="zen-dict-chips-label">🎯 Card Terms:</span>`;

        words.forEach(w => {
            const chip = document.createElement('button');
            chip.className = 'zen-dict-chip';
            chip.textContent = w.label;
            chip.onclick = () => {
                const input = dictModal.querySelector('#zen-dict-query');
                if (input) input.value = w.term;
                lookupWord(w.term);
            };
            chipsBar.appendChild(chip);
        });
    }

    function openDictionary(word) {
        if (!dictModal) createDictionaryModal();
        let query = word;

        if (!query) {
            // Priority 1: User's highlighted/selected text
            const sel = window.getSelection().toString().trim();
            if (sel) {
                query = sel;
            }
            // Priority 2: Word under mouse cursor (hovered option button)
            else if (currentHoveredOptionText) {
                query = currentHoveredOptionText;
            }
            // Priority 3: Current card term (cleaned)
            else {
                const card = getActiveCard();
                if (card) {
                    const termEl = card.querySelector('.ProseMirror') || card.querySelector('div[style*="font-size"]');
                    if (termEl) {
                        query = extractSearchTerm(termEl.innerText);
                    }
                }
            }
        }

        query = query || '';
        hideSelectionBubble();
        dictModal.classList.add('active');
        const input = dictModal.querySelector('#zen-dict-query');
        input.value = query;
        input.focus();

        updateDictWordChips();

        if (query) {
            lookupWord(query);
        }
    }

    function closeDictionary() {
        if (dictModal) {
            dictModal.classList.remove('active');
        }
        hideSelectionBubble();
    }

    function lookupWord(query) {
        if (!query || !query.trim()) return;
        const term = query.trim();
        const body = dictModal.querySelector('#zen-dict-body');
        body.innerHTML = `<div style="text-align: center; color: #50d2c2; margin-top: 40px;">⏳ Looking up "${term}"...</div>`;

        // Direct external links
        const jishoUrl = `https://jisho.org/search/${encodeURIComponent(term)}`;
        const maziiUrl = `https://mazii.net/vi/search/word/ja-vi/${encodeURIComponent(term)}`;

        const linksHtml = `
            <div class="zen-dict-links">
                <a class="zen-dict-link-btn" href="${jishoUrl}" target="_blank" rel="noopener">Open on Jisho.org ↗</a>
                <a class="zen-dict-link-btn" href="${maziiUrl}" target="_blank" rel="noopener">Open on Mazii.net ↗</a>
            </div>
        `;

        // Fetch definition from Jisho API
        const apiUrl = `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(term)}`;

        const handleSuccess = (json) => {
            if (!json || !json.data || json.data.length === 0) {
                body.innerHTML = `
                    <div style="padding: 20px; text-align: center; color: #aaa;">
                        <p style="font-size: 1.6rem; color: #fff; margin-bottom: 8px;">No direct matches found for <b>"${term}"</b></p>
                        <p>You can search directly using external links below:</p>
                        ${linksHtml}
                    </div>
                `;
                return;
            }

            let html = '';
            json.data.slice(0, 4).forEach((item) => {
                const jp = item.japanese && item.japanese[0] ? item.japanese[0] : {};
                const word = jp.word || item.slug || term;
                const reading = jp.reading || '';
                const jlpt = (item.jlpt || []).join(', ') || '';
                const isCommon = item.is_common ? 'Common Word' : '';

                const defs = (item.senses || []).map(s => (s.english_definitions || []).join('; ')).filter(Boolean);

                html += `
                    <div class="zen-dict-entry">
                        <div class="zen-dict-word">${word}</div>
                        ${reading ? `<div class="zen-dict-reading">【${reading}】</div>` : ''}
                        <div>
                            ${jlpt ? `<span class="zen-dict-badge">${jlpt.toUpperCase()}</span>` : ''}
                            ${isCommon ? `<span class="zen-dict-badge" style="background: rgba(80, 210, 194, 0.2); color: #50d2c2;">${isCommon}</span>` : ''}
                        </div>
                        <div style="margin-top: 8px;">
                            ${defs.slice(0, 4).map((d, idx) => `<div class="zen-dict-sense">${idx + 1}. ${d}</div>`).join('')}
                        </div>
                    </div>
                `;
            });

            body.innerHTML = html + linksHtml;
        };

        // Try GM_xmlhttpRequest first (bypasses CORS), fallback to fetch
        if (typeof GM_xmlhttpRequest !== 'undefined') {
            GM_xmlhttpRequest({
                method: 'GET',
                url: apiUrl,
                onload: function (res) {
                    try {
                        const json = JSON.parse(res.responseText);
                        handleSuccess(json);
                    } catch (e) {
                        body.innerHTML = `<div style="padding: 20px;">Error parsing dictionary response. ${linksHtml}</div>`;
                    }
                },
                onerror: function () {
                    body.innerHTML = `<div style="padding: 20px;">Failed to connect to Jisho API. ${linksHtml}</div>`;
                }
            });
        } else {
            fetch(apiUrl)
                .then(r => r.json())
                .then(handleSuccess)
                .catch(() => {
                    body.innerHTML = `
                        <div style="padding: 20px; text-align: center;">
                            <p>Quick lookup via Jisho / Mazii:</p>
                            ${linksHtml}
                        </div>
                    `;
                });
        }
    }

    // =========================================================================
    // 7. INPUT & HOTKEY CONTROLLER (Mouse + Keyboard)
    // =========================================================================

    // Master Power Toggle
    function toggleMasterPower() {
        state.enabled = !state.enabled;
        setStored('enabled', state.enabled);
        syncZenMode();
        updateHUD();
        showToast(state.enabled ? '⚡ Knowt Zenith Enabled [Alt + Z]' : '💤 Knowt Zenith Disabled [Alt + Z]');
    }

    // Keyboard Hotkeys
    window.addEventListener('keydown', (e) => {
        // Master Power Toggle: [Alt + Z] or [Ctrl + Shift + Z]
        if ((e.altKey && e.key.toLowerCase() === 'z') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')) {
            e.preventDefault();
            e.stopPropagation();
            toggleMasterPower();
            return;
        }

        // If script is disabled or not in an active study session, pass all events natively
        if (!state.enabled || !isStudyRoute()) return;

        // Ignore typing in input fields
        if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
            if (e.key === 'Escape') closeDictionary();
            return;
        }

        const key = e.key.toLowerCase();

        // Conflict Protection: When Knowt displays "Press any key to continue" (image-2)
        const isContinueActive = Boolean(
            document.querySelector('button:has(svg.lucide-send)') ||
            Array.from(document.querySelectorAll('div, button, span')).some(el => {
                const t = (el.innerText || '').toLowerCase();
                return t.includes('press any key to continue') || t.includes('nhấn phím bất kỳ');
            })
        );

        const isScriptFeatureKey = ['d', 'r', 'b', 't', 's', 'f', 'm', '[', ']'].includes(key) ||
            ((e.shiftKey || e.altKey) && ['1', '2', '3', '4'].includes(e.key)) ||
            (e.code && e.code.startsWith('Digit') && (e.shiftKey || e.altKey));

        if (isContinueActive && isScriptFeatureKey) {
            // Stop Knowt from prematurely skipping to next question while studying/looking up
            e.stopPropagation();
            e.stopImmediatePropagation();
        }

        // [F]: Toggle Zen Focus Mode
        if (key === 'f') {
            state.zenMode = !state.zenMode;
            setStored('zenmode', state.zenMode);
            syncZenMode();
            updateHUD();
            showToast(state.zenMode ? '🌿 Zen Focus Mode Enabled' : 'Zen Focus Mode Disabled');
        }

        // [M]: Toggle One-Hand Mouse Mode
        if (key === 'm') {
            state.oneHandMouse = !state.oneHandMouse;
            setStored('onehandmouse', state.oneHandMouse);
            updateHUD();
            showToast(state.oneHandMouse ? '🖱️ One-Hand Mouse ON (L/Mid/R = 1/2/3)' : '🖱️ One-Hand Mouse OFF (Standard Mouse)');
        }

        // [R]: Replay Audio pronunciation (Knowt native + Web Speech fallback)
        if (key === 'r') {
            e.preventDefault();
            e.stopPropagation();
            const card = getActiveCard();
            triggerTTS(card);
            if (card) {
                const termEl = card.querySelector('.ProseMirror') || card.querySelector('div[style*="font-size"]');
                if (termEl) speakJapanese(termEl.innerText);
            }
            showToast('🔊 Playing pronunciation');
        }

        // [B]: Toggle Furigana Peek / Blur Mode
        if (key === 'b') {
            state.furiganaBlur = !state.furiganaBlur;
            setStored('furigana', state.furiganaBlur);
            document.body.classList.toggle('zen-furigana-disabled', !state.furiganaBlur);
            if (state.furiganaBlur) applyFuriganaBlur();
            updateHUD();
            showToast(state.furiganaBlur ? '🙈 Furigana Blur Enabled' : '👁️ Furigana Blur Disabled');
        }

        // [T]: Cycle Timer Duration (0s -> 3s -> 5s -> 10s)
        if (key === 't') {
            const nextMap = { 0: 3, 3: 5, 5: 10, 10: 0 };
            state.timerDuration = nextMap[state.timerDuration] !== undefined ? nextMap[state.timerDuration] : 0;
            setStored('timer', state.timerDuration);
            if (state.timerDuration > 0 && !hasAnsweredCurrentCard) {
                startTimer(getActiveCard(), state.timerDuration);
            } else {
                stopTimer();
            }
            updateHUD();
            showToast(state.timerDuration > 0 ? `⏱️ Speed Drill Timer: ${state.timerDuration}s` : '⏱️ Speed Drill Timer Disabled');
        }

        // [S]: Toggle Auto-Star Missed Cards
        if (key === 's') {
            state.autoStar = !state.autoStar;
            setStored('autostar', state.autoStar);
            updateHUD();
            showToast(state.autoStar ? '⭐ Auto-Star Missed Cards Enabled' : '⭐ Auto-Star Missed Cards Disabled');
        }

        // [Shift + 1..4] or [Alt + 1..4]: Instant Dictionary Lookup for Option 1, 2, 3, 4
        const digitMatch = (e.code && e.code.match(/^(?:Digit|Numpad)([1-4])$/)) ||
            (['1', '2', '3', '4'].includes(e.key) ? [null, e.key] : null);
        if ((e.shiftKey || e.altKey) && digitMatch) {
            const optNum = parseInt(digitMatch[1], 10);
            const idx = optNum - 1;
            const options = getAnswerOptions();
            if (options[idx]) {
                e.preventDefault();
                e.stopPropagation();
                const term = extractSearchTerm(options[idx].innerText);
                if (term) {
                    openDictionary(term);
                    showToast(`📖 Looking up Option ${optNum}: ${term}`);
                }
            }
            return;
        }

        // [D]: Open Quick Dictionary Lookup
        if (key === 'd') {
            e.preventDefault();
            if (dictModal && dictModal.classList.contains('active')) {
                closeDictionary();
            } else {
                openDictionary();
            }
        }

        // [Esc]: Close dictionary
        if (e.key === 'Escape') {
            closeDictionary();
            hideSelectionBubble();
        }

        // [ ] ]: Increase font size
        if (e.key === ']') {
            state.fontSize = Math.min(5.2, state.fontSize + 0.2);
            setStored('fontsize', state.fontSize.toFixed(1));
            updateStyles();
            updateHUD();
        }

        // [ [ ]: Decrease font size
        if (e.key === '[') {
            state.fontSize = Math.max(1.6, state.fontSize - 0.2);
            setStored('fontsize', state.fontSize.toFixed(1));
            updateStyles();
            updateHUD();
        }
    }, true);

    // Floating Quick Search Bubble on Text Selection
    let selBubble = null;

    function hideSelectionBubble() {
        if (selBubble) {
            selBubble.remove();
            selBubble = null;
        }
    }

    function showSelectionBubble(x, y, text) {
        hideSelectionBubble();
        if (!text || text.trim().length === 0) return;

        selBubble = document.createElement('div');
        selBubble.id = 'zen-sel-bubble';
        const displayLabel = text.length > 12 ? text.slice(0, 12) + '…' : text;
        selBubble.textContent = `🔍 Search: "${displayLabel}"`;

        const posX = Math.min(window.innerWidth - 190, Math.max(10, x - 50));
        const posY = Math.max(10, y - 45);
        selBubble.style.left = `${posX}px`;
        selBubble.style.top = `${posY}px`;

        selBubble.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            openDictionary(text);
            hideSelectionBubble();
        });
        selBubble.addEventListener('mousedown', (e) => {
            e.stopPropagation();
        });

        document.body.appendChild(selBubble);
    }

    // Drag-Selection Guard: Prevents accidental answer submission when highlighting text
    let isTextDragSelecting = false;
    let mouseDragStartPos = null;

    window.addEventListener('mousedown', (e) => {
        if (!e.target.closest('#zen-sel-bubble')) {
            hideSelectionBubble();
        }
        mouseDragStartPos = { x: e.clientX, y: e.clientY };
        isTextDragSelecting = false;
    }, true);

    window.addEventListener('mouseup', (e) => {
        if (mouseDragStartPos) {
            const dx = e.clientX - mouseDragStartPos.x;
            const dy = e.clientY - mouseDragStartPos.y;
            const dist = Math.hypot(dx, dy);
            const sel = window.getSelection ? window.getSelection().toString().trim() : '';

            if (dist > 5 && sel.length > 0) {
                isTextDragSelecting = true;
                if (e.target.closest('.studyPage-module__2Yqjuq__flashcardCard, button.strippedBtn, div[class*="optionTemplateColumn"]')) {
                    showSelectionBubble(e.clientX, e.clientY, sel);
                }
                setTimeout(() => {
                    isTextDragSelecting = false;
                }, 150);
            }
        }
    }, true);

    window.addEventListener('click', (e) => {
        if (isTextDragSelecting) {
            e.preventDefault();
            e.stopPropagation();
            isTextDragSelecting = false;
            return;
        }
    }, true);

    // Mouse Action Handler (One-hand navigation for Learn, Test, Review)
    function handleMouseAction(e) {
        if (!state.enabled || !isStudyRoute()) return;
        if (!state.zenMode) return;
        if (e.target.closest('.studyNavbar-module__ci9FBa__container')) return;
        if (e.target.closest('#zen-dict-modal')) return;
        if (e.target.closest('#zen-hud-bar')) return;
        if (e.target.closest('.zen-opt-dict-btn')) return;
        if (e.target.closest('#zen-sel-bubble')) return;

        // Button 4 (Forward): Next Card / Advance (Always active in study sessions)
        if (e.button === 4) {
            e.preventDefault();
            e.stopPropagation();
            if (e.type === 'mousedown') triggerNext();
            return;
        }

        // Only hijack standard mouse clicks (left/middle/right) if One-Hand Mouse mode is explicitly turned ON
        if (!state.oneHandMouse) return;

        // If user has highlighted text, ignore mouse nav triggers to prevent unwanted actions
        if (window.getSelection && window.getSelection().toString().trim().length > 0) return;

        const options = getAnswerOptions();

        // Button 3 (Back): Option 4
        if (e.button === 3) {
            e.preventDefault();
            e.stopPropagation();
            if (e.type === 'mousedown' && options.length >= 4) {
                options[3].click();
            }
            return;
        }

        if (e.type !== 'mousedown') return;

        // Button 0 (Left Click): Option 1
        if (e.button === 0) {
            if (!e.target.closest('button') && !e.target.closest('a') && options.length >= 1) {
                options[0].click();
            }
        }
        // Button 1 (Middle Click): Option 2 (or Double Click to Replay TTS)
        else if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            const now = performance.now();
            if (now - lastMiddleClickTime < 380) {
                triggerTTS();
                showToast('🔊 Replaying pronunciation');
            } else if (options.length >= 2) {
                options[1].click();
            }
            lastMiddleClickTime = now;
        }
        // Button 2 (Right Click): Option 3
        else if (e.button === 2) {
            if (options.length >= 3) {
                e.preventDefault();
                e.stopPropagation();
                options[2].click();
            }
        }
    }

    window.addEventListener('mousedown', handleMouseAction, true);
    window.addEventListener('mouseup', handleMouseAction, true);

    // Suppress context menu when Right Click is mapped to Option 3
    window.addEventListener('contextmenu', (e) => {
        if (!state.zenMode) return;
        if (e.target.closest('#zen-dict-modal')) return;
        const options = getAnswerOptions();
        if (options.length >= 3) {
            e.preventDefault();
        }
    });

    // Suppress autoscroll on special mouse buttons
    window.addEventListener('auxclick', (e) => {
        if ([1, 3, 4].includes(e.button)) {
            e.preventDefault();
            e.stopPropagation();
        }
    });

    // =========================================================================
    // 8. INTERACTIVE ZEN HUD WIDGET MODULE
    // =========================================================================
    let hudBar = null;

    function createHUD() {
        hudBar = document.createElement('div');
        hudBar.id = 'zen-hud-bar';
        document.body.appendChild(hudBar);
        updateHUD();

        let hudTimer;
        const resetFade = () => {
            hudBar.style.opacity = '1';
            clearTimeout(hudTimer);
            hudTimer = setTimeout(() => {
                hudBar.style.opacity = '0.45';
            }, 4500);
        };

        window.addEventListener('mousemove', resetFade, { passive: true });
        resetFade();
    }

    function updateHUD() {
        if (!hudBar) return;
        hudBar.innerHTML = `
            <span class="zen-hud-badge ${state.enabled ? 'active' : ''}" id="hud-power" title="Toggle Master Power [Alt + Z]">
                [Alt+Z] Power: ${state.enabled ? 'ON' : 'OFF'}
            </span>
            <span class="zen-hud-badge ${state.zenMode ? 'active' : ''}" id="hud-zen" title="Toggle Zen Focus Mode [F]">
                [F] Zen: ${state.zenMode ? 'ON' : 'OFF'}
            </span>
            <span class="zen-hud-badge ${state.autoTTS ? 'active' : ''}" id="hud-tts" title="Auto TTS on Card Reveal | Replay: [R]">
                [R] TTS: ${state.autoTTS ? 'ON' : 'OFF'}
            </span>
            <span class="zen-hud-badge ${state.furiganaBlur ? 'active' : ''}" id="hud-blur" title="Blur Japanese Readings in Brackets [B]">
                [B] Furigana: ${state.furiganaBlur ? 'BLUR' : 'OFF'}
            </span>
            <span class="zen-hud-badge ${state.timerDuration > 0 ? 'active' : ''}" id="hud-timer" title="Speed Drill Countdown Timer: 3s / 5s / 10s / OFF [T]">
                [T] Timer: ${state.timerDuration > 0 ? state.timerDuration + 's' : 'OFF'}
            </span>
            <span class="zen-hud-badge ${state.autoStar ? 'active' : ''}" id="hud-star" title="Auto-Star Missed Cards [S]">
                [S] Star: ${state.autoStar ? 'ON' : 'OFF'}
            </span>
            <span class="zen-hud-badge" id="hud-dict" title="Quick Dictionary [D] | Hover option + [D] | [Shift + 1..4] | Select text to search">
                [D] Dict
            </span>
            <span class="zen-hud-badge ${state.oneHandMouse ? 'active' : ''}" id="hud-mouse" title="Toggle One-Hand Mouse (Left/Mid/Right = Options 1/2/3) [M]">
                [M] Mouse: ${state.oneHandMouse ? 'ON' : 'OFF'}
            </span>
            <span class="zen-hud-badge" id="hud-font" title="Adjust Font Size [ / ]">
                Font: ${state.fontSize.toFixed(1)}
            </span>
        `;

        // HUD Click Handlers
        hudBar.querySelector('#hud-power').onclick = () => {
            toggleMasterPower();
        };

        hudBar.querySelector('#hud-zen').onclick = () => {
            state.zenMode = !state.zenMode;
            setStored('zenmode', state.zenMode);
            syncZenMode();
            updateHUD();
        };

        hudBar.querySelector('#hud-tts').onclick = () => {
            state.autoTTS = !state.autoTTS;
            setStored('autotts', state.autoTTS);
            updateHUD();
            showToast(state.autoTTS ? '🔊 Auto TTS Enabled' : '🔇 Auto TTS Disabled');
        };

        hudBar.querySelector('#hud-blur').onclick = () => {
            state.furiganaBlur = !state.furiganaBlur;
            setStored('furigana', state.furiganaBlur);
            document.body.classList.toggle('zen-furigana-disabled', !state.furiganaBlur);
            if (state.furiganaBlur) applyFuriganaBlur();
            updateHUD();
        };

        hudBar.querySelector('#hud-timer').onclick = () => {
            const nextMap = { 0: 3, 3: 5, 5: 10, 10: 0 };
            state.timerDuration = nextMap[state.timerDuration] !== undefined ? nextMap[state.timerDuration] : 0;
            setStored('timer', state.timerDuration);
            if (state.timerDuration > 0 && !hasAnsweredCurrentCard) {
                startTimer(getActiveCard(), state.timerDuration);
            } else {
                stopTimer();
            }
            updateHUD();
        };

        hudBar.querySelector('#hud-star').onclick = () => {
            state.autoStar = !state.autoStar;
            setStored('autostar', state.autoStar);
            updateHUD();
        };

        hudBar.querySelector('#hud-dict').onclick = () => {
            openDictionary();
        };

        hudBar.querySelector('#hud-mouse').onclick = () => {
            state.oneHandMouse = !state.oneHandMouse;
            setStored('onehandmouse', state.oneHandMouse);
            updateHUD();
            showToast(state.oneHandMouse ? '🖱️ One-Hand Mouse ON (L/Mid/R = 1/2/3)' : '🖱️ One-Hand Mouse OFF (Standard Mouse)');
        };

        hudBar.querySelector('#hud-font').onclick = () => {
            state.fontSize = state.fontSize >= 4.0 ? 2.0 : state.fontSize + 0.4;
            setStored('fontsize', state.fontSize.toFixed(1));
            updateStyles();
            updateHUD();
        };
    }

    createHUD();
    syncZenMode();
    handleCardCycle();

    // Route & URL change observer for SPA navigation
    let lastUrl = window.location.href;
    function checkRouteChange() {
        if (window.location.href !== lastUrl) {
            lastUrl = window.location.href;
            syncZenMode();
            handleCardCycle();
        }
    }
    window.addEventListener('popstate', checkRouteChange);
    setInterval(checkRouteChange, 350);

})();