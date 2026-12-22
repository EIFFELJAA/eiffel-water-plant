/* เก็บข้อมูล Historian ถาวรในเบราว์เซอร์นี้ (IndexedDB) · บันทึกอัตโนมัติทุก 30 วินาที เก็บ 5 ครั้งล่าสุด */
(function () {
'use strict';
const VP = window.VP, KEEP = 5;
let db = null, session = '', saving = false;
const opened = new Promise(res => {
  try { const r = indexedDB.open('eiffel-historian', 1); r.onupgradeneeded = () => { r.result.createObjectStore('runs', { keyPath: 'id' }); r.result.createObjectStore('info', { keyPath: 'id' }); }; r.onsuccess = () => { db = r.result; res(true); }; r.onerror = r.onblocked = () => res(false); }
  catch (e) { res(false); }
});
const tx = (mode, fn) => opened.then(ok => ok ? new Promise((res, rej) => { const t = db.transaction(['runs', 'info'], mode), out = fn(t); t.oncomplete = () => res(out && 'result' in out ? out.result : true); t.onerror = t.onabort = () => rej(t.error); }) : Promise.reject(new Error('no storage')));

const round = v => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
const pack = h => { const keys = Object.keys(h[0]); return { keys, cols: keys.map(k => Float32Array.from(h, x => round(x[k]))) }; };
const unpack = p => Array.from({ length: p.cols[0].length }, (_, i) => Object.fromEntries(p.keys.map((k, j) => [k, round(p.cols[j][i])])));
const put = (id, name, auto, h) => { const info = { id, name, auto, at: Date.now(), sec: Math.round(h[h.length - 1].t - h[0].t) }; return tx('readwrite', t => { t.objectStore('runs').put(Object.assign({ id }, pack(h))); t.objectStore('info').put(info); }); };

VP.archive = {
  list: () => tx('readonly', t => t.objectStore('info').getAll()).then(a => a.filter(x => x.id !== session).sort((x, y) => y.at - x.at)),
  load: id => tx('readonly', t => t.objectStore('runs').get(id)).then(p => p ? unpack(p) : null),
  remove: id => tx('readwrite', t => { t.objectStore('runs').delete(id); t.objectStore('info').delete(id); }),
  save: (name, h) => put('u' + Date.now(), name, false, h)
};
VP.autoSave = async () => {
  const h = VP.sim && VP.sim.history;
  if (saving || !h || h.length < 60) return;
  saving = true;
  try {
    await put(session, 'อัตโนมัติ', true, h);
    const old = (await tx('readonly', t => t.objectStore('info').getAll())).filter(x => x.auto).sort((a, b) => b.at - a.at).slice(KEEP);
    for (const x of old) await VP.archive.remove(x.id);
  } catch (e) { /* เบราว์เซอร์ไม่ให้เก็บ ใช้งานต่อได้ */ }
  saving = false;
};
VP.newSession = () => { session = 'a' + Date.now(); };
setInterval(() => VP.autoSave(), 30000);
document.addEventListener('visibilitychange', () => { if (document.hidden) VP.autoSave(); });
})();
