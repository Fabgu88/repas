import { firebaseConfig } from './config.js?v=3';

/* ---------- Constantes ---------- */
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const REPAS = [['midi', 'Midi'], ['soir', 'Soir']];
const SVG = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SERVICES = [
  ['entree', 'Entrée', SVG('<path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14z"/><path d="M5 19l8-8"/>')],
  ['plat', 'Plat', SVG('<path d="M3 17h18"/><path d="M5 17a7 7 0 0 1 14 0"/><path d="M12 10V7"/><path d="M10.5 7h3"/>')],
  ['dessert', 'Dessert', SVG('<path d="M4 20h16v-8H4z"/><path d="M4 15.5c2 1.3 4 1.3 6 0s4-1.3 6 0 3 1.3 4 0"/><path d="M12 12V8"/><path d="M12 5v.01"/>')],
];
const SERVICE = Object.fromEntries(SERVICES.map(([s, l, i]) => [s, { label: l, icon: i }]));
const COUVERTS_DEFAUT = 5;
const COULEURS = ['#7aa33b', '#4caf50', '#1abc9c', '#3b82c4', '#5c6bc0', '#9b59b6',
                  '#e05c97', '#c0504d', '#e07b39', '#d9a62e', '#8d6e4f', '#6d6d72'];
const CATS_DEFAUT = [['Viande', '#c0504d'], ['Poisson', '#3b82c4'], ['Végé', '#7aa33b'],
                     ['Féculents', '#d9a62e'], ['Autre', '#6d6d72']];
const FOYER_DEFAUT = { a: { nom: 'Moi', couleur: '#3b82c4' }, b: { nom: 'Conjointe', couleur: '#e05c97' } };
const CUISINIERS = [null, 'a', 'b', 'autre'];
const POUR = ['a', 'b', 'deux', 'autre'];
const GRIS = '#8e8e93';
const COLLECTIONS = ['categories', 'plats', 'reglages', 'planning', 'semaines', 'memo', 'todos'];
const ICON_COUVERTS = '<svg viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v6a2 2 0 0 0 4 0V3M5 11v10"/><circle cx="17" cy="12" r="7"/><circle cx="17" cy="12" r="3"/><path d="M30 21V3c-2.2 1.6-3.2 4.3-3.2 8.5H30"/></svg>';
// Sur l'ordinateur de développement, toujours en démo : la vraie base n'est jamais touchée
const DEV_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/* ---------- Outils ---------- */
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const byNom = (a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' });
const dateCourte = ms => (typeof ms === 'number' ? new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '?');
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter(x => x != null && x !== false));
  return e;
}
const icone = (svg, cls = 'ico') => el('span', { class: cls, html: svg, 'aria-hidden': 'true' });
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3000);
}
function fail(e) {
  console.error(e);
  toast(e?.code === 'permission-denied'
    ? 'Accès refusé : vérifiez les règles Firestore et votre compte.'
    : 'Erreur de synchronisation, réessayez.');
}
const run = p => Promise.resolve(p).catch(fail);
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- Stockage : Firebase (réel) ---------- */
async function firebaseApi(cfg) {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch { db = F.getFirestore(app); }
  const jour = k => F.doc(db, 'planning', k);
  const majRepas = (k, r, champs) => F.setDoc(jour(k), { [r]: champs }, { merge: true });
  return {
    demo: false,
    onAuth: cb => A.onAuthStateChanged(auth, u => cb(u && { email: u.email, uid: u.uid })),
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signOut: () => A.signOut(auth),
    watch: (c, cb) => F.onSnapshot(F.collection(db, c),
      s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })), s.metadata.fromCache), fail),
    watchWeek: (a, b, cb) => F.onSnapshot(
      F.query(F.collection(db, 'planning'), F.where(F.documentId(), '>=', a), F.where(F.documentId(), '<=', b)),
      s => { const o = {}; s.forEach(d => (o[d.id] = d.data())); cb(o); }, fail),
    addToMeal: (k, r, s, n) => majRepas(k, r, { [s]: F.arrayUnion(n) }),
    // « plats » = ancien champ (avant Entrée/Plat/Dessert), traité comme « plat »
    removeFromMeal: (k, r, s, n) => majRepas(k, r, s === 'plat' ? { plat: F.arrayRemove(n), plats: F.arrayRemove(n) } : { [s]: F.arrayRemove(n) }),
    setService: (k, r, s, arr) => majRepas(k, r, s === 'plat' ? { plat: arr, plats: [] } : { [s]: arr }),
    setMealField: (k, r, f, v) => majRepas(k, r, { [f]: v }),
    // Documents contenant une liste d'éléments { id: {...} } (courses de la semaine, placards)
    watchDoc: (c, id, cb) => F.onSnapshot(F.doc(db, c, id),
      s => cb(s.exists() ? s.data() : null, s.metadata.fromCache), fail),
    getDoc: async (c, id) => { try { const s = await F.getDoc(F.doc(db, c, id)); return s.exists() ? s.data() : null; } catch { return null; } },
    setMap: (c, id, champ, obj) => F.setDoc(F.doc(db, c, id), { [champ]: obj }, { merge: true }),
    removeMap: (c, id, champ, ids) => F.updateDoc(F.doc(db, c, id),
      Object.fromEntries(ids.map(x => [`${champ}.${x}`, F.deleteField()]))),
    // Sauvegarde : lit toutes les collections / Restauration : réécrit par lots de 400
    dump: async () => {
      const out = {};
      for (const c of COLLECTIONS) {
        const s = await F.getDocs(F.collection(db, c));
        out[c] = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
      }
      return out;
    },
    restore: async data => {
      const ops = COLLECTIONS.flatMap(c => Object.entries(data[c] || {}).map(([id, v]) => [c, id, v]));
      for (let i = 0; i < ops.length; i += 400) {
        const b = F.writeBatch(db);
        ops.slice(i, i + 400).forEach(([c, id, v]) => b.set(F.doc(db, c, id), v));
        await b.commit();
      }
      return ops.length;
    },
    add: (c, data) => { const ref = F.doc(F.collection(db, c)); run(F.setDoc(ref, data)); return ref.id; },
    set: (c, id, data) => F.setDoc(F.doc(db, c, id), data, { merge: true }),
    replace: (c, id, data) => F.setDoc(F.doc(db, c, id), data),
    update: (c, id, data) => F.updateDoc(F.doc(db, c, id), data),
    remove: (c, id) => F.deleteDoc(F.doc(db, c, id)),
  };
}

