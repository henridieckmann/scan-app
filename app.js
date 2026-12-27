const VERSION = 6;
'use strict';
const $ = id => document.getElementById(id), S = Store;
const uid = () => crypto.randomUUID();
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let doc = null, pages = [], screen = 'home', urls = [];

/* ---------- Kleinkram: Hinweise, Dialoge, Ansichten ---------- */
let toastT;
function toast(text, action, fn) {
  const t = $('toast'); t.replaceChildren(el('span', { textContent: text }));
  if (action) t.append(el('button', { textContent: action, onclick: () => { t.hidden = true; fn(); } }));
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, action ? 6000 : 2600);
}
const fail = e => { console.error(e); toast(/quota/i.test(e && (e.name + e.message)) ? 'Speicher auf dem iPhone ist voll' : 'Fehler: ' + (e && e.message || e)); };
/* Auswahlblatt: liefert den Schlüssel des Knopfs oder null */
function sheet(title, text, buttons, input) {
  return new Promise(ok => {
    const d = $('sheet'); if (d.open) d.close();
    const field = input != null ? el('input', { value: input, enterKeyHint: 'done' }) : null;
    /* sofort antworten; das close-Ereignis kommt verspätet und darf ein neues Blatt nicht treffen */
    const done = v => { d.onclose = null; if (d.open) d.close(); ok(v); };
    d.replaceChildren(el('h2', { textContent: title })); if (text) d.append(el('p', { textContent: text }));
    if (field) { d.append(field); field.onkeydown = e => { if (e.key === 'Enter') done(field.value.trim()); }; }
    for (const [k, label, cls] of buttons) d.append(el('button', { textContent: label, className: cls || '', onclick: () => done(field ? field.value.trim() : k) }));
    d.append(el('button', { textContent: 'Abbrechen', className: 'link', onclick: () => done(null) }));
    d.onclick = e => { if (e.target === d) done(null); };
    d.onclose = () => { if (!d.open) done(null); };
    d.showModal(); if (field) field.select();
  });
}
function show(name) {
  screen = name; for (const s of ['home', 'doc', 'cam', 'view', 'crop']) $(s).hidden = s !== name;
  Ocr.setLimit(name === 'cam' ? 0 : 2); // beim Scannen pausieren: spart Wärme, sonst schaltet iOS das Licht ab
  if (name === 'home' && show.fresh) location.reload();
}
const blobUrl = buf => { const u = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })); urls.push(u); return u; };
const freeUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
const mb = n => n > 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
const loadPages = async id => (await S.all('pages', id)).sort((a, b) => a.ord - b.ord);

