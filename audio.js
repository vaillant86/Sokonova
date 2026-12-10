/**
 * Sokonova - Audio Synthesizer (Web Audio API)
 * Theme-aware procedural sound effects with zero DOM dependencies.
 */

const SOUND_STORAGE_KEY = 'sokonova_sound';

let soundEnabled = true;
let audioCtx = null;

function isSoundEnabled() {
    return soundEnabled;
}

function loadSoundPreference() {
    try {
        const saved = localStorage.getItem(SOUND_STORAGE_KEY);
        if (saved === 'off') soundEnabled = false;
        else if (saved === 'on') soundEnabled = true;
    } catch (_) {}
    return soundEnabled;
}

function setSoundEnabled(enabled) {
    soundEnabled = Boolean(enabled);
    try {
        localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? 'on' : 'off');
    } catch (_) {}
    return soundEnabled;
}

function getAudioContext() {
    if (!audioCtx && typeof window !== 'undefined') {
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

function playSound(type, options = {}) {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const themeId = options.themeId
        || (typeof document !== 'undefined' && document.body && document.body.dataset.theme)
        || 'classic';
    const currentTimeLeft = typeof options.timeLeft === 'number'
        ? options.timeLeft
        : (typeof timeLeft === 'number' ? timeLeft : 0);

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
            const isFinalSecond = currentTimeLeft === 1;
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
            const isFinalSecond = currentTimeLeft === 1;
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
            const isFinalSecond = currentTimeLeft === 1;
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
        const isFinalSecond = currentTimeLeft === 1;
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

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        SOUND_STORAGE_KEY,
        isSoundEnabled,
        loadSoundPreference,
        setSoundEnabled,
        getAudioContext,
        playSound
    };
}
