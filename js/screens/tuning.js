/* PID Tuning: Setpoint step, Disturbance rejection, เปรียบเทียบ Controller */
(function () {
'use strict';
const { $, $$, fmt, val, text } = VP;
const KEY = 'eiffel-pid-runs', MAX = 12;
let loopId = 'LIC601', kind = 'sp', test = null, pending = null, runs = [], message = '', isErr = false;
const PRESETS = {
  LIC601: { 'P อย่างเดียว': [6, 0, 0], 'PI': [6, 0.06, 0], 'PID (ค่าเริ่มต้น)': [6, 0.06, 10], 'แรงเกินไป': [10, 0.8, 0] },
  AIC803: { 'P อย่างเดียว': [1.5, 0, 0], 'PI': [1.5, 0.12, 0], 'PID (ค่าเริ่มต้น)': [1.5, 0.12, 3], 'แรงเกินไป': [6, 1, 0] }
};
const STEP = VP.STEP;
const GAIN = { kp: ['Kp', 10, 0.1], ki: ['Ki', 1, 0.01], kd: ['Kd', 20, 0.5] };
const COLORS = ['#1f5fa8', '#a86400', '#7a3e9d', '#2f7d46'];
const say = (t, bad) => { message = t; isErr = !!bad; };
const good = r => r && r.g && Array.isArray(r.data) && r.data.length > 1 && r.data.every(p => Array.isArray(p) && Number.isFinite(p[1])) && STEP[r.loop] && ['sp', 'y0', 'iae', 'end', 'lastOut', 'peak'].every(k => Number.isFinite(r[k]));
try { runs = (JSON.parse(localStorage.getItem(KEY)) || []).filter(good).slice(0, MAX); } catch (e) { runs = []; }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(runs.filter(r => r.done && !r.aborted), (k, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)); } catch (e) { /* ไม่บันทึกก็ใช้งานต่อได้ */ } };
const mine = () => runs.filter(r => r.loop === loopId && r.kind === kind && !r.aborted);
/* กราฟอ่านง่ายสุดที่ 4 เส้น */
function add(...list) { for (const r of list) { r.on = true; r.at = new Date().toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }); } runs = [...list, ...runs.filter(r => !r.aborted)].slice(0, MAX); mine().filter(r => r.on).slice(COLORS.length).forEach(r => { r.on = false; }); }

VP.resetHooks.push(() => { test = pending = null; runs = runs.filter(r => r.done && !r.aborted); say(''); });

