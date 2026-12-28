/* ข้อมูลโรงงาน: Tag, ปั๊ม, ชลศาสตร์, Ladder, ลำดับการทำงาน, Faults, Alarm — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP = window.VP || {};

/* range = ช่วงวัดจริงของ transmitter หน้างาน */
const tag = (name, desc, unit, hi, dec) => ({ name, desc, unit, range: [0, hi], dec });
VP.TAGS = {
  LT001: tag('LT-001', 'ระดับบ่อรับน้ำดิบ', 'm', 5, 2),
  AT001: tag('AIT-001', 'ความขุ่นน้ำดิบ', 'NTU', 100, 1),
  FT101: tag('FT-101', 'อัตราไหลน้ำดิบ', 'm³/h', 500, 0),
  PIT101: tag('PIT-101', 'ความดันด้านจ่ายปั๊มน้ำดิบ', 'bar', 6, 1),
  AT201: tag('AIT-201', 'pH ถังกวนเร็ว', 'pH', 14, 2),
  AT501: tag('AIT-501', 'ความขุ่นหลังถังตกตะกอน', 'NTU', 20, 1),
  LT601: tag('LT-601', 'ระดับถังพักก่อนกรอง', 'm', 4, 2),
  PIT701: tag('PIT-701', 'ความดันก่อนกรองทราย', 'bar', 6, 1),
  PIT702: tag('PIT-702', 'ความดันหลังกรองทราย (ก่อนกรองคาร์บอน)', 'bar', 6, 1),
  LT801: tag('LT-801', 'ระดับถังน้ำใส', 'm', 5, 2),
  AT801: tag('AIT-801', 'ความขุ่นน้ำใส', 'NTU', 2, 2),
  AT802: tag('AIT-802', 'pH น้ำใส', 'pH', 14, 2),
  AT803: tag('AIT-803', 'คลอรีนคงเหลือ', 'mg/L', 5, 2),
  FT1001: tag('FT-1001', 'อัตราไหลน้ำจ่ายชุมชน', 'm³/h', 500, 0),
  PIT1001: tag('PIT-1001', 'ความดันน้ำจ่าย', 'bar', 6, 1)
};

/* ---------- ชลศาสตร์: ความดัน bar, อัตราไหล Q m³/h ----------
   Pump curve  P = A·n² − B·Q²   (n = ความเร็วรอบเทียบกับพิกัด)
   Pressure drop  ΔP = R·Q²   ·   Control valve  Q = Kv·√ΔP
   จุดทำงานปกติทุกเส้นคือ 200 m³/h */
VP.HYD = {
  P101: { A: 2.7, B: 1.5e-5 }, P601: { A: 5.0, B: 2e-5 }, P1001: { A: 3.8, B: 1.5e-5 },
  raw: { static: 0.3, R: 5e-6, blocked: 6e-4 }, kv: 3.162, stroke: 10, /* % ต่อวินาที */
  filter: { static: 0.3, sand: 1.25e-5, rest: 4e-5 },
  head: 0.098 /* bar ต่อระดับน้ำ 1 m */
};
VP.ENV = { demand: { def: 200, lo: 80, hi: 280 }, turb: { def: 18.6, lo: 5, hi: 80 } };
VP.CWT_SP = 3.65; /* ระดับถังน้ำใสที่ PLC ใช้ปรับความเร็ว P-601 */

/* ปั๊มเป็นคู่ Duty/Standby · perm ขึ้นต้นด้วย ! = ต้องไม่เป็นจริง */
VP.GROUPS = [
  { id: 'P101', name: 'ปั๊มน้ำดิบ', perm: ['EN_P101', 'INTAKE_OK', 'FFT_NOT_HH'] },
  { id: 'P601', name: 'ปั๊มป้อนเครื่องกรอง', perm: ['EN_P601', 'FFT_OK', 'CWT_NOT_HH', '!BW1', '!BW2', '!BW3'] },
  { id: 'DP201', name: 'ปั๊มจ่ายสารส้ม (Alum)', perm: ['EN_DP201', 'RAW_FLOW_OK'] },
  { id: 'DP202', name: 'ปั๊มจ่ายคลอรีน', perm: ['EN_DP202', 'RAW_FLOW_OK'] },
  { id: 'DP203', name: 'ปั๊มจ่ายปูนขาว (Lime)', perm: ['EN_DP203', 'RAW_FLOW_OK'] },
  { id: 'P1001', name: 'ปั๊มจ่ายน้ำประปา', perm: ['EN_P1001', 'CWT_OK'] }
];
VP.PUMPS = VP.GROUPS.flatMap(g => [g.id + 'A', g.id + 'B']);
VP.MIXERS = ['M201', 'M301'];
VP.MOTORS = [...VP.PUMPS, ...VP.MIXERS];
VP.label = id => id.replace(/^(DP|P|M)(\d+)/, '$1-$2');