/* ---------- Ablage: Ordner und Scans ---------- */
let folder = null, hsel = null, shelf = { folders: [], docs: [], by: {} };
const nPages = n => `${n} ${n === 1 ? 'Seite' : 'Seiten'}`, nScans = n => `${n} ${n === 1 ? 'Scan' : 'Scans'}`;
const byName = (a, b) => a.name.localeCompare(b.name, 'de', { numeric: true });
const FOLDER = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2.5 6.5A2.5 2.5 0 0 1 5 4h4.2c.6 0 1.2.25 1.6.7L12.2 6H19a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5z"/></svg>';
function unique(name, taken) { let n = name, i = 2; const t = new Set(taken); while (t.has(n)) n = `${name} (${i++})`; return n; }
async function readShelf() {
  const [folders, docs, all] = await Promise.all([S.all('folders'), S.all('docs'), S.all('pages')]), by = {};
  for (const p of all) { const b = by[p.doc] || (by[p.doc] = { n: 0, first: p }); b.n++; if (p.ord < b.first.ord) b.first = p; }
  shelf = { folders: folders.sort(byName), docs: docs.sort((a, b) => b.changed - a.changed), by };
  /* Ordner weg, Scan noch da: zurück auf die oberste Ebene */
  const ids = new Set(folders.map(f => f.id)); docs.forEach(d => { if (d.folder && !ids.has(d.folder)) d.folder = null; });
}
/* Archiviertes taucht nur im Archiv auf, bleibt aber seinem Ordner zugeordnet */
const ARCH = 'archiv';
const inFolder = id => id === ARCH ? shelf.docs.filter(d => d.archived) : shelf.docs.filter(d => (d.folder || null) === id && !d.archived);
const topFolders = () => folder === ARCH ? shelf.folders.filter(f => f.archived) : folder ? [] : shelf.folders.filter(f => !f.archived);
const pagesIn = docs => docs.reduce((a, d) => a + (shelf.by[d.id] ? shelf.by[d.id].n : 0), 0);
async function home(keep) {
  doc = null; show('home'); if (!keep) hsel = null; await readShelf(); drawShelf();
  const e = navigator.storage && navigator.storage.estimate && await navigator.storage.estimate().catch(() => null);
  $('space').textContent = (e && shelf.docs.length ? `${mb(e.usage)} belegt · alles nur auf diesem Gerät · ` : '') + 'Version ' + VERSION;
}
function drawShelf() {
  freeUrls(); G.open = null; const f = shelf.folders.find(x => x.id === folder); if (!f && folder !== ARCH) folder = null;
  const nArch = shelf.folders.filter(x => x.archived).length + inFolder(ARCH).length; if (folder === ARCH && !nArch) folder = null;
  const acts = () => { const a = el('span', { className: 'acts' }); for (const [k, t] of [['name', 'Umbenennen'], ['arch', folder === ARCH ? 'Zurückholen' : 'Archivieren'], ['del', 'Löschen']]) { const b = el('button', { textContent: t, tabIndex: -1 }); b.dataset.a = k; a.append(b); } return a; };
  const docs = inFolder(folder), row = (id, pic, name, info, open) => el('div', { className: 'row' }, acts(), el('button', { className: hsel && hsel.has(id) ? 'sel' : '', onclick: e => {
    if (!hsel) return open(); hsel.has(id) ? hsel.delete(id) : hsel.add(id); e.currentTarget.classList.toggle('sel'); shelfInfo();
  } }, ...(hsel ? [el('span', { className: 'tick' })] : []), pic, el('span', { className: 'txt' }, el('b', { textContent: name }), el('small', { textContent: info }))));
  const rows = topFolders().map(x => { const d = inFolder(x.id); return row(x.id, el('span', { className: 'pic', innerHTML: FOLDER }), x.name, `${nScans(d.length)} · ${nPages(pagesIn(d))}`, () => { folder = x.id; drawShelf(); }); });
  rows.push(...docs.map(d => { const b = shelf.by[d.id]; return row(d.id, el('img', { alt: '', src: b ? blobUrl(b.first.thumb) : 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=' }), d.name, `${nPages(b ? b.n : 0)} · ${new Date(d.changed).toLocaleDateString('de-DE')}`, () => openDoc(d.id).catch(fail)); }));
  rows.forEach((r, i) => { const nf = topFolders().length; r.dataset.id = i < nf ? topFolders()[i].id : docs[i - nf].id; r.dataset.kind = i < nf ? 'folder' : 'doc'; });
  if (!folder && nArch && !hsel) rows.push(el('button', { className: 'link', textContent: `Archiv (${nArch})`, onclick: () => { folder = ARCH; drawShelf(); } }));
  const same = drawShelf.at === folder; drawShelf.at = folder; const top = $('docs').scrollTop; $('docs').replaceChildren(...rows); $('docs').scrollTop = same ? top : 0;
  if (!rows.length) $('docs').append(el('p', { className: 'empty', textContent: folder ? 'Dieser Ordner ist leer. Tippe auf „Neuer Scan“ oder verschiebe Scans hierher.' : 'Noch keine Scans. Lege das Buch auf eine dunkle Fläche und tippe auf „Neuer Scan“.' }));
  $('homeName').textContent = folder === ARCH ? 'Archiv' : f ? f.name : 'Scans'; shelfInfo();
}
const shelfIds = () => [...topFolders().map(f => f.id), ...inFolder(folder).map(d => d.id)];
/* Ausgewählte Scans, bei Ordnern samt Inhalt, ältester zuerst */
const pickedFolders = () => shelf.folders.filter(f => hsel.has(f.id));
const pickedDocs = () => shelf.docs.filter(d => hsel.has(d.id) || (d.folder && !d.archived && hsel.has(d.folder))).sort((a, b) => a.created - b.created);
function shelfInfo() {
  const n = shelfIds().length, all = hsel && hsel.size === n;
  $('homeBack').textContent = hsel ? (all ? 'Keine auswählen' : 'Alle auswählen') : folder ? (shelf.folders.some(x => x.id === folder && x.archived) ? '‹ Archiv' : '‹ Scans') : '';
  $('homeSel').textContent = hsel ? 'Fertig' : folder && folder !== ARCH ? 'Mehr' : 'Auswählen'; $('homeSel').hidden = !hsel && !folder && !n;
  const d = hsel ? pickedDocs() : [];
  $('homeInfo').textContent = hsel ? (hsel.size ? `${hsel.size} ausgewählt · ${nPages(pagesIn(d))}` : 'Antippen zum Auswählen') : folder === ARCH ? 'Zum Zurückholen nach links wischen' : folder ? `${nScans(n)} · ${nPages(pagesIn(inFolder(folder)))}` : '';
  $('homeBar').hidden = !!hsel || folder === ARCH; $('homeSelBar').hidden = !hsel; $('newFolder').hidden = !!folder;
  for (const b of $('homeSelBar').children) b.disabled = !hsel || !hsel.size || (b.dataset.a === 'export' && !pagesIn(d)) || (b.dataset.a === 'move' && !d.length);
}
$('homeBack').onclick = () => {
  if (hsel) { const ids = shelfIds(); hsel = new Set(hsel.size === ids.length ? [] : ids); return drawShelf(); }
  folder = shelf.folders.some(x => x.id === folder && x.archived) ? ARCH : null; drawShelf();
};
$('homeSel').onclick = async () => {
  if (hsel) { hsel = null; return drawShelf(); }
  if (!folder || folder === ARCH) { hsel = new Set(); return drawShelf(); }
  const f = shelf.folders.find(x => x.id === folder), docs = inFolder(folder), a = await sheet(f.name, '', [...(docs.length ? [['sel', 'Scans auswählen'], ['exp', 'Ganzen Ordner exportieren']] : []), ['name', 'Umbenennen'], ['del', 'Ordner löschen', 'red']]);
  if (a === 'sel') { hsel = new Set(); drawShelf(); }
  if (a === 'exp') exportDocs(docs.slice().sort((x, y) => x.created - y.created), f.name).catch(fail);
  if (a === 'name') renameFolder().catch(fail);
  if (a === 'del') removeItems([f], docs).catch(fail);
};
$('homeName').onclick = () => { if (folder && folder !== ARCH && !hsel) renameFolder().catch(fail); };
async function renameFolder() {
  return renameItem('folder', folder);
}
const itemOf = (kind, id) => (kind === 'folder' ? shelf.folders : shelf.docs).find(x => x.id === id);
/* Einzelne Felder ändern, immer auf dem frisch gelesenen Eintrag */
const patch = (kind, ids, change) => S.tx(async s => { const st = kind === 'folder' ? s.folders : s.docs; for (const id of ids) { const x = await S.req(st.get(id)); if (x) st.put(Object.assign(x, change)); } });
async function renameItem(kind, id) {
  const x = itemOf(kind, id), n = await sheet(kind === 'folder' ? 'Ordnername' : 'Name', '', [['ok', 'Speichern', 'primary']], x.name); if (!n) return;
  await patch(kind, [id], { name: n }); await home();
}
async function archiveItem(kind, id) {
  const x = itemOf(kind, id), to = !x.archived; await patch(kind, [id], { archived: to }); await home();
  toast(to ? `„${x.name}“ archiviert` : `„${x.name}“ zurückgeholt`, 'Rückgängig', () => patch(kind, [id], { archived: !to }).then(() => home()).catch(fail));
}
const deleteItem = (kind, id) => { const x = itemOf(kind, id); return kind === 'folder' ? removeItems([x], inFolder(id)) : removeItems([], [x]); };
const itemAction = (a, kind, id) => (a === 'name' ? renameItem(kind, id) : a === 'arch' ? archiveItem(kind, id) : deleteItem(kind, id));
/* Lange gedrückt, ohne zu ziehen: dieselben Aktionen als Liste */
async function itemMenu(kind, id) {
  const x = itemOf(kind, id), docs = (kind === 'folder' ? inFolder(id) : [x]).slice().sort((a, b) => a.created - b.created);
  const a = await sheet(x.name, '', [['name', 'Umbenennen'], ...(kind === 'doc' ? [['move', 'In Ordner verschieben']] : []), ...(pagesIn(docs) ? [['exp', 'Exportieren']] : []), ['arch', x.archived ? 'Zurückholen' : 'Archivieren'], ['del', 'Löschen', 'red']]);
  if (a === 'exp') return exportDocs(docs, x.name);
  if (a === 'move') { const to = await pickFolder(1, x.folder); if (to !== undefined) await dropInto([x], to); return; }
  if (a) return itemAction(a, kind, id);
}
async function dropInto(docs, to) {
  const old = docs.map(d => [d.id, d.folder || null, !!d.archived]), f = shelf.folders.find(x => x.id === to); await moveDocs(docs, to); await home();
  toast(`${docs.length === 1 ? `„${docs[0].name}“` : nScans(docs.length)} ${f ? `in „${f.name}“` : 'aus dem Ordner'} verschoben`, 'Rückgängig', async () => { try { for (const [id, folder, archived] of old) await patch('doc', [id], { folder, archived }); await home(); } catch (e) { fail(e); } });
}
async function makeFolder() {
  const n = await sheet('Neuer Ordner', '', [['ok', 'Anlegen', 'primary']], ''); if (!n) return null;
  const f = { id: uid(), name: unique(n, shelf.folders.map(x => x.name)), created: Date.now() };
  await S.tx(s => { s.folders.put(f); }); return f;
}
$('newFolder').onclick = async () => { try { if (await makeFolder()) await home(); } catch (e) { fail(e); } };
/* Zielordner wählen: liefert Ordner-ID, null für oberste Ebene oder undefined bei Abbruch */
async function pickFolder(count, current) {
  const list = shelf.folders.filter(f => f.id !== current && !f.archived), a = await sheet(`${nScans(count)} verschieben`, '', [...(current ? [['root', 'Aus dem Ordner herausnehmen']] : []), ...list.map(f => ['f:' + f.id, f.name]), ['new', 'Neuer Ordner …', 'primary']]);
  if (a === 'new') { const f = await makeFolder(); return f ? f.id : undefined; }
  return a === 'root' ? null : a ? a.slice(2) : undefined;
}
async function moveDocs(docs, to) {
  await S.tx(async s => { for (const { id } of docs) { const d = await S.req(s.docs.get(id)); if (d) { d.folder = to; d.archived = false; s.docs.put(d); } } });
}
/* Scans und Ordner mit einer einzigen Rückfrage löschen */
async function removeItems(folders, docs) {
  const n = pagesIn(docs), what = folders.length ? `${folders.length === 1 ? `Ordner „${folders[0].name}“` : `${folders.length} Ordner`}${docs.length ? ` und ${nScans(docs.length)}` : ''}` : docs.length === 1 ? `„${docs[0].name}“` : nScans(docs.length);
  const inside = folders.length && docs.length && docs.every(d => folders.some(f => f.id === d.folder));
  const a = await sheet(`${what} löschen?`, docs.length ? `${nPages(n)} werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.` : 'Es sind keine Scans betroffen.', [['y', docs.length ? 'Endgültig löschen' : 'Löschen', 'red'], ...(inside ? [['keep', 'Nur Ordner löschen, Scans behalten']] : [])]);
  if (!a) return false;
  if (a === 'y') await deleteDocs(docs.map(d => d.id)); else await moveDocs(docs, null);
  await S.tx(s => { folders.forEach(f => s.folders.delete(f.id)); });
  if (folders.some(f => f.id === folder)) folder = null;
  await home(); toast(a === 'y' ? 'Gelöscht' : 'Ordner gelöscht, Scans behalten'); return true;
}
async function deleteDocs(ids) {
  for (const id of ids) {
    const [shots, ps] = await Promise.all([S.all('shots', id), S.all('pages', id)]); Ocr.drop(ps.map(p => p.id));
    await S.tx(s => { ps.forEach(p => rmPage(s, p.id)); shots.forEach(x => { s.shots.delete(x.id); s.blobs.delete('o:' + x.id); }); s.docs.delete(id); });
  }
}
$('homeSelBar').onclick = async e => {
  const a = e.target.dataset.a; if (!a || !hsel) return; const docs = pickedDocs(), fs = pickedFolders();
  try {
    if (a === 'del') await removeItems(fs, docs);
    if (a === 'export') await exportDocs(docs, fs.length === 1 && docs.every(d => d.folder === fs[0].id) ? fs[0].name : folder ? shelf.folders.find(f => f.id === folder).name : 'Scans');
    if (a === 'move') { const to = await pickFolder(docs.length, folder); if (to !== undefined) { await moveDocs(docs, to); await home(); toast(`${nScans(docs.length)} verschoben`); } }
  } catch (x) { fail(x); }
};
$('new').onclick = async () => {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const now = Date.now();
  const d = { id: uid(), name: unique('Scan ' + new Date().toLocaleDateString('de-DE'), shelf.docs.map(x => x.name)), changed: now, created: now, double: wantDouble(), modeSet: true, sideRot: 270, folder };
  startCam(d).catch(fail);  // Kamera direkt beim Antippen starten
  await S.tx(s => { s.docs.put(d); }).catch(fail);
};

/* ---------- Gesten in der Ablage: wischen, halten, ziehen ---------- */
const G = { row: null, mode: '', x: 0, y: 0, dx: 0, open: null, timer: 0, ghost: null, target: null, docs: [], raf: 0, quiet: 0 };
const ACT = 252, face = r => r.lastElementChild;
function closeRow() { if (G.open) { face(G.open).style.transform = ''; G.open.classList.remove('open'); G.open = null; } }
function gStart(t, x, y) {
  G.quiet = 0; // neue Berührung, neuer Klick
  const r = t.closest('.row'); if (G.open && r !== G.open) { closeRow(); G.quiet = Date.now() + 400; return false; }
  if (!r || t.closest('.acts')) return false;
  Object.assign(G, { row: r, mode: 'wait', x, y, px: x, py: y, dx: 0, from: r === G.open ? -ACT : 0 });
  clearTimeout(G.timer); G.timer = setTimeout(gHold, 420); return true;
}
/* Liefert true, wenn die App die Bewegung übernimmt und nicht gescrollt werden soll */
function gMove(x, y) {
  if (!G.row) return false; const dx = x - G.x, dy = y - G.y; G.px = x; G.py = y;
  if (G.mode === 'wait') {
    if (Math.hypot(dx, dy) < 9) return false; clearTimeout(G.timer);
    if (hsel || Math.abs(dx) < Math.abs(dy) * 1.2 || (!G.from && dx > 0)) { G.row = null; return false; }
    G.mode = 'swipe'; G.row.classList.add('live');
  }
  if (G.mode === 'swipe') { let v = G.from + dx; if (v > 0) v = 0; if (v < -ACT) v = -ACT + (v + ACT) * 0.25; G.dx = v; face(G.row).style.transform = `translateX(${v}px)`; return true; }
  if (G.mode === 'held' && Math.hypot(dx, dy) > 8) gLift();
  if (G.mode === 'drag') gDrag();
  return true;
}
function gHold() { if (!G.row) return; closeRow(); G.mode = 'held'; if (navigator.vibrate) navigator.vibrate(10); face(G.row).style.transform = 'scale(.97)'; }
function gLift() {
  const r = G.row, id = r.dataset.id; face(r).style.transform = '';
  if (r.dataset.kind === 'folder') { G.mode = 'dead'; toast('Ordner lassen sich nicht ineinander legen'); return; }
  G.docs = hsel && hsel.has(id) ? pickedDocs() : [itemOf('doc', id)]; G.mode = 'drag'; const pic = r.querySelector('img');
  G.ghost = el('div', { id: 'ghost' }, el('img', { alt: '', src: pic.src }), el('span', { textContent: G.docs.length > 1 ? nScans(G.docs.length) : G.docs[0].name })); document.body.append(G.ghost);
  const ids = new Set(G.docs.map(d => d.id)); for (const x of $('docs').querySelectorAll('.row')) x.classList.toggle('lift', ids.has(x.dataset.id));
  $('dropOut').hidden = !folder || folder === ARCH; gScroll();
}
function gDrag() {
  G.ghost.style.transform = `translate(${Math.min(innerWidth - 200, Math.max(4, G.px - 60))}px, ${G.py - 74}px)`;
  const hit = document.elementFromPoint(G.px, G.py), r = hit && (hit.closest('#dropOut') || hit.closest('.row[data-kind=folder]'));
  if (r !== G.target) { if (G.target) G.target.classList.remove('drop'); G.target = r || null; if (r) r.classList.add('drop'); }
}
/* Am oberen und unteren Rand der Liste mitscrollen */
function gScroll() {
  if (G.mode !== 'drag') return; const b = $('docs').getBoundingClientRect(), v = G.py < b.top + 60 ? -8 : G.py > b.bottom - 60 ? 8 : 0;
  if (v) { $('docs').scrollTop += v; gDrag(); } G.raf = requestAnimationFrame(gScroll);
}
function gEnd(cancel) {
  clearTimeout(G.timer); cancelAnimationFrame(G.raf); const { row, mode, target, docs } = G; G.row = null; G.mode = ''; if (!row) return;
  if (mode !== 'wait') G.quiet = Date.now() + 400; // der folgende Klick gehört zur Geste
  if (mode === 'swipe') { row.classList.remove('live'); const open = !cancel && (G.from ? G.dx < -ACT * 0.75 : G.dx < -56); G.open = open ? row : null; row.classList.toggle('open', open); face(row).style.transform = open ? `translateX(${-ACT}px)` : ''; }
  if (mode === 'held') { face(row).style.transform = ''; if (!cancel && !hsel) itemMenu(row.dataset.kind, row.dataset.id).catch(fail); }
  if (mode === 'drag') {
    G.ghost.remove(); G.ghost = G.target = null; $('dropOut').hidden = true; $('dropOut').classList.remove('drop');
    for (const x of $('docs').querySelectorAll('.row')) x.classList.remove('lift', 'drop');
    if (!cancel && target) dropInto(docs, target.id === 'dropOut' ? null : target.dataset.id).catch(fail);
  }
}
const L = $('docs');
L.addEventListener('touchstart', e => { if (e.touches.length > 1) return gEnd(true); gStart(e.target, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
L.addEventListener('touchmove', e => { if (gMove(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false });
L.addEventListener('touchend', e => { if (G.row && G.mode !== 'wait' && e.cancelable) e.preventDefault(); gEnd(false); }, { passive: false }); L.addEventListener('touchcancel', () => gEnd(true));
L.addEventListener('scroll', () => { if (G.mode === 'wait') { clearTimeout(G.timer); G.row = null; } }, { passive: true });
L.addEventListener('contextmenu', e => e.preventDefault()); L.addEventListener('dragstart', e => e.preventDefault());
/* Maus am PC: gleiche Gesten */
L.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button || !gStart(e.target, e.clientX, e.clientY)) return;
  const m = x => gMove(x.clientX, x.clientY), u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); gEnd(false); }; addEventListener('pointermove', m); addEventListener('pointerup', u); });
L.addEventListener('click', e => {
  const b = e.target.closest('.acts button'); if (b) { e.stopPropagation(); const r = b.closest('.row'); closeRow(); itemAction(b.dataset.a, r.dataset.kind, r.dataset.id).catch(fail); return; }
  if (Date.now() < G.quiet) { e.stopPropagation(); e.preventDefault(); } else if (G.open) { e.stopPropagation(); closeRow(); }
}, true);

/* ---------- Dokument ---------- */
let sel = null;
async function openDoc(id, keep) {
  doc = await S.get('docs', id); if (!doc) return home();
  pages = await loadPages(id); show('doc'); if (!keep) sel = null; drawDoc();
  Ocr.add(pages.filter(p => !p.ocr).map(p => p.id));
}
const flag = p => p.edge === false ? 'Rand prüfen' : p.same ? 'doppelt?' : p.blur ? 'unscharf?' : p.ocr === 2 ? 'ohne Text' : p.words > 15 && p.conf < 60 ? 'Text unsicher' : '';
function drawDoc() {
  freeUrls(); $('docName').textContent = doc.name;
  $('grid').replaceChildren(...pages.map((p, i) => {
    const f = flag(p);
    return el('button', { className: sel && sel.has(p.id) ? 'sel' : '', onclick: e => {
      if (!sel) return openView(i);
      sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); e.currentTarget.classList.toggle('sel'); docInfo();
    } }, el('img', { alt: '', loading: 'lazy', src: blobUrl(p.thumb) }), el('span', { className: f ? 'warn' : '', textContent: f ? `${i + 1} · ${f}` : i + 1 }));
  }));
  docInfo();
}
function docInfo() {
  const open = pages.filter(p => !p.ocr).length, bad = pages.filter(flag).length, eta = Ocr.eta;
  $('docInfo').textContent = sel ? `${sel.size} ausgewählt` : `${pages.length} Seiten` + (open ? ` · Texterkennung ${pages.length - open}/${pages.length}` + (eta ? `, noch ca. ${eta > 90 ? Math.round(eta / 60) + ' min' : eta + ' s'}` : '') : pages.length ? ' · Text erkannt' : '') + (bad ? ` · ${bad} prüfen` : '');
  $('docMore').textContent = sel ? 'Fertig' : 'Mehr'; const f = shelf.folders.find(x => x.id === doc.folder);
  $('docBack').textContent = sel ? (sel.size === pages.length ? 'Keine auswählen' : 'Alle auswählen') : '‹ ' + (folder === ARCH ? 'Archiv' : f ? f.name : 'Scans');
  $('docBar').hidden = !!sel; $('docSelBar').hidden = !sel; $('docExport').disabled = !pages.length;
  for (const b of $('docSelBar').children) b.disabled = !sel || !sel.size;
}
$('docBack').onclick = () => {
  if (!sel) return home().catch(fail);
  sel = new Set(sel.size === pages.length ? [] : pages.map(p => p.id)); [...$('grid').children].forEach((b, i) => b.classList.toggle('sel', sel.has(pages[i].id))); docInfo();
};
$('docName').onclick = async () => { const n = await sheet('Name', '', [['ok', 'Speichern', 'primary']], doc.name); if (n) { doc.name = n; await saveDoc(); $('docName').textContent = n; } };
const saveDoc = () => { doc.changed = Date.now(); const d = doc; return S.tx(s => { s.docs.put(d); }); };
$('docScan').onclick = () => startCam(doc).catch(fail);
$('docExport').onclick = () => exportDocs([doc], doc.name).catch(fail);
$('docSelBar').onclick = e => {
  const a = e.target.dataset.a; if (!a || !sel) return;
  (a === 'move' ? moveSel() : a === 'del' ? delSel() : exportFiles([{ name: doc.name + ' (Auswahl)', docs: [doc.id], only: new Set(sel) }])).catch(fail);
};
$('docMore').onclick = async () => {
  if (sel) { sel = null; return drawDoc(); }
  const a = await sheet(doc.name, '', [['sel', 'Seiten auswählen'], ['folder', 'In Ordner verschieben'], ['imp', 'Fotos importieren'], ['again', 'Alle Seiten neu aufbereiten'], ['flip', 'Alle Seiten um 180° drehen'], ['orig', 'Originalfotos löschen (spart Platz)'], ['del', 'Scan löschen', 'red']]);
  if (a === 'sel') { sel = new Set(); drawDoc(); }
  if (a === 'folder') { const to = await pickFolder(1, doc.folder).catch(fail); if (to !== undefined) { doc.folder = to; await saveDoc().catch(fail); await readShelf(); docInfo(); toast('Verschoben'); } }
  if (a === 'imp') importPhotos();
  if (a === 'again') againAll().catch(fail);
  if (a === 'flip') flipAll().catch(fail);
  if (a === 'orig' && await sheet('Originalfotos löschen?', 'Danach lassen sich Zuschnitt und Drehung nicht mehr ändern. Die fertigen Seiten bleiben.', [['y', 'Löschen', 'red']])) {
    const shots = await S.all('shots', doc.id); await S.tx(s => { shots.forEach(x => s.blobs.delete('o:' + x.id)); }); toast('Originalfotos gelöscht');
  }
  if (a === 'del' && await sheet(`„${doc.name}“ löschen?`, `${pages.length} Seiten werden endgültig gelöscht.`, [['y', 'Endgültig löschen', 'red']])) {
    await deleteDocs([doc.id]);
    home().catch(fail);
  }
};
const rmPage = (s, id) => { s.pages.delete(id); s.blobs.delete('p:' + id); s.blobs.delete('t:' + id); };
/* Seiten löschen; Originalfoto verschwindet, sobald keine Seite mehr daran hängt */
async function deletePages(ids) {
  Ocr.drop(ids); const gone = new Set(ids), rest = pages.filter(p => !gone.has(p.id)), used = new Set(rest.map(p => p.shot));
  const shots = new Set(pages.filter(p => gone.has(p.id) && !used.has(p.shot)).map(p => p.shot));
  await S.tx(s => { ids.forEach(id => rmPage(s, id)); shots.forEach(x => { s.shots.delete(x); s.blobs.delete('o:' + x); }); });
  pages = rest;
}
async function delSel() {
  const n = sel.size; if (!await sheet(`${n} ${n === 1 ? 'Seite' : 'Seiten'} löschen?`, 'Das lässt sich nicht rückgängig machen.', [['y', 'Löschen', 'red']])) return;
  await deletePages([...sel]); sel = null; drawDoc();
}
async function moveSel() {
  const v = await sheet('Verschieben', `Nach welcher Seite einfügen? 0 = ganz an den Anfang, ${pages.length} = ans Ende`, [['ok', 'Verschieben', 'primary']], '');
  if (!v) return; const at = Number(v); if (!Number.isInteger(at) || at < 0 || at > pages.length) return toast('Diese Seitenzahl gibt es nicht');
  const a = pages.slice(0, at).filter(p => !sel.has(p.id)), m = pages.filter(p => sel.has(p.id)), b = pages.slice(at).filter(p => !sel.has(p.id));
  pages = [...a, ...m, ...b]; await renumber(); sel = null; drawDoc();
}
async function renumber() {
  const ord = new Map(pages.map((p, i) => [p.id, (i + 1) * 10])); pages.forEach(p => { p.ord = ord.get(p.id); });
  /* frisch lesen, damit parallel erkannter Text nicht überschrieben wird */
  await S.tx(async s => { for (const [id, o] of ord) { const p = await S.req(s.pages.get(id)); if (p && p.ord !== o) { p.ord = o; s.pages.put(p); } } });
}
let exporting = null;
Ocr.onDone = p => {
  checkSide(p); if (exporting) exporting.delete(p.id);
  const i = pages.findIndex(x => x.id === p.id); if (i >= 0) { Object.assign(pages[i], { ocr: p.ocr, conf: p.conf, words: p.words }); }
  if (screen === 'doc' && doc && p.doc === doc.id) { const b = $('grid').children[i], f = flag(pages[i] || p); if (b && f) { b.lastChild.className = 'warn'; b.lastChild.textContent = `${i + 1} · ${f}`; } docInfo(); }
};

/* Liegt das iPhone flach über dem Buch, weiß iOS nicht, wo oben ist. Der erkannte Text verrät es:
   Kopfüber liest die Texterkennung nur Unsinn. Dann alle quer aufgenommenen Seiten umdrehen. */
let turning = Promise.resolve();
function checkSide(p) {
  turning = turning.then(async () => {
    const shot = await S.get('shots', p.shot), d = await S.get('docs', p.doc);
    if (!shot || !d || shot.manual || shot.rot % 180 === 0) return;
    if (d.sideOk == null) {
      if (!(p.words >= 40) || (p.conf >= 60 && p.conf < 75)) return;
      d.sideOk = d.sideRot = p.conf >= 75 ? shot.rot : (shot.rot + 180) % 360;
      if (doc && doc.id === d.id) Object.assign(doc, { sideOk: d.sideOk, sideRot: d.sideRot });
      await S.tx(async s => { const x = await S.req(s.docs.get(d.id)); if (x) { Object.assign(x, { sideOk: d.sideOk, sideRot: d.sideRot }); s.docs.put(x); } });
    } else if (shot.rot === d.sideOk) return;
    for (const x of await S.all('shots', d.id)) if (!x.manual && x.rot % 180 && x.rot !== d.sideOk) await redoShot(x.id, { ...turned(x, 180), manual: false });
    if (screen === 'doc' && doc && doc.id === d.id && !sel && !exporting) { pages = await loadPages(d.id); drawDoc(); }
  }).catch(e => console.error(e));
}

/* ---------- Verarbeitung im Hintergrund ---------- */
let worker, jobs = new Map(), jobNo = 0;
function process(job, transfer) {
  if (!worker) {
    worker = new Worker('scan-worker.js');
    worker.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) e.data.ok ? j.ok(e.data) : j.no(new Error(e.data.error)); };
    worker.onerror = e => { worker.terminate(); worker = null; const l = [...jobs.values()]; jobs.clear(); l.forEach(j => j.no(new Error(e.message || 'Verarbeitung abgestürzt'))); };
  }
  return new Promise((ok, no) => { const id = ++jobNo; jobs.set(id, { ok, no }); worker.postMessage({ ...job, id }, transfer || []); });
}
const sharpLog = [];
function isBlur(v) {
  if (v == null) return false; const m = sharpLog.slice().sort((a, b) => a - b)[sharpLog.length >> 1];
  sharpLog.push(v); if (sharpLog.length > 40) sharpLog.shift(); return sharpLog.length > 6 && v < m * 0.5;
}
/* Eine Aufnahme verarbeiten und in einem Rutsch speichern */
async function addShot(d, bitmap, ord, replaceShot, skipSame, hint) {
  const double = d.double, r = await process({ bitmap, double, sideRot: d.sideRot, doc: d.id, hint }, [bitmap]), shot = uid();
  if (skipSame && r.same > 0.36) return { recs: [], r }; // Automatik hat dieselbe Seite noch einmal erwischt
  const recs = r.pages.map((p, i) => ({ id: uid(), doc: d.id, shot, side: i, ord: ord + i, w: p.w, h: p.h, thumb: p.thumb, ocr: 0, edge: r.found, same: !replaceShot && r.same > 0.3, blur: isBlur(p.sharp) }));
  const old = replaceShot ? (await S.all('pages', d.id)).filter(p => p.shot === replaceShot) : [];
  await S.tx(s => {
    s.shots.put({ id: shot, doc: d.id, quad: r.quad, cut: r.cut, rot: r.rot, double: r.double }); s.blobs.put(r.orig, 'o:' + shot);
    recs.forEach((p, i) => { s.pages.put(p); s.blobs.put(r.pages[i].jpg, 'p:' + p.id); });
    if (replaceShot) { old.forEach(p => rmPage(s, p.id)); s.shots.delete(replaceShot); s.blobs.delete('o:' + replaceShot); }
  });
  Ocr.drop(old.map(p => p.id)); Ocr.add(recs.map(p => p.id));
  return { recs, r };
}
/* Vorhandene Aufnahme mit neuem Zuschnitt oder neuer Drehung rechnen */
async function redoShot(id, change) {
  const [shot, orig] = await Promise.all([S.get('shots', id), S.get('blobs', 'o:' + id)]);
  if (!shot || !orig) { toast('Originalfoto wurde gelöscht'); return false; }
  const before = shot.double ? 2 : 1; Object.assign(shot, change);
  const r = await process({ orig, quad: shot.quad, cut: shot.cut, rot: shot.rot, double: shot.double, sideRot: (doc && doc.id === shot.doc && doc.sideRot) || 270, force: !!shot.manual });
  Object.assign(shot, { quad: r.quad, cut: r.cut, rot: r.rot, double: r.double }); const ids = [], gone = [];
  await S.tx(async s => {
    s.shots.put(shot);
    const old = (await S.req(s.pages.index('doc').getAll(shot.doc))).filter(p => p.shot === id), base = Math.min(...old.map(p => p.ord - p.side)); if (!old.length) return;
    old.filter(p => p.side >= r.pages.length).forEach(p => { if (r.pages.length === 1 && old.length === 1) { p.side = 0; return; } gone.push(p.id); rmPage(s, p.id); });
    r.pages.forEach((n, side) => {
      let p = old.find(x => x.side === side && !gone.includes(x.id));
      if (!p) { if (before === r.pages.length) return; p = { id: uid(), doc: shot.doc, shot: id, side, ord: base + side }; } // gelöschte Hälften bleiben gelöscht
      ids.push(p.id); Object.assign(p, { w: n.w, h: n.h, thumb: n.thumb, ocr: 0, tries: 0, edge: r.found, blur: false, conf: null, words: 0 }); s.pages.put(p); s.blobs.put(n.jpg, 'p:' + p.id); s.blobs.delete('t:' + p.id);
    });
  });
  Ocr.drop(gone);
  Ocr.add(ids, true); return true;
}
const turned = (s, deg) => ({ rot: (s.rot + deg) % 360, cut: s.double && s.cut ? 1 - s.cut : s.cut, manual: true });
async function flipAll() {
  const shots = await S.all('shots', doc.id); let n = 0;
  for (const x of shots) { toast(`Drehe ${++n}/${shots.length} …`); if (!await redoShot(x.id, turned(x, 180))) return; }
  doc.sideRot = (doc.sideRot + 180) % 360; await saveDoc(); await openDoc(doc.id); toast('Alle Seiten gedreht');
}
/* Alte Aufnahmen mit der aktuellen Bildverarbeitung neu rechnen; von Hand gesetzte Ecken bleiben */
async function againAll() {
  if (!await sheet('Alle Seiten neu aufbereiten?', 'Rand, Ausrichtung und Kontrast werden aus den Originalfotos neu berechnet.', [['0', 'Wie aufgenommen', 'primary'], ['1', 'Alles als Einzelseiten'], ['2', 'Alles als Doppelseiten']]).then(v => (againAll.as = v, v))) return;
  const shots = await S.all('shots', doc.id); let n = 0;
  for (const x of shots) { toast(`Seite ${++n}/${shots.length} …`); if (!await redoShot(x.id, { quad: x.handmade ? x.quad : null, rot: null, cut: null, double: againAll.as === '0' ? x.double : againAll.as === '2', manual: false })) return; }
  await openDoc(doc.id); await renumber(); toast('Fertig');
}
function importPhotos() {
  const i = el('input', { type: 'file', accept: 'image/*', multiple: true });
  i.onchange = async () => {
    let n = 0, d = doc, ord = (pages.length ? pages[pages.length - 1].ord : 0) + 10;
    try {
      for (const f of i.files) {
        toast(`Importiere ${++n}/${i.files.length} …`); let b = await createImageBitmap(f);
        const k = 5000 / Math.max(b.width, b.height);
        if (k < 1) { const s = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close(); b = s; }
        await addShot(d, b, ord); ord += 10;
      }
      await openDoc(d.id); toast(`${n} Fotos importiert`);
    } catch (e) { fail(e); openDoc(d.id); }
  };
  i.click();
}

/* ---------- Kamera ---------- */
/* Vorschau selbst zeichnen: Die Videofläche von iOS schrumpft nach dem Drehen manchmal, dann passte der Rahmen nicht mehr zum Bild */
const pv = $('preview'), pc = pv.getContext('2d', { alpha: false });
function paint(st) {
  const v = $('video'); if (!cam.on || cam.stream !== st) return;
  if (v.videoWidth && !document.hidden) {
    const k = Math.min(1, 900 / Math.min(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
    if (pv.width !== w || pv.height !== h) { pv.width = w; pv.height = h; auto.reset(); drawEdge(null, v); }
    pc.drawImage(v, 0, 0, w, h);
  }
  v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => paint(st)) : setTimeout(() => requestAnimationFrame(() => paint(st)), 25);
}
/* Licht: gemerkter Wunsch, wird nach jedem Neustart der Kamera wieder gesetzt */
const track = () => cam.stream && cam.stream.getVideoTracks()[0], pause = t => new Promise(r => setTimeout(r, t));
const dark = () => { const t = track(), s = t && t.getSettings ? t.getSettings() : {}; return 'torch' in s && !s.torch; };
async function light(fresh) {
  const t = track(), on = !!cam.light; $('camLight').classList.toggle('on', on); if (!t) return; cam.lightAt = Date.now();
  /* Zweites Einschalten auf derselben Kamera greift auf dem iPhone oft nicht: Kamera kurz neu öffnen */
  if (on && !fresh && cam.torchUsed) return openStream();
  try { await t.applyConstraints({ advanced: [{ torch: on }] }); } catch (_) { if (on && !fresh) return openStream(); }
  cam.torchUsed = true; if (!on) return; await pause(500);
  if (cam.stream && track() === t && cam.light && dark()) {
    if (!fresh) return openStream();
    cam.light = false; $('camLight').classList.remove('on'); toast('Das iPhone lässt das Licht gerade nicht zu, vermutlich ist es zu warm. Kurz abkühlen lassen');
  }
}
const cam = { stream: null, on: false, busy: 0, nextOrd: 10, replace: null, count: 0, timer: 0, wake: null, chain: Promise.resolve() };
const live = document.createElement('canvas'), lx = live.getContext('2d', { willReadFrequently: true });
let actx = null;
function click() {
  try { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 1100; g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.07); o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.08); } catch (_) {}
}
/* Einzelseite ist Standard, die letzte Wahl wird gemerkt */
const wantDouble = () => localStorage.getItem('double') === '1';
async function startCam(d, opt = {}) {
  if (!d.modeSet && !opt.replace) { d.double = wantDouble(); d.modeSet = true; }
  doc = d; show('cam'); cam.on = true; cam.replace = opt.replace || null; cam.insert = !!opt.replace;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (_) {}
  const opening = openStream();
  pages = await loadPages(d.id); cam.count = pages.length;
  cam.nextOrd = opt.ord != null ? opt.ord : (pages.length ? pages[pages.length - 1].ord : 0) + 10;
  const last = pages[pages.length - 1]; setLast(last && last.thumb); $('camCount').textContent = cam.count; drawModes();
  await opening; lock();
}
async function openStream() {
  closeStream(); state('Kamera startet …');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return state('Kamera hier nicht verfügbar');
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 24, max: 30 } } });
    if (!cam.on) { st.getTracks().forEach(t => t.stop()); return; }
    cam.stream = st; const v = $('video'), t = st.getVideoTracks()[0]; v.srcObject = st; await v.play().catch(() => {});
    const caps = t.getCapabilities ? t.getCapabilities() : {}; $('camLight').hidden = !caps.torch; cam.torchUsed = false; if (cam.light && caps.torch) light(true);
    t.onended = () => { if (cam.on && !document.hidden) openStream(); };
    auto.reset(); clearInterval(cam.timer); cam.timer = setInterval(tick, 125); paint(st); state('Buch ins Bild halten');
  } catch (e) { state(e.name === 'NotAllowedError' ? 'Kamera nicht erlaubt' : 'Kamera nicht verfügbar'); toast(e.name === 'NotAllowedError' ? 'Bitte Kamera erlauben: Einstellungen › Apps › Safari › Kamera' : 'Kamera: ' + e.message); }
}
function closeStream() { clearInterval(cam.timer); if (cam.stream) { cam.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); cam.stream = null; } $('video').srcObject = null; $('edge').firstElementChild.setAttribute('points', ''); $('edge').lastElementChild.setAttribute('visibility', 'hidden'); }
const lock = async () => { try { cam.wake = await navigator.wakeLock.request('screen'); } catch (_) {} };
const state = t => { if ($('camState').textContent !== t) $('camState').textContent = t; };
function setLast(buf) { const i = $('camLast').firstElementChild; i.hidden = !buf; if (buf) { if (i.src) URL.revokeObjectURL(i.src); i.src = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })); } }
function drawModes() {
  for (const b of $('segMode').children) b.classList.toggle('on', (b.dataset.v === '2') === doc.double);
  $('camAuto').textContent = auto.on ? 'Automatik an' : 'Automatik aus'; $('camAuto').classList.toggle('on', auto.on);
}
$('segMode').onclick = e => { if (!e.target.dataset.v) return; doc.double = e.target.dataset.v === '2'; doc.modeSet = true; localStorage.setItem('double', doc.double ? '1' : '0'); drawModes(); auto.reset(); saveDoc().catch(fail); };
$('camAuto').onclick = () => { auto.on = !auto.on; localStorage.setItem('auto', auto.on ? '1' : '0'); auto.reset(); drawModes(); };
$('camLight').onclick = () => { cam.light = !cam.light; light().catch(fail); };

