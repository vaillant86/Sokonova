/**
 * Sokonova - Version 3.0.0
 *
 * STANDARD SOKOBAN ASCII:
 * '#' = Wall
 * '@' = Player
 * '$' = Box
 * '.' = Target
 * '*' = Box on Target
 * '+' = Player on Target
 * ' ' = Empty
 *
 * OPTIONAL MECHANICS:
 * '_' / 'p' / 'P' = Pressure plate
 * 'D' / 'd'       = Door controlled by pressure plate
 * 'T' / 't'       = Player-only teleporter pad (paired)
 * 'X' / 'x'       = Single-use trap trigger tile (spawns walls when stepped on)
 * 'N' / 'S' / 'E' / 'W' = Perimeter room gateway (multi-room levels)
 */

const GAME_VERSION = '3.0.0';

// Levels are defined in levels.js as `const levels = [...]`
// Languages are defined in locales/locale-*.js via `window.SOKONOVA_LOCALES`
const levelsList = (typeof levels !== 'undefined') ? levels : [];

// Storage keys
const STARS_STORAGE_KEY = 'sokonova_stars';
const TIMER_ENABLED_STORAGE_KEY = 'sokonova_timer';
const LANG_STORAGE_KEY = 'sokonova_lang';
const THEME_STORAGE_KEY = 'sokonova_theme';
const SOUND_STORAGE_KEY = 'sokonova_sound';

// Gameplay & progression constants
const MAX_UNDOS = 3;
const LEVELS_PER_PAGE = 20;

// Score-based timer rules: every 15 score points above TIMER_BASE_SCORE adds one 10s tier,
// from 30s up to a 180s cap (reached at score 261 and above)
const TIMER_FREE_LEVELS = 10;   // levels 1..10: untimed tutorial & warm-up
const TIMER_MIN_SECONDS = 30;   // minimum time limit (score <= 50)
const TIMER_MAX_SECONDS = 180;  // maximum time limit (3 minutes, reached at score >= 261)
const TIMER_STEP_SECONDS = 10;  // tier increment in seconds
const TIMER_BASE_SCORE = 50;    // highest score still in the 30s tier
const TIMER_SCORE_STEP = 15;    // score points per 10s tier

// Localization & themes
const SUPPORTED_LANGS = ['en', 'it', 'fr', 'es', 'de'];
const THEMES = [
    { id: 'classic', label: 'Classic' },
    { id: 'scifi', label: 'Sci-Fi' },
    { id: 'arcade', label: 'Arcade' },
    { id: 'monument', label: 'Monument' }
];

// Built-in UI strings for settings across all 5 languages
const EXTRA_UI_STRINGS = {
    settingsTitle: { en: 'Settings', it: 'Impostazioni', fr: 'Paramètres', es: 'Ajustes', de: 'Einstellungen' },
    langLabel: { en: 'Language', it: 'Lingua', fr: 'Langue', es: 'Idioma', de: 'Sprache' },
    themeLabel: { en: 'Theme', it: 'Tema', fr: 'Thème', es: 'Tema', de: 'Design' },
    soundLabel: { en: 'Sound', it: 'Audio', fr: 'Son', es: 'Sonido', de: 'Ton' }
};

// Quick start via URL (?level=N or ?livello=N)
const urlParams = new URLSearchParams(window.location.search);
const requestedLevel = parseInt(urlParams.get('level') || urlParams.get('livello'), 10);
const hasDirectLevelParam = !isNaN(requestedLevel) && requestedLevel > 0 && requestedLevel <= levelsList.length;

// Cached DOM references
const UI = {
    homeBtn: document.getElementById('home-btn'),
    homeLabel: document.getElementById('home-label'),
    settingsBtn: document.getElementById('settings-btn'),
    settingsLabel: document.getElementById('settings-label'),
    startOverlay: document.getElementById('start-overlay'),
    startTouchText: document.getElementById('start-touch-text'),
    startKeyboardText: document.getElementById('start-keyboard-text'),
    creditsCreatedBy: document.getElementById('credits-created-by'),
    supportProjectText: document.getElementById('support-project-text'),
    dashboardOverlay: document.getElementById('dashboard-overlay'),
    dashGrid: document.getElementById('dash-grid'),
    dashRangeLabel: document.getElementById('dash-range-label'),
    dashPageStars: document.getElementById('dash-page-stars'),
    dashTotalStars: document.getElementById('dash-total-stars'),
    dashTotalCompleted: document.getElementById('dash-total-completed'),
    dashPrevBtn: document.getElementById('dash-prev-btn'),
    dashNextBtn: document.getElementById('dash-next-btn'),
    dashDots: document.getElementById('dash-dots'),
    levelDisplay: document.getElementById('level-display'),
    bossBadge: document.getElementById('boss-badge'),
    hudControls: document.getElementById('hud-controls'),
    pushesLabel: document.getElementById('pushes-label'),
    pushesDisplay: document.getElementById('pushes-display'),
    timeLabel: document.getElementById('time-label'),
    timerDisplay: document.getElementById('timer-display'),
    undoBtn: document.getElementById('undo-btn'),
    restartBtn: document.getElementById('restart-btn'),
    pauseBtn: document.getElementById('pause-btn'),
    pauseIconPause: document.getElementById('pause-icon-pause'),
    pauseIconPlay: document.getElementById('pause-icon-play'),
    boardWrapper: document.getElementById('board-wrapper'),
    boardEl: document.getElementById('game-board'),
    pauseOverlay: document.getElementById('pause-overlay'),
    pauseOverlayText: document.getElementById('pause-overlay-text'),
    hintBox: document.getElementById('hint-box'),
    hintKeyboard: document.getElementById('hint-keyboard'),
    hintTouch: document.getElementById('hint-touch'),
    modalOverlay: document.getElementById('modal-overlay'),
    modalContent: document.getElementById('modal-content'),
    modalTitle: document.getElementById('modal-title'),
    modalMessage: document.getElementById('modal-message'),
    modalBtn: document.getElementById('modal-btn'),
    settingsOverlay: document.getElementById('settings-modal-overlay'),
    settingsContent: document.getElementById('settings-modal-content'),
    settingsTitle: document.getElementById('settings-title'),
    settingsCloseBtn: document.getElementById('settings-close-btn'),
    optLangLabel: document.getElementById('opt-lang-label'),
    optLangBtn: document.getElementById('opt-lang-btn'),
    optLangValue: document.getElementById('opt-lang-value'),
    optThemeLabel: document.getElementById('opt-theme-label'),
    optThemeBtn: document.getElementById('opt-theme-btn'),
    optThemeValue: document.getElementById('opt-theme-value'),
    optSoundLabel: document.getElementById('opt-sound-label'),
    optSoundBtn: document.getElementById('opt-sound-btn'),
    optSoundValue: document.getElementById('opt-sound-value'),
    optTimerLabel: document.getElementById('opt-timer-label'),
    optTimerBtn: document.getElementById('opt-timer-btn'),
    optTimerValue: document.getElementById('opt-timer-value')
};

// Game state
let currentLevelIndex = hasDirectLevelParam ? requestedLevel - 1 : 0;
let levelSessionId = 0;

let roomsGrid = [];          // Array of 2D char grids, one per room
let activeRoom = 0;          // Currently displayed room index
let grid = [];               // Reference to roomsGrid[activeRoom]
let roomPortals = [];        // Per-room Map("x,y" -> perimeter gateway metadata)
let roomTeleporters = [];    // Per-room Map("x,y" -> { room, x, y } destination pad)
let player = { x: 0, y: 0 };
let plate = null;            // { room, x, y }
let door = null;             // { room, x, y }
let playerDir = 'down';
let pushCount = 0;
let lastMove = null;

// Boss modifiers state (Fog of War & Traps)
let levelHasFog = false;
let roomTraps = [];              // Per-room Map("x,y" -> { x, y, walls, triggered })
let roomSpawnedWalls = [];       // Per-room Set("x,y") of walls spawned by traps
let roomFreshSpawnedWalls = [];  // Per-room Set("x,y") for one-shot spawn animation
let roomAlertWalls = [];         // Per-room Set("x,y") for fog alert pulse on visited tiles
let roomVisited = [];            // Per-room Set("x,y") of explored tiles when fog is active
let fogCanvasEl = null;          // Reusable overlay <canvas> for smooth fog rendering
let fogMaskCanvasEl = null;      // Reusable offscreen <canvas> for fog mask composition

// Undo state
let moveHistory = [];
let undosRemaining = MAX_UNDOS;

// UI & Flow flags
let inputLocked = false;
let gameStarted = false;
let dashboardOpen = false;
let dashboardPage = 0;
let settingsOpen = false;
let pausedBySettings = false;
let modalCallback = null;

// Timer & Pause state
let timerInterval = null;
let timeLimit = 0;
let timeLeft = 0;
let timerStarted = false;
let isPaused = false;
let timerEnabled = true;

// Preferences state
let currentLang = 'en';
let currentThemeIndex = 0;
let soundEnabled = true;
let audioCtx = null;

// Ambient background controller (initialized at bottom)
let startAmbientControl = { start: () => {}, stop: () => {} };

/* =========================================================
   PERSISTENCE & PROGRESSION
   ========================================================= */

function loadSavedStars() {
    try {
        const raw = localStorage.getItem(STARS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
        return {};
    }
}

function saveLevelStars(levelNumber, stars) {
    const saved = loadSavedStars();
    const prev = saved[levelNumber] || 0;
    const isNewBest = stars > prev;
    if (isNewBest) {
        saved[levelNumber] = stars;
        try {
            localStorage.setItem(STARS_STORAGE_KEY, JSON.stringify(saved));
        } catch (_) {}
    }
    return { best: Math.max(prev, stars), isNewBest };
}

function isLevelUnlocked(levelNumber, savedStars = loadSavedStars()) {
    if (levelNumber <= 1) return true;
    return (savedStars[levelNumber - 1] || 0) >= 1 || (savedStars[levelNumber] || 0) >= 1;
}

function getLatestUnlockedLevel(savedStars = loadSavedStars()) {
    let latest = 1;
    for (let lvl = 2; lvl <= levelsList.length; lvl++) {
        if (isLevelUnlocked(lvl, savedStars)) {
            latest = lvl;
        }
    }
    return latest;
}

function calculateEarnedStars(pushes, levelEntry) {
    const minPushes = (levelEntry && typeof levelEntry.minPushes === 'number')
        ? levelEntry.minPushes
        : null;

    if (minPushes === null || pushes <= minPushes) return 3;

    const twoStarLimit = minPushes + Math.max(2, Math.ceil(minPushes * 0.3));
    if (pushes <= twoStarLimit) return 2;

    return 1;
}

function isBossLevel(levelNumber) {
    return levelNumber >= 20 && levelNumber % 20 === 0;
}

/* =========================================================
   LOCALIZATION
   ========================================================= */

function t(key, vars = {}) {
    const locales = window.SOKONOVA_LOCALES || {};
    const dict = locales[currentLang] || locales.en || {};
    const fallback = locales.en || {};
    let str = dict[key] !== undefined ? dict[key] : (fallback[key] !== undefined ? fallback[key] : key);

    for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    return str;
}

function tExtra(key) {
    const locales = window.SOKONOVA_LOCALES || {};
    const dict = locales[currentLang] || {};
    if (dict[key] !== undefined) return dict[key];
    const table = EXTRA_UI_STRINGS[key];
    if (table) return table[currentLang] || table.en;
    return key;
}

function tFallback(key, fallbackText, vars = {}) {
    const val = t(key, vars);
    return val === key ? fallbackText : val;
}

function formatRoomLabel(roomIdx, totalRooms) {
    return tFallback('roomLabel', `Room ${roomIdx + 1}/${totalRooms}`, {
        current: roomIdx + 1,
        total: totalRooms
    });
}

function applyLanguage(lang) {
    currentLang = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
    document.documentElement.lang = currentLang;

    try {
        localStorage.setItem(LANG_STORAGE_KEY, currentLang);
    } catch (_) {}

    const settingsText = tExtra('settingsTitle');
    if (UI.settingsBtn) {
        UI.settingsBtn.title = settingsText;
        UI.settingsBtn.setAttribute('aria-label', settingsText);
    }
    if (UI.settingsTitle) UI.settingsTitle.innerText = settingsText;
    if (UI.optLangLabel) UI.optLangLabel.innerText = tExtra('langLabel');
    if (UI.optLangValue) UI.optLangValue.innerText = currentLang.toUpperCase();
    if (UI.optLangBtn) UI.optLangBtn.title = t('switchLangTitle');
    if (UI.optThemeLabel) UI.optThemeLabel.innerText = tExtra('themeLabel');
    if (UI.optSoundLabel) UI.optSoundLabel.innerText = tExtra('soundLabel');
    if (UI.optTimerLabel) UI.optTimerLabel.innerText = t('timeLabel');
    if (UI.settingsCloseBtn) UI.settingsCloseBtn.innerText = t('modalOk');

    for (const code of SUPPORTED_LANGS) {
        const flagEl = document.getElementById(`flag-${code}`);
        if (flagEl) flagEl.classList.toggle('hidden', currentLang !== code);
    }

    if (UI.homeLabel) UI.homeLabel.innerText = 'HOME';
    if (UI.homeBtn) {
        UI.homeBtn.title = t('homeTitle');
        UI.homeBtn.setAttribute('aria-label', t('homeTitle'));
    }

    if (UI.pushesLabel) UI.pushesLabel.innerText = t('pushesLabel');
    if (UI.timeLabel) UI.timeLabel.innerText = t('timeLabel');

    if (UI.restartBtn) {
        UI.restartBtn.title = t('restartTitle');
        UI.restartBtn.setAttribute('aria-label', t('restartTitle'));
    }

    if (UI.pauseOverlayText) UI.pauseOverlayText.innerText = t('pausedOverlay');

    if (UI.startTouchText) UI.startTouchText.innerText = t('swipeToStart');
    if (UI.startKeyboardText) UI.startKeyboardText.innerText = t('pressAnyKey');
    if (UI.modalBtn) UI.modalBtn.innerText = t('modalOk');

    if (UI.creditsCreatedBy) {
        UI.creditsCreatedBy.textContent = t('creditsCreatedBy');
    }
    if (UI.supportProjectText) {
        UI.supportProjectText.textContent = t('supportProject');
    }

    updateThemeTooltip();
    updateSoundUI();
    updateTimerSettingUI();
    updateUndoUI();
    updatePauseUI();

    if (gameStarted && UI.levelDisplay) {
        UI.levelDisplay.innerText = t('levelLabel', { n: currentLevelIndex + 1 });
        updateRoomBadge();
        updateLevelHint(currentLevelIndex);
    }

    if (dashboardOpen) {
        renderDashboard();
    }
}

function setupLanguage() {
    let saved = null;
    try {
        saved = localStorage.getItem(LANG_STORAGE_KEY);
    } catch (_) {}

    if (SUPPORTED_LANGS.includes(saved)) {
        applyLanguage(saved);
    } else {
        const browserPrefix = (navigator.language || '').toLowerCase().slice(0, 2);
        applyLanguage(SUPPORTED_LANGS.includes(browserPrefix) ? browserPrefix : 'en');
    }

    if (UI.optLangBtn) {
        UI.optLangBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const nextIndex = (SUPPORTED_LANGS.indexOf(currentLang) + 1) % SUPPORTED_LANGS.length;
            applyLanguage(SUPPORTED_LANGS[nextIndex]);
            playSound('move');
        });
    }
}

