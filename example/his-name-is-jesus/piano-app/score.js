// 《祂名叫耶稣 His Name Is Jesus》钢琴声部（依据谱面逐小节转写）
// 降B大调 4/4 ♩=120。每小节 rh / lh 为事件列表：t=拍内起点，d=时值（拍），n=音高。
(function () {
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midi(name) {
    const m = /^([A-G])(#|b)?(\d)$/.exec(name);
    if (!m) throw new Error('bad note ' + name);
    return (parseInt(m[3], 10) + 1) * 12 + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  const ns = (s) => s.split(' ').map(midi);
  const ev = (t, d, notes, role, extra) => Object.assign({ t, d, n: ns(notes), role: role || 'chord' }, extra || {});
  const grace = (notes) => ({ grace: ns(notes) });

  // ---------- 右手音型 ----------
  // 前奏型：倚音 + 和弦/内声持续音 + 八分交替
  function rhIntro(g, chordA, chordB, low) {
    return [
      ev(0, 1, chordA + ' ' + low, 'chord', g ? grace(g) : null),
      ev(1, 1.5, chordB + ' ' + low),
      ev(2.5, 0.5, low, 'pulse'),
      ev(3, 0.5, chordB),
      ev(3.5, 0.5, low, 'pulse'),
    ];
  }
  // 三度下行 + 内声八分交替
  function rhThirds(chords, low) {
    const out = [];
    chords.forEach((c, i) => {
      out.push(ev(i, 0.5, c));
      out.push(ev(i + 0.5, 0.5, low, 'pulse'));
    });
    return out;
  }
  // 柱式和弦 + 倚音进入 B♭ 和弦（tie 为延到下一小节的拍数）
  function rhCadence(first, tie, withGrace) {
    return [
      ev(0, 1, first),
      ev(1, 1, first),
      ev(2, 0.5, 'Eb4 G4 Bb4'),
      ev(2.5, 1, 'Eb4 G4 Bb4'),
      ev(3.5, 0.5 + tie, 'D4 F4 Bb4', 'chord', withGrace ? grace('C4 C#4') : null),
    ];
  }
  // 副歌：四分休止 + 六度八分进行
  function rhSixths(seq) {
    const s = seq.map((x) => x);
    return [
      ev(1, 0.5, s[0], 'sixth'),
      ev(1.5, 0.5, s[1], 'sixth'),
      ev(2, 0.5, s[2], 'sixth'),
      ev(2.5, 0.5, s[3], 'sixth'),
      ev(3, 1, s[4], 'sixth'),
    ];
  }
  const SIX_A = ['G3 Eb4', 'A3 F4', 'Bb3 G4', 'A3 F4', 'G3 Eb4'];
  const SIX_B = ['A3 F4', 'Bb3 G4', 'C4 A4', 'Bb3 G4', 'A3 F4'];
  const SIX_C = ['B3 G4', 'C4 A4', 'D4 B4', 'C4 A4', 'B3 G4'];
  const SIX_TURN = ['F3 D4', 'G3 Eb4', 'Ab3 F4', 'G3 Eb4', 'F3 D4'];

  function rhCm() {
    return [
      ev(0, 1, 'G4 C5 Eb5'),
      ev(1, 1, 'G4 C5 Eb5'),
      ev(2, 0.5, 'G4 C5 Eb5'),
      ev(2.5, 0.5, 'G4', 'pulse'),
      ev(3, 0.5, 'C5 Eb5'),
      ev(3.5, 0.5, 'G4', 'pulse'),
    ];
  }

  // ---------- 左手音型 ----------
  function lhIntro(root, a, b) {
    return [
      ev(0, 1.5, root, 'bass'),
      ev(1.5, 0.25, a, 'run'),
      ev(1.75, 0.25, b, 'run'),
      ev(2, 1.5, root, 'bass'),
      ev(3.5, 0.5, root, 'bass'),
    ];
  }
  function lhDot(a, b, c, d) {
    b = b || a; c = c || a; d = d || b;
    return [ev(0, 1.5, a, 'bass'), ev(1.5, 0.5, b, 'bass'), ev(2, 1.5, c, 'bass'), ev(3.5, 0.5, d, 'bass')];
  }
  function lhRun(root, fifth, run) {
    const r = run.split(' ');
    return [
      ev(0, 1.5, root, 'bass'),
      ev(1.5, 0.5, fifth, 'bass'),
      ev(2, 0.5, r[0], 'run'),
      ev(2.5, 0.5, r[1], 'run'),
      ev(3, 0.5, r[2], 'run'),
      ev(3.5, 0.5, r[3], 'run'),
    ];
  }
  function lhRepeated(note, tieLen) {
    return [
      ev(0, 1, note, 'bass'),
      ev(1, 1, note, 'bass'),
      ev(2, 0.5, note, 'bass'),
      ev(2.5, 1, note, 'bass'),
      ev(3.5, 0.5 + tieLen, 'Bb2', 'bass'),
    ];
  }
  function lhTriplet(tail) {
    const t = tail.split(' ');
    const third = 1 / 3;
    return [
      ev(1, third, 'D2', 'run'),
      ev(1 + third, third, 'Eb2', 'run'),
      ev(1 + 2 * third, third, 'F2', 'run'),
      ev(2, 0.5, t[0], 'run'),
      ev(2.5, 0.5, t[1], 'run'),
      ev(3, 0.5, t[2], 'run'),
      ev(3.5, 0.5, t[3], 'run'),
    ];
  }
  function lhSyncop(tieLen) {
    return [
      ev(0, 1.5, 'Bb2', 'bass'),
      ev(1.5, 0.5, 'Bb2', 'bass'),
      ev(2, 0.5, 'Bb2', 'bass'),
      ev(2.5, 1, 'Bb2', 'bass'),
      ev(3.5, 0.5 + tieLen, 'Bb2', 'bass'),
    ];
  }

  const M = {};
  // pedal: 本小节内踩换踏板的拍位
  function m(num, rh, lh, pedal) {
    M[num] = { rh, lh, pedal: pedal || [0, 2] };
  }

  const THIRDS_BB = ['Eb5 G5', 'D5 F5', 'C5 Eb5', 'Bb4 D5'];
  const THIRDS_F = ['D5 F5', 'C5 Eb5', 'Bb4 D5', 'A4 C5'];

  // 前奏
  m(1, rhIntro('C5', 'C5 D5 F5', 'D5 F5', 'F4'), lhIntro('Bb2', 'G3', 'F3'), [0]);
  m(2, rhThirds(THIRDS_BB, 'F4'), lhDot('Bb2'));
  m(3, rhIntro('Bb4', 'C5 Eb5', 'C5 Eb5', 'F4'), lhIntro('F2', 'D3', 'C3'), [0]);
  m(4, rhThirds(THIRDS_F, 'F4'), lhDot('F2'));
  // 间奏 / 反复起点
  m(5, rhIntro('A4', 'F4 Bb4 D5', 'Bb4 D5', 'F4'), lhIntro('Bb2', 'G3', 'F3'), [0]);
  m(6, rhThirds(['C5 Eb5', 'Bb4 D5', 'A4 C5', 'G4 Bb4'], 'F4'), lhDot('Bb2'));
  m(7, rhCadence('F4 A4 C5', 4, true), lhRepeated('F2', 1), [0, 2]);
  m(8, [], lhTriplet('G2 F2 Eb2 D2'), [0]);
  // 主歌
  m(9, rhIntro(null, 'Eb5 G5', 'Eb5 G5', 'G4'), lhDot('Eb2', 'Bb2', 'Eb3', 'Bb2'), [0]);
  m(10, rhThirds(['F5 A5', 'Eb5 G5', 'D5 F5', 'C5 Eb5'], 'G4'), lhRun('Eb2', 'Bb2', 'Eb2 G2 F2 Eb2'));
  m(11, rhIntro(null, 'D5 F5', 'D5 F5', 'F4'), lhDot('D2', 'A2', 'D3', 'A2'), [0]);
  m(12, rhThirds(THIRDS_BB.map((c) => c), 'G4'), lhRun('G2', 'D3', 'G2 F2 Eb2 D2'));
  m(13, rhCm(), lhDot('C2', 'G2', 'C3', 'G2'), [0]);
  m(14, rhThirds(THIRDS_F, 'F4'), [ev(0, 1.5, 'F2', 'bass'), ev(1.5, 0.5, 'F2', 'bass'), ev(2, 1, 'G2', 'bass'), ev(3, 1, 'A2', 'bass')]);
  m(15, rhCadence('F4 Bb4 D5', 4, true), lhRepeated('Bb2', 1), [0, 2]);
  m(16, [], lhTriplet('G2 F2 Eb2 D2'), [0]);
  m(17, rhIntro(null, 'Eb5 G5', 'Eb5 G5', 'G4'), lhDot('Eb2', 'Bb2', 'Eb3', 'Bb2'), [0]);
  m(18, rhThirds(['F5 A5', 'Eb5 G5', 'D5 F5', 'C5 Eb5'], 'G4'), lhRun('Eb2', 'Bb2', 'Eb2 G2 F2 Eb2'));
  m(19, rhIntro(null, 'D5 F5', 'D5 F5', 'F4'), lhDot('D2', 'A2', 'D3', 'A2'), [0]);
  m(20, rhThirds(['Eb5 G5', 'D5 F5', 'C5 Eb5', 'B4 D5'], 'G4'), lhRun('G2', 'D3', 'G2 F2 Eb2 D2'));
  m(21, rhCm(), lhDot('C2', 'G2', 'C3', 'G2'), [0]);
  m(22, [ev(0, 1, 'F4 C5 Eb5'), ev(1, 1, 'F4 C5 Eb5'), ev(2, 0.5, 'F4 Bb4 D5'), ev(2.5, 1.5, 'F4 A4 C5')], lhDot('F2'), [0, 2.5]);
  m(23, rhCadence('D4 F4 Bb4', 1, true), lhRepeated('Bb2', 1), [0, 2]);
  m(24, rhSixths(SIX_TURN), [ev(1, 2.5, 'Bb2', 'bass'), ev(3.5, 0.5, 'Bb2', 'bass')], [0]);
  // 副歌
  m(25, rhSixths(SIX_A), lhDot('Eb2'), [0]);
  m(26, rhSixths(SIX_B), lhDot('F2', 'F2', 'F2', 'Eb2'), [0]);
  m(27, rhSixths(SIX_B), lhDot('D2'), [0]);
  m(28, rhSixths(SIX_C), lhDot('G2'), [0]);
  m(29, rhSixths(SIX_A), lhDot('C2'), [0]);
  m(30, rhSixths(SIX_B), lhDot('F2'), [0]);
  m(31, rhCadence('D4 F4 Bb4', 1, false), lhSyncop(1), [0, 2]);
  m(32, rhSixths(SIX_TURN), [ev(1, 2, 'Bb2', 'bass'), ev(3, 1, 'Bb2', 'bass')], [0]);
  m(33, rhSixths(SIX_A), lhDot('Eb2'), [0]);
  m(34, rhSixths(SIX_B), lhDot('F2', 'F2', 'F2', 'Eb2'), [0]);
  m(35, rhSixths(SIX_B), lhDot('D2'), [0]);
  m(36, rhSixths(SIX_C), lhDot('G2'), [0]);
  m(37, rhSixths(SIX_A), lhDot('C2'), [0]);
  m(38, rhSixths(SIX_B), lhDot('F2'), [0]);
  // 一房子
  m(39, rhCadence('D4 F4 Bb4', 1, false), lhSyncop(0.5), [0, 2]);
  m(40, [ev(1, 1, 'D4 F4 Bb4'), ev(2, 0.5, 'Eb4 G4 Bb4'), ev(2.5, 1.5, 'Eb4 G4 Bb4')],
    [ev(0.5, 1.5, 'Bb2', 'bass'), ev(2, 0.5, 'Bb2', 'bass'), ev(2.5, 1.5, 'Bb2', 'bass')], [0, 2]);
  m(41, rhIntro('C5', 'C5 D5 F5', 'D5 F5', 'F4'), lhIntro('Bb2', 'G3', 'F3'), [0]);
  m(42, rhThirds(THIRDS_BB, 'F4'), lhDot('Bb2'));
  m(43, rhIntro('Bb4', 'C5 Eb5', 'C5 Eb5', 'F4'), lhIntro('F2', 'D3', 'C3'), [0]);
  m(44, rhThirds(THIRDS_F, 'F4'), lhDot('F2'));
  // 二房子 / 尾声
  m(45, [ev(0, 1, 'D4 F4 Bb4'), ev(1, 1, 'D4 F4 Bb4'), ev(2, 0.5, 'Eb4 G4 Bb4'), ev(2.5, 1.5, 'Eb4 G4 Bb4')], lhDot('Bb2'), [0, 2]);
  m(46, [ev(0, 1, 'F4 Bb4 D5'), ev(1, 1, 'F4 Bb4 D5'), ev(2, 0.5, 'G4 Bb4 Eb5'), ev(2.5, 1.5, 'G4 Bb4 Eb5')], lhDot('Bb2'), [0, 2]);
  m(47, [ev(0, 1, 'F4 Bb4 D5'), ev(1, 1, 'F4 Bb4 D5'), ev(2, 0.5, 'F4 Bb4 Eb5 F5'), ev(2.5, 1.5, 'F4 Bb4 Eb5 F5')],
    [ev(0, 1.5, 'Bb1 Bb2', 'bass'), ev(1.5, 0.5, 'Bb1 Bb2', 'bass'), ev(2, 1.5, 'F2', 'bass'), ev(3.5, 0.5, 'F2', 'bass')], [0, 2]);
  m(48, [ev(0, 1, 'F4 Bb4 D5 F5'), ev(1, 3, 'F4 Bb4 D5 F5')],
    [ev(0, 1, 'Bb1 Bb2', 'bass')].concat(lhTriplet('F2 F2 G2 F2')), [0]);
  m(49, [ev(0, 2.5, 'Bb4 D5 F5 Bb5', 'chord', { accent: true })], [ev(0, 2.5, 'Bb1 Bb2', 'bass', { accent: true })], [0]);

  // 各段落的力度（0~1）
  function dynamicOf(num) {
    if (num <= 4) return 0.6;
    if (num <= 8) return 0.54;
    if (num <= 21) return 0.48;
    if (num <= 24) return 0.48 + (num - 21) * 0.05;
    if (num <= 30) return 0.66;
    if (num <= 32) return 0.71;
    if (num <= 38) return 0.68;
    if (num <= 44) return 0.6;
    if (num <= 47) return 0.7 + (num - 45) * 0.04;
    return 0.8;
  }

  // 每拍速度系数（<1 为渐慢）
  function tempoFactors(num, nextNum) {
    if (num === 48) return [0.96, 0.9, 0.84, 0.76];
    if (num === 49) return [0.7, 0.7, 0.7, 0.7];
    if (num === 24 || num === 38 || num === 44) return [1, 1, 0.99, 0.97];
    if (num === 8 || num === 16) return [1, 0.99, 0.99, 0.98];
    return [1, 1, 1, 1];
  }

  const SECTIONS = [
    { from: 1, to: 4, name: '前奏' },
    { from: 5, to: 8, name: '间奏' },
    { from: 9, to: 24, name: '主歌' },
    { from: 25, to: 38, name: '副歌' },
    { from: 39, to: 44, name: '一房子' },
    { from: 45, to: 49, name: '二房子·尾声' },
  ];

  function playOrder(withRepeat) {
    const order = [];
    const push = (a, b, pass) => { for (let i = a; i <= b; i++) order.push({ num: i, pass }); };
    push(1, 4, 1);
    if (withRepeat) {
      push(5, 44, 1);
      push(5, 38, 2);
    } else {
      push(5, 38, 1);
    }
    push(45, 49, withRepeat ? 2 : 1);
    return order;
  }

  window.SCORE = {
    title: '祂名叫耶稣 His Name Is Jesus',
    composer: 'Michael Anderson',
    baseBpm: 120,
    beatsPerMeasure: 4,
    measures: M,
    dynamicOf,
    tempoFactors,
    sections: SECTIONS,
    playOrder,
    totalMeasures: 49,
  };
})();