VP.AO = { FV101: 'วาล์ว FV-101 (น้ำดิบ)', SC601: 'ความเร็วรอบ P-601', DP201: 'ความเร็วจ่ายสารส้ม', DP202: 'ความเร็วจ่ายคลอรีน', DP203: 'ความเร็วจ่ายปูนขาว' };

/* ---------- ค่าจำกัดที่ตั้งได้ใน Engineering ---------- */
const L = (group, label, def, hi, unit) => ({ group, label, def, hi, unit });
VP.LIMITS = {
  intakeMin: L('ระดับน้ำ', 'ระดับบ่อน้ำดิบต่ำสุดที่ให้ P-101 ทำงาน', 1, 5, 'm'),
  fftHH: L('ระดับน้ำ', 'ระดับถังพักก่อนกรองสูงสุด หยุด P-101', 3.6, 5, 'm'),
  fftMin: L('ระดับน้ำ', 'ระดับถังพักก่อนกรองต่ำสุดที่ให้ P-601 ทำงาน', 0.6, 5, 'm'),
  cwtHH: L('ระดับน้ำ', 'ระดับถังน้ำใสสูงสุด หยุด P-601', 4.6, 5, 'm'),
  cwtMin: L('ระดับน้ำ', 'ระดับถังน้ำใสต่ำสุดที่ให้ P-1001 ทำงาน', 1, 5, 'm'),
  turbMax: L('คุณภาพน้ำที่ยอมให้จ่าย', 'ความขุ่นสูงสุด', 0.5, 2, 'NTU'),
  clMin: L('คุณภาพน้ำที่ยอมให้จ่าย', 'คลอรีนต่ำสุด', 0.5, 5, 'mg/L'),
  clMax: L('คุณภาพน้ำที่ยอมให้จ่าย', 'คลอรีนสูงสุด', 1.5, 5, 'mg/L'),
  phMin: L('คุณภาพน้ำที่ยอมให้จ่าย', 'pH ต่ำสุด', 6.8, 14, 'pH'),
  phMax: L('คุณภาพน้ำที่ยอมให้จ่าย', 'pH สูงสุด', 8, 14, 'pH'),
  dpMax: L('กรองทรายและ Alarm', 'ΔP กรองทรายที่ต้อง Backwash', 1.2, 5, 'bar'),
  alarmDb: L('กรองทรายและ Alarm', 'Alarm Deadband', 1, 10, '% ของช่วงวัด')
};
VP.DEF_INTERLOCK = Object.fromEntries(Object.entries(VP.LIMITS).map(([k, l]) => [k, l.def]));