/* Automatik: Blättern erkennen, dann warten, bis Bild und Buchrand ruhig sind */
const GW = 48, GH = 27;
const auto = {
  on: localStorage.getItem('auto') !== '0', armed: true, prev: null, still: 0, moved: 0, base: 1.5, quad: null, miss: 0, n: 0,
  reset() { this.armed = true; this.prev = null; this.still = -6; this.moved = 0; this.quad = this.next = null; this.miss = this.sure = 0; edgeNo++; edgeBusy = 0; }
};
function motion(px, w, h) {
  const g = new Float32Array(GW * GH), c = new Uint16Array(GW * GH); let m = 0;
  for (let y = 0; y < h; y += 2) { const r = ((y * GH / h) | 0) * GW; for (let x = 0; x < w; x += 2) { const k = r + ((x * GW / w) | 0); g[k] += px[(y * w + x) * 4 + 1]; c[k]++; } }
  for (let i = 0; i < g.length; i++) { g[i] /= c[i] || 1; m += g[i] / g.length; }
  let d = 0; if (auto.prev && auto.prev.length === g.length) for (let i = 0; i < g.length; i++) d += Math.abs((g[i] - m) - (auto.prev[i] - auto.mean)); else d = 99 * g.length;
  auto.prev = g; auto.mean = m; return d / g.length;
}
function tick() {
  const v = $('video'); if (!v.videoWidth || document.hidden || !cam.on) return;
  const k = 360 / Math.max(v.videoWidth, v.videoHeight), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
  if (live.width !== w || live.height !== h) { live.width = w; live.height = h; auto.reset(); }
  lx.drawImage(v, 0, 0, w, h); const px = lx.getImageData(0, 0, w, h).data, mv = motion(px, w, h);
  auto.last = mv;
  if (cam.light && Date.now() - cam.lightAt > 15000) { cam.lightAt = Date.now(); if (dark()) light().catch(fail); }
  /* Rand suchen, solange sich etwas bewegt; steht das Bild still, reicht einmal pro Sekunde */
  if (++auto.n % (auto.quad && mv < 1.2 && auto.sure > 3 ? 8 : 2) === 0) findEdge(px, w, h);
  /* Schwelle passt sich an die Ruhe der Hand an; bei hellem Tisch ist Blättern nur schwach zu sehen */
  const turn = Math.max(4, Math.min(9, auto.base * 2.2 + 1.5));
  if (mv > turn) auto.moved++; else { auto.moved = Math.max(0, auto.moved - 0.2); auto.base = auto.base * 0.92 + Math.min(mv, 5) * 0.08; }
  auto.still = mv < 5 ? auto.still + 1 : Math.min(auto.still, 0);
  if (!auto.armed && auto.moved >= 2) { auto.armed = true; auto.still = 0; }
  const wide = v.videoWidth > v.videoHeight, res = Math.max(v.videoWidth, v.videoHeight);
  $('camInfo').textContent = doc.double && !wide ? 'Doppelseite: iPhone quer halten. Für eine Seite auf „Einzelseite“ stellen' : res < 3000 ? `Kamera liefert nur ${v.videoWidth}×${v.videoHeight}` : '';
  if (cam.busy > 2) return state('Einen Moment …');
  if (!auto.on) return state(auto.quad ? 'Bereit' : 'Kein Buchrand erkannt');
  if (!auto.armed) return state('Umblättern');
  if (!auto.quad) return state(auto.miss > 6 ? 'Kein Rand: Knopf drücken' : 'Buch ins Bild halten');
  if (auto.still < 5) return state('Ruhig halten');
  auto.armed = false; auto.moved = 0; shoot(true);
}
let edgeJob = null, edgeBusy = 0, edgeNo = 0;
function findEdge(px, w, h) {
  if (edgeBusy && Date.now() - edgeBusy < 4000) return;
  if (!edgeJob || edgeBusy) {
    if (edgeJob) edgeJob.terminate(); edgeJob = new Worker('edge-worker.js');
    edgeJob.onmessage = e => { if (e.data.no !== edgeNo) return; edgeBusy = 0; if (cam.on && cam.stream) settle(e.data.q); };
    edgeJob.onerror = () => { edgeJob.terminate(); edgeJob = null; edgeBusy = 0; };
  }
  edgeBusy = Date.now(); edgeJob.postMessage({ no: ++edgeNo, px: px.buffer, w, h, single: !doc.double, hint: auto.quad }, [px.buffer]);
}
/* Rahmen beruhigen: kleine Änderungen gleiten, ein Sprung zählt erst, wenn er sich bestätigt */
function settle(q) {
  const far = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]))), old = auto.quad;
  if (!q) { auto.miss++; auto.next = null; if (auto.miss > 2) { auto.quad = null; auto.sure = 0; } }
  else if (!old) { auto.quad = q; auto.miss = auto.sure = 0; }
  else {
    auto.miss = 0; const d = far(q, old);
    if (d < 0.04) { auto.quad = q.map((p, i) => lerp(old[i], p, d > 0.012 ? 0.7 : 0.35)); auto.sure++; auto.next = null; if (d > 0.025) auto.still = Math.min(auto.still, 1); }
    else if (auto.next && far(q, auto.next) < 0.05) { auto.quad = q; auto.next = null; auto.sure = 0; auto.still = Math.min(auto.still, 1); }
    else { auto.next = q; auto.sure = 0; auto.still = Math.min(auto.still, 1); }
  }
  drawEdge(auto.quad, $('video'));
}
const tall = (q, v) => Math.hypot((q[3][0] - q[0][0]) * v.videoWidth, (q[3][1] - q[0][1]) * v.videoHeight) > Math.hypot((q[1][0] - q[0][0]) * v.videoWidth, (q[1][1] - q[0][1]) * v.videoHeight);
function drawEdge(q, v) {
  const p = $('edge').firstElementChild, l = $('edge').lastElementChild; l.setAttribute('visibility', q && doc.double ? 'visible' : 'hidden'); if (!q) return p.setAttribute('points', '');
  const W = v.clientWidth, H = v.clientHeight, s = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s;
  p.setAttribute('points', q.map(c => `${(W - w) / 2 + c[0] * w},${(H - h) / 2 + c[1] * h}`).join(' '));
  /* zeigt, wo die Doppelseite geteilt wird */
  const t = tall(q, v), a = lerp(q[0], t ? q[3] : q[1], 0.5), b = lerp(t ? q[1] : q[3], q[2], 0.5);
  for (const [k, c, o, z] of [['x1', a[0], (W - w) / 2, w], ['y1', a[1], (H - h) / 2, h], ['x2', b[0], (W - w) / 2, w], ['y2', b[1], (H - h) / 2, h]]) l.setAttribute(k, o + c * z);
}
async function shoot(byAuto) {
  const v = $('video'); if (!v.videoWidth || cam.busy > 2) return;
  cam.busy++; const d = { ...doc }, ord = cam.nextOrd, rep = cam.replace; cam.nextOrd += 10; cam.replace = null; const guess = d.double ? 2 : 1;
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go'); click();
  cam.count += rep ? 0 : guess; $('camCount').textContent = cam.count;
  auto.armed = false; auto.moved = 0;
  try {
    const hint = auto.quad, bmp = await createImageBitmap(v);
    const job = cam.chain = cam.chain.catch(() => {}).then(() => addShot(d, bmp, ord, rep, byAuto === true && !rep, hint));
    const { recs, r } = await job; if (!recs.length) { cam.count -= guess; $('camCount').textContent = cam.count; return; }
    if (!rep && recs.length !== guess) { cam.count += recs.length - guess; $('camCount').textContent = cam.count; } setLast(recs[recs.length - 1].thumb);
    if (screen === 'cam') {
      if (recs[0].same) toast('Diese Seite hast du wohl schon', 'Löschen', async () => { pages = await loadPages(d.id); await deletePages(recs.map(p => p.id)).catch(fail); cam.count = pages.length; $('camCount').textContent = cam.count; });
      else if (!r.found) toast('Buchrand nicht erkannt, ganzes Bild gespeichert');
      else if (recs.some(p => p.blur)) toast('Letzte Seite wirkt unscharf');
    }
    if (rep && cam.on) leaveCam();
  } catch (e) { cam.count -= rep ? 0 : guess; $('camCount').textContent = cam.count; if (rep) cam.replace = rep; auto.armed = true; fail(e); }
  finally { cam.busy--; }
}
$('shutter').onclick = () => shoot();
async function leaveCam() {
  const d = doc; cam.on = false; closeStream(); if (cam.wake) { cam.wake.release().catch(() => {}); cam.wake = null; }
  state('Seiten werden gespeichert …'); await cam.chain.catch(() => {}); cam.replace = null;
  await S.tx(async s => { const x = await S.req(s.docs.get(d.id)); if (x) { x.changed = Date.now(); s.docs.put(x); } });
  pages = await loadPages(d.id); if (!pages.length) { await deleteDocs([d.id]); return home(); } // nichts gescannt: keinen leeren Scan liegen lassen
  if (cam.insert) await renumber();
  await openDoc(d.id); if (!cam.insert) $('grid').scrollTop = 1e7;
}
$('camDone').onclick = $('camLast').onclick = () => leaveCam().catch(fail);
document.addEventListener('visibilitychange', () => {
  if (!cam.on) return;
  if (document.hidden) closeStream(); else { openStream(); lock(); }
});

