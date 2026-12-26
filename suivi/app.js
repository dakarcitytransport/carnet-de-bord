'use strict';
const KEY = 'ou-jen-suis-v1';
const TYPES = { serie: 'Séries', anime: 'Animés', film: 'Films', manga: 'Mangas' };
const ONE = { serie: 'Série', anime: 'Animé', film: 'Film', manga: 'Manga' };
const STATUS = { doing: 'En cours', todo: 'À voir', done: 'Terminé' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dlg = $('#dlg');

let items = load(), tab = 'doing', filter = 'all', openId = null, season = null;
let addType = 'serie', results = [], searchNo = 0, timer, toastTimer, undo = null;

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try { return JSON.parse(raw).map(clean).filter(Boolean); }
  catch { localStorage.setItem(KEY + '-abime', raw); return []; }
}
// Tout ce qui entre (stockage ou fichier importé) passe par ici.
function clean(x) {
  if (!x || typeof x !== 'object' || !x.id || !x.title || !TYPES[x.type]) return null;
  const num = v => Math.max(0, Math.floor(Number(v)) || 0);
  return {
    id: String(x.id), type: x.type, title: String(x.title),
    poster: /^https:\/\//.test(x.poster) ? String(x.poster) : '', year: num(x.year) || '',
    status: STATUS[x.status] ? x.status : 'todo', s: num(x.s) || 1, e: num(x.e),
    seasons: Array.isArray(x.seasons) ? x.seasons.map(a => ({ n: num(a.n), c: num(a.c) })).filter(a => a.n && a.c) : [],
    total: num(x.total), ended: !!x.ended, rating: Math.min(5, num(x.rating)), note: String(x.note ?? ''),
    runs: num(x.runs), updated: num(x.updated), checked: num(x.checked)
  };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(items)); }
  catch { toast("Enregistrement impossible : la mémoire du téléphone est pleine."); }
}

/* ---- Progression : (s, e) = dernier épisode vu ---- */
const unit = it => it.type === 'manga' ? 'Chapitre' : 'Épisode';
function next(it) {
  if (it.type === 'film') return null;
  if (it.type === 'serie' && it.seasons.length) {
    const i = it.seasons.findIndex(a => a.n === it.s);
    if (i < 0) return { s: it.seasons[0].n, e: 1 };
    if (it.e < it.seasons[i].c) return { s: it.s, e: it.e + 1 };
    const after = it.seasons[i + 1];
    return after ? { s: after.n, e: 1 } : null;
  }
  return it.total && it.e >= it.total ? null : { s: it.s, e: it.e + 1 };
}
function progress(it) {
  if (it.type === 'serie' && it.seasons.length) {
    const all = it.seasons.reduce((t, a) => t + a.c, 0);
    return (it.seasons.filter(a => a.n < it.s).reduce((t, a) => t + a.c, 0) + it.e) / all;
  }
  return it.total ? it.e / it.total : 0;
}
const label = (it, p) => it.type === 'serie' ? `Saison ${p.s}, épisode ${p.e}` : `${unit(it)} ${p.e}`;
function setPos(it, s, e) {
  it.s = s; it.e = e;
  if (!next(it) && it.ended) it.status = 'done';
  else if (e > 0 || it.status === 'done') it.status = 'doing';
}
function change(it, fn, msg) {
  const before = structuredClone(it);
  fn(it); it.updated = Date.now(); save(); render();
  if (msg) toast(msg(it), () => { items = items.map(x => x.id === before.id ? before : x); save(); render(); if (openId === before.id) detail(); });
}

/* ---- Liste ---- */
function pic(x) {
  const letter = `<span class="poster" aria-hidden="true">${esc([...x.title][0])}</span>`;
  return x.poster ? `<img class="poster" src="${esc(x.poster)}" alt="" loading="lazy" data-letter="${esc([...x.title][0])}">` : letter;
}
document.addEventListener('error', ev => {
  const im = ev.target;
  if (im.tagName !== 'IMG' || !im.dataset.letter) return;
  const s = document.createElement('span'); s.className = 'poster'; s.textContent = im.dataset.letter; im.replaceWith(s);
}, true);