/* ความสัมพันธ์ระหว่างค่า: คืนรายการ { keys, msg } · hard = ใช้ไม่ได้, ไม่ hard = เตือน */
VP.checkLimits = (il, sp, scale) => {
  const out = [], need = (ok, keys, msg, hard = true) => { if (!ok) out.push({ keys, msg, hard }); };
  need(il.fftMin + 0.5 <= il.fftHH, ['fftMin', 'fftHH'], 'ถังพัก: ระดับต่ำสุดต้องต่ำกว่าระดับสูงสุดอย่างน้อย 0.5 m ไม่งั้นปั๊มจะเดิน ๆ หยุด ๆ');
  need(il.cwtMin + 0.5 <= il.cwtHH, ['cwtMin', 'cwtHH'], 'ถังน้ำใส: ระดับต่ำสุดต้องต่ำกว่าระดับสูงสุดอย่างน้อย 0.5 m');
  need(il.fftMin < sp.LIC601 && sp.LIC601 < il.fftHH, ['fftMin', 'fftHH'], 'ถังพัก: Setpoint LIC-601 (' + sp.LIC601 + ' m) ต้องอยู่ระหว่างระดับต่ำสุดกับสูงสุด');
  need(il.cwtMin < VP.CWT_SP && VP.CWT_SP < il.cwtHH, ['cwtMin', 'cwtHH'], 'ถังน้ำใส: ระดับควบคุม ' + VP.CWT_SP + ' m ต้องอยู่ระหว่างระดับต่ำสุดกับสูงสุด');
  need(il.clMin < il.clMax, ['clMin', 'clMax'], 'คลอรีน: ค่าต่ำสุดต้องน้อยกว่าค่าสูงสุด');
  need(il.clMin < sp.AIC803 && sp.AIC803 < il.clMax, ['clMin', 'clMax'], 'คลอรีน: Setpoint AIC-803 (' + sp.AIC803 + ' mg/L) ต้องอยู่ในช่วงที่ยอมให้จ่าย');
  need(il.phMin < il.phMax, ['phMin', 'phMax'], 'pH: ค่าต่ำสุดต้องน้อยกว่าค่าสูงสุด');
  for (const [k, t] of [['intakeMin', 'LT001'], ['fftHH', 'LT601'], ['cwtHH', 'LT801']]) {
    need(scale[t][0] < il[k] && il[k] < scale[t][1], [k], VP.LIMITS[k].label + ': ' + il[k] + ' m อยู่นอกช่วงที่ ' + VP.TAGS[t].name + ' อ่านได้ Interlock จะไม่มีวันทำงาน');
  }
  need(il.fftHH > 3.3, ['fftHH'], 'ถังพัก: จุดหยุดปั๊มต่ำกว่า alarm ระดับสูง (3.3 m) ปั๊มจะหยุดก่อนมีคำเตือน', false);
  need(il.cwtHH > 4.4, ['cwtHH'], 'ถังน้ำใส: จุดหยุดปั๊มต่ำกว่า alarm ระดับสูง (4.4 m) ปั๊มจะหยุดก่อนมีคำเตือน', false);
  return out;
};
VP.DEF_GAINS = { LIC601: { kp: 6, ki: 0.06, kd: 10 }, AIC803: { kp: 1.5, ki: 0.12, kd: 3 } };

/* ---------- Ladder (ใช้ทั้งรันจริงและวาดหน้าจอ) · ton = Timer On-Delay เป็นวินาที ---------- */
const no = c => c[0] === '!' ? { c: c.slice(1), nc: true } : { c }, nc = c => ({ c, nc: true });
const and = (...a) => ({ and: a }), or = (...a) => ({ or: a });
const R = (area, title, out, expr, ton) => ({ area, title, out, expr, ton });

/* FSM: แต่ละ step เป็นบิตเดียว ไปต่อเมื่อ Timer ของ step นั้นครบ (TON เดินเมื่อเงื่อนไขผ่านเท่านั้น) */
VP.STEPS = {
  ST1: { name: 'เดินใบกวนและปั๊มน้ำดิบ', wait: 'มีน้ำดิบไหล หรือถังพักสูงกว่า Setpoint แล้ว ต่อเนื่อง', sec: 3 },
  ST2: { name: 'จ่ายสารส้ม', wait: 'ครบเวลา', sec: 4 },
  ST3: { name: 'เดินปั๊มป้อนกรอง ปูนขาว และคลอรีน', wait: 'ถังพักและถังน้ำใสมีน้ำพอ', sec: 4 },
  ST4: { name: 'เดินปั๊มจ่ายแบบเบี่ยงน้ำกลับ เพื่อตรวจคุณภาพ', wait: 'คุณภาพน้ำผ่านต่อเนื่อง', sec: 10 },
  ST_RUN: { name: 'เดินปกติ จ่ายน้ำให้ชุมชน' },
  SD1: { name: 'หยุดน้ำดิบและสารเคมี', wait: 'ครบเวลา', sec: 5 },
  SD2: { name: 'หยุดปั๊มป้อนกรอง', wait: 'ครบเวลา', sec: 5 },
  SD3: { name: 'หยุดปั๊มจ่าย ใบกวนเดินต่อ', wait: 'ครบเวลา', sec: 5 },
  BW1: { name: 'หยุดป้อนกรองและปิดวาล์ว', wait: 'ครบเวลา', sec: 3 },
  BW2: { name: 'เป่าลมให้ชั้นทรายคลาย', wait: 'ครบเวลา', sec: 6 },
  BW3: { name: 'ล้างย้อนด้วยน้ำใส', wait: 'ครบเวลา', sec: 12 },
  BW4: { name: 'กรองทิ้งจนน้ำใส (Rinse)', wait: 'ครบเวลา', sec: 6 }
};
const START = ['ST1', 'ST2', 'ST3', 'ST4'], from = i => [...START.slice(i), 'ST_RUN'].map(no);
const S = 'Sequence', B = 'Backwash', W = 'คุณภาพน้ำ';
const ton = (area, k, ...cond) => R(area, 'Timer ของ ' + k + ' (' + VP.STEPS[k].wait + ')', k + '_DN', and(no(k), ...cond), VP.STEPS[k].sec);
const step = (area, k, prev, next, hold, start) => R(area, k + ' ' + VP.STEPS[k].name, k, and(...hold, or(start || and(no(prev), no(prev + '_DN')), no(k)), ...(next ? [nc(next)] : [])));

