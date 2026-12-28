/* แกนจำลอง: กระบวนการ, PLC scan, PID, Alarm, Historian — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lag = (cur, target, tau, dt) => cur + (target - cur) * Math.min(1, dt / tau);
const num = v => v !== '' && v !== null && Number.isFinite(Number(v));
/* จุดทำงาน: ความดันที่มีเหลือ = แรงต้านรวม × Q² */
const flow = (head, R) => head > 0 ? Math.sqrt(head / R) : 0;

VP.createSim = function (saved) {
  const s = {
    t: 0, scale: {}, desc: {}, interlock: Object.assign({}, VP.DEF_INTERLOCK),
    loops: {
      LIC601: { name: 'LIC-601', title: 'ระดับถังพักก่อนกรอง', pv: 'LT601', ao: 'FV101', sp: 2.2, out: 50, i: 50, mode: 'AUTO' },
      AIC803: { name: 'AIC-803', title: 'คลอรีนคงเหลือ', pv: 'AT803', ao: 'DP202', sp: 0.82, out: 50, i: 50, mode: 'AUTO' }
    },
    dose: { DP201: 50, DP203: 50 },
    /* โหลดจากภายนอก ไม่ขึ้นกับระบบควบคุม */
    env: { demand: VP.ENV.demand.def, turb: VP.ENV.turb.def },
    /* สภาพจริงของโรงงาน (ผู้เรียนมองไม่เห็นโดยตรง) */
    real: { LT001: 3.25, AT001: 18.6, FT101: 200, PIT101: 2.1, AT201: 6.45, AT501: 4.2, LT601: 2.2, PIT701: 2.4, PIT702: 1.9, LT801: 3.65, AT801: 0.18, AT802: 7.24, AT803: 0.82, FT1001: 200, PIT1001: 3.2, valve: 50, speed: 80, clar: 200, cl1: 0.82, load: 0, divert: 0 },
    sens: {}, pv: {}, ai: {}, bad: {}, sigLoss: {}, pos: { FV101: 50, SC601: 80 }, ao: { FV101: 50, SC601: 80, DP201: 50, DP202: 50, DP203: 50 },
    di: { START_PB: false, STOP_PB: false, RESET_PB: false, BW_PB: false, ESTOP_OK: true },
    dout: { HORN: false, XV1001: false }, bits: { SYS_RUN: true, SEQ_ACTIVE: true, ST_RUN: true, EN_MIX: true, WQ_OK: true }, acc: {}, cmd: {}, duty: {}, bwAuto: false,
    hours: {}, starts: {}, stepT: 0, slowOut: 200, slowLevel: 3.65,
    alarms: [], alarmLog: [], history: [], events: [], fault: null, steadyFor: { LIC601: 999, AIC803: 999 }
  };
  for (const g of VP.GROUPS) { s.duty[g.id] = 'A'; s.bits[g.id + '_REQ'] = s.bits['EN_' + g.id] = true; }
  for (const m of VP.MOTORS) {
    const on = !m.endsWith('B');
    if (VP.PUMPS.includes(m)) s.cmd[m] = true;
    s.dout[m] = s.di[m + '_FB'] = s.bits[m + '_DO'] = on; s.di[m + '_OL'] = false; s.hours[m] = 0; s.starts[m] = 0;
  }
  /* ปั๊มคู่ใดตัวหนึ่งถูกสั่งเดิน / เดินจริง */
  s.run = g => s.dout[g + 'A'] || s.dout[g + 'B'];
  const running = g => s.di[g + 'A_FB'] || s.di[g + 'B_FB'];

  const pulses = {}, timers = {}, fbTimer = {}, lastSp = { LIC601: 2.2, AIC803: 0.82 };
  let histAcc = 1, lastStep = 'ST_RUN', episode = null, lastOn = -1e9;
  for (const k in VP.TAGS) { s.scale[k] = VP.TAGS[k].range.slice(); s.desc[k] = VP.TAGS[k].desc; s.sens[k] = s.pv[k] = s.real[k]; }
  for (const k in s.loops) { const l = s.loops[k]; Object.assign(l, VP.DEF_GAINS[k]); l.lastPv = s.pv[l.pv]; l.d = 0; }

  const span = k => VP.TAGS[k].range[1];
  s.log = msg => { s.events.unshift({ t: s.t, msg }); s.events.length = Math.min(s.events.length, 100); };
  const scaleOk = (k, lo, hi) => !!VP.TAGS[k] && num(lo) && num(hi) && Number(lo) < Number(hi);
  const limitOk = (k, v) => k in VP.LIMITS && num(v) && Number(v) >= 0 && Number(v) <= VP.LIMITS[k].hi;
  s.setScale = (k, lo, hi) => { if (!scaleOk(k, lo, hi)) return false; s.scale[k] = [Number(lo), Number(hi)]; return true; };
  s.setInterlock = (k, v) => { if (!limitOk(k, v)) return false; s.interlock[k] = Number(v); return true; };
  s.limitIssues = (il = s.interlock, scale = s.scale) => VP.checkLimits(il, { LIC601: s.loops.LIC601.sp, AIC803: s.loops.AIC803.sp }, scale);
  /* ตั้งพร้อมกันทั้งชุด: ค่าที่ขัดแย้งกันถูกปฏิเสธ ใช้ค่าเดิม · คืน { bad:[ชื่อ], hard:[ข้อความ], soft:[ข้อความ] } */
  s.applySettings = (scale, limits) => {
    const bad = [], sc = Object.assign({}, s.scale), il = Object.assign({}, s.interlock);
    for (const k in scale) if (scaleOk(k, ...scale[k])) sc[k] = scale[k].map(Number); else bad.push(VP.TAGS[k].name);
    for (const k in limits) if (limitOk(k, limits[k])) il[k] = Number(limits[k]); else bad.push(VP.LIMITS[k].label);
    const issues = s.limitIssues(il, sc), hard = issues.filter(x => x.hard).map(x => x.msg);
    if (!hard.length) { s.scale = sc; s.interlock = il; }
    return { bad, hard, soft: issues.filter(x => !x.hard).map(x => x.msg), keys: issues.filter(x => x.hard).flatMap(x => x.keys) };
  };
  s.setSp = (id, v) => {
    const l = s.loops[id], il = s.interlock, [lo, hi] = id === 'LIC601' ? [il.fftMin, il.fftHH] : [il.clMin, il.clMax];
    if (!num(v) || Number(v) <= lo || Number(v) >= hi) return 'ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi + ' ตาม Interlock';
    l.sp = Number(v); return '';
  };
  s.setEnv = (k, v) => { const e = VP.ENV[k]; if (!e || !num(v)) return false; s.env[k] = clamp(Number(v), e.lo, e.hi); return true; };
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
  s.press = pb => { pulses[pb] = true; s.log(pb === 'BW' ? 'สั่ง Backwash' : 'กดปุ่ม ' + pb); };
  s.setEstop = pressed => { s.di.ESTOP_OK = !pressed; s.log(pressed ? 'กด E-STOP' : 'ปลด E-STOP'); };
  s.setSigLoss = (k, on) => { if (on) s.sigLoss[k] = true; else delete s.sigLoss[k]; };
  s.ack = id => {
    for (const a of s.alarms) if ((id === undefined || a.id === id) && !a.acked) { a.acked = true; a.rec.tAck = s.t; }
    prune();
  };
  /* step ที่กำลังทำงาน: ลำดับหลัก และ Backwash */
  s.stepOf = (b = s.bits) => ['ST1', 'ST2', 'ST3', 'ST4', 'ST_RUN', 'SD1', 'SD2', 'SD3'].filter(k => b[k]).pop() || '';
  s.bwStep = (b = s.bits) => ['BW1', 'BW2', 'BW3', 'BW4'].filter(k => b[k]).pop() || '';

  s.injectFault = id => {
    s.repair();
    if (!VP.FAULTS.some(f => f.id === id)) return false;
    s.fault = id;
    if (id === 'LT601_FROZEN') { s.frozenAt = s.sens.LT601; s.spBefore = s.loops.LIC601.sp; s.loops.LIC601.sp = 2.8; }
    if (id === 'SF_CLOG') s.real.load = 10;
    return true;
  };
  s.diagnose = id => !!s.fault && s.fault === id;
  s.repair = () => {
    if (s.fault === 'LT601_FROZEN' && s.loops.LIC601.sp === 2.8) s.loops.LIC601.sp = s.spBefore; /* คืน Setpoint เดิม เว้นแต่ผู้ฝึกตั้งใหม่เอง */
    if (s.fault === 'SF_CLOG') s.real.load = 0;
    s.fault = null;
  };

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
      case 'LT-601': return f === 'LT601_BREAK' || s.sigLoss.LT601 ? 'ขั้วต่อสายสัญญาณหลุด' : 'ไม้วัดระดับข้างถังอ่านได้ ' + r.LT601.toFixed(2) + ' m';
      case 'กรองทราย F-701': return r.load > 1.4 ? 'เกจหน้าถังอ่านความดันสูง ช่องมองเห็นตะกอนสะสมหนา' : 'ชั้นทรายสะอาด เกจปกติ';
      case 'AIT-803': return 'ชุดทดสอบคลอรีนภาคสนามอ่านได้ ' + r.AT803.toFixed(2) + ' mg/L';
      default: return 'ไม่รู้จักอุปกรณ์';
    }
  };

  /* ---------- หน้างาน ---------- */
  function field(dt) {
    const r = s.real, f = s.fault, H = VP.HYD, b = s.bits;
    for (const m of VP.MOTORS) {
      s.di[m + '_OL'] = f === m + '_OL';
      const was = s.di[m + '_FB'], on = !!(s.dout[m] && f !== m + '_OL' && !(f === 'P1001A_CONTACTOR' && m === 'P1001A'));
      s.di[m + '_FB'] = on; if (on) s.hours[m] += dt / 3600; if (on && !was) s.starts[m]++;
    }
    const pumping = g => ['A', 'B'].some(x => s.di[g + x + '_FB'] && f !== g + x + '_MECH');

    /* วาล์วมีอัตราเคลื่อนที่จำกัด ปั๊ม VSD มี ramp */
    const target = f === 'FV101_STUCK' ? 15 : s.ao.FV101;
    r.valve += clamp((target - r.valve) * Math.min(1, dt), -H.stroke * dt, H.stroke * dt);
    r.speed = lag(r.speed, s.ao.SC601, 2, dt);
    s.pos.FV101 = r.valve; s.pos.SC601 = running('P601') ? r.speed : 0;

    /* ท่อน้ำดิบ: ปั๊ม → ท่อ → FV-101 */
    const h1 = H.P101.A + H.head * (r.LT001 - 3.25), up = pumping('P101') && r.LT001 > 0.2;
    const kv = H.kv * r.valve;
    const raw = up && r.valve > 0.5 ? flow(h1 - H.raw.static, H.P101.B + H.raw.R + 1 / (kv * kv) + (f === 'PIPE_BLOCK' ? H.raw.blocked : 0)) : 0;
    r.FT101 = raw;
    r.PIT101 = !running('P101') ? 0 : !up ? 0.1 : h1 - H.P101.B * raw * raw;
    r.clar = lag(r.clar, raw, 4, dt);

    /* กรอง: แรงต้านชั้นทรายเพิ่มตามตะกอนที่ดักไว้ */
    const n = r.speed / 100, h6 = H.P601.A * n * n + H.head * (r.LT601 - 2.2), sand = H.filter.sand * (1 + r.load);
    const filt = pumping('P601') && r.LT601 > 0.05 ? flow(h6 - H.filter.static, H.P601.B + sand + H.filter.rest) : 0;
    r.PIT701 = filt ? h6 - H.P601.B * filt * filt : 0;
    r.PIT702 = filt ? r.PIT701 - sand * filt * filt : 0;
    r.load += 1.3e-4 * filt / 200 * r.AT501 / 4.2 * dt;
    if (b.BW3) r.load = lag(r.load, 0, 2, dt);

    /* จ่ายน้ำ: ความดันลดลงเมื่อชุมชนเปิดน้ำมากขึ้น */
    const divert = s.dout.XV1001, want = divert ? 200 : s.env.demand, h10 = H.P1001.A + H.head * (r.LT801 - 3.65);
    const out = pumping('P1001') && r.LT801 > 0.05 ? flow(h10, H.P1001.B + 3.2 / (want * want)) : 0;
    r.FT1001 = divert ? 0 : out; r.divert = divert ? out : 0;
    r.PIT1001 = out ? h10 - H.P1001.B * out * out : 0;

    /* Mass balance ของแต่ละถัง (น้ำล้างย้อนดึงจากถังน้ำใส, Rinse ทิ้งไม่ลงถัง) */
    const supply = clamp(raw + (3.25 - r.LT001) * 200, 0, 500), leak = f === 'FFT_LEAK' ? 60 * Math.sqrt(r.LT601 / 2.2) : 0;
    r.LT001 = clamp(r.LT001 + (supply + r.divert - raw) * 0.00015 * dt, 0, 5);
    r.LT601 = clamp(r.LT601 + (r.clar - filt - leak) * 0.0003 * dt, 0, 4);
    r.LT801 = clamp(r.LT801 + ((b.BW4 ? 0 : filt) - out - (b.BW3 ? 200 : 0)) * 0.00015 * dt, 0, 5);

    /* คุณภาพน้ำ: ไม่มีน้ำไหลให้ค่าคงเดิม · น้ำดิบขุ่นขึ้นต้องใช้สารส้มมากขึ้น */
    const dose = g => pumping(g) ? s.ao[g] / 50 : 0;
    r.AT001 = lag(r.AT001, s.env.turb, 15, dt);
    if (raw > 20) {
      const mix = (s.di.M201_FB ? 1 : 0.45) * (s.di.M301_FB ? 1 : 0.6);
      r.AT501 = lag(r.AT501, r.AT001 * (1 - 0.775 * Math.min(1.05, dose('DP201') / Math.sqrt(r.AT001 / 18.6)) * mix), 20, dt);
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
      let mA = clamp(4 + 16 * (s.sens[k] - lo) / (hi - lo), 3.8, 20.5); /* เกินช่วงวัด = ค่าค้างที่ปลายช่วง ไม่ใช่สัญญาณเสีย */
      if (s.sigLoss[k] || (k === 'LT601' && s.fault === 'LT601_BREAK')) mA = 0;
      s.ai[k] = mA; s.bad[k] = mA < 3.6;
      const [elo, ehi] = s.scale[k];
      s.pv[k] = elo + (mA - 4) / 16 * (ehi - elo);
    }
    s.slowOut = lag(s.slowOut, s.pv.FT1001, 40, dt); s.slowLevel = lag(s.slowLevel, s.pv.LT801, 40, dt);
  }

  /* ---------- PLC scan ---------- */
  function logic(dt) {
    const b = s.bits, il = s.interlock, pv = s.pv, bad = s.bad;
    for (const k of ['START', 'STOP', 'RESET', 'BW']) { s.di[k + '_PB'] = !!pulses[k]; pulses[k] = false; }
    Object.assign(b, {
      START_PB: s.di.START_PB, STOP_PB: s.di.STOP_PB, RESET_PB: s.di.RESET_PB, BW_PB: s.di.BW_PB, ESTOP_OK: s.di.ESTOP_OK,
      /* สัญญาณเสีย = เงื่อนไขไม่ผ่าน (fail-safe) */
      INTAKE_OK: !bad.LT001 && pv.LT001 > il.intakeMin,
      FFT_NOT_HH: !bad.LT601 && pv.LT601 < il.fftHH,
      FFT_AT_SP: !bad.LT601 && pv.LT601 > s.loops.LIC601.sp,
      FFT_OK: !bad.LT601 && pv.LT601 > il.fftMin,
      CWT_NOT_HH: !bad.LT801 && pv.LT801 < il.cwtHH,
      CWT_OK: !bad.LT801 && pv.LT801 > il.cwtMin,
      RAW_FLOW_OK: !bad.FT101 && pv.FT101 > 20,
      TURB_OK: !bad.AT801 && pv.AT801 <= il.turbMax,
      CL_OK: !bad.AT803 && pv.AT803 >= il.clMin && pv.AT803 <= il.clMax,
      PH_OK: !bad.AT802 && pv.AT802 >= il.phMin && pv.AT802 <= il.phMax,
      DP_HIGH: !bad.PIT701 && !bad.PIT702 && pv.PIT701 - pv.PIT702 > il.dpMax,
      BW_READY: !bad.LT801 && pv.LT801 > 2.6, BW_AUTO: s.bwAuto,
      UNACK_ALARM: s.alarms.some(a => !a.acked)
    });
    for (const p of VP.PUMPS) b['CMD_' + p] = s.cmd[p];
    for (const g of VP.GROUPS) { b[g.id + '_DUTY_A'] = s.duty[g.id] === 'A'; b[g.id + '_DUTY_B'] = s.duty[g.id] === 'B'; }
    for (const m of VP.MOTORS) {
      b[m + '_OL'] = s.di[m + '_OL'];
      fbTimer[m] = s.dout[m] && !s.di[m + '_FB'] && !s.di[m + '_OL'] ? (fbTimer[m] || 0) + dt : 0;
      b[m + '_FB_TMO'] = fbTimer[m] >= 3;
    }
    if (b.BW_PB && !b.BW_READY) s.log('Backwash ยังไม่เริ่ม: ถังน้ำใสต้องสูงกว่า 2.6 m');
    for (const rung of VP.RUNGS) {
      const on = VP.evalExpr(rung.expr, b);
      if (rung.ton) { s.acc[rung.out] = on ? Math.min(rung.ton, (s.acc[rung.out] || 0) + dt) : 0; b[rung.out] = s.acc[rung.out] >= rung.ton - 1e-9; }
      else b[rung.out] = on;
    }
    for (const m of VP.MOTORS) s.dout[m] = b[m + '_DO'];
    s.dout.HORN = b.HORN_DO; s.dout.XV1001 = b.WQ_DIVERT;
    const now = s.stepOf();
    if (now !== lastStep) { lastStep = now; s.stepT = 0; s.log(now ? 'Sequence ' + now.replace('ST_', '') + ': ' + VP.STEPS[now].name : 'Sequence: หยุดครบทุกตัว'); } else s.stepT += dt;
  }

  const enabled = l => s.run(l.ao === 'FV101' ? 'P101' : 'DP202');
  s.loopEnabled = id => enabled(s.loops[id]);

  function pid(id, dt) {
    const l = s.loops[id], pv = s.pv[l.pv] / span(l.pv) * 100, on = enabled(l);
    l.d = lag(l.d, (pv - l.lastPv / span(l.pv) * 100) / dt, 0.5, dt); l.lastPv = s.pv[l.pv];
    if (l.sp !== lastSp[id] || !on || l.mode !== 'AUTO' || s.bits.BW_ACTIVE) { s.steadyFor[id] = 0; lastSp[id] = l.sp; }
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
    /* ระดับถังน้ำใสคุมความเร็ว P-601 แบบ P อย่างเดียว · ปั๊มหยุดหรือ sensor เสียให้อยู่ที่ 80 % */
    s.ao.SC601 = s.run('P601') && !s.bad.LT801 && !s.bits.BW4 ? clamp(80 + 80 * (VP.CWT_SP - s.pv.LT801), 40, 100) : 80;
  }

  function prune() { s.alarms = s.alarms.filter(a => a.active || !a.acked); }
  /* First-out: alarm ที่เริ่มก่อนในเหตุการณ์ชุดเดียวกัน · ชุดใหม่เริ่มเมื่อก่อนหน้านี้ไม่มี alarm ค้าง หรือเว้นเกิน 120 วินาที */
  function record(d, on) {
    if (!episode || s.t - lastOn > 120 || !s.alarms.some(x => x.active)) episode = [];
    lastOn = s.t;
    const rec = { id: d.id, pri: d.pri, msg: d.msg, t: s.t, onset: s.t - on, tAck: null, tEnd: null, first: false };
    episode.push(rec);
    const first = episode.reduce((a, b) => b.onset < a.onset - 0.05 ? b : a);
    for (const x of episode) x.first = x === first;
    s.alarmLog.unshift(rec); s.alarmLog.length = Math.min(s.alarmLog.length, 200);
    return rec;
  }
  function alarms(dt) {
    for (const d of VP.ALARM_DEFS) {
      let a = s.alarms.find(x => x.id === d.id);
      const on = !!d.cond(s, !!(a && a.active));
      timers[d.id] = on ? (timers[d.id] || 0) + dt : 0;
      if (on && timers[d.id] >= d.delay && (!a || !a.active)) {
        const rec = record(d, timers[d.id]);
        if (a) { a.active = true; a.acked = false; a.t = s.t; a.rec = rec; }
        else s.alarms.unshift(a = { id: d.id, pri: d.pri, msg: d.msg, causes: d.causes, t: s.t, active: true, acked: false, rec });
        s.log('เกิด: ' + d.msg);
      } else if (!on && a && a.active) { a.active = false; a.rec.tEnd = s.t; s.log('หายแล้ว: ' + d.msg); }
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
      const h = { t: s.t, SP_LIC601: s.loops.LIC601.sp, SP_AIC803: s.loops.AIC803.sp, DEMAND: s.env.demand, DP701: s.pv.PIT701 - s.pv.PIT702, RUN_DIVERT: s.dout.XV1001 ? 1 : 0, RUN_BW: s.bits.BW_ACTIVE ? 1 : 0 };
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
    const get = (o, k) => o && typeof o === 'object' ? o[k] : undefined;
    for (const k in VP.TAGS) {
      const sc = get(saved.scale, k), d = get(saved.desc, k);
      if (Array.isArray(sc)) s.setScale(k, sc[0], sc[1]);
      if (typeof d === 'string') s.desc[k] = d;
    }
    for (const k in VP.LIMITS) s.setInterlock(k, get(saved.interlock, k));
    /* ค่าที่บันทึกไว้ขัดแย้งกันเอง: คืนค่าเริ่มต้นเฉพาะตัวที่ขัดกัน ยังไม่ผ่านจึงคืนทั้งชุด */
    const clash = s.limitIssues().filter(x => x.hard).flatMap(x => x.keys);
    for (const k of clash) s.interlock[k] = VP.DEF_INTERLOCK[k];
    if (clash.length) s.log('ค่าจำกัดที่บันทึกไว้ขัดแย้งกัน จึงใช้ค่าเริ่มต้นแทน: ' + [...new Set(clash)].map(k => VP.LIMITS[k].label).join(', '));
    if (s.limitIssues().some(x => x.hard)) { s.interlock = Object.assign({}, VP.DEF_INTERLOCK); if (s.limitIssues().some(x => x.hard)) for (const k in VP.TAGS) s.scale[k] = VP.TAGS[k].range.slice(); }
    for (const k in VP.DEF_GAINS) { const g = get(saved.gains, k); if (g) s.setGains(k, g); }
  }
  return s;
};
})();