/* ---------- Stockage : démo locale (sans Firebase) ---------- */
function localApi() {
  const K = 'repas-demo';
  let d = null;
  try { d = JSON.parse(localStorage.getItem(K)); } catch {}
  d = d || {};
  for (const c of COLLECTIONS) d[c] ??= {};
  const subs = new Set();
  const save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch {} [...subs].forEach(f => f()); };
  const sub = f => { subs.add(f); f(); return () => subs.delete(f); };
  const meal = (k, r) => ((d.planning[k] ??= {})[r] ??= {});
  const newId = () => Math.random().toString(36).slice(2, 10);
  return {
    demo: true,
    onAuth: cb => { cb({ email: 'démo', uid: 'demo-uid' }); return () => {}; },
    signIn: async () => {}, signOut: async () => {},
    watch: (c, cb) => sub(() => cb(Object.entries(d[c]).map(([id, v]) => ({ id, ...structuredClone(v) })), false)),
    watchWeek: (a, b, cb) => sub(() => {
      const o = {}; for (const k in d.planning) if (k >= a && k <= b) o[k] = structuredClone(d.planning[k]); cb(o);
    }),
    addToMeal: async (k, r, s, n) => { const m = meal(k, r); m[s] ??= []; if (!m[s].includes(n)) m[s].push(n); save(); },
    removeFromMeal: async (k, r, s, n) => {
      const m = meal(k, r); m[s] = (m[s] || []).filter(p => p !== n);
      if (s === 'plat') m.plats = (m.plats || []).filter(p => p !== n);
      save();
    },
    setService: async (k, r, s, arr) => { const m = meal(k, r); m[s] = arr; if (s === 'plat') m.plats = []; save(); },
    setMealField: async (k, r, f, v) => { meal(k, r)[f] = v; save(); },
    watchDoc: (c, id, cb) => sub(() => cb(d[c][id] ? structuredClone(d[c][id]) : null, false)),
    getDoc: async (c, id) => (d[c][id] ? structuredClone(d[c][id]) : null),
    setMap: async (c, id, champ, obj) => {
      const s = ((d[c][id] ??= {})[champ] ??= {});
      for (const [k, v] of Object.entries(obj)) s[k] = { ...s[k], ...v };
      save();
    },
    removeMap: async (c, id, champ, ids) => { const s = d[c][id]?.[champ]; if (s) ids.forEach(x => delete s[x]); save(); },
    dump: async () => structuredClone(Object.fromEntries(COLLECTIONS.map(c => [c, d[c]]))),
    restore: async data => {
      let n = 0;
      for (const c of COLLECTIONS) for (const [id, v] of Object.entries(data[c] || {})) { d[c][id] = structuredClone(v); n++; }
      save();
      return n;
    },
    add: (c, data) => { const id = newId(); d[c][id] = structuredClone(data); save(); return id; },
    set: async (c, id, data) => { d[c][id] = { ...d[c][id], ...structuredClone(data) }; save(); },
    replace: async (c, id, data) => { d[c][id] = structuredClone(data); save(); },
    update: async (c, id, data) => { Object.assign(d[c][id], structuredClone(data)); save(); },
    remove: async (c, id) => { delete d[c][id]; save(); },
  };
}

/* ---------- État ---------- */
let api, user = null;
let weekStart = mondayOf(new Date());
let planning = {}, plats = [], cats = [], foyer = structuredClone(FOYER_DEFAUT), todos = [];
let placards = {}, semaine = {};
let unsubs = [], unsubWeek = null, unsubSemaine = null;
let refreshSheet = null, scrolledToToday = false;
let nouveauPlat = { cat: null, type: 'plat' }; // choix en cours dans « Mes plats »
let vueRetour = 'home', foyerPret = false, identiteReportee = false, migrationFaite = false;

// Une couleur venant de la base n'est utilisée que si elle a la forme #RRGGBB
const couleurSure = (c, defaut = GRIS) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : defaut);
const catOf = id => cats.find(c => c.id === id);
const platByNom = nom => plats.find(p => norm(p.nom) === norm(nom));
const typeOf = p => (p && SERVICE[p.type] ? p.type : 'plat');
const couleurPlat = nom => catOf(platByNom(nom)?.categorie)?.couleur || GRIS;
const couleurCat = id => catOf(id)?.couleur || GRIS;
function meal(k, r) {
  const m = planning[k]?.[r] || {};
  const arr = x => (Array.isArray(x) ? x : []);
  return {
    couverts: m.couverts ?? COUVERTS_DEFAUT,
    cuisinier: CUISINIERS.includes(m.cuisinier) ? m.cuisinier : null,
    entree: arr(m.entree),
    plat: [...new Set([...arr(m.plats), ...arr(m.plat)])],
    dessert: arr(m.dessert),
  };
}
const nbPlats = m => m.entree.length + m.plat.length + m.dessert.length;
const titreRepas = (d, label) => `${JOURS[(d.getDay() + 6) % 7]} ${d.getDate()} · ${label}`;
const initiale = nom => (nom.trim()[0] || '?').toUpperCase();
function cuisinierInfo(c) {
  if (c === 'a' || c === 'b') return { nom: foyer[c].nom, couleur: foyer[c].couleur, lettre: initiale(foyer[c].nom) };
  if (c === 'autre') return { nom: 'Autre', couleur: '#6d6d72', lettre: 'A' };
  return { nom: 'Pas encore décidé', couleur: null, lettre: '?' };
}
// Qui est connecté sur ce téléphone : 'a', 'b' ou null (pas encore indiqué)
const moi = () => (!user?.uid ? null : foyer.a.uid === user.uid ? 'a' : foyer.b.uid === user.uid ? 'b' : null);
function personne(k) {
  if (k === 'a' || k === 'b') return { nom: foyer[k].nom, couleur: foyer[k].couleur };
  if (k === 'deux') return { nom: 'Les deux', couleur: '#5c6bc0' };
  if (k === 'autre') return { nom: 'Autre', couleur: '#6d6d72' };
  return { nom: '?', couleur: GRIS };
}

/* ---------- Vues ---------- */
const VUES = ['login', 'home', 'week', 'todo', 'plats', 'cats'];
function show(name) {
  for (const v of VUES) $('#v-' + v).hidden = v !== name;
  window.scrollTo(0, 0);
  if (name === 'week') { scrolledToToday = false; renderWeek(); }
  if (name === 'home') renderHome();
  if (name === 'todo') renderTodo();
}