const rungs = [R('ระบบ', 'Start / Stop ระบบ (Seal-in)', 'SYS_RUN', and(or(no('START_PB'), no('SYS_RUN')), nc('STOP_PB'), no('ESTOP_OK')))];
rungs.push(
  ton(S, 'ST1', or(no('RAW_FLOW_OK'), no('FFT_AT_SP'), nc('FFT_NOT_HH'))), ton(S, 'ST2'), ton(S, 'ST3', no('FFT_OK'), no('CWT_OK')), ton(S, 'ST4', no('WQ_OK')), ton(S, 'SD1'), ton(S, 'SD2'), ton(S, 'SD3'),
  step(S, 'SD1', '', 'SD2', [nc('SYS_RUN'), no('ESTOP_OK')], no('SEQ_ACTIVE')),
  step(S, 'SD2', 'SD1', 'SD3', [nc('SYS_RUN'), no('ESTOP_OK')]),
  step(S, 'SD3', 'SD2', 'SD3_DN', [nc('SYS_RUN'), no('ESTOP_OK')]),
  step(S, 'ST1', '', 'ST2', [no('SYS_RUN')], nc('SEQ_ACTIVE')),
  step(S, 'ST2', 'ST1', 'ST3', [no('SYS_RUN')]), step(S, 'ST3', 'ST2', 'ST4', [no('SYS_RUN')]), step(S, 'ST4', 'ST3', 'ST_RUN', [no('SYS_RUN')]),
  step(S, 'ST_RUN', 'ST4', '', [no('SYS_RUN')]),
  R(S, 'มีลำดับเดินเครื่องทำงานอยู่', 'SEQ_ACTIVE', or(...from(0))),
  R(S, 'อนุญาตใบกวน', 'EN_MIX', or(...from(0), no('SD1'), no('SD2'), no('SD3'))),
  R(S, 'อนุญาต P-101', 'EN_P101', or(...from(0))),
  R(S, 'อนุญาต DP-201', 'EN_DP201', or(...from(1))),
  R(S, 'อนุญาต P-601', 'EN_P601', or(...from(2), no('SD1'))),
  R(S, 'อนุญาต DP-202', 'EN_DP202', or(...from(2))),
  R(S, 'อนุญาต DP-203', 'EN_DP203', or(...from(2))),
  R(S, 'อนุญาต P-1001', 'EN_P1001', or(...from(3), no('SD1'), no('SD2'))),

  R(B, 'ΔP กรองทรายสูงต่อเนื่อง', 'DP_HIGH_DN', no('DP_HIGH'), 3),
  ton(B, 'BW1'), ton(B, 'BW2'), ton(B, 'BW3'), ton(B, 'BW4'),
  step(B, 'BW1', '', 'BW2', [no('ST_RUN')], and(or(no('BW_PB'), and(no('BW_AUTO'), no('DP_HIGH_DN'))), no('BW_READY'), nc('BW_ACTIVE'))),
  step(B, 'BW2', 'BW1', 'BW3', [no('ST_RUN')]), step(B, 'BW3', 'BW2', 'BW4', [no('ST_RUN')]), step(B, 'BW4', 'BW3', 'BW4_DN', [no('ST_RUN')]),
  R(B, 'กำลัง Backwash', 'BW_ACTIVE', or(no('BW1'), no('BW2'), no('BW3'), no('BW4'))),

  R(W, 'คุณภาพน้ำผ่านทุกข้อ', 'WQ_OK', and(no('TURB_OK'), no('CL_OK'), no('PH_OK'))),
  R(W, 'คุณภาพไม่ผ่านต่อเนื่อง', 'WQ_BAD_DN', and(no('ST_RUN'), nc('WQ_OK')), 10),
  R(W, 'คุณภาพกลับมาผ่านต่อเนื่อง', 'WQ_GOOD_DN', no('WQ_OK'), 10),
  R(W, 'เบี่ยงน้ำกลับบ่อน้ำดิบ (XV-1001)', 'WQ_DIVERT', or(no('ST4'), no('WQ_BAD_DN'), and(no('WQ_DIVERT'), nc('WQ_GOOD_DN'))))
);
for (const g of VP.GROUPS) {
  const G = g.id, n = VP.label(G);
  rungs.push(R(n, n + ' เงื่อนไขขอเดินปั๊ม (Interlock)', G + '_REQ', and(...g.perm.map(no))));
  for (const [me, other] of [['A', 'B'], ['B', 'A']]) {
    const p = G + me, q = G + other;
    rungs.push(R(n, n + me + ' เดินเมื่อเป็น Duty หรืออีกตัวใช้ไม่ได้', p + '_DO',
      and(no(G + '_REQ'), no('CMD_' + p), nc(p + '_OL'), nc(p + '_FAIL'),
        or(no(G + '_DUTY_' + me), nc('CMD_' + q), no(q + '_OL'), no(q + '_FAIL')))));
  }
}
for (const m of VP.MIXERS) rungs.push(R('Mixer', VP.label(m) + ' ใบกวน', m + '_DO', and(no('EN_MIX'), nc(m + '_OL'), nc(m + '_FAIL'))));
for (const p of VP.MOTORS) rungs.push(R('Fault Latch', VP.label(p) + ' สั่งแล้วไม่มี Run Feedback 3 วินาที (Latch)', p + '_FAIL',
  and(or(no(p + '_FB_TMO'), no(p + '_FAIL')), nc('RESET_PB'))));
