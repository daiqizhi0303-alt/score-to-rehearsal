(function () {
  const SAMPLE_NAMES = ['A0', 'C1', 'Ds1', 'Fs1', 'A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4',
    'A4', 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6', 'A6', 'C7', 'Ds7', 'Fs7', 'A7', 'C8'];
  const PC = { C: 0, Ds: 3, Fs: 6, A: 9 };
  const sampleMidi = (name) => {
    const m = /^([A-Z]s?)(\d)$/.exec(name);
    return (parseInt(m[2], 10) + 1) * 12 + PC[m[1]];
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (rnd) => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const PARTS = ['S', 'T', 'B'];

  function base64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf.buffer;
  }

  class PianoEngine {
    constructor(score) {
      this.score = score;
      this.ctx = null;
      this.buffers = [];
      this.settings = { bpm: score.baseBpm, repeat: true, pedal: true, humanize: true, reverb: 0.25, volume: 0.85, countIn: false, transpose: -1,
        voices: [], pianoVol: 1, voiceVol: { S: 1, T: 1, B: 1 } };
      this.playing = false;
      this.listeners = {};
      this.rebuild();
    }

    on(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
    emit(name, data) { (this.listeners[name] || []).forEach((fn) => fn(data)); }

    async init(onProgress) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'playback', sampleRate: 44100 });
      let done = 0;
      await Promise.all(SAMPLE_NAMES.map(async (name) => {
        const data = base64ToArrayBuffer(window.PIANO_SAMPLES[name]);
        const buffer = await new Promise((res, rej) => this.ctx.decodeAudioData(data, res, rej));
        this.buffers.push({ midi: sampleMidi(name), buffer });
        done++;
        if (onProgress) onProgress(done / SAMPLE_NAMES.length);
      }));
      this.buffers.sort((a, b) => a.midi - b.midi);
      this.impulse = this.makeImpulse(this.ctx, 2.6);
      this.graph = this.buildGraph(this.ctx);
    }

    makeImpulse(ctx, seconds) {
      const rate = ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const ir = ctx.createBuffer(2, len, rate);
      const rnd = mulberry32(20261213);
      const pre = Math.floor(rate * 0.018);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = pre; i < len; i++) {
          const t = (i - pre) / rate;
          const env = Math.exp(-t * 3.1) * (1 - Math.exp(-t * 60));
          const damp = 0.35 + 0.6 * Math.exp(-t * 1.6);
          lp = lp + damp * ((rnd() * 2 - 1) - lp);
          d[i] = lp * env;
        }
      }
      return ir;
    }

    buildChain(ctx, out) {
      const input = ctx.createGain();
      const dry = ctx.createGain();
      const conv = ctx.createConvolver();
      conv.buffer = this.impulse;
      const wet = ctx.createGain();
      wet.gain.value = this.settings.reverb * 0.9;
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf'; low.frequency.value = 160; low.gain.value = 1.5;
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf'; high.frequency.value = 7500; high.gain.value = -2.5;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 2.5;
      comp.attack.value = 0.01; comp.release.value = 0.25;
      input.connect(dry); dry.connect(low);
      input.connect(conv); conv.connect(wet); wet.connect(low);
      low.connect(high); high.connect(comp); comp.connect(out);
      return { input, wet };
    }

    // 钢琴伴奏与 S/T/B 旋律各走一条通路，录音时可分别取用
    buildGraph(ctx) {
      const master = ctx.createGain();
      master.gain.value = this.settings.volume;
      master.connect(ctx.destination);
      const pianoOut = ctx.createGain();
      pianoOut.gain.value = this.settings.pianoVol;
      pianoOut.connect(master);
      const melOut = ctx.createGain();
      melOut.connect(master);
      const piano = this.buildChain(ctx, pianoOut);
      const mel = this.buildChain(ctx, melOut);
      const parts = {};
      PARTS.forEach((k) => {
        parts[k] = ctx.createGain();
        parts[k].gain.value = this.partGain(k);
        parts[k].connect(mel.input);
      });
      return { input: piano.input, parts, wets: [piano.wet, mel.wet], pianoOut, melOut, master };
    }

    partGain(k) {
      return (this.settings.voices || []).includes(k) ? this.settings.voiceVol[k] : 0;
    }

    partOn(k) { return (this.settings.voices || []).includes(k); }

    setSetting(key, value) {
      if (key === 'bpm' && this.playing) {
        const now = this.ctx.currentTime;
        const beat = this.beatAtTime(now);
        if (beat >= this.startBeat) {
          this.anchorU = this.U(beat);
          this.anchorTime = now;
        }
      }
      this.settings[key] = value;
      if (!this.graph) return;
      const t = this.ctx.currentTime;
      if (key === 'reverb') this.graph.wets.forEach((w) => w.gain.setTargetAtTime(value * 0.9, t, 0.05));
      if (key === 'volume') this.graph.master.gain.setTargetAtTime(value, t, 0.05);
      if (key === 'pianoVol') this.graph.pianoOut.gain.setTargetAtTime(value, t, 0.05);
      if (key === 'voices' || key === 'voiceVol') PARTS.forEach((k) => this.graph.parts[k].gain.setTargetAtTime(this.partGain(k), t, 0.04));
      if (key === 'repeat' || key === 'pedal' || key === 'humanize') {
        const wasPlaying = this.playing;
        const pos = this.currentMeasureIndex();
        const num = this.order[pos] ? this.order[pos].num : 1;
        if (wasPlaying) this.stop(true);
        this.rebuild();
        if (key === 'repeat') {
          const idx = this.order.findIndex((o) => o.num === num);
          this.cursorIndex = Math.max(0, idx);
        }
        this.emit('rebuilt');
        if (wasPlaying) this.play(this.cursorIndex);
      }
    }

    // ---------- 把谱面展开成带人性化参数的音符序列 ----------
    rebuild() {
      const S = this.score;
      const order = S.playOrder(this.settings.repeat);
      const human = this.settings.humanize;
      const notes = [];
      const factors = [];
      order.forEach((o, mi) => {
        const meas = S.measures[o.num];
        const tf = S.tempoFactors(o.num);
        const drift = human ? 1 + 0.008 * Math.sin(mi * 0.9) + 0.006 * Math.sin(mi * 2.3 + 1) : 1;
        tf.forEach((f) => factors.push(f * drift));
        let base = S.dynamicOf(o.num) + (o.pass === 2 && o.num <= 38 ? 0.04 : 0);
        const parts = [['rh', meas.rh], ['lh', meas.lh]];
        parts.forEach(([hand, events], hi) => {
          events.forEach((e, ei) => {
            const rnd = mulberry32(mi * 7919 + hi * 613 + ei * 31 + 7);
            const gb = mi * 4 + e.t;
            const sorted = e.n.slice().sort((a, b) => a - b);
            const fracBeat = e.t % 1;
            let accent = e.t === 0 ? 0.06 : e.t === 2 ? 0.03 : fracBeat ? -0.03 : 0;
            if (e.accent) accent += 0.14;
            let roll = 0;
            const handLead = hand === 'lh' ? -0.004 : 0;
            const evJitter = human ? gauss(rnd) * 0.007 : 0;
            sorted.forEach((midi, k) => {
              let v = base + accent;
              if (e.role === 'chord') v += k === sorted.length - 1 ? 0.07 : k === 0 ? -0.02 : -0.05;
              else if (e.role === 'sixth') v += k === sorted.length - 1 ? 0.05 : -0.07;
              else if (e.role === 'pulse') v = v * 0.7;
              else if (e.role === 'bass') v = v * 0.93 + (e.t === 0 ? 0.03 : 0);
              else if (e.role === 'run') v = v * 0.8;
              if (human) v += gauss(rnd) * 0.03;
              if (human && k > 0) roll += 0.002 + rnd() * 0.006;
              notes.push({
                gb, end: gb + e.d, midi, vel: Math.max(0.08, Math.min(1, v)),
                offset: handLead + evJitter + roll, hand, mi,
              });
            });
            if (e.grace) {
              e.grace.forEach((midi, k) => {
                const count = e.grace.length;
                notes.push({
                  gb, end: gb + 0.25, midi, vel: Math.max(0.1, base * 0.62 + (human ? gauss(rnd) * 0.03 : 0)),
                  offset: evJitter, graceSteps: count - k, hand, mi, isGrace: true,
                });
              });
            }
          });
        });
      });
      if (window.JIANPU) {
        window.JIANPU.parts.filter((p) => PARTS.includes(p.key)).forEach((part, pi) => {
          const boost = part.key === 'S' ? 0.12 : 0.06;
          let held = null;
          order.forEach((o, mi) => {
            (part.measures[o.num] || []).forEach((n, ni) => {
              const gb = mi * 4 + n.start;
              if (n.rest) { held = null; return; }
              if (held && held.midi === n.midi && Math.abs(held.end - gb) < 0.01) held.end = gb + n.dur;
              else {
                const rnd = mulberry32(mi * 4211 + ni * 97 + pi * 7907 + 3);
                const v = S.dynamicOf(o.num) + boost + (n.start === 0 ? 0.04 : 0) + (human ? gauss(rnd) * 0.02 : 0);
                held = { gb, end: gb + n.dur, midi: n.midi, vel: Math.max(0.2, Math.min(1, v)), offset: -0.006, hand: 'mel', part: part.key, mi, legato: true };
                notes.push(held);
              }
              if (!n.tie) held = null;
            });
          });
        });
      }
      notes.sort((a, b) => a.gb - b.gb || a.offset - b.offset);
      this.order = order;
      this.notes = notes;
      this.factors = factors;
      this.cumU = [0];
      for (let i = 0; i < factors.length; i++) this.cumU.push(this.cumU[i] + 1 / factors[i]);
      const ped = [];
      order.forEach((o, mi) => S.measures[o.num].pedal.forEach((p) => ped.push(mi * 4 + p)));
      ped.push(order.length * 4 + 1.5);
      this.pedalPoints = ped;
      this.totalBeats = order.length * 4;
      if (this.cursorIndex == null || this.cursorIndex >= order.length) this.cursorIndex = 0;
    }

    U(b) {
      const max = this.factors.length;
      if (b >= max) return this.cumU[max] + (b - max) / this.factors[max - 1];
      if (b <= 0) return b;
      const i = Math.floor(b);
      return this.cumU[i] + (b - i) / this.factors[i];
    }
    beatFromU(u) {
      const c = this.cumU;
      if (u <= 0) return u;
      if (u >= c[c.length - 1]) return this.factors.length + (u - c[c.length - 1]) * this.factors[this.factors.length - 1];
      let lo = 0, hi = c.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (c[mid] <= u) lo = mid; else hi = mid; }
      return lo + (u - c[lo]) * this.factors[lo];
    }
    durationSeconds(fromIdx, toIdx, bpm) {
      return (this.U(toIdx * 4) - this.U(fromIdx * 4)) * 60 / (bpm || this.settings.bpm);
    }

    releaseBeat(n) {
      if (n.legato) return n.end - 0.02;
      if (!this.settings.pedal) return n.end - 0.04;
      const pts = this.pedalPoints;
      for (let i = 0; i < pts.length; i++) if (pts[i] >= n.end - 0.02 && pts[i] > n.gb + 0.01) return pts[i];
      return n.end;
    }

    // ---------- 单个音符的发声 ----------
    voice(ctx, dest, midi, vel, when, off, state, slot) {
      if (slot == null) slot = midi;
      let best = this.buffers[0];
      for (const b of this.buffers) if (Math.abs(b.midi - midi) < Math.abs(best.midi - midi)) best = b;
      const src = ctx.createBufferSource();
      src.buffer = best.buffer;
      src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400 + Math.pow(vel, 2.2) * 15000 + (midi - 40) * 25;
      filter.Q.value = 0.4;
      const g = ctx.createGain();
      const amp = 0.05 + Math.pow(vel, 1.75) * 0.95;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(amp, when + 0.004);
      const tau = 0.05 + ((108 - midi) / 88) * 0.13;
      g.gain.setTargetAtTime(0, off, tau);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      src.connect(filter); filter.connect(g);
      if (pan) { pan.pan.value = Math.max(-0.6, Math.min(0.6, (midi - 62) / 50)); g.connect(pan); pan.connect(dest); }
      else g.connect(dest);
      src.start(when);
      src.stop(off + tau * 9);
      const prev = state.lastByKey[slot];
      if (prev && prev.off > when) {
        prev.g.gain.cancelScheduledValues(when);
        prev.g.gain.setTargetAtTime(0, when, 0.03);
        try { prev.src.stop(when + 0.3); } catch (e) { /* already stopped */ }
      }
      state.lastByKey[slot] = { g, src, off };
      if (state.onVoice) state.onVoice(midi, when, off);
    }

    graceShift(n, bpm) {
      return n.graceSteps ? -n.graceSteps * Math.min(0.07, 0.07 * 120 / bpm) : 0;
    }

    // ---------- 实时播放 ----------
    async play(fromIndex, beatInMeasure, opts) {
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (this.playing) this.stop(true);
      opts = opts || {};
      const idx = fromIndex == null ? this.cursorIndex : fromIndex;
      const beatOff = fromIndex == null ? (this.cursorBeat || 0) : (beatInMeasure || 0);
      this.cursorIndex = idx;
      this.cursorBeat = beatOff;
      this.oneShot = opts.toIndex != null;
      this.endIndex = this.oneShot ? opts.toIndex + 1 : this.loopRange ? this.loopRange[1] + 1 : this.order.length;
      this.startBeat = idx * 4 + beatOff;
      const bpm = this.settings.bpm;
      const now = this.ctx.currentTime;
      const countIn = (opts.countIn != null ? opts.countIn : this.settings.countIn) ? 4 * 60 / bpm : 0;
      this.anchorTime = now + 0.15 + countIn;
      this.anchorU = this.U(this.startBeat);
      this.session = this.ctx.createGain();
      this.session.connect(this.graph.input);
      this.partSessions = {};
      PARTS.forEach((k) => {
        this.partSessions[k] = this.ctx.createGain();
        this.partSessions[k].connect(this.graph.parts[k]);
      });
      this.voiceState = { lastByKey: {}, onVoice: (m, a, b) => this.emit('voice', { midi: m, on: a, off: b }) };
      if (countIn) this.scheduleCountIn(now + 0.15, bpm);
      const endBeat = this.endIndex * 4;
      this.queue = this.notes.filter((n) => (n.gb >= this.startBeat - 0.001 && n.gb < endBeat) ||
        (n.gb < this.startBeat && n.end > this.startBeat + 0.05 && !n.isGrace));
      this.queuePos = 0;
      this.playing = true;
      this.timer = setInterval(() => this.tick(), 25);
      this.tick();
      this.emit('state', true);
    }

    scheduleCountIn(t0, bpm) {
      for (let i = 0; i < 4; i++) {
        const t = t0 + i * 60 / bpm;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.frequency.value = i === 0 ? 1650 : 1250;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        osc.connect(g); g.connect(this.session);
        osc.start(t); osc.stop(t + 0.08);
      }
    }

    timeOfBeat(b) { return this.anchorTime + (this.U(b) - this.anchorU) * 60 / this.settings.bpm; }
    beatAtTime(t) { return this.beatFromU(this.anchorU + (t - this.anchorTime) * this.settings.bpm / 60); }

    tick() {
      if (!this.playing) return;
      const now = this.ctx.currentTime;
      const horizon = now + 0.3;
      const bpm = this.settings.bpm;
      const endBeat = this.endIndex * 4;
      while (this.queuePos < this.queue.length) {
        const n = this.queue[this.queuePos];
        const gb = Math.max(n.gb, this.startBeat);
        const when = this.timeOfBeat(gb) + n.offset + this.graceShift(n, bpm);
        if (when > horizon) break;
        let rel = this.releaseBeat(n);
        if ((this.loopRange || this.oneShot) && rel > endBeat) rel = Math.max(n.end, endBeat);
        const off = Math.max(when + 0.05, this.timeOfBeat(rel) + 0.03);
        if (when >= now - 0.02 && (!n.part || this.partOn(n.part))) {
          const dest = n.part ? this.partSessions[n.part] : this.session;
          this.voice(this.ctx, dest, n.midi + this.settings.transpose, n.vel, Math.max(when, now), off, this.voiceState, n.part ? n.part + n.midi : null);
        }
        this.queuePos++;
      }
      const beat = this.beatAtTime(now);
      if (beat >= this.startBeat) this.emit('position', beat);
      if (beat >= endBeat) {
        if (this.loopRange && !this.oneShot) {
          this.play(this.loopRange[0], 0);
        } else if (beat >= endBeat + 1.5) {
          this.stop(true);
          this.cursorIndex = 0;
          this.cursorBeat = 0;
          this.emit('ended');
        }
      }
    }

    currentMeasureIndex() {
      if (!this.playing) return this.cursorIndex;
      const b = this.beatAtTime(this.ctx.currentTime);
      return Math.max(0, Math.min(this.order.length - 1, Math.floor(Math.max(b, this.startBeat) / 4)));
    }

    stop(keepCursor) {
      if (!this.playing) return;
      if (keepCursor !== true) {
        const b = Math.max(this.startBeat, this.beatAtTime(this.ctx.currentTime));
        this.cursorIndex = Math.max(0, Math.min(this.order.length - 1, Math.floor(b / 4)));
        this.cursorBeat = Math.max(0, Math.min(3, Math.floor(b - this.cursorIndex * 4)));
      }
      clearInterval(this.timer);
      this.playing = false;
      const t = this.ctx.currentTime;
      [this.session, ...Object.values(this.partSessions)].forEach((s) => {
        s.gain.setValueAtTime(s.gain.value, t);
        s.gain.linearRampToValueAtTime(0, t + 0.12);
        setTimeout(() => s.disconnect(), 400);
      });
      this.emit('state', false);
    }

    // ---------- 离线渲染导出 ----------
    async render(fromIdx, toIdx, onProgress) {
      const bpm = this.settings.bpm;
      const rate = 44100;
      const startBeat = fromIdx * 4;
      const endBeat = (toIdx + 1) * 4;
      const lead = 0.1;
      const tail = toIdx === this.order.length - 1 ? 3.5 : 2.5;
      const dur = lead + (this.U(endBeat) - this.U(startBeat)) * 60 / bpm + tail;
      const octx = new OfflineAudioContext(2, Math.ceil(dur * rate), rate);
      const graph = this.buildGraph(octx);
      const t = (b) => lead + (this.U(b) - this.U(startBeat)) * 60 / bpm;
      const state = { lastByKey: {} };
      const list = this.notes.filter((n) => ((n.gb >= startBeat - 0.001 && n.gb < endBeat) ||
        (n.gb < startBeat && n.end > startBeat + 0.05 && !n.isGrace)) && (!n.part || this.partOn(n.part)));
      list.forEach((n) => {
        const gb = Math.max(n.gb, startBeat);
        const when = Math.max(0.005, t(gb) + n.offset + this.graceShift(n, bpm));
        let rel = this.releaseBeat(n);
        if (rel > endBeat) rel = Math.max(Math.min(n.end, endBeat + 2), endBeat);
        const off = Math.max(when + 0.05, t(rel) + 0.03);
        const dest = n.part ? graph.parts[n.part] : graph.input;
        this.voice(octx, dest, n.midi + this.settings.transpose, n.vel, when, off, state, n.part ? n.part + n.midi : null);
      });
      if (onProgress) onProgress(0.05);
      let fake = 0.05;
      const iv = setInterval(() => { fake = Math.min(0.6, fake + 0.03); if (onProgress) onProgress(fake); }, 200);
      const buffer = await octx.startRendering();
      clearInterval(iv);
      return buffer;
    }

    // ---------- MIDI 导出 ----------
    toMidi(fromIdx, toIdx) {
      const PPQ = 480;
      const bpm = this.settings.bpm;
      const startBeat = fromIdx * 4;
      const endBeat = (toIdx + 1) * 4;
      const evs = [];
      const tick = (b) => Math.max(0, Math.round((b - startBeat) * PPQ));
      const tempoMeta = (b, q) => {
        const us = Math.round(60000000 / q);
        evs.push({ t: tick(b), o: 0, d: [0xff, 0x51, 0x03, (us >> 16) & 255, (us >> 8) & 255, us & 255] });
      };
      let last = null;
      for (let b = Math.floor(startBeat); b < endBeat; b++) {
        const q = bpm * this.factors[b];
        if (last === null || Math.abs(q - last) > 0.01) { tempoMeta(b, q); last = q; }
      }
      if (this.settings.pedal) {
        this.pedalPoints.filter((p) => p >= startBeat && p <= endBeat).forEach((p) => {
          evs.push({ t: tick(p), o: 1, d: [0xb0, 64, 0] });
          evs.push({ t: tick(p) + 24, o: 3, d: [0xb0, 64, 127] });
        });
      }
      this.notes.filter((n) => n.gb >= startBeat - 0.001 && n.gb < endBeat && (!n.part || this.partOn(n.part))).forEach((n) => {
        const shift = n.graceSteps ? -n.graceSteps * 0.12 : 0;
        const on = Math.max(0, tick(n.gb + shift));
        const offB = n.isGrace ? n.gb : Math.min(n.end, endBeat);
        const off = Math.max(on + 10, tick(offB) - 6);
        const key = n.midi + this.settings.transpose;
        evs.push({ t: on, o: 2, d: [0x90, key, Math.max(1, Math.min(127, Math.round(n.vel * 112)))] });
        evs.push({ t: off, o: 0, d: [0x80, key, 0] });
      });
      evs.sort((a, b) => a.t - b.t || a.o - b.o);
      const bytes = [];
      const vlq = (v) => {
        const st = [v & 0x7f];
        while ((v >>= 7)) st.unshift((v & 0x7f) | 0x80);
        bytes.push(...st);
      };
      const name = Array.from(new TextEncoder().encode(this.score.title));
      vlq(0); bytes.push(0xff, 0x03, name.length, ...name);
      vlq(0); bytes.push(0xff, 0x58, 4, 4, 2, 24, 8);
      const SF = { '-6': 4, '-5': -1, '-4': 6, '-3': 1, '-2': -4, '-1': 3, '0': -2, '1': 5, '2': 0, '3': -5, '4': 2, '5': -3, '6': 4 };
      vlq(0); bytes.push(0xff, 0x59, 2, (SF[this.settings.transpose] + 256) & 255, 0);
      vlq(0); bytes.push(0xc0, 0);
      let prev = 0;
      evs.forEach((e) => { vlq(e.t - prev); prev = e.t; bytes.push(...e.d); });
      vlq(PPQ); bytes.push(0xff, 0x2f, 0);
      const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (PPQ >> 8) & 255, PPQ & 255];
      const len = bytes.length;
      const trk = [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255];
      return new Uint8Array([...header, ...trk, ...bytes]);
    }
  }

  function encodeWav(buffer) {
    const ch = buffer.numberOfChannels;
    const len = buffer.length;
    const rate = buffer.sampleRate;
    const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true);
    out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, len * ch * 2, true);
    const data = [];
    for (let c = 0; c < ch; c++) data.push(buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < ch; c++) {
        const s = Math.max(-1, Math.min(1, data[c][i]));
        out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([out], { type: 'audio/wav' });
  }

  async function encodeMp3(buffer, onProgress) {
    const enc = new lamejs.Mp3Encoder(2, buffer.sampleRate, 192);
    const L = buffer.getChannelData(0);
    const R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
    const toInt = (f, a, b) => {
      const o = new Int16Array(b - a);
      for (let i = a; i < b; i++) { const s = Math.max(-1, Math.min(1, f[i])); o[i - a] = s < 0 ? s * 0x8000 : s * 0x7fff; }
      return o;
    };
    const chunks = [];
    const block = 1152 * 40;
    for (let i = 0; i < L.length; i += block) {
      const e = Math.min(L.length, i + block);
      const d = enc.encodeBuffer(toInt(L, i, e), toInt(R, i, e));
      if (d.length) chunks.push(new Uint8Array(d));
      if ((i / block) % 20 === 0) {
        if (onProgress) onProgress(i / L.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const end = enc.flush();
    if (end.length) chunks.push(new Uint8Array(end));
    return new Blob(chunks, { type: 'audio/mpeg' });
  }

  window.PianoEngine = PianoEngine;
  window.encodeWav = encodeWav;
  window.encodeMp3 = encodeMp3;
})();
