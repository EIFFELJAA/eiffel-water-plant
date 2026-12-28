/* Historian: เลือกปากกาแบบกลุ่ม, กราฟซ้อน 3 ชั้น, เลื่อน/ซูมช่วงเวลา */
(function () {
'use strict';
const { $, $$, fmt, clock, esc } = VP;
const C = ['#1f5fa8', '#2f7d46', '#a86400', '#7a3e9d', '#8a3b1c', '#b0367a', '#0b7c84', '#6b5a1e', '#5c7d10', '#4a4fb8', '#555d61', '#3d6b2a'];
const pen = (key, label, color, chart, max, unit, dec) => ({ key, label, color, chart, max, unit, dec });
const tp = (k, color, chart) => pen(k, VP.TAGS[k].name, color, chart, VP.TAGS[k].range[1], VP.TAGS[k].unit, VP.TAGS[k].dec);
const GROUPS = [
  ['ระดับ (Level)', [tp('LT001', C[0], 0), tp('LT601', C[1], 0), pen('SP_LIC601', 'SP LIC-601', C[1], 0, 4, 'm', 2), tp('LT801', C[2], 0)]],
  ['อัตราไหล / ความดัน', [tp('FT101', C[0], 1), tp('FT1001', C[3], 1), tp('PIT101', C[4], 1), tp('PIT701', C[5], 1), pen('FV101', 'FV-101 %', C[6], 1, 100, '%', 0), pen('SC601', 'P-601 Speed %', C[7], 1, 100, '%', 0), pen('DP701', 'ΔP กรองทราย', C[8], 1, 5, 'bar', 2), pen('DEMAND', 'ความต้องการใช้น้ำ', C[9], 1, 500, 'm³/h', 0)]],
  ['คุณภาพน้ำ', [tp('AT001', C[7], 1), tp('AT501', C[8], 1), tp('AT801', C[9], 1), tp('AT802', C[2], 1), tp('AT803', C[1], 1), pen('SP_AIC803', 'SP AIC-803', C[1], 1, 5, 'mg/L', 2), pen('DP202', 'DP-202 %', C[10], 1, 100, '%', 0)]],
  ['สถานะ On/Off', [...VP.GROUPS.map((g, i) => pen('RUN_' + g.id, VP.label(g.id), C[i], 2, 1, '', 0)), pen('RUN_M201', 'M-201', C[6], 2, 1, '', 0), pen('RUN_BW', 'Backwash', C[7], 2, 1, '', 0), pen('RUN_DIVERT', 'เบี่ยงน้ำ', C[8], 2, 1, '', 0)]]
];
function text2() { VP.text($('#runMsg'), note); const d = $('#runDel'); if (!d.classList.contains('sure')) d.disabled = !savedId; $('#mode2').disabled = !!savedId; }
const PENS = GROUPS.flatMap(g => g[1]);
const selected = new Set(['LT601', 'SP_LIC601', 'FT101', 'FV101', 'RUN_P101', 'RUN_P601']);
let mode = 'live', span = 600, end = 0, cursor = null, saved = null, savedId = '', runs = [], note = '';
/* ข้อมูลที่กำลังดู: โรงงานที่เดินอยู่ หรือชุดที่บันทึกไว้ */
const src = sim => saved ? { history: saved } : sim;
const runName = r => (r.auto ? 'อัตโนมัติ ' : r.name + ' · ') + new Date(r.at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) + ' (' + clock(r.sec) + ')';
VP.resetHooks.push(() => { mode = 'live'; cursor = null; saved = null; savedId = ''; });

function view(sim) {
  const first = sim.history.length ? sim.history[0].t : 0, last = sim.history.length ? sim.history[sim.history.length - 1].t : 0;
  let e = mode === 'live' ? last : end;
  e = Math.min(last, Math.max(e, first + span));
  end = e;
  return { first, last, from: Math.max(first, e - span), to: Math.max(e, first + span) };
}

function csv(sim) {
  const rows = [['time_s', ...PENS.map(p => p.label + (p.unit && p.unit !== '%' ? ' (' + p.unit + ')' : ''))], ...sim.history.map(h => [h.t.toFixed(0), ...PENS.map(p => fmt(h[p.key], p.dec))])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = 'plant-history.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

VP.screens.historian = {
  title: 'Historian', heading: 'ข้อมูลย้อนหลัง', 
  mount(el, sim) {
    el.innerHTML = `<div class="cols hist"><section class="panel pens" data-tip="pen"><h2>สัญญาณ</h2>${GROUPS.map(([name, pens]) => `<fieldset><legend>${name}</legend>${pens.map(p =>
        `<label><input type="checkbox" value="${p.key}" ${selected.has(p.key) ? 'checked' : ''}><span class="sw" style="background:${p.key.startsWith('SP_') ? `repeating-linear-gradient(90deg,${p.color} 0 4px,transparent 4px 6px)` : p.color}"></span>${esc(p.label)}<output data-pen="${p.key}"></output></label>`).join('')}</fieldset>`).join('')}</section>
      <div class="stackv"><section class="panel"><h2>ข้อมูลที่บันทึกไว้ <small>เก็บในเบราว์เซอร์นี้ บันทึกอัตโนมัติทุก 30 วินาที</small></h2><div class="body row"><label data-tip="runsel" class="q" for="runSel">ดูข้อมูลจาก</label><select id="runSel" style="flex:1;min-width:180px;max-width:420px"></select><button id="runDel">ลบชุดนี้</button><span class="gap"></span><input type="text" id="runName" maxlength="60" placeholder="ชื่อการทดลอง" aria-label="ชื่อการทดลอง" style="width:180px"><button id="runSave" data-tip="runsave">บันทึกการทดลองนี้</button><span id="runMsg" class="dim" role="status"></span></div></section>
      <section class="panel stack"><h2>กราฟ <small id="range"></small></h2><div class="body">
        <div class="row"><label data-tip="chartmode" class="q">โหมด <select id="mode2"><option value="live">Realtime</option><option value="hist">Historical</option></select></label>
          <span style="flex:1"></span><span class="seg" data-tip="pan"><button id="left">&lt; ก่อนหน้า</button><button id="right">ถัดไป &gt;</button></span><span class="seg" data-tip="zoom"><button id="zin">ซูมเข้า</button><button id="zout">ซูมออก</button></span><button id="export" data-tip="csv">ส่งออก CSV</button></div>
        <h3>ระดับ (m)</h3><canvas id="c0"></canvas><h3>ค่ากระบวนการ (% ของช่วงวัด)</h3><canvas id="c1"></canvas><h3>สถานะเดิน / หยุด</h3><canvas id="c2" class="short"></canvas>
        <h3>ลากแถบนี้เพื่อเลือกช่วงเวลา</h3><canvas id="nav-strip"></canvas></div></section>
      <section class="panel"><h2>สถิติในช่วงที่ดู</h2><div class="scroll"><table id="stats"></table></div></section></div></div>`;
    const go = () => this.update();
    const setMode = m => { mode = m; $('#mode2').value = m; };
    $('#mode2').value = mode;
    $('#mode2').onchange = e => { mode = e.target.value; go(); };
    $$('input[type=checkbox]', el).forEach(c => c.onchange = () => { c.checked ? selected.add(c.value) : selected.delete(c.value); go(); });
    const move = d => { setMode('hist'); end += d * span / 2; go(); };
    const zoom = f => { const mid = end - span / 2; span = Math.max(60, Math.min(3600, span * f)); if (mode === 'hist') end = mid + span / 2; go(); };
    $('#left').onclick = () => move(-1); $('#right').onclick = () => move(1);
    $('#zin').onclick = () => zoom(0.5); $('#zout').onclick = () => zoom(2);
    $('#export').onclick = () => csv(src(VP.hmi()));
    const list = async () => {
      try { runs = await VP.archive.list(); } catch (e) { runs = []; note = 'เบราว์เซอร์นี้ไม่ให้เก็บข้อมูลถาวร'; }
      const s = $('#runSel'); if (!s) return;
      s.innerHTML = '<option value="">โรงงานที่กำลังเดินอยู่</option>' + runs.map(r => `<option value="${esc(r.id)}">${esc(runName(r))}</option>`).join(''); s.value = savedId; go();
    };
    const pick = id => { saved = null; savedId = ''; cursor = null; setMode('live'); if (!id) return go(); return VP.archive.load(id).then(d => { if (d && d.length) { saved = d; savedId = id; setMode('hist'); end = d[d.length - 1].t; } else note = 'เปิดชุดนี้ไม่ได้'; if ($('#runSel')) go(); }); };
    $('#runSel').onchange = e => { note = ''; pick(e.target.value); };
    $('#runSave').onclick = async () => {
      const h = sim.history.slice(), n = $('#runName');
      if (h.length < 10) { note = 'ข้อมูลยังน้อยเกินไป'; return go(); }
      try { await VP.archive.save(n.value.trim() || 'การทดลอง', h); n.value = ''; note = 'บันทึกแล้ว'; } catch (e) { note = 'บันทึกไม่ได้ พื้นที่ของเบราว์เซอร์อาจเต็ม'; }
      list();
    };
    VP.confirmClick($('#runDel'), async () => { await VP.archive.remove(savedId).catch(() => {}); note = 'ลบแล้ว'; await pick(''); list(); });
    list();
    for (const i of [0, 1, 2]) {
      const c = $('#c' + i);
      c.onmousemove = e => { if (c._x) { cursor = c._x(e.offsetX); go(); } };
      c.onmouseleave = () => { cursor = null; go(); };
    }
    const strip = $('#nav-strip');
    const drag = e => { if (!strip._x) return; setMode('hist'); end = strip._x(e.offsetX) + span / 2; go(); };
    strip.onpointerdown = e => { strip.setPointerCapture(e.pointerId); drag(e); };
    strip.onpointermove = e => { if (e.buttons) drag(e); };
  },
  update(live) {
    const sim = src(live); text2();
    const v = view(sim), data = sim.history.filter(h => h.t >= v.from && h.t <= v.to);
    const at = cursor !== null && data.length ? data.reduce((a, b) => Math.abs(b.t - cursor) < Math.abs(a.t - cursor) ? b : a) : null;
    const on = PENS.filter(p => selected.has(p.key));
    const base = { xMin: v.from, xMax: v.to, xFmt: clock, noLegend: true, cursor: at && at.t };
    $('#c0')._x = VP.chart($('#c0'), on.filter(p => p.chart === 0).map(p => ({ color: p.color, dash: p.key.startsWith('SP_'), data: data.map(h => [h.t, h[p.key]]) })), { ...base, yMin: 0, yMax: 5 });
    $('#c1')._x = VP.chart($('#c1'), on.filter(p => p.chart === 1).map(p => ({ color: p.color, dash: p.key.startsWith('SP_'), data: data.map(h => [h.t, h[p.key] / p.max * 100]) })), { ...base, yMin: 0, yMax: 100, yTicks: 4 });
    /* แต่ละอุปกรณ์มีเลนของตัวเอง: สูง = ON */
    const lanes = on.filter(p => p.chart === 2), n = Math.max(1, lanes.length);
    $('#c2')._x = VP.chart($('#c2'), lanes.map((p, i) => {
      const y = n - 1 - i;
      return { color: p.color, fill: y, data: data.map(h => [h.t, y + h[p.key] * 0.75]) };
    }), { ...base, yMin: 0, yMax: n, yTicks: n, yFmt: lanes.map((p, i) => [n - 1 - i + 0.3, p.label]) });

    const main = on.find(p => p.chart === 0) || on.find(p => p.chart === 1);
    $('#nav-strip')._x = VP.chart($('#nav-strip'), [
      { color: '#1f5fa8', fill: 0, data: [[v.from, 100], [v.to, 100]] },
      ...(main ? [{ color: '#1a1e20', data: sim.history.map(h => [h.t, h[main.key] / main.max * 100]) }] : [])
    ], { xMin: v.first, xMax: Math.max(v.last, v.to), xFmt: clock, yMin: 0, yMax: 100, yTicks: 1, yFmt: [], noLegend: true });
    VP.text($('#range'), clock(v.from) + ' – ' + clock(v.to) + (saved ? ' จากชุดที่บันทึกไว้' : ' ย้อนหลังได้ 1 ชั่วโมงของรอบนี้'));

    for (const o of $$('[data-pen]')) { const p = PENS.find(x => x.key === o.dataset.pen), h = at || sim.history[sim.history.length - 1]; VP.text(o, !h ? '' : p.chart === 2 ? (h[p.key] ? 'ON' : 'OFF') : fmt(h[p.key], p.dec)); }
    VP.html($('#stats'), `<tr><th>สัญญาณ</th><th>${at ? 'ค่าที่ ' + clock(at.t) : 'ค่าล่าสุด'}</th><th>ต่ำสุด</th><th>เฉลี่ย</th><th>สูงสุด</th></tr>` + on.filter(p => p.chart !== 2).map(p => {
      const a = data.map(h => h[p.key]); if (!a.length) return '';
      const f = x => fmt(x, p.dec) + ' ' + p.unit;
      return `<tr><td style="color:${p.color}">${esc(p.label)}</td><td>${f(at ? at[p.key] : a[a.length - 1])}</td><td>${f(Math.min(...a))}</td><td>${f(a.reduce((x, y) => x + y, 0) / a.length)}</td><td>${f(Math.max(...a))}</td></tr>`;
    }).join(''));
  }
};
})();