/* =========================================================
   THEME, INPUT MODE & AUDIO
   ========================================================= */

function detectInputMode() {
    const forced = (urlParams.get('controls') || urlParams.get('controlli') || '').toLowerCase();
    if (forced === 'touch') return 'touch';
    if (forced === 'keyboard' || forced === 'tastiera') return 'keyboard';

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const fine = window.matchMedia('(pointer: fine)').matches;
    const hasTouch = navigator.maxTouchPoints > 0;
    return (coarse || (!fine && hasTouch)) ? 'touch' : 'keyboard';
}

function setupInputMode() {
    document.body.dataset.mode = detectInputMode();
}

function updateThemeTooltip() {
    const theme = THEMES[currentThemeIndex] || THEMES[0];
    if (UI.optThemeBtn) {
        UI.optThemeBtn.title = t('themeTitle', { label: theme.label });
    }
}

function applyTheme(index) {
    currentThemeIndex = index % THEMES.length;
    const theme = THEMES[currentThemeIndex];
    document.body.dataset.theme = theme.id;

    if (UI.optThemeValue) UI.optThemeValue.innerText = theme.label.toUpperCase();
    updateThemeTooltip();

    if (gameStarted && levelHasFog) {
        renderFogCanvas();
    }

    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme.id);
    } catch (_) {}
}

function setupTheme() {
    let saved = null;
    try {
        saved = localStorage.getItem(THEME_STORAGE_KEY);
    } catch (_) {}

    const savedIndex = THEMES.findIndex(item => item.id === saved);
    applyTheme(savedIndex >= 0 ? savedIndex : 0);

    if (UI.optThemeBtn) {
        UI.optThemeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            applyTheme(currentThemeIndex + 1);
            playSound('move');
        });
    }
}

function getAudioContext() {
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
            audioCtx = new AudioContextClass();
        }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function updateSoundUI() {
    if (UI.optSoundValue) {
        UI.optSoundValue.innerText = soundEnabled ? 'ON' : 'OFF';
        UI.optSoundValue.classList.toggle('text-emerald-400', soundEnabled);
        UI.optSoundValue.classList.toggle('text-slate-400', !soundEnabled);
    }
    if (UI.optSoundBtn) {
        UI.optSoundBtn.title = soundEnabled ? t('soundOnTitle') : t('soundOffTitle');
    }
}

function setupSound() {
    try {
        const saved = localStorage.getItem(SOUND_STORAGE_KEY);
        if (saved === 'off') soundEnabled = false;
    } catch (_) {}
    updateSoundUI();
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    try {
        localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? 'on' : 'off');
    } catch (_) {}
    updateSoundUI();
    if (soundEnabled) {
        playSound('move');
    }
}

function playSound(type) {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const themeId = (THEMES[currentThemeIndex] && THEMES[currentThemeIndex].id) || 'classic';

    const playTone = (freqStart, freqEnd, duration, wave, gainPeak, delay = 0, attack = 0.008) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freqStart, now + delay);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), now + delay + duration);
        }

        const startAt = now + delay;
        const safeAttack = Math.min(attack, duration * 0.45);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(gainPeak, startAt + safeAttack);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + duration + 0.015);
    };

    const playFilteredTone = (freqStart, freqEnd, filterStart, filterEnd, duration, wave, gainPeak, delay = 0, q = 3) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        const startAt = now + delay;
        osc.type = wave;
        osc.frequency.setValueAtTime(freqStart, startAt);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), startAt + duration);
        }

        filter.type = 'lowpass';
        filter.Q.setValueAtTime(q, startAt);
        filter.frequency.setValueAtTime(filterStart, startAt);
        if (filterEnd !== filterStart) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(20, filterEnd), startAt + duration);
        }

        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + duration + 0.015);
    };

    if (themeId === 'scifi') {
        if (type === 'move') {
            playFilteredTone(260, 140, 1400, 380, 0.055, 'sawtooth', 0.05, 0, 4);
        } else if (type === 'portal') {
            playFilteredTone(320, 760, 700, 2600, 0.12, 'sawtooth', 0.06, 0, 5);
            playTone(640, 960, 0.11, 'sine', 0.06, 0.04, 0.01);
        } else if (type === 'teleport') {
            playFilteredTone(480, 1280, 900, 3400, 0.14, 'sawtooth', 0.065, 0, 6);
            playTone(960, 420, 0.12, 'triangle', 0.055, 0.05, 0.008);
        } else if (type === 'undo') {
            playFilteredTone(520, 190, 1800, 420, 0.085, 'sawtooth', 0.055, 0, 4);
        } else if (type === 'plateOn') {
            playFilteredTone(340, 680, 900, 2400, 0.08, 'triangle', 0.075, 0, 4);
        } else if (type === 'plateOff') {
            playFilteredTone(620, 290, 2200, 700, 0.08, 'triangle', 0.065, 0, 4);
        } else if (type === 'target') {
            playTone(587.33, 587.33, 0.13, 'triangle', 0.08, 0, 0.01);
            playTone(590.50, 590.50, 0.13, 'sine', 0.06, 0, 0.01);
            playTone(880.00, 880.00, 0.22, 'triangle', 0.09, 0.07, 0.012);
            playTone(884.00, 884.00, 0.22, 'sine', 0.07, 0.07, 0.012);
        } else if (type === 'win') {
            playFilteredTone(523.25, 523.25, 1200, 2800, 0.14, 'sawtooth', 0.06, 0, 3);
            playFilteredTone(659.25, 659.25, 1400, 3000, 0.14, 'sawtooth', 0.06, 0.08, 3);
            playFilteredTone(783.99, 783.99, 1600, 3200, 0.15, 'sawtooth', 0.065, 0.16, 3);
            playTone(1046.50, 1046.50, 0.34, 'sine', 0.11, 0.24, 0.015);
            playTone(1051.00, 1051.00, 0.34, 'triangle', 0.06, 0.24, 0.015);
        } else if (type === 'tick') {
            const isFinalSecond = timeLeft === 1;
            playFilteredTone(isFinalSecond ? 1180 : 880, isFinalSecond ? 980 : 760, 2400, 900, 0.045, 'sawtooth', 0.055, 0, 4);
        } else if (type === 'pause') {
            playFilteredTone(620, 280, 2000, 600, 0.09, 'triangle', 0.06, 0, 3);
        } else if (type === 'resume') {
            playFilteredTone(300, 660, 800, 2200, 0.09, 'triangle', 0.065, 0, 3);
        } else if (type === 'trap') {
            playFilteredTone(190, 58, 1200, 180, 0.22, 'sawtooth', 0.09, 0, 5);
            playTone(110, 52, 0.24, 'triangle', 0.08, 0.02, 0.005);
        }
        return;
    }

    if (themeId === 'arcade') {
        if (type === 'move') {
            playTone(165, 110, 0.038, 'square', 0.045, 0, 0.002);
        } else if (type === 'portal') {
            playTone(330, 330, 0.045, 'square', 0.055, 0, 0.002);
            playTone(494, 494, 0.045, 'square', 0.055, 0.04, 0.002);
            playTone(659, 659, 0.06, 'square', 0.06, 0.08, 0.002);
        } else if (type === 'teleport') {
            playTone(523, 262, 0.04, 'square', 0.055, 0, 0.002);
            playTone(784, 1046, 0.075, 'square', 0.065, 0.038, 0.002);
        } else if (type === 'undo') {
            playTone(392, 392, 0.038, 'square', 0.05, 0, 0.002);
            playTone(262, 262, 0.05, 'square', 0.05, 0.035, 0.002);
        } else if (type === 'plateOn') {
            playTone(440, 440, 0.038, 'square', 0.055, 0, 0.002);
            playTone(587, 587, 0.05, 'square', 0.06, 0.035, 0.002);
        } else if (type === 'plateOff') {
            playTone(587, 587, 0.038, 'square', 0.05, 0, 0.002);
            playTone(440, 440, 0.05, 'square', 0.05, 0.035, 0.002);
        } else if (type === 'target') {
            playTone(659.25, 659.25, 0.065, 'square', 0.07, 0, 0.002);
            playTone(987.77, 987.77, 0.13, 'square', 0.08, 0.06, 0.002);
        } else if (type === 'win') {
            playTone(523.25, 523.25, 0.085, 'square', 0.075, 0, 0.002);
            playTone(659.25, 659.25, 0.085, 'square', 0.075, 0.08, 0.002);
            playTone(783.99, 783.99, 0.085, 'square', 0.075, 0.16, 0.002);
            playTone(1046.50, 1046.50, 0.24, 'square', 0.085, 0.24, 0.002);
        } else if (type === 'tick') {
            const isFinalSecond = timeLeft === 1;
            playTone(isFinalSecond ? 1046 : 784, isFinalSecond ? 1046 : 784, 0.035, 'square', 0.055, 0, 0.002);
        } else if (type === 'pause') {
            playTone(523, 523, 0.04, 'square', 0.055, 0, 0.002);
            playTone(392, 392, 0.06, 'square', 0.055, 0.045, 0.002);
        } else if (type === 'resume') {
            playTone(392, 392, 0.04, 'square', 0.055, 0, 0.002);
            playTone(523, 523, 0.06, 'square', 0.06, 0.045, 0.002);
        } else if (type === 'trap') {
            playTone(220, 110, 0.06, 'square', 0.075, 0, 0.002);
            playTone(130, 55, 0.14, 'square', 0.085, 0.055, 0.002);
        }
        return;
    }

    if (themeId === 'monument') {
        if (type === 'move') {
            playTone(220, 175, 0.07, 'sine', 0.055, 0, 0.014);
        } else if (type === 'portal') {
            playTone(440, 440, 0.18, 'sine', 0.07, 0, 0.018);
            playTone(659.25, 659.25, 0.22, 'sine', 0.065, 0.06, 0.018);
        } else if (type === 'teleport') {
            playTone(523.25, 523.25, 0.18, 'sine', 0.07, 0, 0.016);
            playTone(783.99, 783.99, 0.24, 'sine', 0.075, 0.055, 0.018);
            playTone(1567.98, 1567.98, 0.22, 'sine', 0.025, 0.055, 0.02);
        } else if (type === 'undo') {
            playTone(329.63, 246.94, 0.11, 'sine', 0.065, 0, 0.015);
        } else if (type === 'plateOn') {
            playTone(392.00, 392.00, 0.15, 'sine', 0.07, 0, 0.015);
            playTone(783.99, 783.99, 0.15, 'sine', 0.025, 0, 0.015);
        } else if (type === 'plateOff') {
            playTone(293.66, 293.66, 0.15, 'sine', 0.065, 0, 0.015);
        } else if (type === 'target') {
            playTone(523.25, 523.25, 0.24, 'sine', 0.095, 0, 0.018);
            playTone(1046.50, 1046.50, 0.22, 'sine', 0.03, 0, 0.02);
            playTone(783.99, 783.99, 0.34, 'sine', 0.10, 0.08, 0.02);
        } else if (type === 'win') {
            playTone(523.25, 523.25, 0.32, 'sine', 0.10, 0, 0.02);
            playTone(659.25, 659.25, 0.36, 'sine', 0.10, 0.11, 0.02);
            playTone(783.99, 783.99, 0.44, 'sine', 0.11, 0.22, 0.02);
            playTone(1174.66, 1174.66, 0.52, 'sine', 0.08, 0.33, 0.025);
        } else if (type === 'tick') {
            const isFinalSecond = timeLeft === 1;
            playTone(isFinalSecond ? 880 : 659.25, isFinalSecond ? 880 : 659.25, 0.07, 'sine', 0.07, 0, 0.012);
        } else if (type === 'pause') {
            playTone(440, 329.63, 0.12, 'sine', 0.065, 0, 0.015);
        } else if (type === 'resume') {
            playTone(329.63, 440, 0.12, 'sine', 0.065, 0, 0.015);
        } else if (type === 'trap') {
            playTone(165, 78, 0.22, 'sine', 0.10, 0, 0.01);
            playTone(110, 62, 0.26, 'triangle', 0.07, 0.03, 0.012);
        }
        return;
    }

    // Classic theme
    if (type === 'move') {
        playTone(190, 130, 0.055, 'triangle', 0.07);
    } else if (type === 'portal') {
        playTone(340, 540, 0.085, 'sine', 0.085, 0);
        playTone(540, 680, 0.095, 'sine', 0.075, 0.055);
    } else if (type === 'teleport') {
        playTone(420, 760, 0.075, 'sine', 0.085, 0);
        playTone(620, 980, 0.10, 'triangle', 0.075, 0.045);
    } else if (type === 'undo') {
        playTone(260, 165, 0.075, 'triangle', 0.08);
    } else if (type === 'plateOn') {
        playTone(330, 460, 0.065, 'sine', 0.08);
    } else if (type === 'plateOff') {
        playTone(390, 260, 0.065, 'sine', 0.07);
    } else if (type === 'target') {
        playTone(523.25, 523.25, 0.09, 'sine', 0.11, 0);
        playTone(783.99, 783.99, 0.16, 'sine', 0.12, 0.065);
    } else if (type === 'win') {
        playTone(523.25, 523.25, 0.12, 'triangle', 0.13, 0);
        playTone(659.25, 659.25, 0.12, 'triangle', 0.13, 0.09);
        playTone(783.99, 783.99, 0.26, 'triangle', 0.15, 0.18);
    } else if (type === 'tick') {
        const isFinalSecond = timeLeft === 1;
        playTone(isFinalSecond ? 980 : 740, isFinalSecond ? 880 : 660, 0.045, 'sine', 0.09);
    } else if (type === 'pause') {
        playTone(360, 240, 0.08, 'triangle', 0.075);
    } else if (type === 'resume') {
        playTone(240, 360, 0.08, 'triangle', 0.075);
    } else if (type === 'trap') {
        playTone(180, 68, 0.18, 'sawtooth', 0.08, 0, 0.005);
        playTone(115, 55, 0.22, 'triangle', 0.095, 0.02, 0.008);
    }
}

