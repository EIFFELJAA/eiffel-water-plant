/* แกนจำลอง: กระบวนการ, PLC scan, PID, Alarm, Historian — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lag = (cur, target, tau, dt) => cur + (target - cur) * Math.min(1, dt / tau);
const num = v => v !== '' && v !== null && Number.isFinite(Number(v));

VP.createSim = function (saved) {
  const s = {
    t: 0, scale: {}, desc: {}, interlock: Object.assign({}, VP.DEF_INTERLOCK),
    loops: {
      LIC601: { name: 'LIC-601', title: 'ระดับถังพักก่อนกรอง', pv: 'LT601', ao: 'FV101', sp: 2.2, out: 50, i: 50, mode: 'AUTO' },
      AIC803: { name: 'AIC-803', title: 'คลอรีนคงเหลือ', pv: 'AT803', ao: 'DP202', sp: 0.82, out: 50, i: 50, mode: 'AUTO' }
    },
    dose: { DP201: 50, DP203: 50 },
    /* สภาพจริงของโรงงาน (ผู้เรียนมองไม่เห็นโดยตรง) */
    real: { LT001: 3.25, AT001: 18.6, FT101: 200, PIT101: 2.1, AT201: 6.45, AT501: 4.2, LT601: 2.2, PIT701: 2.4, PIT702: 2.3, LT801: 3.65, AT801: 0.18, AT802: 7.24, AT803: 0.82, FT1001: 200, PIT1001: 3.2, valve: 50, clar: 200, cl1: 0.82 },
    sens: {}, pv: {}, ai: {}, bad: {}, ao: { FV101: 50, DP201: 50, DP202: 50, DP203: 50 },
    di: { START_PB: false, STOP_PB: false, RESET_PB: false, ESTOP_OK: true },
    dout: { HORN: false }, bits: { SYS_RUN: true }, cmd: {}, duty: {},
    alarms: [], history: [], events: [], fault: null, steadyFor: { LIC601: 999, AIC803: 999 }
  };
  for (const g of VP.GROUPS) { s.duty[g.id] = 'A'; s.bits[g.id + '_REQ'] = true; }
  for (const m of VP.MOTORS) {
    const on = !m.endsWith('B');
    if (VP.PUMPS.includes(m)) s.cmd[m] = true;
    s.dout[m] = s.di[m + '_FB'] = s.bits[m + '_DO'] = on; s.di[m + '_OL'] = false;
  }
  /* ปั๊มคู่ใดตัวหนึ่งถูกสั่งเดิน / เดินจริง */
  s.run = g => s.dout[g + 'A'] || s.dout[g + 'B'];
  const running = g => s.di[g + 'A_FB'] || s.di[g + 'B_FB'];

  const pulses = {}, timers = {}, fbTimer = {}, lastSp = { LIC601: 2.2, AIC803: 0.82 };
  let histAcc = 1;
  for (const k in VP.TAGS) { s.scale[k] = VP.TAGS[k].range.slice(); s.desc[k] = VP.TAGS[k].desc; s.sens[k] = s.pv[k] = s.real[k]; }
  for (const k in s.loops) { const l = s.loops[k]; Object.assign(l, VP.DEF_GAINS[k]); l.lastPv = s.pv[l.pv]; l.d = 0; }

  const span = k => VP.TAGS[k].range[1];
  s.log = msg => { s.events.unshift({ t: s.t, msg }); s.events.length = Math.min(s.events.length, 100); };
  s.setScale = (k, lo, hi) => {
    if (!VP.TAGS[k] || !num(lo) || !num(hi) || Number(lo) >= Number(hi)) return false;
    s.scale[k] = [Number(lo), Number(hi)]; return true;
  };
  s.setInterlock = (k, v) => {
    if (!(k in VP.DEF_INTERLOCK) || !num(v) || Number(v) < 0 || Number(v) > 5) return false;
    s.interlock[k] = Number(v); return true;
  };
  s.setGains = (id, g) => {
    const l = s.loops[id];
    if (!l || !['kp', 'ki', 'kd'].every(k => num(g[k]) && Number(g[k]) >= 0)) return false;
    l.kp = Number(g.kp); l.ki = Number(g.ki); l.kd = Number(g.kd); return true;
  };
  const err = l => (l.sp - s.pv[l.pv]) / span(l.pv) * 100;
  s.setMode = (id, mode) => {
    const l = s.loops[id];
    if (l.mode !== mode && mode === 'AUTO') l.i = clamp(l.out - l.kp * err(l), 0, 100);
    l.mode = mode;
  };
  s.press = pb => { pulses[pb] = true; s.log('กดปุ่ม ' + pb); };
  s.setEstop = pressed => { s.di.ESTOP_OK = !pressed; s.log(pressed ? 'กด E-STOP' : 'ปลด E-STOP'); };
  s.ack = id => { for (const a of s.alarms) if (id === undefined || a.id === id) a.acked = true; prune(); };

  s.injectFault = id => {
    s.repair();
    if (!VP.FAULTS.some(f => f.id === id)) return false;
    s.fault = id;
    if (id === 'LT601_FROZEN') { s.frozenAt = s.sens.LT601; s.loops.LIC601.sp = 2.8; }
    return true;
  };
  s.diagnose = id => !!s.fault && s.fault === id;
  s.repair = () => { if (s.fault === 'LT601_FROZEN') s.loops.LIC601.sp = 2.2; s.fault = null; };

  /* สิ่งที่ช่างเห็นเมื่อเดินไปดูหน้างาน */
  s.fieldCheck = eq => {
    const r = s.real, f = s.fault;
    const motor = m => {
      if (!s.dout[m]) return 'อุปกรณ์ไม่ได้รับคำสั่งเดิน (ดู Ladder ว่าเงื่อนไขไหนไม่ครบ)' + (f === m + '_OL' ? ' และธง overload relay เด้งออก' : '') + (f === 'P1001A_CONTACTOR' && m === 'P1001A' ? ' · หน้าสัมผัส contactor ไหม้' : '');
      if (f === m + '_MECH') return m.startsWith('DP') ? 'มอเตอร์หมุน แต่ไม่มีสารไหลในท่อจ่าย กระบอกตวงไม่ลดลง' : 'มอเตอร์หมุน แต่เพลาปั๊มนิ่ง ได้ยินเสียงกระแทกที่ coupling';
      return 'เดินปกติ เสียงและอุณหภูมิปกติ';
    };
    switch (eq) {
      case 'P-101A': return motor('P101A');
      case 'DP-201A': return motor('DP201A');
      case 'M-201': return motor('M201');
      case 'P-1001A': return motor('P1001A');
      case 'ท่อน้ำดิบ': return f === 'PIPE_BLOCK' ? 'มีเศษสิ่งสกปรกอัดแน่นที่ตะแกรง ความดันหน้าตะแกรงสูง' : 'ตะแกรงสะอาด ท่อปกติ';
      case 'FV-101': return 'ตัวชี้ตำแหน่งบนวาล์วอ่านได้ ' + r.valve.toFixed(0) + ' % (PLC สั่ง ' + s.ao.FV101.toFixed(0) + ' %)';
      case 'ถังพักก่อนกรอง': return f === 'FFT_LEAK' ? 'พื้นรอบถังเปียก น้ำพุ่งจากรอยเชื่อม' : 'ไม่พบรอยรั่ว พื้นแห้ง';
      case 'LT-601': return f === 'LT601_BREAK' ? 'ขั้วต่อสายสัญญาณหลุด' : 'ไม้วัดระดับข้างถังอ่านได้ ' + r.LT601.toFixed(2) + ' m';
      case 'กรองทราย F-701': return f === 'SF_CLOG' ? 'เกจหน้าถังอ่านความดันสูง ช่องมองเห็นตะกอนสะสมหนา' : 'ชั้นทรายสะอาด เกจปกติ';
      case 'AIT-803': return 'ชุดทดสอบคลอรีนภาคสนามอ่านได้ ' + r.AT803.toFixed(2) + ' mg/L';
      default: return 'ไม่รู้จักอุปกรณ์';
    }
  };

  /* ---------- หน้างาน ---------- */
  function field(dt) {
    const r = s.real, f = s.fault;
    for (const m of VP.MOTORS) {
      s.di[m + '_OL'] = f === m + '_OL';
      s.di[m + '_FB'] = !!(s.dout[m] && f !== m + '_OL' && !(f === 'P1001A_CONTACTOR' && m === 'P1001A'));
    }
    const pumping = g => ['A', 'B'].some(x => s.di[g + x + '_FB'] && f !== g + x + '_MECH');

    r.valve = lag(r.valve, f === 'FV101_STUCK' ? 15 : s.ao.FV101, 2, dt);
    const raw = pumping('P101') && r.LT001 > 0.2 ? 4 * r.valve * (f === 'PIPE_BLOCK' ? 0.25 : 1) : 0;
    r.FT101 = raw;
    r.PIT101 = !running('P101') ? 0 : !pumping('P101') ? 0.1 : f === 'PIPE_BLOCK' ? 3.6 : 2.1;
    r.clar = lag(r.clar, raw, 4, dt);
    const filt = pumping('P601') && r.LT601 > 0.05 ? (f === 'SF_CLOG' ? 120 : 200) : 0;
    const out = pumping('P1001') && r.LT801 > 0.05 ? 200 * r.LT801 / 3.65 : 0;
    r.FT1001 = out;
    r.PIT701 = filt ? (f === 'SF_CLOG' ? 4.3 : 2.4) : 0;
    r.PIT702 = filt ? (f === 'SF_CLOG' ? 1.5 : 2.3) : 0;
    r.PIT1001 = out ? 3.2 : 0;
    const supply = clamp(raw + (3.25 - r.LT001) * 200, 0, 500);
    r.LT001 = clamp(r.LT001 + (supply - raw) * 0.00015 * dt, 0, 5);
    r.LT601 = clamp(r.LT601 + (r.clar - filt - (f === 'FFT_LEAK' ? 80 * Math.sqrt(r.LT601 / 2.2) : 0)) * 0.0003 * dt, 0, 4);
    r.LT801 = clamp(r.LT801 + (filt - out) * 0.00015 * dt, 0, 5);

    /* คุณภาพน้ำ: ไม่มีน้ำไหลให้ค่าคงเดิม */
    const dose = g => pumping(g) ? s.ao[g] / 50 : 0;
    if (raw > 20) {
      const mix = (s.di.M201_FB ? 1 : 0.45) * (s.di.M301_FB ? 1 : 0.6);
      r.AT501 = lag(r.AT501, r.AT001 * (1 - 0.775 * Math.min(1.05, dose('DP201')) * mix), 20, dt);
      r.AT201 = lag(r.AT201, 7.32 - 0.87 * dose('DP201'), 10, dt);
    }
    if (filt) {
      r.AT801 = lag(r.AT801, r.AT501 * 0.043, 10, dt);
      r.AT802 = lag(r.AT802, r.AT201 + 0.79 * dose('DP203'), 10, dt);
      r.cl1 = lag(r.cl1, Math.max(0, 2 * dose('DP202') * 200 / Math.max(filt, 50) - 1.18), 8, dt);
      r.AT803 = lag(r.AT803, r.cl1, 5, dt);
    }
  }

  function inputs(dt) {
    for (const k in VP.TAGS) {
      let target = s.real[k];
      if (k === 'AT803' && s.fault === 'AT803_DRIFT') target += 0.6;
      s.sens[k] = lag(s.sens[k], target, 1, dt);
      if (k === 'LT601' && s.fault === 'LT601_FROZEN') s.sens[k] = s.frozenAt;
      const [lo, hi] = VP.TAGS[k].range;
      let mA = 4 + 16 * (s.sens[k] - lo) / (hi - lo);
      if (k === 'LT601' && s.fault === 'LT601_BREAK') mA = 0;
      s.ai[k] = mA; s.bad[k] = mA < 3.6 || mA > 20.5;
      const [elo, ehi] = s.scale[k];
      s.pv[k] = elo + (mA - 4) / 16 * (ehi - elo);
    }
  }

  /* ---------- PLC scan ---------- */
  function logic(dt) {
    const b = s.bits, il = s.interlock, pv = s.pv, bad = s.bad;
    for (const k of ['START', 'STOP', 'RESET']) { s.di[k + '_PB'] = !!pulses[k]; pulses[k] = false; }
    Object.assign(b, {
      START_PB: s.di.START_PB, STOP_PB: s.di.STOP_PB, RESET_PB: s.di.RESET_PB, ESTOP_OK: s.di.ESTOP_OK,
      /* สัญญาณเสีย = เงื่อนไขไม่ผ่าน (fail-safe) */
      INTAKE_OK: !bad.LT001 && pv.LT001 > il.intakeMin,
      FFT_NOT_HH: !bad.LT601 && pv.LT601 < il.fftHH,
      FFT_OK: !bad.LT601 && pv.LT601 > il.fftMin,
      CWT_NOT_HH: !bad.LT801 && pv.LT801 < il.cwtHH,
      CWT_OK: !bad.LT801 && pv.LT801 > il.cwtMin,
      RAW_FLOW_OK: !bad.FT101 && pv.FT101 > 20,
      UNACK_ALARM: s.alarms.some(a => !a.acked)
    });
    for (const p of VP.PUMPS) b['CMD_' + p] = s.cmd[p];
    for (const g of VP.GROUPS) { b[g.id + '_DUTY_A'] = s.duty[g.id] === 'A'; b[g.id + '_DUTY_B'] = s.duty[g.id] === 'B'; }
    for (const m of VP.MOTORS) {
      b[m + '_OL'] = s.di[m + '_OL'];
      fbTimer[m] = s.dout[m] && !s.di[m + '_FB'] && !s.di[m + '_OL'] ? (fbTimer[m] || 0) + dt : 0;
      b[m + '_FB_TMO'] = fbTimer[m] >= 3;
    }
    for (const rung of VP.RUNGS) b[rung.out] = VP.evalExpr(rung.expr, b);
    for (const m of VP.MOTORS) s.dout[m] = b[m + '_DO'];
    s.dout.HORN = b.HORN_DO;
  }

  const enabled = l => s.run(l.ao === 'FV101' ? 'P101' : 'DP202');
  s.loopEnabled = id => enabled(s.loops[id]);

  function pid(id, dt) {
    const l = s.loops[id], pv = s.pv[l.pv] / span(l.pv) * 100, on = enabled(l);
    l.d = lag(l.d, (pv - l.lastPv / span(l.pv) * 100) / dt, 0.5, dt); l.lastPv = s.pv[l.pv];
    if (l.sp !== lastSp[id] || !on || l.mode !== 'AUTO') { s.steadyFor[id] = 0; lastSp[id] = l.sp; }
    else s.steadyFor[id] += dt;
    if (l.mode !== 'AUTO' || !on || s.bad[l.pv]) return;
    const e = err(l), u = l.kp * e + l.i - l.kd * l.d;
    if (!((u > 100 && e > 0) || (u < 0 && e < 0))) l.i = clamp(l.i + l.ki * e * dt, 0, 100);
    l.out = clamp(l.kp * e + l.i - l.kd * l.d, 0, 100);
  }

  function outputs() {
    /* อุปกรณ์ถูก interlock → สั่ง 0 แต่เก็บค่า integral ไว้ */
    s.ao.FV101 = s.run('P101') ? s.loops.LIC601.out : 0;
    s.ao.DP202 = s.run('DP202') ? s.loops.AIC803.out : 0;
    s.ao.DP201 = s.run('DP201') ? s.dose.DP201 : 0;
    s.ao.DP203 = s.run('DP203') ? s.dose.DP203 : 0;
  }

  function prune() { s.alarms = s.alarms.filter(a => a.active || !a.acked); }
  function alarms(dt) {
    for (const d of VP.ALARM_DEFS) {
      const on = !!d.cond(s);
      timers[d.id] = on ? (timers[d.id] || 0) + dt : 0;
      let a = s.alarms.find(x => x.id === d.id);
      if (on && timers[d.id] >= d.delay && (!a || !a.active)) {
        if (a) { a.active = true; a.acked = false; a.t = s.t; }
        else s.alarms.unshift(a = { id: d.id, pri: d.pri, msg: d.msg, causes: d.causes, t: s.t, active: true, acked: false });
        s.log('เกิด: ' + d.msg);
      } else if (!on && a && a.active) { a.active = false; s.log('หายแล้ว: ' + d.msg); }
    }
    prune();
  }

  s.step = dt => {
    s.t += dt;
    field(dt); inputs(dt); logic(dt);
    pid('LIC601', dt); pid('AIC803', dt);
    outputs(); alarms(dt);
    histAcc += dt;
    if (histAcc >= 1 - 1e-9) {
      histAcc = 0;
      const h = { t: s.t, SP_LIC601: s.loops.LIC601.sp, SP_AIC803: s.loops.AIC803.sp };
      Object.assign(h, s.pv, s.ao);
      for (const g of VP.GROUPS) h['RUN_' + g.id] = running(g.id) ? 1 : 0;
      for (const m of VP.MIXERS) h['RUN_' + m] = s.di[m + '_FB'] ? 1 : 0;
      s.history.push(h);
      if (s.history.length > 3600) s.history.shift();
    }
  };

  /* ---------- ค่าที่บันทึกไว้ (ตรวจทุกค่าก่อนใช้) ---------- */
  const pick = l => ({ kp: l.kp, ki: l.ki, kd: l.kd });
  s.exportConfig = () => ({ scale: s.scale, desc: s.desc, interlock: s.interlock, gains: { LIC601: pick(s.loops.LIC601), AIC803: pick(s.loops.AIC803) } });
  if (saved && typeof saved === 'object') {
    for (const k in VP.TAGS) {
      const sc = saved.scale && saved.scale[k];
      if (Array.isArray(sc)) s.setScale(k, sc[0], sc[1]);
      const d = saved.desc && saved.desc[k];
      if (typeof d === 'string') s.desc[k] = d;
    }
    for (const k in VP.DEF_INTERLOCK) if (saved.interlock) s.setInterlock(k, saved.interlock[k]);
    for (const k in VP.DEF_GAINS) if (saved.gains && saved.gains[k]) s.setGains(k, saved.gains[k]);
  }
  return s;
};
})();
