/* ข้อมูลโรงงาน: Tag, ปั๊ม, Ladder, Faults, Alarm — ไม่แตะ DOM */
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
  PIT701: tag('PIT-701', 'ความดันกรองทราย', 'bar', 6, 1),
  PIT702: tag('PIT-702', 'ความดันกรองคาร์บอน', 'bar', 6, 1),
  LT801: tag('LT-801', 'ระดับถังน้ำใส', 'm', 5, 2),
  AT801: tag('AIT-801', 'ความขุ่นน้ำใส', 'NTU', 2, 2),
  AT802: tag('AIT-802', 'pH น้ำใส', 'pH', 14, 2),
  AT803: tag('AIT-803', 'คลอรีนคงเหลือ', 'mg/L', 5, 2),
  FT1001: tag('FT-1001', 'อัตราไหลน้ำจ่าย', 'm³/h', 500, 0),
  PIT1001: tag('PIT-1001', 'ความดันน้ำจ่าย', 'bar', 6, 1)
};

/* ปั๊มเป็นคู่ Duty/Standby */
VP.GROUPS = [
  { id: 'P101', name: 'ปั๊มน้ำดิบ', perm: ['INTAKE_OK', 'FFT_NOT_HH'] },
  { id: 'P601', name: 'ปั๊มป้อนเครื่องกรอง', perm: ['FFT_OK', 'CWT_NOT_HH'] },
  { id: 'DP201', name: 'ปั๊มจ่ายสารส้ม (Alum)', perm: ['RAW_FLOW_OK'] },
  { id: 'DP202', name: 'ปั๊มจ่ายคลอรีน', perm: ['RAW_FLOW_OK'] },
  { id: 'DP203', name: 'ปั๊มจ่ายปูนขาว (Lime)', perm: ['RAW_FLOW_OK'] },
  { id: 'P1001', name: 'ปั๊มจ่ายน้ำประปา', perm: ['CWT_OK'] }
];
VP.PUMPS = VP.GROUPS.flatMap(g => [g.id + 'A', g.id + 'B']);
VP.MIXERS = ['M201', 'M301'];
VP.MOTORS = [...VP.PUMPS, ...VP.MIXERS];
VP.label = id => id.replace(/^(DP|P|M)(\d+)/, '$1-$2');

VP.AO = { FV101: 'วาล์ว FV-101 (น้ำดิบ)', DP201: 'ความเร็วจ่ายสารส้ม', DP202: 'ความเร็วจ่ายคลอรีน', DP203: 'ความเร็วจ่ายปูนขาว' };

VP.DEF_INTERLOCK = { intakeMin: 1, fftHH: 3.6, fftMin: 0.6, cwtHH: 4.6, cwtMin: 1 };
VP.INTERLOCKS = {
  intakeMin: 'ระดับบ่อน้ำดิบต่ำสุดที่ให้ P-101 ทำงาน (m)',
  fftHH: 'ระดับถังพักก่อนกรองสูงสุด หยุด P-101 (m)',
  fftMin: 'ระดับถังพักก่อนกรองต่ำสุดที่ให้ P-601 ทำงาน (m)',
  cwtHH: 'ระดับถังน้ำใสสูงสุด หยุด P-601 (m)',
  cwtMin: 'ระดับถังน้ำใสต่ำสุดที่ให้ P-1001 ทำงาน (m)'
};
VP.DEF_GAINS = { LIC601: { kp: 3, ki: 0.08, kd: 6 }, AIC803: { kp: 1.5, ki: 0.12, kd: 3 } };

