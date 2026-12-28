/* Training: สุ่มเหตุการณ์ → ตรวจ → วินิจฉัย → ซ่อม (ไม่มีคะแนน) */
(function () {
'use strict';
const { $, $$, esc, clock, text } = VP;
let st = null, last = null;
const fresh = () => ({ fault: null, log: [], solved: false, repaired: false, revealed: false, feedback: '', bad: false });
VP.resetHooks.push(() => { st = fresh(); });

function start(sim) {
  if (!sim.bits.ST_RUN) { st = fresh(); st.feedback = 'โรงงานยังไม่ได้เดินปกติ อาการเสียจะไม่แสดง กด START แล้วรอจนเดินปกติก่อนสุ่มเหตุการณ์'; st.bad = true; return; }
  VP.wake();
  const pool = VP.FAULTS.filter(f => f.id !== last), f = pool[Math.floor(Math.random() * pool.length)];
  sim.injectFault(f.id); last = f.id;
  st = fresh(); st.fault = f; st.t = sim.t;
}

VP.screens.training = {
  title: 'Training', heading: 'ฝึกแก้ปัญหา', 
  mount(el, sim) {
    el.innerHTML = `<div class="stackv steps">
      <section class="panel"><h2>รับแจ้งเหตุ<button id="rand" class="go end" data-tip="rand">สุ่มเหตุการณ์</button></h2><div class="body"><p class="report" id="brief"></p>
        <div class="row"><span class="dim">ดูข้อมูลประกอบที่</span><a href="#overview" class="lnk">Overview</a><a href="#alarms" class="lnk">Alarms</a><a href="#plc" class="lnk">PLC</a><a href="#historian" class="lnk">Historian</a></div></div></section>
      <div class="cols c3 steps" style="counter-reset:none">
      <section class="panel" data-step><h2>ตรวจหน้างาน</h2><div class="body"><p class="dim">เลือกอุปกรณ์ที่สงสัย เพื่อดูสภาพจริงเทียบกับค่าบนจอ</p><div class="eqs" data-tip="check">${VP.EQUIPMENT.map(e => `<button data-eq="${esc(e)}">${esc(e)}</button>`).join('')}</div><div id="checks" style="margin-top:10px"></div></div></section>
      <section class="panel" data-step><h2>วินิจฉัย</h2><div class="body"><label class="field" data-tip="dx"><span class="cap q">สาเหตุคือ</span><select id="dx" style="width:100%"><option value="">เลือกสาเหตุ</option>${VP.FAULTS.map(f => `<option value="${f.id}">${esc(f.eq)}: ${esc(f.name)}</option>`).join('')}</select></label>
        <div class="row field"><span data-tip="submit"><button id="submit">ยืนยันวินิจฉัย</button></span><span data-tip="reveal"><button id="reveal">ดูเฉลย</button></span></div><p id="feedback" class="field" role="status"></p></div></section>
      <section class="panel" data-step><h2>ซ่อมและเดินเครื่องใหม่</h2><div class="body"><p class="dim">ส่งช่างซ่อมต้นเหตุ แล้วกด RESET เพื่อปลดล็อกปั๊ม จากนั้นดูจนทุกค่ากลับปกติ</p>
        <div class="row"><span data-tip="repair"><button id="repair" class="go">ส่งช่างซ่อม</button></span><button id="reset2" data-tip="reset">RESET</button></div><p id="after" class="field" role="status"></p></div></section></div></div>`;
    const done = () => this.update();
    $('#rand').onclick = () => { start(sim); $('#dx').value = ''; done(); };
    $$('[data-eq]', el).forEach(b => b.onclick = () => { st.log.unshift([sim.t, b.dataset.eq, sim.fieldCheck(b.dataset.eq)]); st.log.length = Math.min(st.log.length, 12); done(); });
    $('#submit').onclick = () => {
      const id = $('#dx').value;
      if (!id) { st.feedback = 'เลือกสาเหตุก่อน'; st.bad = true; }
      else if (sim.diagnose(id)) { st.solved = true; st.bad = false; st.feedback = 'ถูกต้อง ไปขั้นตอนซ่อมได้'; }
      else { st.bad = true; st.feedback = 'ยังไม่ใช่ ลองเทียบสิ่งที่ PLC สั่ง กับสิ่งที่เกิดจริงหน้างาน'; }
      done();
    };
    $('#repair').onclick = () => { sim.repair(); st.repaired = true; done(); };
    $('#reset2').onclick = () => VP.send(() => { VP.wake(); sim.press('RESET'); });
    $('#reveal').onclick = () => { st.revealed = true; st.bad = false; st.feedback = 'เฉลย: ' + st.fault.eq + ' ' + st.fault.name; done(); };
  },
  update(sim) {
    const active = st.fault && !st.repaired, ready = st.solved || st.revealed;
    text($('#brief'), !st.fault ? 'ยังไม่มีเหตุ กด "สุ่มเหตุการณ์" เพื่อเริ่มฝึก' : clock(st.t) + ' ' + st.fault.report);
    const fb = $('#feedback'); text(fb, st.feedback); fb.className = 'field ' + (st.bad ? 'err' : 'okmsg');
    $('#submit').disabled = !active || ready; $('#reveal').disabled = !active || ready; $('#repair').disabled = !active || !ready;
    const steps = $$('[data-step]');
    steps[0].classList.toggle('wait', !st.fault); steps[1].classList.toggle('wait', !st.fault); steps[2].classList.toggle('wait', !ready);
    const calm = !sim.alarms.some(a => a.active);
    text($('#after'), !st.repaired ? '' : 'ซ่อมแล้ว: ' + st.fault.fix + (calm ? ' ไม่มี alarm ค้างแล้ว' : ' ยังมี alarm กด RESET แล้วรอค่ากลับปกติ')); $('#after').className = 'field ' + (calm ? 'okmsg' : 'amber');
    VP.html($('#checks'), st.log.map(([t, eq, r]) => `<div class="finding"><b>${esc(eq)}</b> <span class="dim">${clock(t)}</span><br>${esc(r)}</div>`).join(''));
  }
};
})();
