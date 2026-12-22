/* PID Tuning: step test, overshoot, settling time */
(function () {
'use strict';
const { $, $$, fmt, val, text } = VP;
let loopId = 'LIC601', test = null, pending = null, runs = [], message = '', isErr = false;
const PRESETS = {
  LIC601: { 'P อย่างเดียว': [3, 0, 0], 'PI': [3, 0.08, 0], 'PID (ค่าเริ่มต้น)': [3, 0.08, 6], 'แรงเกินไป': [8, 0.8, 0] },
  AIC803: { 'P อย่างเดียว': [1.5, 0, 0], 'PI': [1.5, 0.12, 0], 'PID (ค่าเริ่มต้น)': [1.5, 0.12, 3], 'แรงเกินไป': [6, 1, 0] }
};
const STEP = { LIC601: { def: 0.4, range: [0.1, 1], max: 3.2 }, AIC803: { def: 0.3, range: [0.1, 0.6], max: 1.4 } };
const GAIN = { kp: ['Kp', 10, 0.1], ki: ['Ki', 1, 0.01], kd: ['Kd', 20, 0.5] };
const COLORS = ['#1f5fa8', '#a86400', '#7a3e9d'];
const say = (t, bad) => { message = t; isErr = !!bad; };

VP.resetHooks.push(() => { test = pending = null; runs = []; say(''); });

/* บันทึกทุก scan แม้ผู้ใช้ย้ายไปหน้าอื่น */
VP.hooks.push((sim, dt) => {
  if (pending) waitSteady(sim, dt);
  if (!test || test.done) return;
  const l = sim.loops[test.loop], pv = sim.pv[l.pv];
  if (!sim.loopEnabled(test.loop) || l.mode !== 'AUTO' || sim.bad[l.pv] || l.sp !== test.sp) {
    test.done = test.aborted = true; say('ยกเลิกการทดสอบ เพราะปั๊มหยุด, เปลี่ยนโหมดหรือ Setpoint, หรือ sensor เสีย', true); return;
  }
  test.t += dt;
  const step = test.sp - test.y0;
  test.peak = Math.max(test.peak, (pv - test.sp) * Math.sign(step));
  if (Math.abs(pv - test.sp) > Math.abs(step) * 0.02) test.lastOut = test.t;
  if (Math.floor(test.t) > test.data.length - 1) test.data.push([test.data.length, pv]);
  if (test.t - test.lastOut >= 40) { test.done = test.settled = true; say('ทดสอบเสร็จ'); }
  else if (test.t >= 600) { test.done = true; test.settled = false; say('ครบ 600 วินาทีแล้วค่ายังไม่นิ่ง'); }
});

/* เริ่มวัดเมื่อค่านิ่งแล้วเท่านั้น ไม่งั้น Overshoot จะรวมการแกว่งเดิมเข้าไปด้วย */
const steady = sim => {
  const k = sim.loops[loopId].pv, v = sim.history.slice(-10).map(h => h[k]);
  return Math.max(...v) - Math.min(...v) < VP.TAGS[k].range[1] * 0.001;
};
function waitSteady(sim, dt) {
  pending.t += dt;
  if (steady(sim)) { const size = pending.size; pending = null; begin(sim, size); }
  else if (pending.t > 400) { pending = null; say('ค่าไม่ยอมนิ่ง ลองใช้ค่าตัวอย่าง PID (ค่าเริ่มต้น) ก่อนแล้วทดสอบใหม่', true); }
}
function start(sim) {
  const l = sim.loops[loopId], raw = $('#stepSize').value, size = Number(raw), [lo, hi] = STEP[loopId].range;
  if (!sim.loopEnabled(loopId) || l.mode !== 'AUTO' || sim.bad[l.pv]) return say('เริ่มไม่ได้ ต้อง START โรงงาน, ให้ ' + l.name + ' อยู่ใน AUTO และ sensor ปกติ', true);
  if (!(size >= lo && size <= hi)) return say('ขนาด step ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi, true);
  if (test && !test.done) { test.done = test.aborted = true; }
  if (steady(sim)) begin(sim, size);
  else { pending = { size, t: 0 }; say('รอให้ค่านิ่งก่อน แล้วจะเริ่มทดสอบให้เอง'); }
}
function begin(sim, size) {
  const l = sim.loops[loopId];
  if (!sim.loopEnabled(loopId) || l.mode !== 'AUTO' || sim.bad[l.pv]) return say('เริ่มไม่ได้ เพราะ loop ไม่พร้อมทำงาน', true);
  const y0 = sim.pv[l.pv], sp = Math.round((y0 + size <= STEP[loopId].max ? y0 + size : y0 - size) * 100) / 100;
  l.sp = sp;
  test = { loop: loopId, y0, sp, t: 0, peak: 0, lastOut: 0, data: [[0, y0]], gains: `Kp ${l.kp}  Ki ${l.ki}  Kd ${l.kd}`, g: { kp: l.kp, ki: l.ki, kd: l.kd } };
  runs = [test, ...runs.filter(r => r.done && !r.aborted)].slice(0, 3);
  say(VP.speed < 5 ? 'กำลังทดสอบ เลือกความเร็ว 20x ด้านล่างเพื่อรอผลเร็วขึ้น' : 'กำลังทดสอบ');
}
const over = r => r.peak / Math.abs(r.sp - r.y0) * 100;

/* อ่านผลเป็นคำแนะนำ */
function advice(r) {
  if (!r) return 'กด "เริ่ม Step Test" เพื่อดูว่าค่า PID ชุดนี้ตอบสนองอย่างไร';
  if (!r.done) return 'กำลังวัด รอจนเส้นนิ่งในแถบเขียว';
  const o = over(r), off = Math.abs(r.data[r.data.length - 1][1] - r.sp) / Math.abs(r.sp - r.y0) * 100;
  if (!r.settled) return r.g.ki === 0 && o < 5 && off > 2 ? 'ค่าค้างไม่ถึงเป้า ลองเพิ่ม Ki เพื่อกำจัด error ที่ค้าง' : 'ค่าแกว่งไม่หยุด ลองลด Ki แล้วลด Kp';
  if (o > 25) return 'Overshoot สูง ลองลด Ki หรือเพิ่ม Kd';
  if (o > 10) return 'ใช้งานได้ ถ้าอยากให้เลยเป้าน้อยลง ลองลด Ki เล็กน้อย';
  return 'ตอบสนองดี เลยเป้าน้อย ถ้าอยากให้เร็วขึ้น ลองเพิ่ม Kp ทีละน้อย';
}

const explain = () => `<section class="panel explain"><h2>หน้าที่ของแต่ละค่า</h2><div class="scroll"><table><tr><th></th><th>ปรับเพื่อ</th><th>เพิ่มแล้ว</th><th>ลดแล้ว</th><th>ควรรู้</th></tr>${['kp', 'ki', 'kd'].map(k => { const d = VP.TIPS[k]; return `<tr><td>${GAIN[k][0]}</td><td>${d.why}</td><td>${d.up}</td><td>${d.down}</td><td>${d.note}</td></tr>`; }).join('')}
  <tr><td>ลำดับ</td><td colspan="4">ตั้ง Ki และ Kd เป็น 0 แล้วเพิ่ม Kp จนเร็วพอและเริ่มแกว่งเล็กน้อย จากนั้นเพิ่ม Ki จนค่าไม่ค้างต่ำกว่าเป้า ถ้ายังเลยเป้ามากค่อยเพิ่ม Kd</td></tr></table></div></section>`;
VP.screens.tuning = {
  title: 'PID Tuning', heading: 'จูน PID', 
  mount(el, sim) {
    const l = sim.loops[loopId], s = STEP[loopId], unit = VP.TAGS[l.pv].unit;
    el.innerHTML = `<div class="stackv"><div class="cols side"><section class="panel"><h2>ตั้งค่า</h2><div class="body">
        <div class="field" data-tip="loopsel"><label class="cap q" for="loopSel">Loop</label><select id="loopSel" style="width:100%"><option value="LIC601">LIC-601 ระดับถังพัก</option><option value="AIC803">AIC-803 คลอรีนคงเหลือ</option></select></div>
        ${Object.entries(GAIN).map(([k, [n, max, st]]) => `<div class="field gain" data-tip="${k}"><label class="cap q" for="${k}">${n}</label><input type="range" data-r="${k}" min="0" max="${max}" step="${st}" value="${l[k]}" aria-label="${n}"><input type="number" id="${k}" min="0" step="${st}" value="${l[k]}"></div>`).join('')}
        <div class="field" data-tip="preset"><div class="cap q">ค่าตัวอย่าง</div><div class="row">${Object.keys(PRESETS[loopId]).map(n => `<button data-preset="${n}">${n}</button>`).join('')}</div></div>
        <div class="field" data-tip="step"><label class="cap q" for="stepSize">ขนาด Step (${unit})</label><input type="number" id="stepSize" value="${s.def}" min="${s.range[0]}" max="${s.range[1]}" step="0.1"></div>
        <div class="field"><button id="startTest" class="go" data-tip="steptest" style="width:100%">เริ่ม Step Test</button></div>
        <p id="msg" class="field" role="status"></p></div></section>
      <div class="stackv"><section class="panel"><h2>ผลตอบสนอง <small id="pvNow"></small></h2>
        <div class="results"><div data-tip="overshoot"><span class="dim q">Overshoot</span><div class="big" id="rO"></div></div><div data-tip="settling"><span class="dim q">Settling Time</span><div class="big" id="rS"></div></div><div style="flex:2"><span class="dim">อ่านผล</span><div id="advice"></div></div></div>
        <div class="body"><div class="dim">% ของ step (0 = ค่าเริ่ม, 100 = Setpoint, แถบเขียว = ±2 %)</div><canvas id="stepChart" style="height:330px"></canvas></div></section>
        <section class="panel"><h2>3 ครั้งล่าสุด</h2><div class="scroll"><table id="result"></table></div></section></div></div>
      ${explain()}</div>`;
    $('#loopSel').value = loopId;
    $('#loopSel').onchange = e => { loopId = e.target.value; runs = []; test = pending = null; say(''); this.mount(el, sim); this.update(sim); };
    const fill = () => { for (const k in GAIN) { $('#' + k).value = l[k]; $(`[data-r=${k}]`).value = l[k]; } };
    const apply = g => { const ok = sim.setGains(loopId, g); if (ok) { VP.save(); say('ใช้ค่าใหม่แล้ว'); } else say('ค่าต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป จึงใช้ค่าเดิม', true); fill(); this.update(sim); };
    const read = () => ({ kp: $('#kp').value, ki: $('#ki').value, kd: $('#kd').value });
    for (const k in GAIN) {
      $('#' + k).onchange = () => apply(read());
      const r = $(`[data-r=${k}]`); r.oninput = () => { $('#' + k).value = r.value; }; r.onchange = () => apply(read());
    }
    $('#startTest').onclick = () => { start(sim); this.update(sim); };
    $$('[data-preset]', el).forEach(b => b.onclick = () => { const [kp, ki, kd] = PRESETS[loopId][b.dataset.preset]; apply({ kp, ki, kd }); });
  },
  update(sim) {
    const l = sim.loops[loopId], shown = runs.filter(r => !r.aborted), r = shown[0];
    text($('#pvNow'), 'PV ' + val(sim, l.pv) + ', SP ' + l.sp + ', OP ' + fmt(l.out, 0) + ' %');
    text($('#msg'), message); $('#msg').className = 'field ' + (isErr ? 'err' : 'dim');
    text($('#rO'), r ? fmt(over(r)) + ' %' : '-');
    text($('#rS'), !r ? '-' : !r.done ? 'กำลังวัด' : r.settled ? fmt(r.lastOut, 0) + ' s' : '> 600 s');
    text($('#advice'), advice(r));
    /* แปลงเป็น % ของ step เพื่อเทียบการทดสอบที่ขึ้นและลงได้ในกราฟเดียว · เส้นล่าสุดวาดทับบนสุด */
    const pct = (x, v) => (v - x.y0) / (x.sp - x.y0) * 100;
    const xMax = Math.max(60, ...shown.map(x => x.data.length - 1));
    const series = shown.map((x, i) => ({ label: x.gains, color: COLORS[i], data: x.data.map(([t, v]) => [t, pct(x, v)]) })).reverse();
    series.push({ label: 'เป้าหมาย', color: '#1a1e20', dash: true, data: [[0, 100], [xMax, 100]] });
    const top = Math.max(140, ...series.map(s => Math.max(...s.data.map(p => p[1])))), low = Math.min(0, ...series.map(s => Math.min(...s.data.map(p => p[1]))));
    VP.chart($('#stepChart'), series, {
      yMin: Math.floor(low / 20) * 20, yMax: Math.ceil(top / 20) * 20, yTicks: Math.ceil(top / 20) - Math.floor(low / 20), dec: 0, xMax, band: [98, 102],
      marks: r && r.settled ? [{ x: r.lastOut, color: '#23633a', label: 'นิ่งที่ ' + fmt(r.lastOut, 0) + ' s' }] : []
    });
    VP.html($('#result'), '<tr><th>ค่า PID</th><th>Step</th><th class="n">Overshoot</th><th class="n">Settling Time</th></tr>' + (shown.map((x, i) =>
      `<tr><td><span class="lamp" style="background:${COLORS[i]}"></span>${x.gains}</td><td>${fmt(x.y0, 2)} → ${x.sp}</td><td class="n">${fmt(over(x))} %</td>
      <td class="n">${!x.done ? 'กำลังวัด' : x.settled ? fmt(x.lastOut, 0) + ' s' : '> 600 s'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">ยังไม่มีผลทดสอบ</td></tr>'));
  }
};
})();