function renderHome() {
  const urg = placardsUrgents().length;
  const actives = todos.filter(t => !t.fait);
  const pourMoiN = actives.filter(pourMoi).length;
  $('#tileRepasInfo').textContent = urg
    ? `🔥 ${urg} produit${urg > 1 ? 's' : ''} urgent${urg > 1 ? 's' : ''} à cuisiner`
    : `Semaine ${isoWeek(new Date())}`;
  $('#tileRepas').classList.toggle('alerte', urg > 0);
  $('#tileTodoInfo').textContent = actives.length
    ? `${actives.length} à faire${moi() ? ` · ${pourMoiN} pour moi` : ''}`
    : 'Rien à faire 🎉';
}

function renderWeek() {
  $('#weekTitle').replaceChildren('Semaine ', el('b', { text: String(isoWeek(addDays(weekStart, 3))) }));
  const today = keyOf(new Date());
  const box = $('#week');
  box.replaceChildren();
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i), k = keyOf(d);
    const card = el('section', { class: 'day' + (k === today ? ' today' : '') },
      el('div', { class: 'tab' }, JOURS[i],
        el('small', { text: d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) })));
    for (const [r, label] of REPAS) {
      const m = meal(k, r);
      const cu = cuisinierInfo(m.cuisinier);
      card.append(el('div', { class: 'meal' },
        el('div', { class: 'meal-head' },
          el('span', { class: 'name', text: label }),
          el('button', { class: 'couverts' + (nbPlats(m) ? '' : ' empty'), 'aria-label': `${m.couverts} couverts`,
            onclick: () => sheetCouverts(d, k, r, label) },
            String(m.couverts), el('span', { html: ICON_COUVERTS })),
          el('button', { class: 'cook' + (cu.couleur ? '' : ' none'), style: cu.couleur ? `background:${cu.couleur}` : null,
            text: cu.lettre, 'aria-label': `Qui cuisine : ${cu.nom}`, title: cu.nom,
            onclick: () => changerCuisinier(k, r, m.cuisinier) }),
          el('button', { class: 'add', 'aria-label': `Ajouter un plat (${label})`, text: '+',
            onclick: () => sheetChoix(d, k, r, label) })),
        el('div', { class: 'chips' }, ...SERVICES.flatMap(([s, , ico]) => m[s].map(n =>
          el('button', { class: 'chip', style: `background:${couleurPlat(n)}`, 'aria-label': `${SERVICE[s].label} : ${n}`,
            onclick: () => sheetPastille(d, k, r, label, s, n) }, icone(ico), el('span', { text: n })))))));
    }
    box.append(card);
  }
  if (!scrolledToToday && !$('#v-week').hidden) {
    scrolledToToday = true;
    if (keyOf(weekStart) !== today) requestAnimationFrame(() => {
      const t = $('#week .today');
      if (t) window.scrollTo({ top: t.offsetTop - 80 });
    });
  }
}

function changerCuisinier(k, r, actuel) {
  const suivant = CUISINIERS[(CUISINIERS.indexOf(actuel) + 1) % CUISINIERS.length];
  run(api.setMealField(k, r, 'cuisinier', suivant));
  toast(`Qui cuisine : ${cuisinierInfo(suivant).nom}`);
}

function subscribeWeek() {
  unsubWeek?.();
  planning = {};
  renderWeek();
  unsubWeek = api.watchWeek(keyOf(weekStart), keyOf(addDays(weekStart, 6)), o => { planning = o; renderWeek(); });
  unsubSemaine?.();
  semaine = {};
  renderMemo();
  unsubSemaine = api.watchDoc('semaines', keyOf(weekStart), s => { semaine = s || {}; renderMemo(); });
}
function changeWeek(n) {
  weekStart = n === 0 ? mondayOf(new Date()) : addDays(weekStart, 7 * n);
  scrolledToToday = n !== 0;
  window.scrollTo(0, 0);
  subscribeWeek();
}

/* ---------- Mémo : placards (liste unique) et courses (par semaine) ---------- */
const LISTES = {
  placards: { label: 'Placards', ph: 'Ajouter un produit des placards',
    vide: 'Notez ce qu’il y a dans les placards. 🔥 = à cuisiner en priorité.' },
  courses: { label: 'Courses', ph: 'Ajouter un article à acheter',
    vide: 'Notez ce qu’il faut acheter cette semaine, puis cochez pendant les courses.' },
};
// Où sont rangées les listes : placards = un seul document permanent, courses = un document par semaine
const LIEU = {
  placards: () => ['memo', 'placards', 'items'],
  courses: () => ['semaines', keyOf(weekStart), 'courses'],
};
let memoTab = 'placards', memoOpen = true;
try { memoOpen = localStorage.getItem('repas-memo-ouvert') !== '0'; } catch {}
const estUrgent = it => (it.urgent && !it.fait ? 1 : 0);
const versListe = obj => Object.entries(obj || {}).filter(([, v]) => v && typeof v.t === 'string').map(([id, v]) => ({ id, ...v }));
const memoItems = l => (l === 'placards'
  ? versListe(placards).sort((a, b) => estUrgent(b) - estUrgent(a) || (a.o || 0) - (b.o || 0))
  : versListe(semaine.courses).sort((a, b) => (a.o || 0) - (b.o || 0)));
const placardsUrgents = () => memoItems('placards').filter(estUrgent);
const setMemo = (l, obj) => run(api.setMap(...LIEU[l](), obj));
const delMemo = (l, ids) => run(api.removeMap(...LIEU[l](), ids));

// Une seule fois : reprend les produits non barrés des anciennes listes « placards par semaine »
async function migrerPlacards() {
  if (migrationFaite) return;
  migrationFaite = true;
  const items = {};
  const lundi = mondayOf(new Date());
  for (let i = 0; i < 8 && !Object.keys(items).length; i++) {
    const s = await api.getDoc('semaines', keyOf(addDays(lundi, -7 * i)));
    for (const [id, v] of Object.entries(s?.placards || {}))
      if (v && !v.fait && typeof v.t === 'string') items[id] = { t: v.t, fait: false, o: v.o || Date.now(), urgent: false };
  }
  await run(api.setMap('memo', 'placards', 'items', items)); // crée la liste (même vide)
  if (Object.keys(items).length) toast(`${Object.keys(items).length} produits repris dans la nouvelle liste Placards`);
}