/* =========================================================
   SETTINGS MODAL & CORNER BUTTONS
   ========================================================= */

function openSettingsModal() {
    if (settingsOpen) return;
    settingsOpen = true;
    pausedBySettings = false;

    if (gameStarted && !inputLocked && !isPaused && timerEnabled && timeLimit > 0 && timerStarted) {
        pausedBySettings = true;
        pauseGame();
    }

    updateSoundUI();
    updateTimerSettingUI();
    applyLanguage(currentLang);
    applyTheme(currentThemeIndex);

    if (UI.settingsOverlay && UI.settingsContent) {
        UI.settingsOverlay.classList.remove('modal-hidden');
        UI.settingsOverlay.classList.add('modal-active');
        UI.settingsContent.classList.remove('scale-95');
        UI.settingsContent.classList.add('scale-100');
    }
}

function closeSettingsModal() {
    if (!settingsOpen) return;
    settingsOpen = false;

    if (UI.settingsOverlay && UI.settingsContent) {
        UI.settingsOverlay.classList.remove('modal-active');
        UI.settingsOverlay.classList.add('modal-hidden');
        UI.settingsContent.classList.remove('scale-100');
        UI.settingsContent.classList.add('scale-95');
    }

    if (pausedBySettings) {
        pausedBySettings = false;
        if (gameStarted && !inputLocked && isPaused && timerEnabled && timeLimit > 0 && timerStarted) {
            resumeGame();
        }
    }
}

function syncCornerButtonsWidth() {
    const rootStyle = document.documentElement.style;
    rootStyle.removeProperty('--corner-btn-w');

    if (window.innerWidth < 640) return;

    let maxW = 0;

    if (UI.settingsBtn && typeof UI.settingsBtn.getBoundingClientRect === 'function') {
        const prevW = UI.settingsBtn.style.width;
        UI.settingsBtn.style.width = 'auto';
        if (UI.settingsLabel) UI.settingsLabel.innerText = 'MENU';
        maxW = Math.max(maxW, Math.ceil(UI.settingsBtn.getBoundingClientRect().width));
        UI.settingsBtn.style.width = prevW;
    }

    if (UI.homeBtn && typeof UI.homeBtn.getBoundingClientRect === 'function') {
        const wasHidden = UI.homeBtn.classList.contains('hidden');
        const prevVisibility = UI.homeBtn.style.visibility;
        const prevHomeWidth = UI.homeBtn.style.width;
        if (wasHidden) {
            UI.homeBtn.style.visibility = 'hidden';
            UI.homeBtn.classList.remove('hidden');
        }
        UI.homeBtn.style.width = 'auto';
        if (UI.homeLabel) UI.homeLabel.innerText = 'HOME';
        maxW = Math.max(maxW, Math.ceil(UI.homeBtn.getBoundingClientRect().width));

        UI.homeBtn.style.width = prevHomeWidth;
        if (wasHidden) {
            UI.homeBtn.classList.add('hidden');
        }
        UI.homeBtn.style.visibility = prevVisibility;
    }

    if (maxW > 0) {
        rootStyle.setProperty('--corner-btn-w', `${maxW}px`);
    }
}

/* =========================================================
   LEVEL MECHANICS: PLATES, DOORS, PORTALS, HINTS
   ========================================================= */

function normalizeCoord(coord, defaultRoom = 0) {
    if (!coord) return null;
    if (Array.isArray(coord)) {
        if (coord.length >= 3) return { room: coord[0], x: coord[1], y: coord[2] };
        if (coord.length >= 2) return { room: defaultRoom, x: coord[0], y: coord[1] };
    }
    if (typeof coord.x === 'number' && typeof coord.y === 'number') {
        return {
            room: typeof coord.room === 'number' ? coord.room : defaultRoom,
            x: coord.x,
            y: coord.y
        };
    }
    return null;
}

function isPlatePressed() {
    if (!plate) return false;
    const rGrid = roomsGrid[plate.room];
    if (!rGrid || !rGrid[plate.y]) return false;
    const cell = rGrid[plate.y][plate.x];
    return cell === '@' || cell === '+' || cell === '$' || cell === '*';
}

function isDoorOpen() {
    if (!door) return true;
    if (isPlatePressed()) return true;
    const rGrid = roomsGrid[door.room];
    const doorCell = (rGrid && rGrid[door.y]) ? rGrid[door.y][door.x] : null;
    return doorCell === '@' || doorCell === '+' || doorCell === '$' || doorCell === '*';
}

function isCellBlockedByDoor(roomIdx, x, y) {
    return Boolean(door && door.room === roomIdx && door.x === x && door.y === y && !isDoorOpen());
}

function resolveGatewayGeometry(rGrid, gx, gy) {
    const h = rGrid.length;
    const w = rGrid[0].length;
    const candidates = [
        { ix: gx - 1, iy: gy, outDx: 1, outDy: 0, arrow: '→' },
        { ix: gx + 1, iy: gy, outDx: -1, outDy: 0, arrow: '←' },
        { ix: gx, iy: gy - 1, outDx: 0, outDy: 1, arrow: '↓' },
        { ix: gx, iy: gy + 1, outDx: 0, outDy: -1, arrow: '↑' }
    ];
    for (const c of candidates) {
        if (c.iy >= 0 && c.iy < h && c.ix >= 0 && c.ix < w) {
            const cell = rGrid[c.iy][c.ix];
            if (cell !== '#' && cell !== 'N' && cell !== 'S' && cell !== 'E' && cell !== 'W') {
                return {
                    innerX: c.ix,
                    innerY: c.iy,
                    outDx: c.outDx,
                    outDy: c.outDy,
                    inDx: -c.outDx,
                    inDy: -c.outDy,
                    arrow: c.arrow
                };
            }
        }
    }
    return null;
}

function getRoomBadge() {
    let badge = document.getElementById('room-badge');
    if (!badge && UI.levelDisplay && UI.levelDisplay.parentElement) {
        badge = document.createElement('span');
        badge.id = 'room-badge';
        badge.className = 'hidden text-[11px] font-mono font-bold tracking-wider uppercase px-2 py-0.5 rounded-md badge-room';
        UI.levelDisplay.parentElement.appendChild(badge);
    }
    return badge;
}

function updateRoomBadge() {
    const badge = getRoomBadge();
    if (!badge) return;
    if (roomsGrid.length > 1) {
        badge.innerText = formatRoomLabel(activeRoom, roomsGrid.length);
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

function revealFogAround(roomIdx, cx, cy, radius = 2) {
    if (!levelHasFog || !roomsGrid[roomIdx]) return;
    const rGrid = roomsGrid[roomIdx];
    const visited = roomVisited[roomIdx];
    if (!visited) return;

    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > radius) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (ny >= 0 && ny < rGrid.length && nx >= 0 && nx < rGrid[ny].length) {
                visited.add(`${nx},${ny}`);
            }
        }
    }
}

function triggerTrapAt(roomIdx, x, y, sessionAtMove) {
    const trapsMap = roomTraps[roomIdx];
    if (!trapsMap) return false;
    const trap = trapsMap.get(`${x},${y}`);
    if (!trap || trap.triggered) return false;

    trap.triggered = true;
    const rGrid = roomsGrid[roomIdx];
    const spawnedSet = roomSpawnedWalls[roomIdx];
    const freshSet = roomFreshSpawnedWalls[roomIdx];
    const alertSet = roomAlertWalls[roomIdx];
    const visitedSet = roomVisited[roomIdx];

    for (const [wx, wy] of trap.walls) {
        if (!rGrid || wy < 0 || wy >= rGrid.length || wx < 0 || wx >= rGrid[wy].length) continue;
        if (rGrid[wy][wx] !== ' ') continue;

        rGrid[wy][wx] = '#';
        const key = `${wx},${wy}`;
        if (spawnedSet) spawnedSet.add(key);
        if (freshSet) {
            freshSet.add(key);
            setTimeout(() => {
                if (sessionAtMove !== levelSessionId) return;
                freshSet.delete(key);
            }, 300);
        }

        const outsideImmediateSight = (activeRoom !== roomIdx) || (Math.abs(wx - player.x) + Math.abs(wy - player.y) > 2);
        if (levelHasFog && visitedSet && visitedSet.has(key) && outsideImmediateSight && alertSet) {
            alertSet.add(key);
            renderFogCanvas();
            setTimeout(() => {
                if (sessionAtMove !== levelSessionId) return;
                alertSet.delete(key);
                render();
            }, 950);
        }
    }

    return true;
}

