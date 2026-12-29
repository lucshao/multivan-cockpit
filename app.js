(() => {
  'use strict';

  /* =========================================================
     STATE — 2024 Pure White Volkswagen Multivan (T7) LHD (v5)
     ========================================================= */
  const MOOD_PRESETS = [
    { id: 'blue',   label: '冰川藍' },
    { id: 'green',  label: '森林綠' },
    { id: 'red',    label: '熱情紅' },
    { id: 'amber',  label: '暖日橘' },
    { id: 'purple', label: '星際紫' },
    { id: 'pink',   label: '櫻花粉' },
    { id: 'cyan',   label: '極光青' },
    { id: 'white',  label: '純淨白' },
    { id: 'off',    label: '關閉' }
  ];

  const DCC_ORDER = ['eco', 'comfort', 'sport', 'individual'];
  const DCC_INFO = {
    eco:        { short: '節能', label: '節能 Eco',        cruise: 26, maxD: 88,  bump: 0.65, tint: 'rgba(34, 211, 122, 0.05)',  humMult: 0.90 },
    comfort:    { short: '舒適', label: '舒適 Comfort',    cruise: 32, maxD: 102, bump: 0.85, tint: 'transparent',               humMult: 1.00 },
    sport:      { short: '運動', label: '運動 Sport',      cruise: 40, maxD: 120, bump: 1.30, tint: 'rgba(255, 69, 58, 0.05)',   humMult: 1.18 },
    individual: { short: '個人', label: '個人 Individual', cruise: 35, maxD: 110, bump: 1.00, tint: 'rgba(180, 108, 255, 0.05)', humMult: 1.06 }
  };

  const TRACKS = [
    { name: '陽光海岸公路', sub: 'FM 98.7 · Harman Kardon', notes: [261.6, 329.6, 392.0, 523.3, 392.0, 329.6] },
    { name: '小星星冒險號', sub: '兒童電台 · 歡樂旋律', notes: [261.6, 261.6, 392.0, 392.0, 440.0, 440.0, 392.0] },
    { name: '漢諾威旅途曲', sub: 'FM 104.5 · 德系輕爵士', notes: [293.7, 370.0, 440.0, 587.3, 440.0, 370.0] }
  ];

  const state = {
    muted: false,
    masterVol: 0.75,
    engineOn: false,
    gear: 'P',
    epbOn: true,
    dccMode: 'comfort',
    assistOn: false,
    iqLightOn: false,
    clusterDigitalView: false,
    doorLeftOpen: false,
    doorRightOpen: false,
    tailgateOpen: false,
    cupholderOut: false,
    wirelessCharging: false,
    moodIndex: 0,
    moodAuto: false,
    upperBoxOpen: false,
    gloveboxOpen: false,
    acOn: false,
    climatePower: false,
    autoMode: false,
    driverTemp: 23,
    passengerTemp: 23,
    fanLevel: 0,
    recirc: false,
    frontDefrost: false,
    rearDefrost: false,
    prevClimateBeforeDefrost: null,
    autoStartedClimateByAC: false,
    hazardOn: false,
    signal: null,
    rainOn: false,
    wiperMode: 0,
    washerActive: false,
    autoWipeCount: 0,
    sunglassesOn: false,
    flashlightOn: false,
    steerAngle: 0,
    gasPressed: false,
    brakePressed: false,
    brakeStopped: false,
    revLevel: 0,
    radioPlaying: false,
    radioTrack: 0,
    screenTab: 'home'
  };

  /* =========================================================
     HIGH-CLARITY WEB AUDIO API + HTML5 WAV DUAL ENGINE
     - Tuned for iPhone speakers, synced to VW volume touch slider
     - Full background/exit cleanup & iOS audioSession release
     ========================================================= */
  let audioCtx = null;
  let masterOut = null;
  let audioUnlocked = false;
  let isPageHidden = false;
  let fanGain = null;
  let fanNode = null;
  let radioGain = null;
  let radioTimer = null;
  let spraySource = null;
  let sprayGain = null;
  let engineHumNode = null;
  let engineHumGain = null;
  let engineHumFilter = null;
  let blinkerTimer = null;
  let blinkerPhase = false;
  let parkBeepTimer = null;
  let moodAutoTimer = null;
  let moodHue = 200;

  function setAudioSessionType(type) {
    try {
      if (navigator.audioSession && 'type' in navigator.audioSession) {
        navigator.audioSession.type = type;
      }
    } catch (_) {}
  }

  function applyMasterVolume() {
    if (masterOut && audioCtx) {
      try {
        masterOut.gain.setTargetAtTime(state.muted ? 0 : state.masterVol, audioCtx.currentTime, 0.05);
      } catch (_) {}
    }
  }

  function stopHtmlSfx() {
    try {
      const el = document.getElementById('sfx-player');
      if (el) { el.pause(); el.currentTime = 0; }
    } catch (_) {}
  }

  function stopFanNodeNow() {
    if (fanGain && audioCtx) {
      try { fanGain.gain.cancelScheduledValues(audioCtx.currentTime); fanGain.gain.setValueAtTime(0, audioCtx.currentTime); } catch (_) {}
    }
    if (fanNode) {
      try { fanNode.stop(); } catch (_) {}
      try { fanNode.disconnect(); } catch (_) {}
      fanNode = null;
    }
    if (fanGain) {
      try { fanGain.disconnect(); } catch (_) {}
      fanGain = null;
    }
  }

  function stopRadioNow() {
    if (radioTimer) { clearInterval(radioTimer); radioTimer = null; }
    if (radioGain && audioCtx) {
      try { radioGain.gain.cancelScheduledValues(audioCtx.currentTime); radioGain.gain.setValueAtTime(0, audioCtx.currentTime); } catch (_) {}
    }
    if (radioGain) {
      try { radioGain.disconnect(); } catch (_) {}
      radioGain = null;
    }
  }

  function stopSprayNow() {
    if (sprayGain && audioCtx) {
      try { sprayGain.gain.cancelScheduledValues(audioCtx.currentTime); sprayGain.gain.setValueAtTime(0, audioCtx.currentTime); } catch (_) {}
    }
    if (spraySource) {
      try { spraySource.stop(); } catch (_) {}
      try { spraySource.disconnect(); } catch (_) {}
      spraySource = null;
    }
    if (sprayGain) {
      try { sprayGain.disconnect(); } catch (_) {}
      sprayGain = null;
    }
    stopHtmlSfx();
  }

  function stopEngineHumNow() {
    if (engineHumGain && audioCtx) {
      try { engineHumGain.gain.cancelScheduledValues(audioCtx.currentTime); engineHumGain.gain.setValueAtTime(0, audioCtx.currentTime); } catch (_) {}
    }
    if (engineHumNode) {
      try { engineHumNode.stop(); } catch (_) {}
      try { engineHumNode.disconnect(); } catch (_) {}
      engineHumNode = null;
    }
    if (engineHumFilter) {
      try { engineHumFilter.disconnect(); } catch (_) {}
      engineHumFilter = null;
    }
    if (engineHumGain) {
      try { engineHumGain.disconnect(); } catch (_) {}
      engineHumGain = null;
    }
  }

  function stopAllBackgroundAudio() {
    isPageHidden = true;
    stopFanNodeNow();
    stopRadioNow();
    stopSprayNow();
    stopEngineHumNow();
    if (blinkerTimer) { clearInterval(blinkerTimer); blinkerTimer = null; }
    if (parkBeepTimer) { clearInterval(parkBeepTimer); parkBeepTimer = null; }
    if (moodAutoTimer) { clearInterval(moodAutoTimer); moodAutoTimer = null; }
    stopHtmlSfx();
    if (audioCtx && audioCtx.state === 'running') {
      try { audioCtx.suspend().catch(() => {}); } catch (_) {}
    }
    setAudioSessionType('auto');
  }

  function resumeForegroundAudio() {
    if (document.hidden) return;
    isPageHidden = false;
    setAudioSessionType('playback');
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume().catch(() => {}); } catch (_) {}
    }
    updateFanAudio();
    syncBlinkerTimer();
    syncRadioTimer();
    syncReverseBeep();
    syncMoodAutoTimer();
    updateEngineHumAudio();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAllBackgroundAudio();
    else resumeForegroundAudio();
  });
  window.addEventListener('pagehide', stopAllBackgroundAudio);
  window.addEventListener('freeze', stopAllBackgroundAudio);
  window.addEventListener('blur', stopAllBackgroundAudio);
  window.addEventListener('beforeunload', stopAllBackgroundAudio);
  window.addEventListener('pageshow', resumeForegroundAudio);
  window.addEventListener('focus', resumeForegroundAudio);

  setAudioSessionType('playback');

  /* Pure-JS 16-bit PCM WAV generator -> Blob/Data URI fallback */
  const wavCache = {};
  const wavBlobCache = {};
  function writeWavBuffer(samples, sampleRate = 22050) {
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return buffer;
  }

  function encodeWavDataUri(samples, sampleRate = 22050) {
    const bytes = new Uint8Array(writeWavBuffer(samples, sampleRate));
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return 'data:audio/wav;base64,' + btoa(bin);
  }

  function encodeWavBlobUrl(samples, sampleRate = 22050) {
    const blob = new Blob([writeWavBuffer(samples, sampleRate)], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  }

  function buildWavClip(name) {
    if (wavCache[name]) return wavCache[name];
    const sr = 22050;
    let samples;
    if (name === 'chime') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      samples = new Float32Array(Math.floor(sr * 0.72));
      notes.forEach((f, idx) => {
        const start = Math.floor(idx * 0.09 * sr);
        const len = Math.floor(0.42 * sr);
        for (let i = 0; i < len && start + i < samples.length; i++) {
          const t = i / sr;
          const env = Math.min(1, t * 90) * Math.exp(-t * 7.5);
          samples[start + i] += (Math.sin(2 * Math.PI * f * t) * 0.42 + Math.sin(4 * Math.PI * f * t) * 0.14) * env;
        }
      });
    } else if (name === 'horn') {
      samples = new Float32Array(Math.floor(sr * 0.42));
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 80) * (t > 0.3 ? Math.max(0, (0.42 - t) / 0.12) : 1);
        const s = Math.sin(2 * Math.PI * 400.0 * t) + 0.55 * Math.sin(2 * Math.PI * 800.0 * t)
                + Math.sin(2 * Math.PI * 500.0 * t) + 0.48 * Math.sin(2 * Math.PI * 1000.0 * t);
        samples[i] = Math.tanh(s * 0.55) * 0.74 * env;
      }
    } else if (name === 'spray') {
      samples = new Float32Array(Math.floor(sr * 0.95));
      let lp = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 30) * (t > 0.72 ? Math.max(0, (0.95 - t) / 0.23) : 1);
        const w = Math.random() * 2 - 1;
        const hp = w - lp;
        lp = lp * 0.7 + w * 0.3;
        samples[i] = (hp * 0.65 + w * 0.2) * env * 0.55;
      }
    } else if (name === 'engine') {
      samples = new Float32Array(Math.floor(sr * 0.92));
      let phase = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const f = t < 0.34 ? 86 + t * 300 : 188 - (t - 0.34) * 145;
        phase += (2 * Math.PI * f) / sr;
        const env = Math.min(1, t * 16) * Math.exp(-Math.max(0, t - 0.32) * 3.1);
        const raw = Math.sin(phase) * 0.5 + Math.sin(phase * 2) * 0.32 + Math.sin(phase * 3) * 0.22;
        samples[i] = Math.tanh(raw * 1.35) * 0.6 * env;
      }
    } else if (name === 'door') {
      samples = new Float32Array(Math.floor(sr * 0.55));
      let phase = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const f = 220 + Math.sin(Math.PI * t / 0.55) * 110;
        phase += (2 * Math.PI * f) / sr;
        const env = Math.min(1, t * 18) * (t > 0.42 ? Math.max(0, (0.55 - t) / 0.13) : 1);
        samples[i] = (Math.sin(phase) * 0.42 + Math.sin(phase * 2) * 0.16) * env * 0.5;
      }
    } else if (name === 'click') {
      samples = new Float32Array(Math.floor(sr * 0.055));
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        samples[i] = Math.sin(2 * Math.PI * (1080 - t * 9000) * t) * Math.exp(-t * 85) * 0.65;
      }
    } else if (name === 'squeak') {
      samples = new Float32Array(Math.floor(sr * 0.22));
      let phase = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const f = t < 0.1 ? 760 + t * 6200 : 1380 - (t - 0.1) * 4200;
        phase += (2 * Math.PI * f) / sr;
        samples[i] = Math.sin(phase) * Math.sin(Math.PI * t / 0.22) * 0.55;
      }
    } else {
      return null;
    }
    try { wavBlobCache[name] = encodeWavBlobUrl(samples, sr); } catch (_) {}
    wavCache[name] = encodeWavDataUri(samples, sr);
    return wavBlobCache[name] || wavCache[name];
  }

  function playHtmlWav(name, volume = 1.0) {
    if (state.muted || state.masterVol <= 0.01 || isPageHidden || document.hidden) return Promise.resolve('muted');
    try {
      setAudioSessionType('playback');
      buildWavClip(name);
      const blobUrl = wavBlobCache[name];
      const dataUrl = wavCache[name];
      const el = document.getElementById('sfx-player') || new Audio();
      const trySrc = (url, label) => {
        if (!url) return Promise.resolve(`ERR:no_${label}`);
        el.src = url;
        el.volume = Math.max(0, Math.min(1, volume * state.masterVol));
        el.playsInline = true;
        try { el.load(); } catch (_) {}
        const p = el.play();
        if (p && typeof p.then === 'function') {
          return p.then(() => `OK(${label})`).catch((err) => `ERR:${err?.name || 'play'}`);
        }
        return Promise.resolve(`OK(${label})`);
      };
      return trySrc(blobUrl, 'blob').then((res) => {
        if (res.startsWith('OK')) return res;
        return trySrc(dataUrl, 'data').then((res2) => res2.startsWith('OK') ? res2 : res);
      });
    } catch (err) {
      return Promise.resolve(`ERR:${err?.name || 'throw'}`);
    }
  }

  function ensureAudio() {
    if (isPageHidden || document.hidden) return null;
    setAudioSessionType('playback');
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;
      masterOut = audioCtx.createGain();
      masterOut.gain.value = state.muted ? 0 : state.masterVol;
      masterOut.connect(comp);
      comp.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (!audioUnlocked && audioCtx) {
      try {
        const silent = audioCtx.createBuffer(1, 1, 22050);
        const s = audioCtx.createBufferSource();
        s.buffer = silent;
        s.connect(audioCtx.destination);
        s.start(0);
        audioUnlocked = true;
      } catch (_) {}
    }
    return audioCtx;
  }

  ['touchstart', 'pointerdown', 'mousedown', 'click', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, () => { ensureAudio(); }, { passive: true });
  });

  function makeNoiseBuffer(ctx, seconds = 1.5, bright = false) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (bright) {
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.08 * white) / 1.08;
        lastOut = data[i];
        data[i] *= 3.2;
      }
    }
    return buffer;
  }

  function playClick(freq = 1040, dur = 0.055, vol = 0.22) {
    if (state.muted) return;
    playHtmlWav('click', 0.65);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(freq * 0.42, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + dur + 0.01);
  }

  function playChime(freqs = [659.25, 880, 1174.66], vol = 0.18) {
    if (state.muted) return;
    playHtmlWav('chime', 0.9);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    freqs.forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.085;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o2.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o2.frequency.setValueAtTime(f * 2, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      const subG = ctx.createGain();
      subG.gain.value = 0.22;
      o.connect(g);
      o2.connect(subG); subG.connect(g);
      g.connect(masterOut);
      o.start(t); o2.start(t);
      o.stop(t + 0.36); o2.stop(t + 0.36);
    });
  }

  function playEngineStart() {
    if (state.muted) return;
    playHtmlWav('engine', 0.95);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    [102, 204, 306].forEach((base, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      o.type = idx === 0 ? 'sawtooth' : 'triangle';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, now);
      o.frequency.setValueAtTime(base * 0.65, now);
      o.frequency.linearRampToValueAtTime(base * 1.12, now + 0.13);
      o.frequency.exponentialRampToValueAtTime(base * 1.85, now + 0.38);
      o.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.95);
      const peak = idx === 0 ? 0.17 : 0.095;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      o.connect(filter); filter.connect(g); g.connect(masterOut);
      o.start(now); o.stop(now + 1.05);
    });
    setTimeout(() => playChime([523.25, 783.99, 1046.5], 0.16), 340);
  }

  function playHorn() {
    if (state.muted) return;
    playHtmlWav('horn', 1.0);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    [400.0, 500.0, 800.0].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now);
      filter.type = 'bandpass';
      filter.frequency.value = idx === 2 ? 1300 : 940;
      filter.Q.value = 1.15;
      const peak = idx === 2 ? 0.08 : 0.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.02);
      g.gain.setValueAtTime(peak * 0.92, now + 0.28);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      o.connect(filter); filter.connect(g); g.connect(masterOut);
      o.start(now); o.stop(now + 0.44);
    });
  }

  function playSlidingDoorSound(opening) {
    if (state.muted) return;
    playHtmlWav('door', 0.88);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const b = ctx.createOscillator();
    const bg = ctx.createGain();
    b.type = 'sine';
    b.frequency.setValueAtTime(opening ? 880 : 660, now);
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.14, now + 0.015);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    b.connect(bg); bg.connect(masterOut);
    b.start(now); b.stop(now + 0.18);

    const m = ctx.createOscillator();
    const mf = ctx.createBiquadFilter();
    const mg = ctx.createGain();
    m.type = 'triangle';
    mf.type = 'bandpass';
    mf.frequency.value = 420;
    mf.Q.value = 1.4;
    m.frequency.setValueAtTime(opening ? 190 : 320, now + 0.06);
    m.frequency.linearRampToValueAtTime(opening ? 330 : 185, now + 0.56);
    mg.gain.setValueAtTime(0.001, now + 0.06);
    mg.gain.linearRampToValueAtTime(0.12, now + 0.14);
    mg.gain.setValueAtTime(0.1, now + 0.44);
    mg.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    m.connect(mf); mf.connect(mg); mg.connect(masterOut);
    m.start(now + 0.06); m.stop(now + 0.6);
  }

  function playEpbServo(engaged) {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 340;
    o.frequency.setValueAtTime(engaged ? 170 : 250, now);
    o.frequency.linearRampToValueAtTime(engaged ? 245 : 155, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.1, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    o.connect(f); f.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + 0.28);
  }

  function playBrakeSound(strength = 1) {
    if (state.muted || isPageHidden || document.hidden) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const dur = 0.22;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.pow(1 - i / data.length, 1.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(520 + strength * 260, ctx.currentTime);
    flt.frequency.exponentialRampToValueAtTime(190, ctx.currentTime + dur);
    flt.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06 * Math.min(1, strength), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur);
    src.connect(flt); flt.connect(g); g.connect(masterOut);
    src.start();
  }

  function playSpraySound(duration = 1.1) {
    if (state.muted) return;
    stopSprayNow();
    playHtmlWav('spray', 0.95);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, duration + 0.1, true);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.Q.value = 0.65;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.05);
    g.gain.setValueAtTime(0.24, now + duration - 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter); filter.connect(g); g.connect(masterOut);
    spraySource = src;
    sprayGain = g;
    src.onended = () => {
      if (spraySource === src) { spraySource = null; sprayGain = null; }
    };
    src.start(now); src.stop(now + duration + 0.05);
  }

  function playLockedChime() {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    [320, 240].forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.11;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g); g.connect(masterOut);
      o.start(t); o.stop(t + 0.1);
    });
  }

  function playWiperSwish() {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, 0.34, true);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(680, now);
    filter.frequency.linearRampToValueAtTime(1250, now + 0.16);
    filter.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    src.connect(filter); filter.connect(g); g.connect(masterOut);
    src.start(now); src.stop(now + 0.32);
  }

  function playGloveboxSound(open) {
    if (state.muted) return;
    if (open) {
      playClick(780, 0.06, 0.24);
      setTimeout(() => playClick(310, 0.14, 0.22), 110);
    } else {
      playClick(220, 0.12, 0.28);
    }
  }

  function playSqueak() {
    if (state.muted) return;
    playHtmlWav('squeak', 0.9);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(760, now);
    o.frequency.exponentialRampToValueAtTime(1380, now + 0.09);
    o.frequency.exponentialRampToValueAtTime(920, now + 0.19);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    o.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + 0.24);
  }

  function updateFanAudio() {
    const active = state.engineOn && state.climatePower && state.fanLevel > 0 && !state.muted && !isPageHidden && !document.hidden;
    if (!active) { stopFanNodeNow(); return; }
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    if (!fanNode) {
      fanNode = ctx.createBufferSource();
      fanNode.buffer = makeNoiseBuffer(ctx, 2.0, false);
      fanNode.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 0.7;
      fanGain = ctx.createGain();
      fanGain.gain.value = 0.0001;
      fanNode.connect(filter);
      filter.connect(fanGain);
      fanGain.connect(masterOut);
      fanNode.start();
    }
    const level = 0.04 + state.fanLevel * 0.022;
    fanGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
  }

  function updateEngineHumAudio() {
    const spd = Math.abs(roadSpeed);
    const revving = state.engineOn && (state.gasPressed || state.revLevel > 0.04);
    const moving = state.engineOn && !state.epbOn && (state.gear === 'D' || state.gear === 'R') && spd > 0.6;
    const active = (moving || revving) && !state.muted && !isPageHidden && !document.hidden;
    if (!active) { stopEngineHumNow(); return; }
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    if (!engineHumNode) {
      engineHumNode = ctx.createOscillator();
      engineHumNode.type = 'sawtooth';
      engineHumNode.frequency.value = 62;
      engineHumFilter = ctx.createBiquadFilter();
      engineHumFilter.type = 'lowpass';
      engineHumFilter.frequency.value = 190;
      engineHumGain = ctx.createGain();
      engineHumGain.gain.value = 0.0001;
      engineHumNode.connect(engineHumFilter);
      engineHumFilter.connect(engineHumGain);
      engineHumGain.connect(masterOut);
      engineHumNode.start();
    }
    const dcc = DCC_INFO[state.dccMode];
    const speedFrac = Math.min(1, spd / dcc.maxD);
    const throttleBoost = state.gasPressed ? 1 : state.revLevel;
    const freq = state.gear === 'R'
      ? 56 + speedFrac * 30 + throttleBoost * 20
      : (state.gear === 'P' || state.gear === 'N')
        ? 62 + state.revLevel * 84
        : (60 + speedFrac * 68 + throttleBoost * 26) * dcc.humMult;
    const cutoff = state.gear === 'R'
      ? 165 + speedFrac * 110 + throttleBoost * 85
      : (180 + speedFrac * 300 + throttleBoost * 200) * dcc.humMult;
    const gain = state.gear === 'R'
      ? 0.022 + throttleBoost * 0.015
      : 0.018 + speedFrac * 0.023 + throttleBoost * 0.022;
    engineHumNode.frequency.setTargetAtTime(freq, ctx.currentTime, 0.1);
    engineHumFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.1);
    engineHumGain.gain.setTargetAtTime(gain, ctx.currentTime, 0.1);
  }

  function syncMoodAutoTimer() {
    const cockpit = document.getElementById('cockpit-root');
    const active = state.engineOn && state.moodAuto && !isPageHidden && !document.hidden;
    if (active && !moodAutoTimer) {
      const applyHue = () => {
        if (!cockpit) return;
        const h = Math.round(moodHue % 360);
        cockpit.style.setProperty('--mood-color', `hsl(${h}, 96%, 60%)`);
        cockpit.style.setProperty('--mood-soft', `hsla(${h}, 96%, 60%, 0.30)`);
      };
      applyHue();
      moodAutoTimer = setInterval(() => {
        if (!state.engineOn || !state.moodAuto || isPageHidden || document.hidden) return;
        moodHue = (moodHue + 2.2) % 360;
        applyHue();
      }, 45);
    } else if (!active && moodAutoTimer) {
      clearInterval(moodAutoTimer);
      moodAutoTimer = null;
      if (cockpit && !state.moodAuto) {
        cockpit.style.removeProperty('--mood-color');
        cockpit.style.removeProperty('--mood-soft');
      }
    } else if (!state.moodAuto && cockpit) {
      cockpit.style.removeProperty('--mood-color');
      cockpit.style.removeProperty('--mood-soft');
    }
  }

  function syncBlinkerTimer() {
    const needBlink = (state.hazardOn || (state.engineOn && state.signal !== null)) && !isPageHidden && !document.hidden;
    if (needBlink && !blinkerTimer) {
      blinkerPhase = true;
      applyBlinkVisual();
      playClick(1160, 0.035, 0.18);
      blinkerTimer = setInterval(() => {
        if (isPageHidden || document.hidden) return;
        blinkerPhase = !blinkerPhase;
        applyBlinkVisual();
        playClick(blinkerPhase ? 1160 : 840, 0.035, 0.18);
      }, 500);
    } else if (!needBlink && blinkerTimer) {
      clearInterval(blinkerTimer);
      blinkerTimer = null;
      blinkerPhase = false;
      applyBlinkVisual();
    } else {
      if (!needBlink) blinkerPhase = false;
      applyBlinkVisual();
    }
  }

  function applyBlinkVisual() {
    const leftOn = blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'L'));
    const rightOn = blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'R'));
    const hazOn = blinkerPhase && state.hazardOn;

    const bL = document.getElementById('blink-l');
    const bR = document.getElementById('blink-r');
    if (bL) bL.classList.toggle('active', leftOn);
    if (bR) bR.classList.toggle('active', rightOn);

    const sigL = document.getElementById('sig-l');
    const sigR = document.getElementById('sig-r');
    if (sigL) {
      sigL.classList.toggle('armed', state.engineOn && state.signal === 'L');
      sigL.classList.toggle('blink-lit', leftOn);
    }
    if (sigR) {
      sigR.classList.toggle('armed', state.engineOn && state.signal === 'R');
      sigR.classList.toggle('blink-lit', rightOn);
    }

    const hazBtn = document.getElementById('btn-hazard');
    if (hazBtn) {
      hazBtn.classList.toggle('armed', state.hazardOn);
      hazBtn.classList.toggle('blink-lit', hazOn);
    }
  }

  function syncRadioTimer() {
    const active = state.engineOn && state.radioPlaying && !isPageHidden && !document.hidden;
    document.getElementById('eq-bars')?.classList.toggle('playing', active);
    if (active && !radioTimer) {
      let step = 0;
      const playStep = () => {
        if (!state.engineOn || !state.radioPlaying || isPageHidden || document.hidden) {
          stopRadioNow();
          return;
        }
        const notes = TRACKS[state.radioTrack].notes;
        const freq = notes[step % notes.length];
        step++;
        if (!state.muted) {
          const ctx = ensureAudio();
          if (ctx && masterOut) {
            if (!radioGain) {
              radioGain = ctx.createGain();
              radioGain.gain.value = 1;
              radioGain.connect(masterOut);
            }
            const now = ctx.currentTime;
            const o = ctx.createOscillator();
            const o2 = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = 'triangle';
            o2.type = 'sine';
            o.frequency.setValueAtTime(freq, now);
            o2.frequency.setValueAtTime(freq * 2, now);
            const g2 = ctx.createGain(); g2.gain.value = 0.25;
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.14, now + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
            o.connect(g); o2.connect(g2); g2.connect(g); g.connect(radioGain);
            o.start(now); o2.start(now);
            o.stop(now + 0.44); o2.stop(now + 0.44);
          }
        }
      };
      playStep();
      radioTimer = setInterval(playStep, 460);
    } else if (!active) {
      stopRadioNow();
    }
  }

  function syncReverseBeep() {
    const active = state.engineOn && state.gear === 'R' && !state.muted && !isPageHidden && !document.hidden;
    if (active && !parkBeepTimer) {
      parkBeepTimer = setInterval(() => {
        if (state.engineOn && state.gear === 'R' && !isPageHidden && !document.hidden) {
          playClick(1480, 0.09, 0.14);
        }
      }, 950);
    } else if (!active && parkBeepTimer) {
      clearInterval(parkBeepTimer);
      parkBeepTimer = null;
    }
  }

  /* =========================================================
     TOAST FEEDBACK
     ========================================================= */
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('hud-toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* =========================================================
     TRUE 3D PERSPECTIVE COASTAL HIGHWAY & REAR CAMERA ENGINE (60FPS)
     - 360-segment curved & hilly Big Sur coastal loop
     - Pure White 2024 Multivan T7 lower-1/3 hood overlay on top
     - Real Brake & Gas pedals + DCC drive modes + EPB Auto-Hold
     - Matching 3D Rear Assist Camera with Pure White Multivan bumper
     ========================================================= */
  const roadCanvas = document.getElementById('road-canvas');
  const rctx = roadCanvas.getContext('2d');
  const canvas = document.getElementById('windshield-canvas');
  const wctx = canvas.getContext('2d');
  const camCanvas = document.getElementById('camera-canvas');
  const cctx = camCanvas ? camCanvas.getContext('2d') : null;
  let cw = 960, ch = 260;
  let camW = 240, camH = 84;
  let droplets = [];
  let sprayParticles = [];
  let sprayFrames = 0;

  const SEG_LEN = 200;
  const ROAD_W = 1400;
  const CAM_H = 1140; // Slightly higher Multivan MPV commanding driver eye height
  const CAM_D = 0.84;
  const DRAW_SEGS = 92;
  const TRACK_SEGS = 360;
  const TRACK_LEN = TRACK_SEGS * SEG_LEN;

  let roadSpeed = 0;
  let worldZ = 18 * SEG_LEN;
  let playerX = 0.44;
  let skyOffset = 0;
  let smoothedSteer = 0;
  let rainBlend = 0;
  let lastFrameTime = performance.now();

  let wiperAngle = 0;
  let wiperDir = 1;
  let wiperMoving = false;
  let wiperPauseFrames = 0;
  let lastSwishSide = -1;

  function hashNoise(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  const trackSegments = [];
  (function buildCoastalTrack() {
    for (let i = 0; i < TRACK_SEGS; i++) {
      let curve = 0;
      if (i >= 24 && i < 82) {
        curve = 2.1 * Math.sin(Math.PI * ((i - 24) / 58));
      } else if (i >= 104 && i < 164) {
        curve = -2.3 * Math.sin(Math.PI * ((i - 104) / 60));
      } else if (i >= 190 && i < 245) {
        curve = 1.85 * Math.sin(Math.PI * ((i - 190) / 55));
      } else if (i >= 270 && i < 332) {
        curve = -1.75 * Math.sin(Math.PI * ((i - 270) / 62));
      }
      const a = (i / TRACK_SEGS) * Math.PI * 2;
      const y = Math.sin(a * 2) * 520 + Math.sin(a * 5 + 0.8) * 240;

      const props = [];
      const r1 = hashNoise(i * 3.1 + 1);
      const r2 = hashNoise(i * 7.7 + 19);
      if (i % 3 === 0) {
        props.push({ side: -1, offset: -1.42 - r1 * 0.65, type: r2 < 0.48 ? 'cypress' : (r2 < 0.82 ? 'pine' : 'bush'), scale: 0.82 + r1 * 0.55 });
      }
      if (i % 4 === 1) {
        props.push({ side: -1, offset: -1.24 - r2 * 0.35, type: r1 < 0.62 ? 'rock' : 'bush', scale: 0.78 + r2 * 0.52 });
      }
      if (Math.abs(curve) > 1.35 && i % 6 === 0) {
        props.push({ side: curve > 0 ? -1 : 1, offset: curve > 0 ? -1.16 : 1.18, type: curve > 0 ? 'chevron_r' : 'chevron_l', scale: 0.92 });
      }
      if (i === 14 || i === 184) props.push({ side: 1, offset: 1.24, type: 'sign_hwy', scale: 1.0 });
      if (i === 95 || i === 260) props.push({ side: 1, offset: 1.22, type: 'sign_50', scale: 0.96 });
      if (i % 5 === 2) props.push({ side: 1, offset: 1.13, type: 'milepost', scale: 0.85 });
      if (i % 11 === 5) props.push({ side: -1, offset: -2.15 - r1 * 0.55, type: r2 < 0.55 ? 'cypress' : 'pine', scale: 0.9 + r1 * 0.35 });
      if (i === 52 || i === 225) props.push({ side: 1, offset: 2.35, type: 'lighthouse', scale: 1.35 });

      trackSegments.push({ index: i, curve, y, props, band: Math.floor(i / 2) % 2, dash: (i % 3) !== 2 });
    }
    for (let i = 0; i < TRACK_SEGS; i++) {
      trackSegments[i].y2 = trackSegments[(i + 1) % TRACK_SEGS].y;
    }
  })();

  const trafficCars = [
    { z: 32 * SEG_LEN,  offset: -0.47, speed: -34, body: '#e63946', roof: '#ffffff', style: 'coupe' },
    { z: 96 * SEG_LEN,  offset: -0.49, speed: -30, body: '#f4b400', roof: '#f4b400', style: 'bug' },
    { z: 158 * SEG_LEN, offset: -0.46, speed: -28, body: '#2b9cd8', roof: '#f4f1ea', style: 'van' },
    { z: 220 * SEG_LEN, offset: -0.48, speed: -36, body: '#1f7a4c', roof: '#f7f4ec', style: 'coupe' },
    { z: 280 * SEG_LEN, offset: -0.47, speed: -32, body: '#d8dee6', roof: '#c4ccd6', style: 'suv' },
    { z: 332 * SEG_LEN, offset: -0.48, speed: -29, body: '#ff7b29', roof: '#1e2024', style: 'coupe' }
  ];

  const skyClouds = [
    { u: 0.12, v: 0.28, s: 1.05 },
    { u: 0.34, v: 0.18, s: 0.85 },
    { u: 0.58, v: 0.32, s: 1.25 },
    { u: 0.79, v: 0.21, s: 0.92 },
    { u: 0.94, v: 0.35, s: 0.78 }
  ];
  const seagulls = [
    { u: 0.68, v: 0.38, phase: 0.0, spd: 0.012 },
    { u: 0.74, v: 0.29, phase: 2.1, spd: 0.015 },
    { u: 0.82, v: 0.44, phase: 4.0, spd: 0.010 }
  ];

  function lerpNum(a, b, t) { return a + (b - a) * t; }
  function lerpRgb(c1, c2, t) {
    return `rgb(${Math.round(lerpNum(c1[0], c2[0], t))},${Math.round(lerpNum(c1[1], c2[1], t))},${Math.round(lerpNum(c1[2], c2[2], t))})`;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = rect.width;
    ch = rect.height;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    roadCanvas.width = Math.round(cw * dpr);
    roadCanvas.height = Math.round(ch * dpr);
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (camCanvas) {
      const cr = camCanvas.getBoundingClientRect();
      if (cr.width && cr.height) {
        camW = cr.width;
        camH = cr.height;
        camCanvas.width = Math.round(camW * dpr);
        camCanvas.height = Math.round(camH * dpr);
        cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }
  window.addEventListener('resize', resizeCanvas);

  function drawCoastalBackdrop(ctx, W, H, horizonY, parallaxX, isRear, timeSec) {
    const rb = rainBlend;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 4);
    skyGrad.addColorStop(0, lerpRgb([58, 128, 212], [68, 86, 106], rb));
    skyGrad.addColorStop(0.58, lerpRgb([118, 178, 232], [108, 124, 140], rb));
    skyGrad.addColorStop(1, lerpRgb([196, 224, 242], [148, 160, 172], rb));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, Math.max(1, horizonY + 3));

    const sunDir = isRear ? 0.22 : 0.78;
    const sunX = (((sunDir - parallaxX * 0.14) % 1.4) + 1.4) % 1.4 - 0.2;
    if (rb < 0.92) {
      const sx = sunX * W;
      const sy = horizonY * 0.42;
      const sunR = Math.max(18, H * 0.26);
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sunR);
      sg.addColorStop(0, `rgba(255, 250, 224, ${0.88 * (1 - rb)})`);
      sg.addColorStop(0.32, `rgba(255, 236, 185, ${0.34 * (1 - rb)})`);
      sg.addColorStop(1, 'rgba(255, 236, 185, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = lerpRgb([255, 255, 255], [176, 188, 200], rb);
    ctx.globalAlpha = lerpNum(0.72, 0.52, rb);
    for (let i = 0; i < skyClouds.length; i++) {
      const c = skyClouds[i];
      const u = (((c.u - parallaxX * 0.08 + timeSec * 0.002) % 1.3) + 1.3) % 1.3 - 0.15;
      const cx = u * W;
      const cy = c.v * horizonY;
      const r = Math.max(6, H * 0.065 * c.s);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 2.3, r * 0.72, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - r * 1.1, cy + r * 0.12, r * 1.3, r * 0.56, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 1.15, cy + r * 0.14, r * 1.2, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const oceanBaseY = Math.floor(horizonY);
    const oceanH = H - oceanBaseY;
    const oceanGrad = ctx.createLinearGradient(0, oceanBaseY, 0, H);
    oceanGrad.addColorStop(0, lerpRgb([46, 114, 168], [52, 74, 94], rb));
    oceanGrad.addColorStop(0.45, lerpRgb([28, 92, 142], [40, 58, 76], rb));
    oceanGrad.addColorStop(1, lerpRgb([22, 68, 110], [32, 46, 62], rb));
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, oceanBaseY, W, oceanH);

    const oceanSideL = isRear ? 0 : W * 0.44;
    const oceanSideR = isRear ? W * 0.56 : W;
    ctx.fillStyle = `rgba(235, 248, 255, ${lerpNum(0.36, 0.16, rb)})`;
    for (let wIdx = 0; wIdx < 16; wIdx++) {
      const f = (wIdx + 0.5) / 16;
      const wy = oceanBaseY + Math.pow(f, 1.55) * (oceanH * 0.62);
      const wx = oceanSideL + (((wIdx * 0.29 + Math.sin(timeSec * 1.4 + wIdx) * 0.03 - parallaxX * 0.18) % 1 + 1) % 1) * (oceanSideR - oceanSideL);
      const ww = (8 + f * 26) * (W / 900);
      ctx.fillRect(wx, wy, ww, Math.max(1, 0.8 + f * 1.3));
    }

    if (!isRear) {
      for (let b = 0; b < 2; b++) {
        const bu = 0.72 + b * 0.14 - parallaxX * 0.16 + Math.sin(timeSec * 0.25 + b) * 0.008;
        const bx = (((bu % 1.2) + 1.2) % 1.2 - 0.1) * W;
        const by = oceanBaseY + (b === 0 ? 5 : 10) * (H / 160);
        if (bx > W * 0.48 && bx < W * 0.96) {
          const bs = (b === 0 ? 5.5 : 8.0) * (H / 160);
          ctx.fillStyle = 'rgba(255, 253, 248, 0.92)';
          ctx.beginPath();
          ctx.moveTo(bx, by - bs);
          ctx.lineTo(bx + bs * 0.55, by);
          ctx.lineTo(bx, by);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#31445a';
          ctx.fillRect(bx - bs * 0.35, by, bs * 1.0, Math.max(1.2, bs * 0.22));
        }
      }
    }

    const drawRidge = (shiftFactor, amp, color, sideBias) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 2);
      const steps = 28;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const px = u * W;
        const worldU = u + parallaxX * shiftFactor;
        const hWave = (Math.sin(worldU * 7.2) * 0.5 + Math.sin(worldU * 14.5 + 1.4) * 0.3 + Math.cos(worldU * 23.0) * 0.2) * 0.5 + 0.5;
        const mask = isRear
          ? Math.max(0, Math.min(1, (u - (0.34 - sideBias)) * 2.2))
          : Math.max(0, Math.min(1, ((0.66 + sideBias) - u) * 2.2));
        ctx.lineTo(px, horizonY + 2 - hWave * amp * mask);
      }
      ctx.lineTo(W, horizonY + 2);
      ctx.closePath();
      ctx.fill();
    };
    drawRidge(0.18, horizonY * 0.85, lerpRgb([112, 144, 166], [88, 102, 116], rb), 0.1);
    drawRidge(0.32, horizonY * 0.64, lerpRgb([78, 114, 96], [64, 82, 78], rb), 0.0);

    if (rb < 0.7 && !isRear) {
      ctx.strokeStyle = `rgba(250, 252, 255, ${0.78 * (1 - rb)})`;
      ctx.lineWidth = Math.max(1, W / 700);
      for (let g = 0; g < seagulls.length; g++) {
        const bd = seagulls[g];
        const bx = (((bd.u + timeSec * bd.spd - parallaxX * 0.12) % 1.1) + 1.1) % 1.1 * W;
        const by = bd.v * horizonY + Math.sin(timeSec * 2.2 + bd.phase) * 3;
        const flap = Math.sin(timeSec * 5.8 + bd.phase) * 2.6;
        const span = Math.max(3.5, W * 0.0065);
        ctx.beginPath();
        ctx.moveTo(bx - span, by - flap);
        ctx.quadraticCurveTo(bx - span * 0.4, by - 2.2, bx, by);
        ctx.quadraticCurveTo(bx + span * 0.4, by - 2.2, bx + span, by - flap);
        ctx.stroke();
      }
    }
  }

  function fillQuad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  function drawRoadsideProp(ctx, prop, sx, sy, scale, W, H, fogAlpha) {
    const meterPx = scale * H * 375;
    if (meterPx < 1.2) return;
    const m = meterPx * prop.scale;
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, 1 - fogAlpha * 0.72);

    if (prop.type === 'cypress') {
      const h = m * 3.4;
      const trunkW = Math.max(1.4, h * 0.085);
      const trunkH = h * 0.42;
      ctx.fillStyle = 'rgba(18, 24, 18, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, h * 0.34, Math.max(1.2, h * 0.065), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e3928';
      ctx.fillRect(sx - trunkW * 0.5, sy - trunkH, trunkW, trunkH);
      const tiers = [
        { dx: 0, dy: -h * 0.50, rx: h * 0.38, ry: h * 0.19, col: '#224a30' },
        { dx: -h * 0.15, dy: -h * 0.66, rx: h * 0.31, ry: h * 0.18, col: '#2d5d3b' },
        { dx: h * 0.14, dy: -h * 0.62, rx: h * 0.28, ry: h * 0.16, col: '#275234' },
        { dx: -h * 0.03, dy: -h * 0.82, rx: h * 0.26, ry: h * 0.14, col: '#3d744c' }
      ];
      for (let t = 0; t < tiers.length; t++) {
        ctx.fillStyle = tiers[t].col;
        ctx.beginPath();
        ctx.ellipse(sx + tiers[t].dx, sy + tiers[t].dy, tiers[t].rx, tiers[t].ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (prop.type === 'pine') {
      const h = m * 3.8;
      const trunkW = Math.max(1.2, h * 0.075);
      ctx.fillStyle = '#483424';
      ctx.fillRect(sx - trunkW * 0.5, sy - h * 0.26, trunkW, h * 0.26);
      const cols = ['#1c412b', '#255336', '#316844'];
      for (let t = 0; t < 3; t++) {
        const yBot = sy - h * (0.22 + t * 0.24);
        const yTop = sy - h * (0.60 + t * 0.22);
        const halfW = h * (0.30 - t * 0.072);
        ctx.fillStyle = cols[t];
        ctx.beginPath();
        ctx.moveTo(sx, yTop);
        ctx.lineTo(sx - halfW, yBot);
        ctx.lineTo(sx + halfW, yBot);
        ctx.closePath();
        ctx.fill();
      }
    } else if (prop.type === 'bush') {
      const h = m * 1.15;
      ctx.fillStyle = '#385c37';
      ctx.beginPath();
      ctx.ellipse(sx, sy - h * 0.22, h * 0.56, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#507b45';
      ctx.beginPath();
      ctx.ellipse(sx - h * 0.15, sy - h * 0.30, h * 0.32, h * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      if (h > 10) {
        ctx.fillStyle = '#ffaa22';
        const dot = Math.max(1.4, h * 0.08);
        ctx.fillRect(sx - h * 0.18, sy - h * 0.34, dot, dot);
        ctx.fillRect(sx + h * 0.12, sy - h * 0.24, dot, dot);
      }
    } else if (prop.type === 'rock') {
      const h = m * 1.25;
      ctx.fillStyle = '#7e6c57';
      ctx.beginPath();
      ctx.moveTo(sx - h * 0.62, sy);
      ctx.lineTo(sx - h * 0.42, sy - h * 0.54);
      ctx.lineTo(sx + h * 0.05, sy - h * 0.68);
      ctx.lineTo(sx + h * 0.48, sy - h * 0.40);
      ctx.lineTo(sx + h * 0.58, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a08c73';
      ctx.beginPath();
      ctx.moveTo(sx - h * 0.42, sy - h * 0.54);
      ctx.lineTo(sx + h * 0.05, sy - h * 0.68);
      ctx.lineTo(sx + h * 0.15, sy - h * 0.22);
      ctx.lineTo(sx - h * 0.25, sy - h * 0.18);
      ctx.closePath();
      ctx.fill();
    } else if (prop.type === 'milepost') {
      const ph = m * 0.85;
      const pw = Math.max(1.4, ph * 0.16);
      ctx.fillStyle = '#eceae4';
      ctx.fillRect(sx - pw * 0.5, sy - ph, pw, ph);
      ctx.fillStyle = '#38b6ff';
      ctx.fillRect(sx - pw * 0.5, sy - ph * 0.82, pw, Math.max(1.2, ph * 0.22));
    } else if (prop.type === 'chevron_r' || prop.type === 'chevron_l') {
      const h = m * 1.55;
      const postW = Math.max(1.1, h * 0.055);
      const signW = h * 0.34;
      const signH = h * 0.40;
      ctx.fillStyle = '#5a5f66';
      ctx.fillRect(sx - postW * 0.5, sy - h * 0.62, postW, h * 0.62);
      ctx.fillStyle = '#f5c018';
      ctx.fillRect(sx - signW * 0.5, sy - h * 0.96, signW, signH);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = Math.max(1.1, signW * 0.16);
      const dir = prop.type === 'chevron_r' ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(sx - dir * signW * 0.2, sy - h * 0.88);
      ctx.lineTo(sx + dir * signW * 0.22, sy - h * 0.76);
      ctx.lineTo(sx - dir * signW * 0.2, sy - h * 0.64);
      ctx.stroke();
    } else if (prop.type === 'sign_50') {
      const h = m * 1.85;
      const postW = Math.max(1.2, h * 0.05);
      const r = h * 0.22;
      ctx.fillStyle = '#686d75';
      ctx.fillRect(sx - postW * 0.5, sy - h * 0.72, postW, h * 0.72);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy - h * 0.80, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d92b2b';
      ctx.lineWidth = Math.max(1.2, r * 0.22);
      ctx.stroke();
      if (r > 4.5) {
        ctx.fillStyle = '#16181c';
        ctx.font = `900 ${Math.round(r * 1.08)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('50', sx, sy - h * 0.79);
      }
    } else if (prop.type === 'sign_hwy') {
      const h = m * 1.9;
      const postW = Math.max(1.1, h * 0.045);
      const bw = h * 0.64;
      const bh = h * 0.32;
      ctx.fillStyle = '#62676f';
      ctx.fillRect(sx - bw * 0.34, sy - h * 0.65, postW, h * 0.65);
      ctx.fillRect(sx + bw * 0.34 - postW, sy - h * 0.65, postW, h * 0.65);
      ctx.fillStyle = '#146b42';
      ctx.fillRect(sx - bw * 0.5, sy - h * 0.94, bw, bh);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.8, h * 0.02);
      ctx.strokeRect(sx - bw * 0.46, sy - h * 0.90, bw * 0.92, bh * 0.8);
      if (bh > 7) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(5.5, Math.round(bh * 0.48))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HWY 1', sx, sy - h * 0.78);
      }
    } else if (prop.type === 'lighthouse') {
      const lh = m * 5.2;
      const lw = lh * 0.24;
      ctx.fillStyle = 'rgba(230, 246, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + lh * 0.04, lw * 2.1, Math.max(1.5, lh * 0.065), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6c5c4a';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 1.85, sy + lh * 0.03);
      ctx.lineTo(sx - lw * 1.15, sy - lh * 0.12);
      ctx.lineTo(sx + lw * 0.95, sy - lh * 0.14);
      ctx.lineTo(sx + lw * 1.75, sy + lh * 0.03);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#476b43';
      ctx.beginPath();
      ctx.ellipse(sx, sy - lh * 0.09, lw * 1.05, Math.max(1.2, lh * 0.06), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8f6f0';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 0.55, sy - lh * 0.06);
      ctx.lineTo(sx - lw * 0.34, sy - lh * 0.82);
      ctx.lineTo(sx + lw * 0.34, sy - lh * 0.82);
      ctx.lineTo(sx + lw * 0.55, sy - lh * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d6332c';
      ctx.fillRect(sx - lw * 0.44, sy - lh * 0.56, lw * 0.88, lh * 0.16);
      ctx.fillRect(sx - lw * 0.50, sy - lh * 0.26, lw * 1.0, lh * 0.16);
      ctx.fillStyle = '#22262c';
      ctx.fillRect(sx - lw * 0.4, sy - lh * 0.86, lw * 0.8, lh * 0.06);
      ctx.fillStyle = '#ffea94';
      ctx.fillRect(sx - lw * 0.28, sy - lh * 0.95, lw * 0.56, lh * 0.09);
      ctx.fillStyle = '#c92a24';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 0.36, sy - lh * 0.95);
      ctx.lineTo(sx, sy - lh * 1.08);
      ctx.lineTo(sx + lw * 0.36, sy - lh * 0.95);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function draw3DCar(ctx, car, sx, sy, scale, laneHalfW, H, isRear, fogAlpha) {
    const carW = laneHalfW * 0.56;
    if (carW < 3.5) return;
    const meterPx = scale * H * 375;
    const carH = Math.min(carW * 0.82, meterPx * (car.style === 'van' ? 1.72 : car.style === 'suv' ? 1.56 : 1.32));
    ctx.save();
    ctx.globalAlpha = Math.max(0.14, 1 - fogAlpha * 0.62);

    ctx.fillStyle = 'rgba(10, 14, 18, 0.52)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + carH * 0.03, carW * 0.54, Math.max(1.4, carH * 0.12), 0, 0, Math.PI * 2);
    ctx.fill();

    const tw = carW * 0.16;
    const th = carH * 0.25;
    ctx.fillStyle = '#15171b';
    ctx.fillRect(sx - carW * 0.44, sy - th * 0.88, tw, th);
    ctx.fillRect(sx + carW * 0.44 - tw, sy - th * 0.88, tw, th);

    const bodyY = sy - carH * 0.58;
    const bodyH = carH * 0.44;
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.roundRect(sx - carW * 0.48, bodyY, carW * 0.96, bodyH, Math.max(1.5, carW * 0.1));
    ctx.fill();

    const cabW = carW * (car.style === 'van' ? 0.84 : 0.72);
    const cabH = carH * 0.42;
    const cabY = bodyY - cabH * 0.82;
    ctx.fillStyle = car.roof;
    ctx.beginPath();
    ctx.roundRect(sx - cabW * 0.5, cabY, cabW, cabH, Math.max(1.5, carW * 0.14));
    ctx.fill();

    ctx.fillStyle = '#1d2d3e';
    ctx.beginPath();
    ctx.roundRect(sx - cabW * 0.41, cabY + cabH * 0.16, cabW * 0.82, cabH * 0.62, Math.max(1, carW * 0.08));
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 224, 250, 0.26)';
    ctx.fillRect(sx - cabW * 0.34, cabY + cabH * 0.22, cabW * 0.22, cabH * 0.45);

    const lampR = Math.max(1.3, carW * 0.075);
    const lampY = bodyY + bodyH * 0.42;
    if (!isRear) {
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(sx - carW * 0.34, lampY, lampR, 0, Math.PI * 2);
      ctx.arc(sx + carW * 0.34, lampY, lampR, 0, Math.PI * 2);
      ctx.fill();
      if (rainBlend > 0.25) {
        ctx.fillStyle = `rgba(255, 240, 175, ${0.34 * rainBlend})`;
        ctx.beginPath();
        ctx.arc(sx - carW * 0.34, lampY, lampR * 2.4, 0, Math.PI * 2);
        ctx.arc(sx + carW * 0.34, lampY, lampR * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1e2024';
      ctx.fillRect(sx - carW * 0.16, bodyY + bodyH * 0.36, carW * 0.32, bodyH * 0.32);
    } else {
      ctx.fillStyle = '#ff3b30';
      ctx.fillRect(sx - carW * 0.42, lampY - lampR * 0.6, lampR * 1.9, lampR * 1.1);
      ctx.fillRect(sx + carW * 0.42 - lampR * 1.9, lampY - lampR * 0.6, lampR * 1.9, lampR * 1.1);
    }
    ctx.fillStyle = '#262930';
    ctx.fillRect(sx - carW * 0.46, sy - carH * 0.19, carW * 0.92, Math.max(1.3, carH * 0.1));
    ctx.restore();
  }

  function render3DRoadScene(ctx, W, H, opts) {
    const isRear = !!opts.isRear;
    const baseHorizonY = H * (isRear ? 0.34 : 0.23);
    const dir = isRear ? -1 : 1;
    const timeSec = performance.now() * 0.001;
    const rb = rainBlend;

    const camWorldZ = ((worldZ % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
    const baseIdx = Math.floor(camWorldZ / SEG_LEN) % TRACK_SEGS;
    const basePct = (camWorldZ % SEG_LEN) / SEG_LEN;
    const baseSeg = trackSegments[baseIdx];
    const nextSeg = trackSegments[(baseIdx + 1) % TRACK_SEGS];
    const playerY = lerpNum(baseSeg.y, nextSeg.y, basePct);

    const slope = (nextSeg.y - baseSeg.y) / SEG_LEN;
    const horizonY = baseHorizonY + (isRear ? -slope : slope) * H * 0.045;
    const camX = (isRear ? -playerX : playerX) * (ROAD_W * 0.5);
    const camY = playerY + (isRear ? CAM_H * 0.72 : CAM_H);

    drawCoastalBackdrop(ctx, W, H, horizonY, isRear ? -skyOffset : skyOffset, isRear, timeSec);

    const drawCount = isRear ? 52 : DRAW_SEGS;
    const projected = [];
    let xAcc = 0;
    let dx = (isRear ? baseSeg.curve : -baseSeg.curve) * (isRear ? (1 - basePct) : basePct);
    let maxY = H + 20;

    for (let n = 0; n < drawCount; n++) {
      const segIdx = ((baseIdx + dir * n) % TRACK_SEGS + TRACK_SEGS) % TRACK_SEGS;
      const seg = trackSegments[segIdx];
      const z1 = (n === 0 ? 0.15 : n - (isRear ? (1 - basePct) : basePct)) * SEG_LEN;
      const z2 = (n + 1 - (isRear ? (1 - basePct) : basePct)) * SEG_LEN;
      const dz1 = Math.max(90, z1);
      const dz2 = Math.max(120, z2);

      const x1World = xAcc;
      xAcc += dx;
      dx += (isRear ? -seg.curve : seg.curve);
      const x2World = xAcc;

      const s1 = CAM_D / dz1;
      const s2 = CAM_D / dz2;
      const y1World = isRear ? seg.y2 : seg.y;
      const y2World = isRear ? seg.y : seg.y2;

      const sx1 = W * 0.5 + s1 * (x1World - camX) * (W * 0.5);
      const sy1 = horizonY - s1 * (y1World - camY) * (H * 0.5);
      const sw1 = s1 * (ROAD_W * 0.5) * (W * 0.5);

      const sx2 = W * 0.5 + s2 * (x2World - camX) * (W * 0.5);
      const sy2 = horizonY - s2 * (y2World - camY) * (H * 0.5);
      const sw2 = s2 * (ROAD_W * 0.5) * (W * 0.5);

      const clipY = maxY;
      const visible = sy2 < maxY && sy1 > horizonY - 4;
      if (sy2 < maxY) maxY = sy2;

      projected.push({ seg, segIdx, n, dz1, s1, s2, sx1, sy1, sw1, sx2, sy2, sw2, clipY, visible });
    }

    for (let k = projected.length - 1; k >= 0; k--) {
      const p = projected[k];
      if (!p.visible) continue;
      const { seg, sx1, sy1, sw1, sx2, sy2, sw2, n, dz1 } = p;
      const alt = seg.band === 1;
      const fog = Math.min(1, Math.pow(n / drawCount, 1.7));

      const grassLeft = alt ? lerpRgb([86, 108, 68], [58, 74, 54], rb) : lerpRgb([74, 96, 60], [50, 64, 48], rb);
      const cliffRight = alt ? lerpRgb([118, 106, 82], [78, 76, 68], rb) : lerpRgb([106, 94, 72], [70, 68, 62], rb);

      if (!isRear) {
        fillQuad(ctx, 0, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, 0, sy2, grassLeft);
        fillQuad(ctx, sx1 + sw1, sy1, sx1 + sw1 * 1.52, sy1, sx2 + sw2 * 1.52, sy2, sx2 + sw2, sy2, cliffRight);
        fillQuad(ctx, sx1 + sw1 * 1.52, sy1, sx1 + sw1 * 1.66, sy1, sx2 + sw2 * 1.66, sy2, sx2 + sw2 * 1.52, sy2, `rgba(225, 244, 255, ${0.42 * (1 - fog)})`);
      } else {
        fillQuad(ctx, sx1 - sw1 * 1.52, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, sx2 - sw2 * 1.52, sy2, cliffRight);
        fillQuad(ctx, sx1 + sw1, sy1, W, sy1, W, sy2, sx2 + sw2, sy2, grassLeft);
      }

      const shCol = alt ? lerpRgb([144, 132, 110], [92, 90, 84], rb) : lerpRgb([130, 118, 98], [82, 82, 78], rb);
      fillQuad(ctx, sx1 - sw1 * 1.18, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, sx2 - sw2 * 1.18, sy2, shCol);
      fillQuad(ctx, sx1 + sw1, sy1, sx1 + sw1 * 1.18, sy1, sx2 + sw2 * 1.18, sy2, sx2 + sw2, sy2, shCol);

      const roadCol = alt ? lerpRgb([82, 86, 94], [52, 60, 72], rb) : lerpRgb([72, 76, 84], [46, 54, 65], rb);
      fillQuad(ctx, sx1 - sw1, sy1, sx1 + sw1, sy1, sx2 + sw2, sy2, sx2 - sw2, sy2, roadCol);

      const trackCol = rb > 0.35 ? 'rgba(180, 210, 240, 0.08)' : 'rgba(20, 24, 30, 0.13)';
      fillQuad(ctx, sx1 + sw1 * 0.24, sy1, sx1 + sw1 * 0.72, sy1, sx2 + sw2 * 0.72, sy2, sx2 + sw2 * 0.24, sy2, trackCol);
      fillQuad(ctx, sx1 - sw1 * 0.72, sy1, sx1 - sw1 * 0.24, sy1, sx2 - sw2 * 0.24, sy2, sx2 - sw2 * 0.72, sy2, trackCol);

      const edgeW1 = Math.max(0.7, sw1 * 0.032);
      const edgeW2 = Math.max(0.5, sw2 * 0.032);
      const whiteCol = `rgba(244, 246, 248, ${0.88 * (1 - fog * 0.6)})`;
      fillQuad(ctx, sx1 - sw1 * 0.94, sy1, sx1 - sw1 * 0.94 + edgeW1, sy1, sx2 - sw2 * 0.94 + edgeW2, sy2, sx2 - sw2 * 0.94, sy2, whiteCol);
      fillQuad(ctx, sx1 + sw1 * 0.94 - edgeW1, sy1, sx1 + sw1 * 0.94, sy1, sx2 + sw2 * 0.94, sy2, sx2 + sw2 * 0.94 - edgeW2, sy2, whiteCol);

      const yGap1 = sw1 * 0.024;
      const yGap2 = sw2 * 0.024;
      const yW1 = Math.max(0.7, sw1 * 0.026);
      const yW2 = Math.max(0.5, sw2 * 0.026);
      const yelCol = `rgba(248, 194, 46, ${0.94 * (1 - fog * 0.55)})`;
      fillQuad(ctx, sx1 - yGap1 - yW1, sy1, sx1 - yGap1, sy1, sx2 - yGap2, sy2, sx2 - yGap2 - yW2, sy2, yelCol);
      fillQuad(ctx, sx1 + yGap1, sy1, sx1 + yGap1 + yW1, sy1, sx2 + yGap2 + yW2, sy2, sx2 + yGap2, sy2, yelCol);

      if (alt && sw1 > 16) {
        ctx.fillStyle = `rgba(255, 232, 130, ${0.85 * (1 - fog)})`;
        ctx.beginPath();
        ctx.arc((sx1 + sx2) * 0.5, (sy1 + sy2) * 0.5, Math.max(0.9, sw1 * 0.012), 0, Math.PI * 2);
        ctx.fill();
      }

      const grSide = isRear ? -1 : 1;
      const gx1 = sx1 + grSide * sw1 * 1.10;
      const gx2 = sx2 + grSide * sw2 * 1.10;
      const m1 = p.s1 * H * 375;
      const m2 = p.s2 * H * 375;
      const railH1 = m1 * 0.72;
      const railH2 = m2 * 0.72;
      const postH1 = m1 * 0.84;
      if (sw1 > 6 && dz1 > 220) {
        const pw = Math.max(1.0, m1 * 0.10);
        ctx.fillStyle = '#4e545c';
        ctx.fillRect(gx1 - pw * 0.5, sy1 - postH1, pw, postH1);
        const beamCol = alt ? '#cfd6de' : '#b8c0ca';
        fillQuad(ctx, gx1, sy1 - railH1, gx1, sy1 - railH1 * 0.52, gx2, sy2 - railH2 * 0.52, gx2, sy2 - railH2, beamCol);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.48 * (1 - fog)})`;
        ctx.lineWidth = Math.max(0.6, m1 * 0.03);
        ctx.beginPath();
        ctx.moveTo(gx1, sy1 - railH1);
        ctx.lineTo(gx2, sy2 - railH2);
        ctx.stroke();
      }

      const minPropDz = isRear ? 380 : 680;
      if (seg.props.length > 0 && dz1 >= minPropDz) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, Math.max(0, p.clipY));
        ctx.clip();
        for (let pi = 0; pi < seg.props.length; pi++) {
          const prop = seg.props[pi];
          const off = isRear ? -prop.offset : prop.offset;
          drawRoadsideProp(ctx, prop, sx1 + sw1 * off, sy1, p.s1, W, H, fog);
        }
        ctx.restore();
      }

      if (dz1 >= minPropDz) {
        for (let ci = 0; ci < trafficCars.length; ci++) {
          const car = trafficCars[ci];
          const carSegIdx = Math.floor((((car.z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / SEG_LEN) % TRACK_SEGS;
          if (carSegIdx === p.segIdx) {
            const carPct = ((((car.z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) % SEG_LEN) / SEG_LEN;
            const tLerp = isRear ? (1 - carPct) : carPct;
            const cx = lerpNum(sx1, sx2, tLerp) + lerpNum(sw1, sw2, tLerp) * (isRear ? -car.offset : car.offset);
            const cy = lerpNum(sy1, sy2, tLerp);
            const cs = lerpNum(p.s1, p.s2, tLerp);
            const csw = lerpNum(sw1, sw2, tLerp);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, W, Math.max(0, p.clipY));
            ctx.clip();
            draw3DCar(ctx, car, cx, cy, cs, csw, H, isRear, fog);
            ctx.restore();
          }
        }
      }
    }

    const mistGrad = ctx.createLinearGradient(0, horizonY - 8, 0, horizonY + 14);
    mistGrad.addColorStop(0, 'rgba(205, 224, 240, 0)');
    mistGrad.addColorStop(0.45, `rgba(${rb > 0.5 ? '145,160,175' : '212,230,244'}, ${lerpNum(0.32, 0.42, rb)})`);
    mistGrad.addColorStop(1, 'rgba(205, 224, 240, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 8, W, 22);
  }

  function drawInfiniteRoad() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) * 0.001));
    lastFrameTime = now;

    const dcc = DCC_INFO[state.dccMode];
    const inDrive = state.engineOn && !state.epbOn && state.gear === 'D';
    const inReverse = state.engineOn && !state.epbOn && state.gear === 'R';
    const isMovingGear = inDrive || inReverse;

    if (state.brakePressed) {
      const decel = Math.max(52, Math.abs(roadSpeed) * 2.5) * dt;
      if (Math.abs(roadSpeed) <= decel + 1.2) {
        roadSpeed = 0;
        if (isMovingGear) state.brakeStopped = true;
      } else {
        roadSpeed -= Math.sign(roadSpeed) * decel;
      }
      state.revLevel += (0 - state.revLevel) * Math.min(1, dt * 8);
    } else if (state.gasPressed && state.engineOn) {
      state.brakeStopped = false;
      state.revLevel += (1 - state.revLevel) * Math.min(1, dt * 5.5);
      if (inDrive) {
        const accel = (26 + (dcc.maxD - Math.max(0, roadSpeed)) * 0.55) * dt;
        roadSpeed = Math.min(dcc.maxD, Math.max(0, roadSpeed) + accel);
      } else if (inReverse) {
        const maxR = -30;
        const accel = (16 + (Math.abs(maxR) - Math.abs(Math.min(0, roadSpeed))) * 0.65) * dt;
        roadSpeed = Math.max(maxR, Math.min(0, roadSpeed) - accel);
      } else {
        roadSpeed += (0 - roadSpeed) * Math.min(1, dt * 4.5);
        if (Math.abs(roadSpeed) < 0.2) roadSpeed = 0;
      }
    } else {
      state.revLevel += (0 - state.revLevel) * Math.min(1, dt * 5.0);
      if (!isMovingGear || state.brakeStopped) {
        roadSpeed += (0 - roadSpeed) * Math.min(1, dt * 4.2);
        if (Math.abs(roadSpeed) < 0.2) roadSpeed = 0;
      } else if (inDrive) {
        const cruiseD = dcc.cruise;
        const rate = roadSpeed > cruiseD ? 0.62 : 1.45;
        roadSpeed += (cruiseD - roadSpeed) * Math.min(1, dt * rate);
      } else if (inReverse) {
        const cruiseR = -12;
        const rate = Math.abs(roadSpeed) > Math.abs(cruiseR) ? 0.95 : 1.65;
        roadSpeed += (cruiseR - roadSpeed) * Math.min(1, dt * rate);
      }
    }

    rainBlend += ((state.rainOn ? 1 : 0) - rainBlend) * Math.min(1, dt * 2.2);

    const metersPerSec = roadSpeed / 3.6;
    const dz = metersPerSec * 40 * dt;
    worldZ = ((worldZ + dz) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;

    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      car.z = ((car.z + (car.speed / 3.6) * 40 * dt) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
    }

    smoothedSteer += (state.steerAngle - smoothedSteer) * Math.min(1, dt * 11);
    if (Math.abs(state.steerAngle) < 0.1 && Math.abs(smoothedSteer) < 0.08) smoothedSteer = 0;

    // Physically rotate real photorealistic 2024 VW steering wheel (±45° road angle -> ±126° spin!)
    const wheelRotor = document.getElementById('wheel-rotor');
    if (wheelRotor) {
      wheelRotor.style.transform = `rotate(${(smoothedSteer * 2.8).toFixed(2)}deg)`;
    }
    const vehAngleEl = document.getElementById('veh-angle');
    if (vehAngleEl) vehAngleEl.textContent = `${Math.round(smoothedSteer)}°`;
    const navArrowEl = document.getElementById('nav-arrow');
    if (navArrowEl) navArrowEl.setAttribute('transform', `translate(150, 56) rotate(${(smoothedSteer * 0.7).toFixed(1)})`);

    const curSegIdx = Math.floor(worldZ / SEG_LEN) % TRACK_SEGS;
    const curCurve = trackSegments[curSegIdx].curve;
    const speedFracMove = roadSpeed / 50;

    if (Math.abs(roadSpeed) > 0.5) {
      playerX += (smoothedSteer / 45) * 1.18 * Math.min(1.6, Math.abs(speedFracMove)) * dt * (roadSpeed >= 0 ? 1 : -0.7);
      playerX -= curCurve * 0.045 * speedFracMove * dt;
      if (Math.abs(state.steerAngle) < 2) {
        playerX += (0.44 - playerX) * Math.min(1, dt * (state.assistOn ? 1.8 : 0.85));
      }
      playerX = Math.max(-0.74, Math.min(0.84, playerX));
      skyOffset += curCurve * 0.0024 * (dz / SEG_LEN);
    }

    updateEngineHumAudio();

    // Live 10.25" Digital Cockpit Pro speed, needles & status
    const kmh = Math.round(Math.abs(roadSpeed));
    const digSpd = document.getElementById('cluster-speed-dig');
    if (digSpd) {
      digSpd.textContent = `${kmh} km/h`;
      digSpd.classList.toggle('braking', state.brakePressed || (state.brakeStopped && isMovingGear));
    }

    const spdNeedle = document.getElementById('needle-spd');
    if (spdNeedle) {
      const spdDeg = state.engineOn ? -122 + (Math.min(240, Math.abs(roadSpeed)) / 240) * 244 : -122;
      spdNeedle.style.transform = `rotate(${spdDeg.toFixed(1)}deg)`;
    }

    const rpmNeedle = document.getElementById('needle-rpm');
    if (rpmNeedle) {
      if (!state.engineOn) {
        rpmNeedle.style.transform = 'rotate(-122deg)';
      } else {
        let rpmDeg = -84;
        if (inDrive) {
          const s = Math.abs(roadSpeed);
          const gearBand = s < 22 ? (s / 22) : s < 46 ? ((s - 22) / 24) : s < 74 ? ((s - 46) / 28) : ((s - 74) / 46);
          const gasBump = state.gasPressed ? 24 : 0;
          rpmDeg = -78 + Math.min(1, gearBand) * 68 + gasBump + Math.sin(now * 0.009) * 1.4;
        } else if (inReverse) {
          rpmDeg = -78 + (Math.abs(roadSpeed) / 30) * 56 + (state.gasPressed ? 14 : 0);
        } else {
          rpmDeg = -84 + state.revLevel * 102 + (state.revLevel > 0.05 ? Math.sin(now * 0.028) * 2.2 : 0);
        }
        rpmNeedle.style.transform = `rotate(${Math.min(54, rpmDeg).toFixed(1)}deg)`;
      }
    }

    if (!state.washerActive && state.wiperMode === 0) {
      const subEl = document.getElementById('cluster-sub');
      if (subEl) {
        if (state.brakePressed) subEl.textContent = '煞車中';
        else if (state.brakeStopped && isMovingGear) subEl.textContent = 'AUTO HOLD';
        else if (state.gasPressed && state.engineOn) subEl.textContent = dcc.short + '加速';
        else if (state.assistOn && state.engineOn) subEl.textContent = 'IQ.DRIVE';
        else subEl.textContent = (state.climatePower && state.engineOn) ? `${state.driverTemp}°C` : 'MULTIVAN';
      }
    }

    const homeEng = document.getElementById('home-engine');
    if (homeEng) {
      if (!state.engineOn) {
        homeEng.textContent = '未點火 · P 檔';
      } else if (state.epbOn) {
        homeEng.textContent = `${state.gear} 檔 · 手煞車(P)`;
      } else if (state.brakePressed && isMovingGear) {
        homeEng.textContent = kmh > 0 ? `煞車 · ${kmh} km/h` : `${state.gear} · 已煞停`;
      } else if (state.brakeStopped && isMovingGear) {
        homeEng.textContent = `${state.gear} · AUTO HOLD`;
      } else {
        homeEng.textContent = kmh > 0 ? `${state.gear} 檔 · ${kmh} km/h` : `已啟動 · ${state.gear} 檔`;
      }
    }

    // Subtle suspension bob, braking nose-dive & steering lean on Pure White Multivan hood overlay!
    const hoodImg = document.getElementById('windshield-img');
    const moveAmt = Math.min(1, Math.abs(roadSpeed) / 45);
    if (hoodImg) {
      const bobY = moveAmt * Math.sin(worldZ * 0.012) * 1.15 * dcc.bump
        + (state.brakePressed && moveAmt > 0.1 ? 1.8 : 0)
        - (state.gasPressed && inDrive ? 1.2 : 0);
      const swayX = -smoothedSteer * 0.09 + moveAmt * Math.sin(worldZ * 0.004) * 0.7;
      hoodImg.style.transform = `translate(${swayX.toFixed(2)}px, ${bobY.toFixed(2)}px) rotate(${(smoothedSteer * 0.028).toFixed(2)}deg)`;
    }

    if (cw > 10 && ch > 10) {
      rctx.clearRect(0, 0, cw, ch);
      render3DRoadScene(rctx, cw, ch, { isRear: false });
    }
  }

  function drawRearCamera() {
    if (!cctx || !camCanvas || state.screenTab !== 'camera') return;
    if (camW < 10 || camH < 10) {
      resizeCanvas();
      if (camW < 10 || camH < 10) return;
    }

    const labelEl = document.getElementById('cam-label');
    if (labelEl) {
      if (state.engineOn && state.gear === 'R') {
        labelEl.textContent = `R 檔 ${Math.round(Math.abs(roadSpeed))} km/h`;
      } else {
        labelEl.textContent = state.engineOn ? `後方 · ${state.gear} 檔` : '待機中';
      }
    }

    cctx.clearRect(0, 0, camW, camH);
    render3DRoadScene(cctx, camW, camH, { isRear: true });

    cctx.fillStyle = 'rgba(10, 14, 22, 0.14)';
    cctx.fillRect(0, 0, camW, camH);

    // Pure White 2024 Multivan T7 rear bumper lip visible at bottom of Rear Assist Camera
    cctx.fillStyle = '#eff4f9';
    cctx.beginPath();
    cctx.ellipse(camW * 0.5, camH + camH * 0.16, camW * 0.58, camH * 0.24, 0, Math.PI, Math.PI * 2);
    cctx.fill();
    cctx.strokeStyle = 'rgba(130, 162, 195, 0.72)';
    cctx.lineWidth = 1.6;
    cctx.stroke();

    const bend = smoothedSteer * (camW * 0.0085);
    const botL = camW * 0.24;
    const botR = camW * 0.76;
    const topL = camW * 0.38 + bend;
    const topR = camW * 0.62 + bend;
    const topY = camH * 0.32;
    const botY = camH * 0.94;

    const ptOnCurve = (x0, x1, t) => {
      const cx = (x0 + x1) * 0.5 + bend * 0.35;
      const u = 1 - t;
      return [
        u * u * x0 + 2 * u * t * cx + t * t * x1,
        u * u * botY + 2 * u * t * ((botY + topY) * 0.5) + t * t * topY
      ];
    };

    const drawRail = (x0, x1) => {
      [
        { a: 0.0, b: 0.32, col: '#ff3b30', w: 2.6 },
        { a: 0.34, b: 0.66, col: '#ff9a2e', w: 2.2 },
        { a: 0.68, b: 1.0, col: '#22d37a', w: 1.9 }
      ].forEach((s) => {
        cctx.strokeStyle = s.col;
        cctx.lineWidth = s.w;
        cctx.beginPath();
        for (let k = 0; k <= 8; k++) {
          const [px, py] = ptOnCurve(x0, x1, s.a + (s.b - s.a) * (k / 8));
          if (k === 0) cctx.moveTo(px, py);
          else cctx.lineTo(px, py);
        }
        cctx.stroke();
      });
    };
    drawRail(botL, topL);
    drawRail(botR, topR);

    [
      { t: 0.32, col: '#ff3b30', dash: [] },
      { t: 0.66, col: '#ff9a2e', dash: [5, 4] },
      { t: 0.99, col: '#22d37a', dash: [] }
    ].forEach((bar) => {
      const [lx, ly] = ptOnCurve(botL, topL, bar.t);
      const [rx, ry] = ptOnCurve(botR, topR, bar.t);
      cctx.save();
      cctx.strokeStyle = bar.col;
      cctx.lineWidth = 1.6;
      cctx.setLineDash(bar.dash);
      cctx.beginPath();
      cctx.moveTo(lx, ly);
      cctx.lineTo(rx, ry);
      cctx.stroke();
      cctx.restore();
    });

    if (state.engineOn && state.gear === 'R') {
      const pulse = (performance.now() * 0.0024) % 1;
      [0, 0.33, 0.66].forEach((off, idx) => {
        const phase = (pulse + off) % 1;
        const r = 10 + phase * 26;
        cctx.strokeStyle = idx === 0 ? `rgba(255, 69, 58, ${0.88 * (1 - phase)})` : `rgba(255, 154, 46, ${0.78 * (1 - phase)})`;
        cctx.lineWidth = 2.0;
        cctx.beginPath();
        cctx.arc(camW * 0.5, camH * 0.98, r, Math.PI * 1.18, Math.PI * 1.82);
        cctx.stroke();
      });
    }

    const vig = cctx.createRadialGradient(camW * 0.5, camH * 0.5, camW * 0.25, camW * 0.5, camH * 0.5, camW * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.44)');
    cctx.fillStyle = vig;
    cctx.fillRect(0, 0, camW, camH);
  }

  function addWasherSpray() {
    sprayFrames = 64;
    for (let i = 0; i < 120; i++) {
      const fromLeft = i % 2 === 0;
      const baseX = fromLeft ? cw * 0.34 : cw * 0.66;
      droplets.push({
        x: baseX + (Math.random() - 0.5) * cw * 0.44,
        y: ch * (0.14 + Math.random() * 0.58),
        r: 2.0 + Math.random() * 5.0,
        alpha: 0.6 + Math.random() * 0.38,
        foam: Math.random() < 0.4,
        vy: 0.16 + Math.random() * 0.45
      });
    }
    state.washerActive = true;
    state.autoWipeCount = Math.max(state.autoWipeCount, 3);
    wiperMoving = true;
    playSpraySound(1.1);
  }

  function pointInSweptArc(px, py, cx, cy, R, angleFrac) {
    const dx = px - cx;
    const dy = py - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > R * 1.03 || dist < R * 0.12) return false;
    const ang = Math.atan2(dy, dx);
    const bladeAng = -0.14 - angleFrac * 2.0;
    return Math.abs(ang - bladeAng) < 0.24;
  }

  function drawWiperBlade(pivotX, pivotY, armLen, frac) {
    const ang = -0.14 - frac * 2.0;
    const tipX = pivotX + Math.cos(ang) * armLen;
    const tipY = pivotY + Math.sin(ang) * armLen;

    wctx.save();
    wctx.strokeStyle = 'rgba(18, 22, 28, 0.96)';
    wctx.lineWidth = Math.max(4, ch * 0.022);
    wctx.lineCap = 'round';
    wctx.beginPath();
    wctx.moveTo(pivotX, pivotY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();

    wctx.strokeStyle = 'rgba(210, 222, 236, 0.38)';
    wctx.lineWidth = 1.4;
    wctx.beginPath();
    wctx.moveTo(pivotX, pivotY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();

    const bStartX = pivotX + Math.cos(ang) * armLen * 0.34;
    const bStartY = pivotY + Math.sin(ang) * armLen * 0.34;
    wctx.strokeStyle = '#090b0f';
    wctx.lineWidth = Math.max(5, ch * 0.028);
    wctx.beginPath();
    wctx.moveTo(bStartX, bStartY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();
    wctx.restore();
  }

  function tickWindshield() {
    drawInfiniteRoad();
    drawRearCamera();
    wctx.clearRect(0, 0, cw, ch);

    if (state.rainOn && Math.random() < 0.72) {
      droplets.push({
        x: Math.random() * cw,
        y: Math.random() * ch * 0.80,
        r: 1.6 + Math.random() * 2.9,
        alpha: 0.45 + Math.random() * 0.38,
        foam: false,
        vy: 1.15 + Math.random() * 1.45
      });
      if (droplets.length > 300) droplets.splice(0, 25);
    }

    if (sprayFrames > 0) {
      sprayFrames--;
      const nozzles = [cw * 0.37, cw * 0.63];
      nozzles.forEach((nx, idx) => {
        const targetX = idx === 0 ? cw * 0.31 : cw * 0.69;
        const targetY = ch * 0.18;
        const origY = ch * 0.74;
        const grad = wctx.createLinearGradient(nx, origY, targetX, targetY);
        grad.addColorStop(0, 'rgba(205, 244, 255, 0.9)');
        grad.addColorStop(0.45, 'rgba(165, 232, 255, 0.48)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
        wctx.fillStyle = grad;
        wctx.beginPath();
        wctx.moveTo(nx - 3, origY);
        wctx.lineTo(targetX - cw * 0.11, targetY);
        wctx.lineTo(targetX + cw * 0.11, targetY);
        wctx.lineTo(nx + 3, origY);
        wctx.closePath();
        wctx.fill();

        for (let k = 0; k < 5; k++) {
          sprayParticles.push({
            x: nx + (Math.random() - 0.5) * 8,
            y: origY,
            vx: (targetX - nx) / 14 + (Math.random() - 0.5) * 4.5,
            vy: (targetY - origY) / 14 + (Math.random() - 0.5) * 2.2,
            life: 14 + Math.random() * 10
          });
        }
      });
    }

    sprayParticles = sprayParticles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22;
      p.life--;
      wctx.fillStyle = `rgba(220, 246, 255, ${Math.max(0, p.life / 24)})`;
      wctx.beginPath();
      wctx.arc(p.x, p.y, 1.9 + Math.random() * 1.5, 0, Math.PI * 2);
      wctx.fill();
      return p.life > 0;
    });

    if (state.rainOn) {
      wctx.strokeStyle = 'rgba(215, 238, 255, 0.48)';
      wctx.lineWidth = 1.3;
      for (let i = 0; i < 22; i++) {
        const rx = Math.random() * cw;
        const ry = Math.random() * ch * 0.68;
        wctx.beginPath();
        wctx.moveTo(rx, ry);
        wctx.lineTo(rx - 4, ry + 16);
        wctx.stroke();
      }
    }

    const speed = state.wiperMode === 2 ? 0.068 : state.wiperMode === 1 ? 0.025 : 0.048;
    const isParking = state.wiperMode === 0 && state.autoWipeCount === 0;
    const shouldMove = state.wiperMode > 0 || state.autoWipeCount > 0 || wiperAngle > 0.001;
    if (shouldMove) {
      if (isParking) { wiperPauseFrames = 0; wiperDir = -1; }
      if (wiperPauseFrames > 0) {
        wiperPauseFrames--;
      } else {
        wiperAngle += wiperDir * speed;
        if (wiperAngle >= 1) {
          wiperAngle = 1;
          wiperDir = -1;
          if (!isParking && lastSwishSide !== 1) { playWiperSwish(); lastSwishSide = 1; }
        } else if (wiperAngle <= 0) {
          wiperAngle = 0;
          wiperDir = 1;
          lastSwishSide = 0;
          if (state.autoWipeCount > 0) {
            state.autoWipeCount--;
            if (state.autoWipeCount === 0) state.washerActive = false;
          }
          if (state.wiperMode === 0 && state.autoWipeCount === 0) {
            wiperMoving = false;
            wiperPauseFrames = 0;
            state.washerActive = false;
          } else if (state.wiperMode === 1 && state.autoWipeCount === 0) {
            wiperPauseFrames = 30;
          }
        }
      }
    } else {
      wiperAngle = 0;
      wiperDir = 1;
      wiperMoving = false;
      wiperPauseFrames = 0;
      state.washerActive = false;
    }

    const p1x = cw * 0.36, p2x = cw * 0.68, py = ch * 0.78;
    const armLen = Math.min(cw * 0.25, ch * 0.62);
    droplets = droplets.filter((d) => {
      d.y += d.vy;
      if (shouldMove && (pointInSweptArc(d.x, d.y, p1x, py, armLen, wiperAngle) ||
          pointInSweptArc(d.x, d.y, p2x, py, armLen, wiperAngle))) {
        return false;
      }
      wctx.fillStyle = d.foam ? `rgba(238, 250, 255, ${d.alpha * 0.82})` : `rgba(195, 232, 255, ${d.alpha * 0.72})`;
      wctx.beginPath();
      wctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      wctx.fill();
      wctx.fillStyle = `rgba(255, 255, 255, ${d.alpha * 0.92})`;
      wctx.beginPath();
      wctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.3, 0, Math.PI * 2);
      wctx.fill();
      return d.y < ch * 0.82;
    });

    if (wiperAngle > 0.005) {
      drawWiperBlade(p1x, py, armLen, wiperAngle);
      drawWiperBlade(p2x, py, armLen, wiperAngle);
    }
    requestAnimationFrame(tickWindshield);
  }

  /* =========================================================
     UI RENDERING
     ========================================================= */
  function render() {
    const cockpit = document.getElementById('cockpit-root');
    const dcc = DCC_INFO[state.dccMode];
    const mood = MOOD_PRESETS[state.moodIndex];

    if (cockpit) {
      cockpit.classList.toggle('engine-off', !state.engineOn);
      DCC_ORDER.forEach((m) => cockpit.classList.remove(`dcc-${m}`));
      cockpit.classList.add(`dcc-${state.dccMode}`);
      MOOD_PRESETS.forEach((m) => cockpit.classList.remove(`mood-${m.id}`));
      cockpit.classList.add(`mood-${mood.id}`);
      if (state.moodAuto) cockpit.classList.remove('mood-off');
    }

    document.getElementById('hud-engine-dot').classList.toggle('on', state.engineOn);
    document.getElementById('door-hud-l').classList.toggle('open', state.doorLeftOpen);
    document.getElementById('door-hud-r').classList.toggle('open', state.doorRightOpen);
    document.getElementById('door-hud-tail').classList.toggle('open', state.tailgateOpen);

    // Engine START/STOP Button
    const btnEngine = document.getElementById('btn-engine');
    btnEngine.classList.toggle('running', state.engineOn);
    btnEngine.classList.toggle('start-invite', !state.engineOn);

    // DSG Shift-by-Wire & EPB
    document.querySelectorAll('.dsg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.gear === state.gear);
    });
    document.getElementById('btn-epb').classList.toggle('on-red', state.epbOn);
    document.getElementById('cluster-epb').classList.toggle('on', state.epbOn);
    document.getElementById('cluster-gear').textContent = state.gear;
    document.getElementById('driver-cluster').classList.toggle('digital-view', state.clusterDigitalView);

    // Windshield Effects
    document.getElementById('iq-light-beam').classList.toggle('on', state.engineOn && state.iqLightOn);
    document.getElementById('iq-lane-overlay').classList.toggle('on', state.engineOn && state.assistOn);
    document.getElementById('dcc-tint').style.background = state.engineOn ? dcc.tint : 'transparent';
    document.getElementById('sunglasses-tint').classList.toggle('on', state.sunglassesOn);
    document.getElementById('flashlight-beam').classList.toggle('on', state.flashlightOn);

    // Far-Left VW Lighting & Defrost Panel
    document.getElementById('btn-iqlight').classList.toggle('on-blue', state.engineOn && state.iqLightOn);
    document.getElementById('btn-fdefrost').classList.toggle('on-amber', state.engineOn && state.frontDefrost);
    document.getElementById('btn-rdefrost').classList.toggle('on-amber', state.engineOn && state.rearDefrost);
    document.getElementById('btn-rain').classList.toggle('on-blue', state.rainOn);

    // 3-Zone Climatronic & VW Touch Sliders
    const on = state.engineOn && state.climatePower;
    const rearTemp = Math.round((state.driverTemp + state.passengerTemp) / 2);
    const lEl = document.getElementById('lcd-temp-l');
    const rEl = document.getElementById('lcd-temp-r');
    const rearEl = document.getElementById('lcd-temp-rear');
    lEl.textContent = on ? `${state.driverTemp}°` : '--°';
    rEl.textContent = on ? `${state.passengerTemp}°` : '--°';
    rearEl.textContent = on ? `${rearTemp}°` : '--°';
    lEl.classList.toggle('off', !on);
    rEl.classList.toggle('off', !on);
    rearEl.classList.toggle('off', !on);

    document.getElementById('dial-val-l').textContent = `${state.driverTemp}°`;
    document.getElementById('dial-val-r').textContent = `${state.passengerTemp}°`;
    document.getElementById('vol-fill').style.width = `${Math.round((state.muted ? 0 : state.masterVol) * 100)}%`;

    document.getElementById('lcd-auto').classList.toggle('auto-on', on && state.autoMode);
    document.getElementById('lcd-ac').classList.toggle('ac-on', on && state.acOn);
    document.getElementById('lcd-recirc').classList.toggle('recirc-on', on && state.recirc);

    document.getElementById('btn-auto').classList.toggle('on-amber', on && state.autoMode);
    document.getElementById('btn-auto-screen').classList.toggle('active', on && state.autoMode);
    document.getElementById('btn-ac').classList.toggle('active', on && state.acOn);
    document.getElementById('btn-recirc').classList.toggle('active', on && state.recirc);
    document.getElementById('btn-clima-key').classList.toggle('on-blue', state.screenTab === 'clima' || on);
    document.getElementById('btn-mode-key').classList.toggle('on-blue', state.engineOn && state.dccMode !== 'comfort');
    document.getElementById('mode-key-sub').textContent = dcc.short;
    document.getElementById('btn-assist-key').classList.toggle('on-green', state.engineOn && state.assistOn);

    document.querySelectorAll('#fan-bars .fan-bar').forEach((b, idx) => {
      b.classList.toggle('lit', on && idx < state.fanLevel);
    });
    const coolFlow = on && state.fanLevel > 0;
    document.getElementById('ac-breeze-bar').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').textContent = `❄ ${state.passengerTemp}°C · ${state.fanLevel}格`;
    updateFanAudio();

    // Electric Sliding Doors & Power Tailgate
    document.getElementById('btn-door-l').classList.toggle('open', state.doorLeftOpen);
    document.getElementById('btn-door-r').classList.toggle('open', state.doorRightOpen);
    document.getElementById('btn-tailgate').classList.toggle('open', state.tailgateOpen);

    const vanDiag = document.getElementById('van-diagram-box');
    vanDiag.classList.toggle('door-l-open', state.doorLeftOpen);
    vanDiag.classList.toggle('door-r-open', state.doorRightOpen);
    vanDiag.classList.toggle('tailgate-open', state.tailgateOpen);

    const openDoors = [];
    if (state.doorLeftOpen) openDoors.push('左滑門');
    if (state.doorRightOpen) openDoors.push('右滑門');
    if (state.tailgateOpen) openDoors.push('尾門');
    document.getElementById('home-doors').textContent = openDoors.length ? `${openDoors.join('·')}開啟` : '滑門尾門全關';
    document.getElementById('home-dcc').textContent = `${dcc.label} · 點看車況`;
    document.getElementById('veh-doors').textContent =
      `左${state.doorLeftOpen ? '開' : '關'}·右${state.doorRightOpen ? '開' : '關'}·尾${state.tailgateOpen ? '開' : '關'}`;

    document.querySelectorAll('.dcc-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.dcc === state.dccMode);
    });

    // T7 Lower Utility Shelf (置杯架 / 無線充 / 氣氛燈 [8色+長按多彩] / 音響)
    document.getElementById('btn-cupholder').classList.toggle('active', state.cupholderOut);
    document.getElementById('cup-txt').textContent = state.cupholderOut ? '收置杯' : '置杯架';
    document.getElementById('btn-wireless').classList.toggle('active', state.wirelessCharging);
    document.getElementById('phone-txt').textContent = state.wirelessCharging ? '充電中' : '無線充';

    const ambBtn = document.getElementById('btn-ambient');
    ambBtn.classList.toggle('mood-active', state.engineOn && (state.moodAuto || mood.id !== 'off'));
    ambBtn.classList.toggle('mood-auto', state.engineOn && state.moodAuto);
    document.getElementById('ambient-txt').textContent = state.moodAuto
      ? '🌈多彩'
      : (mood.id === 'off' ? '氣氛關' : mood.label);
    syncMoodAutoTimer();

    document.getElementById('btn-audio-short').classList.toggle('active', state.engineOn && state.radioPlaying);
    document.getElementById('audio-short-txt').textContent = state.engineOn && state.radioPlaying ? '播放中' : '音響';

    // Synced Blinkers, Reverse Beep, Radio
    syncBlinkerTimer();
    syncReverseBeep();
    syncRadioTimer();

    // Wiper / Washer Stalk
    const wiperNames = ['雨刷: 關', '雨刷: 慢', '雨刷: 快'];
    document.getElementById('stalk-status').textContent = state.washerActive ? '噴水中!' : wiperNames[state.wiperMode];
    document.getElementById('stalk-down').classList.toggle('active', state.engineOn && state.wiperMode > 0);
    if (state.washerActive) {
      document.getElementById('cluster-sub').textContent = 'WASH';
    } else if (state.wiperMode > 0) {
      document.getElementById('cluster-sub').textContent = `WIPER ${state.wiperMode}`;
    }

    // OEM-Contour Upper & Lower Gloveboxes
    document.getElementById('upper-secret-box').classList.toggle('open', state.upperBoxOpen);
    document.getElementById('lower-glovebox').classList.toggle('gb-open', state.gloveboxOpen);
    document.getElementById('gb-sun').classList.toggle('active', state.sunglassesOn);
    document.getElementById('gb-flash').classList.toggle('active', state.flashlightOn);

    // Discover Pro Home Tiles & Tabs
    document.getElementById('home-ac').textContent = on ? `${state.driverTemp}°/${state.passengerTemp}°·${state.fanLevel}格` : '空調關閉';
    document.querySelectorAll('.screen-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === state.screenTab);
    });
    document.querySelectorAll('.screen-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `pane-${state.screenTab}`);
    });
    if (state.screenTab === 'camera') {
      requestAnimationFrame(resizeCanvas);
    }

    const tr = TRACKS[state.radioTrack];
    document.getElementById('radio-station').textContent = tr.name;
    document.getElementById('radio-sub').textContent = tr.sub;
    document.getElementById('radio-play').textContent = state.engineOn && state.radioPlaying ? '⏸' : '▶';
    document.getElementById('radio-play').classList.toggle('active', state.engineOn && state.radioPlaying);
  }

  /* =========================================================
     ACTIONS & EVENT BINDINGS
     ========================================================= */
  function requireEngine(actionLabel) {
    if (state.engineOn) return true;
    playLockedChime();
    const btnEngine = document.getElementById('btn-engine');
    if (btnEngine) {
      btnEngine.classList.remove('hint-flash');
      void btnEngine.offsetWidth;
      btnEngine.classList.add('hint-flash');
      setTimeout(() => btnEngine.classList.remove('hint-flash'), 950);
    }
    showToast(`🔑 請先按方向盤右側「START ENGINE」發動引擎，才能${actionLabel}！`);
    return false;
  }

  function togglePowerDoor(which) {
    if (state.engineOn && !state.epbOn && (state.gear === 'D' || state.gear === 'R')) {
      playLockedChime();
      showToast('🔒 行駛中安全鎖定！請先切回 P 檔再開關電動門');
      return;
    }
    if (which === 'left') {
      state.doorLeftOpen = !state.doorLeftOpen;
      playSlidingDoorSound(state.doorLeftOpen);
      showToast(state.doorLeftOpen ? '◀ 左側電動側滑門開啟' : '左側電動側滑門關閉');
    } else if (which === 'right') {
      state.doorRightOpen = !state.doorRightOpen;
      playSlidingDoorSound(state.doorRightOpen);
      showToast(state.doorRightOpen ? '▶ 右側電動側滑門開啟' : '右側電動側滑門關閉');
    } else if (which === 'tailgate') {
      state.tailgateOpen = !state.tailgateOpen;
      playSlidingDoorSound(state.tailgateOpen);
      showToast(state.tailgateOpen ? '⬆ 電動尾門開啟！可以放行李囉' : '電動尾門已關妥');
    }
    render();
  }

  function cycleMoodLight() {
    if (!requireEngine('切換車室氣氛燈')) return;
    if (state.moodAuto) {
      state.moodAuto = false;
      playClick(880, 0.05, 0.18);
      showToast(`✨ 已切回單色氣氛燈：${MOOD_PRESETS[state.moodIndex].label}（長按開啟多彩）`);
      render();
      return;
    }
    state.moodIndex = (state.moodIndex + 1) % MOOD_PRESETS.length;
    const mood = MOOD_PRESETS[state.moodIndex];
    playClick(mood.id === 'off' ? 440 : 980, 0.05, 0.18);
    showToast(mood.id === 'off' ? '💡 車室氣氛燈已關閉（長按可開多彩）' : `✨ VW 30 色氣氛燈：${mood.label}（長按多彩變換）`);
    render();
  }

  function toggleMoodAuto() {
    if (!requireEngine('開啟多彩氣氛燈')) return;
    state.moodAuto = !state.moodAuto;
    if (state.moodAuto) {
      if (MOOD_PRESETS[state.moodIndex].id === 'off') state.moodIndex = 0;
      playChime([523.25, 659.25, 783.99, 1046.5], 0.16);
      showToast('🌈 VW 氣氛燈彩虹多彩自動變換啟動！（短按切回單色）');
    } else {
      playClick(640, 0.05, 0.16);
      showToast(`✨ 已切回單色氣氛燈：${MOOD_PRESETS[state.moodIndex].label}`);
    }
    render();
  }

  function triggerAutoClimate() {
    if (!requireEngine('開啟三區恆溫空調')) return;
    state.autoStartedClimateByAC = false;
    state.frontDefrost = false;
    if (state.autoMode && state.climatePower && state.driverTemp === 23 && state.passengerTemp === 23 && state.fanLevel === 2) {
      state.climatePower = false;
      state.autoMode = false;
      state.acOn = false;
      state.fanLevel = 0;
      stopFanNodeNow();
      playClick(460, 0.07, 0.16);
      showToast('三區空調已關閉');
    } else {
      state.climatePower = true;
      state.autoMode = true;
      state.acOn = true;
      state.driverTemp = 23;
      state.passengerTemp = 23;
      state.fanLevel = 2;
      playChime([659.25, 880, 1174.66], 0.18);
      showToast('❄ AUTO 三區恆溫空調開啟：23°C · 風量 2 格');
    }
    render();
  }

  function triggerWasherUp() {
    if (!requireEngine('噴水清潔')) return;
    const arm = document.getElementById('stalk-arm');
    const btnUp = document.getElementById('stalk-up');
    arm.classList.remove('flick-down');
    arm.classList.add('flick-up');
    btnUp.classList.add('flash');
    addWasherSpray();
    render();
    showToast('💦 前擋風玻璃噴水＋雨刷清潔！');
    setTimeout(() => {
      arm.classList.remove('flick-up');
      btnUp.classList.remove('flash');
    }, 360);
  }

  function triggerWiperDown() {
    if (!requireEngine('開雨刷')) return;
    const arm = document.getElementById('stalk-arm');
    arm.classList.remove('flick-up');
    arm.classList.add('flick-down');
    state.wiperMode = (state.wiperMode + 1) % 3;
    if (state.wiperMode === 1) {
      state.washerActive = false;
      playClick(920, 0.06, 0.2);
      wiperMoving = true;
      wiperPauseFrames = 0;
      showToast('🌧 雨刷慢速擺動');
    } else if (state.wiperMode === 2) {
      state.washerActive = false;
      playClick(1080, 0.06, 0.2);
      wiperMoving = true;
      wiperPauseFrames = 0;
      showToast('🌧 雨刷快速擺動');
    } else {
      state.autoWipeCount = 0;
      state.washerActive = false;
      sprayFrames = 0;
      sprayParticles = [];
      wiperPauseFrames = 0;
      wiperMoving = false;
      if (wiperAngle > 0.001) wiperDir = -1;
      stopSprayNow();
      playClick(420, 0.05, 0.14);
      showToast('雨刷已停止');
    }
    render();
    setTimeout(() => arm.classList.remove('flick-down'), 260);
  }

  function setDccMode(nextMode) {
    if (!requireEngine('切換 DCC 駕駛模式')) return;
    state.dccMode = nextMode;
    playChime([587.33, 880], 0.14);
    showToast(`🏎 DCC 動態模式：${DCC_INFO[nextMode].label}`);
    render();
  }

  function bindEvents() {
    document.getElementById('rotate-dismiss').addEventListener('click', () => {
      document.body.classList.add('ignore-portrait');
      resizeCanvas();
    });

    // START / STOP ENGINE
    document.getElementById('btn-engine').addEventListener('click', () => {
      state.engineOn = !state.engineOn;
      if (state.engineOn) {
        playEngineStart();
        showToast('🚐 Multivan T7 引擎啟動！打 D 檔踩油門出發囉');
      } else {
        state.gear = 'P';
        state.epbOn = true;
        state.climatePower = false;
        state.autoMode = false;
        state.acOn = false;
        state.fanLevel = 0;
        state.recirc = false;
        state.frontDefrost = false;
        state.rearDefrost = false;
        state.autoStartedClimateByAC = false;
        state.signal = null;
        state.wiperMode = 0;
        state.autoWipeCount = 0;
        state.washerActive = false;
        sprayFrames = 0;
        sprayParticles = [];
        wiperPauseFrames = 0;
        wiperMoving = false;
        if (wiperAngle > 0.001) wiperDir = -1;
        state.radioPlaying = false;
        state.steerAngle = 0;
        state.gasPressed = false;
        state.brakePressed = false;
        state.brakeStopped = false;
        state.revLevel = 0;
        document.getElementById('pedal-brake')?.classList.remove('pressed');
        document.getElementById('pedal-gas')?.classList.remove('pressed');
        stopFanNodeNow();
        stopRadioNow();
        stopSprayNow();
        stopEngineHumNow();
        playClick(300, 0.16, 0.24);
        showToast('引擎已熄火，系統關閉並切回 P 檔＋電子手煞車');
      }
      render();
    });

    // Digital Cockpit Pro VIEW Toggle
    document.getElementById('cluster-view-btn').addEventListener('click', () => {
      state.clusterDigitalView = !state.clusterDigitalView;
      playClick(980, 0.045, 0.16);
      showToast(state.clusterDigitalView ? '🖥 Digital Cockpit Pro：全數位大畫面' : '🖥 Digital Cockpit Pro：雙環儀表模式');
      render();
    });

    // Red Triangular Hazard Warning Button
    document.getElementById('btn-hazard').addEventListener('click', () => {
      state.hazardOn = !state.hazardOn;
      playClick(760, 0.06, 0.2);
      showToast(state.hazardOn ? '⚠ 雙黃警示燈開啟' : '雙黃警示燈關閉');
      render();
    });

    // DSG Shift-by-Wire (P / R / N / D) + Automatic Door/Tailgate Safety Close & EPB Auto-Release
    document.querySelectorAll('.dsg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextGear = btn.dataset.gear;
        if (!state.engineOn) {
          if (nextGear === 'P') { showToast('目前已在 P 駐車檔（未點火）'); return; }
          requireEngine(`打入 ${nextGear} 檔開車`);
          return;
        }
        state.gear = nextGear;
        state.brakeStopped = false;
        playClick(560, 0.07, 0.22);

        let extraNote = '';
        if (nextGear === 'P') {
          if (!state.epbOn) { state.epbOn = true; playEpbServo(true); }
          showToast('已切回 P 駐車檔並拉起電子手煞車 (P)');
        } else if (nextGear === 'D' || nextGear === 'R') {
          if (state.epbOn) {
            state.epbOn = false;
            playEpbServo(false);
            extraNote += ' · 手煞車已自動釋放';
          }
          if (state.doorLeftOpen || state.doorRightOpen || state.tailgateOpen) {
            state.doorLeftOpen = false;
            state.doorRightOpen = false;
            state.tailgateOpen = false;
            playSlidingDoorSound(false);
            extraNote += '（已自動關妥滑門與尾門）';
          }
          if (nextGear === 'R') {
            state.screenTab = 'camera';
            showToast(`已打入 R 倒車檔 · 3D 倒車顯影啟動${extraNote}`);
          } else {
            showToast(`已打入 D 前進檔，按油門可加速、按煞車可停車！${extraNote}`);
          }
        } else {
          showToast('已切換到 N 空檔');
        }
        render();
      });
    });

    // EPB Electronic Parking Brake Button
    document.getElementById('btn-epb').addEventListener('click', () => {
      state.epbOn = !state.epbOn;
      playEpbServo(state.epbOn);
      if (state.epbOn) {
        state.brakeStopped = true;
        showToast('🅿 EPB 電子手煞車已鎖定');
      } else {
        state.brakeStopped = false;
        showToast('EPB 電子手煞車已釋放');
      }
      render();
    });

    // Screen-Right Vertical Electric Doors & Tailgate + Top-Down Van Click
    document.getElementById('btn-door-l').addEventListener('click', () => togglePowerDoor('left'));
    document.getElementById('btn-door-r').addEventListener('click', () => togglePowerDoor('right'));
    document.getElementById('btn-tailgate').addEventListener('click', () => togglePowerDoor('tailgate'));
    document.getElementById('van-diagram-box').addEventListener('click', (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      if (relX < 0.28) togglePowerDoor('tailgate');
      else if (relY < 0.5) togglePowerDoor('left');
      else togglePowerDoor('right');
    });

    // Far-Left VW Capacitive Lighting & Defrost Panel
    document.getElementById('btn-iqlight').addEventListener('click', () => {
      if (!requireEngine('開啟 IQ.Light 頭燈')) return;
      state.iqLightOn = !state.iqLightOn;
      playClick(920, 0.055, 0.18);
      showToast(state.iqLightOn ? '💡 IQ.Light LED 矩陣頭燈開啟！' : 'IQ.Light 頭燈已關閉');
      render();
    });
    document.getElementById('btn-fdefrost').addEventListener('click', () => {
      if (!requireEngine('開啟前擋除霧')) return;
      state.frontDefrost = !state.frontDefrost;
      if (state.frontDefrost) {
        state.prevClimateBeforeDefrost = {
          climatePower: state.climatePower, autoMode: state.autoMode, acOn: state.acOn, fanLevel: state.fanLevel
        };
        state.climatePower = true;
        state.autoMode = false;
        state.acOn = true;
        state.fanLevel = 6;
        playClick(980, 0.06, 0.2);
        showToast('🌬 前擋 MAX 除霧開啟（強力吹風）');
      } else {
        if (state.prevClimateBeforeDefrost) {
          Object.assign(state, state.prevClimateBeforeDefrost);
          state.prevClimateBeforeDefrost = null;
        }
        playClick(560, 0.05, 0.16);
        showToast('前擋除霧已關閉');
      }
      render();
    });
    document.getElementById('btn-rdefrost').addEventListener('click', () => {
      if (!requireEngine('開啟後擋除霧')) return;
      state.rearDefrost = !state.rearDefrost;
      playClick(state.rearDefrost ? 880 : 520, 0.05, 0.18);
      showToast(state.rearDefrost ? '♨ 後擋加熱除霧開啟' : '後擋除霧已關閉');
      render();
    });
    document.getElementById('btn-rain').addEventListener('click', () => {
      state.rainOn = !state.rainOn;
      playClick(680, 0.06, 0.18);
      showToast(state.rainOn ? '🌧 開始下雨了！發動後可按雨刷清潔' : '☀ 天氣放晴囉');
      render();
    });

    // VW Touch Slider Bar (Left Temp, Master Volume, Right Temp)
    const adjustTemp = (side, delta) => {
      if (!requireEngine('調整分區溫度')) return;
      state.climatePower = true;
      state.autoMode = false;
      if (state.fanLevel === 0) state.fanLevel = 2;
      if (side === 'L') state.driverTemp = Math.max(16, Math.min(28, state.driverTemp + delta));
      else state.passengerTemp = Math.max(16, Math.min(28, state.passengerTemp + delta));
      playClick(delta > 0 ? 940 : 700, 0.045, 0.18);
      render();
    };
    document.getElementById('temp-l-minus').addEventListener('click', () => adjustTemp('L', -1));
    document.getElementById('temp-l-plus').addEventListener('click', () => adjustTemp('L', +1));
    document.getElementById('temp-r-minus').addEventListener('click', () => adjustTemp('R', -1));
    document.getElementById('temp-r-plus').addEventListener('click', () => adjustTemp('R', +1));

    document.getElementById('vol-minus').addEventListener('click', () => {
      state.masterVol = Math.max(0, Math.round((state.masterVol - 0.15) * 100) / 100);
      state.muted = state.masterVol <= 0.01;
      applyMasterVolume();
      if (!state.muted) playClick(640, 0.04, 0.15);
      showToast(state.muted ? '🔇 音量靜音' : `🔉 音量：${Math.round(state.masterVol * 100)}%`);
      render();
    });
    document.getElementById('vol-plus').addEventListener('click', () => {
      state.muted = false;
      state.masterVol = Math.min(1, Math.round((state.masterVol + 0.15) * 100) / 100);
      applyMasterVolume();
      playClick(980, 0.04, 0.18);
      showToast(`🔊 音量：${Math.round(state.masterVol * 100)}%`);
      render();
    });

    // T7 Capacitive Shortcut Strip & Climatronic Screen Controls
    document.getElementById('btn-clima-key').addEventListener('click', () => {
      state.screenTab = 'clima';
      playClick(960, 0.045, 0.16);
      showToast('❄ 切換至三區恆溫空調畫面');
      render();
    });
    document.getElementById('btn-auto').addEventListener('click', triggerAutoClimate);
    document.getElementById('btn-auto-screen').addEventListener('click', triggerAutoClimate);
    document.getElementById('btn-mode-key').addEventListener('click', () => {
      const next = DCC_ORDER[(DCC_ORDER.indexOf(state.dccMode) + 1) % DCC_ORDER.length];
      setDccMode(next);
    });
    document.querySelectorAll('.dcc-chip').forEach((chip) => {
      chip.addEventListener('click', () => setDccMode(chip.dataset.dcc));
    });
    document.getElementById('btn-assist-key').addEventListener('click', () => {
      if (!requireEngine('開啟 IQ.Drive 車道輔助')) return;
      state.assistOn = !state.assistOn;
      playChime(state.assistOn ? [659.25, 987.77] : [523.25, 392.0], 0.14);
      showToast(state.assistOn ? '🟢 IQ.Drive 車道維持輔助啟動！' : 'IQ.Drive 車道維持關閉');
      render();
    });

    document.getElementById('fan-minus').addEventListener('click', () => {
      if (!requireEngine('調整風量')) return;
      state.autoMode = false;
      state.frontDefrost = false;
      state.fanLevel = Math.max(0, state.fanLevel - 1);
      if (state.fanLevel === 0) {
        state.climatePower = false;
        state.autoStartedClimateByAC = false;
        stopFanNodeNow();
      }
      playClick(640, 0.05, 0.16);
      showToast(state.fanLevel === 0 ? '風量已關閉' : `風量：${state.fanLevel} 格`);
      render();
    });
    document.getElementById('fan-plus').addEventListener('click', () => {
      if (!requireEngine('調整風量')) return;
      state.climatePower = true;
      state.autoMode = false;
      state.fanLevel = Math.min(7, state.fanLevel + 1);
      playClick(960, 0.05, 0.18);
      showToast(`風量：${state.fanLevel} 格`);
      render();
    });
    document.getElementById('btn-ac').addEventListener('click', () => {
      if (!requireEngine('開啟冷氣')) return;
      playClick(920, 0.055, 0.2);
      if (!state.climatePower) {
        state.climatePower = true;
        state.acOn = true;
        state.autoStartedClimateByAC = true;
        if (state.fanLevel === 0) state.fanLevel = 2;
      } else {
        state.acOn = !state.acOn;
        if (!state.acOn && state.autoStartedClimateByAC && !state.autoMode) {
          state.climatePower = false;
          state.fanLevel = 0;
          state.autoStartedClimateByAC = false;
          stopFanNodeNow();
        }
      }
      showToast(state.acOn ? '❄ A/C 冷氣開啟' : 'A/C 冷氣關閉');
      render();
    });
    document.getElementById('btn-recirc').addEventListener('click', () => {
      if (!requireEngine('切換車內循環')) return;
      state.recirc = !state.recirc;
      playClick(820, 0.05, 0.16);
      showToast(state.recirc ? '🔄 車內空氣循環開啟' : '已切換為車外進氣');
      render();
    });

    // T7 Open Lower Utility Shelf (置杯架 / 無線充 / 氣氛燈 [短按8色+長按多彩] / 音響)
    document.getElementById('btn-cupholder').addEventListener('click', () => {
      state.cupholderOut = !state.cupholderOut;
      playClick(state.cupholderOut ? 760 : 480, 0.08, 0.2);
      showToast(state.cupholderOut ? '☕ Multivan 彈出式雙置杯架展開！' : '雙置杯架已收納回中控台');
      render();
    });
    document.getElementById('btn-wireless').addEventListener('click', () => {
      state.wirelessCharging = !state.wirelessCharging;
      if (state.wirelessCharging) playChime([659.25, 1046.5], 0.14);
      else playClick(460, 0.05, 0.14);
      showToast(state.wirelessCharging ? '📱 無線充電座充電中 ⚡' : '已取下手機，停止無線充電');
      render();
    });

    const ambBtnEl = document.getElementById('btn-ambient');
    let moodHoldTimer = null;
    let moodLongTriggered = false;
    const clearMoodHold = () => {
      if (moodHoldTimer) { clearTimeout(moodHoldTimer); moodHoldTimer = null; }
    };
    ambBtnEl.addEventListener('pointerdown', () => {
      clearMoodHold();
      moodLongTriggered = false;
      moodHoldTimer = setTimeout(() => {
        moodHoldTimer = null;
        moodLongTriggered = true;
        toggleMoodAuto();
      }, 480);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => ambBtnEl.addEventListener(ev, clearMoodHold));
    ambBtnEl.addEventListener('contextmenu', (e) => e.preventDefault());
    ambBtnEl.addEventListener('click', () => {
      if (moodLongTriggered) { moodLongTriggered = false; return; }
      cycleMoodLight();
    });

    document.getElementById('btn-audio-short').addEventListener('click', () => {
      if (!requireEngine('開啟音響')) return;
      state.screenTab = 'radio';
      state.radioPlaying = !state.radioPlaying;
      syncRadioTimer();
      playClick(state.radioPlaying ? 960 : 480, 0.05, 0.16);
      showToast(state.radioPlaying ? '🎵 Harman Kardon 音響播放中' : '音響已停止');
      render();
    });

    // Discover Pro Home Quick Tiles & Tab Bar & Radio
    document.getElementById('tile-ac-quick').addEventListener('click', () => {
      state.screenTab = 'clima';
      playClick(960, 0.04, 0.16);
      render();
    });
    document.getElementById('tile-doors-quick').addEventListener('click', () => {
      state.screenTab = 'vehicle';
      playClick(960, 0.04, 0.16);
      render();
    });
    document.querySelectorAll('.screen-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.screenTab = tab.dataset.tab;
        playClick(1080, 0.04, 0.18);
        render();
      });
    });
    document.getElementById('radio-play').addEventListener('click', () => {
      if (!requireEngine('播放音樂')) return;
      state.radioPlaying = !state.radioPlaying;
      syncRadioTimer();
      playClick(state.radioPlaying ? 880 : 480, 0.05, 0.16);
      showToast(state.radioPlaying ? '🎵 音樂播放中' : '音樂已暫停');
      render();
    });
    document.getElementById('radio-next').addEventListener('click', () => {
      if (!requireEngine('切換頻道')) return;
      state.radioTrack = (state.radioTrack + 1) % TRACKS.length;
      playClick(1020, 0.05, 0.18);
      render();
    });

    // Steering Wheel Spoke Turn Signals & Central VW Horn
    const sigLBtn = document.getElementById('sig-l');
    const sigRBtn = document.getElementById('sig-r');
    const hornBtn = document.getElementById('horn-btn');
    [sigLBtn, sigRBtn, hornBtn].forEach((el) => {
      el?.addEventListener('pointerdown', (e) => e.stopPropagation());
    });
    sigLBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!requireEngine('開啟左轉燈')) return;
      state.signal = state.signal === 'L' ? null : 'L';
      if (!state.signal && !state.hazardOn) playClick(460, 0.04, 0.12);
      showToast(state.signal === 'L' ? '◀ 左轉方向燈' : '左轉方向燈關閉');
      render();
    });
    sigRBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!requireEngine('開啟右轉燈')) return;
      state.signal = state.signal === 'R' ? null : 'R';
      if (!state.signal && !state.hazardOn) playClick(460, 0.04, 0.12);
      showToast(state.signal === 'R' ? '▶ 右轉方向燈' : '右轉方向燈關閉');
      render();
    });
    hornBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      playHorn();
      showToast('📢 叭叭！（Volkswagen 雙音喇叭）');
    });

    // Wiper / Washer Stalk (Tap or Swipe Up/Down)
    document.getElementById('stalk-up').addEventListener('click', triggerWasherUp);
    document.getElementById('stalk-down').addEventListener('click', triggerWiperDown);
    const stalkBox = document.getElementById('stalk-assembly');
    let stalkStartY = null;
    stalkBox.addEventListener('pointerdown', (e) => { stalkStartY = e.clientY; });
    stalkBox.addEventListener('pointermove', (e) => {
      if (stalkStartY === null) return;
      const dy = e.clientY - stalkStartY;
      if (dy < -24) { stalkStartY = null; triggerWasherUp(); }
      else if (dy > 24) { stalkStartY = null; triggerWiperDown(); }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
      stalkBox.addEventListener(ev, () => { stalkStartY = null; });
    });

    // Real Rotating 2024 VW Steering Wheel (Tangential Rim Rotation + Caster Return!)
    const wheel = document.getElementById('steering-wheel');
    let wheelPointerId = null;
    let prevPtrX = 0;
    let prevPtrY = 0;
    let visualWheelDragDeg = 0;

    wheel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#horn-btn, #sig-l, #sig-r')) return;
      wheelPointerId = e.pointerId;
      prevPtrX = e.clientX;
      prevPtrY = e.clientY;
      visualWheelDragDeg = smoothedSteer * 2.8;
      wheel.setPointerCapture?.(e.pointerId);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (wheelPointerId !== e.pointerId) return;
      const rect = wheel.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const r = Math.max(24, rect.width * 0.5);
      const dx = e.clientX - prevPtrX;
      const dy = e.clientY - prevPtrY;
      prevPtrX = e.clientX;
      prevPtrY = e.clientY;

      const rx = e.clientX - cx;
      const ry = e.clientY - cy;
      const dist = Math.hypot(rx, ry);
      let dDeg = 0;
      if (dist > r * 0.28) {
        const tx = -ry / dist;
        const ty = rx / dist;
        const tangDist = dx * tx + dy * ty;
        dDeg = (tangDist / Math.max(dist, r * 0.52)) * (180 / Math.PI) * 1.15;
      } else {
        dDeg = (dx / r) * 115;
      }
      visualWheelDragDeg = Math.max(-126, Math.min(126, visualWheelDragDeg + dDeg));
      state.steerAngle = visualWheelDragDeg / 2.8;
    });
    const endWheel = (e) => {
      if (wheelPointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== wheelPointerId) return;
      wheelPointerId = null;
      state.steerAngle = 0;
    };
    wheel.addEventListener('pointerup', endWheel);
    wheel.addEventListener('pointercancel', endWheel);

    // Interactive Multi-Touch Footwell Pedals: Brake (煞車) & Gas (油門)
    const brakeBtn = document.getElementById('pedal-brake');
    const gasBtn = document.getElementById('pedal-gas');

    const setBrakeState = (pressed, fromUser = true) => {
      if (state.brakePressed === pressed) return;
      state.brakePressed = pressed;
      brakeBtn?.classList.toggle('pressed', pressed);
      if (pressed && fromUser) {
        if (Math.abs(roadSpeed) > 3) {
          playBrakeSound(Math.min(1, Math.abs(roadSpeed) / 55));
          showToast('🛑 煞車減速停車中...');
        } else if (state.engineOn && (state.gear === 'D' || state.gear === 'R')) {
          state.brakeStopped = true;
          playClick(340, 0.05, 0.16);
          showToast('🛑 已踩住煞車停車（按油門即可出發）');
        } else {
          playClick(340, 0.045, 0.14);
        }
      }
    };

    const setGasState = (pressed, fromUser = true) => {
      if (state.gasPressed === pressed) return;
      if (pressed && !state.engineOn) {
        if (fromUser) requireEngine('踩油門加速');
        return;
      }
      state.gasPressed = pressed;
      gasBtn?.classList.toggle('pressed', pressed);
      if (pressed && fromUser) {
        state.brakeStopped = false;
        if ((state.gear === 'D' || state.gear === 'R') && state.epbOn) {
          state.epbOn = false;
          playEpbServo(false);
          render();
        }
        if (state.gear === 'D') {
          showToast(`🚀 ${DCC_INFO[state.dccMode].short}模式油門加速前進中！`);
        } else if (state.gear === 'R') {
          showToast('🔄 油門加速倒車中！');
        } else {
          showToast('💨 空檔催油門！轟隆隆～（打 D 檔就能開動）');
        }
      }
    };

    if (brakeBtn) {
      let brakePointerId = null;
      brakeBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        brakePointerId = e.pointerId;
        brakeBtn.setPointerCapture?.(e.pointerId);
        setBrakeState(true, true);
      });
      const releaseBrake = (e) => {
        if (brakePointerId !== null && e && e.pointerId !== brakePointerId) return;
        brakePointerId = null;
        setBrakeState(false, false);
      };
      brakeBtn.addEventListener('pointerup', releaseBrake);
      brakeBtn.addEventListener('pointercancel', releaseBrake);
      brakeBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    if (gasBtn) {
      let gasPointerId = null;
      gasBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        gasPointerId = e.pointerId;
        gasBtn.setPointerCapture?.(e.pointerId);
        setGasState(true, true);
      });
      const releaseGas = (e) => {
        if (gasPointerId !== null && e && e.pointerId !== gasPointerId) return;
        gasPointerId = null;
        setGasState(false, false);
      };
      gasBtn.addEventListener('pointerup', releaseGas);
      gasBtn.addEventListener('pointercancel', releaseGas);
      gasBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // Keyboard Support (Arrow Keys / WASD / Space)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.steerAngle = -38;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.steerAngle = 38;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { if (!e.repeat) setGasState(true, true); }
      else if (e.key === 'ArrowDown' || e.key === ' ') { if (e.key === ' ') e.preventDefault(); if (!e.repeat) setBrakeState(true, true); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.steerAngle = 0;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') setGasState(false, false);
      else if (e.key === 'ArrowDown' || e.key === ' ') setBrakeState(false, false);
    });

    // OEM-Contour Upper Walnut Secret Box
    const toggleUpperBox = (forceState) => {
      state.upperBoxOpen = typeof forceState === 'boolean' ? forceState : !state.upperBoxOpen;
      playGloveboxSound(state.upperBoxOpen);
      showToast(state.upperBoxOpen ? '✨ 上層木紋置物盒已打開！點裡面小寶物看看' : '上層木紋置物盒已關妥');
      render();
    };
    document.getElementById('upper-open-btn').addEventListener('click', () => toggleUpperBox(true));
    document.getElementById('upper-close-btn').addEventListener('click', () => toggleUpperBox(false));

    document.getElementById('ub-key').addEventListener('click', () => {
      playClick(1120, 0.05, 0.2);
      setTimeout(() => playChime([880, 1174.66], 0.14), 110);
      showToast('🔑 找到 Volkswagen Keyless 感應備用鑰匙！');
    });
    document.getElementById('ub-candy').addEventListener('click', () => {
      playChime([523.25, 659.25, 783.99, 1046.5], 0.15);
      showToast('🍬 偷吃一顆德國水果糖，旅行心情超棒！');
    });
    document.getElementById('ub-cam').addEventListener('click', () => {
      playClick(1420, 0.04, 0.25);
      setTimeout(() => playClick(680, 0.05, 0.18), 75);
      const fl = document.getElementById('camera-flash');
      if (fl) {
        fl.classList.remove('snap');
        void fl.offsetWidth;
        fl.classList.add('snap');
      }
      showToast('📸 喀嚓！拍下 Multivan 海岸公路全家兜風照！');
    });

    // OEM-Contour Lower Main Glovebox
    document.getElementById('glovebox-open-btn').addEventListener('click', () => {
      state.gloveboxOpen = true;
      playGloveboxSound(true);
      showToast('下層手套箱已打開！點裡面的寶貝看看');
      render();
    });
    document.getElementById('glovebox-close-btn').addEventListener('click', () => {
      state.gloveboxOpen = false;
      playGloveboxSound(false);
      showToast('下層手套箱已關上');
      render();
    });

    document.getElementById('gb-sun').addEventListener('click', () => {
      state.sunglassesOn = !state.sunglassesOn;
      playClick(1080, 0.05, 0.2);
      showToast(state.sunglassesOn ? '🕶 戴上太陽眼鏡，陽光變柔和囉' : '收起太陽眼鏡');
      render();
    });
    document.getElementById('gb-flash').addEventListener('click', () => {
      state.flashlightOn = !state.flashlightOn;
      playClick(760, 0.06, 0.22);
      showToast(state.flashlightOn ? '🔦 手電筒打開！照亮前方' : '手電筒關閉');
      render();
    });
    document.getElementById('gb-bear').addEventListener('click', () => {
      playSqueak();
      showToast('🧸 小熊：「哈囉 Multivan 小司機！繫好安全帶出發囉！」');
    });
    document.getElementById('gb-tissue').addEventListener('click', () => {
      playSpraySound(0.26);
      const t = document.getElementById('floating-tissue');
      t.classList.remove('pop');
      void t.offsetWidth;
      t.classList.add('pop');
      showToast('🧻 抽了一張面紙');
    });
    document.getElementById('gb-map').addEventListener('click', () => {
      state.screenTab = 'nav';
      playChime([523.25, 783.99], 0.16);
      showToast('🗺 Discover Pro 已切換到探險導航地圖');
      render();
    });

    // Live Clock
    const updateClock = () => {
      const now = new Date();
      document.getElementById('home-clock').textContent =
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    };
    updateClock();
    setInterval(updateClock, 15000);

    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  bindEvents();
  render();
  requestAnimationFrame(() => {
    resizeCanvas();
    tickWindshield();
  });
})();