function renderMemo() {
  const p = memoItems('placards'), c = memoItems('courses');
  const restants = l => l.filter(x => !x.fait).length;
  const urg = p.filter(estUrgent).length;
  $('#memo').classList.toggle('open', memoOpen);
  $('#memoToggle').setAttribute('aria-expanded', String(memoOpen));
  $('#memoBody').hidden = !memoOpen;
  $('#memoSum').textContent = memoOpen ? ''
    : `${urg ? `🔥 ${urg} · ` : ''}${restants(p)} placard${restants(p) > 1 ? 's' : ''} · ${restants(c)} à acheter`;
  $('#memoTabs').replaceChildren(...Object.entries(LISTES).map(([k, v]) => el('button', {
    type: 'button', role: 'tab', class: k === memoTab ? 'on' : '', 'aria-selected': String(k === memoTab),
    onclick: () => { memoTab = k; renderMemo(); } },
    el('span', { text: v.label }),
    k === 'placards' && urg ? el('span', { class: 'count urg', text: `🔥${urg}` }) : null,
    el('span', { class: 'count', text: String(restants(k === 'placards' ? p : c)) }))));
  $('#memoInput').placeholder = LISTES[memoTab].ph;
  const liste = memoTab === 'placards' ? p : c, l = memoTab;
  $('#memoList').replaceChildren(...liste.map(it => el('li', { class: (it.fait ? 'fait' : '') + (estUrgent(it) ? ' urgent' : '') },
    el('button', { type: 'button', class: 'memo-item', 'aria-pressed': String(!!it.fait),
      onclick: () => setMemo(l, { [it.id]: { fait: !it.fait } }) },
      el('span', { class: 'box' }), el('span', { class: 'txt', text: it.t })),
    l === 'placards' && el('button', { type: 'button', class: 'memo-feu' + (it.urgent ? ' on' : ''),
      text: '🔥', 'aria-pressed': String(!!it.urgent),
      'aria-label': (it.urgent ? 'Retirer l’urgence : ' : 'Marquer urgent : ') + it.t,
      onclick: () => setMemo(l, { [it.id]: { urgent: !it.urgent } }) }),
    el('button', { type: 'button', class: 'memo-del', text: '×', 'aria-label': 'Supprimer ' + it.t,
      onclick: () => delMemo(l, [it.id]) }))));
  if (!liste.length) $('#memoList').append(el('li', { class: 'hint', text: LISTES[memoTab].vide }));
  $('#memoClear').hidden = !liste.some(x => x.fait);
  if (!$('#v-home').hidden) renderHome();
}

$('#memoToggle').onclick = () => {
  memoOpen = !memoOpen;
  try { localStorage.setItem('repas-memo-ouvert', memoOpen ? '1' : '0'); } catch {}
  renderMemo();
};
$('#memoForm').onsubmit = e => {
  e.preventDefault();
  const input = $('#memoInput'), t = input.value.trim();
  if (!t) return;
  setMemo(memoTab, { [nouvelId()]: { t, fait: false, o: Date.now(), ...(memoTab === 'placards' ? { urgent: false } : {}) } });
  input.value = '';
  input.focus();
};
$('#memoClear').onclick = () => {
  const ids = memoItems(memoTab).filter(x => x.fait).map(x => x.id);
  if (ids.length) delMemo(memoTab, ids);
};

/* ---------- ToDo ---------- */
let todoFiltre = 'toutes', faitesOuvert = false;
try { todoFiltre = localStorage.getItem('todo-filtre') === 'mes' ? 'mes' : 'toutes'; } catch {}
const pourMoi = t => !!moi() && (t.pour === moi() || t.pour === 'deux');
const todoVisible = t => todoFiltre === 'toutes' || pourMoi(t);

function badgePour(k) {
  const p = personne(k);
  return el('span', { class: 'pour', style: `background:${p.couleur}`, text: p.nom });
}

function carteTodo(t) {
  return el('div', { class: 'todo' + (t.fait ? ' fait' : '') },
    el('button', { class: 'todo-check', 'aria-label': (t.fait ? 'Rouvrir : ' : 'Valider : ') + t.texte, onclick: () => basculerTodo(t) },
      el('span', { class: 'box' })),
    el('button', { class: 'todo-body', onclick: () => sheetTodo(t.id) },
      el('span', { class: 'todo-txt', text: t.texte }),
      el('span', { class: 'todo-meta' }, badgePour(t.pour),
        el('span', { text: t.fait
          ? `Faite par ${personne(t.faitPar).nom} le ${dateCourte(t.faitLe)}`
          : `Ajoutée par ${personne(t.creePar).nom} le ${dateCourte(t.creeLe)}` })),
      t.commentaire ? el('span', { class: 'todo-com', text: t.commentaire }) : null));
}

function renderTodo() {
  const actives = todos.filter(t => !t.fait);
  const nMes = actives.filter(pourMoi).length;
  $('#todoFiltres').replaceChildren(el('div', { class: 'seg' },
    ...[['toutes', `Toutes (${actives.length})`], ['mes', `Mes tâches (${nMes})`]].map(([k, l]) => el('button', {
      class: k === todoFiltre ? 'on' : '', 'aria-pressed': String(k === todoFiltre),
      onclick: () => { todoFiltre = k; try { localStorage.setItem('todo-filtre', k); } catch {} renderTodo(); } },
      el('span', { text: l })))));
  const liste = actives.filter(todoVisible).sort((a, b) => (b.creeLe || 0) - (a.creeLe || 0));
  const box = $('#todoList');
  box.replaceChildren(...liste.map(carteTodo));
  if (todoFiltre === 'mes' && !moi()) box.append(el('p', { class: 'hint',
    text: 'Indiquez d’abord qui vous êtes : roue crantée → « Qui suis-je ? ».' }));
  else if (!liste.length) box.append(el('p', { class: 'hint',
    text: todoFiltre === 'mes' ? 'Aucune tâche pour vous. 🎉' : 'Aucune tâche en cours. Ajoutez-en une avec le bouton ci-dessus.' }));
  const faites = todos.filter(t => t.fait && todoVisible(t)).sort((a, b) => (b.faitLe || 0) - (a.faitLe || 0));
  $('#todoFaites').replaceChildren(faites.length ? el('div', { class: 'faites' + (faitesOuvert ? ' open' : '') },
    el('button', { class: 'faites-head', 'aria-expanded': String(faitesOuvert), onclick: () => { faitesOuvert = !faitesOuvert; renderTodo(); } },
      el('span', { text: `Faites (${faites.length})` }),
      el('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' })),
    faitesOuvert ? el('div', {}, ...faites.map(carteTodo)) : null) : '');
  if (!$('#v-home').hidden) renderHome();
}

