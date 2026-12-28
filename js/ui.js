/* โครง UI: เมนู, แถบสถานะ, นาฬิกาจำลอง, กราฟ, การบันทึกค่า */
(function () {
'use strict';
const KEY = 'vip-config-v2';
VP.screens = {};
VP.order = ['overview', 'control', 'sequence', 'tuning', 'plc', 'alarms', 'historian', 'engineering', 'network', 'training'];
VP.hooks = []; /* เรียกหลังทุก sim.step */
VP.resetHooks = [];
VP.$ = (q, el) => (el || document).querySelector(q);
VP.$$ = (q, el) => [...(el || document).querySelectorAll(q)];
VP.esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
VP.fmt = (v, d = 1) => Number.isFinite(v) ? v.toFixed(d).replace(/^-(0\.?0*)$/, '$1') : '-';
VP.val = (sim, k) => sim.bad[k] ? 'BAD' : VP.fmt(sim.pv[k], VP.TAGS[k].dec) + ' ' + VP.TAGS[k].unit;
VP.clock = t => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
VP.text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
/* ช่วงปกติของแต่ละค่า · คุณภาพน้ำตามเกณฑ์ที่ตั้งใน Engineering (ดู syncNormal) */
VP.NORMAL = { LT001: [1.5, 4.5], LT601: [1, 3.3], LT801: [1.8, 4.4], AT501: [0, 7], AT801: [0, 0.5], AT802: [6.8, 8], AT803: [0.5, 1.5], PIT701: [0, 4.2], PIT702: [0, 3.4] };
VP.gauge = (k, max) => {
  const [lo, hi] = VP.NORMAL[k], p = v => v / max * 100;
  return `<div class="gauge" data-gauge="${k}" data-max="${max}"><i class="zone" style="left:${p(lo)}%;width:${p(hi - lo)}%"></i><i class="fill"></i><i class="sp"></i><span>0</span><span>${max} ${VP.TAGS[k].unit}</span></div>`;
};
/* แถบตั้งของ faceplate */
VP.vbar = (k, max) => {
  const [lo, hi] = VP.NORMAL[k];
  return `<div class="vbar" data-gauge="${k}" data-max="${max}"><i class="zone" style="bottom:${lo / max * 100}%;height:${(hi - lo) / max * 100}%"></i><i class="fill"></i><i class="sp"></i></div>`;
};
VP.setGauges = (sim, el) => VP.$$('[data-gauge]', el).forEach(g => {
  const k = g.dataset.gauge, max = Number(g.dataset.max), v = sim.bad[k] ? 0 : sim.pv[k], n = VP.NORMAL[k];
  const pct = x => Math.max(0, Math.min(100, x / max * 100)) + '%';
  const up = g.classList.contains('vbar');
  g.children[1].style[up ? 'height' : 'width'] = pct(v); g.classList.toggle('out', v < n[0] || v > n[1]);
  const l = Object.values(sim.loops).find(x => x.pv === k);
  g.children[2].style.display = l ? '' : 'none'; if (l) g.children[2].style[up ? 'bottom' : 'left'] = pct(l.sp);
});
/* ปุ่มที่ย้อนกลับไม่ได้: ต้องกดสองครั้ง */
VP.confirmClick = (b, fn) => {
  const label = b.textContent; let timer = 0;
  const reset = () => { clearTimeout(timer); timer = 0; b.textContent = label; b.classList.remove('sure'); };
  b.onclick = () => { if (timer) { reset(); fn(); } else { b.textContent = 'กดอีกครั้งเพื่อยืนยัน'; b.classList.add('sure'); timer = setTimeout(reset, 3000); } };
};
VP.html = (el, h) => { if (el && el._h !== h) { el._h = h; el.innerHTML = h; } };

const syncNormal = il => { VP.NORMAL.AT801[1] = il.turbMax; VP.NORMAL.AT802 = [il.phMin, il.phMax]; VP.NORMAL.AT803 = [il.clMin, il.clMax]; };
function load() {
  let c = null; try { c = JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; }
  /* ค่าเริ่มต้นเดิมของ LIC-601 จูนไว้กับโมเดลเก่า */
  const g = c && c.gains && c.gains.LIC601; if (g && g.kp === 3 && g.ki === 0.08 && g.kd === 6) delete c.gains.LIC601;
  return c;
}
VP.save = () => { try { localStorage.setItem(KEY, JSON.stringify(VP.sim.exportConfig())); } catch (e) { /* เบราว์เซอร์ไม่ให้บันทึก */ } };
VP.clearSaved = () => { try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มีอะไรให้ลบ */ } };

/* series: [{label,color,dash,fill,data:[[x,y],...]}] · คืนฟังก์ชันแปลง pixel → x */
VP.chart = function (canvas, series, o = {}) {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = window.devicePixelRatio || 1;
  if (!w) return;
  canvas.width = w * r; canvas.height = h * r;
  const g = canvas.getContext('2d'); g.scale(r, r); g.font = '11px Tahoma, "Leelawadee UI", sans-serif';
  const L = o.left || 48, R = 14, T = o.noLegend ? 8 : 26, B = 22;
  const pts = series.flatMap(s => s.data);
  const x0 = o.xMin ?? Math.min(0, ...pts.map(p => p[0]));
  const x1 = Math.max(o.xMax ?? Math.max(x0 + 1, ...pts.map(p => p[0])), x0 + 1);
  let y0 = o.yMin ?? Math.floor(Math.min(0, ...pts.map(p => p[1]))), y1 = o.yMax ?? Math.ceil(Math.max(1, ...pts.map(p => p[1])));
  if (y1 <= y0) y1 = y0 + 1;
  const X = x => L + (x - x0) / (x1 - x0) * (w - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);
  if (o.band) { g.fillStyle = '#2f7d4622'; g.fillRect(L, Y(o.band[1]), w - L - R, Y(o.band[0]) - Y(o.band[1])); }
  g.strokeStyle = '#d9dbd7'; g.fillStyle = '#3f474a'; g.lineWidth = 1;
  const ny = o.yTicks || 5, dec = o.dec ?? ((y1 - y0) / ny < 1 ? 1 : 0);
  for (let i = 0; i <= ny; i++) {
    const y = y0 + (y1 - y0) * i / ny;
    g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(w - R, Y(y)); g.stroke();
    g.textAlign = 'right'; if (!o.yFmt) g.fillText(y.toFixed(dec), L - 5, Y(y) + 4);
  }
  if (o.yFmt) o.yFmt.forEach(([y, t]) => g.fillText(t, L - 4, Y(y) + 4));
  for (let i = 0; i <= 5; i++) {
    const x = x0 + (x1 - x0) * i / 5;
    g.textAlign = 'center'; g.fillText((o.xFmt || (v => v.toFixed(0) + 's'))(x), Math.min(X(x), w - 22), h - 5);
  }
  g.save(); g.beginPath(); g.rect(L, T - 2, w - L - R, h - T - B + 4); g.clip();
  for (const s of series) {
    if (!s.data.length) continue;
    g.strokeStyle = s.color; g.lineWidth = s.width || 1.500; g.setLineDash(s.dash ? [6, 5] : []);
    g.beginPath();
    s.data.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1])));
    g.stroke(); g.setLineDash([]);
    if (s.fill !== undefined) {
      g.lineTo(X(s.data[s.data.length - 1][0]), Y(s.fill)); g.lineTo(X(s.data[0][0]), Y(s.fill));
      g.globalAlpha = 0.18; g.fillStyle = s.color; g.fill(); g.globalAlpha = 1;
    }
  }
  if (o.cursor !== undefined && o.cursor !== null) {
    g.strokeStyle = '#000000'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(o.cursor), T); g.lineTo(X(o.cursor), h - B); g.stroke();
  }
  g.restore();
  for (const m of o.marks || []) {
    g.strokeStyle = g.fillStyle = m.color; g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(X(m.x), T); g.lineTo(X(m.x), h - B); g.stroke(); g.setLineDash([]);
    const right = X(m.x) > w - 150; g.textAlign = right ? 'right' : 'left'; g.fillText(m.label, X(m.x) + (right ? -6 : 6), h - B - 8);
  }
  if (!o.noLegend) {
    let lx = L; g.textAlign = 'left';
    for (const s of series) { g.fillStyle = s.color; g.fillRect(lx, 9, 14, 3); g.fillText(s.label, lx + 20, 15); lx += g.measureText(s.label).width + 38; }
  }
  return px => x0 + (px - L) / (w - L - R) * (x1 - x0);
};