function updateLevelHint(index) {
    if (!UI.hintBox || !UI.hintKeyboard || !UI.hintTouch) return;

    const hintMap = {
        0: ['hintT0Keyboard', 'hintT0Touch'],
        1: ['hintT1Keyboard', 'hintT1Touch'],
        3: ['hintPlate3Keyboard', 'hintPlate3Touch'],
        5: ['hintTeleport4Keyboard', 'hintTeleport4Touch'],
        7: ['hintMultiRoom5Keyboard', 'hintMultiRoom5Touch'],
        19: ['hintBoss20', 'hintBoss20']
    };

    const keys = hintMap[index];
    if (keys) {
        UI.hintBox.classList.remove('hidden');
        UI.hintKeyboard.innerHTML = t(keys[0]);
        UI.hintTouch.innerHTML = t(keys[1]);
        return;
    }

    UI.hintBox.classList.add('hidden');
}

function loadLevel(index) {
    levelSessionId++;

    if (index >= levelsList.length) {
        document.body.classList.remove('boss-level');
        showModal(t('victoryTitle'), t('victoryMsg'), () => {
            currentLevelIndex = 0;
            loadLevel(0);
        });
        return;
    }

    const levelEntry = levelsList[index];
    const rawRooms = Array.isArray(levelEntry)
        ? [levelEntry]
        : (Array.isArray(levelEntry.rooms) && levelEntry.rooms.length > 0
            ? levelEntry.rooms
            : [levelEntry.map]);

    const levelNumber = index + 1;
    const boss = isBossLevel(levelNumber);

    levelHasFog = Boolean(!Array.isArray(levelEntry) && levelEntry.fog);
    roomsGrid = [];
    roomPortals = rawRooms.map(() => new Map());
    roomTeleporters = rawRooms.map(() => new Map());
    roomTraps = rawRooms.map(() => new Map());
    roomSpawnedWalls = rawRooms.map(() => new Set());
    roomFreshSpawnedWalls = rawRooms.map(() => new Set());
    roomAlertWalls = rawRooms.map(() => new Set());
    roomVisited = rawRooms.map(() => new Set());
    activeRoom = 0;
    plate = Array.isArray(levelEntry) ? null : normalizeCoord(levelEntry.plate, 0);
    door = Array.isArray(levelEntry) ? null : normalizeCoord(levelEntry.door, 0);
    inputLocked = false;
    pausedBySettings = false;
    playerDir = 'down';
    pushCount = 0;
    lastMove = null;
    moveHistory = [];
    undosRemaining = boss ? 0 : MAX_UNDOS;
    if (UI.pushesDisplay) UI.pushesDisplay.innerText = '0';

    const asciiTeleports = [];

    for (let r = 0; r < rawRooms.length; r++) {
        const rawData = rawRooms[r];
        let maxWidth = 0;
        rawData.forEach(row => {
            if (row.length > maxWidth) maxWidth = row.length;
        });

        const rGrid = [];
        for (let y = 0; y < rawData.length; y++) {
            const rowArray = [];
            for (let x = 0; x < maxWidth; x++) {
                let char = rawData[y][x] || ' ';
                if (char === '@' || char === '+') {
                    activeRoom = r;
                    player.x = x;
                    player.y = y;
                } else if (char === '_' || char === 'p' || char === 'P') {
                    plate = { room: r, x, y };
                    char = ' ';
                } else if (char === 'D' || char === 'd') {
                    door = { room: r, x, y };
                    char = ' ';
                } else if (char === 'T' || char === 't') {
                    asciiTeleports.push({ room: r, x, y });
                    char = ' ';
                } else if (char === 'X' || char === 'x') {
                    roomTraps[r].set(`${x},${y}`, { x, y, walls: [], triggered: false });
                    char = ' ';
                } else if (char === '%') {
                    plate = { room: r, x, y };
                    activeRoom = r;
                    player.x = x;
                    player.y = y;
                    char = '@';
                } else if (char === '&') {
                    plate = { room: r, x, y };
                    char = '$';
                } else if (char === 'o') {
                    door = { room: r, x, y };
                    activeRoom = r;
                    player.x = x;
                    player.y = y;
                    char = '@';
                } else if (char === '0') {
                    door = { room: r, x, y };
                    char = '$';
                } else if (char === 'N' || char === 'S' || char === 'E' || char === 'W') {
                    char = '#';
                }
                rowArray.push(char);
            }
            rGrid.push(rowArray);
        }
        roomsGrid.push(rGrid);
    }

    const explicitTraps = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.traps))
        ? levelEntry.traps
        : [];
    for (const tr of explicitTraps) {
        if (!tr || typeof tr.x !== 'number' || typeof tr.y !== 'number') continue;
        const r = typeof tr.room === 'number' ? tr.room : 0;
        if (!roomsGrid[r]) continue;
        const walls = Array.isArray(tr.walls)
            ? tr.walls.filter(w => Array.isArray(w) && w.length >= 2).map(w => [w[0], w[1]])
            : [];
        roomTraps[r].set(`${tr.x},${tr.y}`, { x: tr.x, y: tr.y, walls, triggered: false });
    }

    if (asciiTeleports.length === 2) {
        const [tpA, tpB] = asciiTeleports;
        roomTeleporters[tpA.room].set(`${tpA.x},${tpA.y}`, { room: tpB.room, x: tpB.x, y: tpB.y });
        roomTeleporters[tpB.room].set(`${tpB.x},${tpB.y}`, { room: tpA.room, x: tpA.x, y: tpA.y });
    }

    const explicitTeleports = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.teleports))
        ? levelEntry.teleports
        : [];
    for (const tp of explicitTeleports) {
        if (!tp || !tp.a || !tp.b) continue;
        const aRoom = tp.a.room ?? 0;
        const bRoom = tp.b.room ?? 0;
        if (!roomsGrid[aRoom] || !roomsGrid[bRoom]) continue;
        roomTeleporters[aRoom].set(`${tp.a.x},${tp.a.y}`, { room: bRoom, x: tp.b.x, y: tp.b.y });
        roomTeleporters[bRoom].set(`${tp.b.x},${tp.b.y}`, { room: aRoom, x: tp.a.x, y: tp.a.y });
    }

    const links = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.links))
        ? levelEntry.links
        : [];

    for (const link of links) {
        if (!link || !link.a || !link.b) continue;
        const aRoom = link.a.room ?? 0;
        const bRoom = link.b.room ?? 0;
        if (!roomsGrid[aRoom] || !roomsGrid[bRoom]) continue;

        const geomA = resolveGatewayGeometry(roomsGrid[aRoom], link.a.x, link.a.y);
        const geomB = resolveGatewayGeometry(roomsGrid[bRoom], link.b.x, link.b.y);
        if (!geomA || !geomB) continue;

        roomPortals[aRoom].set(`${link.a.x},${link.a.y}`, {
            x: link.a.x,
            y: link.a.y,
            arrow: geomA.arrow,
            outDx: geomA.outDx,
            outDy: geomA.outDy,
            targetRoom: bRoom,
            targetInnerX: geomB.innerX,
            targetInnerY: geomB.innerY,
            targetInDx: geomB.inDx,
            targetInDy: geomB.inDy
        });

        roomPortals[bRoom].set(`${link.b.x},${link.b.y}`, {
            x: link.b.x,
            y: link.b.y,
            arrow: geomB.arrow,
            outDx: geomB.outDx,
            outDy: geomB.outDy,
            targetRoom: aRoom,
            targetInnerX: geomA.innerX,
            targetInnerY: geomA.innerY,
            targetInDx: geomA.inDx,
            targetInDy: geomA.inDy
        });
    }

    grid = roomsGrid[activeRoom];
    revealFogAround(activeRoom, player.x, player.y, 2);
    applyBoardGridDimensions();

    document.body.classList.toggle('boss-level', boss);
    if (UI.bossBadge) {
        UI.bossBadge.classList.toggle('hidden', !boss);
    }

    if (UI.levelDisplay) UI.levelDisplay.innerText = t('levelLabel', { n: levelNumber });
    updateRoomBadge();
    updateLevelHint(index);

    clearPauseState();
    setupTimer(index, levelEntry);
    updateUndoUI();
    updatePauseUI();
    render();
}

/* =========================================================
   BOARD SIZING, FOG CANVAS & RENDERING
   ========================================================= */

function applyBoardGridDimensions() {
    if (!grid.length || !grid[0].length || !UI.boardEl) return;
    const cols = grid[0].length;
    const rows = grid.length;
    UI.boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    UI.boardEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    updateCellSize();
}

function updateCellSize() {
    if (!grid.length || !grid[0].length || !UI.boardEl) return;
    const cols = grid[0].length;
    const rows = grid.length;
    const boardPad = 24;

    const availW = window.innerWidth - 32 - boardPad;
    const availH = window.innerHeight - 255 - boardPad;

    const cellW = availW / cols;
    const cellH = availH / rows;
    let size = Math.max(24, Math.min(58, Math.floor(Math.min(cellW, cellH))));

    const minBoardWidth = Math.min(320, availW + boardPad);
    if (cols * size + boardPad < minBoardWidth) {
        size = Math.min(68, Math.ceil((minBoardWidth - boardPad) / cols));
    }

    UI.boardEl.style.setProperty('--cell', `${size}px`);

    if (UI.hudControls) {
        const exactBoardWidth = cols * size + boardPad;
        UI.hudControls.style.setProperty('--board-w', `${exactBoardWidth}px`);
    }

    if (gameStarted && levelHasFog) {
        renderFogCanvas();
    }
}

function ensureFogCanvas() {
    if (!UI.boardEl) return null;
    if (!fogCanvasEl) {
        fogCanvasEl = document.createElement('canvas');
        fogCanvasEl.id = 'fog-canvas';
        fogCanvasEl.className = 'fog-canvas-hidden';
    }
    if (fogCanvasEl.parentElement !== UI.boardEl) {
        UI.boardEl.appendChild(fogCanvasEl);
    }
    return fogCanvasEl;
}

function getCellPixelSize() {
    if (!UI.boardEl) return 36;
    const inlineVal = parseFloat(UI.boardEl.style.getPropertyValue('--cell'));
    if (!isNaN(inlineVal) && inlineVal > 0) return inlineVal;
    const computedVal = parseFloat(getComputedStyle(UI.boardEl).getPropertyValue('--cell'));
    return (!isNaN(computedVal) && computedVal > 0) ? computedVal : 36;
}

function readThemeFogConfig() {
    const styles = getComputedStyle(document.body);
    const fogColor = styles.getPropertyValue('--fog-bg').trim() || '#060f0c';

    const unseenRaw = parseFloat(styles.getPropertyValue('--fog-unseen-alpha'));
    const unseenAlpha = !isNaN(unseenRaw) ? Math.max(0, Math.min(1, unseenRaw)) : 0.95;

    const dimRaw = parseFloat(styles.getPropertyValue('--fog-dim-alpha'));
    const dimAlpha = !isNaN(dimRaw) ? Math.max(0, Math.min(1, dimRaw)) : 0.56;

    const softRaw = parseFloat(styles.getPropertyValue('--fog-softness'));
    const softness = !isNaN(softRaw) ? Math.max(0.05, Math.min(0.95, softRaw)) : 0.45;

    const blurRaw = parseFloat(styles.getPropertyValue('--fog-blur'));
    const blurPx = !isNaN(blurRaw) ? Math.max(0, blurRaw) : 5;

    const ringStrokeRaw = styles.getPropertyValue('--fog-ring-stroke').trim();
    const ringStroke = (ringStrokeRaw && ringStrokeRaw !== 'transparent' && ringStrokeRaw !== 'none')
        ? ringStrokeRaw
        : null;

    return {
        fogColor,
        unseenAlpha,
        dimAlpha,
        softness,
        blurPx,
        ringStroke
    };
}