function basculerTodo(t) {
  if (t.fait) run(api.update('todos', t.id, { fait: false, faitLe: null, faitPar: null }));
  else {
    run(api.update('todos', t.id, { fait: true, faitLe: Date.now(), faitPar: moi() }));
    toast('Tâche faite ✓');
  }
}

function sheetTodo(id) {
  const t = id ? todos.find(x => x.id === id) : null;
  if (id && !t) return;
  let pour = t?.pour || moi() || 'deux';
  const texte = el('textarea', { class: 'field', rows: '3', maxlength: '200', placeholder: 'Que faut-il faire ?' });
  texte.value = t?.texte || '';
  const com = el('textarea', { class: 'field', rows: '2', maxlength: '500', placeholder: 'Commentaire (facultatif)' });
  com.value = t?.commentaire || '';
  const segBox = el('div');
  const draw = () => segBox.replaceChildren(el('div', { class: 'seg' }, ...POUR.map(k => el('button', {
    type: 'button', class: k === pour ? 'on' : '', 'aria-pressed': String(k === pour),
    onclick: () => { pour = k; draw(); } }, el('span', { text: personne(k).nom })))));
  draw();
  const err = el('p', { class: 'err' });
  openSheet(t ? 'Modifier la tâche' : 'Nouvelle tâche', [
    t && el('p', { class: 'hint', text: `Ajoutée par ${personne(t.creePar).nom} le ${dateCourte(t.creeLe)}` }),
    el('div', { class: 'hint', text: 'Tâche' }), texte,
    el('div', { class: 'hint', text: 'À faire par' }), segBox,
    el('div', { class: 'hint', text: 'Commentaire' }), com, err,
    el('button', { class: 'btn primary', text: 'Enregistrer', onclick: () => {
      const v = texte.value.trim();
      if (!v) { err.textContent = 'Décrivez la tâche.'; texte.focus(); return; }
      const data = { texte: v.slice(0, 200), pour, commentaire: com.value.trim().slice(0, 500) };
      closeSheet();
      if (t) run(api.update('todos', t.id, data));
      else {
        api.add('todos', { ...data, creeLe: Date.now(), creePar: moi(), fait: false, faitLe: null, faitPar: null });
        toast('Tâche ajoutée');
      }
    } }),
    t && el('button', { class: 'btn', text: t.fait ? 'Rouvrir la tâche' : 'Valider la tâche ✓', onclick: () => { closeSheet(); basculerTodo(t); } }),
    t && el('button', { class: 'btn danger', text: 'Supprimer', onclick: () => {
      if (confirm(`Supprimer la tâche « ${t.texte} » ?`)) { closeSheet(); run(api.remove('todos', t.id)); }
    } }),
    el('button', { class: 'btn', text: 'Annuler', onclick: closeSheet }),
  ]);
}

/* ---------- Qui suis-je ? (lien entre le compte connecté et un prénom du Foyer) ---------- */
function verifierIdentite() {
  if (foyerPret && user && !moi() && !identiteReportee && $('#overlay').hidden) sheetQuiSuisJe(true);
}
function sheetQuiSuisJe(premiere) {
  const choisir = k => {
    const o = k === 'a' ? 'b' : 'a';
    if (foyer[k].uid && foyer[k].uid !== user.uid
        && !confirm(`« ${foyer[k].nom} » est déjà associé à un autre compte. Le remplacer par celui-ci ?`)) return;
    const neuf = structuredClone(foyer);
    neuf[k].uid = user.uid;
    if (neuf[o].uid === user.uid) delete neuf[o].uid;
    closeSheet();
    run(api.replace('reglages', 'foyer', neuf));
    toast(`Bonjour ${foyer[k].nom} !`);
  };
  openSheet('Qui êtes-vous ?', [
    el('p', { class: 'hint', text: premiere
      ? 'Une seule fois sur ce téléphone : indiquez qui utilise ce compte. Cela sert à savoir qui a ajouté ou fait une tâche.'
      : 'Ce compte correspond à :' }),
    ...['a', 'b'].map(k => el('button', { class: 'btn who' + (moi() === k ? ' sel' : ''), onclick: () => choisir(k) },
      el('span', { class: 'cook', style: `background:${foyer[k].couleur}`, text: initiale(foyer[k].nom) }),
      el('span', { text: foyer[k].nom }))),
    el('p', { class: 'hint center', text: 'Les prénoms se modifient dans Paramètres → Foyer.' }),
    el('button', { class: 'btn', text: premiere ? 'Plus tard' : 'Annuler', onclick: () => { identiteReportee = true; closeSheet(); } }),
  ]);
}

/* Barre Entrée | Plat | Dessert */
function barreServices(actif, onChange) {
  return el('div', { class: 'seg', role: 'tablist' }, ...SERVICES.map(([s, l, ico]) =>
    el('button', { class: s === actif ? 'on' : '', role: 'tab', 'aria-selected': String(s === actif), onclick: () => onChange(s) },
      icone(ico), el('span', { text: l }))));
}

/* Bloc « Ajouter un nouveau plat » (catégorie, et type si demandé) */
function blocNouveauPlat(q, choix, onChange, onAdded, avecType) {
  return el('div', { class: 'newbox' },
    avecType && el('div', { class: 'hint', text: 'Type :' }),
    avecType && barreServices(choix.type, t => onChange({ ...choix, type: t })),
    el('div', { class: 'hint', text: 'Catégorie :' }),
    el('div', { class: 'cats' }, ...cats.map(c => el('button', {
      class: 'cat' + (choix.cat === c.id ? ' sel' : ''), style: `background:${c.couleur}`, text: c.nom,
      onclick: () => onChange({ ...choix, cat: choix.cat === c.id ? null : c.id }) }))),
    el('button', { class: 'btn primary', text: `Ajouter « ${q} »${avecType ? '' : ' en ' + SERVICE[choix.type].label.toLowerCase()}`, onclick: () => {
      api.add('plats', { nom: q, categorie: choix.cat, type: choix.type });
      onAdded(q);
    } }));
}