/* ---------- Ladder (ใช้ทั้งรันจริงและวาดหน้าจอ) ---------- */
const no = c => ({ c }), nc = c => ({ c, nc: true });
const and = (...a) => ({ and: a }), or = (...a) => ({ or: a });
const R = (area, title, out, expr) => ({ area, title, out, expr });
const rungs = [R('ระบบ', 'Start / Stop ระบบ (Seal-in)', 'SYS_RUN', and(or(no('START_PB'), no('SYS_RUN')), nc('STOP_PB'), no('ESTOP_OK')))];
for (const g of VP.GROUPS) {
  const G = g.id, L = VP.label(G);
  rungs.push(R(L, L + ' เงื่อนไขขอเดินปั๊ม (Interlock)', G + '_REQ', and(no('SYS_RUN'), ...g.perm.map(no))));
  for (const [me, other] of [['A', 'B'], ['B', 'A']]) {
    const p = G + me, q = G + other;
    rungs.push(R(L, L + me + ' เดินเมื่อเป็น Duty หรืออีกตัวใช้ไม่ได้', p + '_DO',
      and(no(G + '_REQ'), no('CMD_' + p), nc(p + '_OL'), nc(p + '_FAIL'),
        or(no(G + '_DUTY_' + me), nc('CMD_' + q), no(q + '_OL'), no(q + '_FAIL')))));
  }
}
for (const m of VP.MIXERS) rungs.push(R('Mixer', VP.label(m) + ' ใบกวน', m + '_DO', and(no('SYS_RUN'), nc(m + '_OL'), nc(m + '_FAIL'))));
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
  F('SF_CLOG', 'กรองทราย F-701', 'ไส้กรองทรายตัน', 'ล้างย้อน (Backwash)', 'ฝ่ายจ่ายน้ำแจ้ง: น้ำที่จ่ายออกน้อยลง'),
  F('LT601_BREAK', 'LT-601', 'สายสัญญาณขาด', 'ต่อสายใหม่', 'พนักงานแจ้ง: ปั๊มหยุดเองหลายตัว'),
  F('LT601_FROZEN', 'LT-601', 'Sensor ค่าค้าง', 'เปลี่ยน transmitter', 'พนักงานแจ้ง: ปรับ Setpoint ระดับเป็น 2.8 m แล้ว แต่ค่าที่จอไม่ขยับ'),
  F('AT803_DRIFT', 'AIT-803', 'เครื่องวัดคลอรีนเพี้ยน (อ่านสูงเกินจริง)', 'สอบเทียบเครื่องวัดใหม่', 'ชุมชนปลายท่อแจ้ง: ไม่ได้กลิ่นคลอรีนเลย ทั้งที่จอแสดงค่าปกติ'),
  F('FFT_LEAK', 'ถังพักก่อนกรอง', 'ถังพักรั่ว', 'ซ่อมรอยรั่ว', 'ฝ่ายบัญชีน้ำแจ้ง: น้ำเข้ากับน้ำออกไม่สมดุล')
];

