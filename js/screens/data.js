/* Alarm Center, Engineering Station */
(function () {
'use strict';
const { $, $$, esc, clock } = VP;

VP.screens.alarms = {
  title: 'Alarms', heading: 'ศูนย์แจ้งเตือน',
  mount(el, sim) {
    el.innerHTML = `<div class="cols c2"><section class="panel"><h2>Alarm <small>เหตุที่เกิดก่อนมักเป็นต้นเหตุของรายการอื่น</small><button id="ackAll" class="end" data-tip="ack">รับทราบทั้งหมด</button></h2><div class="scroll"><table id="alarmTable"></table></div></section>
      <section class="panel"><h2>บันทึกเหตุการณ์</h2><div class="scroll" style="max-height:560px"><table id="events"></table></div></section></div>`;
    el.addEventListener('click', e => {
      if (e.target.id === 'ackAll') sim.ack();
      if (e.target.dataset.ack) sim.ack(e.target.dataset.ack);
      this.update(sim);
    });
  },
  update(sim) {
    $('#ackAll').disabled = !sim.alarms.some(a => !a.acked);
    VP.html($('#alarmTable'), sim.alarms.length ? '<tr><th>เวลา</th><th>ระดับ</th><th>เกิดอะไรขึ้น</th><th>สาเหตุที่เป็นไปได้</th><th>สถานะ</th><th></th></tr>' + sim.alarms.map(a =>
      `<tr class="${a.active ? '' : 'gone'}"><td>${clock(a.t)}</td><td><span class="prio ${a.pri}">${a.pri === 'HIGH' ? 'Alarm' : 'Warning'}</span></td><td>${esc(a.msg)}</td><td class="dim">${a.causes.map(esc).join('<br>')}</td>
      <td>${a.active ? '<span class="lamp bad"></span>ยังเกิดอยู่' : '<span class="lamp"></span>กลับปกติแล้ว'}</td>
      <td>${a.acked ? '<span class="dim">รับทราบแล้ว</span>' : `<button data-ack="${a.id}" data-tip="ack">รับทราบ</button>`}</td></tr>`).join('') : '<tr><td class="empty">ไม่มี alarm</td></tr>');
    VP.html($('#events'), sim.events.slice(0, 40).map(ev => `<tr><td class="dim" width="64">${clock(ev.t)}</td><td>${esc(ev.msg)}</td></tr>`).join('') || '<tr><td class="empty">ยังไม่มีเหตุการณ์</td></tr>');
  }
};

/* ---------- Engineering Station ---------- */
VP.screens.engineering = {
  title: 'Engineering', heading: 'ตั้งค่าวิศวกรรม',
  mount(el, sim) {
    el.innerHTML = `<div class="stackv"><section class="panel"><div class="body row"><button id="saveEng" class="go" data-tip="save">บันทึกและใช้งาน</button><button id="defaults" data-tip="defaults">คืนค่าเริ่มต้น</button><span id="engMsg" class="dim" role="status">ยังไม่มีการแก้ไข</span></div></section>
      <div class="cols c2"><section class="panel"><h2>Tag และ Scaling</h2><div class="scroll">
      <table><tr><th>Tag</th><th><span class="q" data-tip="desc" tabindex="0">คำอธิบาย</span></th><th>ช่วงหน้างาน</th><th><span class="q" data-tip="lo" tabindex="0">ที่ 4 mA</span></th><th><span class="q" data-tip="hi" tabindex="0">ที่ 20 mA</span></th><th class="n">ค่าตอนนี้</th></tr>
      ${Object.entries(VP.TAGS).map(([k, t]) => `<tr data-tag="${k}"><td><b>${t.name}</b></td><td data-tip="desc"><input type="text" data-f="desc" aria-label="คำอธิบาย ${t.name}" value="${esc(sim.desc[k])}"></td><td class="dim" style="white-space:nowrap">${t.range[0]}–${t.range[1]} ${t.unit}</td>
        <td data-tip="lo"><input type="number" step="any" data-f="lo" aria-label="4 mA ${t.name}" value="${sim.scale[k][0]}"></td><td data-tip="hi"><input type="number" step="any" data-f="hi" aria-label="20 mA ${t.name}" value="${sim.scale[k][1]}"></td><td class="n" data-f="now"></td></tr>`).join('')}</table></div></section>
      <section class="panel"><h2>Interlock</h2><div class="body">${Object.keys(VP.INTERLOCKS).map(k => `<div class="field" data-tip="il_${k}"><label class="cap q" for="il-${k}">${VP.TIPS['il_' + k].t}</label><div class="row"><input type="number" id="il-${k}" data-il="${k}" min="0" max="5" step="0.1" value="${sim.interlock[k]}"><span class="dim">m</span></div></div>`).join('')}</div></section></div></div>`;
    const say = (t, cls) => { const m = $('#engMsg'); m.textContent = t; m.className = cls; };
    el.addEventListener('input', () => say('มีค่าที่ยังไม่ได้บันทึก', 'amber'));
    $('#saveEng').onclick = () => {
      const bad = [];
      for (const row of $$('[data-tag]', el)) {
        const k = row.dataset.tag;
        sim.desc[k] = $('[data-f=desc]', row).value;
        if (!sim.setScale(k, $('[data-f=lo]', row).value, $('[data-f=hi]', row).value)) {
          bad.push(VP.TAGS[k].name); $('[data-f=lo]', row).value = sim.scale[k][0]; $('[data-f=hi]', row).value = sim.scale[k][1];
        }
      }
      for (const i of $$('[data-il]', el)) if (!sim.setInterlock(i.dataset.il, i.value)) { bad.push(VP.TIPS['il_' + i.dataset.il].t); i.value = sim.interlock[i.dataset.il]; }
      VP.save();
      say(bad.length ? 'บันทึกแล้ว ยกเว้นค่าที่ไม่ถูกต้องซึ่งใช้ค่าเดิม: ' + bad.join(', ') : 'บันทึกและใช้งานแล้ว', bad.length ? 'err' : 'okmsg');
    };
    VP.confirmClick($('#defaults'), () => {
      VP.clearSaved();
      const d = VP.createSim();
      Object.assign(sim.scale, d.scale); Object.assign(sim.desc, d.desc); Object.assign(sim.interlock, d.interlock);
      for (const k in VP.DEF_GAINS) sim.setGains(k, VP.DEF_GAINS[k]);
      const root = $('#main'), fresh = root.cloneNode(false); root.replaceWith(fresh); this.mount(fresh, sim); this.update(sim);
      const m = $('#engMsg'); m.textContent = 'คืนค่าเริ่มต้นแล้ว'; m.className = 'okmsg';
    });
  },
  update(sim) { for (const row of $$('[data-tag]')) VP.text($('[data-f=now]', row), VP.val(sim, row.dataset.tag)); }
};
})();
