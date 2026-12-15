(function () {
  const S = window.SCORE;
  const engine = new PianoEngine(S);
  const $ = (id) => document.getElementById(id);
  const SEC_COLORS = ['var(--sec1)', 'var(--sec2)', 'var(--sec3)', 'var(--sec4)', 'var(--sec5)', 'var(--sec6)'];
  const KEYS = {
    '-6': { sym: 'E', cn: 'E 大调' }, '-5': { sym: 'F', cn: 'F 大调' }, '-4': { sym: 'F♯', cn: '升F 大调' },
    '-3': { sym: 'G', cn: 'G 大调' }, '-2': { sym: 'A♭', cn: '降A 大调' }, '-1': { sym: 'A', cn: 'A 大调' },
    '0': { sym: 'B♭', cn: '降B 大调' }, '1': { sym: 'B', cn: 'B 大调' }, '2': { sym: 'C', cn: 'C 大调' },
    '3': { sym: 'D♭', cn: '降D 大调' }, '4': { sym: 'D', cn: 'D 大调' }, '5': { sym: 'E♭', cn: '降E 大调' },
  };
  let selectedPass = 1;
  let seeking = false;

  const sectionOf = (num) => S.sections.findIndex((s) => num >= s.from && num <= s.to);
  const fmt = (sec) => {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  };
  const orderLabel = (o) => '第 ' + o.num + ' 小节' + (engine.order.some((x) => x.num === o.num && x.pass !== o.pass) ? '（第' + o.pass + '遍）' : '');

  // ---------- 进度条 ----------
  function buildStrip() {
    const strip = $('strip');
    strip.innerHTML = '';
    const total = engine.order.length;
    let prevSec = -1;
    engine.order.forEach((o) => {
      const d = document.createElement('div');
      const si = sectionOf(o.num);
      d.style.width = (100 / total) + '%';
      d.style.background = SEC_COLORS[si];
      if (si !== prevSec || (o.num === 5)) d.classList.add('sec-start');
      prevSec = si;
      strip.appendChild(d);
    });
    $('seek').max = total - 1;
    $('timeTotal').textContent = fmt(engine.durationSeconds(0, total));
    buildLoopSelects();
    updateLoopMark();
  }

  function buildLoopSelects() {
    const from = $('loopFrom'), to = $('loopTo');
    const fv = from.value, tv = to.value;
    from.innerHTML = ''; to.innerHTML = '';
    engine.order.forEach((o, i) => {
      from.add(new Option(orderLabel(o), i));
      to.add(new Option(orderLabel(o), i));
    });
    from.value = fv && +fv < engine.order.length ? fv : 0;
    to.value = tv && +tv < engine.order.length ? tv : engine.order.length - 1;
  }

  function updateLoopMark() {
    const mark = $('loopMark');
    const total = engine.order.length;
    if (!$('optLoop').checked) { mark.style.display = 'none'; engine.loopRange = null; return; }
    let a = +$('loopFrom').value, b = +$('loopTo').value;
    if (b < a) [a, b] = [b, a];
    engine.loopRange = [a, b];
    mark.style.display = 'block';
    mark.style.left = (a / total * 100) + '%';
    mark.style.width = ((b - a + 1) / total * 100) + '%';
  }

  // ---------- 小节网格 ----------
  function buildGrid() {
    const grid = $('grid');
    grid.innerHTML = '';
    S.sections.forEach((sec) => {
      const wrap = document.createElement('div');
      const label = document.createElement('div');
      label.className = 'sec-label';
      label.textContent = sec.name + '  ' + sec.from + '–' + sec.to;
      const cells = document.createElement('div');
      cells.className = 'sec-cells';
      for (let n = sec.from; n <= sec.to; n++) {
        const b = document.createElement('button');
        b.className = 'cell';
        b.dataset.num = n;
        b.innerHTML = n + (n >= 5 && n <= 38 && engine.settings.repeat ? '<span class="tw">×2</span>' : '');
        b.addEventListener('click', () => jumpToMeasure(n));
        cells.appendChild(b);
      }
      wrap.appendChild(label);
      wrap.appendChild(cells);
      grid.appendChild(wrap);
    });
    refreshGridState();
  }

  function refreshGridState() {
    document.querySelectorAll('.cell').forEach((c) => {
      const n = +c.dataset.num;
      c.classList.toggle('dis', !engine.order.some((o) => o.num === n));
    });
    $('passSeg').style.visibility = engine.settings.repeat ? 'visible' : 'hidden';
  }

  function jumpToMeasure(num) {
    let idx = engine.order.findIndex((o) => o.num === num && o.pass === selectedPass);
    if (idx < 0) idx = engine.order.findIndex((o) => o.num === num);
    if (idx < 0) return;
    seekTo(idx, true);
  }

  // ---------- 位置显示 ----------
  let lastIdx = -1;
  function showPosition(idx, beat) {
    const o = engine.order[idx];
    if (!o) return;
    if (idx !== lastIdx) {
      lastIdx = idx;
      $('nowMeasure').textContent = '第 ' + o.num + ' 小节';
      const twice = engine.order.some((x) => x.num === o.num && x.pass !== o.pass);
      $('nowSub').textContent = S.sections[sectionOf(o.num)].name + (twice ? ' · 第 ' + o.pass + ' 遍' : '');
      if (!seeking) $('seek').value = idx;
      document.querySelectorAll('.cell.cur').forEach((c) => c.classList.remove('cur'));
      const cell = document.querySelector('.cell[data-num="' + o.num + '"]');
      if (cell) cell.classList.add('cur');
      const strip = $('strip').children;
      for (let i = 0; i < strip.length; i++) strip[i].classList.toggle('played', i < idx);
    }
    const b = beat == null ? idx * 4 : beat;
    $('timeCur').textContent = fmt((engine.U(b) - engine.U(0)) * 60 / engine.settings.bpm);
  }

  function seekTo(idx, autoplay, beat) {
    idx = Math.max(0, Math.min(engine.order.length - 1, idx));
    beat = beat || 0;
    const wasPlaying = engine.playing;
    if (wasPlaying) engine.stop(true);
    engine.cursorIndex = idx;
    engine.cursorBeat = beat;
    lastIdx = -1;
    showPosition(idx, idx * 4 + beat);
    placePlayhead(idx * 4 + beat, true);
    if (wasPlaying || autoplay) engine.play(idx, beat);
  }

  // ---------- 乐谱与竖线进度 ----------
  const MAP = window.SCORE_MAP;
  const pageEls = [];
  const playhead = document.createElement('div');
  playhead.className = 'playhead';
  const mhl = document.createElement('div');
  mhl.className = 'mhl';
  const phTip = document.createElement('div');
  phTip.className = 'ph-tip';
  let dragging = false;
  let userScrollUntil = 0;
  let lastSys = -1;

  function buildScore() {
    const view = $('scoreView');
    MAP.pages.forEach((p) => {
      const wrap = document.createElement('div');
      wrap.className = 'score-page';
      const img = document.createElement('img');
      img.src = p.src;
      img.alt = '乐谱';
      img.draggable = false;
      wrap.appendChild(img);
      view.appendChild(wrap);
      pageEls.push(wrap);
    });
    ['wheel', 'touchmove'].forEach((t) => view.addEventListener(t, () => { userScrollUntil = performance.now() + 4000; }, { passive: true }));
    view.addEventListener('pointerdown', onScorePointer);
    if (window.JIANPU && window.JianpuView) {
      JP = JianpuView.create($('jpView'), window.JIANPU, {
        onSeek: (num, beat) => {
          const idx = orderIndexFor(num);
          if (idx >= 0) seekTo(idx, false, beat);
        },
        follow: () => $('optFollow').checked,
        position: () => placePlayhead(currentBeat(), true),
      });
    }
  }

  let JP = null;
  const HINTS = {
    staff: '点击或拖动红色竖线，选择从哪里开始伴奏',
    jianpu: '点击任意音符，从该处开始伴奏；S/T/B 切换显示的声部',
    both: '拖动红色竖线或点击简谱音符，选择从哪里开始',
  };
  function setView(v) {
    $('scorePanes').className = 'score-panes view-' + v;
    $('scoreHint').textContent = HINTS[v];
    document.querySelector('.score-head').classList.toggle('no-jp', v === 'staff');
    document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    if (JP) JP.relayout();
    lastSys = -1;
    placePlayhead(currentBeat(), true);
  }
  function currentBeat() {
    if (engine.playing && engine.ctx) return Math.max(engine.beatAtTime(engine.ctx.currentTime), engine.startBeat);
    return engine.cursorIndex * 4 + (engine.cursorBeat || 0);
  }

  function geometry(num, beat) {
    const m = MAP.measures[num];
    const p = MAP.pages[m.page];
    const inner0 = m.x0 + 12, inner1 = m.x1 - 8;
    const x = inner0 + Math.max(0, Math.min(1, beat / 4)) * (inner1 - inner0);
    return {
      m, page: m.page,
      left: x / MAP.width * 100,
      top: (m.top - 30 - p.y0) / p.h * 100,
      height: (m.bottom - m.top + 60) / p.h * 100,
      hlLeft: m.x0 / MAP.width * 100,
      hlWidth: (m.x1 - m.x0) / MAP.width * 100,
    };
  }

  function placePlayhead(globalBeat, forceScroll) {
    const idx = Math.max(0, Math.min(engine.order.length - 1, Math.floor(globalBeat / 4)));
    const o = engine.order[idx];
    if (!o) return;
    if (JP) JP.highlight(o.num, globalBeat - idx * 4, forceScroll);
    const g = geometry(o.num, globalBeat - idx * 4);
    const wrap = pageEls[g.page];
    if (playhead.parentNode !== wrap) { wrap.appendChild(mhl); wrap.appendChild(playhead); wrap.appendChild(phTip); }
    playhead.style.left = g.left + '%';
    playhead.style.top = g.top + '%';
    playhead.style.height = g.height + '%';
    mhl.style.left = g.hlLeft + '%';
    mhl.style.width = g.hlWidth + '%';
    mhl.style.top = g.top + '%';
    mhl.style.height = g.height + '%';
    if (g.m.sys !== lastSys || forceScroll) {
      lastSys = g.m.sys;
      if ($('optFollow').checked && (forceScroll || performance.now() > userScrollUntil)) scrollToSystem(wrap, g, !forceScroll || !dragging);
    }
  }

  function scrollToSystem(wrap, g, smooth) {
    const view = $('scoreView');
    const sysTop = wrap.offsetTop + g.top / 100 * wrap.offsetHeight;
    const sysH = g.height / 100 * wrap.offsetHeight;
    const visTop = view.scrollTop, visBot = visTop + view.clientHeight;
    if (sysTop < visTop + 4 || sysTop + sysH > visBot - 4) {
      view.scrollTo({ top: Math.max(0, sysTop - view.clientHeight * 0.12), behavior: smooth ? 'smooth' : 'auto' });
    }
  }

  function hitTest(e) {
    for (let pi = 0; pi < pageEls.length; pi++) {
      const r = pageEls[pi].getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) continue;
      const p = MAP.pages[pi];
      const X = (e.clientX - r.left) / r.width * MAP.width;
      const Y = (e.clientY - r.top) / r.height * p.h + p.y0;
      let best = null, bestD = Infinity;
      MAP.systems.filter((s) => s.page === pi).forEach((s) => {
        const d = Y < s.top ? s.top - Y : Y > s.bottom ? Y - s.bottom : 0;
        if (d < bestD) { bestD = d; best = s; }
      });
      if (!best) return null;
      let k = best.xs.findIndex(([a, b]) => X >= a && X < b);
      if (k < 0) k = X < best.xs[0][0] ? 0 : best.xs.length - 1;
      const [x0, x1] = best.xs[k];
      const frac = (X - (x0 + 12)) / ((x1 - 8) - (x0 + 12));
      const beat = Math.max(0, Math.min(3, Math.floor(frac * 4)));
      return { num: best.first + k, beat };
    }
    return null;
  }

  function orderIndexFor(num) {
    const curPass = engine.order[engine.currentMeasureIndex()] ? engine.order[engine.currentMeasureIndex()].pass : 1;
    const prefer = engine.playing ? curPass : selectedPass;
    let idx = engine.order.findIndex((o) => o.num === num && o.pass === prefer);
    if (idx < 0) idx = engine.order.findIndex((o) => o.num === num);
    return idx;
  }

  function onScorePointer(e) {
    if (e.button !== 0) return;
    const hit = hitTest(e);
    if (!hit) return;
    const view = $('scoreView');
    view.setPointerCapture(e.pointerId);
    dragging = true;
    playhead.classList.add('dragging');
    let target = null;
    const update = (ev) => {
      const h = hitTest(ev);
      if (!h) return;
      const idx = orderIndexFor(h.num);
      if (idx < 0) return;
      target = { idx, beat: h.beat };
      placePlayhead(idx * 4 + h.beat, false);
      const o = engine.order[idx];
      const twice = engine.order.some((x) => x.num === o.num && x.pass !== o.pass);
      phTip.textContent = '第 ' + o.num + ' 小节 第 ' + (h.beat + 1) + ' 拍' + (twice ? '（第' + o.pass + '遍）' : '');
      phTip.style.left = playhead.style.left;
      phTip.style.top = playhead.style.top;
      phTip.style.display = 'block';
    };
    update(e);
    const move = (ev) => update(ev);
    const up = () => {
      view.removeEventListener('pointermove', move);
      view.removeEventListener('pointerup', up);
      view.removeEventListener('pointercancel', up);
      dragging = false;
      playhead.classList.remove('dragging');
      phTip.style.display = 'none';
      if (target) seekTo(target.idx, false, target.beat);
    };
    view.addEventListener('pointermove', move);
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
  }

  // ---------- 键盘可视化 ----------
  const KB_LO = 33, KB_HI = 96;
  const keyEls = {};
  function buildKeyboard() {
    const kb = $('keyboard');
    const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);
    const whites = [];
    for (let m = KB_LO; m <= KB_HI; m++) if (!isBlack(m)) whites.push(m);
    const w = 100 / whites.length;
    let wi = 0;
    for (let m = KB_LO; m <= KB_HI; m++) {
      const k = document.createElement('div');
      if (isBlack(m)) {
        k.className = 'key b';
        k.style.left = (wi * w - w * 0.32) + '%';
        k.style.width = (w * 0.64) + '%';
      } else {
        k.className = 'key w' + (m % 12 === 0 ? ' c' : '');
        if (m % 12 === 0) k.dataset.l = 'C' + (m / 12 - 1);
        k.style.left = (wi * w) + '%';
        k.style.width = w + '%';
        wi++;
      }
      kb.appendChild(k);
      keyEls[m] = k;
    }
  }
  const visual = [];
  engine.on('voice', (v) => visual.push(v));
  const lit = {};
  function frame() {
    if (engine.ctx) {
      const now = engine.ctx.currentTime;
      const active = {};
      for (let i = visual.length - 1; i >= 0; i--) {
        const v = visual[i];
        const visOff = Math.min(v.off, v.on + 0.9);
        if (now >= v.on && now < visOff) active[v.midi] = true;
        if (now > v.off + 0.1) visual.splice(i, 1);
      }
      for (const m in keyEls) {
        const on = !!active[m] && engine.playing;
        if (lit[m] !== on) { keyEls[m].classList.toggle('on', on); lit[m] = on; }
      }
      if (engine.playing) {
        const beat = engine.beatAtTime(now);
        const idx = Math.max(0, Math.min(engine.order.length - 1, Math.floor(Math.max(beat, engine.startBeat) / 4)));
        const b = Math.max(beat, engine.startBeat);
        showPosition(idx, b);
        if (!dragging) placePlayhead(Math.min(b, engine.order.length * 4 - 0.01), false);
      }
    }
    requestAnimationFrame(frame);
  }

  // ---------- 播放控制 ----------
  function setPlayIcon(p) { $('btnPlay').textContent = p ? '❚❚' : '▶'; }
  engine.on('state', setPlayIcon);
  engine.on('ended', () => { lastIdx = -1; showPosition(0); placePlayhead(0, true); setPlayIcon(false); });
  engine.on('rebuilt', () => {
    buildStrip(); buildGrid(); lastIdx = -1;
    engine.cursorBeat = 0;
    showPosition(engine.cursorIndex);
    placePlayhead(engine.cursorIndex * 4, true);
  });

  function togglePlay() {
    if (engine.playing) {
      engine.stop();
      lastIdx = -1;
      const b = engine.cursorIndex * 4 + (engine.cursorBeat || 0);
      showPosition(engine.cursorIndex, b);
      placePlayhead(b, false);
    } else engine.play();
  }

  function bindControls() {
    $('btnPlay').onclick = togglePlay;
    $('btnStop').onclick = () => {
      const start = engine.loopRange ? engine.loopRange[0] : 0;
      if (engine.playing) engine.stop(true);
      engine.cursorIndex = start; engine.cursorBeat = 0; lastIdx = -1; showPosition(start); placePlayhead(start * 4, true);
    };
    $('btnHome').onclick = () => seekTo(0);
    $('btnPrev').onclick = () => seekTo(engine.currentMeasureIndex() - 1);
    $('btnNext').onclick = () => seekTo(engine.currentMeasureIndex() + 1);

    const seek = $('seek'), tip = $('seekTip');
    const moveTip = () => {
      const o = engine.order[+seek.value];
      tip.textContent = orderLabel(o) + ' · ' + S.sections[sectionOf(o.num)].name;
      tip.style.left = ((+seek.value + 0.5) / engine.order.length * 100) + '%';
    };
    seek.addEventListener('input', () => { seeking = true; tip.style.display = 'block'; moveTip(); });
    seek.addEventListener('change', () => { seeking = false; tip.style.display = 'none'; seekTo(+seek.value); });
    seek.addEventListener('pointerleave', () => { if (!seeking) tip.style.display = 'none'; });

    const setBpm = (v) => {
      v = Math.max(40, Math.min(180, Math.round(v)));
      engine.setSetting('bpm', v);
      $('bpm').value = v;
      $('bpmVal').textContent = v;
      $('bpmPct').textContent = '原速 ' + Math.round(v / S.baseBpm * 100) + '%';
      document.querySelectorAll('#bpmChips button').forEach((b) => b.classList.toggle('on', +b.dataset.bpm === v));
      $('timeTotal').textContent = fmt(engine.durationSeconds(0, engine.order.length));
      if (!engine.playing) showPosition(engine.cursorIndex);
      if (JP) JP.setMeta(KEYS[engine.settings.transpose].sym, v);
    };
    $('bpm').addEventListener('input', (e) => setBpm(+e.target.value));
    $('bpmMinus').onclick = () => setBpm(engine.settings.bpm - 5);
    $('bpmPlus').onclick = () => setBpm(engine.settings.bpm + 5);
    document.querySelectorAll('#bpmChips button').forEach((b) => (b.onclick = () => setBpm(+b.dataset.bpm)));
    setBpm(S.baseBpm);

    const chips = $('keyChips');
    for (let k = -6; k <= 5; k++) {
      const b = document.createElement('button');
      b.dataset.key = k;
      b.textContent = KEYS[k].sym;
      if (k === 0) { b.classList.add('orig'); b.title = '原调'; }
      b.onclick = () => setKey(k);
      chips.appendChild(b);
    }
    const setKey = (k) => {
      k = Math.max(-6, Math.min(5, Math.round(k)));
      engine.setSetting('transpose', k);
      $('key').value = k;
      $('keyVal').textContent = KEYS[k].sym;
      $('keyCn').textContent = KEYS[k].cn + (k === 0 ? '（原调）' : '');
      $('keyPct').textContent = k === 0 ? '与原谱相同' : '比原调（降B）' + (k > 0 ? '高 ' : '低 ') + Math.abs(k) + ' 个半音';
      document.querySelectorAll('#keyChips button').forEach((b) => b.classList.toggle('on', +b.dataset.key === k));
      if (JP) JP.setMeta(KEYS[k].sym, engine.settings.bpm);
      $('expPdf').href = 'jianpu-print.html?key=' + encodeURIComponent(KEYS[k].sym);
    };
    $('key').addEventListener('input', (e) => setKey(+e.target.value));
    $('keyMinus').onclick = () => setKey(engine.settings.transpose - 1);
    $('keyPlus').onclick = () => setKey(engine.settings.transpose + 1);
    setKey(engine.settings.transpose);

    $('optRepeat').onchange = (e) => engine.setSetting('repeat', e.target.checked);
    $('optPedal').onchange = (e) => engine.setSetting('pedal', e.target.checked);
    $('optHuman').onchange = (e) => engine.setSetting('humanize', e.target.checked);
    $('optCount').onchange = (e) => engine.setSetting('countIn', e.target.checked);
    const pct = (x) => Math.round(x * 100) + '%';
    const syncMixRows = () => {
      document.querySelectorAll('.mix-row').forEach((r) => r.classList.toggle('off', !r.querySelector('input[type=checkbox]').checked));
      updateMelodyHint();
    };
    const applyPiano = () => engine.setSetting('pianoVol', $('mixPianoOn').checked ? +$('mixPiano').value : 0);
    $('mixPianoOn').onchange = () => { applyPiano(); syncMixRows(); };
    $('mixPiano').oninput = (e) => { $('mixPianoVal').textContent = pct(+e.target.value); applyPiano(); };
    document.querySelectorAll('.optVoice').forEach((c) => (c.onchange = () => {
      engine.setSetting('voices', Array.from(document.querySelectorAll('.optVoice:checked')).map((x) => x.value));
      syncMixRows();
    }));
    document.querySelectorAll('.mixVoice').forEach((s) => (s.oninput = () => {
      const k = s.dataset.part;
      document.querySelector('.mix-row b[data-val="' + k + '"]').textContent = pct(+s.value);
      engine.setSetting('voiceVol', Object.assign({}, engine.settings.voiceVol, { [k]: +s.value }));
    }));
    syncMixRows();
    document.querySelectorAll('#partSeg button').forEach((b) => (b.onclick = () => {
      b.classList.toggle('on');
      const keys = Array.from(document.querySelectorAll('#partSeg button.on')).map((x) => x.dataset.part);
      if (!keys.length) { b.classList.add('on'); return; }
      if (JP) JP.setParts(keys);
    }));
    document.querySelectorAll('#viewSeg button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
    $('optReverb').oninput = (e) => engine.setSetting('reverb', +e.target.value);
    $('optVolume').oninput = (e) => engine.setSetting('volume', +e.target.value);

    document.querySelectorAll('#passSeg button').forEach((b) => (b.onclick = () => {
      selectedPass = +b.dataset.pass;
      document.querySelectorAll('#passSeg button').forEach((x) => x.classList.toggle('on', x === b));
    }));

    $('optLoop').onchange = updateLoopMark;
    $('loopFrom').onchange = () => { updateLoopMark(); if ($('optLoop').checked) seekTo(engine.loopRange[0]); };
    $('loopTo').onchange = updateLoopMark;

    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); seekTo(engine.currentMeasureIndex() - 1); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); seekTo(engine.currentMeasureIndex() + 1); }
    });

    $('expWav').onclick = () => doExport('wav');
    $('expMp3').onclick = () => doExport('mp3');
    $('expMidi').onclick = () => doExport('midi');
  }

  // ---------- 导出 ----------
  function exportRange(group) {
    const mode = document.querySelector('input[name="' + (group || 'range') + '"]:checked').value;
    const last = engine.order.length - 1;
    if (mode === 'from') return [engine.currentMeasureIndex(), last];
    if (mode === 'loop') {
      let a = +$('loopFrom').value, b = +$('loopTo').value;
      if (b < a) [a, b] = [b, a];
      return [a, b];
    }
    return [0, last];
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  let exporting = false;
  async function doExport(kind) {
    if (exporting) return;
    const [a, b] = exportRange();
    const oa = engine.order[a], ob = engine.order[b];
    const suffix = (a === 0 && b === engine.order.length - 1 ? '全曲' : '第' + oa.num + '-' + ob.num + '小节') + '_' + KEYS[engine.settings.transpose].cn.replace(' ', '') + '_' + engine.settings.bpm + 'bpm';
    const base = '祂名叫耶稣_钢琴伴奏_' + suffix;
    const status = $('expStatus');
    if (kind === 'midi') {
      download(new Blob([engine.toMidi(a, b)], { type: 'audio/midi' }), base + '.mid');
      status.textContent = '已导出 ' + base + '.mid';
      return;
    }
    exporting = true;
    document.querySelectorAll('.export-btns .btn').forEach((x) => (x.disabled = true));
    status.innerHTML = '<span id="expText">正在渲染钢琴音频…</span><div class="bar"><div id="expBar"></div></div>';
    const bar = $('expBar');
    const setP = (p, text) => { bar.style.width = Math.round(p * 100) + '%'; if (text) $('expText').textContent = text; };
    try {
      const buffer = await engine.render(a, b, (p) => setP(p));
      let blob;
      if (kind === 'wav') {
        setP(0.85, '正在生成 WAV 文件…');
        await new Promise((r) => setTimeout(r, 30));
        blob = encodeWav(buffer);
      } else {
        setP(0.62, '正在编码 MP3…');
        blob = await encodeMp3(buffer, (p) => setP(0.62 + p * 0.36));
      }
      setP(1, '');
      download(blob, base + '.' + kind);
      status.textContent = '已导出 ' + base + '.' + kind + '（' + fmt(buffer.duration) + '，' + (blob.size / 1048576).toFixed(1) + ' MB）';
    } catch (err) {
      console.error(err);
      status.textContent = '导出失败：' + err.message;
    } finally {
      exporting = false;
      document.querySelectorAll('.export-btns .btn').forEach((x) => (x.disabled = false));
    }
  }

  // ---------- 录制视频 / 演唱 ----------
  const renderer = window.ScoreVideo ? new ScoreVideo.Renderer(MAP, window.JIANPU) : null;
  const recorder = window.ScoreVideo ? new ScoreVideo.Recorder(engine) : null;
  const recCanvas = $('recCanvas');
  const recG = recCanvas.getContext('2d');
  let recView = 'jianpu', recKind = 'video';
  let latencyTouched = false;
  let recRange = null;
  let lastPreview = 0;

  function frameInfo(b, countdown) {
    const total = engine.order.length;
    const idx = Math.max(0, Math.min(total - 1, Math.floor(b / 4)));
    const o = engine.order[idx];
    const twice = engine.order.some((x) => x.num === o.num && x.pass !== o.pass);
    const [ra, rb] = recRange || [0, total - 1];
    return {
      mode: recView, num: o.num, beat: Math.max(0, b - idx * 4), countdown,
      sub: S.sections[sectionOf(o.num)].name + (twice ? ' · 第' + o.pass + '遍' : ''),
      keyName: KEYS[engine.settings.transpose].sym, bpm: engine.settings.bpm,
      progress: Math.max(0, Math.min(1, (b - ra * 4) / ((rb + 1 - ra) * 4))),
    };
  }

  function drawPreview(now) {
    if (!renderer) return;
    const recording = recorder.active;
    if (!recording && now - lastPreview < 120) return;
    lastPreview = now;
    let b, countdown = 0;
    if (engine.playing && engine.ctx) {
      const t = engine.ctx.currentTime - (recording ? recorder.latency : 0);
      const raw = engine.beatAtTime(t);
      if (raw < engine.startBeat) countdown = Math.min(4, Math.ceil(engine.startBeat - raw - 1e-6));
      b = Math.max(raw, engine.startBeat);
    } else if (recording && recorder.lastBeat != null) b = recorder.lastBeat;
    else b = engine.cursorIndex * 4 + (engine.cursorBeat || 0);
    if (recording) recorder.lastBeat = b;
    renderer.draw(recG, frameInfo(Math.min(b, engine.order.length * 4 - 0.01), countdown));
  }

  function setRecStatus(t) { $('recStatus').textContent = t; }

  function updateMelodyHint() {
    const el = $('recMelodyHint');
    if (!el) return;
    const on = engine.settings.voices || [];
    if (!on.length) el.textContent = '目前没有勾选弹奏旋律（在上方“弹奏主旋律”里选择 S / T / B）。';
    else if ($('recMelody').checked) el.textContent = '视频里会包含 ' + on.join(' / ') + ' 旋律。';
    else el.textContent = on.join(' / ') + ' 旋律只在耳机里给你提示，不会录进视频。';
  }

  async function openMic(deviceId) {
    if (!ScoreVideo.Recorder.micAvailable()) throw new Error('当前浏览器不允许网页使用麦克风');
    if (!engine.ctx) throw new Error('音色还在加载，请稍候');
    const stream = await recorder.openMic(deviceId);
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    const sel = $('micSelect');
    const curId = stream.getAudioTracks()[0].getSettings().deviceId;
    sel.innerHTML = '';
    devs.forEach((d, i) => {
      const op = document.createElement('option');
      op.value = d.deviceId;
      op.textContent = d.label || '麦克风 ' + (i + 1);
      if (d.deviceId === curId) op.selected = true;
      sel.appendChild(op);
    });
    if (!latencyTouched) {
      const ms = Math.round(recorder.estimateLatency() * 1000 / 5) * 5;
      $('recLatency').value = ms;
      $('recLatencyVal').textContent = ms + ' ms';
    }
  }

  function micError(err) {
    console.error(err);
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      setRecStatus('麦克风被拒绝：请在浏览器弹窗中选择“允许”。如果没有弹窗，请到 Safari「设置 → 网站 → 麦克风」中允许，然后重试。');
    } else if (name === 'NotFoundError') {
      setRecStatus('没有找到麦克风设备。');
    } else setRecStatus('无法打开麦克风：' + (err && err.message ? err.message : err));
  }

  async function startRecording() {
    if (!recorder || recorder.active) return;
    if (!engine.ctx) { setRecStatus('音色还在加载，请稍候'); return; }
    if (!ScoreVideo.Recorder.supported()) { setRecStatus('当前浏览器不支持录制，请使用最新版 Safari 或 Chrome。'); return; }
    const useMic = $('recMic').checked;
    if (useMic && !recorder.micStream) {
      setRecStatus('正在打开麦克风…');
      try { await openMic($('micSelect').value || undefined); } catch (err) { micError(err); return; }
    }
    recRange = exportRange('recRange');
    if (engine.playing) engine.stop(true);
    await renderer.ready();
    const [a, b] = recRange;
    try {
      await recorder.start({
        kind: recKind, canvas: recCanvas, fromIdx: a, toIdx: b, useMic,
        micGain: +$('recMicGain').value, accGain: +$('recAccGain').value,
        latency: +$('recLatency').value / 1000, countIn: $('recCount').checked,
        withMelody: $('recMelody').checked,
        onAutoStop: () => finishRecording(),
      });
    } catch (err) {
      console.error(err);
      setRecStatus('录制失败：' + err.message);
      return;
    }
    $('recStart').disabled = true;
    $('recStart').classList.add('on');
    $('recStart').textContent = '● 录制中';
    $('recStop').disabled = false;
    const oa = engine.order[a], ob = engine.order[b];
    setRecStatus('正在录制第 ' + oa.num + '–' + ob.num + ' 小节，约 ' + fmt(engine.durationSeconds(a, b + 1)) + '，结束后自动保存。');
  }

  let finishing = false;
  async function finishRecording() {
    if (finishing || !recorder.active) return;
    finishing = true;
    setRecStatus('正在保存…');
    try {
      const res = await recorder.stop();
      const [a, b] = recRange;
      const oa = engine.order[a], ob = engine.order[b];
      const range = a === 0 && b === engine.order.length - 1 ? '全曲' : '第' + oa.num + '-' + ob.num + '小节';
      const name = '祂名叫耶稣_' + (recKind === 'video' ? (recView === 'jianpu' ? '简谱总谱' : '五线谱') + '视频_' : '') +
        ($('recMic').checked ? '演唱' : '伴奏') +
        ($('recMelody').checked && engine.settings.voices.length ? '_含' + engine.settings.voices.join('') + '旋律' : '') + '_' + range + '_' + KEYS[engine.settings.transpose].cn.replace(' ', '') +
        '_' + engine.settings.bpm + 'bpm.' + res.ext;
      download(res.blob, name);
      setRecStatus('已保存 ' + name + '（' + fmt(res.seconds) + '，' + (res.blob.size / 1048576).toFixed(1) + ' MB）');
    } catch (err) {
      console.error(err);
      setRecStatus('保存失败：' + err.message);
    } finally {
      finishing = false;
      recorder.lastBeat = null;
      recRange = null;
      $('recStart').disabled = false;
      $('recStart').classList.remove('on');
      $('recStart').textContent = '● 开始录制';
      $('recStop').disabled = true;
      lastIdx = -1;
      showPosition(engine.cursorIndex);
      placePlayhead(engine.cursorIndex * 4 + (engine.cursorBeat || 0), true);
    }
  }

  function bindRecorder() {
    if (!recorder) return;
    $('recSupport').textContent = ScoreVideo.Recorder.supported() ? '' : '当前浏览器不支持录制';
    document.querySelectorAll('#recView button').forEach((b) => (b.onclick = () => {
      if (recorder.active) return;
      recView = b.dataset.v;
      document.querySelectorAll('#recView button').forEach((x) => x.classList.toggle('on', x === b));
      lastPreview = 0;
    }));
    document.querySelectorAll('#recKind button').forEach((b) => (b.onclick = () => {
      if (recorder.active) return;
      recKind = b.dataset.k;
      document.querySelectorAll('#recKind button').forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('recMic').onchange = (e) => {
      $('micBox').classList.toggle('off', !e.target.checked);
      if (!e.target.checked) recorder.closeMic();
    };
    $('micTest').onclick = async () => {
      try { await openMic($('micSelect').value || undefined); setRecStatus('麦克风已打开，对着它唱几句，看上方音量条是否跳动。'); } catch (err) { micError(err); }
    };
    $('micSelect').onchange = async () => {
      try { await openMic($('micSelect').value || undefined); } catch (err) { micError(err); }
    };
    const bindSlider = (id, fmtv) => {
      const s = $(id), v = $(id + 'Val');
      s.addEventListener('input', () => {
        v.textContent = fmtv(+s.value);
        if (!recorder.active) return;
        if (id === 'recMicGain' && recorder.micGain) recorder.micGain.gain.value = +s.value;
        if (id === 'recAccGain' && recorder.accGain) recorder.accGain.gain.value = +s.value;
      });
    };
    bindSlider('recMicGain', (x) => x.toFixed(1) + '×');
    bindSlider('recAccGain', (x) => x.toFixed(1) + '×');
    bindSlider('recLatency', (x) => x + ' ms');
    $('recLatency').addEventListener('input', () => { latencyTouched = true; });
    $('recMelody').onchange = (e) => { recorder.setMelody(e.target.checked); updateMelodyHint(); };
    $('recStart').onclick = startRecording;
    $('recStop').onclick = finishRecording;
    engine.on('state', (p) => {
      if (!p && recorder.active) setTimeout(() => { if (recorder.active && !recorder.endTimer) finishRecording(); }, 0);
    });
    const meterLoop = () => {
      $('micMeter').style.width = Math.min(100, recorder.level() * 140) + '%';
      drawPreview(performance.now());
      requestAnimationFrame(meterLoop);
    };
    requestAnimationFrame(meterLoop);
  }

  // ---------- 启动 ----------
  buildKeyboard();
  buildScore();
  buildStrip();
  buildGrid();
  bindControls();
  bindRecorder();
  showPosition(0);
  placePlayhead(0, false);
  engine.init((p) => ($('loadBar').style.width = Math.round(p * 100) + '%'))
    .then(() => { $('loading').style.display = 'none'; })
    .catch((err) => { console.error(err); document.querySelector('.loading-title').textContent = '加载失败：' + err.message; });
  requestAnimationFrame(frame);
  window.__engine = engine;
})();
