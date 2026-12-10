/**
 * Sokonova - Version 3.0.0
 * UI controller, DOM/Canvas renderer, timer, localization, themes, dashboard & input.
 * Depends on: locales/locale-*.js, levels.js, audio.js, engine.js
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

// Dashboard pagination
const LEVELS_PER_PAGE = 20;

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

// Session & rendering state
let currentLevelIndex = hasDirectLevelParam ? requestedLevel - 1 : 0;
let levelSessionId = 0;
let fogCanvasEl = null;          // Reusable overlay <canvas> for smooth fog rendering
let fogMaskCanvasEl = null;      // Reusable offscreen <canvas> for fog mask composition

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

// Ambient background controller (initialized at bottom)
let startAmbientControl = { start: () => {}, stop: () => {} };

/* =========================================================
   PERSISTENCE & AUDIO BRIDGE
   ========================================================= */

function playSfx(type) {
    const themeId = (THEMES[currentThemeIndex] && THEMES[currentThemeIndex].id) || 'classic';
    playSound(type, { themeId, timeLeft });
}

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

/* =========================================================
   LOCALIZATION
   ========================================================= */

function t(key, vars = {}) {
    const locales = window.SOKONOVA_LOCALES || {};
    const dict = locales[currentLang] || locales.en || {};
    const fallback = locales.en || {};
    let str = dict[key] !== undefined ? dict[key] : (fallback[key] !== undefined ? fallback[key] : key);

    for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp(`\{${k}\}`, 'g'), String(v));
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
            playSfx('move');
        });
    }
}

/* =========================================================
   THEME, INPUT MODE & SOUND UI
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

    if (gameStarted && state.levelHasFog) {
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
            playSfx('move');
        });
    }
}

function updateSoundUI() {
    const enabled = isSoundEnabled();
    if (UI.optSoundValue) {
        UI.optSoundValue.innerText = enabled ? 'ON' : 'OFF';
        UI.optSoundValue.classList.toggle('text-emerald-400', enabled);
        UI.optSoundValue.classList.toggle('text-slate-400', !enabled);
    }
    if (UI.optSoundBtn) {
        UI.optSoundBtn.title = enabled ? t('soundOnTitle') : t('soundOffTitle');
    }
}

function setupSound() {
    loadSoundPreference();
    updateSoundUI();
}

function toggleSound() {
    const enabled = setSoundEnabled(!isSoundEnabled());
    updateSoundUI();
    if (enabled) {
        playSfx('move');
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
   LEVEL LOADING & HUD BADGES
   ========================================================= */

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
    if (state.roomsGrid.length > 1) {
        badge.innerText = formatRoomLabel(state.activeRoom, state.roomsGrid.length);
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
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
    loadLevelData(levelEntry, index, state);

    inputLocked = false;
    pausedBySettings = false;
    if (UI.pushesDisplay) UI.pushesDisplay.innerText = '0';

    applyBoardGridDimensions();

    document.body.classList.toggle('boss-level', state.isBoss);
    if (UI.bossBadge) {
        UI.bossBadge.classList.toggle('hidden', !state.isBoss);
    }

    if (UI.levelDisplay) UI.levelDisplay.innerText = t('levelLabel', { n: state.levelNumber });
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
    const grid = state.roomsGrid[state.activeRoom] || [];
    if (!grid.length || !grid[0].length || !UI.boardEl) return;
    const cols = grid[0].length;
    const rows = grid.length;
    UI.boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    UI.boardEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    updateCellSize();
}