function renderPlats() {
  const raw = $('#platsSearch').value.trim(), q = norm(raw);
  const exact = plats.some(p => norm(p.nom) === q);
  $('#platsNew').replaceChildren(raw && !exact
    ? blocNouveauPlat(raw, nouveauPlat, c => { nouveauPlat = c; renderPlats(); }, nom => {
        $('#platsSearch').value = ''; nouveauPlat = { cat: null, type: 'plat' }; toast(`« ${nom} » ajouté`); renderPlats();
      }, true)
    : '');
  const list = $('#platsList');
  list.replaceChildren();
  for (const [s, l] of SERVICES) {
    const groupe = plats.filter(p => typeOf(p) === s && (!q || norm(p.nom).includes(q))).sort(byNom);
    if (!groupe.length) continue;
    list.append(el('div', { class: 'group', text: l === 'Plat' ? 'Plats' : l + 's' }));
    list.append(...groupe.map(p => el('button', { class: 'row', onclick: () => sheetPlat(p.id) },
      el('span', { class: 'dot', style: `background:${couleurCat(p.categorie)}` }),
      el('span', { class: 'grow', text: p.nom }),
      el('span', { class: 'muted', text: catOf(p.categorie)?.nom || 'Sans catégorie' }))));
  }
  if (!plats.length) list.append(el('p', { class: 'hint', text: 'Aucun plat pour l’instant. Tapez un nom ci-dessus pour l’ajouter.' }));
}

function renderCats() {
  $('#catsList').replaceChildren(...cats.map(c => {
    const n = plats.filter(p => p.categorie === c.id).length;
    return el('button', { class: 'row', onclick: () => sheetCategorie(c.id) },
      el('span', { class: 'dot big', style: `background:${c.couleur}` }),
      el('span', { class: 'grow', text: c.nom }),
      el('span', { class: 'muted', text: n ? `${n} plat${n > 1 ? 's' : ''}` : '' }));
  }));
}

function rerender() {
  renderWeek(); renderPlats(); renderCats(); renderMemo(); renderTodo(); renderHome();
  refreshSheet?.();
}

/* ---------- Feuilles du bas ---------- */
function openSheet(title, kids, refresh = null) {
  $('#sheetTitle').textContent = title;
  $('#sheetBody').replaceChildren(...kids.filter(Boolean));
  $('#overlay').hidden = false;
  refreshSheet = refresh;
}
function closeSheet() { $('#overlay').hidden = true; refreshSheet = null; }

/* Choisir un plat. remplace = { service, nom } pour remplacer une pastille. */
function sheetChoix(d, k, r, label, remplace = null) {
  let seg = remplace?.service || 'plat';
  let choix = { cat: null, type: seg };
  const input = el('input', { class: 'field', type: 'search', placeholder: 'Rechercher ou créer un plat', autocomplete: 'off', enterkeyhint: 'search', maxlength: '80' });
  const segBox = el('div');
  const list = el('div', { class: 'list' });
  // Rappel des produits des placards à cuisiner en priorité
  const urg = placardsUrgents();
  const bandeau = urg.length ? el('div', { class: 'urgent-banner' },
    el('span', { text: '🔥 À cuisiner en priorité : ' }), el('b', { text: urg.map(x => x.t).join(', ') })) : null;
  const choisir = (nom, service) => {
    closeSheet();
    if (remplace) {
      const arr = meal(k, r)[remplace.service].map(p => (p === remplace.nom ? nom : p));
      run(api.setService(k, r, remplace.service, [...new Set(arr)]));
    } else run(api.addToMeal(k, r, service, nom));
  };
  const render = () => {
    const raw = input.value.trim(), q = norm(raw), m = meal(k, r);
    const dansRepas = new Set([...m.entree, ...m.plat, ...m.dessert]);
    choix.type = seg;
    segBox.replaceChildren(barreServices(seg, s => { seg = s; render(); }));
    const tri = [...plats].sort(byNom);
    // Sans recherche : plats du type choisi. Avec recherche : tous les types.
    const trouves = q ? tri.filter(p => norm(p.nom).includes(q)) : tri.filter(p => typeOf(p) === seg);
    const exact = tri.some(p => norm(p.nom) === q);
    list.replaceChildren();
    if (raw && !exact) list.append(blocNouveauPlat(raw, choix, c => { choix = c; render(); }, nom => choisir(nom, seg), false));
    for (const p of trouves) {
      const t = typeOf(p);
      list.append(el('button', { class: 'row' + (dansRepas.has(p.nom) ? ' dim' : ''),
        onclick: () => choisir(p.nom, q ? t : seg) },
        el('span', { class: 'dot', style: `background:${couleurCat(p.categorie)}` }),
        el('span', { class: 'grow', text: p.nom }),
        q && t !== seg ? icone(SERVICE[t].icon, 'ico muted') : null,
        dansRepas.has(p.nom) ? el('span', { class: 'check', text: '✓' }) : null));
    }
    if (!raw && !trouves.length) list.append(el('p', { class: 'hint',
      text: `Aucun plat de type « ${SERVICE[seg].label} » enregistré. Tapez son nom ci-dessus pour le créer.` }));
  };
  input.oninput = render;
  render();
  openSheet(remplace ? `Remplacer « ${remplace.nom} »` : titreRepas(d, label), [bandeau, segBox, input, list], render);
}

function sheetPastille(d, k, r, label, service, nom) {
  openSheet(nom, [
    el('p', { class: 'hint center', text: `${titreRepas(d, label)} · ${SERVICE[service].label}` }),
    el('button', { class: 'btn', text: 'Remplacer', onclick: () => sheetChoix(d, k, r, label, { service, nom }) }),
    el('button', { class: 'btn danger', text: 'Retirer', onclick: () => { closeSheet(); run(api.removeFromMeal(k, r, service, nom)); } }),
    el('button', { class: 'btn', text: 'Annuler', onclick: closeSheet }),
  ]);
}

function sheetCouverts(d, k, r, label) {
  let n = meal(k, r).couverts;
  const val = el('span', { text: String(n) });
  const set = x => { n = Math.max(1, Math.min(30, x)); val.textContent = n; };
  openSheet(`Couverts · ${titreRepas(d, label)}`, [
    el('div', { class: 'stepper' },
      el('button', { text: '−', 'aria-label': 'Moins', onclick: () => set(n - 1) }), val,
      el('button', { text: '+', 'aria-label': 'Plus', onclick: () => set(n + 1) })),
    el('button', { class: 'btn primary', text: 'Valider', onclick: () => { closeSheet(); run(api.setMealField(k, r, 'couverts', n)); } }),
  ]);
}