/* บันทึกทุก scan แม้ผู้ใช้ย้ายไปหน้าอื่น */
VP.hooks.push((sim, dt) => {
  if (pending) waitSteady(sim, dt);
  if (!test || test.done) return;
  if (!VP.trackTest(sim, test, dt)) return;
  if (test.aborted) { runs = runs.filter(r => r !== test); say('ยกเลิกการทดสอบ เพราะระหว่างวัดมีการเปลี่ยนโหมด Setpoint ค่า PID หรือความต้องการน้ำ, ปั๊มหยุด หรือ sensor เสีย', true); }
  else say(test.settled ? 'ทดสอบเสร็จ' : 'ครบ 600 วินาทีแล้วค่ายังไม่นิ่ง');
  test = null; store();
});
/* เริ่มวัดเมื่อค่านิ่งแล้วเท่านั้น ไม่งั้นผลจะรวมการแกว่งเดิมเข้าไปด้วย */
function waitSteady(sim, dt) {
  pending.t += dt;
  if (!VP.testReady(sim, pending.loop)) { pending = null; say('เริ่มไม่ได้ เพราะ loop ไม่พร้อมทำงาน', true); }
  else if (VP.isSteady(sim, pending.loop)) { const p = pending; pending = null; begin(sim, p); }
  else if (pending.t > 400) { pending = null; say('ค่าไม่ยอมนิ่ง ลองใช้ค่าตัวอย่าง PID (ค่าเริ่มต้น) ก่อนแล้วทดสอบใหม่', true); }
}
const readSize = () => { const v = Number($('#stepSize').value), [lo, hi] = STEP[loopId].range; if (kind === 'sp' && !(v >= lo && v <= hi)) { say('ขนาด step ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi, true); return null; } return v; };
function start(sim) {
  const size = readSize(); if (size === null) return;
  if (!VP.testReady(sim, loopId)) return say('เริ่มไม่ได้ ต้องให้โรงงานเดินปกติ (ไม่ใช่ช่วง Startup หรือ Backwash), ' + sim.loops[loopId].name + ' อยู่ใน AUTO และ sensor ปกติ', true);
  const p = { loop: loopId, kind, size, t: 0 };
  if (VP.isSteady(sim, loopId)) begin(sim, p); else { pending = p; say('รอให้ค่านิ่งก่อน แล้วจะเริ่มทดสอบให้เอง'); }
}
function begin(sim, p) {
  test = VP.beginTest(sim, p.loop, p.kind, p.size); add(test);
  say((p.kind === 'load' ? 'ความต้องการน้ำเปลี่ยนเป็น ' + fmt(test.d1, 0) + ' m³/h แล้ว กำลังวัด' : 'กำลังทดสอบ') + (VP.speed < 5 ? ' เลือกความเร็ว 20x ด้านล่างเพื่อรอผลเร็วขึ้น' : ''));
}
function cancel(sim) { if (test && test.kind === 'load') sim.setEnv('demand', test.d0); if (test) { runs = runs.filter(r => r !== test); test = null; } pending = null; say('ยกเลิกแล้ว'); }
/* เทียบบนโรงงานสำเนา: เงื่อนไขเริ่มต้นเหมือนกันทุกชุด */
function compare(sim) {
  const size = readSize(); if (size === null) return;
  const l = sim.loops[loopId], sets = Object.entries(PRESETS[loopId]).slice(0, 3).map(([n, g]) => [n.split(' ')[0], g]), now = [l.kp, l.ki, l.kd];
  if (!sets.some(s => s[1].join() === now.join())) sets.push(['ค่าที่ใช้อยู่', now]);
  mine().forEach(r => { r.on = false; });
  const done = sets.map(([n, [kp, ki, kd]]) => { const r = VP.offlineTest(loopId, { kp, ki, kd }, kind, size); if (r) r.copy = n; return r; }).filter(Boolean);
  add(...done); store(); say(done.length === sets.length ? 'เทียบเสร็จ ทดสอบบนโรงงานสำเนาที่เริ่มจากสภาพเดียวกัน ไม่กระทบโรงงานที่เดินอยู่' : 'บางชุดทดสอบไม่จบ จึงไม่แสดง', done.length !== sets.length);
}

const gains = r => (r.copy ? r.copy + ': ' : '') + `Kp ${r.g.kp}  Ki ${r.g.ki}  Kd ${r.g.kd}`;
/* อ่านผลเป็นคำแนะนำ */
function advice(r) {
  if (!r) return kind === 'sp' ? 'กด "ทดสอบกับโรงงาน" เพื่อดูว่าค่า PID ชุดนี้ตอบสนองอย่างไร หรือ "เทียบ P / PI / PID" เพื่อดูความต่างทันที' : 'ทดสอบว่าเมื่อชุมชนใช้น้ำเปลี่ยน 25 % loop นี้ดึงค่ากลับเข้า Setpoint ได้ดีแค่ไหน';
  if (!r.done) return 'กำลังวัด รอจนเส้นนิ่งในแถบเขียว';
  const m = VP.metrics(r), off = kind === 'sp' ? m.sse / Math.abs(r.sp - r.y0) * 100 : m.sse / r.band * 2;
  if (!r.settled) return r.g.ki === 0 ? 'ค่าค้างไม่ถึงเป้า (Steady-State Error) ลองเพิ่ม Ki' : off > 2 && kind === 'load' && r.g.ki < 0.05 ? 'กลับเข้าเป้าช้า ลองเพิ่ม Ki' : 'ค่าแกว่งไม่หยุด ลองลด Ki แล้วลด Kp';
  if (kind === 'load') return m.settle < 1 ? 'การรบกวนแทบไม่กระทบ loop นี้' : m.settle > 200 ? 'รับการรบกวนได้ แต่กลับเข้าเป้าช้า ลองเพิ่ม Ki' : 'รับการรบกวนได้ดี ถ้าอยากให้เบี่ยงน้อยลง ลองเพิ่ม Kp';
  if (m.over > 25) return 'Overshoot สูง ลองลด Ki หรือเพิ่ม Kd';
  if (m.over > 10) return 'ใช้งานได้ ถ้าอยากให้เลยเป้าน้อยลง ลองลด Ki เล็กน้อย';
  return 'ตอบสนองดี เลยเป้าน้อย ถ้าอยากให้เร็วขึ้น ลองเพิ่ม Kp ทีละน้อย';
}
const explain = () => `<section class="panel explain"><h2>หน้าที่ของแต่ละค่า</h2><div class="scroll"><table><tr><th></th><th>ปรับเพื่อ</th><th>เพิ่มแล้ว</th><th>ลดแล้ว</th><th>ควรรู้</th></tr>${['kp', 'ki', 'kd'].map(k => { const d = VP.TIPS[k]; return `<tr><td>${GAIN[k][0]}</td><td>${d.why}</td><td>${d.up}</td><td>${d.down}</td><td>${d.note}</td></tr>`; }).join('')}
  <tr><td>ลำดับ</td><td colspan="4">ตั้ง Ki และ Kd เป็น 0 แล้วเพิ่ม Kp จนเร็วพอและเริ่มแกว่งเล็กน้อย จากนั้นเพิ่ม Ki จนค่าไม่ค้างต่ำกว่าเป้า ถ้ายังเลยเป้ามากค่อยเพิ่ม Kd</td></tr></table></div></section>`;
/* ตัวชี้วัด: [คำอธิบาย, หัวข้อ, ค่า] */
const cells = (r, unit) => {
  const m = r ? VP.metrics(r) : null, wait = r && !r.done, sec = v => wait ? 'กำลังวัด' : v === null ? '> 600 s' : fmt(v, 0) + ' s', un = v => fmt(v, 3) + ' ' + unit;
  return (kind === 'sp' ? [['risetime', 'Rise Time', !m ? '-' : m.rise === null ? (wait ? 'กำลังวัด' : 'ไม่ถึง 90 %') : fmt(m.rise, 0) + ' s'], ['overshoot', 'Overshoot', m ? fmt(m.over) + ' %' : '-'], ['settling', 'Settling Time', m ? sec(m.settle) : '-']]
    : [['maxdev', 'เบี่ยงสูงสุด', m ? un(m.dev) : '-'], ['recovery', 'Recovery Time', m ? sec(m.settle) : '-']]).concat([['sse', 'Steady-State Error', !m ? '-' : wait ? 'กำลังวัด' : un(m.sse)], ['iae', 'IAE', m ? fmt(m.iae, 1) : '-']]);
};

VP.screens.tuning = {
  title: 'PID Tuning', heading: 'จูน PID',
  mount(el, sim) {
    const l = sim.loops[loopId], s = STEP[loopId], unit = VP.TAGS[l.pv].unit;
    el.innerHTML = `<div class="stackv"><div class="cols side"><section class="panel"><h2>ตั้งค่า</h2><div class="body">
        <div class="field" data-tip="loopsel"><label class="cap q" for="loopSel">Loop</label><select id="loopSel" style="width:100%"><option value="LIC601">LIC-601 ระดับถังพัก</option><option value="AIC803">AIC-803 คลอรีนคงเหลือ</option></select></div>
        ${Object.entries(GAIN).map(([k, [n, max, st]]) => `<div class="field gain" data-tip="${k}"><label class="cap q" for="${k}">${n}</label><input type="range" data-r="${k}" min="0" max="${max}" step="${st}" value="${l[k]}" aria-label="${n}"><input type="number" id="${k}" min="0" step="${st}" value="${l[k]}"></div>`).join('')}
        <div class="field" data-tip="preset"><div class="cap q">ค่าตัวอย่าง</div><div class="row">${Object.keys(PRESETS[loopId]).map(n => `<button data-preset="${n}">${n}</button>`).join('')}</div></div>
        <div class="field" data-tip="testkind"><label class="cap q" for="kindSel">แบบทดสอบ</label><select id="kindSel" style="width:100%"><option value="sp">เปลี่ยน Setpoint (Step)</option><option value="load">รับการรบกวน (Disturbance)</option></select></div>
        <div class="field" data-tip="step" ${kind === 'load' ? 'hidden' : ''}><label class="cap q" for="stepSize">ขนาด Step (${unit})</label><input type="number" id="stepSize" value="${s.def}" min="${s.range[0]}" max="${s.range[1]}" step="0.1"></div>
        <div class="field"><button id="startTest" class="go" data-tip="steptest" style="width:100%">ทดสอบกับโรงงาน</button></div><div class="field"><button id="compare" data-tip="compare" style="width:100%">เทียบ P / PI / PID</button></div>
        <p id="msg" class="field" role="status"></p></div></section>
      <div class="stackv"><section class="panel"><h2>ผลตอบสนอง <small id="pvNow"></small></h2>
        <div class="results">${cells(null, unit).map(([k, n], i) => `<div data-tip="${k}"><span class="dim q">${n}</span><div class="big" data-m="${i}"></div></div>`).join('')}<div class="read"><span class="dim">อ่านผล</span><div id="advice"></div></div></div>
        <div class="body"><div class="dim">${kind === 'sp' ? '% ของ step (0 = ค่าเริ่ม, 100 = Setpoint, แถบเขียว = ±2 %)' : 'ค่าที่เบี่ยงจาก Setpoint (' + unit + ') แถบเขียว = ±' + s.band}</div><canvas id="stepChart" style="height:310px"></canvas></div></section></div></div>
        <section class="panel"><h2>ผลที่เก็บไว้ <small>จำไว้ในเบราว์เซอร์นี้ เลือกแสดงได้ 4 เส้น</small><button id="clearRuns" class="end">ล้างผล</button></h2><div class="scroll"><table id="result"></table></div></section>
      ${explain()}</div>`;
    $('#loopSel').value = loopId; $('#kindSel').value = kind;
    const again = () => { say(''); this.mount(el, sim); this.update(); };
    $('#loopSel').onchange = e => { loopId = e.target.value; again(); };
    $('#kindSel').onchange = e => { kind = e.target.value; again(); };
    const fill = () => { for (const k in GAIN) { if (!$('#' + k)) return; $('#' + k).value = l[k]; $(`[data-r=${k}]`).value = l[k]; } };
    const apply = g => { const id = loopId; VP.send(() => { if (sim.setGains(id, g)) { VP.save(); say('ใช้ค่าใหม่แล้ว'); } else say('ค่าต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป จึงใช้ค่าเดิม', true); if (id === loopId) fill(); }) || fill(); this.update(); };
    const read = () => ({ kp: $('#kp').value, ki: $('#ki').value, kd: $('#kd').value });
    for (const k in GAIN) {
      $('#' + k).onchange = () => apply(read());
      const r = $(`[data-r=${k}]`); r.oninput = () => { $('#' + k).value = r.value; }; r.onchange = () => apply(read());
    }
    $('#startTest').onclick = () => { if (test || pending) cancel(sim); else VP.send(() => { VP.wake(); start(sim); }); this.update(); };
    $('#compare').onclick = () => { compare(sim); this.update(); };
    VP.confirmClick($('#clearRuns'), () => { runs = runs.filter(r => !r.done); store(); this.update(); });
    $('#result').onchange = e => { const r = mine()[Number(e.target.dataset.on)]; if (!r) return; r.on = e.target.checked; const on = mine().filter(x => x.on); if (on.length > COLORS.length) on.filter(x => x !== r).pop().on = false; store(); this.update(); };
    $$('[data-preset]', el).forEach(b => b.onclick = () => { const [kp, ki, kd] = PRESETS[loopId][b.dataset.preset]; apply({ kp, ki, kd }); });
  },
  update(sim) {
    const l = sim.loops[loopId], all = mine(), shown = all.filter(r => r.on).slice(0, COLORS.length), r = shown[0], unit = VP.TAGS[l.pv].unit, busy = !!(test || pending);
    /* ล็อกค่าไว้ระหว่างวัด ผลแต่ละครั้งจึงเทียบกันได้ */
    for (const x of $$('.gain input, [data-preset], #loopSel, #kindSel, #stepSize, #compare, #clearRuns')) x.disabled = busy;
    text($('#startTest'), busy ? 'ยกเลิกการทดสอบ' : 'ทดสอบกับโรงงาน');
    text($('#pvNow'), 'PV ' + val(sim, l.pv) + ', SP ' + l.sp + ', OP ' + fmt(l.out, 0) + ' %');
    text($('#msg'), message + (busy ? ' (ล็อกค่า PID ไว้ระหว่างวัด)' : '')); $('#msg').className = 'field ' + (isErr ? 'err' : 'dim');
    cells(r, unit).forEach((c, i) => text($(`[data-m="${i}"]`), c[2])); text($('#advice'), advice(r));
    const xMax = Math.max(60, ...shown.map(x => x.data.length - 1)), sp = kind === 'sp';
    const y = (x, v) => sp ? (v - x.y0) / (x.sp - x.y0) * 100 : v - x.sp;
    /* เส้นล่าสุดวาดทับบนสุด */
    const series = shown.map((x, i) => ({ label: x.copy || [x.g.kp, x.g.ki, x.g.kd].join(" / "), color: COLORS[i], data: x.data.map(([t, v]) => [t, y(x, v)]) })).reverse();
    series.push({ label: sp ? 'เป้าหมาย' : 'Setpoint', color: '#1a1e20', dash: true, data: [[0, sp ? 100 : 0], [xMax, sp ? 100 : 0]] });
    const ys = series.flatMap(s => s.data.map(p => p[1])), hi = Math.max(...ys), lo = Math.min(...ys), b = STEP[loopId].band, marks = r && r.settled ? [{ x: r.lastOut, color: '#23633a', label: 'นิ่งที่ ' + fmt(r.lastOut, 0) + ' s' }] : [];
    if (sp) { const top = Math.ceil(Math.max(140, hi) / 20), low = Math.floor(Math.min(0, lo) / 20); VP.chart($('#stepChart'), series, { yMin: low * 20, yMax: top * 20, yTicks: Math.min(10, top - low), dec: 0, xMax, band: [98, 102], marks }); }
    else { const e = Math.max(b * 3, Math.abs(hi), Math.abs(lo)) * 1.15; VP.chart($('#stepChart'), series, { yMin: -e, yMax: e, yTicks: 6, dec: 2, xMax, band: [-b, b], marks }); }
    VP.html($('#result'), '<tr><th>แสดง</th><th>ค่า PID</th><th>ทดสอบบน</th>' + cells(null, unit).map(c => `<th class="n">${c[1]}</th>`).join('') + '<th>เวลา</th></tr>' + (all.map((x, i) => {
      const c = shown.indexOf(x);
      return `<tr><td><input type="checkbox" data-on="${i}" ${x.on ? 'checked' : ''} aria-label="แสดงผลชุดที่ ${i + 1}"> <span class="lamp" style="${c >= 0 ? 'background:' + COLORS[c] : ''}"></span></td><td style="white-space:nowrap">${VP.esc(gains(x))}</td><td>${x.copy ? 'สำเนา' : 'โรงงาน'}</td>${cells(x, unit).map(m => `<td class="n">${m[2]}</td>`).join('')}<td class="dim">${VP.esc(x.at || '')}</td></tr>`;
    }).join('') || '<tr><td colspan="9" class="empty">ยังไม่มีผลทดสอบแบบนี้</td></tr>'));
  }
};
})();