function updateCellSize() {
    const grid = state.roomsGrid[state.activeRoom] || [];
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

    if (gameStarted && state.levelHasFog) {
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

    const grid = state.roomsGrid[state.activeRoom] || [];
    if (!state.levelHasFog || !grid.length || !grid[0].length) {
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
    const visitedSet = state.roomVisited[state.activeRoom] || new Set();
    const alertWallsSet = state.roomAlertWalls[state.activeRoom] || new Set();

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
    const px = pad + (state.player.x + 0.5) * cellSize;
    const py = pad + (state.player.y + 0.5) * cellSize;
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
        const localPx = (state.player.x + 0.5) * cellSize;
        const localPy = (state.player.y + 0.5) * cellSize;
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
    const grid = state.roomsGrid[state.activeRoom] || [];
    UI.boardEl.innerHTML = '';

    if (withRoomTransition) {
        UI.boardEl.classList.remove('room-transition');
        void UI.boardEl.offsetWidth;
        UI.boardEl.classList.add('room-transition');
    }

    const portalsMap = state.roomPortals[state.activeRoom] || new Map();
    const teleportersMap = state.roomTeleporters[state.activeRoom] || new Map();
    const trapsMap = state.roomTraps[state.activeRoom] || new Map();
    const spawnedSet = state.roomSpawnedWalls[state.activeRoom] || new Set();
    const freshSpawnedSet = state.roomFreshSpawnedWalls[state.activeRoom] || new Set();
    const alertWallsSet = state.roomAlertWalls[state.activeRoom] || new Set();
    const plateActive = isPlatePressed(state);
    const doorOpened = isDoorOpen(state);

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
                cell.dataset.dir = state.playerDir;
            } else if (char === '+') {
                cell.classList.add('player', 'target');
                cell.dataset.dir = state.playerDir;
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
            if (state.plate && state.plate.room === state.activeRoom && state.plate.x === x && state.plate.y === y) {
                cell.classList.add('plate');
                if (plateActive) cell.classList.add('plate-active');
            }
            if (state.door && state.door.room === state.activeRoom && state.door.x === x && state.door.y === y) {
                cell.classList.add('door', doorOpened ? 'door-open' : 'door-closed');
            }

            if (state.lastMove && state.lastMove.room === state.activeRoom) {
                const isMovedPlayer = state.lastMove.playerTo && state.lastMove.playerTo.x === x && state.lastMove.playerTo.y === y;
                const isMovedBox = state.lastMove.boxTo && state.lastMove.boxTo.room === state.activeRoom && state.lastMove.boxTo.x === x && state.lastMove.boxTo.y === y;

                if (isMovedPlayer || isMovedBox) {
                    cell.style.setProperty('--dx', state.lastMove.dx);
                    cell.style.setProperty('--dy', state.lastMove.dy);
                    cell.classList.add(state.lastMove.boxLanded && isMovedBox ? 'anim-box-lock' : 'anim-slide');
                }
            }

            UI.boardEl.appendChild(cell);
        }
    }

    renderFogCanvas();
}

/* =========================================================
   MOVEMENT CONTROLLER, UNDO & WIN FLOW
   ========================================================= */

function updateUndoUI() {
    if (!UI.undoBtn) return;
    const boss = isBossLevel(currentLevelIndex + 1);
    const canUndo = !boss && !isPaused && !settingsOpen && state.undosRemaining > 0 && state.moveHistory.length > 0 && !inputLocked;
    UI.undoBtn.disabled = !canUndo;

    if (boss) {
        UI.undoBtn.title = t('undoBossTitle');
    } else if (state.undosRemaining > 0) {
        UI.undoBtn.title = t('undoTitle', { left: state.undosRemaining });
    } else {
        UI.undoBtn.title = t('undoEmptyTitle');
    }
}

function undoMove() {
    if (inputLocked || isPaused || settingsOpen || !gameStarted) return;

    const { undone, roomChanged } = undoState(state);
    if (!undone) return;

    if (UI.pushesDisplay) UI.pushesDisplay.innerText = state.pushCount;

    if (roomChanged) {
        applyBoardGridDimensions();
        updateRoomBadge();
    }
    render(roomChanged);
    playSfx('undo');
    updateUndoUI();
}

function updatePlayerDirectionUI() {
    const playerEl = UI.boardEl ? UI.boardEl.querySelector('.player') : null;
    if (playerEl) playerEl.dataset.dir = state.playerDir;
}