rungs.push(R('ระบบ', 'แตรเตือน', 'HORN_DO', no('UNACK_ALARM')));
VP.RUNGS = rungs;
VP.evalExpr = function ev(e, bits) {
  if (e.and) return e.and.every(x => ev(x, bits));
  if (e.or) return e.or.some(x => ev(x, bits));
  return e.nc ? !bits[e.c] : !!bits[e.c];
};

/* ---------- Training ---------- */
VP.EQUIPMENT = ['P-101A', 'ท่อน้ำดิบ', 'FV-101', 'DP-201A', 'M-201', 'P-1001A', 'ถังพักก่อนกรอง', 'LT-601', 'กรองทราย F-701', 'AIT-803'];
const F = (id, eq, name, fix, report) => ({ id, eq, name, fix, report });
VP.FAULTS = [
  F('P101A_OL', 'P-101A', 'มอเตอร์ Overload ตัด', 'ตรวจภาระมอเตอร์ แล้ว Reset overload relay', 'ช่างเวรแจ้ง: ได้ยินเสียงแตรจากตู้ไฟปั๊มน้ำดิบ'),
  F('P101A_MECH', 'P-101A', 'ปั๊มเสียทางกล (coupling ขาด) มอเตอร์หมุนแต่ไม่สูบ', 'เปลี่ยน coupling (ระหว่างรอ สลับ Duty ไปตัว B ได้)', 'พนักงานแจ้ง: ไฟปั๊มติดปกติ แต่น้ำเข้าโรงงานหายไป'),
  F('P1001A_CONTACTOR', 'P-1001A', 'Contactor เสีย สั่งแล้วมอเตอร์ไม่ทำงาน', 'เปลี่ยน contactor แล้วกด Reset', 'ห้องจ่ายน้ำแจ้ง: มีเสียงสลับปั๊มจ่ายน้ำ'),
  F('PIPE_BLOCK', 'ท่อน้ำดิบ', 'ท่อน้ำดิบอุดตัน', 'ล้างตะแกรงและท่อ', 'พนักงานแจ้ง: น้ำเข้าโรงงานน้อยผิดปกติ'),
  F('FV101_STUCK', 'FV-101', 'วาล์วค้าง ไม่ขยับตามคำสั่ง', 'ซ่อม actuator', 'พนักงานแจ้ง: คุมระดับถังพักไม่อยู่'),
  F('DP201A_MECH', 'DP-201A', 'ไดอะแฟรมปั๊มสารส้มฉีก หมุนแต่ไม่จ่ายสาร', 'เปลี่ยนไดอะแฟรม (ระหว่างรอ สลับ Duty ไปตัว B ได้)', 'ห้องแล็บแจ้ง: น้ำหลังถังตกตะกอนขุ่นขึ้น'),
  F('M201_OL', 'M-201', 'มอเตอร์ใบกวนเร็ว Overload', 'ตรวจใบกวน แล้ว Reset overload', 'ห้องแล็บแจ้ง: ตะกอนจับตัวไม่ดี'),
  F('SF_CLOG', 'กรองทราย F-701', 'ไส้กรองทรายตัน', 'ล้างย้อน (Backwash)', 'ฝ่ายจ่ายน้ำแจ้ง: น้ำที่ผลิตได้น้อยลง'),
  F('LT601_BREAK', 'LT-601', 'สายสัญญาณขาด', 'ต่อสายใหม่', 'พนักงานแจ้ง: ปั๊มหยุดเองหลายตัว'),
  F('LT601_FROZEN', 'LT-601', 'Sensor ค่าค้าง', 'เปลี่ยน transmitter', 'พนักงานแจ้ง: ปรับ Setpoint ระดับเป็น 2.8 m แล้ว แต่ค่าที่จอไม่ขยับ'),
  F('AT803_DRIFT', 'AIT-803', 'เครื่องวัดคลอรีนเพี้ยน (อ่านสูงเกินจริง)', 'สอบเทียบเครื่องวัดใหม่', 'ชุมชนปลายท่อแจ้ง: ไม่ได้กลิ่นคลอรีนเลย ทั้งที่จอแสดงค่าปกติ'),
  F('FFT_LEAK', 'ถังพักก่อนกรอง', 'ถังพักรั่ว', 'ซ่อมรอยรั่ว', 'ฝ่ายบัญชีน้ำแจ้ง: น้ำเข้ากับน้ำออกไม่สมดุล')
];