function line(it) {
  if (it.status === 'done') return `<div class="sub">${it.rating ? '★'.repeat(it.rating) : 'Terminé'}${it.runs ? ` · revu ${it.runs} fois` : ''}</div>`;
  if (it.type === 'film') return `<div class="sub">${it.year || 'Film'}</div>`;
  const n = next(it);
  if (it.status === 'todo' && !it.e) return `<div class="sub">Pas commencé</div>`;
  return `<div class="next">${n ? label(it, n) : 'À jour, en attente de la suite'}</div>`;
}
function row(it) {
  const p = progress(it), can = it.status !== 'done' && (it.type === 'film' || next(it));
  return `<article class="row"><button class="open" data-act="open" data-id="${esc(it.id)}">${pic(it)}
    <span class="info"><span class="name">${esc(it.title)}</span><span class="sub">${ONE[it.type]}</span>${line(it)}
    ${p && it.status === 'doing' ? `<div class="bar"><i style="width:${Math.min(100, p * 100)}%"></i></div>` : ''}</span></button>
    ${can ? `<button class="tick" data-act="tick" data-id="${esc(it.id)}" aria-label="Marquer comme ${it.type === 'manga' ? 'lu' : 'vu'} : ${esc(it.title)}">${it.type === 'manga' ? 'Lu' : 'Vu'}</button>` : ''}</article>`;
}
function render() {
  const inType = items.filter(i => filter === 'all' || i.type === filter);
  $('#tabs').innerHTML = Object.entries(STATUS).map(([k, v]) => `<button data-act="tab" data-v="${k}" aria-pressed="${tab === k}">${v} ${inType.filter(i => i.status === k).length || ''}</button>`).join('');
  $('#chips').innerHTML = [['all', 'Tout'], ...Object.entries(TYPES)].map(([k, v]) => `<button data-act="filter" data-v="${k}" aria-pressed="${filter === k}">${v}</button>`).join('');
  const shown = inType.filter(i => i.status === tab).sort((a, b) => b.updated - a.updated);
  const none = {
    doing: ['Rien en cours', "Ajoute un titre que tu regardes et indique l'épisode où tu t'es arrêté(e)."],
    todo: ['Rien à voir pour le moment', 'Garde ici les titres que tu veux commencer plus tard.'],
    done: ['Rien de terminé', 'Les titres finis arrivent ici tout seuls.']
  }[tab];
  $('#list').innerHTML = shown.map(row).join('') || `<div class="empty"><h2>${none[0]}</h2><p>${none[1]}</p></div>`;
}

