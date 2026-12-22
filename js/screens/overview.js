/* Plant Overview: ผัง P&ID 10 ขั้นตอน สองแถว + ตารางสรุป */
(function () {
'use strict';
const { $, $$, text, val, fmt } = VP;

const tip = (key, body) => `<g data-tip="${key}">${body}</g>`;
const face = (id, key, body) => `<g data-face="${id}" data-tip="${key}" role="button" tabindex="0" aria-label="เปิด Faceplate ${VP.label(id)}">${body}</g>`; /* คลิกเพื่อเปิดหน้าต่างควบคุม */
const name = (x, y, t) => `<text class="nm" x="${x}" y="${y}">${t}</text>`;
const line = (cls, d, id, arrow) => `<path class="${cls}" data-flow="${id}" d="${d}"${arrow ? ' marker-end="url(#arr)"' : ''}/><path class="mv" data-flow="${id}" d="${d}"/>`; /* เส้นที่สอง = น้ำที่ไหล */
const pipe = (d, id, arrow) => line('pipe', d, id, arrow);

/* วงกลมเครื่องมือวัด ISA: ตัวอักษรบน เลข loop ล่าง · เส้นกลาง = แสดงผลที่ห้องควบคุม */
function bubble(x, y, tag, room) {
  const [a, b] = tag.split('-');
  return `<circle class="bub" cx="${x}" cy="${y}" r="17"/>${room ? `<path class="stem" d="M${x - 17} ${y}H${x + 17}"/>` : ''}<text class="bt" x="${x}" y="${y - 3}">${a}</text><text class="bt" x="${x}" y="${y + 11}">${b}</text>`;
}
/* เครื่องมือวัด: stem = เส้นไปจุดวัด, (vx,vy) = ตำแหน่งตัวเลข */
const inst = (k, x, y, stem, vx, vy, left) => face(k, 'tag:' + k, `<path class="stem" d="${stem}"/>${bubble(x, y, VP.TAGS[k].name)}<text data-v="${k}" ${left ? 'class="l"' : ''} x="${vx}" y="${vy}"></text>`);

const tank = (x, y, w, h, level) => `<rect class="eq" x="${x}" y="${y}" width="${w}" height="${h}" style="stroke:none"/>
  <rect class="wet" ${level ? `data-water="${level}" data-h="${h}" data-bottom="${y + h}"` : ''} x="${x}" y="${y + h * 0.18}" width="${w}" height="${h * 0.82}"/><path class="ink" d="M${x} ${y}V${y + h}H${x + w}V${y}"/>`;
const mixer = (x, id) => `<path class="ink" d="M${x} 88V192"/><path class="ink spin" data-spin="${id}" d="M${x - 20} 186L${x + 20} 198V186L${x - 20} 198Z"/><circle class="pmp" data-pump="${id}" cx="${x}" cy="76" r="12"/><text class="bt" x="${x}" y="80">M</text>
  <text class="sub l" x="${x + 17}" y="72">${VP.label(id)}</text><text class="sub l" x="${x + 17}" y="86" data-ps="${id}"></text>`;
const pump = (x, y, p, r = 15) => `<circle class="pmp" data-pump="${p}" cx="${x}" cy="${y}" r="${r}"/><path class="ink" d="M${x - r * .5} ${y - r * .86}L${x + r} ${y}L${x - r * .5} ${y + r * .86}"/>`;
/* ปั๊มคู่ขนาน A/B พร้อมท่อร่วมดูดและส่ง */
const pair = (x, y, g) => face(g, 'eq_' + g, `${pipe(`M${x - 42} ${y + 70}V${y}H${x - 15}M${x + 15} ${y}H${x + 42}V${y + 35}`, g + 'A')}${pipe(`M${x - 42} ${y + 70}H${x - 15}M${x + 15} ${y + 70}H${x + 42}V${y + 35}`, g + 'B')}
  ${pump(x, y, g + 'A')}${pump(x, y + 70, g + 'B')}<text x="${x}" y="${y - 24}">${VP.label(g)}</text><text class="sub" x="${x}" y="${y + 30}" data-ps="${g}A"></text><text class="sub" x="${x}" y="${y + 100}" data-ps="${g}B"></text>`);
const filter = (x, media) => `<path class="eq" d="M${x - 30} 428q30 -32 60 0V524q-30 32 -60 0Z"/><rect x="${x - 29}" y="446" width="58" height="56" fill="url(#${media})" stroke="#1a1e20" stroke-width=".8"/>`;
const dose = (x, y, g, n) => face(g, 'eq_' + g, `${line('thin', `M${x + 46} ${y + 20}H${x + 56}`, g)}${[[6, 'A'], [34, 'B']].map(([o, s]) => line('thin', `M${x + 56} ${y + 20}V${y + o}H${x + 65}M${x + 83} ${y + o}H${x + 94}V${y + 20}`, g + s)).join('')}
  <rect class="eq" x="${x}" y="${y}" width="46" height="40"/><text class="bt" x="${x + 23}" y="${y + 24}">${n}</text>${pump(x + 74, y + 6, g + 'A', 9)}${pump(x + 74, y + 34, g + 'B', 9)}
  <text x="${x + 36}" y="${y + 60}">${VP.label(g)}</text><text class="l" x="${x + 64}" y="${y + 60}" data-v="D-${g}"></text>`);

function build() {
  return `<svg class="plant" viewBox="0 0 1000 712" role="img" aria-label="ผัง P&amp;ID กระบวนการผลิตน้ำ 10 ขั้นตอน">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#1a1e20"/></marker>
    <marker id="sar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#4a5256"/></marker>
    <pattern id="sand" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#e9e6dc"/><circle cx="1.500" cy="1.500" r=".9" fill="#4a4a42"/><circle cx="4.500" cy="4.500" r=".9" fill="#4a4a42"/></pattern>
    <pattern id="carbon" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#d3d5d1"/><path d="M0 0V6" stroke="#33393b" stroke-width="2.500"/></pattern>
    ${[['band0', '#b9d3ea'], ['band1', '#1f5fa8'], ['band2', '#6d3f96']].map(([id, c]) => `<filter id="${id}" x="-.07" y="-.08" width="1.14" height="1.16"><feFlood flood-color="${c}"/><feComposite in="SourceGraphic" operator="over"/></filter>`).join('')}
  </defs>
  <g id="fxKey" style="display:none"><text class="l" x="24" y="664" id="fxLabel"></text>
    ${[['#b9d3ea', 'ได้รับผล', 24], ['#1f5fa8', '▲ เพิ่มขึ้น', 112], ['#6d3f96', '▼ ลดลง', 206]].map(([c, t, x]) => `<rect x="${x}" y="676" width="16" height="12" fill="${c}"/><text class="l" x="${x + 22}" y="687">${t}</text>`).join('')}</g>
  ${name(66, 34, '1 Raw water intake')}${name(192, 34, '2 Raw water pumps')}${name(434, 34, '3 Coagulation')}${name(566, 34, '4 Flocculation')}${name(725, 34, '5 Clarifier')}

  ${pipe('M108 195H134', 'raw')}${pipe('M218 160H327', 'raw')}${pipe('M353 160H390', 'raw', 1)}${pipe('M476 160H518', 'raw', 1)}${pipe('M604 160H648', 'clar', 1)}
  ${pipe('M800 134H880V345H60V444', 'clar', 1)}
  <path class="sig" d="M146 399V330H284V226H340V184" marker-end="url(#sar)"/>

  ${tip('eq_intake', tank(24, 90, 84, 120, 'LT001'))}${inst('LT001', 66, 250, 'M66 210V233', 66, 284)}
  ${pair(176, 125, 'P101')}
  ${inst('PIT101', 250, 222, 'M250 205V160', 250, 256)}${inst('FT101', 278, 98, 'M278 115V160', 278, 74)}
  ${face('FV101', 'eq_FV101', `<path class="pmp" id="fv" d="M327 150L353 170V150L327 170Z"/><path class="ink" d="M340 160V172"/><path class="eq" d="M330 182a10 10 0 0 1 20 0Z"/><text x="340" y="126">FV-101</text><text x="340" y="142" data-v="fv"></text>`)}
  ${face('M201', 'eq_M201', tank(392, 100, 84, 120) + mixer(434, 'M201'))}${inst('AT201', 498, 262, 'M498 245V160', 498, 296)}
  ${face('M301', 'eq_M301', tank(520, 100, 84, 120) + mixer(562, 'M301'))}
  ${tip('eq_clar', `<path class="eq" d="M650 108V175L710 222H740L800 175V108"/><path class="wet" d="M651 124V174.500L710.500 221H739.500L799 174.500V124Z"/><path class="ink" d="M650 108V175L710 222H740L800 175V108M725 92V204M704 92H746"/><path class="ink spin slow" data-spin="rake" d="M668 176L716 212M782 176L734 212"/>`)}
  <path class="thin" d="M725 222V262" marker-end="url(#arr)"/><text class="sub" x="725" y="280">ตะกอนไปบำบัด</text>
  ${inst('AT501', 930, 200, 'M913 200H880', 930, 234)}
  ${line('thin', 'M394 282H404V222', 'DP201', 1)}${dose(300, 262, 'DP201', 'Alum')}

  <g transform="translate(0 40)">
  ${name(74, 575, '6 Filter feed')}${name(370, 575, '7 Sand filter')}${name(490, 575, '8 Carbon filter')}${name(671, 575, '9 Clear water')}${name(905, 606, '10 Treated water pumps')}
  ${pipe('M114 515H210', 'filt')}${pipe('M294 480H312V402H370V411', 'filt', 1)}${pipe('M370 540V553H430V402H490V411', 'filt', 1)}${pipe('M490 540V553H550V480H576', 'filt', 1)}
  ${pipe('M746 515H844', 'out')}${pipe('M928 480H988', 'out', 1)}<text class="sub" x="978" y="500">ชุมชน</text>${line('thin', 'M928 515V584H862', 'divert', 1)}${face('XV1001', 'eq_XV1001', '<path class="pmp" id="xv" d="M929 473L945 487V473L929 487Z"/><text class="sub" id="dvText" x="893" y="578"></text>')}<text class="trip" id="bwText" x="430" y="592"></text>
  <path class="sig" d="M146 403V393"/><path class="sig" d="M743 380H767"/><path class="sig" d="M784 397V412H826V625H738" marker-end="url(#sar)"/>

  ${tip('tag:LT601', tank(30, 410, 84, 120, 'LT601'))}${inst('LT601', 146, 420, 'M129 420H114', 168, 425, 1)}
  ${face('LIC601', 'sp_LIC601', bubble(146, 376, 'LIC-601', 1) + '<text class="l" x="168" y="381" data-v="spL"></text>')}
  ${pair(252, 445, 'P601')}
  ${face('F701', 'eq_F701', filter(370, 'sand'))}${tip('eq_F702', filter(490, 'carbon'))}
  ${inst('PIT701', 340, 372, 'M340 389V402', 362, 377, 1)}${inst('PIT702', 460, 372, 'M460 389V402', 482, 377, 1)}
  ${tip('tag:LT801', tank(578, 410, 168, 120, 'LT801'))}
  ${inst('AT801', 590, 380, 'M590 397V480', 590, 357)}${inst('AT802', 658, 380, 'M658 397V480', 658, 339)}${inst('AT803', 726, 380, 'M726 397V480', 726, 357)}
  ${inst('LT801', 784, 458, 'M767 458H746', 784, 491)}
  ${face('AIC803', 'sp_AIC803', bubble(784, 380, 'AIC-803', 1) + '<text class="l" x="806" y="385" data-v="spA"></text>')}
  ${line('thin', 'M594 625H604V532', 'DP203', 1)}${dose(500, 605, 'DP203', 'Lime')}
  ${line('thin', 'M726 625H736V532', 'DP202', 1)}${dose(632, 605, 'DP202', 'Cl₂')}
  ${pair(886, 445, 'P1001')}
  ${inst('FT1001', 954, 420, 'M954 437V480', 954, 396)}${inst('PIT1001', 954, 536, 'M954 519V480', 954, 570)}
  </g></svg>`;
}

const SUMMARY = [['ความขุ่นน้ำดิบ', 'AT001'], ['หลังตกตะกอน', 'AT501'], ['น้ำใส', 'AT801'], ['pH น้ำใส', 'AT802'], ['คลอรีนคงเหลือ', 'AT803']];
const LEVELS = [['บ่อน้ำดิบ', 'LT001'], ['ถังพักก่อนกรอง', 'LT601'], ['ถังน้ำใส', 'LT801']];

VP.screens.overview = {
  title: 'Overview', heading: 'ภาพรวมโรงงาน',
  mount(el, sim) {
    const panel = (title, rows) => `<section class="panel"><h2>${title}</h2><table>${rows}</table></section>`;
    el.innerHTML = `<div class="overview"><section class="panel scroll">${build()}</section><div class="stackv">
      ${panel('คุณภาพน้ำ', SUMMARY.map(([n, k]) => `<tr data-tip="tag:${k}"><td>${n}</td><td class="n" data-side="${k}"></td></tr>`).join('') + '<tr><td>ลดความขุ่นได้</td><td class="n" data-side="eff"></td></tr>')}
      ${panel('ระดับถัง', LEVELS.map(([n, k]) => `<tr data-tip="tag:${k}"><td>${n}${VP.gauge(k, VP.TAGS[k].range[1])}</td><td class="n" data-side="${k}"></td></tr>`).join(''))}
      ${panel('Control loop', '<tr><th>Loop</th><th class="n">SP</th><th class="n">PV</th><th class="n">OP %</th><th>Mode</th></tr>' + Object.entries(sim.loops).map(([id, l]) => `<tr data-tip="sp_${id}"><td style="white-space:nowrap">${l.name}</td>${['sp', 'pv', 'op'].map(f => `<td class="n" data-l="${id}:${f}"></td>`).join('')}<td data-l="${id}:mode"></td></tr>`).join(''))}
      </div></div>`;
  },
  update(sim) {
    const set = (id, t) => text($(`[data-v="${id}"]`), t);
    for (const k in VP.TAGS) {
      const n = VP.NORMAL[k], out = sim.bad[k] || (sim.bits.SYS_RUN && n && (sim.pv[k] < n[0] || sim.pv[k] > n[1])), el = $(`[data-v="${k}"]`);
      if (!el) continue;
      text(el, VP.TAGS[k].unit === 'pH' && !sim.bad[k] ? 'pH ' + fmt(sim.pv[k], 2) : val(sim, k));
      el.classList.toggle('trip', !!out);
    }
    set('fv', fmt(sim.ao.FV101, 0) + ' %');
    set('spL', 'SP ' + fmt(sim.loops.LIC601.sp, 2)); set('spA', 'SP ' + fmt(sim.loops.AIC803.sp, 2));
    for (const c of $$('[data-pump]')) {
      const p = c.dataset.pump, bad = sim.di[p + '_OL'] || sim.bits[p + '_FAIL'], run = sim.di[p + '_FB'];
      c.setAttribute('class', 'pmp ' + (bad ? 'bad' : run ? 'run' : ''));
      const s = $(`[data-ps="${p}"]`); if (!s) continue;
      const side = /[AB]$/.test(p) ? p.slice(-1) + ' ' : '';
      text(s, side + (bad ? 'TRIP' : run ? 'RUN' : side && sim.cmd[p] ? 'STBY' : 'STOP')); s.classList.toggle('trip', !!bad);
    }
    for (const r of $$('[data-water]')) {
      const k = r.dataset.water, frac = sim.bad[k] ? 0 : Math.max(0, Math.min(1, sim.pv[k] / VP.TAGS[k].range[1])), h = Number(r.dataset.h) * frac;
      r.setAttribute('height', h); r.setAttribute('y', Number(r.dataset.bottom) - h);
    }
    const raw = !sim.bad.FT101 && sim.pv.FT101 > 5;
    const flows = { raw, clar: raw, filt: sim.di.P601A_FB || sim.di.P601B_FB, out: sim.run('P1001') && !sim.dout.XV1001, divert: sim.run('P1001') && sim.dout.XV1001 };
    for (const g of VP.GROUPS) for (const x of 'AB') flows[g.id + x] = sim.di[g.id + x + '_FB'];
    for (const s of $$('[data-spin]')) s.classList.toggle('on', s.dataset.spin === 'rake' ? !!sim.bits.SYS_RUN : !!sim.di[s.dataset.spin + '_FB']);
    for (const g of ['DP201', 'DP202', 'DP203']) { flows[g] = sim.ao[g] > 1; set('D-' + g, fmt(sim.ao[g], 0) + ' %'); }
    for (const p of $$('[data-flow]')) p.classList.toggle('off', !flows[p.dataset.flow]);
    $('#fv').setAttribute('class', 'pmp ' + (sim.ao.FV101 > 1 ? 'run' : ''));

    $('#xv').setAttribute('class', 'pmp ' + (sim.dout.XV1001 ? 'warn' : flows.out ? 'run' : ''));
    text($('#dvText'), sim.dout.XV1001 ? 'เบี่ยงน้ำกลับ' : ''); text($('#bwText'), sim.bwStep() ? 'Backwash: ' + VP.STEPS[sim.bwStep()].name : '');

    /* แถบสี: ค่าที่ได้รับผลจากสิ่งที่เพิ่งปรับ */
    const band = (n, id, arrow) => {
      const m = VP.effects.of(id), alarm = n.classList.contains('trip');
      const c = !m ? '' : alarm || !m.dir ? 'fx0' : m.dir > 0 ? 'fx1' : 'fx2';
      for (const x of ['fx0', 'fx1', 'fx2']) n.classList.toggle(x, x === c);
      if (arrow && m && m.dir) n.textContent += m.dir > 0 ? '▲' : '▼';
    };
    for (const n of $$('.plant [data-v]')) band(n, n.dataset.v, true);
    for (const n of $$('.plant [data-ps]')) band(n, n.dataset.ps);
    const what = VP.effects.label(); $('#fxKey').style.display = what ? '' : 'none'; if (what) text($('#fxLabel'), 'เพิ่งปรับ: ' + what);

    VP.setGauges(sim);
    for (const td of $$('[data-side]')) {
      const k = td.dataset.side;
      if (k === 'eff') text(td, sim.pv.AT001 > 0 && !sim.bad.AT801 ? fmt((1 - sim.pv.AT801 / sim.pv.AT001) * 100) + ' %' : '-');
      else text(td, k === 'AT802' && !sim.bad[k] ? fmt(sim.pv[k], 2) : val(sim, k));
      band(td, k);
    }
    for (const td of $$('[data-l]')) {
      const [id, f] = td.dataset.l.split(':'), l = sim.loops[id];
      text(td, f === 'sp' ? fmt(l.sp, 2) : f === 'pv' ? (sim.bad[l.pv] ? 'BAD' : fmt(sim.pv[l.pv], 2)) : f === 'op' ? fmt(sim.ao[l.ao], 0) : l.mode);
    }
  }
};
})();