/* ---------- Alarms ---------- */
const AL = [];
const A = (id, pri, msg, delay, cond, causes) => AL.push({ id, pri, msg, delay, cond, causes });
for (const k in VP.TAGS) {
  A('SIG_' + k, 'HIGH', VP.TAGS[k].name + ' สัญญาณผิดปกติ (นอกช่วง 4–20 mA)', 0.5, s => s.bad[k], ['สายสัญญาณขาดหรือลัดวงจร', 'Transmitter เสียหรือไม่มีไฟเลี้ยง']);
}
const good = (s, k) => !s.bad[k];
for (const [k, n, lo, hi] of [['LT001', 'บ่อน้ำดิบ', 1.5, 4.5], ['LT601', 'ถังพักก่อนกรอง', 1, 3.3], ['LT801', 'ถังน้ำใส', 1.8, 4.4]]) {
  A(k + '_H', 'MED', 'ระดับ' + n + 'สูง', 2, s => good(s, k) && s.pv[k] > hi, ['ปั๊มขาออกไม่ทำงาน', 'วาล์วขาเข้าเปิดค้าง', 'Setpoint หรือ PID ไม่เหมาะสม']);
  A(k + '_L', 'MED', 'ระดับ' + n + 'ต่ำ', 2, s => good(s, k) && s.pv[k] < lo, ['ปั๊มขาเข้าไม่ทำงาน', 'ท่อหรือกรองอุดตัน', 'ถังรั่ว']);
}
A('TURB501', 'MED', 'ความขุ่นหลังถังตกตะกอนสูง (> 7 NTU)', 5, s => good(s, 'AT501') && s.pv.AT501 > 7, ['สารส้มจ่ายไม่พอ', 'ใบกวนไม่ทำงาน', 'น้ำดิบขุ่นขึ้น']);
A('TURB801', 'HIGH', 'ความขุ่นน้ำใสเกินเกณฑ์ (> 0.5 NTU)', 5, s => good(s, 'AT801') && s.pv.AT801 > 0.5, ['ขั้นตกตะกอนผิดปกติ', 'ชั้นกรองเสียหาย']);
A('PH', 'MED', 'pH น้ำใสนอกช่วง 6.8–8.0', 5, s => good(s, 'AT802') && (s.pv.AT802 < 6.8 || s.pv.AT802 > 8), ['ปูนขาวจ่ายผิดปริมาณ', 'สารส้มจ่ายผิดปริมาณ']);
A('CL2', 'HIGH', 'คลอรีนคงเหลือนอกช่วง 0.5–1.5 mg/L', 5, s => good(s, 'AT803') && (s.pv.AT803 < 0.5 || s.pv.AT803 > 1.5), ['ปั๊มคลอรีนไม่จ่าย', 'PID AIC-803 ไม่เหมาะสม']);
A('PDH701', 'MED', 'ความดันกรองทรายสูง (> 3.2 bar)', 3, s => good(s, 'PIT701') && s.pv.PIT701 > 3.2, ['ไส้กรองตัน ต้อง Backwash']);
A('PDH702', 'MED', 'ความดันกรองคาร์บอนสูง (> 3.2 bar)', 3, s => good(s, 'PIT702') && s.pv.PIT702 > 3.2, ['คาร์บอนตัน']);
A('FAL', 'MED', 'FT-101 ต่ำกว่าที่ควรเมื่อเทียบกับการเปิด FV-101', 8,
  s => s.run('P101') && good(s, 'FT101') && s.ao.FV101 > 8 && s.pv.FT101 < s.ao.FV101 * 2.4, ['ท่ออุดตัน', 'ปั๊มไม่สร้างแรงดัน', 'วาล์วค้าง']);
A('BAL', 'MED', 'สมดุลน้ำเข้า–ออกผิดปกติ (ต่างกันเกิน 50 m³/h)', 30,
  s => s.steadyFor.LIC601 > 90 && s.run('P101') && s.run('P1001') && good(s, 'FT101') && good(s, 'FT1001') && s.pv.FT101 - s.pv.FT1001 > 50, ['ถังหรือท่อรั่ว', 'ระดับถังกำลังเปลี่ยน', 'เครื่องวัดอัตราไหลเพี้ยน']);
A('LDEV', 'MED', 'ระดับถังพักเบี่ยงจาก Setpoint เกิน 0.3 m', 20,
  s => s.run('P101') && good(s, 'LT601') && Math.abs(s.pv.LT601 - s.loops.LIC601.sp) > 0.3 && s.steadyFor.LIC601 > 120, ['วาล์ว FV-101 ค้าง', 'ท่ออุดตัน', 'ค่า PID ไม่เหมาะสม']);
for (const m of VP.MOTORS) {
  const n = VP.label(m);
  A(m + '_OL', 'HIGH', n + ' Overload ตัด', 0, s => s.di[m + '_OL'], ['ติดขัด/ภาระเกิน', 'ไฟตกหรือเฟสหาย', 'ตั้งค่า overload relay ต่ำเกิน']);
  A(m + '_FAIL', 'HIGH', n + ' สั่งเดินแล้วไม่มี Run Feedback', 0, s => s.bits[m + '_FAIL'], ['Contactor เสีย', 'สาย feedback ขาด', 'เบรกเกอร์ปลด']);
}
A('ESTOP', 'HIGH', 'กด Emergency Stop', 0, s => !s.di.ESTOP_OK, ['มีการกดปุ่มฉุกเฉิน']);
VP.ALARM_DEFS = AL;
})();