/* ---- Fiche ---- */
function show(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
const top_ = t => `<div class="top"><h2>${t}</h2><button class="icon" data-act="close" aria-label="Fermer">✕</button></div>`;
function detail() {
  const it = items.find(i => i.id === openId);
  if (!it) return dlg.close();
  const y = dlg.scrollTop, n = next(it);
  let pos = '';
  if (it.type === 'serie' && it.seasons.length) {
    const cur = it.seasons.find(a => a.n === season) || it.seasons.find(a => a.n === (n || it).s) || it.seasons[0];
    season = cur.n;
    pos = `<label>Touche le dernier épisode vu</label><div class="chips">${it.seasons.map(a => `<button data-act="season" data-v="${a.n}" aria-pressed="${a.n === season}">Saison ${a.n}</button>`).join('')}</div>
      <div class="eps">${Array.from({ length: cur.c }, (_, i) => i + 1).map(e => {
        const seen = season < it.s || (season === it.s && e <= it.e);
        return `<button class="${seen ? 'seen' : ''}" data-act="ep" data-v="${e}" aria-label="Épisode ${e}${seen ? ', vu' : ''}">${e}</button>`;
      }).join('')}</div>`;
  } else if (it.type !== 'film') {
    pos = `<div class="two">${it.type === 'serie' ? `<div><label for="ps">Saison</label><input class="field" id="ps" type="number" inputmode="numeric" min="1" value="${it.s}"></div>` : ''}
      <div><label for="pe">${it.type === 'manga' ? 'Dernier chapitre lu' : 'Dernier épisode vu'}</label><input class="field" id="pe" type="number" inputmode="numeric" min="0" value="${it.e}"></div></div>
      ${it.total ? `<p class="sub" style="margin-top:8px">${it.total} ${unit(it).toLowerCase()}s ${it.ended ? 'au total' : 'sortis'}</p>` : ''}`;
  }
  const started = it.type === 'film' ? it.status === 'done' : it.e > 0 || it.status === 'done';
  show(`<div class="top"><span class="sub">${ONE[it.type]}${it.year ? ' · ' + it.year : ''}</span><button class="icon" data-act="close" aria-label="Fermer">✕</button></div>
    <div class="hero">${pic(it)}<div><h2>${esc(it.title)}</h2>${line(it)}</div></div>
    <label>Statut</label><div class="seg">${Object.entries(STATUS).map(([k, v]) => `<button data-act="status" data-v="${k}" aria-pressed="${it.status === k}">${v}</button>`).join('')}</div>
    ${pos}
    <label>Ma note</label><div class="stars">${[1, 2, 3, 4, 5].map(r => `<button data-act="rate" data-v="${r}" class="${r <= it.rating ? 'on' : ''}" aria-label="${r} sur 5" aria-pressed="${r === it.rating}">★</button>`).join('')}</div>
    <label for="note">Notes</label><textarea class="field" id="note" placeholder="Ce que tu veux retenir">${esc(it.note)}</textarea>
    ${started ? '<button class="btn" data-act="restart">Recommencer depuis le début</button>' : ''}
    <button class="btn bad" data-act="delete">Retirer de ma liste</button>`);
  dlg.scrollTop = y;
}

/* ---- Catalogues ---- */
async function getJSON(url, opt) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const https = u => (u || '').replace(/^http:/, 'https:');
async function searchSeries(q) {
  return (await getJSON('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(q))).map(({ show: s }) => ({
    id: 'tvmaze-' + s.id, type: 'serie', title: s.name, year: (s.premiered || '').slice(0, 4), poster: https(s.image?.medium), ended: s.status === 'Ended'
  }));
}
async function seriesDetails(id) {
  const s = await getJSON(`https://api.tvmaze.com/shows/${id.replace('tvmaze-', '')}?embed=episodes`);
  const by = new Map(), now = Date.now();
  for (const e of s._embedded?.episodes || []) {
    if (!e.number || !e.airstamp || Date.parse(e.airstamp) > now) continue;
    by.set(e.season, Math.max(by.get(e.season) || 0, e.number));
  }
  return { ended: s.status === 'Ended', seasons: [...by].sort((a, b) => a[0] - b[0]).map(([n, c]) => ({ n, c })) };
}
const ANI = 'id title{romaji english} coverImage{large} startDate{year} episodes chapters status nextAiringEpisode{episode}';
async function anilist(query, variables) {
  const j = await getJSON('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
  if (j.errors) throw new Error(j.errors[0]?.message);
  return j.data;
}
const fromAni = (m, type) => ({
  id: 'anilist-' + m.id, type, title: m.title.english || m.title.romaji, year: m.startDate?.year, poster: m.coverImage?.large,
  ended: m.status === 'FINISHED', total: type === 'manga' ? m.chapters : m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : m.episodes
});
async function searchAni(q, type) {
  const d = await anilist(`query($q:String,$t:MediaType){Page(perPage:20){media(search:$q,type:$t,isAdult:false){${ANI}}}}`, { q, t: type === 'manga' ? 'MANGA' : 'ANIME' });
  return d.Page.media.map(m => fromAni(m, type));
}
async function filmsApple(q) {
  const d = await getJSON(`https://itunes.apple.com/search?media=movie&entity=movie&country=FR&limit=20&term=${encodeURIComponent(q)}`);
  return d.results.filter(m => m.trackId).map(m => ({ id: 'itunes-' + m.trackId, type: 'film', title: m.trackName, year: (m.releaseDate || '').slice(0, 4), poster: https(m.artworkUrl100).replace('100x100', '300x300') }));
}
async function filmsCinemeta(q) {
  const d = await getJSON(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`);
  return (d.metas || []).slice(0, 20).map(m => ({ id: 'imdb-' + m.id, type: 'film', title: m.name, year: String(m.releaseInfo || '').slice(0, 4), poster: https(m.poster) }));
}
async function searchFilms(q) {
  try { const r = await filmsApple(q); if (r.length) return r; } catch { /* on tente l'autre catalogue */ }
  return filmsCinemeta(q);
}
async function refresh() {
  const old = Date.now() - 864e5;
  for (const { id } of items.filter(i => i.checked < old && !(i.ended && i.status === 'done') && /^(tvmaze|anilist)-/.test(i.id))) {
    try {
      let d;
      if (id.startsWith('tvmaze-')) d = await seriesDetails(id);
      else {
        const m = fromAni((await anilist(`query($i:Int){Media(id:$i){${ANI}}}`, { i: +id.slice(8) })).Media, 'x');
        const it0 = items.find(i => i.id === id); if (!it0) continue;
        d = { ended: m.ended, total: it0.type === 'manga' ? undefined : m.total };
      }
      const it = items.find(i => i.id === id); if (!it) continue;
      if (d.seasons?.length) it.seasons = d.seasons;
      if (d.total) it.total = d.total;
      it.ended = d.ended; it.checked = Date.now(); save();
    } catch { /* hors ligne : on réessaiera à la prochaine ouverture */ }
    await new Promise(r => setTimeout(r, 2100)); // reste sous les limites des catalogues
  }
  render();
}

/* ---- Ajout ---- */
function addScreen() {
  results = [];
  show(`${top_('Ajouter un titre')}<div class="chips" id="types"></div>
    <input class="field" id="q" type="search" autocomplete="off" aria-label="Titre à chercher" placeholder="Titre"><div id="res"></div>`);
  drawTypes(); $('#q').focus();
}
const drawTypes = () => { $('#types').innerHTML = Object.entries(TYPES).map(([k, v]) => `<button data-act="addtype" data-v="${k}" aria-pressed="${addType === k}">${v}</button>`).join(''); };
const manual = q => q ? `<button class="btn" data-act="manual">Ajouter « ${esc(q)} » sans le catalogue</button>` : '';
async function search() {
  const q = $('#q')?.value.trim() ?? '', no = ++searchNo;
  if (q.length < 2) { if ($('#res')) $('#res').innerHTML = ''; return; }
  $('#res').innerHTML = '<p class="msg">Recherche…</p>';
  let html;
  try {
    const r = await (addType === 'serie' ? searchSeries(q) : addType === 'film' ? searchFilms(q) : searchAni(q, addType));
    if (no !== searchNo || !$('#res')) return;
    results = r;
    html = r.map((x, i) => `<div class="row"><div class="open">${pic(x)}<span class="info"><span class="name">${esc(x.title)}</span><span class="sub">${x.year || ''}</span></span></div>
      <button class="tick" data-act="pick" data-v="${i}">${items.some(t => t.id === x.id) ? 'Voir' : 'Ajouter'}</button></div>`).join('') || '<p class="msg">Aucun résultat. Essaie le titre original.</p>';
  } catch {
    if (no !== searchNo || !$('#res')) return;
    html = '<p class="msg">Le catalogue ne répond pas. Réessaie plus tard, ou ajoute le titre à la main.</p>';
  }
  $('#res').innerHTML = html + manual(q);
}
async function add(x, btn) {
  if (!items.some(i => i.id === x.id)) {
    let extra = {};
    if (x.id.startsWith('tvmaze-')) {
      btn.disabled = true; btn.textContent = '…';
      try { extra = { ...await seriesDetails(x.id), checked: Date.now() }; } catch { /* sera complété par refresh() */ }
      if (items.some(i => i.id === x.id)) return;
    }
    const it = clean({ checked: x.id.startsWith('anilist-') ? Date.now() : 0, ...x, ...extra, status: 'todo', updated: Date.now() });
    if (it.seasons.length) it.s = it.seasons[0].n;
    items.push(it); save(); tab = 'todo'; filter = 'all'; render();
    navigator.storage?.persist?.();
  }
  openId = x.id; season = null; detail(); dlg.scrollTop = 0;
}

/* ---- Sauvegarde ---- */
function settings() {
  show(`${top_('Sauvegarde')}<p>Ta liste est enregistrée uniquement sur cet appareil. Garde une copie de temps en temps pour ne jamais la perdre.</p>
    <button class="btn main" data-act="export">Enregistrer une copie</button><button class="btn" data-act="import">Restaurer une copie</button>
    <p class="sub" style="margin-top:14px">Restaurer ajoute les titres de la copie à ta liste. Si un titre existe des deux côtés, la version la plus récente est gardée.</p>
    <p class="sub" style="margin-top:28px">Catalogues : TVmaze, AniList, Apple et Cinemeta.</p>`);
}
async function exportFile() {
  const f = new File([JSON.stringify(items, null, 1)], `ou-jen-suis-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) {
    try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('#file').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw 0;
    const got = data.map(clean).filter(Boolean), map = new Map(items.map(i => [i.id, i]));
    if (!got.length) throw 0;
    for (const g of got) if (!map.has(g.id) || map.get(g.id).updated < g.updated) map.set(g.id, g);
    items = [...map.values()]; save(); render(); dlg.close(); toast(`${got.length} titre${got.length > 1 ? 's' : ''} dans la copie, liste à jour.`);
  } catch { toast("Ce fichier n'est pas une copie de cette application."); }
};

function toast(text, fn) {
  const t = $('#toast'); undo = fn || null;
  t.innerHTML = `<span>${esc(text)}</span> ${fn ? '<button data-act="undo">Annuler</button>' : '<button data-act="hide">OK</button>'}`;
  if (t.matches(':popover-open')) t.hidePopover(); // repasse au-dessus de la fiche ouverte
  t.showPopover?.();
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidePopover?.(), 6000);
}

