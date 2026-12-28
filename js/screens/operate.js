/* Process Control */
(function () {
'use strict';
const { $, $$, text, val, fmt } = VP;
const AXIS = { LIC601: 4, AIC803: 2 };

const bar = (label, inner) => `<div class="vb">${inner}<span>${label}</span></div>`;
const loopCard = (id, l) => {
  const t = VP.TAGS[l.pv];
  return `<section class="panel" data-loop="${id}"><h2>${l.name} <small>${l.title}</small></h2><div class="body fp">
    <div class="bars"><div data-tip="tag:${l.pv}">${bar('PV', VP.vbar(l.pv, AXIS[id]))}</div><div data-tip="out_${id}">${bar('OP', '<div class="vbar"><i class="fill" data-f="opbar"></i></div>')}</div></div>
    <div><span class="seg"><button data-mode="AUTO" data-tip="auto">AUTO</button><button data-mode="MAN" data-tip="man">MANUAL</button></span>
    <dl style="margin-top:8px"><dt>PV</dt><dd data-f="pv"></dd><dt>SP</dt><dd data-f="spv"></dd><dt>Error</dt><dd data-f="err"></dd><dt>OP</dt><dd data-f="out"></dd></dl>
    <div class="field" data-tip="sp_${id}"><label class="cap" for="sp-${id}"><span class="q">Setpoint</span></label><div class="row"><input type="number" id="sp-${id}" data-f="sp" min="0" max="${AXIS[id]}" step="0.1" value="${l.sp}">${t.unit}<button data-act="sp">ตั้งค่า</button></div><span data-f="note"></span></div></div>
    <div data-tip="out_${id}" style="grid-column:1/-1"><label class="cap" for="out-${id}"><span class="q">${VP.AO[l.ao]}</span></label><input type="range" id="out-${id}" data-f="man" min="0" max="100" value="${l.out}"><div class="dim" data-f="lock"></div></div>
  </div></section>`;
};
const pumpCell = p => `<td><span class="lamp" data-lamp="${p}"></span><span data-state="${p}"></span></td><td><button data-cmd="${p}" data-tip="cmd" aria-label="อนุญาต ${VP.label(p)}"></button></td>`;

VP.screens.control = {
  title: 'Control', heading: 'ควบคุมกระบวนการ',
  mount(el, sim) {
    el.innerHTML = `<div class="stackv"><div class="cols ctl">${loopCard('LIC601', sim.loops.LIC601)}${loopCard('AIC803', sim.loops.AIC803)}
      <section class="panel"><h2>จ่ายสารเคมี</h2><div class="body">
      ${[['DP201', 'สารส้ม (Alum)', 'AT501', 20], ['DP203', 'ปูนขาว (Lime)', 'AT802', 14]].map(([g, n, k, max]) =>
        `<div class="field"><div data-tip="dose_${g}"><label class="cap" for="d-${g}"><span class="q">${n}</span><b data-dose-v="${g}"></b></label><input type="range" id="d-${g}" data-dose="${g}" min="0" max="100" value="${sim.dose[g]}"></div>
        <div data-tip="tag:${k}"><div class="row"><span class="dim">${VP.TAGS[k].desc}</span><b data-pv="${k}"></b></div>${VP.gauge(k, max)}</div></div>`).join('')}</div></section></div>
      <div class="cols" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))"><section class="panel"><h2>โหลดจากภายนอก <small>ใช้ทดลอง Load Disturbance</small></h2><div class="body">
      ${[['demand', 'ความต้องการใช้น้ำของชุมชน', 'm³/h'], ['turb', 'ความขุ่นน้ำดิบ', 'NTU']].map(([k, n, un]) => `<label class="field" data-tip="env_${k}"><span class="cap"><span class="q">${n}</span><b data-env-v="${k}" data-u="${un}"></b></span><input type="range" min="${VP.ENV[k].lo}" max="${VP.ENV[k].hi}" value="${sim.env[k]}" data-env="${k}"></label>`).join('')}<div class="field"><button data-act="env">กลับค่าปกติ</button></div></div></section>
      <section class="panel" data-tip="lc801"><h2>LC-801 <small>ระดับถังน้ำใส คุมความเร็วรอบ P-601</small></h2><div class="body"><table><tr><td>ระดับควบคุม</td><td class="n">${VP.CWT_SP} m</td></tr><tr><td>ระดับถังน้ำใส</td><td class="n" data-x="lt"></td></tr><tr><td>ความเร็วรอบ P-601</td><td class="n" data-x="sc"></td></tr><tr><td>น้ำที่จ่าย</td><td class="n" data-x="ft"></td></tr></table></div></section></div>
      <section class="panel"><h2>ปั๊ม</h2><div class="scroll"><table>
      <tr><th>กลุ่มปั๊ม</th><th><span class="q" data-tip="duty" tabindex="0">Duty</span></th><th>ปั๊ม A</th><th><span class="q" data-tip="cmd" tabindex="0">อนุญาต A</span></th><th>ปั๊ม B</th><th><span class="q" data-tip="cmd" tabindex="0">อนุญาต B</span></th></tr>
      ${VP.GROUPS.map(g => `<tr><td><b>${VP.label(g.id)}</b> <span class="dim">${g.name}</span></td><td><span class="seg" data-tip="duty"><button data-duty="${g.id}:A">A</button><button data-duty="${g.id}:B">B</button></span></td>${pumpCell(g.id + 'A')}${pumpCell(g.id + 'B')}</tr>`).join('')}
      </table></div></section></div>`;
    const setSp = card => {
      const id = card.dataset.loop, input = $('[data-f=sp]', card), note = $('[data-f=note]', card);
      if (!VP.send(() => { const e = sim.setSp(id, input.value); if (e) input.value = sim.loops[id].sp; note.className = e ? 'err' : 'okmsg'; text(note, e || 'ตั้งแล้ว'); })) input.value = sim.loops[id].sp;
    };
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const card = b.closest('[data-loop]');
      if (b.dataset.mode) VP.send(() => sim.setMode(card.dataset.loop, b.dataset.mode));
      if (b.dataset.act === 'env') for (const k in VP.ENV) { sim.setEnv(k, VP.ENV[k].def); $('[data-env=' + k + ']', el).value = sim.env[k]; }
      if (b.dataset.act === 'sp') setSp(card);
      if (b.dataset.cmd) VP.send(() => { sim.cmd[b.dataset.cmd] = !sim.cmd[b.dataset.cmd]; });
      if (b.dataset.duty) { const [g, x] = b.dataset.duty.split(':'); VP.send(() => { sim.duty[g] = x; }); }
      this.update();
    });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.f === 'sp') { setSp(e.target.closest('[data-loop]')); this.update(); } });
    el.addEventListener('input', e => {
      if (e.target.dataset.f === 'sp') text($('[data-f=note]', e.target.closest('[data-loop]')), '');
      const d = e.target.dataset, v = Number(e.target.value);
      if (d.env) sim.setEnv(d.env, v); /* โลกภายนอก ไม่ใช่คำสั่งผ่าน PLC */
      if (d.dose) VP.send(() => { sim.dose[d.dose] = v; });
      if (e.target.dataset.f === 'man') { const l = sim.loops[e.target.closest('[data-loop]').dataset.loop]; VP.send(() => { if (l.mode === 'MAN') l.out = v; }); }
      this.update();
    });
  },
  update(sim) {
    for (const card of $$('[data-loop]')) {
      const id = card.dataset.loop, l = sim.loops[id], man = l.mode === 'MAN', g = VP.TAGS[l.pv];
      text($('[data-f=pv]', card), val(sim, l.pv));
      text($('[data-f=err]', card), sim.bad[l.pv] ? 'BAD' : fmt(l.sp - sim.pv[l.pv], 2) + ' ' + g.unit); text($('[data-f=spv]', card), fmt(l.sp, 2) + ' ' + g.unit);
      text($('[data-f=out]', card), fmt(sim.ao[l.ao], 0) + ' %'); $('[data-f=opbar]', card).style.height = sim.ao[l.ao] + '%';
      $$('[data-mode]', card).forEach(b => b.classList.toggle('sel', b.dataset.mode === l.mode));
      const spIn = $('[data-f=sp]', card); if (spIn._sp !== l.sp) { if (spIn._sp !== undefined) spIn.value = l.sp; spIn._sp = l.sp; } /* ถูกเปลี่ยนจาก Faceplate หรือการทดสอบ PID */
      const slider = $('[data-f=man]', card); slider.disabled = !man; if (!man) slider.value = l.out;
      text($('[data-f=lock]', card), !sim.loopEnabled(id) ? 'ปั๊มไม่ได้เดิน output จึงเป็น 0' : man ? 'เลื่อนเพื่อสั่ง output เอง' : 'PID สั่งอยู่ เลื่อนเองได้เมื่ออยู่ใน MANUAL');
    }
    VP.setGauges(sim);
    for (const i of $$('[data-dose],[data-env]')) if (i !== document.activeElement) i.value = i.dataset.dose ? sim.dose[i.dataset.dose] : VP.sim.env[i.dataset.env];
    for (const b of $$('[data-env-v]')) text(b, fmt(VP.sim.env[b.dataset.envV], 0) + ' ' + b.dataset.u);
    text($('[data-x=lt]'), val(sim, 'LT801')); text($('[data-x=sc]'), fmt(sim.ao.SC601, 0) + ' %'); text($('[data-x=ft]'), val(sim, 'FT1001') + (sim.dout.XV1001 ? ' (เบี่ยงน้ำอยู่)' : ''));
    for (const b of $$('[data-dose-v]')) text(b, sim.dose[b.dataset.doseV] + ' %');
    for (const b of $$('[data-pv]')) text(b, b.dataset.pv === 'AT802' && !sim.bad.AT802 ? fmt(sim.pv.AT802, 2) : val(sim, b.dataset.pv));
    for (const b of $$('[data-cmd]')) { const on = sim.cmd[b.dataset.cmd]; text(b, on ? 'ON' : 'OFF'); b.classList.toggle('sure', !on); b.setAttribute('aria-pressed', on); }
    for (const b of $$('[data-duty]')) { const [g, x] = b.dataset.duty.split(':'); b.classList.toggle('sel', sim.duty[g] === x); }
    for (const n of $$('[data-lamp]')) {
      const p = n.dataset.lamp, bad = sim.di[p + '_OL'] || sim.bits[p + '_FAIL'], run = sim.di[p + '_FB'];
      n.className = 'lamp ' + (bad ? 'bad' : run ? 'on' : '');
      text($(`[data-state="${p}"]`), sim.di[p + '_OL'] ? 'Overload' : bad ? 'Fail (รอ RESET)' : run ? 'เดิน' : sim.cmd[p] ? 'พร้อมใช้' : 'ปิดไว้');
    }
  }
};
})();