/* ---------- ตรึง Overview ไว้ข้างหน้าอื่น ---------- */
let pinned = true;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* ไม่บันทึกก็ใช้งานต่อได้ */ } return null; };
function dock() {
  const el = VP.$('#dock'), on = pinned && current !== VP.screens.overview;
  if (on && !el.firstChild) VP.screens.overview.mount(el, VP.sim);
  if (!on) el.textContent = ''; /* มีผังได้ทีละชุด */
  el.hidden = VP.$('#split').hidden = !on; VP.$('#work').classList.toggle('pinned', on);
  const b = VP.$('#pinToggle'); b.textContent = pinned ? 'ตรึง Overview: เปิด' : 'ตรึง Overview: ปิด'; b.setAttribute('aria-pressed', pinned);
}
function initDock() {
  const work = VP.$('#work'), bar = VP.$('#split'), root = document.documentElement;
  pinned = store('eiffel-pin') !== 'off';
  const sized = () => { root.style.setProperty('--hh', VP.$('header').offsetHeight + 'px'); root.style.setProperty('--fh', VP.$('footer').offsetHeight + 'px'); };
  const ro = new ResizeObserver(sized); ro.observe(VP.$('header')); ro.observe(VP.$('footer')); sized();
  const stacked = () => getComputedStyle(bar).cursor === 'ns-resize';
  const set = (name, pct) => { const v = Math.max(25, Math.min(75, pct)); work.style.setProperty(name, v + (name === '--dw' ? '%' : 'vh')); store('eiffel' + name, v); };
  for (const n of ['--dw', '--dh']) { const v = Number(store('eiffel' + n)); if (v) set(n, v); }
  bar.onpointerdown = e => { bar.setPointerCapture(e.pointerId); e.preventDefault(); };
  bar.onpointermove = e => {
    if (!e.buttons) return;
    if (stacked()) set('--dh', (e.clientY - VP.$('#dock').getBoundingClientRect().top) / innerHeight * 100);
    else set('--dw', (e.clientX - work.getBoundingClientRect().left) / work.clientWidth * 100);
  };
  bar.onkeydown = e => {
    const d = { ArrowLeft: -3, ArrowUp: -3, ArrowRight: 3, ArrowDown: 3 }[e.key]; if (!d) return;
    e.preventDefault(); const r = VP.$('#dock').getBoundingClientRect();
    if (stacked()) set('--dh', r.height / innerHeight * 100 + d); else set('--dw', r.width / work.clientWidth * 100 + d);
  };
  bar.ondblclick = () => { for (const n of ['--dw', '--dh']) { work.style.removeProperty(n); store('eiffel' + n, ''); } };
  VP.$('#pinToggle').onclick = () => { pinned = !pinned; store('eiffel-pin', pinned ? 'on' : 'off'); dock(); refresh(); };
}