function ouvrirSousVue(v) {
  closeSheet();
  vueRetour = VUES.find(x => !$('#v-' + x).hidden && !['plats', 'cats'].includes(x)) || vueRetour;
  show(v);
}

function sheetMenu() {
  const qui = moi();
  openSheet('Paramètres', [
    el('button', { class: 'btn', text: `Qui suis-je ? ${qui ? '· ' + foyer[qui].nom : '· à indiquer'}`, onclick: () => sheetQuiSuisJe(false) }),
    el('button', { class: 'btn', text: 'Foyer (prénoms et couleurs)', onclick: sheetFoyer }),
    el('button', { class: 'btn', text: 'Mes plats', onclick: () => ouvrirSousVue('plats') }),
    el('button', { class: 'btn', text: 'Catégories', onclick: () => ouvrirSousVue('cats') }),
    el('button', { class: 'btn', text: 'Sauvegarder mes données', onclick: sauvegarder }),
    el('button', { class: 'btn', text: 'Restaurer une sauvegarde', onclick: restaurer }),
    api.demo
      ? el('p', { class: 'hint center', text: 'Mode démo : données enregistrées sur cet appareil uniquement.' })
      : el('button', { class: 'btn danger', text: `Se déconnecter (${user?.email || ''})`, onclick: () => { closeSheet(); run(api.signOut()); } }),
    el('button', { class: 'btn', text: 'Fermer', onclick: closeSheet }),
  ]);
}

