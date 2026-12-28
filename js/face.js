/* Equipment Faceplate: คลิกอุปกรณ์ที่มี data-face="id" ในผัง */
(function () {
'use strict';
const { $, $$, fmt, val, text, esc } = VP;
let box, open = null, spec = null, from = null;

const bit = (on, yes, no, cls = 'on') => ({ t: on ? yes : no, lamp: on ? cls : '' });
const row = (label, fn) => ({ label, fn });
const fault = (s, m) => s.di[m + '_OL'] ? { t: 'Overload', lamp: 'bad' } : s.bits[m + '_FAIL'] ? { t: 'ไม่มี Feedback', lamp: 'bad' } : { t: 'ไม่มี', lamp: '' };
const motorRows = m => [
  ['Command (PLC สั่ง)', s => bit(s.dout[m], 'เดิน', 'หยุด')], ['Feedback (หน้างาน)', s => bit(s.di[m + '_FB'], 'เดิน', 'หยุด')], ['Fault', s => fault(s, m)],
  ['ชั่วโมงเดิน', s => ({ t: fmt(s.hours[m], 2) + ' h' })], ['สตาร์ท', s => ({ t: s.starts[m] + ' ครั้ง' })]
];
const PROCESS = {
  P101: [['FT-101', 'FT101'], ['PIT-101', 'PIT101']], P601: [['PIT-701', 'PIT701'], ['LT-601', 'LT601']], P1001: [['FT-1001', 'FT1001'], ['PIT-1001', 'PIT1001']],
  DP201: [['AIT-201', 'AT201'], ['AIT-501', 'AT501']], DP202: [['AIT-803', 'AT803']], DP203: [['AIT-802', 'AT802']]
};
const tagRow = ([n, k]) => row(n, s => ({ t: val(s, k), bad: s.bad[k] }));
const lock = perm => perm.map(p => { const nc = p[0] === '!', k = nc ? p.slice(1) : p; return { k, nc, label: nc ? 'ไม่ได้อยู่ใน ' + k + ' ' + VP.STEPS[k].name : VP.bitText(k) }; });
const RESET = '<button data-fc="reset" data-tip="reset">RESET</button>';

function build(id) {
  const g = VP.GROUPS.find(x => x.id === id);
  if (g) return {
    title: VP.label(id), sub: g.name, pair: id, rows: [...(id === 'P601' ? [row('ความเร็วรอบ', s => ({ t: fmt(s.pos.SC601, 0) + ' %' }))] : []), ...(id.startsWith('DP') ? [row('อัตราจ่าย', s => ({ t: fmt(s.ao[id], 0) + ' %' }))] : []), ...PROCESS[id].map(tagRow)],
    locks: lock(g.perm), trend: PROCESS[id][0][1],
    controls: `<div class="row"><span>Duty</span><span class="seg" data-tip="duty"><button data-fc="duty:A">A</button><button data-fc="duty:B">B</button></span>${RESET}</div>` + (id in VP.sim.dose ? `<label class="field" data-tip="dose_${id}"><span class="cap"><span class="q">อัตราจ่าย</span></span><input type="range" min="0" max="100" value="${VP.sim.dose[id]}" data-dose2="${id}"></label>` : id === 'DP202' ? '<p class="dim">อัตราจ่ายสั่งโดย AIC-803</p>' : id === 'P601' ? '<p class="dim">ความเร็วรอบสั่งตามระดับถังน้ำใส LT-801</p>' : '')
  };
  if (VP.MIXERS.includes(id)) return { title: VP.label(id), sub: 'ใบกวน', rows: motorRows(id).map(r => row(...r)), locks: lock(['EN_MIX']), controls: `<div class="row">${RESET}</div>` };
  if (id === 'FV101') return {
    title: 'FV-101', sub: 'วาล์วควบคุมน้ำดิบ', trend: 'FT101',
    rows: [row('Command (PLC สั่ง)', s => ({ t: fmt(s.ao.FV101, 0) + ' %' })), row('Feedback (ตำแหน่งจริง)', s => ({ t: fmt(s.pos.FV101, 0) + ' %', bad: Math.abs(s.pos.FV101 - s.ao.FV101) > 15 })), row('ต่างกัน', s => ({ t: fmt(Math.abs(s.pos.FV101 - s.ao.FV101), 0) + ' %' })), row('โหมด', s => ({ t: s.loops.LIC601.mode === 'MAN' ? 'MANUAL' : 'AUTO (LIC-601)' })), tagRow(['FT-101', 'FT101'])],
    locks: [{ fn: s => s.run('P101'), label: 'P-101 เดินอยู่ (ปั๊มหยุดวาล์วจะปิด)' }], controls: mode('LIC601') + '<label class="field" data-tip="out_LIC601"><span class="cap"><span class="q">สั่งเปิดวาล์ว (MANUAL)</span></span><input type="range" min="0" max="100" data-out2="LIC601"></label>'
  };
  if (id === 'XV1001') return { title: 'XV-1001', sub: 'วาล์วเบี่ยงน้ำ', rows: [row('ตำแหน่ง', s => bit(s.dout.XV1001, 'เบี่ยงกลับบ่อน้ำดิบ', 'จ่ายให้ชุมชน', 'warn')), ...['AT801', 'AT803', 'AT802'].map(k => tagRow([VP.TAGS[k].name, k]))], locks: lock(['TURB_OK', 'CL_OK', 'PH_OK']), controls: '<p class="dim">PLC สั่งเองเมื่อคุณภาพไม่ผ่านเกิน 10 วินาที และจ่ายต่อเมื่อผ่านครบ 10 วินาที แก้เกณฑ์ได้ใน Engineering</p>' };
  if (id === 'F701') return { title: 'F-701', sub: 'กรองทราย', trend: 'DP701', rows: [row('ΔP กรองทราย', s => ({ t: fmt(s.pv.PIT701 - s.pv.PIT702, 2) + ' bar', bad: s.bits.DP_HIGH })), row('ต้องล้างเมื่อเกิน', s => ({ t: s.interlock.dpMax + ' bar' })), row('Backwash', s => s.bwStep() ? { t: s.bwStep() + ' ' + VP.STEPS[s.bwStep()].name, lamp: 'on' } : { t: 'ไม่ได้ล้าง', lamp: '' })], locks: lock(['ST_RUN', 'BW_READY']), controls: '<div class="row"><button data-fc="bw" data-tip="bw">เริ่ม Backwash</button><a class="lnk" href="#sequence">เปิดหน้า Sequence</a></div>' };
  if (VP.sim.loops[id]) {
    const l = VP.sim.loops[id], u = VP.TAGS[l.pv].unit;
    return { title: l.name, sub: l.title, trend: l.pv, rows: [row('PV', s => ({ t: val(s, l.pv), bad: s.bad[l.pv] })), row('SP', s => ({ t: fmt(s.loops[id].sp, 2) + ' ' + u })), row('OP', s => ({ t: fmt(s.ao[l.ao], 0) + ' %' }))], controls: mode(id) + `<div class="row field" data-tip="sp_${id}"><span class="q">Setpoint</span><input type="number" step="0.1" id="fsp" value="${l.sp}">${u}<button data-fc="sp">ตั้งค่า</button></div><p id="fnote" class="field" role="status"></p><a class="lnk" href="#tuning">เปิดหน้า PID Tuning</a>` };
  }
  const t = VP.TAGS[id]; if (!t) return null;
  const n = VP.NORMAL[id];
  return { title: t.name, sub: VP.sim.desc[id], trend: id, rows: [
    row('ค่าที่อ่านได้', s => ({ t: val(s, id), bad: s.bad[id] })), row('สัญญาณ', s => ({ t: fmt(s.ai[id], 2) + ' mA' })), row('Signal', s => s.bad[id] ? { t: 'ผิดปกติ', lamp: 'bad' } : { t: 'ปกติ', lamp: 'on' }),
    row('ช่วงปกติ', () => ({ t: n ? n[0] + '–' + n[1] + ' ' + t.unit : 'ไม่ได้กำหนด' })), row('Scaling 4–20 mA', s => ({ t: s.scale[id].join('–') + ' ' + t.unit })),
    row('Alarm', s => { const a = s.alarms.find(x => x.active && (x.id === 'SIG_' + id || x.id.startsWith(id + '_') || x.id === { AT501: 'TURB501', AT801: 'TURB801', AT802: 'PH', AT803: 'CL2' }[id])); return a ? { t: a.msg, lamp: 'bad' } : { t: 'ไม่มี', lamp: '' }; })] };
}
const mode = id => `<div class="row"><span>โหมด</span><span class="seg"><button data-fc="mode:${id}:AUTO" data-tip="auto">AUTO</button><button data-fc="mode:${id}:MAN" data-tip="man">MANUAL</button></span></div>`;

function show(id, at) {
  const s = build(id); if (!s) return;
  open = id; spec = s; from = at;
  const pair = s.pair ? `<table class="ab"><tr><th></th><th>${s.title}A</th><th>${s.title}B</th></tr>${motorRows(s.pair + 'A').map((r, i) => `<tr><td>${r[0]}</td><td data-ab="A${i}"></td><td data-ab="B${i}"></td></tr>`).join('')}<tr data-tip="cmd"><td>อนุญาตให้เดิน</td><td><button data-fc="cmd:A"></button></td><td><button data-fc="cmd:B"></button></td></tr></table>` : '';
  box.innerHTML = `<h2>${esc(s.title)} <small>${esc(s.sub)}</small><button id="faceClose" aria-label="ปิด">ปิด</button></h2><div class="scroll">${pair}<table>${s.rows.map((r, i) => `<tr><td>${r.label}</td><td class="n" data-row="${i}"></td></tr>`).join('')}</table>
    ${s.locks ? `<h3>Interlock</h3><ul>${s.locks.map((l, i) => `<li data-lock="${i}"><span class="lamp"></span>${esc(l.label)}</li>`).join('')}</ul>` : ''}${s.trend ? '<h3>5 นาทีล่าสุด</h3><canvas></canvas>' : ''}<div class="body">${s.controls || ''}</div></div>`;
  box.hidden = false; box.setAttribute('aria-label', s.title);
  const r = at.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, top = $('header').getBoundingClientRect().bottom + 6, low = innerHeight - 58;
  const right = r.right + 12 + w < innerWidth ? r.right + 12 : r.left - w - 12;
  box.style.left = Math.max(6, Math.min(innerWidth - w - 6, right)) + 'px'; box.style.top = Math.max(top, Math.min(low - h, r.top - 30)) + 'px';
  VP.updateFace(); $('#faceClose').focus({ preventScroll: true });
}
const close = () => { if (!open) return; open = spec = null; box.hidden = true; box.textContent = ''; if (from && from.isConnected) from.focus({ preventScroll: true }); };

const paint = (td, v) => { if (!td) return; VP.html(td, (v.lamp !== undefined ? `<span class="lamp ${v.lamp}"></span>` : '') + esc(v.t)); td.classList.toggle('err', !!v.bad); };
VP.updateFace = () => {
  if (!open) return;
  const s = VP.hmi(), sp = spec;
  sp.rows.forEach((r, i) => paint($(`[data-row="${i}"]`, box), r.fn(s)));
  if (sp.pair) for (const x of 'AB') motorRows(sp.pair + x).forEach((r, i) => paint($(`[data-ab="${x}${i}"]`, box), r[1](s)));
  if (sp.locks) sp.locks.forEach((l, i) => { const ok = l.fn ? !!l.fn(s) : l.nc ? !s.bits[l.k] : !!s.bits[l.k], li = $(`[data-lock="${i}"]`, box); li.firstChild.className = 'lamp ' + (ok ? 'on' : 'warn'); li.classList.toggle('stop', !ok); });
  for (const b of $$('[data-fc]', box)) {
    const [k, a, m] = b.dataset.fc.split(':');
    if (k === 'cmd') { const on = s.cmd[sp.pair + a]; text(b, on ? 'ON' : 'OFF'); b.classList.toggle('sure', !on); b.setAttribute('aria-pressed', on); }
    if (k === 'duty') b.classList.toggle('sel', s.duty[sp.pair] === a);
    if (k === 'mode') b.classList.toggle('sel', s.loops[a].mode === m);
    if (k === 'bw') b.disabled = !s.bits.ST_RUN || !!s.bwStep();
  }
  const out = $('[data-out2]', box); if (out) { const l = s.loops[out.dataset.out2]; out.disabled = l.mode !== 'MAN'; if (out !== document.activeElement || out.disabled) out.value = l.out; }
  const ds = $('[data-dose2]', box); if (ds && ds !== document.activeElement) ds.value = s.dose[ds.dataset.dose2];
  const cv = $('canvas', box);
  if (cv) { const d = s.history.slice(-300), k = sp.trend, max = k === 'DP701' ? 3 : VP.TAGS[k].range[1], v = d.map(h => h[k]), hi = Math.max(...v), lo = Math.min(...v), pad = Math.max((hi - lo) * 0.2, max * 0.02); VP.chart(cv, [{ color: '#1f5fa8', data: d.map(h => [h.t, h[k]]) }], { noLegend: true, xMin: d.length ? d[0].t : 0, xFmt: VP.clock, yMin: Math.max(0, lo - pad), yMax: hi + pad, yTicks: 2, dec: max > 50 ? 0 : 2 }); }
};
function act(b) {
  const [k, a, m] = b.dataset.fc.split(':'), sim = VP.sim, g = spec.pair;
  if (k === 'cmd') VP.send(() => { sim.cmd[g + a] = !sim.cmd[g + a]; });
  if (k === 'duty') VP.send(() => { sim.duty[g] = a; });
  if (k === 'mode') VP.send(() => sim.setMode(a, m));
  if (k === 'reset') VP.send(() => { VP.wake(); sim.press('RESET'); });
  if (k === 'bw') VP.send(() => { VP.wake(); sim.press('BW'); });
  if (k === 'sp') { const v = $('#fsp').value, id = open, n = $('#fnote'); if (VP.send(() => { const e = sim.setSp(id, v); if (n.isConnected) { n.className = 'field ' + (e ? 'err' : 'okmsg'); n.textContent = e || 'ตั้งแล้ว'; } })) VP.updateFace(); }
  VP.updateFace();
}
VP.initFace = () => {
  box = document.createElement('section'); box.id = 'face'; box.className = 'panel'; box.hidden = true; box.setAttribute('role', 'dialog'); document.body.append(box);
  const hit = e => e.target.closest && e.target.closest('[data-face]');
  document.addEventListener('click', e => { const el = hit(e); if (el) show(el.dataset.face, el); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); const el = hit(e); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(el.dataset.face, el); } });
  box.addEventListener('click', e => { if (e.target.id === 'faceClose' || e.target.matches('a')) close(); else if (e.target.dataset.fc) act(e.target); });
  box.addEventListener('input', e => { const d = e.target.dataset, v = Number(e.target.value), sim = VP.sim; if (d.dose2) VP.send(() => { sim.dose[d.dose2] = v; }); if (d.out2) VP.send(() => { if (sim.loops[d.out2].mode === 'MAN') sim.loops[d.out2].out = v; }); });
  /* ลากหัวหน้าต่างเพื่อย้าย */
  let grab = null;
  box.addEventListener('pointerdown', e => { if (!e.target.closest('h2') || e.target.closest('button')) return; const r = box.getBoundingClientRect(); grab = [e.clientX - r.left, e.clientY - r.top]; box.setPointerCapture(e.pointerId); e.preventDefault(); });
  box.addEventListener('pointermove', e => { if (!grab) return; box.style.left = Math.max(0, Math.min(innerWidth - 80, e.clientX - grab[0])) + 'px'; box.style.top = Math.max(0, Math.min(innerHeight - 60, e.clientY - grab[1])) + 'px'; });
  box.addEventListener('pointerup', () => { grab = null; });
  VP.resetHooks.push(close);
};
})();