function renderFogCanvas() {
    const fogCanvas = ensureFogCanvas();
    if (!fogCanvas) return;

    if (!levelHasFog || !grid.length || !grid[0].length) {
        fogCanvas.classList.add('fog-canvas-hidden');
        const ctx = fogCanvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
        return;
    }

    const cols = grid[0].length;
    const rows = grid.length;
    const cellSize = getCellPixelSize();
    const width = Math.max(1, Math.round(cols * cellSize));
    const height = Math.max(1, Math.round(rows * cellSize));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (fogCanvas.width !== targetW || fogCanvas.height !== targetH) {
        fogCanvas.width = targetW;
        fogCanvas.height = targetH;
    }
    fogCanvas.style.width = `${width}px`;
    fogCanvas.style.height = `${height}px`;

    const ctx = fogCanvas.getContext('2d');
    if (!ctx) return;

    const cfg = readThemeFogConfig();
    const visitedSet = roomVisited[activeRoom] || new Set();
    const alertWallsSet = roomAlertWalls[activeRoom] || new Set();

    // Offscreen mask with outer padding so blur never fades the outer board perimeter
    const pad = Math.ceil(cfg.blurPx * 2) + 4;
    const maskLogicalW = width + pad * 2;
    const maskLogicalH = height + pad * 2;
    const maskTargetW = Math.max(1, Math.round(maskLogicalW * dpr));
    const maskTargetH = Math.max(1, Math.round(maskLogicalH * dpr));

    if (!fogMaskCanvasEl) {
        fogMaskCanvasEl = document.createElement('canvas');
    }
    if (fogMaskCanvasEl.width !== maskTargetW || fogMaskCanvasEl.height !== maskTargetH) {
        fogMaskCanvasEl.width = maskTargetW;
        fogMaskCanvasEl.height = maskTargetH;
    }

    const mctx = fogMaskCanvasEl.getContext('2d');
    if (!mctx) return;

    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.clearRect(0, 0, maskLogicalW, maskLogicalH);

    // 1. Base layer for unseen cells (covers entire padded mask uniformly)
    mctx.save();
    mctx.globalAlpha = cfg.unseenAlpha;
    mctx.fillStyle = cfg.fogColor;
    mctx.fillRect(0, 0, maskLogicalW, maskLogicalH);
    mctx.restore();

    // 2. Replace explored cells with softer dim veil
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            if (!visitedSet.has(`${x},${y}`)) continue;
            const cx = pad + x * cellSize;
            const cy = pad + y * cellSize;
            mctx.clearRect(cx, cy, cellSize + 0.5, cellSize + 0.5);
            if (cfg.dimAlpha > 0) {
                mctx.save();
                mctx.globalAlpha = cfg.dimAlpha;
                mctx.fillStyle = cfg.fogColor;
                mctx.fillRect(cx, cy, cellSize + 0.5, cellSize + 0.5);
                mctx.restore();
            }
        }
    }

    // 3. Radial visibility cutout around player (same ~2-tile effective sight radius)
    const px = pad + (player.x + 0.5) * cellSize;
    const py = pad + (player.y + 0.5) * cellSize;
    const sightRadius = cellSize * 2.35;
    const innerRadius = sightRadius * Math.max(0.15, 1 - cfg.softness);

    mctx.save();
    mctx.globalCompositeOperation = 'destination-out';
    const grad = mctx.createRadialGradient(px, py, innerRadius, px, py, sightRadius);
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(px, py, sightRadius, 0, Math.PI * 2);
    mctx.fill();
    mctx.restore();

    // 4. Temporary visibility opening on visited tiles when a trap spawns a wall out of sight
    if (alertWallsSet.size > 0) {
        mctx.save();
        mctx.globalCompositeOperation = 'destination-out';
        for (const key of alertWallsSet) {
            const [ax, ay] = key.split(',').map(Number);
            if (!isNaN(ax) && !isNaN(ay)) {
                const wx = pad + (ax + 0.5) * cellSize;
                const wy = pad + (ay + 0.5) * cellSize;
                const alertGrad = mctx.createRadialGradient(wx, wy, cellSize * 0.25, wx, wy, cellSize * 0.85);
                alertGrad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
                alertGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                mctx.fillStyle = alertGrad;
                mctx.beginPath();
                mctx.arc(wx, wy, cellSize * 0.85, 0, Math.PI * 2);
                mctx.fill();
            }
        }
        mctx.restore();
    }

    // 5. Composite onto visible fog canvas with theme-specific blur
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (cfg.blurPx > 0 && 'filter' in ctx) {
        ctx.filter = `blur(${cfg.blurPx}px)`;
    }
    ctx.drawImage(
        fogMaskCanvasEl,
        0,
        0,
        maskTargetW,
        maskTargetH,
        -pad,
        -pad,
        maskLogicalW,
        maskLogicalH
    );
    ctx.restore();

    // 6. Optional subtle theme rim (e.g. Sci-Fi scanner perimeter)
    if (cfg.ringStroke) {
        const localPx = (player.x + 0.5) * cellSize;
        const localPy = (player.y + 0.5) * cellSize;
        ctx.save();
        ctx.strokeStyle = cfg.ringStroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(localPx, localPy, sightRadius * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    fogCanvas.classList.remove('fog-canvas-hidden');
}

function render(withRoomTransition = false) {
    if (!UI.boardEl) return;
    grid = roomsGrid[activeRoom];
    UI.boardEl.innerHTML = '';

    if (withRoomTransition) {
        UI.boardEl.classList.remove('room-transition');
        void UI.boardEl.offsetWidth;
        UI.boardEl.classList.add('room-transition');
    }

    const portalsMap = roomPortals[activeRoom] || new Map();
    const teleportersMap = roomTeleporters[activeRoom] || new Map();
    const trapsMap = roomTraps[activeRoom] || new Map();
    const spawnedSet = roomSpawnedWalls[activeRoom] || new Set();
    const freshSpawnedSet = roomFreshSpawnedWalls[activeRoom] || new Set();
    const alertWallsSet = roomAlertWalls[activeRoom] || new Set();
    const plateActive = isPlatePressed();
    const doorOpened = isDoorOpen();

    for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[y].length; x++) {
            const char = grid[y][x];
            const key = `${x},${y}`;
            const cell = document.createElement('div');
            cell.className = 'cell';

            if (char === '#') {
                cell.classList.add('wall');
                if (y > 0 && grid[y - 1][x] === '#') cell.classList.add('wall-top');
                if (y < grid.length - 1 && grid[y + 1][x] === '#') cell.classList.add('wall-bottom');
                if (x > 0 && grid[y][x - 1] === '#') cell.classList.add('wall-left');
                if (x < grid[y].length - 1 && grid[y][x + 1] === '#') cell.classList.add('wall-right');

                if (spawnedSet.has(key)) {
                    cell.classList.add('wall-spawned');
                    if (freshSpawnedSet.has(key)) cell.classList.add('wall-spawned-new');
                    if (alertWallsSet.has(key)) cell.classList.add('fog-wall-alert');
                }

                const portal = portalsMap.get(key);
                if (portal) {
                    cell.classList.add('portal');
                    cell.dataset.arrow = portal.arrow;
                }
            } else if (char === ' ') {
                cell.classList.add('floor');
            } else if (char === '.') {
                cell.classList.add('target');
            } else if (char === '$') {
                cell.classList.add('box', 'floor');
            } else if (char === '*') {
                cell.classList.add('box-on-target', 'floor');
            } else if (char === '@') {
                cell.classList.add('player', 'floor');
                cell.dataset.dir = playerDir;
            } else if (char === '+') {
                cell.classList.add('player', 'target');
                cell.dataset.dir = playerDir;
            } else {
                cell.classList.add('empty');
            }

            if (teleportersMap.has(key)) {
                cell.classList.add('teleporter');
            }
            const trap = trapsMap.get(key);
            if (trap) {
                cell.classList.add('trap', trap.triggered ? 'trap-triggered' : 'trap-armed');
            }
            if (plate && plate.room === activeRoom && plate.x === x && plate.y === y) {
                cell.classList.add('plate');
                if (plateActive) cell.classList.add('plate-active');
            }
            if (door && door.room === activeRoom && door.x === x && door.y === y) {
                cell.classList.add('door', doorOpened ? 'door-open' : 'door-closed');
            }

            if (lastMove && lastMove.room === activeRoom) {
                const isMovedPlayer = lastMove.playerTo && lastMove.playerTo.x === x && lastMove.playerTo.y === y;
                const isMovedBox = lastMove.boxTo && lastMove.boxTo.room === activeRoom && lastMove.boxTo.x === x && lastMove.boxTo.y === y;

                if (isMovedPlayer || isMovedBox) {
                    cell.style.setProperty('--dx', lastMove.dx);
                    cell.style.setProperty('--dy', lastMove.dy);
                    cell.classList.add(lastMove.boxLanded && isMovedBox ? 'anim-box-lock' : 'anim-slide');
                }
            }

            UI.boardEl.appendChild(cell);
        }
    }

    renderFogCanvas();
}

/* =========================================================
   MOVEMENT, UNDO & WIN CONDITION
   ========================================================= */

function updateUndoUI() {
    if (!UI.undoBtn) return;
    const boss = isBossLevel(currentLevelIndex + 1);
    const canUndo = !boss && !isPaused && !settingsOpen && undosRemaining > 0 && moveHistory.length > 0 && !inputLocked;
    UI.undoBtn.disabled = !canUndo;

    if (boss) {
        UI.undoBtn.title = t('undoBossTitle');
    } else if (undosRemaining > 0) {
        UI.undoBtn.title = t('undoTitle', { left: undosRemaining });
    } else {
        UI.undoBtn.title = t('undoEmptyTitle');
    }
}

function recordMoveSnapshot() {
    if (isBossLevel(currentLevelIndex + 1)) return;
    moveHistory.push({
        roomsGrid: roomsGrid.map(r => r.map(row => [...row])),
        activeRoom,
        player: { x: player.x, y: player.y },
        playerDir,
        pushCount
    });
    if (moveHistory.length > MAX_UNDOS) {
        moveHistory.shift();
    }
}

function undoMove() {
    if (inputLocked || isPaused || settingsOpen || !gameStarted) return;
    if (isBossLevel(currentLevelIndex + 1)) return;
    if (undosRemaining <= 0 || moveHistory.length === 0) return;

    const prev = moveHistory.pop();
    undosRemaining--;

    const roomChanged = activeRoom !== prev.activeRoom;
    roomsGrid = prev.roomsGrid;
    activeRoom = prev.activeRoom;
    grid = roomsGrid[activeRoom];
    player = { x: prev.player.x, y: prev.player.y };
    playerDir = prev.playerDir;
    pushCount = prev.pushCount;
    if (UI.pushesDisplay) UI.pushesDisplay.innerText = pushCount;
    lastMove = null;

    if (roomChanged) {
        applyBoardGridDimensions();
        updateRoomBadge();
    }
    render(roomChanged);
    playSound('undo');
    updateUndoUI();
}

function dirNameFromDelta(dx, dy) {
    if (dy === -1) return 'up';
    if (dy === 1) return 'down';
    if (dx === -1) return 'left';
    return 'right';
}

function updatePlayerDirection(dx, dy) {
    playerDir = dirNameFromDelta(dx, dy);
    const playerEl = UI.boardEl ? UI.boardEl.querySelector('.player') : null;
    if (playerEl) playerEl.dataset.dir = playerDir;
}

