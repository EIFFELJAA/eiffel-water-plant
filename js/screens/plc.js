/* PLC Monitor: I/O และ Ladder */
(function () {
'use strict';
const { $, $$, fmt } = VP;
let area = 'P-101';
const addr = (prefix, i) => prefix + Math.floor(i / 8) + '.' + (i % 8);
const DI = ['START_PB', 'STOP_PB', 'RESET_PB', 'BW_PB', 'ESTOP_OK', ...VP.MOTORS.map(m => m + '_FB'), ...VP.MOTORS.map(m => m + '_OL')];
const DO = [...VP.MOTORS, 'HORN', 'XV1001'];
const lamp = on => `<span class="lamp ${on ? 'on' : ''}"></span>${on ? '1' : '0'}`;

/* วาด rung จาก expression เดียวกับที่ PLC ใช้รัน */
function draw(e, bits, powerIn, mark) {
  if (e.and) {
    let p = powerIn;
    const h = e.and.map(x => { const r = draw(x, bits, p, mark); p = r.out; return r.html; }).join('');
    return { html: `<div class="ser">${h}</div>`, out: p };
  }
  if (e.or) {
    const rs = e.or.map(x => draw(x, bits, powerIn, mark));
    return { html: `<div class="par ${powerIn ? 'pi' : ''} ${rs.some(r => r.out) ? 'po' : ''}">${rs.map(r => `<div class="br">${r.html}</div>`).join('')}</div>`, out: rs.some(r => r.out) };
  }
  const closed = e.nc ? !bits[e.c] : !!bits[e.c], out = powerIn && closed;
  return { html: `<div class="ct ${e.nc ? 'nc' : ''} ${powerIn ? 'pi' : ''} ${out ? 'po' : ''} ${closed ? 'closed' : powerIn && mark ? 'blk' : ''}" data-tip="bit:${e.c}"><span>${e.c}</span><i><b></b></i></div>`, out };
}

VP.screens.plc = {
  title: 'PLC', heading: 'PLC Monitor',
  mount(el, sim) {
    const areas = [...new Set(VP.RUNGS.map(r => r.area))];
    const io = (title, sub, id) => `<section class="panel"><h2>${title} <small>${sub}</small></h2><div class="scroll" style="max-height:330px"><table id="${id}"></table></div></section>`;
    el.innerHTML = `<div class="stackv"><section class="panel"><h2>Ladder Logic</h2><div class="body"><div class="seg" style="flex-wrap:wrap" role="group" data-tip="area" aria-label="กลุ่ม Ladder">${areas.map(a => `<button data-area="${a}">${a}</button>`).join('')}</div>
      <p class="dim" style="margin-top:10px;max-width:none">เส้นเขียวคือมีไฟผ่าน ชื่อพื้นเหลืองคือจุดที่ไฟหยุด ขีดเฉียงคือหน้าสัมผัสปกติปิด (NC)</p><div class="scroll" id="ladder"></div></div></section>
      <div class="cols" style="grid-template-columns:repeat(auto-fit,minmax(290px,1fr))">${io('Digital Input', '', 'di')}${io('Digital Output', '', 'do')}${io('Analog Input', '4–20 mA', 'ai')}${io('Analog Output', '4–20 mA', 'ao')}</div></div>`;
    $$('[data-area]', el).forEach(b => b.onclick = () => { area = b.dataset.area; this.update(); });
  },
  update(sim) {
    const head = '<tr><th>Address</th><th>Tag</th><th>สถานะ</th></tr>';
    VP.html($('#di'), head + DI.map((k, i) => `<tr><td class="dim">${addr('I', i)}</td><td>${k}</td><td>${lamp(sim.di[k])}</td></tr>`).join(''));
    VP.html($('#do'), head + DO.map((k, i) => `<tr><td class="dim">${addr('Q', i)}</td><td>${k}_DO</td><td>${lamp(sim.dout[k])}</td></tr>`).join(''));
    VP.html($('#ai'), '<tr><th>Tag</th><th class="n">mA</th><th class="n">Raw</th><th class="n">ค่าจริง</th></tr>' + Object.keys(VP.TAGS).map(k =>
      `<tr data-tip="tag:${k}"><td>${VP.TAGS[k].name}</td><td class="n">${fmt(sim.ai[k], 2)}</td><td class="n">${Math.round((sim.ai[k] - 4) / 16 * 27648)}</td><td class="n ${sim.bad[k] ? 'err' : ''}">${VP.val(sim, k)}</td></tr>`).join(''));
    VP.html($('#ao'), '<tr><th>ปลายทาง</th><th class="n">%</th><th class="n">mA</th></tr>' + Object.entries(VP.AO).map(([k, n]) =>
      `<tr><td>${n}</td><td class="n">${fmt(sim.ao[k])}</td><td class="n">${fmt(4 + 16 * sim.ao[k] / 100, 2)}</td></tr>`).join(''));
    $$('[data-area]').forEach(b => b.classList.toggle('sel', b.dataset.area === area));
    VP.html($('#ladder'), VP.RUNGS.map((r, i) => {
      if (r.area !== area) return '';
      const d = draw(r.expr, sim.bits, true, !VP.evalExpr(r.expr, sim.bits)), t = r.ton ? `TON ${fmt(sim.acc[r.out] || 0, 1)}/${r.ton} s · ` : '';
      return `<div>Rung ${i + 1}: ${r.title}</div><div class="rung">${d.html}<div class="coil ${d.out ? 'pi' : ''}"><span>${t}${r.out}</span><i><b></b></i></div></div>`;
    }).join(''));
  }
};
})();
