(function () {
  const PER_ROW = 4;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const pct = (beats) => (beats / 4 * 100) + '%';

  function create(container, data, hooks) {
    let visible = data.parts.map((p) => p.key);
    let measureEls = {};
    let pianoBoxes = [];
    let tieSeqs = [];
    let keyEl, bpmEl, sheet;
    let meta = { key: 'B♭', bpm: 120 };
    let cur = { num: null, cells: [] };
    let lastRow = null;
    let userScrollUntil = 0;

    function noteCell(n, num, partKey) {
      const c = el('span', 'jn' + (n.rest ? ' rest' : ''));
      c.dataset.num = num;
      c.dataset.start = n.start;
      c.style.left = pct(n.start);
      c.style.width = pct(n.dur < 1 ? n.dur : 1);
      const d = el('span', 'jd');
      const g = el('span', 'jdg');
      if (n.oct > 0) {
        const hi = el('span', 'hi');
        for (let k = 0; k < n.oct; k++) hi.appendChild(el('i', 'dot'));
        g.appendChild(hi);
      }
      if (n.acc) g.appendChild(el('span', 'acc', n.acc > 0 ? '#' : '♭'));
      g.appendChild(document.createTextNode(String(n.deg)));
      if (n.dur === 1.5 || n.dur === 0.75) g.appendChild(el('span', 'aug', '·'));
      d.appendChild(g);
      c.appendChild(d);
      const lines = n.dur < 1 ? (n.dur <= 0.25 ? 2 : 1) : 0;
      c.dataset.lines = lines;
      if (n.oct < 0) {
        const lo = el('span', 'lo l' + lines);
        for (let k = 0; k < -n.oct; k++) lo.appendChild(el('i', 'dot'));
        c.appendChild(lo);
      }
      if (n.lyric) c.appendChild(el('span', 'jl', n.lyric));
      c.title = partKey + ' · 第 ' + num + ' 小节 第 ' + (Math.floor(n.start) + 1) + ' 拍';
      c._note = n;
      return c;
    }

    function buildPart(part, num, seq) {
      const notes = part.measures[num] || [{ deg: 0, dur: 4, start: 0, rest: true, oct: 0 }];
      const row = el('div', 'jpart p-' + part.key + (part.lyrics ? ' has-lyr' : ''));
      const cells = [];
      let group = null;
      notes.forEach((n) => {
        const c = noteCell(n, num, part.key);
        row.appendChild(c);
        cells.push(c);
        c._dashes = [];
        for (let k = 1; k < Math.floor(n.dur); k++) {
          const dash = el('span', 'jn dash');
          dash.dataset.num = num;
          dash.dataset.start = n.start + k;
          dash.style.left = pct(n.start + k);
          dash.style.width = pct(1);
          dash.appendChild(el('span', 'jd', '–'));
          row.appendChild(dash);
          c._dashes.push(dash);
        }
        if (!n.rest) seq.push(c);
        const beat = Math.floor(n.start + 1e-6);
        if (n.dur < 1 && group && group.beat === beat && group.open) group.cells.push(c);
        else {
          group = { beat, cells: [c], open: n.dur < 1 };
          (row._groups = row._groups || []).push(group);
        }
        if (n.start + n.dur >= beat + 1 - 1e-6) group.open = false;
      });
      (row._groups || []).forEach((g) => {
        const cs = g.cells;
        if (!cs.some((c) => +c.dataset.lines > 0)) return;
        cs.forEach((c, k) => {
          const l1 = el('span', 'ul u1');
          if (k === 0) l1.classList.add('first');
          if (k === cs.length - 1) l1.classList.add('last');
          c.appendChild(l1);
          if (+c.dataset.lines > 1) {
            const l2 = el('span', 'ul u2');
            if (!(k > 0 && +cs[k - 1].dataset.lines > 1)) l2.classList.add('first');
            if (!(k < cs.length - 1 && +cs[k + 1].dataset.lines > 1)) l2.classList.add('last');
            c.appendChild(l2);
          }
        });
      });
      row._notes = notes;
      row._cells = cells;
      return row;
    }

    function buildMeasure(num, parts) {
      const m = el('div', 'jm');
      m.dataset.num = num;
      m.appendChild(el('span', 'jm-num', String(num)));
      if (data.corrections[num]) {
        m.classList.add('fixed');
        m.title = '已修改：' + data.corrections[num];
        m.appendChild(el('span', 'jm-fix', '改'));
      }
      m._parts = parts.map((p, i) => {
        const r = buildPart(p, num, tieSeqs[i]);
        m.appendChild(r);
        return r;
      });
      measureEls[num] = m;
      return m;
    }

    function pianoBox(range, label) {
      const b = el('div', 'jp-piano');
      b.appendChild(el('span', 'jp-piano-tag', '钢琴'));
      b.appendChild(el('span', null, label));
      b.dataset.num = range[0];
      b._range = range;
      pianoBoxes.push(b);
      return b;
    }

    function render() {
      container.innerHTML = '';
      measureEls = {};
      pianoBoxes = [];
      cur = { num: null, cells: [] };
      lastRow = null;
      const parts = data.parts.filter((p) => visible.includes(p.key));
      tieSeqs = parts.map(() => []);

      sheet = el('div', 'jp-sheet' + (parts.length > 1 ? ' multi' : ''));
      const head = el('div', 'jp-head');
      head.appendChild(el('div', 'jp-title', '祂名叫耶稣'));
      const m = el('div', 'jp-meta');
      keyEl = el('b', null, '1=' + meta.key);
      bpmEl = el('span', null, '♩=' + meta.bpm);
      m.appendChild(keyEl);
      m.appendChild(el('span', null, '4/4'));
      m.appendChild(bpmEl);
      m.appendChild(el('span', 'jp-voice', parts.length === data.parts.length ? '合唱总谱（不含钢琴）' : parts.map((p) => p.key).join(' ') + ' 声部'));
      head.appendChild(m);
      sheet.appendChild(head);

      data.sections.forEach((s) => {
        const sec = el('div', 'jp-sec');
        const title = el('div', 'jp-sec-title', s.name);
        if (s.note) title.appendChild(el('span', 'jp-sec-note', s.note));
        sec.appendChild(title);
        if (s.piano) sec.appendChild(pianoBox(s.piano, s.label));
        if (s.from) {
          const per = (hooks.perRow && hooks.perRow(s)) || PER_ROW;
          for (let a = s.from; a <= s.to; a += per) {
            const row = el('div', 'jp-row');
            if (parts.length > 1) {
              const lab = el('div', 'jp-labels');
              parts.forEach((p) => lab.appendChild(el('span', 'jlab p-' + p.key + (p.lyrics ? ' has-lyr' : ''), p.key)));
              row.appendChild(lab);
            }
            const ms = el('div', 'jp-ms');
            for (let n = a; n < Math.min(a + per, s.to + 1); n++) {
              const jm = buildMeasure(n, parts);
              if (per !== PER_ROW) jm.style.flexBasis = (100 / per) + '%';
              ms.appendChild(jm);
            }
            row.appendChild(ms);
            sec.appendChild(row);
          }
        }
        if (s.after) sec.appendChild(pianoBox(s.after.piano, s.after.label));
        sheet.appendChild(sec);
      });
      const last = measureEls[Math.max(...Object.keys(measureEls).map(Number))];
      if (last) last.classList.add('final');

      const notes = el('div', 'jp-notes');
      notes.appendChild(el('div', 'jp-notes-title', '与原简谱相比的修改'));
      const ul = el('ul');
      Object.keys(data.corrections).forEach((k) => ul.appendChild(el('li', null, '第 ' + k + ' 小节 ' + data.corrections[k])));
      if (data.tieNote) ul.appendChild(el('li', null, data.tieNote));
      ul.appendChild(el('li', null, 'T、B 声部按五线谱 TB 谱表记写（实际音高，低音点表示低八度）'));
      notes.appendChild(ul);
      sheet.appendChild(notes);

      container.appendChild(sheet);
      ro.disconnect();
      ro.observe(sheet);
      drawTies();
    }

    function drawTies() {
      if (!sheet || !container.offsetParent) return;
      const rows = new Map();
      const arc = (x1, x2, y) => {
        const h = Math.min(8, 3 + Math.abs(x2 - x1) * 0.07);
        return '<path d="M' + x1.toFixed(1) + ' ' + y.toFixed(1) + ' Q' + ((x1 + x2) / 2).toFixed(1) + ' ' + (y - h * 2).toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y.toFixed(1) + '"/>';
      };
      const add = (row, s) => rows.set(row, (rows.get(row) || '') + s);
      tieSeqs.forEach((seq) => seq.forEach((c, i) => {
        const nx = seq[i + 1];
        if (!c._note.tie || !nx) return;
        const rowA = c.closest('.jp-row'), rowB = nx.closest('.jp-row');
        const ra = rowA.getBoundingClientRect(), rb = rowB.getBoundingClientRect();
        const a = c.querySelector('.jdg').getBoundingClientRect();
        const b = nx.querySelector('.jdg').getBoundingClientRect();
        const ax = a.left + a.width / 2 - ra.left, ay = a.top - ra.top - rowA.clientTop + 2;
        const bx = b.left + b.width / 2 - rb.left, by = b.top - rb.top - rowB.clientTop + 2;
        if (rowA === rowB) add(rowA, arc(ax + 2, bx - 2, ay));
        else {
          add(rowA, arc(ax + 2, ra.width + 4, ay));
          add(rowB, arc(rowB.querySelector('.jp-ms').offsetLeft - 4, bx - 2, by));
        }
      }));
      sheet.querySelectorAll('.jp-row').forEach((row) => {
        let s = row.querySelector(':scope > svg.jp-ties');
        if (!s) {
          s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          s.setAttribute('class', 'jp-ties');
          row.appendChild(s);
        }
        s.setAttribute('width', row.offsetWidth);
        s.setAttribute('height', row.offsetHeight);
        s.innerHTML = rows.get(row) || '';
      });
    }
    const ro = new ResizeObserver(() => drawTies());

    container.addEventListener('click', (e) => {
      const t = e.target.closest('.jn, .jm, .jp-piano');
      if (!t) return;
      hooks.onSeek(+t.dataset.num, t.classList.contains('jn') ? +t.dataset.start : 0);
    });
    ['wheel', 'touchmove'].forEach((t) => container.addEventListener(t, () => { userScrollUntil = performance.now() + 4000; }, { passive: true }));

    function highlight(num, beat, force) {
      const m = measureEls[num];
      let cells = [];
      if (m) {
        m._parts.forEach((r) => {
          const i = r._notes.findIndex((n) => beat >= n.start - 1e-6 && beat < n.start + n.dur - 1e-6);
          if (i >= 0) cells.push(r._cells[i], ...r._cells[i]._dashes);
        });
      }
      if (num !== cur.num) {
        container.querySelectorAll('.jm.cur, .jp-piano.cur').forEach((x) => x.classList.remove('cur'));
        if (m) m.classList.add('cur');
        pianoBoxes.forEach((b) => b.classList.toggle('cur', num >= b._range[0] && num <= b._range[1]));
      }
      const same = cells.length === cur.cells.length && cells.every((c, i) => c === cur.cells[i]);
      if (!same) {
        cur.cells.forEach((c) => c.classList.remove('on'));
        cells.forEach((c) => c.classList.add('on'));
      }
      cur = { num, cells };
      const target = m ? m.closest('.jp-row') : pianoBoxes.find((b) => num >= b._range[0] && num <= b._range[1]);
      if (target && (target !== lastRow || force)) {
        lastRow = target;
        if (hooks.follow() && (force || performance.now() > userScrollUntil)) scrollInto(target, !force);
      }
    }

    function scrollInto(t, smooth) {
      if (!container.offsetParent) return;
      const top = t.offsetTop, h = t.offsetHeight;
      const vt = container.scrollTop, vb = vt + container.clientHeight;
      if (top < vt + 4 || top + h > vb - 4) {
        container.scrollTo({ top: Math.max(0, top - container.clientHeight * 0.2), behavior: smooth ? 'smooth' : 'auto' });
      }
    }

    render();
    return {
      highlight,
      setMeta(keyName, bpm) {
        meta = { key: keyName, bpm };
        if (keyEl) keyEl.textContent = '1=' + keyName;
        if (bpmEl) bpmEl.textContent = '♩=' + bpm;
      },
      setParts(keys) {
        visible = keys.length ? keys : [data.parts[0].key];
        const c = cur;
        render();
        if (c.num != null && hooks.position) hooks.position();
      },
      relayout() { drawTies(); lastRow = null; },
    };
  }

  window.JianpuView = { create };
})();