function move(dx, dy) {
    updatePlayerDirection(dx, dy);

    const curGrid = roomsGrid[activeRoom];
    const portalsMap = roomPortals[activeRoom] || new Map();
    const newX = player.x + dx;
    const newY = player.y + dy;

    if (newY < 0 || newY >= curGrid.length || newX < 0 || newX >= curGrid[newY].length) return;

    const directPortal = portalsMap.get(`${newX},${newY}`);
    if (directPortal) {
        const dstRoom = directPortal.targetRoom;
        const dstGrid = roomsGrid[dstRoom];
        const dstX = directPortal.targetInnerX;
        const dstY = directPortal.targetInnerY;
        const dstCell = dstGrid[dstY][dstX];

        if ((dstCell === ' ' || dstCell === '.') && !isCellBlockedByDoor(dstRoom, dstX, dstY)) {
            applyStateTransition({
                px: player.x,
                py: player.y,
                pDestRoom: dstRoom,
                pDestX: dstX,
                pDestY: dstY,
                pushedBox: false,
                portalUsed: true,
                arrivalDir: dirNameFromDelta(directPortal.targetInDx, directPortal.targetInDy)
            });
            return;
        }

        if (dstCell === '$' || dstCell === '*') {
            const beyondX = dstX + directPortal.targetInDx;
            const beyondY = dstY + directPortal.targetInDy;
            if (
                beyondY >= 0 && beyondY < dstGrid.length &&
                beyondX >= 0 && beyondX < dstGrid[beyondY].length
            ) {
                const beyondCell = dstGrid[beyondY][beyondX];
                if ((beyondCell === ' ' || beyondCell === '.') && !isCellBlockedByDoor(dstRoom, beyondX, beyondY)) {
                    applyStateTransition({
                        px: player.x,
                        py: player.y,
                        pDestRoom: dstRoom,
                        pDestX: dstX,
                        pDestY: dstY,
                        pushedBox: true,
                        bSrcRoom: dstRoom,
                        bSrcX: dstX,
                        bSrcY: dstY,
                        bDestRoom: dstRoom,
                        bDestX: beyondX,
                        bDestY: beyondY,
                        portalUsed: true,
                        arrivalDir: dirNameFromDelta(directPortal.targetInDx, directPortal.targetInDy)
                    });
                }
            }
        }
        return;
    }

    const targetCell = curGrid[newY][newX];
    if (targetCell === '#' || isCellBlockedByDoor(activeRoom, newX, newY)) return;

    if (targetCell === ' ' || targetCell === '.') {
        applyStateTransition({
            px: player.x,
            py: player.y,
            pDestRoom: activeRoom,
            pDestX: newX,
            pDestY: newY,
            pushedBox: false,
            portalUsed: false
        });
        return;
    }

    if (targetCell === '$' || targetCell === '*') {
        const beyondX = newX + dx;
        const beyondY = newY + dy;

        if (beyondY >= 0 && beyondY < curGrid.length && beyondX >= 0 && beyondX < curGrid[beyondY].length) {
            const boxPortal = portalsMap.get(`${beyondX},${beyondY}`);
            if (boxPortal) {
                const dstRoom = boxPortal.targetRoom;
                const dstGrid = roomsGrid[dstRoom];
                const dstX = boxPortal.targetInnerX;
                const dstY = boxPortal.targetInnerY;
                const dstCell = dstGrid[dstY][dstX];

                if ((dstCell === ' ' || dstCell === '.') && !isCellBlockedByDoor(dstRoom, dstX, dstY)) {
                    applyStateTransition({
                        px: player.x,
                        py: player.y,
                        pDestRoom: activeRoom,
                        pDestX: newX,
                        pDestY: newY,
                        pushedBox: true,
                        bSrcRoom: activeRoom,
                        bSrcX: newX,
                        bSrcY: newY,
                        bDestRoom: dstRoom,
                        bDestX: dstX,
                        bDestY: dstY,
                        portalUsed: true
                    });
                }
                return;
            }

            const beyondCell = curGrid[beyondY][beyondX];
            if ((beyondCell === ' ' || beyondCell === '.') && !isCellBlockedByDoor(activeRoom, beyondX, beyondY)) {
                applyStateTransition({
                    px: player.x,
                    py: player.y,
                    pDestRoom: activeRoom,
                    pDestX: newX,
                    pDestY: newY,
                    pushedBox: true,
                    bSrcRoom: activeRoom,
                    bSrcX: newX,
                    bSrcY: newY,
                    bDestRoom: activeRoom,
                    bDestX: beyondX,
                    bDestY: beyondY,
                    portalUsed: false
                });
            }
        }
    }
}

function applyStateTransition(tr) {
    const sessionAtMove = levelSessionId;
    recordMoveSnapshot();
    startLevelTimer();

    const wasDoorOpen = isDoorOpen();
    const prevRoom = activeRoom;
    const srcGrid = roomsGrid[prevRoom];

    srcGrid[tr.py][tr.px] = (srcGrid[tr.py][tr.px] === '+') ? '.' : ' ';

    if (tr.pushedBox) {
        pushCount++;
        if (UI.pushesDisplay) UI.pushesDisplay.innerText = pushCount;

        const bSrcGrid = roomsGrid[tr.bSrcRoom];
        bSrcGrid[tr.bSrcY][tr.bSrcX] = (bSrcGrid[tr.bSrcY][tr.bSrcX] === '*') ? '.' : ' ';

        const bDestGrid = roomsGrid[tr.bDestRoom];
        const beyondWasTarget = (bDestGrid[tr.bDestY][tr.bDestX] === '.');
        bDestGrid[tr.bDestY][tr.bDestX] = beyondWasTarget ? '*' : '$';
    }

    let finalPRoom = tr.pDestRoom;
    let finalPX = tr.pDestX;
    let finalPY = tr.pDestY;
    let teleported = false;

    const tpMap = roomTeleporters[tr.pDestRoom];
    if (tpMap) {
        const tpDest = tpMap.get(`${tr.pDestX},${tr.pDestY}`);
        if (tpDest) {
            const tpCell = roomsGrid[tpDest.room][tpDest.y][tpDest.x];
            if ((tpCell === ' ' || tpCell === '.') && !isCellBlockedByDoor(tpDest.room, tpDest.x, tpDest.y)) {
                finalPRoom = tpDest.room;
                finalPX = tpDest.x;
                finalPY = tpDest.y;
                teleported = true;
            }
        }
    }

    const pDestGrid = roomsGrid[finalPRoom];
    const destWasTarget = (pDestGrid[finalPY][finalPX] === '.');
    pDestGrid[finalPY][finalPX] = destWasTarget ? '+' : '@';

    activeRoom = finalPRoom;
    grid = roomsGrid[activeRoom];
    player.x = finalPX;
    player.y = finalPY;
    if (tr.arrivalDir) {
        playerDir = tr.arrivalDir;
    }

    revealFogAround(tr.pDestRoom, tr.pDestX, tr.pDestY, 2);
    revealFogAround(finalPRoom, finalPX, finalPY, 2);

    let trapTriggered = triggerTrapAt(tr.pDestRoom, tr.pDestX, tr.pDestY, sessionAtMove);
    if (teleported && (finalPRoom !== tr.pDestRoom || finalPX !== tr.pDestX || finalPY !== tr.pDestY)) {
        if (triggerTrapAt(finalPRoom, finalPX, finalPY, sessionAtMove)) {
            trapTriggered = true;
        }
    }

    const roomChanged = (prevRoom !== activeRoom);
    const nowDoorOpen = isDoorOpen();
    const boxLandedOnTarget = tr.pushedBox && (roomsGrid[tr.bDestRoom][tr.bDestY][tr.bDestX] === '*');

    const finishMove = () => {
        if (!gameStarted || sessionAtMove !== levelSessionId) return;

        if (!roomChanged && !teleported) {
            lastMove = {
                room: activeRoom,
                dx: finalPX - tr.px,
                dy: finalPY - tr.py,
                playerTo: { x: finalPX, y: finalPY },
                boxTo: tr.pushedBox
                    ? { room: tr.bDestRoom, x: tr.bDestX, y: tr.bDestY }
                    : null,
                boxLanded: boxLandedOnTarget
            };
        } else if (!roomChanged && teleported) {
            lastMove = tr.pushedBox
                ? {
                    room: activeRoom,
                    dx: tr.bDestX - tr.bSrcX,
                    dy: tr.bDestY - tr.bSrcY,
                    playerTo: null,
                    boxTo: { room: tr.bDestRoom, x: tr.bDestX, y: tr.bDestY },
                    boxLanded: boxLandedOnTarget
                }
                : null;
        } else {
            lastMove = null;
            applyBoardGridDimensions();
            updateRoomBadge();
        }

        render(roomChanged);

        if (trapTriggered && UI.boardEl) {
            UI.boardEl.classList.remove('board-trap-shake');
            void UI.boardEl.offsetWidth;
            UI.boardEl.classList.add('board-trap-shake');
        }

        if (teleported && UI.boardEl) {
            const destCell = UI.boardEl.children[finalPY * grid[0].length + finalPX];
            if (destCell) {
                destCell.classList.add('player-teleport-in');
                setTimeout(() => destCell.classList.remove('player-teleport-in'), 140);
            }
        }

        if (trapTriggered) {
            playSound('trap');
        }
        if (boxLandedOnTarget) {
            playSound('target');
        } else if (!trapTriggered && !teleported && tr.portalUsed) {
            playSound('portal');
        } else if (!trapTriggered && !teleported && door && wasDoorOpen !== nowDoorOpen) {
            playSound(nowDoorOpen ? 'plateOn' : 'plateOff');
        } else if (!trapTriggered && !teleported) {
            playSound('move');
        }

        lastMove = null;
        inputLocked = false;
        updateUndoUI();
        updatePauseUI();
        checkWinCondition();
    };

    if (teleported) {
        inputLocked = true;
        updatePauseUI();
        playSound('teleport');

        if (prevRoom === tr.pDestRoom && UI.boardEl) {
            const cols = roomsGrid[prevRoom][0].length;
            const entryCell = UI.boardEl.children[tr.pDestY * cols + tr.pDestX];
            if (entryCell) {
                entryCell.classList.add('player', 'player-teleport-out');
                entryCell.dataset.dir = playerDir;
            }
        }

        setTimeout(finishMove, 95);
    } else {
        finishMove();
    }
}

function checkWinCondition() {
    let totalBoxes = 0;
    let unplacedBoxes = 0;

    for (let r = 0; r < roomsGrid.length; r++) {
        const rGrid = roomsGrid[r];
        for (let y = 0; y < rGrid.length; y++) {
            for (let x = 0; x < rGrid[y].length; x++) {
                const cell = rGrid[y][x];
                if (cell === '$') {
                    totalBoxes++;
                    unplacedBoxes++;
                } else if (cell === '*') {
                    totalBoxes++;
                }
            }
        }
    }

    if (totalBoxes > 0 && unplacedBoxes === 0) {
        const winSession = levelSessionId;
        inputLocked = true;
        clearInterval(timerInterval);
        timerInterval = null;
        updateUndoUI();
        updatePauseUI();
        playSound('win');

        playerDir = 'down';
        render();
        const playerEl = UI.boardEl ? UI.boardEl.querySelector('.player') : null;
        if (playerEl) {
            playerEl.dataset.dir = 'down';
            playerEl.classList.add('player-victory');
            const smile = document.createElement('span');
            smile.className = 'victory-smile';
            playerEl.appendChild(smile);
        }

        const completedLevel = currentLevelIndex + 1;
        const levelEntry = levelsList[currentLevelIndex];
        const earnedStars = calculateEarnedStars(pushCount, levelEntry);
        saveLevelStars(completedLevel, earnedStars);

        setTimeout(() => {
            if (!gameStarted || winSession !== levelSessionId) return;

            const isLastLevel = completedLevel >= levelsList.length;
            const wasBoss = isBossLevel(completedLevel);
            const title = isLastLevel
                ? t('victoryTitle')
                : (wasBoss ? t('bossDefeatedTitle') : t('levelCompleteTitle'));
            const msg = isLastLevel
                ? t('victoryMsg')
                : t('levelCompleteMsg');

            showModal(title, msg, () => {
                if (isLastLevel) {
                    goHome();
                } else {
                    currentLevelIndex++;
                    loadLevel(currentLevelIndex);
                }
            }, {
                earned: earnedStars
            });
        }, 750);
    }
}

function restartCurrentLevel() {
    if (isPaused || settingsOpen || !gameStarted) return;
    loadLevel(currentLevelIndex);
}

/* =========================================================
   TIMER & PAUSE MANAGEMENT
   ========================================================= */

function timeLimitForLevel(index, levelEntry) {
    if (!timerEnabled) return null;
    if (index < TIMER_FREE_LEVELS) return null;

    const score = (levelEntry && typeof levelEntry.score === 'number')
        ? levelEntry.score
        : TIMER_BASE_SCORE;

    const maxTiers = Math.floor((TIMER_MAX_SECONDS - TIMER_MIN_SECONDS) / TIMER_STEP_SECONDS);
    const tier = Math.max(
        0,
        Math.min(maxTiers, Math.ceil((score - TIMER_BASE_SCORE) / TIMER_SCORE_STEP))
    );

    return TIMER_MIN_SECONDS + tier * TIMER_STEP_SECONDS;
}

function updateTimerSettingUI() {
    if (!UI.optTimerValue) return;
    UI.optTimerValue.innerText = timerEnabled ? 'ON' : 'OFF';
    UI.optTimerValue.classList.toggle('text-emerald-400', timerEnabled);
    UI.optTimerValue.classList.toggle('text-slate-400', !timerEnabled);
}

function setupTimerSetting() {
    try {
        const saved = localStorage.getItem(TIMER_ENABLED_STORAGE_KEY);
        if (saved === 'off') timerEnabled = false;
    } catch (_) {}
    updateTimerSettingUI();
}

