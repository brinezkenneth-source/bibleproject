// Synthesized Web Audio sound effects (no external audio files needed)
const GameAudio = (() => {
  let ctx = null;
  let muted = localStorage.getItem('bc_muted') === '1';

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = Boolean(val);
    localStorage.setItem('bc_muted', muted ? '1' : '0');
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function tone({ freq, endFreq = null, type = 'sine', start = 0, duration = 0.16, gain = 0.18 }) {
    if (muted) return;
    const ac = ensureContext();
    if (!ac) return;

    const now = ac.currentTime + start;
    const osc = ac.createOscillator();
    const vol = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.015);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(vol);
    vol.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function vibrate(pattern) {
    if (muted) return;
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  return {
    unlock: ensureContext,
    isMuted,
    setMuted,
    toggleMute,

    tap() {
      tone({ freq: 520, endFreq: 640, type: 'triangle', duration: 0.055, gain: 0.08 });
    },

    countdown(isFinal = false) {
      if (isFinal) {
        tone({ freq: 523.25, type: 'triangle', duration: 0.18, gain: 0.16 });
        tone({ freq: 783.99, type: 'sine', start: 0.05, duration: 0.28, gain: 0.18 });
        vibrate([40, 30, 60]);
      } else {
        tone({ freq: 440, type: 'triangle', duration: 0.12, gain: 0.13 });
        vibrate(25);
      }
    },

    correct() {
      // Bright joyful ascending chime
      tone({ freq: 523.25, type: 'triangle', start: 0, duration: 0.12, gain: 0.16 });
      tone({ freq: 659.25, type: 'triangle', start: 0.07, duration: 0.14, gain: 0.16 });
      tone({ freq: 783.99, type: 'sine', start: 0.14, duration: 0.26, gain: 0.18 });
      vibrate([35, 25, 45]);
    },

    pass() {
      // Soft descending wood-like boop
      tone({ freq: 340, endFreq: 210, type: 'sine', start: 0, duration: 0.17, gain: 0.14 });
      tone({ freq: 240, endFreq: 165, type: 'triangle', start: 0.06, duration: 0.16, gain: 0.08 });
      vibrate(40);
    },

    tick(urgent = false) {
      tone({
        freq: urgent ? 980 : 720,
        endFreq: urgent ? 680 : 540,
        type: 'sine',
        duration: 0.045,
        gain: urgent ? 0.11 : 0.06
      });
    },

    roundEnd() {
      // Warm celebratory chord arpeggio
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        tone({ freq: n, type: 'triangle', start: idx * 0.08, duration: 0.35, gain: 0.14 });
      });
      tone({ freq: 523.25, type: 'sine', start: 0.32, duration: 0.55, gain: 0.1 });
      tone({ freq: 783.99, type: 'sine', start: 0.32, duration: 0.55, gain: 0.1 });
      vibrate([60, 40, 120]);
    },

    fanfare() {
      // Winner celebration fanfare
      const seq = [
        [523.25, 0, 0.12],
        [523.25, 0.13, 0.12],
        [523.25, 0.26, 0.12],
        [659.25, 0.4, 0.22],
        [587.33, 0.64, 0.16],
        [783.99, 0.82, 0.52]
      ];
      seq.forEach(([f, s, d]) => {
        tone({ freq: f, type: 'triangle', start: s, duration: d, gain: 0.15 });
      });
      tone({ freq: 1046.5, type: 'sine', start: 0.82, duration: 0.6, gain: 0.12 });
      vibrate([80, 40, 80, 40, 180]);
    }
  };
})();