function move(dx, dy) {
    const sessionAtMove = levelSessionId;
    const res = stepMove(dx, dy, state);

    if (!res.moved) {
        if (res.dirChanged) updatePlayerDirectionUI();
        return;
    }

    startLevelTimer();
    if (UI.pushesDisplay) UI.pushesDisplay.innerText = state.pushCount;

    for (const ev of res.trapEvents) {
        if (ev.freshKeys.length > 0) {
            setTimeout(() => {
                if (sessionAtMove !== levelSessionId) return;
                const freshSet = state.roomFreshSpawnedWalls[ev.room];
                if (freshSet) {
                    for (const k of ev.freshKeys) freshSet.delete(k);
                }
            }, 300);
        }
        if (ev.alertKeys.length > 0) {
            renderFogCanvas();
            setTimeout(() => {
                if (sessionAtMove !== levelSessionId) return;
                const alertSet = state.roomAlertWalls[ev.room];
                if (alertSet) {
                    for (const k of ev.alertKeys) alertSet.delete(k);
                }
                render();
            }, 950);
        }
    }

    const finishMove = () => {
        if (!gameStarted || sessionAtMove !== levelSessionId) return;

        state.lastMove = res.nextLastMove;
        if (res.roomChanged) {
            applyBoardGridDimensions();
            updateRoomBadge();
        }

        render(res.roomChanged);

        if (res.trapTriggered && UI.boardEl) {
            UI.boardEl.classList.remove('board-trap-shake');
            void UI.boardEl.offsetWidth;
            UI.boardEl.classList.add('board-trap-shake');
        }

        if (res.teleported && UI.boardEl) {
            const activeGrid = state.roomsGrid[state.activeRoom] || [];
            const cols = activeGrid[0] ? activeGrid[0].length : 0;
            const destCell = UI.boardEl.children[res.teleportExit.y * cols + res.teleportExit.x];
            if (destCell) {
                destCell.classList.add('player-teleport-in');
                setTimeout(() => destCell.classList.remove('player-teleport-in'), 140);
            }
        }

        if (res.trapTriggered) {
            playSfx('trap');
        }
        if (res.boxLandedOnTarget) {
            playSfx('target');
        } else if (!res.trapTriggered && !res.teleported && res.portalUsed) {
            playSfx('portal');
        } else if (!res.trapTriggered && !res.teleported && res.doorChanged) {
            playSfx(res.doorOpened ? 'plateOn' : 'plateOff');
        } else if (!res.trapTriggered && !res.teleported) {
            playSfx('move');
        }

        state.lastMove = null;
        inputLocked = false;
        updateUndoUI();
        updatePauseUI();

        if (res.won) {
            handleLevelWin();
        }
    };

    if (res.teleported) {
        inputLocked = true;
        updatePauseUI();
        playSfx('teleport');

        if (res.prevRoom === res.teleportEntry.room && UI.boardEl) {
            const prevGrid = state.roomsGrid[res.prevRoom] || [];
            const cols = prevGrid[0] ? prevGrid[0].length : 0;
            const entryCell = UI.boardEl.children[res.teleportEntry.y * cols + res.teleportEntry.x];
            if (entryCell) {
                entryCell.classList.add('player', 'player-teleport-out');
                entryCell.dataset.dir = state.playerDir;
            }
        }

        setTimeout(finishMove, 95);
    } else {
        finishMove();
    }
}

function handleLevelWin() {
    const winSession = levelSessionId;
    inputLocked = true;
    clearInterval(timerInterval);
    timerInterval = null;
    updateUndoUI();
    updatePauseUI();
    playSfx('win');

    state.playerDir = 'down';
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
    const earnedStars = calculateEarnedStars(state.pushCount, levelEntry);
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

function restartCurrentLevel() {
    if (isPaused || settingsOpen || !gameStarted) return;
    loadLevel(currentLevelIndex);
}

/* =========================================================
   TIMER & PAUSE MANAGEMENT
   ========================================================= */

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

    playSfx('move');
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
    playSfx('pause');
}

function resumeGame() {
    if (!isPaused) return;
    clearPauseState();
    if (timerEnabled && timerStarted && timeLimit > 0 && !inputLocked && !settingsOpen) {
        runTimerInterval();
    }
    playSfx('resume');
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

    const limit = timeLimitForLevel(index, levelEntry, timerEnabled);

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
            playSfx('tick');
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
        playSfx('move');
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
                    playSfx('move');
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
