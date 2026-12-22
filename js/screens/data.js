/* Alarm Center, Engineering Station */
(function () {
'use strict';
const { $, $$, esc, clock } = VP;
const prio = a => `<span class="prio ${a.pri}">${a.pri === 'HIGH' ? 'Alarm' : 'Warning'}</span>`, FIRST = '<span class="first" data-tip="firstout">First-out</span>';
let tab = 'now';

VP.screens.alarms = {
  title: 'Alarms', heading: 'ศูนย์แจ้งเตือน',
  mount(el, sim) {
    el.innerHTML = `<div class="cols c2"><section class="panel"><h2><span class="seg"><button data-tab="now">Alarm ตอนนี้</button><button data-tab="log" data-tip="alarmlog">Alarm History</button></span><small>First-out คือรายการที่เริ่มก่อน มักเป็นต้นเหตุของรายการอื่น</small><button id="ackAll" class="end" data-tip="ack">รับทราบทั้งหมด</button></h2><div class="scroll" style="max-height:640px"><table id="alarmTable"></table></div></section>
      <section class="panel"><h2>บันทึกเหตุการณ์</h2><div class="scroll" style="max-height:560px"><table id="events"></table></div></section></div>`;
    el.addEventListener('click', e => {
      const d = e.target.dataset;
      if (e.target.id === 'ackAll') VP.send(() => sim.ack());
      if (d.ack) VP.send(() => sim.ack(d.ack));
      if (d.tab) tab = d.tab;
      this.update();
    });
  },
  update(sim) {
    $('#ackAll').disabled = !sim.alarms.some(a => !a.acked);
    $$('[data-tab]').forEach(b => { b.classList.toggle('sel', b.dataset.tab === tab); b.setAttribute('aria-pressed', b.dataset.tab === tab); });
    const now = () => sim.alarms.length ? '<tr><th>เวลา</th><th>ระดับ</th><th>เกิดอะไรขึ้น</th><th>สาเหตุที่เป็นไปได้</th><th>สถานะ</th><th></th></tr>' + sim.alarms.map(a =>
      `<tr class="${a.active ? '' : 'gone'}"><td>${clock(a.t)}</td><td>${prio(a)}</td><td>${esc(a.msg)} ${a.rec && a.rec.first ? FIRST : ''}</td><td class="dim">${a.causes.map(esc).join('<br>')}</td>
      <td>${a.active ? '<span class="lamp bad"></span>ยังเกิดอยู่' : '<span class="lamp"></span>กลับปกติแล้ว'}</td>
      <td>${a.acked ? `<span class="dim">${a.rec ? 'รับทราบแล้ว' : ''}</span>` : `<button data-ack="${a.id}" data-tip="ack">รับทราบ</button>`}</td></tr>`).join('') : '<tr><td class="empty">ไม่มี alarm</td></tr>';
    const log = () => sim.alarmLog.length ? '<tr><th>เริ่ม</th><th>ระดับ</th><th>เกิดอะไรขึ้น</th><th>รับทราบ</th><th>กลับปกติ</th><th class="n">นาน</th></tr>' + sim.alarmLog.map(a =>
      `<tr><td>${clock(a.onset)}</td><td>${prio(a)}</td><td>${esc(a.msg)} ${a.first ? FIRST : ''}</td><td>${a.tAck === null ? '<span class="dim">ยังไม่รับทราบ</span>' : clock(a.tAck)}</td><td>${a.tEnd === null ? 'ยังเกิดอยู่' : clock(a.tEnd)}</td><td class="n">${clock((a.tEnd === null ? sim.t : a.tEnd) - a.onset)}</td></tr>`).join('') : '<tr><td class="empty">ยังไม่เคยมี alarm</td></tr>';
    VP.html($('#alarmTable'), tab === 'now' ? now() : log());
    VP.html($('#events'), sim.events.slice(0, 40).map(ev => `<tr><td class="dim" width="64">${clock(ev.t)}</td><td>${esc(ev.msg)}</td></tr>`).join('') || '<tr><td class="empty">ยังไม่มีเหตุการณ์</td></tr>');
  }
};

/* ---------- Engineering Station ---------- */
const GROUPS = [...new Set(Object.values(VP.LIMITS).map(l => l.group))];
VP.screens.engineering = {
  title: 'Engineering', heading: 'ตั้งค่าวิศวกรรม',
  mount(el, sim) {
    el.innerHTML = `<div class="stackv"><section class="panel"><div class="body"><div class="row"><button id="saveEng" class="go" data-tip="save">ตรวจและบันทึก</button><button id="defaults" data-tip="defaults">คืนค่าเริ่มต้น</button><span id="engMsg" class="dim" role="status">ยังไม่มีการแก้ไข</span></div><ul id="engIssues" class="issues"></ul></div></section>
      <div class="cols c2"><section class="panel"><h2>Tag และ Scaling</h2><div class="scroll">
      <table><tr><th>Tag</th><th><span class="q" data-tip="desc" tabindex="0">คำอธิบาย</span></th><th>ช่วงหน้างาน</th><th><span class="q" data-tip="lo" tabindex="0">ที่ 4 mA</span></th><th><span class="q" data-tip="hi" tabindex="0">ที่ 20 mA</span></th><th class="n">ค่าตอนนี้</th></tr>
      ${Object.entries(VP.TAGS).map(([k, t]) => `<tr data-tag="${k}"><td><b>${t.name}</b></td><td data-tip="desc"><input type="text" data-f="desc" aria-label="คำอธิบาย ${t.name}" value="${esc(sim.desc[k])}"></td><td class="dim" style="white-space:nowrap">${t.range[0]}–${t.range[1]} ${t.unit}</td>
        <td data-tip="lo"><input type="number" step="any" data-f="lo" aria-label="4 mA ${t.name}" value="${sim.scale[k][0]}"></td><td data-tip="hi"><input type="number" step="any" data-f="hi" aria-label="20 mA ${t.name}" value="${sim.scale[k][1]}"></td><td class="n" data-f="now"></td></tr>`).join('')}</table></div></section>
      <div class="stackv">${GROUPS.map(g => `<section class="panel"><h2>${g === 'ระดับน้ำ' ? 'Interlock ระดับน้ำ' : g}</h2><div class="body">${Object.entries(VP.LIMITS).filter(([, l]) => l.group === g).map(([k, l]) => `<div class="limit" data-tip="il_${k}"><label class="q" for="il-${k}">${VP.TIPS['il_' + k].t}</label><input type="number" id="il-${k}" data-il="${k}" min="0" max="${l.hi}" step="0.1" value="${sim.interlock[k]}"><span class="dim">${l.unit}</span></div>`).join('')}</div></section>`).join('')}</div></div></div>`;
    const say = (t, cls) => { const m = $('#engMsg'); if (m) { m.textContent = t; m.className = cls; } };
    const issues = (hard, soft) => { const u = $('#engIssues'); if (u) u.innerHTML = [...hard.map(t => `<li class="err">${esc(t)}</li>`), ...soft.map(t => `<li class="amber">คำเตือน: ${esc(t)}</li>`)].join(''); };
    el.addEventListener('input', () => say('มีค่าที่ยังไม่ได้บันทึก', 'amber'));
    $('#saveEng').onclick = () => {
      const scale = {}, limits = {}, desc = {};
      for (const row of $$('[data-tag]', el)) { const k = row.dataset.tag; desc[k] = $('[data-f=desc]', row).value; scale[k] = [$('[data-f=lo]', row).value, $('[data-f=hi]', row).value]; }
      for (const i of $$('[data-il]', el)) limits[i.dataset.il] = i.value;
      VP.send(() => {
        const r = sim.applySettings(scale, limits);
        Object.assign(sim.desc, desc); VP.save(); issues(r.hard, r.soft);
        $$('[data-il]', el).forEach(i => i.classList.toggle('wrong', r.keys.includes(i.dataset.il)));
        if (r.hard.length) return say('ยังไม่ได้ใช้ค่าใหม่ เพราะค่าขัดแย้งกัน แก้ตามรายการแล้วบันทึกอีกครั้ง', 'err');
        for (const row of $$('[data-tag]', el)) { const k = row.dataset.tag; $('[data-f=lo]', row).value = sim.scale[k][0]; $('[data-f=hi]', row).value = sim.scale[k][1]; }
        for (const i of $$('[data-il]', el)) i.value = sim.interlock[i.dataset.il];
        say(r.bad.length ? 'บันทึกแล้ว ยกเว้นค่าที่ไม่ถูกต้องซึ่งใช้ค่าเดิม: ' + r.bad.join(', ') : 'บันทึกและใช้งานแล้ว', r.bad.length ? 'err' : 'okmsg');
      });
    };
    VP.confirmClick($('#defaults'), () => VP.send(() => {
      VP.clearSaved();
      const d = VP.createSim();
      Object.assign(sim.scale, d.scale); Object.assign(sim.desc, d.desc); Object.assign(sim.interlock, d.interlock);
      for (const k in VP.DEF_GAINS) sim.setGains(k, VP.DEF_GAINS[k]);
      if (!$('#engMsg')) return;
      const root = $('#main'), fresh = root.cloneNode(false); root.replaceWith(fresh); this.mount(fresh, sim); this.update();
      say('คืนค่าเริ่มต้นแล้ว', 'okmsg');
    }));
  },
  update(sim) { for (const row of $$('[data-tag]')) VP.text($('[data-f=now]', row), VP.val(sim, row.dataset.tag)); }
};
})();
