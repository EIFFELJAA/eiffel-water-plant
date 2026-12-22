/* ติดตามว่าค่าที่คนเพิ่งปรับส่งผลต่อค่าไหนในผัง Overview (ตามความสัมพันธ์ใน core.js) */
(function () {
'use strict';
const LEVEL = ['fv', 'FT101', 'LT601'], CHLORINE = ['D-DP202', 'AT803'];
const pumps = g => [g + 'A', g + 'B'];
/* หยุดปั๊มกลุ่มนี้แล้วค่าไหนเปลี่ยน */
const GROUP = {
  P101: ['PIT101', ...LEVEL, 'D-DP201', 'D-DP202', 'D-DP203'], P601: ['PIT701', 'PIT702', 'LT601', 'LT801', 'fv', 'FT101'], P1001: ['FT1001', 'PIT1001', 'LT801'],
  DP201: ['D-DP201', 'AT201', 'AT501', 'AT801', 'AT802'], DP202: CHLORINE, DP203: ['D-DP203', 'AT802']
};
const LOOP = { LIC601: ['spL', ...LEVEL], AIC803: ['spA', ...CHLORINE] };
const INTERLOCK = { intakeMin: 'P101', fftHH: 'P101', fftMin: 'P601', cwtHH: 'P601', cwtMin: 'P1001' };
const ALL = [...new Set([...Object.keys(GROUP).flatMap(g => [...pumps(g), ...GROUP[g]]), 'M201', 'M301'])];

/* ทุกอย่างที่คนปรับได้: [ชื่อ, ค่า, ค่าที่ได้รับผล] */
function settings(sim) {
  const s = [['START / STOP', sim.bits.SYS_RUN, ALL], ['E-STOP', sim.di.ESTOP_OK, ALL]];
  for (const id in sim.loops) {
    const l = sim.loops[id], out = LOOP[id].slice(1);
    s.push([l.name + ' Setpoint', l.sp, LOOP[id]], [l.name + ' PID', [l.kp, l.ki, l.kd].join(), out], [l.name + ' โหมด', l.mode, out]);
    s.push([l.name + ' Output', l.mode === 'MAN' ? l.out : null, out]); /* ใน AUTO PID เป็นคนเปลี่ยน ไม่ใช่คน */
  }
  for (const g in sim.dose) s.push([VP.label(g) + ' อัตราจ่าย', sim.dose[g], GROUP[g]]);
  for (const g in GROUP) {
    s.push([VP.label(g) + ' Duty', sim.duty[g], [...pumps(g), ...GROUP[g]]]);
    for (const p of pumps(g)) s.push([VP.label(p) + ' ON/OFF', sim.cmd[p], [...pumps(g), ...GROUP[g]]]);
  }
  for (const k in sim.scale) s.push([VP.TAGS[k].name + ' Scaling', sim.scale[k].join(), [k, ...(k === 'LT601' ? LEVEL : k === 'AT803' ? CHLORINE : [])]]);
  s.push(['ความต้องการใช้น้ำ', sim.env.demand, ['FT1001', 'PIT1001', 'LT801', 'PIT701', 'PIT702', 'LT601', 'fv', 'FT101']], ['ความขุ่นน้ำดิบ', sim.env.turb, ['AT001', 'AT501', 'AT801']]);
  for (const k in INTERLOCK) s.push(['Interlock ' + VP.label(INTERLOCK[k]), sim.interlock[k], [...pumps(INTERLOCK[k]), ...GROUP[INTERLOCK[k]]]]);
  return s;
}
const valueOf = (sim, id) => id in VP.TAGS ? sim.pv[id] : id === 'fv' ? sim.ao.FV101 : id.startsWith('D-') ? sim.ao[id.slice(2)] : id === 'spL' ? sim.loops.LIC601.sp : id === 'spA' ? sim.loops.AIC803.sp : sim.di[id + '_FB'] ? 1 : 0;
const step = id => id in VP.TAGS ? 10 ** -(id === 'AT802' || id === 'AT201' ? 2 : VP.TAGS[id].dec) : id.startsWith('sp') ? 0.01 : 1;
const IDS = [...new Set([...ALL, 'spL', 'spA', 'AT001'])];
const snap = sim => Object.fromEntries(IDS.map(id => [id, valueOf(sim, id)]));

let owner = null, before, values, fault, marks = {}, label = '', changedAt = 0, still = {}, quietFrom = 0;
VP.effects = { label: () => label, of: id => marks[id] };

VP.trackEffects = sim => {
  const now = settings(sim), vals = snap(sim), wall = Date.now();
  if (owner !== sim) { owner = sim; marks = {}; label = ''; }
  else {
    /* เหตุที่ระบบสุ่มให้ฝึกต้องไม่เฉลยตัวเองผ่านแถบสี */
    const hit = sim.fault === fault ? now.filter((x, i) => x[1] !== before[i][1] && x[1] !== null && !(before[i][1] === null && x[0].endsWith('Output'))) : [];
    if (hit.length) {
      if (wall - changedAt > 2000) marks = {}; /* ลากแถบเลื่อนต่อเนื่องนับเป็นการปรับครั้งเดียว */
      for (const h of hit) for (const id of h[2]) if (!marks[id]) marks[id] = { base: values[id], dir: 0 };
      label = hit[0][0]; changedAt = wall; still = vals; quietFrom = sim.t;
    }
  }
  for (const id in marks) { const d = vals[id] - marks[id].base; marks[id].dir = Math.abs(d) >= step(id) * 0.99 ? Math.sign(d) : 0; }
  /* จบเมื่อทุกค่านิ่งแล้ว 15 วินาทีจำลอง และแสดงให้เห็นอย่างน้อย 6 วินาทีจริง */
  if (label) {
    if (Object.keys(marks).some(id => Math.abs(vals[id] - still[id]) >= step(id))) { still = vals; quietFrom = sim.t; }
    if (sim.t - quietFrom > 15 && wall - changedAt > 6000) { marks = {}; label = ''; }
  }
  before = now; values = vals; fault = sim.fault;
};
})();