let current, notice = '', noticeEnd = 0;
/* กดปุ่มสั่งโรงงานตอนพักเวลา: ให้เวลาเดินต่อ ไม่งั้นคำสั่งจะไม่เกิดผล */
const wake = VP.wake = () => { if (!VP.speed) VP.setSpeed(1); };
VP.notify = html => { notice = html; noticeEnd = Date.now() + 3500; };
function show() {
  const id = VP.order.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  current = VP.screens[id];
  const main = VP.$('#main'), fresh = main.cloneNode(false); /* ทิ้ง event listener ของหน้าเก่า */
  main.replaceWith(fresh);
  if (current === VP.screens.overview) dock(); /* ล้างผังที่ตรึงก่อนวาดผังเต็ม */
  current.mount(fresh, VP.sim); dock();
  VP.$$('#nav a').forEach(a => { const on = a.hash === '#' + id; a.classList.toggle('sel', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  VP.text(VP.$('#pageTitle'), current.heading);
  refresh();
}
function refresh() {
  VP.pollComm(); syncNormal(VP.sim.interlock);
  const sim = VP.hmi(), link = VP.comm.state, step = sim.stepOf(), active = sim.alarms.filter(a => a.active), high = active.filter(a => a.pri === 'HIGH').length;
  const now = new Date(), running = sim.bits.SYS_RUN;
  VP.text(VP.$('#clock'), now.toLocaleTimeString('en-GB'));
  VP.text(VP.$('#date'), VP.clock(sim.t));
  const warn = active.length - high, manual = Object.values(sim.loops).filter(l => l.mode === 'MAN').length;
  VP.text(VP.$('#nAlarm'), String(high)); VP.$('#nAlarm').className = high ? 'err' : '';
  VP.text(VP.$('#nWarn'), String(warn)); VP.$('#nWarn').className = warn ? 'amber' : '';
  /* บรรทัดแจ้งเตือน: เหตุรุนแรงที่สุดที่ยังเกิดอยู่ และเกิดก่อน */
  const top = active.slice().sort((a, b) => (b.pri === 'HIGH') - (a.pri === 'HIGH') || a.t - b.t)[0], line = VP.$('#health');
  line.className = Date.now() < noticeEnd ? 'warn' : !VP.speed ? 'warn' : !sim.di.ESTOP_OK || high ? 'bad' : warn || !running || step !== 'ST_RUN' || link !== 'OK' ? 'warn' : '';
  VP.html(line, Date.now() < noticeEnd ? notice : !VP.speed ? '<b>พักเวลาอยู่</b> ทุกอย่างหยุดนิ่ง เลือก 1x ด้านล่างเพื่อเดินต่อ' : link === 'LOST' ? '<b>ขาดการติดต่อ PLC</b> ค่าบนจอเป็นค่าเก่า โรงงานยังเดินเองตาม PLC' : !sim.di.ESTOP_OK ? '<b>E-STOP</b> โรงงานหยุดฉุกเฉิน' : !running ? (step ? '<b>Shutdown</b> ' + VP.STEPS[step].name : '<b>STOP</b> โรงงานหยุดเดิน กด START เพื่อเริ่ม') : step !== 'ST_RUN' && step ? '<b>Startup ' + step + '</b> ' + VP.STEPS[step].name
    : top ? `<b>${VP.clock(top.t)}</b> ${VP.esc(top.msg)}${active.length > 1 ? ` (อีก ${active.length - 1} รายการ)` : ''}` : 'เดินปกติ ไม่มี alarm');  VP.text(VP.$('#mode'), manual ? 'MANUAL ' + manual + '/2' : 'AUTO'); VP.$('#mode').className = manual ? 'amber' : '';
  VP.text(VP.$('#link'), { OK: 'ปกติ', SLOW: VP.fmt(VP.comm.age, 1) + ' s', WAIT: 'รอข้อมูล', LOST: 'ขาด' }[link]); VP.$('#link').className = link === 'OK' ? '' : link === 'LOST' ? 'err' : 'amber'; VP.$('#work').classList.toggle('stale', link === 'LOST');
  VP.text(VP.$('#total'), VP.fmt(sim.pv.FT1001 * 24 / 1000, 2) + ' MLD');
  VP.html(VP.$('#navBadge'), active.length ? `<span class="badge">${active.length}</span>` : '');
  VP.$('[data-pb=START]').classList.toggle('go', !running); VP.$('[data-pb=START]').classList.toggle('lit', running);
  VP.checkTip();
  VP.$('#estop').classList.toggle('sel', !sim.di.ESTOP_OK);
  VP.trackEffects(sim);
  current.update(); VP.updateFace();
  if (VP.$('#dock').firstChild) VP.screens.overview.update();
}

VP.newPlant = () => {
  if (VP.sim) VP.autoSave();
  VP.newSession();
  VP.sim = VP.createSim(load());
  for (let i = 0; i < 50; i++) VP.sim.step(0.1);
  VP.resetHooks.forEach(f => f());
};
VP.start = function () {
  /* ทุกหน้าจออ่านโรงงานผ่านการสื่อสารเดียวกัน */
  for (const s of Object.values(VP.screens)) { const u = s.update; s.update = () => u.call(s, VP.hmi()); }
  VP.newPlant();
  VP.$('#nav').innerHTML = VP.order.map(id => `<a href="#${id}">${VP.screens[id].title}${id === 'alarms' ? '<span id="navBadge"></span>' : ''}</a>`).join('');
  VP.$$('[data-pb]').forEach(b => b.onclick = () => { if (!VP.send(() => { wake(); VP.sim.press(b.dataset.pb); })) return refresh(); if (b.dataset.pb === 'START' && VP.sim.bits.SYS_RUN) { notice = 'โรงงานเดินอยู่แล้ว'; noticeEnd = Date.now() + 3000; } refresh(); });
  /* E-STOP เป็นวงจรเดินสายตรง ไม่ผ่านเครือข่าย */
  VP.$('#estop').onclick = () => { wake(); VP.sim.setEstop(VP.sim.di.ESTOP_OK); };
  VP.confirmClick(VP.$('#resetPlant'), () => { VP.newPlant(); show(); });
  const speedUi = () => VP.$$('[data-speed]').forEach(b => { const on = Number(b.dataset.speed) === VP.speed; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
  VP.setSpeed = v => { VP.speed = v; speedUi(); document.body.classList.toggle('paused', !v); document.body.style.setProperty('--flow', { 5: '.6s', 20: '.3s' }[v] || '1.1s'); if (current) refresh(); };
  VP.$$('[data-speed]').forEach(b => b.onclick = () => VP.setSpeed(Number(b.dataset.speed)));
  VP.setSpeed(1);
  const help = VP.$('#helpToggle'), helpUi = () => { help.textContent = VP.tipsOn() ? 'คำอธิบาย: เปิด' : 'คำอธิบาย: ปิด'; help.setAttribute('aria-pressed', VP.tipsOn()); };
  help.onclick = () => { VP.setTips(!VP.tipsOn()); helpUi(); };
  helpUi(); VP.initTips(); VP.initFace(); initDock();
  window.addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
  show();
  /* เดินตามเวลาจริงที่ผ่านไป: เบราว์เซอร์หน่วง timer ของแท็บที่ถูกซ่อน เวลาจำลองจึงต้องไล่ให้ทัน (ไม่เกิน 60 วินาทีจริงต่อครั้ง) */
  let tick = 0, last = performance.now(), owed = 0;
  setInterval(() => {
    const now = performance.now(); owed = VP.speed ? owed + Math.min(now - last, 60000) / 100 * VP.speed : 0; last = now;
    for (; owed >= 1; owed--) { VP.sim.step(0.1); VP.hooks.forEach(f => f(VP.sim, 0.1)); }
    if (++tick % 2 === 0) refresh();
  }, 100);
};
})();