/* ---------- Alarms ----------
   cond(sim, on): on = alarm นี้เกิดอยู่แล้ว ใช้ทำ Deadband (ต้องกลับมาลึกกว่าขีดเดิมจึงถือว่าหาย) */
const AL = [];
const A = (id, pri, msg, delay, cond, causes) => AL.push({ id, pri, msg, delay, cond, causes });
const good = (s, k) => !s.bad[k], db = (s, k, on) => on ? s.interlock.alarmDb / 100 * VP.TAGS[k].range[1] : 0;
const above = (k, lim) => (s, on) => good(s, k) && s.pv[k] > (typeof lim === 'string' ? s.interlock[lim] : lim) - db(s, k, on);
const below = (k, lim) => (s, on) => good(s, k) && s.pv[k] < (typeof lim === 'string' ? s.interlock[lim] : lim) + db(s, k, on);
for (const k in VP.TAGS) {
  A('SIG_' + k, 'HIGH', VP.TAGS[k].name + ' สัญญาณผิดปกติ (นอกช่วง 4–20 mA)', 0.5, s => s.bad[k], ['สายสัญญาณขาดหรือลัดวงจร', 'Transmitter เสียหรือไม่มีไฟเลี้ยง']);
}
for (const [k, n, lo, hi] of [['LT001', 'บ่อน้ำดิบ', 1.5, 4.5], ['LT601', 'ถังพักก่อนกรอง', 1, 3.3], ['LT801', 'ถังน้ำใส', 1.8, 4.4]]) {
  A(k + '_H', 'MED', 'ระดับ' + n + 'สูง', 2, above(k, hi), ['ปั๊มขาออกไม่ทำงาน', 'วาล์วขาเข้าเปิดค้าง', 'Setpoint หรือ PID ไม่เหมาะสม']);
  A(k + '_L', 'MED', 'ระดับ' + n + 'ต่ำ', 2, below(k, lo), ['ปั๊มขาเข้าไม่ทำงาน', 'ท่อหรือกรองอุดตัน', 'ใช้น้ำมากกว่าที่ผลิตได้ หรือถังรั่ว']);
}
A('TURB501', 'MED', 'ความขุ่นหลังถังตกตะกอนสูง (> 7 NTU)', 5, above('AT501', 7), ['สารส้มจ่ายไม่พอ', 'ใบกวนไม่ทำงาน', 'น้ำดิบขุ่นขึ้น']);
A('TURB801', 'HIGH', 'ความขุ่นน้ำใสเกินเกณฑ์', 5, above('AT801', 'turbMax'), ['ขั้นตกตะกอนผิดปกติ', 'ชั้นกรองเสียหาย']);
A('PH', 'MED', 'pH น้ำใสนอกเกณฑ์', 5, (s, on) => below('AT802', 'phMin')(s, on) || above('AT802', 'phMax')(s, on), ['ปูนขาวจ่ายผิดปริมาณ', 'สารส้มจ่ายผิดปริมาณ']);
A('CL2', 'HIGH', 'คลอรีนคงเหลือนอกเกณฑ์', 5, (s, on) => below('AT803', 'clMin')(s, on) || above('AT803', 'clMax')(s, on), ['ปั๊มคลอรีนไม่จ่าย', 'PID AIC-803 ไม่เหมาะสม']);
A('WQDIV', 'HIGH', 'คุณภาพน้ำไม่ผ่าน ระงับการจ่ายและเบี่ยงน้ำกลับ', 0, s => s.bits.ST_RUN && s.bits.WQ_DIVERT && !s.bits.WQ_OK, ['ความขุ่น คลอรีน หรือ pH นอกเกณฑ์', 'เครื่องวัดคุณภาพน้ำเสีย']);
A('PDH701', 'MED', 'ΔP กรองทรายสูง', 3, (s, on) => good(s, 'PIT701') && good(s, 'PIT702') && s.pv.PIT701 - s.pv.PIT702 > s.interlock.dpMax - db(s, 'PIT701', on), ['ไส้กรองตัน ต้อง Backwash']);
A('FAL', 'MED', 'FT-101 ต่ำกว่าที่ควรเมื่อเทียบกับการเปิด FV-101', 10,
  s => s.run('P101') && good(s, 'FT101') && s.ao.FV101 > 8 && s.pv.FT101 < s.ao.FV101 * 2.1, ['ท่ออุดตัน', 'ปั๊มไม่สร้างแรงดัน', 'วาล์วค้าง']);
