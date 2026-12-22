/* วัดผล PID: ใช้ตัวเดียวกันทั้งทดสอบบนโรงงานจำลองที่เดินอยู่ และทดสอบเทียบบนสำเนา — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP;
VP.STEP = { LIC601: { def: 0.4, range: [0.1, 1], max: 3.2, band: 0.02 }, AIC803: { def: 0.3, range: [0.1, 0.6], max: 1.4, band: 0.025 } };
const LIMIT = 600, HOLD = 40;

/* ค่านิ่งพอที่จะเริ่มวัดหรือยัง */
VP.isSteady = (sim, id) => {
  const k = sim.loops[id].pv, v = sim.history.slice(-10).map(h => h[k]);
  return v.length === 10 && Math.max(...v) - Math.min(...v) < VP.TAGS[k].range[1] * 0.001;
};
VP.testReady = (sim, id) => sim.loopEnabled(id) && sim.loops[id].mode === 'AUTO' && !sim.bad[sim.loops[id].pv] && sim.bits.ST_RUN && !sim.bits.BW_ACTIVE;

/* kind: 'sp' = เปลี่ยน Setpoint, 'load' = Setpoint เท่าเดิมแต่ความต้องการน้ำเปลี่ยน 25 % */
VP.beginTest = (sim, id, kind, size) => {
  const l = sim.loops[id], y0 = sim.pv[l.pv], r = { loop: id, kind, y0, t: 0, peak: 0, lastOut: 0, iae: 0, t10: null, t90: null, end: y0, data: [[0, y0]], g: { kp: l.kp, ki: l.ki, kd: l.kd } };
  if (kind === 'sp') r.sp = l.sp = Math.round((y0 + size <= VP.STEP[id].max ? y0 + size : y0 - size) * 100) / 100;
  else { r.sp = l.sp; r.d0 = sim.env.demand; sim.setEnv('demand', r.d0 <= 200 ? r.d0 * 1.25 : r.d0 * 0.75); }
  r.d1 = sim.env.demand; r.band = kind === 'sp' ? Math.abs(r.sp - y0) * 0.02 : VP.STEP[id].band;
  return r;
};
/* เรียกหลังทุก sim.step · จบแล้วคืน true */
VP.trackTest = (sim, r, dt) => {
  const l = sim.loops[r.loop], pv = sim.pv[l.pv];
  if (!VP.testReady(sim, r.loop) || l.sp !== r.sp || sim.env.demand !== r.d1 || ['kp', 'ki', 'kd'].some(k => l[k] !== r.g[k])) {
    r.done = r.aborted = true; if (r.kind === 'load' && sim.env.demand === r.d1) sim.setEnv('demand', r.d0); return true;
  }
  r.t += dt; r.end = pv; r.iae += Math.abs(r.sp - pv) * dt;
  if (r.kind === 'sp') {
    const step = r.sp - r.y0, frac = (pv - r.y0) / step;
    r.peak = Math.max(r.peak, (pv - r.sp) * Math.sign(step));
    if (r.t10 === null && frac >= 0.1) r.t10 = r.t;
    if (r.t90 === null && frac >= 0.9) r.t90 = r.t;
  } else if (Math.abs(pv - r.sp) > Math.abs(r.peak)) r.peak = pv - r.sp;
  if (Math.abs(pv - r.sp) > r.band) r.lastOut = r.t;
  if (Math.floor(r.t) > r.data.length - 1) r.data.push([r.data.length, pv]);
  /* โหลดใช้เวลาส่งผลมาถึง loop จึงรอนานกว่า */
  if (r.t - r.lastOut >= HOLD && r.t >= (r.kind === 'load' ? 120 : 0)) { r.done = r.settled = true; }
  else if (r.t >= LIMIT) { r.done = true; r.settled = false; }
  if (r.done && r.kind === 'load') sim.setEnv('demand', r.d0);
  return !!r.done;
};
VP.metrics = r => ({
  rise: r.kind === 'sp' && r.t90 !== null ? r.t90 - r.t10 : null,
  over: r.kind === 'sp' ? r.peak / Math.abs(r.sp - r.y0) * 100 : null,
  dev: r.kind === 'load' ? Math.abs(r.peak) : null,
  settle: r.done && r.settled ? r.lastOut : null, sse: Math.abs(r.sp - r.end), iae: r.iae
});
/* ทดสอบบนโรงงานสำเนา ไม่กระทบโรงงานที่เดินอยู่ */
VP.offlineTest = (id, gains, kind, size) => {
  const sim = VP.createSim();
  sim.setGains(id, gains);
  for (let i = 0; i < 1500; i++) sim.step(0.1);
  if (!VP.testReady(sim, id)) return null;
  const r = VP.beginTest(sim, id, kind, size);
  do sim.step(0.1); while (!VP.trackTest(sim, r, 0.1));
  return r.aborted ? null : r;
};
})();
