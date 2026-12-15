(function () {
  const W = 1920, H = 1080;
  const INK = '#1d1a17', ACCENT = '#8c2f2b', CREAM = '#fbf8f2', MUTED = '#8a8178';
  const HEAD = 104, FOOT = 46;
  const FONT_CN = '"PingFang SC", "Hiragino Sans GB", "Songti SC", sans-serif';
  const FONT_NUM = '"Helvetica Neue", Arial, sans-serif';

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // ---------------- 画面 ----------------
  class Renderer {
    constructor(map, jianpu) {
      this.map = map;
      this.jp = jianpu;
      const embedded = window.SCORE_IMAGES || [];
      this.images = map.pages.map((p, i) => { const im = new Image(); im.src = embedded[i] || p.src; return im; });
      this.buildRows();
    }

    ready() {
      return Promise.all(this.images.map((im) => im.complete && im.naturalWidth ? null : new Promise((r) => { im.onload = r; im.onerror = r; })));
    }

    buildRows() {
      const rows = [];
      const rowOf = {};
      this.jp.sections.forEach((s) => {
        const pushPiano = (range, label) => {
          rows.push({ type: 'piano', range, label, section: s.name });
          for (let n = range[0]; n <= range[1]; n++) rowOf[n] = rows.length - 1;
        };
        if (s.piano) pushPiano(s.piano, s.label);
        if (s.from) {
          let first = true;
          for (let a = s.from; a <= s.to; a += 4) {
            const nums = [];
            for (let n = a; n < Math.min(a + 4, s.to + 1); n++) { nums.push(n); rowOf[n] = rows.length; }
            rows.push({ type: 'music', nums, section: first ? s.name : '' });
            first = false;
          }
        }
        if (s.after) pushPiano(s.after.piano, s.after.label);
      });
      this.rows = rows;
      this.rowOf = rowOf;
    }

    draw(g, info) {
      g.fillStyle = CREAM;
      g.fillRect(0, 0, W, H);
      this.drawHeader(g, info);
      if (info.mode === 'staff') this.drawStaff(g, info);
      else this.drawJianpu(g, info);
      this.drawFooter(g, info);
      if (info.countdown > 0) this.drawCountdown(g, info.countdown);
    }

    drawHeader(g, info) {
      g.fillStyle = INK;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.font = '600 46px ' + FONT_CN;
      g.fillText('祂名叫耶稣', 60, HEAD / 2 + 2);
      const tw = g.measureText('祂名叫耶稣').width;
      g.font = 'italic 30px Georgia, serif';
      g.fillStyle = MUTED;
      g.fillText('His Name Is Jesus', 60 + tw + 22, HEAD / 2 + 6);
      g.textAlign = 'right';
      g.fillStyle = INK;
      g.font = '600 34px ' + FONT_CN;
      g.fillText('第 ' + info.num + ' 小节', W - 60, HEAD / 2 - 14);
      g.font = '24px ' + FONT_CN;
      g.fillStyle = MUTED;
      g.fillText(info.sub + '　1=' + info.keyName + '　♩=' + info.bpm, W - 60, HEAD / 2 + 24);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(40, HEAD - 2, W - 80, 2);
    }

    drawFooter(g, info) {
      const y = H - FOOT / 2;
      g.fillStyle = 'rgba(0,0,0,0.08)';
      roundRect(g, 60, y - 5, W - 120, 10, 5);
      g.fill();
      g.fillStyle = ACCENT;
      roundRect(g, 60, y - 5, Math.max(10, (W - 120) * info.progress), 10, 5);
      g.fill();
    }

    drawCountdown(g, n) {
      g.fillStyle = 'rgba(251,248,242,0.55)';
      g.fillRect(0, HEAD, W, H - HEAD - FOOT);
      g.beginPath();
      g.arc(W / 2, H / 2, 130, 0, Math.PI * 2);
      g.fillStyle = ACCENT;
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '700 150px ' + FONT_NUM;
      g.fillText(String(n), W / 2, H / 2 + 6);
      g.font = '500 30px ' + FONT_CN;
      g.fillStyle = ACCENT;
      g.fillText('预备', W / 2, H / 2 + 175);
    }

    // ----- 五线谱：两行谱交替翻页 -----
    scrollTo(mode, target, count, slots) {
      const st = this.scroll || (this.scroll = {});
      const now = performance.now();
      const max = Math.max(0, count - slots);
      const t = Math.min(target, max);
      if (st.mode !== mode || Math.abs(st.pos - t) > 3) st.pos = t;
      else st.pos += (t - st.pos) * Math.min(1, (now - (st.at || now)) / 1000 * 7);
      if (Math.abs(st.pos - t) < 0.002) st.pos = t;
      st.mode = mode; st.at = now;
      return st.pos;
    }

    drawStaff(g, info) {
      const map = this.map;
      const m = map.measures[info.num];
      const cur = m.sys;
      const slots = 2;
      const top = HEAD + 14, avail = H - FOOT - top - 10;
      const slotH = avail / slots;
      const pos = this.scrollTo('staff', cur, map.systems.length, slots);
      g.save();
      g.beginPath();
      g.rect(0, top - 8, W, avail + 14);
      g.clip();
      for (let s = Math.floor(pos); s <= Math.floor(pos) + slots; s++) {
        const sys = map.systems[s];
        if (!sys) continue;
        const p = map.pages[sys.page];
        const im = this.images[sys.page];
        const sx = 80, sw = 1206 - 80 - 40;
        const sy = sys.top - 48 - p.y0, sh = sys.bottom - sys.top + 96;
        const sc = Math.min((W - 120) / sw, slotH / sh);
        const dw = sw * sc, dh = sh * sc;
        const dx = (W - dw) / 2, dy = top + (s - pos) * slotH + (slotH - dh) / 2;
        g.fillStyle = '#fff';
        roundRect(g, dx - 16, dy - 6, dw + 32, dh + 12, 14);
        g.fill();
        if (im.naturalWidth) g.drawImage(im, sx, Math.max(0, sy), sw, sh, dx, dy, dw, dh);
        if (s === cur) {
          const X = (x) => dx + (x - sx) * sc;
          const Y = (y) => dy + (y - p.y0 - sy) * sc;
          g.fillStyle = 'rgba(140,47,43,0.09)';
          g.fillRect(X(m.x0), Y(m.top - 30), (m.x1 - m.x0) * sc, (m.bottom - m.top + 60) * sc);
          const in0 = m.x0 + 12, in1 = m.x1 - 8;
          const x = X(in0 + Math.max(0, Math.min(1, info.beat / 4)) * (in1 - in0));
          g.fillStyle = ACCENT;
          g.fillRect(x - 2.5, Y(m.top - 30), 5, (m.bottom - m.top + 60) * sc);
          g.beginPath();
          g.arc(x, Y(m.top - 30), 11, 0, Math.PI * 2);
          g.fill();
          g.fillRect(dx - 16, dy - 6, 6, dh + 12);
        }
      }
      g.restore();
    }

    // ----- 简谱总谱：三行交替翻页 -----
    drawJianpu(g, info) {
      const cur = this.rowOf[info.num] != null ? this.rowOf[info.num] : 0;
      const slots = 3;
      const top = HEAD + 10, avail = H - FOOT - top - 6;
      const slotH = avail / slots;
      const pos = this.scrollTo('jianpu', cur, this.rows.length, slots);
      g.save();
      g.beginPath();
      g.rect(0, top - 4, W, avail + 8);
      g.clip();
      for (let r = Math.floor(pos); r <= Math.floor(pos) + slots; r++) {
        const row = this.rows[r];
        if (!row) continue;
        const y = top + (r - pos) * slotH;
        if (r > 0) {
          g.fillStyle = 'rgba(29,26,23,0.55)';
          g.fillRect(50, Math.round(y) - 1, W - 100, 2);
        }
        this.drawRow(g, row, 50, y, W - 100, slotH, r === cur ? info : null);
      }
      g.restore();
    }

    drawRow(g, row, x, y, w, h, info) {
      const u = h / 330;
      if (row.section) {
        g.fillStyle = ACCENT;
        g.font = '600 ' + Math.round(21 * u) + 'px ' + FONT_CN;
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.fillText(row.section, x, y + 22 * u);
      }
      if (row.type === 'piano') {
        const bx = x + 60 * u, by = y + 60 * u, bw = w - 60 * u, bh = h - 120 * u;
        roundRect(g, bx, by, bw, bh, 16 * u);
        g.fillStyle = info ? 'rgba(140,47,43,0.08)' : 'rgba(0,0,0,0.025)';
        g.fill();
        g.setLineDash([10 * u, 8 * u]);
        g.strokeStyle = info ? ACCENT : 'rgba(0,0,0,0.25)';
        g.lineWidth = 2 * u;
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = info ? ACCENT : MUTED;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '500 ' + Math.round(34 * u) + 'px ' + FONT_CN;
        g.fillText('钢琴  ' + row.label, bx + bw / 2, by + bh / 2);
        return;
      }
      const parts = this.jp.parts;
      const labelW = 46 * u;
      const partTop = [];
      let py = y + 34 * u;
      parts.forEach((p) => { partTop.push(py); py += (p.lyrics ? 116 : 86) * u; });
      g.fillStyle = INK;
      g.fillRect(x + labelW - 8 * u, partTop[0] + 4 * u, 3 * u, py - partTop[0] - 40 * u);
      parts.forEach((p, i) => {
        g.fillStyle = ACCENT;
        g.font = '700 ' + Math.round(24 * u) + 'px ' + FONT_NUM;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(p.key, x, partTop[i] + 30 * u);
      });
      const mw = (w - labelW) / 4, pad = 16 * u;
      const bw = (mw - 2 * pad) / 4;
      const tieAnchors = parts.map(() => []);
      row.nums.forEach((num, mi) => {
        const mx = x + labelW + mi * mw;
        const isCur = info && info.num === num;
        if (isCur) {
          g.fillStyle = 'rgba(140,47,43,0.06)';
          roundRect(g, mx + 2 * u, y + 30 * u, mw - 4 * u, py - y - 50 * u, 10 * u);
          g.fill();
        }
        g.fillStyle = MUTED;
        g.font = Math.round(18 * u) + 'px ' + FONT_NUM;
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.fillText(String(num), mx + 6 * u, y + 30 * u);
        parts.forEach((p, pi) => {
          const notes = p.measures[num] || [{ deg: 0, dur: 4, start: 0, rest: true, oct: 0 }];
          const t0 = partTop[pi];
          const digitY = t0 + 30 * u;
          // 小节线
          g.fillStyle = INK;
          const last = num === Math.max(...this.jp.vocalMeasures);
          if (last) {
            g.fillRect(mx + mw - 9 * u, t0 + 8 * u, 2.5 * u, 46 * u);
            g.fillRect(mx + mw - 4 * u, t0 + 8 * u, 5 * u, 46 * u);
          } else g.fillRect(mx + mw - 1.5 * u, t0 + 8 * u, 2.5 * u, 46 * u);
          // 连线分组
          let group = null;
          const groups = [];
          notes.forEach((n) => {
            const beat = Math.floor(n.start + 1e-6);
            if (n.dur < 1 && group && group.beat === beat && group.open) group.notes.push(n);
            else { group = { beat, notes: [n], open: n.dur < 1 }; groups.push(group); }
            if (n.start + n.dur >= beat + 1 - 1e-6) group.open = false;
          });
          notes.forEach((n) => {
            const cw = (n.dur < 1 ? n.dur : 1) * bw;
            const cx = mx + pad + n.start * bw + cw / 2;
            const on = isCur && info.beat >= n.start - 1e-6 && info.beat < n.start + n.dur - 1e-6;
            if (on) {
              g.fillStyle = 'rgba(140,47,43,0.2)';
              roundRect(g, cx - Math.max(cw, 30 * u) / 2, t0 + 2 * u, Math.max(cw, 30 * u), 66 * u, 9 * u);
              g.fill();
              for (let k = 1; k < Math.floor(n.dur); k++) {
                roundRect(g, mx + pad + (n.start + k) * bw + 4 * u, t0 + 2 * u, bw - 8 * u, 66 * u, 9 * u);
                g.fill();
              }
            }
            const col = on ? ACCENT : INK;
            g.fillStyle = col;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = '600 ' + Math.round(36 * u) + 'px ' + FONT_NUM;
            g.fillText(String(n.deg), cx, digitY);
            const dw = g.measureText(String(n.deg)).width;
            if (n.acc) {
              g.font = '500 ' + Math.round(20 * u) + 'px ' + FONT_NUM;
              g.fillText(n.acc > 0 ? '#' : '♭', cx - dw / 2 - 7 * u, digitY - 10 * u);
            }
            if (n.dur === 1.5 || n.dur === 0.75) {
              g.beginPath();
              g.arc(cx + dw / 2 + 8 * u, digitY, 3.6 * u, 0, Math.PI * 2);
              g.fill();
            }
            const lines = n.dur < 1 ? (n.dur <= 0.25 ? 2 : 1) : 0;
            for (let k = 0; k < n.oct; k++) {
              g.beginPath();
              g.arc(cx, digitY - 24 * u - k * 9 * u, 3.8 * u, 0, Math.PI * 2);
              g.fill();
            }
            for (let k = 0; k < -n.oct; k++) {
              g.beginPath();
              g.arc(cx, digitY + 25 * u + lines * 7 * u + k * 9 * u, 3.8 * u, 0, Math.PI * 2);
              g.fill();
            }
            if (n.lyric) {
              g.fillStyle = on ? ACCENT : '#333';
              g.font = Math.round(27 * u) + 'px ' + FONT_CN;
              g.fillText(n.lyric, cx, t0 + 92 * u);
            }
            g.fillStyle = INK;
            g.font = '400 ' + Math.round(34 * u) + 'px ' + FONT_NUM;
            for (let k = 1; k < Math.floor(n.dur); k++) g.fillText('–', mx + pad + (n.start + k + 0.5) * bw, digitY);
            if (!n.rest) tieAnchors[pi].push({ n, x: cx, y: digitY - 24 * u });
          });
          groups.forEach((gr) => {
            if (!gr.notes.some((n) => n.dur < 1)) return;
            const inset = 6 * u;
            const a = gr.notes[0], b = gr.notes[gr.notes.length - 1];
            const x1 = mx + pad + a.start * bw + inset, x2 = mx + pad + (b.start + b.dur) * bw - inset;
            const on = isCur && info.beat >= a.start && info.beat < b.start + b.dur;
            g.fillStyle = on ? ACCENT : INK;
            g.fillRect(x1, digitY + 18 * u, x2 - x1, 2.6 * u);
            gr.notes.forEach((n, i) => {
              if (n.dur > 0.25) return;
              const prev = gr.notes[i - 1], next = gr.notes[i + 1];
              const l = mx + pad + n.start * bw + (prev && prev.dur <= 0.25 ? 0 : inset);
              const r = mx + pad + (n.start + n.dur) * bw - (next && next.dur <= 0.25 ? 0 : inset);
              g.fillRect(l, digitY + 25 * u, r - l, 2.6 * u);
            });
          });
        });
      });
      // 连音线
      g.strokeStyle = INK;
      g.lineWidth = 2.2 * u;
      const rowEnd = x + labelW + row.nums.length * mw;
      tieAnchors.forEach((list, pi) => {
        list.forEach((a, i) => {
          if (!a.n.tie) return;
          const b = list[i + 1];
          const x1 = a.x + 4 * u, x2 = b ? b.x - 4 * u : rowEnd + 10 * u;
          const hgt = Math.min(16 * u, 6 * u + Math.abs(x2 - x1) * 0.06);
          g.beginPath();
          g.moveTo(x1, a.y);
          g.quadraticCurveTo((x1 + x2) / 2, a.y - hgt * 2, x2, a.y);
          g.stroke();
        });
        const first = list[0];
        if (first && this.tieIntoRow(row, pi)) {
          const x1 = x + labelW - 4 * u, x2 = first.x - 4 * u;
          g.beginPath();
          g.moveTo(x1, first.y);
          g.quadraticCurveTo((x1 + x2) / 2, first.y - 14 * u, x2, first.y);
          g.stroke();
        }
      });
    }

    tieIntoRow(row, pi) {
      const prev = row.nums[0] - 1;
      const notes = this.jp.parts[pi].measures[prev];
      if (!notes) return false;
      const lastNote = notes.filter((n) => !n.rest).pop();
      return !!(lastNote && lastNote.tie && notes[notes.length - 1] === lastNote);
    }
  }

  // ---------------- 录制 ----------------
  function pickMime(kind) {
    const list = kind === 'audio'
      ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
      : ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (const m of list) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
    return '';
  }

  class Recorder {
    constructor(engine) {
      this.engine = engine;
      this.active = false;
    }

    static supported() {
      return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
    }

    static micAvailable() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    }

    async openMic(deviceId) {
      this.closeMic();
      const constraints = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
      if (deviceId) constraints.audio.deviceId = { exact: deviceId };
      this.micStream = await navigator.mediaDevices.getUserMedia(constraints);
      const ctx = this.engine.ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      this.micSrc = ctx.createMediaStreamSource(this.micStream);
      this.micGain = ctx.createGain();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.micSrc.connect(this.micGain);
      this.micSrc.connect(this.analyser);
      return this.micStream;
    }

    closeMic() {
      if (this.micStream) this.micStream.getTracks().forEach((t) => t.stop());
      if (this.micSrc) this.micSrc.disconnect();
      if (this.micGain) this.micGain.disconnect();
      this.micStream = this.micSrc = this.micGain = this.analyser = null;
    }

    level() {
      if (!this.analyser) return 0;
      const buf = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
      return peak;
    }

    estimateLatency() {
      const ctx = this.engine.ctx;
      const out = (ctx && (ctx.outputLatency || 0) + (ctx.baseLatency || 0)) || 0.02;
      let inp = 0.012;
      if (this.micStream) {
        const s = this.micStream.getAudioTracks()[0].getSettings();
        if (s && s.latency) inp = s.latency;
      }
      return Math.max(0.05, out + inp);
    }

    async start(opts) {
      const engine = this.engine, ctx = engine.ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      this.opts = opts;
      this.latency = opts.useMic ? opts.latency : 0;
      const dest = ctx.createMediaStreamDestination();
      this.dest = dest;
      this.accDelay = ctx.createDelay(1.5);
      this.accDelay.delayTime.value = this.latency;
      this.accGain = ctx.createGain();
      this.accGain.gain.value = opts.accGain;
      this.melTap = ctx.createGain();
      this.melTap.gain.value = opts.withMelody ? 1 : 0;
      engine.graph.pianoOut.connect(this.accDelay);
      engine.graph.melOut.connect(this.melTap);
      this.melTap.connect(this.accDelay);
      this.accDelay.connect(this.accGain);
      this.accGain.connect(dest);
      if (opts.useMic && this.micGain) {
        this.micGain.gain.value = opts.micGain;
        this.micGain.connect(dest);
      }
      const tracks = dest.stream.getAudioTracks().slice();
      if (opts.kind === 'video') {
        this.canvasStream = opts.canvas.captureStream(30);
        tracks.unshift(...this.canvasStream.getVideoTracks());
      }
      const mime = pickMime(opts.kind);
      const rec = new MediaRecorder(new MediaStream(tracks), mime ? {
        mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 256000,
      } : undefined);
      this.mime = rec.mimeType || mime;
      this.chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
      this.stopped = new Promise((res) => { rec.onstop = res; });
      this.rec = rec;
      this.active = true;
      this.endTimer = null;
      this.startedAt = ctx.currentTime;
      rec.start(1000);
      this.onEnded = () => {
        this.endTimer = setTimeout(() => (opts.onAutoStop ? opts.onAutoStop() : this.stop()), 2200 + this.latency * 1000);
      };
      engine.on('ended', this.onEnded);
      await engine.play(opts.fromIdx, 0, { toIndex: opts.toIdx, countIn: opts.countIn });
    }

    setMelody(on) {
      if (this.melTap) this.melTap.gain.setTargetAtTime(on ? 1 : 0, this.engine.ctx.currentTime, 0.03);
    }

    async stop() {
      if (!this.active) return null;
      this.active = false;
      clearTimeout(this.endTimer);
      const engine = this.engine;
      const ls = engine.listeners.ended || [];
      const i = ls.indexOf(this.onEnded);
      if (i >= 0) ls.splice(i, 1);
      if (engine.playing) engine.stop(true);
      if (this.rec.state !== 'inactive') this.rec.stop();
      await this.stopped;
      try { engine.graph.pianoOut.disconnect(this.accDelay); } catch (e) { /* 已断开 */ }
      try { engine.graph.melOut.disconnect(this.melTap); } catch (e) { /* 已断开 */ }
      this.melTap.disconnect();
      this.accDelay.disconnect();
      this.accGain.disconnect();
      if (this.micGain) { try { this.micGain.disconnect(this.dest); } catch (e) { /* 未连接 */ } }
      if (this.canvasStream) this.canvasStream.getTracks().forEach((t) => t.stop());
      this.canvasStream = null;
      const type = (this.mime || '').split(';')[0] || (this.opts.kind === 'video' ? 'video/webm' : 'audio/webm');
      const blob = new Blob(this.chunks, { type });
      const ext = type.includes('mp4') ? (this.opts.kind === 'video' ? 'mp4' : 'm4a') : 'webm';
      return { blob, ext, seconds: engine.ctx.currentTime - this.startedAt };
    }
  }

  window.ScoreVideo = { Renderer, Recorder, W, H };
})();