/* ---------- Einzelansicht ---------- */
let at = 0, viewUrl = null;
async function openView(i) {
  at = Math.max(0, Math.min(pages.length - 1, i)); if (!pages.length) return openDoc(doc.id);
  show('view'); const p = pages[at], buf = await S.get('blobs', 'p:' + p.id); if (pages[at] !== p) return;
  if (viewUrl) URL.revokeObjectURL(viewUrl); viewUrl = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
  $('viewBox').classList.remove('zoom'); $('viewImg').src = viewUrl; $('viewPos').textContent = `${at + 1} von ${pages.length}`;
}
$('viewBack').onclick = async () => { const i = at; await openDoc(doc.id); const b = $('grid').children[i]; if (b) b.scrollIntoView({ block: 'center' }); };
$('viewImg').onclick = () => $('viewBox').classList.toggle('zoom');
let tx0 = null;
$('viewBox').addEventListener('touchstart', e => { tx0 = e.touches.length === 1 && !$('viewBox').classList.contains('zoom') ? e.touches[0].clientX : null; }, { passive: true });
$('viewBox').addEventListener('touchend', e => { if (tx0 == null) return; const d = e.changedTouches[0].clientX - tx0; tx0 = null; if (d < -50 && at < pages.length - 1) openView(at + 1); if (d > 50 && at > 0) openView(at - 1); });
document.querySelector('.viewBar').onclick = async e => {
  const a = e.target.dataset.a, p = pages[at]; if (!a || !p) return;
  try {
    if (a === 'prev' && at > 0) await openView(at - 1);
    if (a === 'next' && at < pages.length - 1) await openView(at + 1);
    if (a === 'del' && await sheet(`Seite ${at + 1} löschen?`, 'Das lässt sich nicht rückgängig machen.', [['y', 'Löschen', 'red']])) { await deletePages([p.id]); await openView(at); }
    if (a === 'turn') { const s = await S.get('shots', p.shot); if (await redoShot(p.shot, turned(s, s.double ? 180 : 90))) await reView(p.id); }
    if (a === 'crop') await openCrop(p);
    if (a === 'redo') {
      const mates = pages.filter(x => x.shot === p.shot), s = await S.get('shots', p.shot);
      if (await sheet('Neu scannen?', mates.length > 1 ? 'Die ganze Doppelseite wird durch die nächste Aufnahme ersetzt.' : 'Die Seite wird durch die nächste Aufnahme ersetzt.', [['y', 'Kamera öffnen', 'primary']])) await startCam({ ...doc, double: s.double }, { replace: p.shot, ord: Math.min(...mates.map(x => x.ord)) });
    }
  } catch (x) { fail(x); }
};
async function reView(id) { const i = at; pages = await loadPages(doc.id); const k = pages.findIndex(x => x.id === id); await openView(k < 0 ? i : k); }

