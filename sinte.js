'use strict';

(() => {
  const piano = document.getElementById('piano');
  const patches = document.getElementById('patches');
  const volume = document.getElementById('volume');
  const signal = document.getElementById('signal');
  const status = document.getElementById('synth-status');
  const wave = document.getElementById('wave');
  const pen = wave.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) {
    status.classList.remove('sr-only');
    status.textContent = 'Este navegador no tiene audio para tocar el sinte.';
    return;
  }

  const timbres = {
    vidrio: {tones: [['sine', 1, 1], ['sine', 2.01, .25], ['sine', 3.97, .12]], cutoff: 5200, attack: .008, sustain: .27},
    cinta: {tones: [['sawtooth', 1, .65], ['triangle', .995, .55]], cutoff: 1220, attack: .04, sustain: .68},
    organo: {tones: [['sine', 1, .9], ['sine', 2, .52], ['sine', 3, .31]], cutoff: 4200, attack: .026, sustain: .94}
  };
  const keys = new Map(Array.from(piano.querySelectorAll('button'), key => [key.dataset.key, key]));
  const voices = new Map();
  const held = new Map();
  const waveform = new Uint8Array(1024);
  let engine, analyser, master, frame;

  function connectAudio() {
    if (!engine) {
      engine = new AudioEngine();
      const compressor = engine.createDynamicsCompressor();
      analyser = engine.createAnalyser();
      analyser.fftSize = waveform.length;
      master = engine.createGain();
      master.gain.value = Number(volume.value) / 160;
      analyser.connect(compressor).connect(master).connect(engine.destination);
    }
    if (engine.state !== 'running') return engine.resume();
  }

  function drawSignal() {
    cancelAnimationFrame(frame);
    if (!pen || !voices.size || reduced.matches) {
      wave.hidden = true;
      return;
    }
    wave.hidden = false;
    const w = wave.width, h = wave.height;
    pen.fillStyle = '#171817';
    pen.fillRect(0, 0, w, h);
    pen.strokeStyle = '#38382f';
    pen.lineWidth = 1;
    pen.beginPath();
    for (let x = 0; x < w; x += 40) { pen.moveTo(x, 0); pen.lineTo(x, h); }
    for (let y = 0; y < h; y += 40) { pen.moveTo(0, y); pen.lineTo(w, y); }
    pen.stroke();
    analyser.getByteTimeDomainData(waveform);
    // Start at an upward crossing so held notes stay readable on the scope.
    let start = 1;
    while (start < 360 && !(waveform[start - 1] < 128 && waveform[start] >= 128)) start++;
    const count = 640;
    pen.beginPath();
    for (let i = 0; i < count; i++) {
      const x = i * w / (count - 1);
      const y = h * (.5 - (waveform[start + i] - 128) / 70);
      if (i === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    }
    pen.strokeStyle = '#ffb687';
    pen.lineWidth = 3;
    pen.stroke();
    frame = requestAnimationFrame(drawSignal);
  }

  function updateDisplay() {
    const labels = [...voices.keys()].map(key => key.getAttribute('aria-label').split(',')[0].replace(' sostenido', '♯'));
    signal.textContent = labels.join(' · ') || 'En reposo';
    drawSignal();
  }

  function beginVoice(key) {
    const preset = timbres[patches.querySelector(':checked').value];
    const hz = 440 * 2 ** ((Number(key.dataset.midi) - 69) / 12);
    const now = engine.currentTime;
    const filter = engine.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = preset.cutoff;
    const envelope = engine.createGain();
    envelope.gain.setValueAtTime(.0001, now);
    envelope.gain.linearRampToValueAtTime(.23, now + preset.attack);
    envelope.gain.exponentialRampToValueAtTime(.23 * preset.sustain, now + .44);
    filter.connect(envelope).connect(analyser);
    const oscillators = preset.tones.map(([type, multiple, weight]) => {
      const osc = engine.createOscillator();
      const gain = engine.createGain();
      osc.type = type;
      osc.frequency.value = hz * multiple;
      gain.gain.value = weight;
      osc.connect(gain).connect(filter);
      osc.addEventListener('ended', () => { osc.disconnect(); gain.disconnect(); }, {once: true});
      osc.start();
      return osc;
    });
    oscillators[0].addEventListener('ended', () => { filter.disconnect(); envelope.disconnect(); }, {once: true});
    voices.set(key, {oscillators, envelope, started: now});
    key.classList.add('is-down');
    updateDisplay();
  }

  function release(source) {
    const key = held.get(source);
    if (!key) return;
    held.delete(source);
    if ([...held.values()].includes(key)) return;
    const voice = voices.get(key);
    if (!voice) return;
    const now = Math.max(engine.currentTime, voice.started + .075);
    const gain = voice.envelope.gain;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else {
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
    }
    gain.setTargetAtTime(.0001, now, .035);
    voice.oscillators.forEach(osc => osc.stop(now + .2));
    voices.delete(key);
    key.classList.remove('is-down');
    updateDisplay();
  }

  async function press(key, source) {
    if (held.has(source)) return;
    held.set(source, key);
    try {
      const ready = connectAudio();
      if (!voices.has(key)) beginVoice(key);
      await ready;
      status.textContent = '';
      status.classList.add('sr-only');
    } catch {
      release(source);
      status.textContent = 'No se pudo iniciar el audio. Probá tocando una tecla otra vez.';
      status.classList.remove('sr-only');
    }
  }

  keys.forEach(key => {
    key.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      key.focus({preventScroll: true});
      key.setPointerCapture(event.pointerId);
      press(key, 'pointer-' + event.pointerId);
    });
    key.addEventListener('lostpointercapture', event => release('pointer-' + event.pointerId));
    key.addEventListener('pointerup', event => release('pointer-' + event.pointerId));
    key.addEventListener('pointercancel', event => release('pointer-' + event.pointerId));
    key.addEventListener('click', event => {
      if (event.detail !== 0) return;
      // Assistive technologies can activate a button without pointer or key events.
      const source = Symbol();
      press(key, source);
      setTimeout(() => release(source), 280);
    });
  });
  piano.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const letter = event.key.toLowerCase();
    const key = keys.get(letter);
    if (!key) return;
    event.preventDefault();
    if (!event.repeat) press(key, 'key-' + letter);
  });
  window.addEventListener('keyup', event => release('key-' + event.key.toLowerCase()));
  function silence() { for (const source of [...held.keys()]) release(source); }
  window.addEventListener('blur', silence);
  window.addEventListener('pagehide', silence);
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  reduced.addEventListener('change', drawSignal);
  volume.addEventListener('input', () => {
    if (master) master.gain.setTargetAtTime(Number(volume.value) / 160, engine.currentTime, .012);
  });
  patches.disabled = false;
  piano.disabled = false;
  volume.disabled = false;
})();
