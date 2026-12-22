/* การสื่อสาร SCADA ↔ PLC: หน้าจออ่านโรงงานผ่าน VP.hmi() และสั่งผ่าน VP.send()
   สายดี = เห็นค่าจริงทันที · สายมีปัญหา = เห็นสำเนาเก่าที่ส่งมาถึง · PLC เดินต่อเองเสมอ */
(function () {
'use strict';
const VP = window.VP;
const c = VP.comm = { down: false, latency: 0, loss: 0, timeout: 5, state: 'OK', age: 0, sent: 0, lost: 0, rejected: 0, log: [] };
let queue = [], shown = null, view = null, lastRx = Date.now(), lostSince = 0, owner = null;
const clean = () => !c.down && !c.latency && !c.loss;
const FLAT = ['pv', 'bad', 'ai', 'ao', 'pos', 'di', 'dout', 'bits', 'acc', 'cmd', 'duty', 'dose', 'hours', 'starts', 'steadyFor', 'sigLoss', 'interlock', 'scale'];

function snapshot(sim) {
  const s = { t: sim.t, bwAuto: sim.bwAuto, stepT: sim.stepT, events: sim.events.slice(), alarmLog: sim.alarmLog.map(a => Object.assign({}, a)), alarms: sim.alarms.map(a => Object.assign({}, a)), loops: {} };
  for (const k of FLAT) s[k] = Object.assign({}, sim[k]);
  for (const k in sim.loops) s.loops[k] = Object.assign({}, sim.loops[k]);
  s.stepOf = () => sim.stepOf(s.bits); s.bwStep = () => sim.bwStep(s.bits);
  s.run = g => s.dout[g + 'A'] || s.dout[g + 'B']; s.loopEnabled = id => s.run(id === 'LIC601' ? 'P101' : 'DP202');
  return Object.assign(Object.create(sim), s);
}
const note = msg => { c.log.unshift({ at: new Date().toLocaleTimeString('en-GB'), msg }); c.log.length = Math.min(c.log.length, 30); };
const COMM_ALARM = () => ({ id: 'COMM', pri: 'HIGH', msg: 'ติดต่อ PLC ไม่ได้ ค่าบนจอเป็นค่าเก่า', causes: ['สายเครือข่ายหลุดหรือ switch ดับ', 'ความหน่วงหรือการสูญหายของข้อมูลสูงเกิน Timeout'], t: shown ? shown.t : 0, active: true, acked: true });

/* เรียกทุก 200 ms จาก refresh */
VP.pollComm = () => {
  const sim = VP.sim, now = Date.now();
  if (owner !== sim) { owner = sim; queue = []; shown = null; view = null; lastRx = now; }
  if (clean()) { shown = null; queue = []; lastRx = now; if (VP.speed) c.sent++; }
  else {
    if (!shown) shown = snapshot(sim);
    if (!c.down) { c.sent++; if (Math.random() * 100 < c.loss) c.lost++; else queue.push([now + c.latency, now, snapshot(sim)]); }
    while (queue.length && queue[0][0] <= now) { const q = queue.shift(); shown = q[2]; lastRx = now; shown.sentAt = q[1]; }
  }
  c.age = clean() ? 0 : (now - (shown.sentAt || lastRx)) / 1000;
  const state = now - lastRx > c.timeout * 1000 ? 'LOST' : clean() ? 'OK' : c.down ? 'WAIT' : 'SLOW';
  if (state === 'LOST' && c.state !== 'LOST') { lostSince = lastRx; note('Communication Timeout: ไม่ได้รับข้อมูลเกิน ' + c.timeout + ' วินาที'); }
  if (c.state === 'LOST' && state !== 'LOST') { const s = Math.round((now - lostSince) / 1000); note('เชื่อมต่อได้อีกครั้ง ขาดไป ' + s + ' วินาที'); sim.log('SCADA เชื่อมต่อ PLC ได้อีกครั้ง ขาดไป ' + s + ' วินาที'); }
  c.state = state;
  view = null;
};
VP.hmi = () => {
  if (!shown) return VP.sim;
  if (!view) {
    view = Object.create(shown);
    view.history = VP.sim.history.filter(h => h.t <= shown.t);
    view.alarms = c.state === 'LOST' ? [COMM_ALARM(), ...shown.alarms] : shown.alarms;
  }
  return view;
};
/* คำสั่งจากหน้าจอ: คืน false เมื่อส่งไม่ถึง PLC */
VP.send = fn => {
  const lost = c.down || c.state === 'LOST';
  if (lost) { c.rejected++; note('คำสั่งไม่ถึง PLC'); VP.notify('<b>สั่งไม่ได้</b> คำสั่งไม่ถึง PLC เพราะการสื่อสารขาด'); return false; }
  /* ข้อมูลหายระหว่างทาง: ส่งซ้ำอีกครั้งหลัง 1 วินาที */
  const wait = c.latency + (Math.random() * 100 < c.loss ? 1000 : 0), sim = VP.sim;
  if (wait) setTimeout(() => { if (sim === VP.sim && !c.down) fn(); }, wait); else fn();
  return true;
};
VP.setComm = o => {
  if (o.down && !c.down) { if (clean()) { shown = snapshot(VP.sim); shown.sentAt = lastRx = Date.now(); } queue = []; note('PLC Disconnect: ตัดสายเครือข่าย'); }
  if (o.down === false && c.down) { lastRx = Math.max(lastRx, Date.now() - c.timeout * 900); note('ต่อสายเครือข่ายแล้ว'); }
  Object.assign(c, o);
};
VP.resetComm = () => { VP.setComm({ down: false, latency: 0, loss: 0, timeout: 5 }); Object.assign(c, { sent: 0, lost: 0, rejected: 0 }); };
})();