/* ---------- Zuschnitt von Hand ---------- */
const cr = { shot: null, page: null, q: null, cut: null, url: null };
async function openCrop(p) {
  const [shot, orig] = await Promise.all([S.get('shots', p.shot), S.get('blobs', 'o:' + p.shot)]); if (!orig) return toast('Originalfoto wurde gelöscht');
  Object.assign(cr, { shot, page: p, q: shot.quad.map(c => c.slice()), cut: shot.cut || 0.5 }); show('crop'); drawSeg();
  if (cr.url) URL.revokeObjectURL(cr.url); cr.url = URL.createObjectURL(new Blob([orig], { type: 'image/jpeg' }));
  const i = $('cropImg'); i.src = cr.url; await i.decode().catch(() => {}); drawCrop();
}
function cropGeo() { const b = $('cropBox'), i = $('cropImg'), s = Math.min(b.clientWidth / i.naturalWidth, b.clientHeight / i.naturalHeight), w = i.naturalWidth * s, h = i.naturalHeight * s; return { x: (b.clientWidth - w) / 2, y: (b.clientHeight - h) / 2, w, h }; }
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cropTurn = () => [0, 1, 2, 3].map(i => cr.q[(i + 4 - cr.shot.rot / 90) % 4]);
function drawCrop() {
  const g = cropGeo(), P = c => [g.x + c[0] * g.w, g.y + c[1] * g.h], ns = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const o = [ns('polygon', { points: cr.q.map(c => P(c).join()).join(' ') })];
  if (cr.shot.double) { const t = cropTurn(), a = P(lerp(t[0], t[1], cr.cut)), b = P(lerp(t[3], t[2], cr.cut)), m = lerp(a, b, 0.5); o.push(ns('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }), ns('circle', { cx: m[0], cy: m[1], r: 15, 'data-i': 4 })); }
  cr.q.forEach((c, i) => { const p = P(c); o.push(ns('circle', { cx: p[0], cy: p[1], r: 19, 'data-i': i })); });
  $('cropSvg').replaceChildren(...o);
}
const drawSeg = () => { for (const b of $('segCrop').children) b.classList.toggle('on', (b.dataset.v === '2') === cr.shot.double); };
$('segCrop').onclick = e => {
  const v = e.target.dataset.v; if (!v || (v === '2') === cr.shot.double) return; cr.shot.double = v === '2'; cr.cut = 0.5;
  const i = $('cropImg'), q = cr.q, t = Math.hypot((q[3][0] - q[0][0]) * i.naturalWidth, (q[3][1] - q[0][1]) * i.naturalHeight) > Math.hypot((q[1][0] - q[0][0]) * i.naturalWidth, (q[1][1] - q[0][1]) * i.naturalHeight);
  cr.shot.rot = cr.shot.double && t ? doc.sideRot : 0; drawSeg(); drawCrop();
};
let drag = null;
$('cropBox').onpointerdown = e => {
  const g = cropGeo(), r = $('cropBox').getBoundingClientRect(), x = (e.clientX - r.left - g.x) / g.w, y = (e.clientY - r.top - g.y) / g.h, t = cropTurn();
  const c = cr.q.concat(cr.shot.double ? [lerp(lerp(t[0], t[1], cr.cut), lerp(t[3], t[2], cr.cut), 0.5)] : []), d = c.map(p => Math.hypot((p[0] - x) * g.w, (p[1] - y) * g.h)), i = d.indexOf(Math.min(...d));
  if (d[i] > 60) return; drag = { i, dx: c[i][0] - x, dy: c[i][1] - y }; $('cropBox').setPointerCapture(e.pointerId);
};
$('cropBox').onpointermove = e => {
  if (!drag) return; const g = cropGeo(), r = $('cropBox').getBoundingClientRect(), k = v => Math.max(0, Math.min(1, v));
  const x = k((e.clientX - r.left - g.x) / g.w + drag.dx), y = k((e.clientY - r.top - g.y) / g.h + drag.dy);
  if (drag.i < 4) cr.q[drag.i] = [x, y];
  else { const t = cropTurn(), a = lerp(t[0], t[3], 0.5), b = lerp(t[1], t[2], 0.5), ux = (b[0] - a[0]) * g.w, uy = (b[1] - a[1]) * g.h; cr.cut = Math.max(0.1, Math.min(0.9, ((x - a[0]) * g.w * ux + (y - a[1]) * g.h * uy) / (ux * ux + uy * uy))); }
  drawCrop();
};
$('cropBox').onpointerup = $('cropBox').onpointercancel = () => { drag = null; };
addEventListener('resize', () => { if (screen === 'crop') drawCrop(); });
$('cropCancel').onclick = () => openView(at).catch(fail);
$('cropOk').onclick = async () => { $('cropOk').disabled = true; try { await redoShot(cr.shot.id, { quad: cr.q, cut: cr.cut, double: cr.shot.double, rot: cr.shot.rot, handmade: true, manual: true }); await reView(cr.page.id); } catch (e) { fail(e); } finally { $('cropOk').disabled = false; } };

/* ---------- Export ---------- */
async function exportDocs(docs, name) {
  docs = docs.slice(); if (docs.length < 2) return exportFiles([{ name: docs[0].name, docs: [docs[0].id] }]);
  const a = await sheet(`${nScans(docs.length)} exportieren`, 'In einer gemeinsamen PDF stehen die Scans vom ältesten zum neuesten.', [['many', 'Eine PDF pro Scan', 'primary'], ['one', 'Alles in einer PDF']]);
  if (a === 'one') return exportFiles([{ name, docs: docs.map(d => d.id) }]);
  if (a === 'many') return exportFiles(docs.map(d => ({ name: d.name, docs: [d.id] })));
}
/* groups: je Eintrag entsteht eine PDF aus einem oder mehreren Scans, bei „only“ nur aus diesen Seiten */
async function exportFiles(groups) {
  const d = $('sheet'); let stop = false, skip = false; if (d.open) d.close();
  const h = el('h2', { textContent: 'PDF wird vorbereitet' }), t = el('p'), bar = el('progress', { max: 1, value: 0 }), box = el('div');
  const cancel = el('button', { className: 'link', textContent: 'Abbrechen', onclick: () => d.close() });
  d.replaceChildren(h, t, bar, box, cancel); d.onclick = null; d.onclose = () => { if (d.open) return; stop = true; d.onclose = null; }; d.showModal(); lock();
  const read = async () => { for (const g of groups) { g.pages = []; for (const id of g.docs) g.pages.push(...(await loadPages(id)).filter(p => !g.only || g.only.has(p.id))); } groups = groups.filter(g => g.pages.length); return groups.flatMap(g => g.pages); };
  try {
    let all = await read(); const total = all.length; bar.max = total;
    if (!total) throw new Error('Keine Seiten vorhanden');
    /* Nach dem Warten frisch lesen: gedrehte Seiten kommen noch einmal in die Texterkennung */
    for (let open; !stop && !skip && (open = all.filter(p => !p.ocr)).length;) {
      exporting = new Set(open.map(p => p.id)); Ocr.add([...exporting], true);
      if (!box.firstChild) box.replaceChildren(el('button', { textContent: 'Nicht warten, ohne restlichen Text', onclick: () => { skip = true; } }));
      for (let n; !stop && !skip && (n = exporting.size);) {
        const e = Ocr.etaFor(n); bar.value = total - n;
        t.textContent = `Texterkennung ${total - n} von ${total}` + (e ? ` · noch ca. ${e > 90 ? Math.round(e / 60) + ' min' : e + ' s'}` : '') + '. App bitte offen lassen.' + (Ocr.problem ? ' Problem: ' + Ocr.problem : '');
        await new Promise(r => setTimeout(r, 400));
      }
      await turning; all = await read();
    }
    if (stop) return; box.replaceChildren();
    let txt = '', no = 0, done = 0, size = 0; const files = [], names = [];
    for (const g of groups) {
      const name = unique(g.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Scan', names); names.push(name); if (groups.length > 1) txt += `===== ${g.name} =====\n\n`;
      const pdf = await Pdf.build(g.name, g.pages.length, async i => {
        if (stop) throw new Error('stop'); const p = g.pages[i], [jpg, lines] = await Promise.all([S.get('blobs', 'p:' + p.id), S.get('blobs', 't:' + p.id)]);
        if (!lines) no++; txt += `--- Seite ${i + 1} ---\n${lines ? Pdf.plain(lines) : ''}\n\n`; return { jpg, w: p.w, h: p.h, lines, wide: p.w > p.h * 0.95 };
      }, () => { bar.value = ++done; t.textContent = `Seite ${done} von ${total}`; });
      files.push(new File([pdf], name + '.pdf', { type: 'application/pdf' })); size += pdf.size;
    }
    if (stop) return; const many = files.length > 1;
    h.textContent = many ? `${files.length} PDFs sind fertig` : 'PDF ist fertig'; bar.remove(); t.textContent = `${nPages(total)} · ${mb(size)}` + (no ? ` · ${no} Seiten ohne Text` : ' · durchsuchbar');
    const ft = new File([txt], (many ? 'Scans' : files[0].name.slice(0, -4)) + '.txt', { type: 'text/plain' });
    box.replaceChildren(el('button', { className: 'primary', textContent: many ? 'PDFs teilen oder sichern' : 'PDF teilen oder sichern', onclick: () => give(files) }), el('button', { textContent: 'Nur Text teilen (.txt)', onclick: () => give([ft]) }));
    cancel.textContent = 'Schließen';
  } catch (e) { if (!stop) { d.close(); fail(e); } }
  finally { exporting = null; if (cam.wake && !cam.on) { cam.wake.release().catch(() => {}); cam.wake = null; } }
}
async function give(files) {
  if (navigator.canShare && navigator.canShare({ files }) && navigator.maxTouchPoints) {
    try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') fail(e); }
  } else for (const file of files) { const u = URL.createObjectURL(file); el('a', { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); await new Promise(r => setTimeout(r, 250)); }
}

/* Neue Fassung geladen: auf der Startseite gleich übernehmen */
let hadSw = navigator.serviceWorker && navigator.serviceWorker.controller;
if (hadSw) navigator.serviceWorker.addEventListener('controllerchange', () => { show.fresh = true; if (screen === 'home' && !hsel && !$('sheet').open && !jobs.size) location.reload(); });

/* ---------- Start ---------- */
$('install').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(e => console.error(e));
home().then(async () => { const open = (await S.all('pages')).filter(p => !p.ocr).sort((a, b) => a.ord - b.ord); Ocr.add(open.map(p => p.id)); }).catch(fail);
