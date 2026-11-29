// Synthesised sound effects for Girder Grove. No audio files: every sound
// is a short WebAudio oscillator or noise burst, created on first use (the
// browser only allows audio after a user gesture).
export function createAudio() {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, vol = 0.15) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() - 0.5) * 2 * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    src.connect(gain);
    gain.connect(ac.destination);
    src.start();
  }

  return {
    unlock() {
      ensure();
    },
    setEnabled(v) {
      enabled = v;
    },
    isEnabled() {
      return enabled;
    },
    click() {
      tone(660, 0.06, 'square', 0.05);
    },
    place() {
      tone(220, 0.1, 'triangle', 0.14, 140);
      noise(0.05, 0.06);
    },
    snap() {
      noise(0.18, 0.2);
      tone(120, 0.15, 'sawtooth', 0.1, 60);
    },
    pop() {
      tone(520, 0.09, 'sine', 0.12, 880);
    },
    splash() {
      noise(0.35, 0.12);
    },
    win() {
      tone(523, 0.12, 'sine', 0.14);
      setTimeout(() => tone(659, 0.12, 'sine', 0.14), 120);
      setTimeout(() => tone(784, 0.25, 'sine', 0.16), 240);
    },
    lose() {
      tone(330, 0.2, 'sawtooth', 0.1, 110);
      setTimeout(() => tone(220, 0.3, 'sawtooth', 0.1, 90), 180);
    },
  };
}