/* ---------- Sauvegarde / restauration (fichier .json) ---------- */
async function sauvegarder() {
  closeSheet();
  try {
    const data = await api.dump();
    const json = JSON.stringify({ app: 'repas', version: 2, date: new Date().toISOString(), data }, null, 1);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = el('a', { href: url, download: `67-88-5-sauvegarde-${keyOf(new Date())}.json`, hidden: '' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('Sauvegarde téléchargée');
  } catch (e) { fail(e); }
}

function validerSauvegarde(j) {
  const abime = () => { throw new Error('Fichier de sauvegarde abîmé.'); };
  if (!j || j.app !== 'repas' || typeof j.data !== 'object' || j.data === null)
    throw new Error('Fichier non reconnu comme une sauvegarde de l’appli.');
  const out = {};
  for (const c of COLLECTIONS) {
    const src = j.data[c];
    if (src == null) continue;
    if (typeof src !== 'object' || Array.isArray(src)) abime();
    out[c] = {};
    for (const [id, v] of Object.entries(src)) {
      if (!/^[\w-]{1,40}$/.test(id) || typeof v !== 'object' || v === null || Array.isArray(v)) abime();
      out[c][id] = v;
    }
  }
  return out;
}

function restaurer() {
  closeSheet();
  const inp = el('input', { type: 'file', accept: 'application/json,.json', hidden: '' });
  document.body.append(inp);
  inp.onchange = async () => {
    const f = inp.files[0];
    inp.remove();
    if (!f) return;
    if (f.size > 5e6) { toast('Fichier trop volumineux.'); return; }
    try {
      const j = JSON.parse(await f.text());
      const data = validerSauvegarde(j);
      const n = Object.values(data).reduce((s, o) => s + Object.keys(o).length, 0);
      const quand = isNaN(new Date(j.date)) ? 'date inconnue' : new Date(j.date).toLocaleDateString('fr-FR');
      if (!confirm(`Restaurer ${n} éléments (sauvegarde du ${quand}) ?\nLes éléments identiques seront remplacés, les autres conservés.`)) return;
      toast('Restauration en cours…');
      await api.restore(data);
      toast('Sauvegarde restaurée');
    } catch (e) {
      console.error(e);
      toast(e.message?.startsWith('Fichier') ? e.message
        : e.code === 'permission-denied' ? 'Restauration refusée : contenu non conforme.' : 'Restauration impossible : fichier invalide.');
    }
  };
  inp.click();
}

function sheetFoyer() {
  const etat = structuredClone(foyer);
  const bloc = key => {
    const nom = el('input', { class: 'field', placeholder: key === 'a' ? 'Premier prénom' : 'Second prénom', autocomplete: 'off', maxlength: '20' });
    nom.value = etat[key].nom;
    const badge = el('span', { class: 'cook' });
    const pal = el('div', { class: 'palette' });
    const maj = () => {
      etat[key].nom = nom.value;
      badge.textContent = initiale(nom.value);
      badge.style.background = etat[key].couleur;
      pal.replaceChildren(...COULEURS.map(x => el('button', { class: x === etat[key].couleur ? 'sel' : '', style: `background:${x}`,
        'aria-label': 'Couleur ' + x, onclick: () => { etat[key].couleur = x; maj(); } })));
    };
    nom.oninput = maj;
    maj();
    return el('div', { class: 'person' }, el('div', { class: 'person-head' }, badge, nom), pal);
  };
  openSheet('Foyer', [
    el('p', { class: 'hint', text: 'Prénoms et couleurs utilisés pour « qui cuisine » et les tâches.' }),
    bloc('a'), bloc('b'),
    el('button', { class: 'btn primary', text: 'Enregistrer', onclick: () => {
      for (const key of ['a', 'b']) etat[key].nom = etat[key].nom.trim() || FOYER_DEFAUT[key].nom;
      closeSheet();
      run(api.replace('reglages', 'foyer', etat));
    } }),
    el('button', { class: 'btn', text: 'Annuler', onclick: closeSheet }),
  ]);
}

function sheetPlat(id) {
  const p0 = plats.find(x => x.id === id);
  if (!p0) return;
  const render = () => {
    const p = plats.find(x => x.id === id);
    if (!p) { closeSheet(); return; }
    $('#sheetBody').replaceChildren(
      el('div', { class: 'hint', text: 'Type' }),
      barreServices(typeOf(p), t => run(api.update('plats', id, { type: t }))),
      el('div', { class: 'hint', text: 'Catégorie' }),
      el('div', { class: 'cats' }, ...cats.map(c => el('button', {
        class: 'cat' + (p.categorie === c.id ? ' sel' : ''), style: `background:${c.couleur}`, text: c.nom,
        onclick: () => run(api.update('plats', id, { categorie: p.categorie === c.id ? null : c.id })) }))),
      el('button', { class: 'btn danger', text: 'Supprimer ce plat', onclick: () => {
        if (confirm(`Supprimer « ${p.nom} » de vos plats ?\nIl restera affiché dans les repas déjà prévus.`)) {
          closeSheet(); run(api.remove('plats', id));
        } } }),
      el('button', { class: 'btn', text: 'Fermer', onclick: closeSheet }));
  };
  openSheet(p0.nom, [], render);
  render();
}

function sheetCategorie(id) {
  const c = id ? catOf(id) : null;
  let couleur = c?.couleur || COULEURS[cats.length % COULEURS.length];
  const nom = el('input', { class: 'field', placeholder: 'Nom de la catégorie', autocomplete: 'off', maxlength: '40' });
  nom.value = c?.nom || '';
  const pal = el('div', { class: 'palette' });
  const drawPal = () => pal.replaceChildren(...COULEURS.map(x => el('button', {
    class: x === couleur ? 'sel' : '', style: `background:${x}`, 'aria-label': 'Couleur ' + x,
    onclick: () => { couleur = x; drawPal(); } })));
  drawPal();
  openSheet(c ? 'Modifier la catégorie' : 'Nouvelle catégorie', [
    nom, pal,
    el('button', { class: 'btn primary', text: 'Enregistrer', onclick: () => {
      const n = nom.value.trim();
      if (!n) { nom.focus(); return; }
      closeSheet();
      if (c) run(api.update('categories', id, { nom: n, couleur }));
      else api.add('categories', { nom: n, couleur });
    } }),
    c && el('button', { class: 'btn danger', text: 'Supprimer', onclick: () => {
      const n = plats.filter(p => p.categorie === id).length;
      if (confirm(n ? `Supprimer « ${c.nom} » ?\n${n} plat${n > 1 ? 's passeront' : ' passera'} « sans catégorie ».` : `Supprimer « ${c.nom} » ?`)) {
        closeSheet(); run(api.remove('categories', id));
      } } }),
    el('button', { class: 'btn', text: 'Annuler', onclick: closeSheet }),
  ]);
}

/* ---------- Événements ---------- */
$('#prev').onclick = () => changeWeek(-1);
$('#next').onclick = () => changeWeek(1);
$('#weekTitle').onclick = () => changeWeek(0);
document.querySelectorAll('.menuBtn').forEach(b => (b.onclick = sheetMenu));
document.querySelectorAll('.homeBtn').forEach(b => (b.onclick = () => show('home')));
document.querySelectorAll('.back').forEach(b => (b.onclick = () => show(vueRetour)));
$('#tileRepas').onclick = () => show('week');
$('#tileTodo').onclick = () => show('todo');
$('#todoAdd').onclick = () => sheetTodo(null);
$('#newCat').onclick = () => sheetCategorie(null);
$('#platsSearch').oninput = renderPlats;
$('#overlay').onclick = e => { if (e.target.id === 'overlay') closeSheet(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// Glisser à gauche / droite pour changer de semaine
let tx = null, ty = 0;
$('#week').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
$('#week').addEventListener('touchend', e => {
  if (tx == null) return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
  tx = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) changeWeek(dx < 0 ? 1 : -1);
});

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  $('#loginErr').textContent = '';
  try { await api.signIn($('#email').value.trim(), $('#pw').value); }
  catch (err) {
    $('#loginErr').textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(err.code)
      ? 'Email ou mot de passe incorrect.' : 'Connexion impossible (' + (err.code || 'réseau') + ').';
  }
};

/* ---------- Démarrage ---------- */
async function start() {
  try {
    api = firebaseConfig && !DEV_LOCAL ? await firebaseApi(firebaseConfig) : localApi();
  } catch (e) {
    console.error(e);
    $('#fatal').textContent = 'Impossible de charger l’application. Vérifiez votre connexion internet puis relancez.';
    $('#fatal').hidden = false;
    return;
  }
  document.querySelectorAll('.demoBanner').forEach(b => (b.hidden = !api.demo));
  api.onAuth(u => {
    user = u;
    unsubs.forEach(f => f?.()); unsubs = [];
    unsubWeek?.(); unsubWeek = null;
    unsubSemaine?.(); unsubSemaine = null;
    foyerPret = false; identiteReportee = false; migrationFaite = false;
    closeSheet();
    if (!u) { show('login'); return; }
    show('home');
    unsubs.push(api.watch('plats', l => { plats = l.filter(p => typeof p.nom === 'string'); rerender(); }));
    unsubs.push(api.watch('todos', l => {
      todos = l.filter(t => typeof t.texte === 'string');
      renderTodo(); renderHome(); refreshSheet?.();
    }));
    unsubs.push(api.watch('reglages', (l, fromCache) => {
      const f = l.find(x => x.id === 'foyer') || {};
      const pers = k => ({
        nom: typeof f[k]?.nom === 'string' && f[k].nom.trim() ? f[k].nom.slice(0, 20) : FOYER_DEFAUT[k].nom,
        couleur: couleurSure(f[k]?.couleur, FOYER_DEFAUT[k].couleur),
        ...(typeof f[k]?.uid === 'string' ? { uid: f[k].uid } : {}),
      });
      foyer = { a: pers('a'), b: pers('b') };
      if (!fromCache) foyerPret = true;
      rerender();
      verifierIdentite();
    }));
    unsubs.push(api.watchDoc('memo', 'placards', (doc, fromCache) => {
      placards = doc?.items || {};
      if (!doc && !fromCache) migrerPlacards();
      renderMemo(); renderHome(); refreshSheet?.();
    }));
    unsubs.push(api.watch('categories', (l, fromCache) => {
      cats = l.filter(c => typeof c.nom === 'string').map(c => ({ ...c, couleur: couleurSure(c.couleur) })).sort(byNom);
      // Marqueur propre à chaque base (démo ou projet Firebase) : catégories de départ déjà créées ?
      const cleInit = 'repas-cats-init-' + (api.demo ? 'demo' : firebaseConfig.projectId);
      let dejaInit = false;
      try { dejaInit = localStorage.getItem(cleInit) === '1'; } catch {}
      if (!l.length && !fromCache && !dejaInit) {
        try { localStorage.setItem(cleInit, '1'); } catch {}
        CATS_DEFAUT.forEach(([nom, couleur]) => api.add('categories', { nom, couleur }));
        return;
      }
      rerender();
    }));
    subscribeWeek();
  });
}
start();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