function toggleTimerSetting() {
    timerEnabled = !timerEnabled;
    try {
        localStorage.setItem(TIMER_ENABLED_STORAGE_KEY, timerEnabled ? 'on' : 'off');
    } catch (_) {}
    updateTimerSettingUI();

    if (gameStarted && !inputLocked) {
        const levelEntry = levelsList[currentLevelIndex];
        const prevElapsed = (timeLimit > 0 && timerStarted)
            ? Math.max(0, timeLimit - timeLeft)
            : 0;

        setupTimer(currentLevelIndex, levelEntry);

        if (timerEnabled && timeLimit > 0 && prevElapsed > 0) {
            timeLeft = Math.max(1, timeLimit - prevElapsed);
            timerStarted = true;
            updateTimerUI();
            if (!isPaused && !settingsOpen) {
                runTimerInterval();
            }
        }
    }

    playSound('move');
}

function updatePauseUI() {
    if (!UI.pauseBtn) return;
    const canPause = gameStarted && timerEnabled && timeLimit > 0 && timerStarted && !inputLocked;
    UI.pauseBtn.disabled = !canPause;

    if (UI.pauseIconPause) UI.pauseIconPause.classList.toggle('hidden', isPaused);
    if (UI.pauseIconPlay) UI.pauseIconPlay.classList.toggle('hidden', !isPaused);

    const label = (gameStarted && (!timerEnabled || timeLimit <= 0))
        ? t('pauseUntimedTitle')
        : (isPaused ? t('resumeTitle') : t('pauseTitle'));
    UI.pauseBtn.title = label;
    UI.pauseBtn.setAttribute('aria-label', label);
    UI.pauseBtn.setAttribute('aria-pressed', isPaused ? 'true' : 'false');
}

function clearPauseState() {
    isPaused = false;
    if (UI.boardWrapper) UI.boardWrapper.classList.remove('is-paused');
    if (UI.pauseOverlay) {
        UI.pauseOverlay.classList.remove('pause-active');
        UI.pauseOverlay.classList.add('pause-hidden');
    }
    if (UI.restartBtn) UI.restartBtn.disabled = false;
    updateUndoUI();
    updatePauseUI();
}

function pauseGame() {
    if (!gameStarted || inputLocked || isPaused || !timerEnabled || timeLimit <= 0 || !timerStarted) return;
    isPaused = true;
    clearInterval(timerInterval);
    timerInterval = null;

    if (UI.boardWrapper) UI.boardWrapper.classList.add('is-paused');
    if (UI.pauseOverlay) {
        UI.pauseOverlay.classList.remove('pause-hidden');
        UI.pauseOverlay.classList.add('pause-active');
    }
    if (UI.restartBtn) UI.restartBtn.disabled = true;

    updateUndoUI();
    updatePauseUI();
    playSound('pause');
}

function resumeGame() {
    if (!isPaused) return;
    clearPauseState();
    if (timerEnabled && timerStarted && timeLimit > 0 && !inputLocked && !settingsOpen) {
        runTimerInterval();
    }
    playSound('resume');
}

function togglePause() {
    if (isPaused) {
        resumeGame();
    } else {
        pauseGame();
    }
}

function setupTimer(index, levelEntry) {
    clearInterval(timerInterval);
    timerInterval = null;
    timerStarted = false;

    const limit = timeLimitForLevel(index, levelEntry);

    if (limit === null) {
        timeLimit = 0;
        timeLeft = 0;
        if (UI.timerDisplay) {
            UI.timerDisplay.innerText = '∞';
            UI.timerDisplay.classList.remove('text-red-400');
            UI.timerDisplay.classList.add('text-emerald-400');
        }
    } else {
        timeLimit = limit;
        timeLeft = timeLimit;
        updateTimerUI();
    }
    updatePauseUI();
}

function runTimerInterval() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        if (inputLocked || isPaused || settingsOpen || !timerEnabled) return;

        timeLeft--;
        updateTimerUI();

        if (timeLeft > 0 && timeLeft <= 5) {
            playSound('tick');
        }

        if (timeLeft <= 0) {
            clearInterval(timerInterval);
            timerInterval = null;
            inputLocked = true;
            updateUndoUI();
            updatePauseUI();
            showModal(t('timesUpTitle'), t('timesUpMsg'), () => {
                restartCurrentLevel();
            });
        }
    }, 1000);
}

function startLevelTimer() {
    if (!timerEnabled || timerStarted || timeLimit <= 0) return;
    timerStarted = true;
    runTimerInterval();
}

function updateTimerUI() {
    if (!UI.timerDisplay) return;
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;
    UI.timerDisplay.innerText = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

    if (timeLeft <= Math.ceil(timeLimit / 3)) {
        UI.timerDisplay.classList.remove('text-emerald-400');
        UI.timerDisplay.classList.add('text-red-400');
    } else {
        UI.timerDisplay.classList.remove('text-red-400');
        UI.timerDisplay.classList.add('text-emerald-400');
    }
}

/* =========================================================
   MODALS, NAVIGATION & DASHBOARD
   ========================================================= */

function renderModalStars(starsInfo) {
    if (!UI.modalMessage) return;
    let box = document.getElementById('modal-stars-box');
    if (!box) {
        box = document.createElement('div');
        box.id = 'modal-stars-box';
        UI.modalMessage.parentElement.insertBefore(box, UI.modalMessage);
    }

    if (!starsInfo) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }

    const starPath = 'M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L12 2.4z';
    const delays = ['0.10s', '0.24s', '0.38s'];

    const starsHtml = [1, 2, 3].map((idx) => {
        const earned = idx <= starsInfo.earned;
        return `
            <span class="star-slot ${earned ? 'earned' : ''}" style="--star-delay: ${delays[idx - 1]}">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path class="star-empty" d="${starPath}" stroke-linejoin="round" />
                </svg>
                <svg class="star-fill" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="${starPath}" stroke-linejoin="round" />
                </svg>
            </span>
        `;
    }).join('');

    box.innerHTML = `<div class="modal-stars-row" aria-label="${starsInfo.earned}/3">${starsHtml}</div>`;
    box.classList.remove('hidden');
}

function showModal(title, message, callback, starsInfo = null) {
    if (!UI.modalOverlay || !UI.modalContent) return;
    if (UI.modalTitle) UI.modalTitle.innerText = title;
    if (UI.modalMessage) UI.modalMessage.innerText = message;
    modalCallback = callback;

    renderModalStars(starsInfo);

    UI.modalOverlay.classList.remove('modal-hidden');
    UI.modalOverlay.classList.add('modal-active');
    UI.modalContent.classList.remove('scale-95');
    UI.modalContent.classList.add('scale-100');

    if (UI.modalBtn) UI.modalBtn.focus();
}

function hideModal() {
    if (!UI.modalOverlay || !UI.modalContent) return;
    UI.modalOverlay.classList.remove('modal-active');
    UI.modalOverlay.classList.add('modal-hidden');
    UI.modalContent.classList.remove('scale-100');
    UI.modalContent.classList.add('scale-95');
}

function goHome() {
    if (!gameStarted && !dashboardOpen) return;

    levelSessionId++;

    if (settingsOpen) {
        closeSettingsModal();
    }

    if (dashboardOpen) {
        closeDashboard();
    }

    if (gameStarted) {
        gameStarted = false;
        inputLocked = true;
        clearInterval(timerInterval);
        timerInterval = null;
        timerStarted = false;
        pausedBySettings = false;
        clearPauseState();
        modalCallback = null;
        hideModal();
        updateUndoUI();
        updatePauseUI();
        document.body.classList.remove('boss-level');
    }

    if (UI.homeBtn) UI.homeBtn.classList.add('hidden');

    if (UI.startOverlay) {
        UI.startOverlay.classList.remove('hidden', 'opacity-0');
        startAmbientControl.start();
    }
}

function startLevelFromDashboard(index) {
    if (gameStarted) return;
    currentLevelIndex = index;
    gameStarted = true;
    inputLocked = true;
    closeDashboard();
    if (UI.homeBtn) UI.homeBtn.classList.remove('hidden');
    loadLevel(currentLevelIndex);
}

function startLevelDirect(index) {
    if (gameStarted) return;
    currentLevelIndex = index;
    gameStarted = true;
    inputLocked = true;
    closeDashboard();

    if (UI.startOverlay) {
        UI.startOverlay.classList.add('opacity-0');
        setTimeout(() => {
            UI.startOverlay.classList.add('hidden');
            startAmbientControl.stop();
            if (UI.homeBtn) UI.homeBtn.classList.remove('hidden');
            loadLevel(currentLevelIndex);
        }, 500);
    } else {
        loadLevel(currentLevelIndex);
    }
}

function getTotalDashboardPages() {
    return Math.max(1, Math.ceil(levelsList.length / LEVELS_PER_PAGE));
}

function openDashboard(targetPage = null) {
    if (gameStarted || dashboardOpen) return;
    dashboardOpen = true;

    const latestUnlocked = getLatestUnlockedLevel();
    const defaultPage = Math.floor((latestUnlocked - 1) / LEVELS_PER_PAGE);
    dashboardPage = targetPage !== null
        ? Math.max(0, Math.min(getTotalDashboardPages() - 1, targetPage))
        : defaultPage;

    renderDashboard();

    if (UI.startOverlay) {
        UI.startOverlay.classList.add('opacity-0');
        setTimeout(() => {
            if (dashboardOpen) {
                UI.startOverlay.classList.add('hidden');
                startAmbientControl.stop();
            }
        }, 300);
    }

    if (UI.dashboardOverlay) {
        UI.dashboardOverlay.classList.remove('hidden');
        requestAnimationFrame(() => {
            UI.dashboardOverlay.classList.remove('opacity-0');
        });
    }

    if (UI.homeBtn) UI.homeBtn.classList.remove('hidden');
}

function closeDashboard() {
    dashboardOpen = false;
    if (UI.dashboardOverlay) {
        UI.dashboardOverlay.classList.add('opacity-0', 'hidden');
    }
}

function changeDashboardPage(delta) {
    if (!dashboardOpen) return;
    const totalPages = getTotalDashboardPages();
    const next = Math.max(0, Math.min(totalPages - 1, dashboardPage + delta));
    if (next !== dashboardPage) {
        dashboardPage = next;
        renderDashboard();
        playSound('move');
    }
}