A('BAL', 'MED', 'สมดุลน้ำเข้า–ออกผิดปกติ (ต่างกันเกิน 40 m³/h)', 30,
  s => s.steadyFor.LIC601 > 90 && !s.bits.WQ_DIVERT && s.run('P101') && s.run('P1001') && good(s, 'FT101') && good(s, 'FT1001') && Math.abs(s.pv.FT1001 - s.slowOut) < 8 && Math.abs(s.pv.LT801 - s.slowLevel) < 0.06 && s.pv.FT101 - s.pv.FT1001 > 40, ['ถังหรือท่อรั่ว', 'ระดับถังกำลังเปลี่ยน', 'เครื่องวัดอัตราไหลเพี้ยน']);
A('LDEV', 'MED', 'ระดับถังพักเบี่ยงจาก Setpoint เกิน 0.3 m', 20,
  s => s.run('P101') && good(s, 'LT601') && Math.abs(s.pv.LT601 - s.loops.LIC601.sp) > 0.3 && s.steadyFor.LIC601 > 120, ['วาล์ว FV-101 ค้าง', 'ท่ออุดตัน', 'ค่า PID ไม่เหมาะสม']);
A('SEQ', 'MED', 'ลำดับเดินเครื่องค้างเกิน 60 วินาที', 0, s => s.stepT > 60 && !s.bits.ST_RUN && s.bits.SYS_RUN, ['เงื่อนไขของ step ปัจจุบันไม่ผ่าน ดูหน้า Sequence']);
for (const m of VP.MOTORS) {
  const n = VP.label(m);
  A(m + '_OL', 'HIGH', n + ' Overload ตัด', 0, s => s.di[m + '_OL'], ['ติดขัด/ภาระเกิน', 'ไฟตกหรือเฟสหาย', 'ตั้งค่า overload relay ต่ำเกิน']);
  A(m + '_FAIL', 'HIGH', n + ' สั่งเดินแล้วไม่มี Run Feedback', 0, s => s.bits[m + '_FAIL'], ['Contactor เสีย', 'สาย feedback ขาด', 'เบรกเกอร์ปลด']);
}
A('ESTOP', 'HIGH', 'กด Emergency Stop', 0, s => !s.di.ESTOP_OK, ['มีการกดปุ่มฉุกเฉิน']);
VP.ALARM_DEFS = AL;
})();