/* ---- Actions ---- */
const cur = () => items.find(i => i.id === openId);
const seenMsg = it => it.status === 'done' ? `${it.title} : terminé` : `${it.title} : ${label(it, it)} ${it.type === 'manga' ? 'lu' : 'vu'}`;
const ACT = {
  tab: v => { tab = v; render(); }, filter: v => { filter = v; render(); },
  add: addScreen, settings, close: () => dlg.close(), export: exportFile, import: () => $('#file').click(),
  open: (v, b) => { openId = b.dataset.id; season = null; detail(); dlg.scrollTop = 0; },
  tick: (v, b) => change(items.find(i => i.id === b.dataset.id), it => { const n = next(it); n ? setPos(it, n.s, n.e) : it.status = 'done'; }, seenMsg),
  season: v => { season = +v; detail(); },
  ep: v => { change(cur(), it => { const e = +v; setPos(it, season, season === it.s && e === it.e ? e - 1 : e); }); detail(); },
  status: v => {
    change(cur(), it => {
      it.status = v;
      if (v !== 'done') return;
      const l = it.seasons.at(-1);
      if (l) { it.s = l.n; it.e = l.c; } else if (it.total) it.e = it.total;
    }, it => `${it.title} : ${STATUS[v].toLowerCase()}`);
    season = null; detail();
  },
  rate: v => { change(cur(), it => { it.rating = it.rating === +v ? 0 : +v; }); detail(); },
  restart: () => {
    change(cur(), it => { if (it.status === 'done') it.runs++; it.s = it.seasons[0]?.n || 1; it.e = 0; it.status = 'doing'; }, it => `${it.title} : retour au début`);
    season = null; detail();
  },
  delete: () => {
    const it = cur(); items = items.filter(i => i !== it); save(); render(); dlg.close();
    toast(`${it.title} retiré`, () => { items.push(it); save(); render(); });
  },
  addtype: v => { addType = v; drawTypes(); search(); },
  pick: (v, b) => add(results[v], b),
  manual: (v, b) => add({ id: 'perso-' + Date.now(), type: addType, title: $('#q').value.trim() }, b),
  undo: () => { const f = undo; $('#toast').hidePopover(); f?.(); }, hide: () => $('#toast').hidePopover()
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.v, b); });
dlg.addEventListener('input', ev => {
  if (ev.target.id === 'q') { clearTimeout(timer); searchNo++; timer = setTimeout(search, 450); }
  if (ev.target.id === 'note') { const it = cur(); it.note = ev.target.value; it.updated = Date.now(); save(); }
});
dlg.addEventListener('change', ev => {
  if (!['ps', 'pe'].includes(ev.target.id)) return;
  const s = Math.max(1, parseInt($('#ps')?.value) || 1), e = Math.max(0, parseInt($('#pe').value) || 0);
  change(cur(), it => setPos(it, s, it.total ? Math.min(e, it.total) : e)); detail();
});
dlg.addEventListener('close', () => { openId = null; searchNo++; });
render(); refresh();