function renderDashboard() {
    if (!UI.dashGrid) return;

    const savedStars = loadSavedStars();
    const totalLevels = levelsList.length;
    const totalPages = getTotalDashboardPages();

    let totalStars = 0;
    let totalCompleted = 0;
    for (let lvl = 1; lvl <= totalLevels; lvl++) {
        const s = savedStars[lvl] || 0;
        if (s > 0) {
            totalStars += Math.min(3, s);
            totalCompleted++;
        }
    }
    if (UI.dashTotalStars) UI.dashTotalStars.innerText = `★ ${totalStars} / ${totalLevels * 3}`;
    if (UI.dashTotalCompleted) {
        const suffix = tFallback('dashCompleted', 'COMPLETED');
        UI.dashTotalCompleted.innerText = `${totalCompleted} / ${totalLevels} ${suffix}`;
    }

    const startLevel = dashboardPage * LEVELS_PER_PAGE + 1;
    const endLevel = Math.min(totalLevels, startLevel + LEVELS_PER_PAGE - 1);
    const pageCapacity = (endLevel - startLevel + 1) * 3;
    let pageStars = 0;

    if (UI.dashRangeLabel) UI.dashRangeLabel.innerText = `${startLevel} / ${endLevel}`;
    if (UI.dashPrevBtn) UI.dashPrevBtn.disabled = dashboardPage <= 0;
    if (UI.dashNextBtn) UI.dashNextBtn.disabled = dashboardPage >= totalPages - 1;

    const starPath = 'M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L12 2.4z';
    const lockSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
    `;

    UI.dashGrid.innerHTML = '';

    for (let lvl = startLevel; lvl <= endLevel; lvl++) {
        const stars = Math.min(3, savedStars[lvl] || 0);
        pageStars += stars;
        const unlocked = isLevelUnlocked(lvl, savedStars);
        const isCurrent = unlocked && stars === 0;
        const boss = isBossLevel(lvl);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = !unlocked;
        btn.className = `level-tile${isCurrent ? ' tile-current' : ''}${boss ? ' tile-boss' : ''}`;
        btn.setAttribute('aria-label', `Level ${lvl}`);

        const bossTag = boss ? `<span class="tile-boss-tag">BOSS</span>` : '';

        let bottomHtml = '';
        if (!unlocked) {
            bottomHtml = `<div class="tile-stars">${lockSvg}</div>`;
        } else {
            const starsSvg = [1, 2, 3].map((i) => `
                <svg class="tile-star ${i <= stars ? 'filled' : 'empty'}" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="${starPath}" stroke-linejoin="round" />
                </svg>
            `).join('');
            bottomHtml = `<div class="tile-stars">${starsSvg}</div>`;
        }

        btn.innerHTML = `
            ${bossTag}
            <span class="tile-number">${lvl}</span>
            ${bottomHtml}
        `;

        if (unlocked) {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                startLevelFromDashboard(lvl - 1);
            });
        }

        UI.dashGrid.appendChild(btn);
    }

    if (UI.dashPageStars) UI.dashPageStars.innerText = `★ ${pageStars} / ${pageCapacity}`;

    if (UI.dashDots) {
        UI.dashDots.innerHTML = '';
        for (let p = 0; p < totalPages; p++) {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = `dash-dot${p === dashboardPage ? ' active' : ''}`;
            dot.setAttribute('aria-label', `Page ${p + 1}`);
            dot.addEventListener('click', (e) => {
                e.stopPropagation();
                if (dashboardPage !== p) {
                    dashboardPage = p;
                    renderDashboard();
                    playSound('move');
                }
            });
            UI.dashDots.appendChild(dot);
        }
    }
}

/* =========================================================
   INPUT CONTROLS (KEYBOARD & TOUCH)
   ========================================================= */

function handleKeyDown(e) {
    if (inputLocked || !gameStarted || settingsOpen) return;

    if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (timerEnabled && timeLimit > 0 && timerStarted) {
            e.preventDefault();
            togglePause();
        }
        return;
    }
    if (isPaused) return;

    let dx = 0;
    let dy = 0;

    if (['ArrowUp', 'w', 'W'].includes(e.key)) dy = -1;
    else if (['ArrowDown', 's', 'S'].includes(e.key)) dy = 1;
    else if (['ArrowLeft', 'a', 'A'].includes(e.key)) dx = -1;
    else if (['ArrowRight', 'd', 'D'].includes(e.key)) dx = 1;
    else if (['z', 'Z', 'Backspace'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        undoMove();
        return;
    } else if (['r', 'R'].includes(e.key)) {
        restartCurrentLevel();
        return;
    }

    if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        move(dx, dy);
    }
}

function setupSwipeControls() {
    let lastX = 0;
    let lastY = 0;
    let activePointerId = null;

    const getStepThreshold = () => {
        const cellVal = UI.boardEl ? (parseFloat(UI.boardEl.style.getPropertyValue('--cell')) || 36) : 36;
        return Math.max(30, Math.min(44, Math.round(cellVal * 0.95)));
    };

    window.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        if (!gameStarted || inputLocked || isPaused || settingsOpen) {
            activePointerId = null;
            return;
        }
        if (e.target.closest('button, input, #modal-content, #settings-modal-content')) return;

        activePointerId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
        try {
            document.body.setPointerCapture(e.pointerId);
        } catch (_) {}
    });

    window.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'touch' || e.pointerId !== activePointerId) return;
        if (!gameStarted || inputLocked || isPaused || settingsOpen) {
            activePointerId = null;
            return;
        }

        const step = getStepThreshold();
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;

        if (Math.abs(dx) < step && Math.abs(dy) < step) return;

        if (Math.abs(dx) > Math.abs(dy)) {
            move(dx > 0 ? 1 : -1, 0);
            lastX = dx > 0 ? Math.min(e.clientX, lastX + step) : Math.max(e.clientX, lastX - step);
            lastY = e.clientY;
        } else {
            move(0, dy > 0 ? 1 : -1);
            lastY = dy > 0 ? Math.min(e.clientY, lastY + step) : Math.max(e.clientY, lastY - step);
            lastX = e.clientX;
        }
    }, { passive: true });

    const endPointer = (e) => {
        if (e.pointerId === activePointerId) activePointerId = null;
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
}

function setupDashboardControls() {
    if (UI.dashPrevBtn) {
        UI.dashPrevBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            changeDashboardPage(-1);
        });
    }
    if (UI.dashNextBtn) {
        UI.dashNextBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            changeDashboardPage(1);
        });
    }

    if (UI.dashboardOverlay) {
        let touchStartX = 0;
        let touchStartY = 0;
        UI.dashboardOverlay.addEventListener('touchstart', (e) => {
            if (!dashboardOpen || e.touches.length !== 1) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        }, { passive: true });

        UI.dashboardOverlay.addEventListener('touchend', (e) => {
            if (!dashboardOpen || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - touchStartX;
            const dy = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                changeDashboardPage(dx < 0 ? 1 : -1);
            }
        }, { passive: true });
    }
}

/* =========================================================
   AMBIENT START SCREEN CANVAS
   ========================================================= */

function setupStartAmbientCanvas() {
    const canvas = document.getElementById('start-ambient-canvas');
    const overlay = UI.startOverlay;
    if (!canvas || !overlay) return { start: () => {}, stop: () => {} };

    const ctx = canvas.getContext('2d');
    const kinds = ['crate', 'teleport', 'door', 'plate'];
    let items = [];
    let rafId = null;
    let width = 0;
    let height = 0;
    let lastTs = 0;

    function readPalette() {
        const styles = getComputedStyle(document.body);
        return {
            crate: styles.getPropertyValue('--ambient-crate').trim() || '#d69a55',
            crateStroke: styles.getPropertyValue('--ambient-crate-stroke').trim() || '#9c6532',
            teleport: styles.getPropertyValue('--ambient-teleport').trim() || '#c084fc',
            door: styles.getPropertyValue('--ambient-door').trim() || '#f87171',
            plate: styles.getPropertyValue('--ambient-plate').trim() || '#fbbf24'
        };
    }

    function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = overlay.clientWidth || window.innerWidth;
        height = overlay.clientHeight || window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function seedItems() {
        const count = Math.max(12, Math.min(26, Math.floor((width * height) / 42000)));
        items = Array.from({ length: count }, (_, i) => {
            const angle = (i * 2.39996) % (Math.PI * 2);
            const speed = 7 + (i % 4) * 2.2;
            return {
                kind: kinds[i % kinds.length],
                x: ((i * 173) % Math.max(width, 200)),
                y: ((i * 257) % Math.max(height, 200)),
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: 24 + (i % 3) * 8,
                phase: i * 0.9
            };
        });
    }

    function drawItem(item, palette, timeSec) {
        const s = item.size;
        const half = s / 2;
        const gentleBob = Math.sin(timeSec * 0.8 + item.phase) * 2;

        ctx.save();
        ctx.translate(item.x, item.y + gentleBob);
        ctx.lineWidth = 2;

        if (item.kind === 'crate') {
            ctx.fillStyle = palette.crate;
            ctx.strokeStyle = palette.crateStroke;
            ctx.beginPath();
            ctx.roundRect(-half, -half, s, s, 5);
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(-half * 0.55, -half * 0.55);
            ctx.lineTo(half * 0.55, half * 0.55);
            ctx.moveTo(half * 0.55, -half * 0.55);
            ctx.lineTo(-half * 0.55, half * 0.55);
            ctx.stroke();
        } else if (item.kind === 'teleport') {
            ctx.strokeStyle = palette.teleport;
            ctx.beginPath();
            ctx.arc(0, 0, half * 0.88, 0, Math.PI * 2);
            ctx.stroke();

            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(0, 0, half * 0.56, timeSec * 0.25, timeSec * 0.25 + Math.PI * 2);
            ctx.stroke();
        } else if (item.kind === 'door') {
            ctx.strokeStyle = palette.door;
            ctx.beginPath();
            ctx.roundRect(-half, -half * 0.85, s, s * 0.85, 4);
            ctx.stroke();

            for (let gx = -half * 0.5; gx <= half * 0.5; gx += s * 0.33) {
                ctx.beginPath();
                ctx.moveTo(gx, -half * 0.65);
                ctx.lineTo(gx, half * 0.65);
                ctx.stroke();
            }
        } else if (item.kind === 'plate') {
            ctx.strokeStyle = palette.plate;
            ctx.beginPath();
            ctx.roundRect(-half * 0.85, -half * 0.85, s * 0.85, s * 0.85, 5);
            ctx.stroke();

            ctx.fillStyle = palette.plate;
            ctx.beginPath();
            ctx.arc(0, 0, s * 0.14, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    function tick(now) {
        if (overlay.classList.contains('hidden')) {
            rafId = null;
            return;
        }

        const dt = Math.min((now - lastTs) / 1000, 0.05);
        lastTs = now;

        const palette = readPalette();
        ctx.clearRect(0, 0, width, height);

        const margin = 48;
        for (const item of items) {
            item.x += item.vx * dt;
            item.y += item.vy * dt;

            if (item.x < -margin) item.x = width + margin;
            if (item.x > width + margin) item.x = -margin;
            if (item.y < -margin) item.y = height + margin;
            if (item.y > height + margin) item.y = -margin;

            drawItem(item, palette, now / 1000);
        }

        rafId = requestAnimationFrame(tick);
    }

    function start() {
        if (rafId !== null) return;
        resizeCanvas();
        if (!items.length) seedItems();
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
    }

    function stop() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    window.addEventListener('resize', () => {
        if (!overlay.classList.contains('hidden')) {
            resizeCanvas();
            seedItems();
        }
    });

    resizeCanvas();
    seedItems();
    start();

    return { start, stop };
}

/* =========================================================
   INITIALIZATION
   ========================================================= */

function init() {
    setupInputMode();
    setupTimerSetting();
    setupTheme();
    setupSound();
    setupLanguage();
    setupDashboardControls();
    startAmbientControl = setupStartAmbientCanvas();

    syncCornerButtonsWidth();
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(syncCornerButtonsWidth);
    }

    window.addEventListener('resize', () => {
        updateCellSize();
        syncCornerButtonsWidth();
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden && gameStarted && !inputLocked && !isPaused && !settingsOpen && timerEnabled && timeLimit > 0 && timerStarted) {
            pauseGame();
        }
    });

    window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;

        if (settingsOpen) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeSettingsModal();
            }
            return;
        }

        if (!gameStarted && !dashboardOpen) {
            if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Escape'].includes(e.key)) return;
            openDashboard();
        } else if (dashboardOpen) {
            if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
                e.preventDefault();
                changeDashboardPage(-1);
            } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
                e.preventDefault();
                changeDashboardPage(1);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                goHome();
            }
        } else {
            handleKeyDown(e);
        }
    });

    window.addEventListener('touchstart', (e) => {
        if (e.target.closest('#top-right-controls, #home-btn, .start-footer, #settings-modal-overlay')) return;
        if (!gameStarted && !dashboardOpen && !settingsOpen) {
            e.preventDefault();
            openDashboard();
        }
    }, { passive: false });

    setupSwipeControls();

    if (UI.startOverlay) {
        UI.startOverlay.addEventListener('click', (e) => {
            if (e.target.closest('#top-right-controls, #home-btn, .start-footer, #settings-modal-overlay')) return;
            if (!gameStarted && !dashboardOpen && !settingsOpen) {
                openDashboard();
            }
        });
    }

    if (UI.settingsBtn) {
        UI.settingsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (settingsOpen) {
                closeSettingsModal();
            } else {
                openSettingsModal();
            }
        });
    }

    if (UI.optSoundBtn) {
        UI.optSoundBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSound();
        });
    }

    if (UI.optTimerBtn) {
        UI.optTimerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleTimerSetting();
        });
    }

    if (UI.settingsCloseBtn) {
        UI.settingsCloseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeSettingsModal();
        });
    }

    if (UI.settingsOverlay) {
        UI.settingsOverlay.addEventListener('click', (e) => {
            if (e.target === UI.settingsOverlay) {
                closeSettingsModal();
            }
        });
    }

    if (UI.homeBtn) {
        UI.homeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            goHome();
        });
    }

    if (UI.undoBtn) {
        UI.undoBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            undoMove();
        });
    }

    if (UI.restartBtn) {
        UI.restartBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            restartCurrentLevel();
        });
    }

    if (UI.pauseBtn) {
        UI.pauseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            togglePause();
        });
    }

    if (UI.modalBtn) {
        UI.modalBtn.addEventListener('click', () => {
            hideModal();
            if (modalCallback) modalCallback();
        });
    }

    if (hasDirectLevelParam) {
        startLevelDirect(currentLevelIndex);
    }
}

init();