'use strict';
/* Spese: tutto gira sul dispositivo. Nessun dato viene inviato a server. */

/* ===== utilità ===== */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const NF0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
const eur = n => NF.format(Math.abs(n) < 0.005 ? 0 : n), eur0 = n => NF0.format(Math.abs(n) < 0.5 ? 0 : n);
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + NF.format(Math.abs(n));
const D = s => new Date(s + 'T00:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(D(s).getTime() + n * 864e5));
const diffD = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const localToday = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };
const fmtD = (s, o) => D(s).toLocaleDateString('it-IT', { timeZone: 'UTC', ...o });
const fds = s => fmtD(s, { day: 'numeric', month: 'short' });
const fdl = s => fmtD(s, { day: 'numeric', month: 'short', year: 'numeric' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const monthEnd = ym => { const [y, m] = ym.split('-').map(Number); return iso(new Date(Date.UTC(y, m, 0))); };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7); };
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plur = (n, s, p) => n + ' ' + (n === 1 ? s : p);

/* ===== categorie, regole, stato ===== */
const GROUPS = { need: 'Necessità', want: 'Desideri', save: 'Risparmio', income: 'Entrata', neutral: 'Escluso dai totali', un: 'Da classificare' };
const UNC = 'Da classificare', P2P = 'Trasferimenti tra persone';
const KEY = 'spese-v1', VER = '3 · 23 dicembre 2026';
function defaults() {
  const C = (n, e, g, slot, fix, lock) => ({ n, e, g, slot: slot || 0, fix: !!fix, lock: !!lock });
  return {
    v: 2, demo: false, tx: [], batches: [], budgets: {}, goals: [], income: 0, pct: [50, 30, 20], bal: null, theme: 'auto', hide: false, lastImport: null, lastBackup: null,
    cats: [
      C('Casa e affitto', '🏠', 'need', 1, 1), C('Ristoranti e bar', '🍕', 'want', 2), C('Spesa alimentare', '🛒', 'need', 3), C('Shopping e tech', '🛍️', 'want', 4),
      C('Viaggi', '✈️', 'want', 5), C('Trasporti', '🚗', 'need', 6), C('Tempo libero', '🎉', 'want', 7), C('Utenze e telefono', '💡', 'need', 8, 1),
      C('Salute e persona', '💊', 'need'), C('Abbonamenti', '📺', 'want', 0, 1), C('Regali', '🎁', 'want'), C('Commissioni e imposte', '🏛️', 'need', 0, 1), C('Contanti', '💶', 'want'), C('Assicurazioni', '🛡️', 'need', 0, 1),
      C(UNC, '❓', 'un', 0, 0, 1), C('Risparmio e investimenti', '🐷', 'save', 0, 0, 1), C('Stipendio', '💼', 'income', 0, 0, 1), C('Altre entrate', '➕', 'income', 0, 0, 1), C(P2P, '🔁', 'neutral', 0, 0, 1)],
    rules: [], off: []
  };
}
const INTESA = [[/assicur/, 'Assicurazioni'], [/affitt|mutuo|condomin|manutenzione|arredo|casa/, 'Casa e affitto'], [/utenz|domiciliaz|cellulare|telefon|internet|energia/, 'Utenze e telefono'],
  [/aliment|supermerc|spesa/, 'Spesa alimentare'], [/trasport|carburant|taxi|parchegg|noleggi/, 'Trasporti'], [/ristorant|\bbar\b|pub/, 'Ristoranti e bar'],
  [/viagg|vacanz|hotel/, 'Viaggi'], [/spettacol|musei|cinema|tempo libero|sport|hobby/, 'Tempo libero'], [/regal/, 'Regali'],
  [/hi-tech|informatica|abbigliament|accessor|shopping|elettronic/, 'Shopping e tech'], [/\bcur[ae]\b|salute|farmac|medic|sanit|bellezza/, 'Salute e persona'],
  [/commission|imposte|bolli|tasse/, 'Commissioni e imposte'], [/abbonament|streaming/, 'Abbonamenti'], [/risparm|invest/, 'Risparmio e investimenti'], [/preliev|contant/, 'Contanti']];

let S = defaults(), storageOK = true, CM = {};
const CAT = new Map();
function load() {
  try { const r = localStorage.getItem(KEY); if (r) S = { ...defaults(), ...JSON.parse(r) }; } catch (e) { storageOK = false; }
  if (S.v < 2) { const keep = JSON.stringify(S); try { migrate(); save(); } catch (e) { S = JSON.parse(keep); } }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOK = true; } catch (e) { storageOK = false; toast('Memoria piena o non disponibile: fai subito un backup'); }
}
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* ----- classificazione -----
   ordine: scelta sul movimento, regole dell'utente, abitudini (almeno 3 scelte uguali), regole incluse, categoria Intesa, abitudini (almeno 2) */
/* regole incluse: parole intere, * = anche come inizio di parola; b = vale anche per bonifici e Bancomat Pay */
const BASE = [
  { k: 'comm', b: 1, c: 'Commissioni e imposte', t: 'commissione bancomat pay|costo trasferimento|imposta di bollo|canone mensile|commission*|f24|pagopa|agenzia entrate|agenzia delle entrate' },
  { k: 'p2p', b: 1, c: P2P, t: 'bancomat pay' },
  { k: 'stip', b: 1, c: 'Stipendio', t: 'stipendio|emolument*' },
  { k: 'inv', b: 1, c: 'Risparmio e investimenti', t: 'directa|scalable capital|trade republic|degiro|moneyfarm|fineco asset|satispay risparmi' },
  { k: 'cash', b: 1, c: 'Contanti', t: 'prelievo|prelevamento' },
  { k: 'casa', b: 1, c: 'Casa e affitto', t: 'affitto|canone locazione|condominio|leroy merlin|bricocenter|bricoman|tecnomat|obi' },
  { k: 'ass', c: 'Assicurazioni', t: 'assicuraz*|unipolsai|unipol|allianz|generali italia|axa|zurich|genertel|prima.it|prima assicurazioni|conte.it|linear|quixa|verti|reale mutua' },
  { k: 'viag', c: 'Viaggi', t: 'ryanair|easyjet|wizz|wizz air|wizzair|booking.com|airbnb|ita airways|trainline|vueling|volotea|lufthansa|british airways|expedia|hostelworld|edreams|lastminute*|getyourguide|hotel|hostel|b&b|ostello|agriturismo' },
  { k: 'abb', c: 'Abbonamenti', t: 'apple.com|netflix*|spotify*|disney*|prime video|amazon prime|icloud|google one|dazn|youtube*|now tv|sky italia|audible|openai|chatgpt|claude.ai|anthropic|microsoft 365|playstation network|nintendo|xbox|dropbox|canva' },
  { k: 'rist', c: 'Ristoranti e bar', t: 'uber eats|deliveroo|glovo|just eat|justeat|mcdonald*|mc donald*|burger king|kfc|old wild west|roadhouse|starbucks|autogrill|piadineria|la piadineria|gelateria|pizzeria|pizza|ristorante|ristopizza|trattoria|osteria|bar|caffe|caffè|caffetteria|pub|birreria|bistrot|sushi|poke|poke house|kebab|hamburgeria|paninoteca|pasticceria|tavola calda|rosticceria|enoteca|too good to go' },
  { k: 'util', c: 'Utenze e telefono', t: 'enel|enel energia|servizio elettrico|iren|a2a|eni plenitude|plenitude|edison|sorgenia|hera|acea|smat|octopus energy|vodafone|iliad|windtre|wind tre|fastweb|telecom italia|tim|ho mobile|ho. mobile|very mobile|postemobile|kena|tiscali|eolo' },
  { k: 'tras', c: 'Trasporti', t: 'gruppo torinese|gtt|atm|atac|trenitalia|trenord|italo|flixbus|easypark|mycicero|telepass|autostrad*|parcheggio|parking|uber|uber trip|freenow|taxi|tamoil|esso|q8|agip|eni|eni station|ip|shell|repsol|totalerg|carburant*|distributore|autolavaggio|carrozzeria|autofficina|officina|gommista|norauto|midas|enjoy|enilive' },
  { k: 'spesa', c: 'Spesa alimentare', t: 'esselunga|conad|carrefour|lidl|eurospin|coop|ipercoop|pam|penny|penny market|md|md spa|aldi|bennet|crai|despar|eurospar|interspar|sigma|famila|iper|tigros|il gigante|mercato|supermercat*|ipermercat*|alimentari|panificio|panetteria|macelleria|ortofrutta|pescheria|naturasi|dok|todis' },
  { k: 'sal', c: 'Salute e persona', t: 'farmacia|parafarmacia|dentist*|studio medico|poliambulatorio|ospedale|asl|ottica|salmoiraghi|parrucchier*|barbiere|barber|barber shop|estetica|estetista|acqua e sapone|tigota|tigotà|kiko|sephora|douglas' },
  { k: 'temp', c: 'Tempo libero', t: 'ticketone|ticketmaster|vivaticket|dice.fm|cinema|uci cinemas|the space|teatro|museo|decathlon|palestra|mcfit|fitactive|virgin active|piscina|steam|steamgames|libreria|feltrinelli|mondadori|cisalfa' },
  { k: 'shop', c: 'Shopping e tech', t: 'amazon*|amzn*|zalando*|ikea|zara|h&m|unieuro|mediaworld|media world|euronics|trony|vinted|ebay|aliexpress|temu|shein|asos|apple store|primark|ovs|bershka|pull&bear|pull and bear|stradivarius|uniqlo|nike|adidas|foot locker|tiger|flying tiger|maisons du monde|action|zuiki|calzedonia|intimissimi|tezenis' },
  { k: 'reg', c: 'Regali', t: 'fioraio|fiorista|fiori' }];
const SOLO = new Set(['Viaggi', 'Regali']); /* dipendono dall'occasione, non dal negozio: solo suggerite */
const GEST = /^(paypal|sumup|satispay|zettle|izettle|stripe|sq|nexi|klarna|scalapay)$/, ENTE = /^(europe|europa|pte|ltd|sarl|payments?|s|sa|spa|srl)$/;
/* nome ripulito: via il gestore del pagamento davanti al negozio e i numeri del punto vendita */
function norm(l) {
  let w = baseName(l).toLowerCase().replace(/[^a-z0-9à-ù]+/g, ' ').trim().split(' ');
  if (w.length > 1 && GEST.test(w[0]) && !ENTE.test(w[1])) w = w.slice(1);
  return w.filter((x, i) => !i || !/^\d+$/.test(x)).join(' ');
}
const mkey = l => norm(l).split(' ').slice(0, 2).join(' ');
/* '' quando il nome non dice chi è il negozio */
const shopKey = l => { const k = mkey(l); return /^(esercente non|movimento$)/.test(k) || GEST.test(k.split(' ')[0]) ? '' : k; };
const isTransfer = t => /^bonifico|bancomat pay/i.test(t.op) || /^(bonifico|bancomat pay)/i.test(t.label);
function ruleRe(t) {
  const w = t.toLowerCase().split('|').map(x => x.trim()).filter(Boolean);
  return w.length ? new RegExp('(^|[^a-z0-9à-ù])(' + w.map(x => x.endsWith('*') ? reEsc(x.slice(0, -1)) : reEsc(x) + '(?![a-z0-9à-ù])').join('|') + ')') : null;
}
const BASERE = BASE.map(r => ({ ...r, re: ruleRe(r.t) }));
function autoCat(t, rr) {
  const text = (t.label + ' ' + t.op + ' | ' + norm(t.label)).toLowerCase(), move = isTransfer(t);
  for (const r of rr) if (r.re && CM[r.c] && r.re.test(text)) return [r.c, 'mia', r.t];
  const L = HAB.get(habKey(t)); if (L && L.n >= 3 && L.one && !SOLO.has(L.c) && t.d > L.last) return [L.c, 'abit'];
  for (const r of BASERE) if (r.re && CM[r.c] && (r.b || !move) && !(t.a <= 0 && CM[r.c].g === 'income') && !S.off.includes(r.k)) { const m = r.re.exec(text); if (m) return [r.c, 'base', m[2].trim()]; }
  const s = (t.intesa || '').toLowerCase();
  if (s) {
    if (t.a > 0 && /ricevut|entrat|bonific|stipend|accredit/.test(s)) return ['Altre entrate', 'intesa'];
    for (const [re, c] of INTESA) if (re.test(s) && CM[c]) return [c, 'intesa'];
  }
  if (L && L.n >= 2 && L.one && !SOLO.has(L.c)) return [L.c, 'abit'];
  return [t.a > 0 ? 'Altre entrate' : UNC, ''];
}
/* abitudini: categorie scelte a mano, per negozio (entrate e uscite separate) */
let HAB = new Map(); const WHY = new Map(), SUG = new Map();
const habKey = t => (t.a > 0 ? '+' : '-') + shopKey(t.label);
function habits(keyOf) {
  const m = new Map();
  for (const t of S.tx) {
    if (!t.cat || t.fr || !CM[t.cat] || t.cat === UNC) continue; const k = keyOf(t); if (k.length < 2) continue;
    const e = m.get(k) || { by: {}, n: 0, last: '' }; e.by[t.cat] = (e.by[t.cat] || 0) + 1; e.n++; if (t.d > e.last) e.last = t.d; m.set(k, e);
  }
  for (const e of m.values()) { const o = Object.entries(e.by).sort((a, b) => b[1] - a[1]); e.c = o[0][0]; e.one = o.length === 1; }
  return m;
}
function recompute() {
  CM = {}; S.cats.forEach(c => { CM[c.n] = c; });
  CAT.clear(); WHY.clear(); SUG.clear(); HAB = habits(habKey);
  const first = t => { const w = shopKey(t.label).split(' ')[0]; return w.length >= 4 ? (t.a > 0 ? '+' : '-') + w : ''; }, H1 = habits(first);
  const rr = S.rules.map(r => ({ ...r, re: ruleRe(r.t) }));
  for (const t of S.tx) {
    const [c, w, x] = t.cat && CM[t.cat] ? [t.cat, t.fr ? 'prima' : 'tua'] : autoCat(t, rr); CAT.set(t.id, c); WHY.set(t.id, [w, x]);
    if (c === UNC && !t.cat) { const e = HAB.get(habKey(t)) || H1.get(first(t)); if (e) SUG.set(t.id, e.c); }
  }
  /* rimborsi: un accredito dallo stesso negozio riduce la sua categoria di spesa */
  const neg = new Map(); for (const t of S.tx) { const k = shopKey(t.label), c = CM[CAT.get(t.id)]; if (t.a < 0 && k && !isTransfer(t) && ['need', 'want'].includes(c.g) && !SOLO.has(c.n)) neg.set(k, c.n); }
  for (const t of S.tx) if (t.a > 0 && !t.cat && CAT.get(t.id) === 'Altre entrate' && !isTransfer(t)) { const c = neg.get(shopKey(t.label)); if (c) { CAT.set(t.id, c); WHY.set(t.id, ['rimb']); } }
}
function whyText(t) {
  const [w, x] = WHY.get(t.id) || [''];
  return { tua: 'l’hai scelta tu', prima: 'era già così prima dell’aggiornamento', mia: 'una tua regola (“' + x + '”)', abit: 'come le altre volte che l’hai classificato', base: 'contiene “' + x + '”', intesa: 'dalla categoria di Intesa', rimb: 'sembra un rimborso di questo negozio' }[w] || 'negozio non riconosciuto';
}

/* passaggio dalla versione 1: le regole incluse escono dai dati e ciò che era già classificato non cambia */
const OLD_RULES = [
      { t: 'commissione bancomat pay|costo trasferimento|imposta di bollo|canone mensile', c: 'Commissioni e imposte' },
      { t: 'bancomat pay', c: P2P },
      { t: 'stipendio|emolumenti', c: 'Stipendio' },
      { t: 'directa|scalable capital|trade republic|degiro|moneyfarm', c: 'Risparmio e investimenti' },
      { t: 'prelievo|prelevamento', c: 'Contanti' },
      { t: 'affitto|canone locazione|condominio', c: 'Casa e affitto' },
      { t: 'ryanair|easyjet|wizz|booking.com|airbnb|ita airways|trainline', c: 'Viaggi' },
      { t: 'gruppo torinese|gtt|atm milano|trenitalia|italo|easypark|parcheggio|telepass|autostrad|uber trip|tamoil|esso|q8|agip|eni station', c: 'Trasporti' },
      { t: 'deliveroo|glovo|just eat|justeat|mcdonald|burger king|piadineria|gelateria|pizzeria|ristorante|trattoria|osteria', c: 'Ristoranti e bar' },
      { t: 'apple.com|netflix|spotify|disney|prime video|icloud|google one|dazn|youtube', c: 'Abbonamenti' },
      { t: 'esselunga|conad|carrefour|lidl|eurospin|coop|pam |penny market|md spa|aldi|bennet|supermercat', c: 'Spesa alimentare' },
      { t: 'enel|iren|a2a|eni plenitude|vodafone|iliad|windtre|fastweb|telecom italia|ho mobile', c: 'Utenze e telefono' },
      { t: 'farmacia|parafarmacia|dentist', c: 'Salute e persona' },
      { t: 'ticketone|ticketmaster|cinema|decathlon|palestra', c: 'Tempo libero' },
      { t: 'amazon|zalando|ikea|zara|h&m|unieuro|mediaworld|vinted', c: 'Shopping e tech' }];
function migrate() {
  if (S.v >= 2) return;
  const oldRe = t => { const w = t.toLowerCase().split('|').map(x => x.trim()).filter(Boolean); return w.length ? new RegExp('(^|[^a-z0-9à-ù])(' + w.map(reEsc).join('|') + ')') : null; };
  const names = new Set(S.cats.map(c => c.n)), rr = S.rules.map(r => ({ c: r.c, re: oldRe(r.t) })), OI = INTESA.filter(x => x[1] !== 'Assicurazioni').map(([re, c]) => c === 'Salute e persona' ? [/cura|salute|farmac|medic|sanit|bellezza/, c] : [re, c]);
  const old = t => {
    const text = (t.label + ' ' + t.op).toLowerCase(), s = (t.intesa || '').toLowerCase();
    for (const r of rr) if (r.re && names.has(r.c) && r.re.test(text)) return r.c;
    if (s) { if (t.a > 0 && /ricevut|entrat|bonific|stipend|accredit/.test(s)) return 'Altre entrate'; for (const [re, c] of OI) if (re.test(s) && names.has(c)) return c; }
    return t.a > 0 ? 'Altre entrate' : UNC;
  };
  const was = new Map(S.tx.map(t => [t.id, t.cat && names.has(t.cat) ? t.cat : old(t)]));
  const have = new Set(S.rules.map(r => r.t + '>' + r.c)), KEYS = ['comm', 'p2p', 'stip', 'inv', 'cash', 'casa', 'viag', 'tras', 'rist', 'abb', 'spesa', 'util', 'sal', 'temp', 'shop'];
  S.off = OLD_RULES.map((r, i) => have.has(r.t + '>' + r.c) ? '' : KEYS[i]).filter(Boolean);
  const std = new Set(OLD_RULES.map(r => r.t + '>' + r.c)); S.rules = S.rules.filter(r => !std.has(r.t + '>' + r.c));
  if (!S.cats.some(c => /assicur/i.test(c.n))) S.cats.splice(S.cats.findIndex(c => c.n === UNC), 0, { n: 'Assicurazioni', e: '🛡️', g: 'need', slot: 0, fix: true, lock: false });
  S.v = 2; recompute();
  for (let k = 0; k < 2; k++) { for (const t of S.tx) { const o = was.get(t.id); if (!t.cat && o !== UNC && CAT.get(t.id) !== o) { t.cat = o; t.fr = 1; } } recompute(); }
}
const catOf = t => CM[CAT.get(t.id)] || CM[UNC];
const colorOf = c => c.slot ? `var(--s${c.slot})` : 'var(--other)';

/* ===== lettura xlsx senza librerie ===== */
async function inflateRaw(u8) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Serve iOS 16.4 o successivo per leggere il file Excel.');
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(); let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Il file Excel è incompleto o danneggiato. Esportalo di nuovo da Intesa.');
  const n = dv.getUint16(e + 10, true), files = {}; let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
    const nl = dv.getUint16(p + 28, true);
    files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { m: dv.getUint16(p + 10, true), cs: dv.getUint32(p + 20, true), o: dv.getUint32(p + 42, true) };
    p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return {
    names: Object.keys(files), async get(name) {
      const f = files[name]; if (!f) return null;
      const s = f.o + 30 + dv.getUint16(f.o + 26, true) + dv.getUint16(f.o + 28, true), d = u8.subarray(s, s + f.cs);
      return f.m === 0 ? d : inflateRaw(d);
    }
  };
}
const colIdx = ref => { const m = /^[A-Z]+/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
async function readXlsx(buf) {
  const z = unzip(buf), td = new TextDecoder();
  const xml = async n => { const d = await z.get(n); return d ? new DOMParser().parseFromString(td.decode(d), 'application/xml') : null; };
  const els = (n, t) => [...n.getElementsByTagNameNS('*', t)];
  const sx = await xml('xl/sharedStrings.xml'), ss = sx ? els(sx, 'si').map(si => els(si, 't').map(t => t.textContent).join('')) : [];
  const sheets = z.names.filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort();
  let last = [];
  for (const path of sheets) {
    const rows = els(await xml(path), 'row').map(row => {
      const r = [];
      els(row, 'c').forEach((c, j) => {
        const t = c.getAttribute('t'), v = els(c, 'v')[0], i = colIdx(c.getAttribute('r'));
        r[i < 0 ? j : i] = t === 's' && v ? ss[+v.textContent] : t === 'inlineStr' ? els(c, 't').map(x => x.textContent).join('') : v ? (t ? (t === 'n' ? parseFloat(v.textContent) : v.textContent) : parseFloat(v.textContent)) : null;
      });
      return r;
    });
    if (headerRow(rows) >= 0) return rows;
    last = rows;
  }
  return last;
}
const cells = r => Array.from(r || [], x => x == null ? '' : String(x).trim());
const headerRow = rows => rows.findIndex(r => { const h = cells(r).map(x => x.toLowerCase()); return h.includes('data') && h.includes('importo'); });
function parseDelimited(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/).find(l => /importo/i.test(l)) || text.split(/\r?\n/)[0] || '';
  const dl = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"' && cur === '') q = true;
    else if (ch === dl) { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function parseDate(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? iso(new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5)) : null;
  const s = String(v == null ? '' : v).trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return m[0];
  if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})/.exec(s))) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return null;
}
function parseAmount(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/€|EUR|\s/gi, '').replace(/[−–]/g, '-'); if (!s) return NaN;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c > -1) s = s.replace(',', '.');
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^[+-]?\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN;
}
const titleCase = s => { s = s.trim(); return s !== s.toUpperCase() ? s : s.toLowerCase().replace(/(^|[\s'.*])([a-zà-ù])/g, (m, a, b) => a + b.toUpperCase()); };
/* via IBAN, numeri di carta e codici lunghi */
const clean = s => s.replace(/\b[A-Z]{2}\d{2}[A-Z]\d{10}[0-9A-Z]{12}\b/gi, '').replace(/\bcarta\s*(n\.?)?\s*[\dX*]{4}[\sX*\d]*/gi, '').replace(/[\dX*]{10,}/g, '').replace(/\s+/g, ' ').trim();
function derive(op, det) {
  const low = op.toLowerCase(); let label = op, m;
  if (low.includes('bancomat pay')) {
    if (low.startsWith('costo')) label = 'Commissione Bancomat Pay';
    else { m = /\b(Da|Verso)\s+(.+?)\s+data\s/i.exec(det); label = m ? 'Bancomat Pay ' + (m[1].toLowerCase() === 'da' ? 'da ' : 'a ') + titleCase(m[2]) : 'Bancomat Pay'; }
  } else if (low.startsWith('bonifico')) {
    if ((m = /disposto da\s+(.+)$/i.exec(op))) label = 'Bonifico da ' + titleCase(m[1]);
    else if ((m = /a favore di\s+(.+)$/i.exec(op))) label = 'Bonifico a ' + titleCase(m[1]);
    if (/competenze|stipendio|emolument/i.test(det)) label += ' · stipendio';
    else if (/affitto|locazione/i.test(det)) label += ' · affitto';
  } else if (low.startsWith('addebito diretto')) {
    m = /a favore di\s+(.+?)(?:\s+mandato\b|$)/i.exec(op); label = 'Addebito diretto · ' + titleCase(m ? m[1] : '');
  } else if (low.startsWith('pagamento')) {
    m = /presso\s+(.+?)(?:\s*\(\s*ctv|$)/i.exec(det);
    label = m ? m[1] : det && !/^(non disponibile|effettuato il)/i.test(det) && det.length < 60 ? det : 'Esercente non disponibile';
  }
  return clean(label).slice(0, 90) || 'Movimento';
}
function parseTable(rows) {
  const hi = headerRow(rows);
  if (hi < 0) throw new Error('Non trovo le colonne “Data” e “Importo”. In Intesa usa Tutti i movimenti → Esporta Excel.');
  const map = {}; cells(rows[hi]).forEach((h, j) => { if (h) map[h.toLowerCase()] = j; });
  const g = (r, n) => map[n] == null || r[map[n]] == null ? '' : r[map[n]], txs = []; let skipped = 0;
  for (const r0 of rows.slice(hi + 1)) {
    const r = r0 || []; if (!cells(r).some(Boolean)) continue;
    const d = parseDate(g(r, 'data')), a = parseAmount(g(r, 'importo'));
    if (!d || !isFinite(a)) { skipped++; continue; }
    const op = String(g(r, 'operazione')).replace(/\s+/g, ' ').trim(), det = String(g(r, 'dettagli')).replace(/\s+/g, ' ').trim();
    txs.push({ d, op: clean(op).slice(0, 100), label: derive(op, det), a: Math.round(a * 100) / 100, intesa: String(g(r, 'categoria')).trim(), pend: /^no$/i.test(String(g(r, 'contabilizzazione')).trim()) });
  }
  if (!txs.length) throw new Error('Nel file non ci sono movimenti validi.');
  return { txs, skipped };
}
async function fromText(text) {
  const b = text.replace(/\s+/g, '').replace(/^data:[^,]*,/, '');
  if (/^UEsDB/.test(b)) {
    let u; try { const bin = atob(b); u = Uint8Array.from(bin, c => c.charCodeAt(0)); } catch (e) { throw new Error('I dati copiati sono incompleti. Rifai Condividi → Invia a Spese.'); }
    return parseTable(await readXlsx(u.buffer));
  }
  if (!text.trim()) throw new Error('Gli appunti sono vuoti. In Intesa: Esporta Excel → Condividi → Invia a Spese.');
  if (headerRow(parseDelimited(text)) < 0) throw new Error('Negli appunti non ci sono movimenti Intesa. Rifai Esporta Excel → Condividi → Invia a Spese, poi torna qui.');
  return parseTable(parseDelimited(text));
}
async function readFile(f) {
  const buf = await f.arrayBuffer(), h = new Uint8Array(buf.slice(0, 4));
  if (h[0] === 0x50 && h[1] === 0x4B) return parseTable(await readXlsx(buf));
  if (h[0] === 0x25 && h[1] === 0x50) throw new Error('Questo è un PDF: qui serve l’Excel. In Intesa scegli Esporta Excel.');
  if (h[0] === 0xD0) throw new Error('È un vecchio file .xls: serve il formato .xlsx.');
  return fromText(new TextDecoder().decode(buf));
}

/* ===== import senza doppioni ===== */
function planImport(txs) {
  const base = S.demo ? [] : S.tx, cnt = {};
  const all = txs.map(t => { const k = [t.d, t.a.toFixed(2), t.op.toLowerCase(), t.label.toLowerCase()].join('|'); cnt[k] = (cnt[k] || 0) + 1; return { ...t, id: k + '#' + cnt[k] }; });
  const ds = all.map(t => t.d).sort(), from = ds[0], to = ds[ds.length - 1], ids = new Set(all.map(t => t.id)), have = new Map(base.map(t => [t.id, t]));
  /* i movimenti in sospeso spariti dal nuovo export sono stati contabilizzati in un'altra forma */
  const removed = base.filter(t => t.pend && !t.man && t.d >= from && t.d <= to && !ids.has(t.id));
  const booked = all.filter(t => have.has(t.id) && have.get(t.id).pend && !t.pend);
  return { add: all.filter(t => !have.has(t.id)), dup: all.filter(t => have.has(t.id)).length, removed, booked, from, to, total: all.length };
}
function commitImport(st) {
  if (S.demo) resetDemo();
  const p = st.plan, b = uid(), rm = new Set(p.removed.map(t => t.id)), bk = new Set(p.booked.map(t => t.id));
  S.tx = S.tx.filter(t => !rm.has(t.id)); S.tx.forEach(t => { if (bk.has(t.id)) t.pend = false; });
  S.tx.push(...p.add.map(t => ({ ...t, b })));
  S.batches.unshift({ id: b, at: new Date().toISOString(), from: p.from, to: p.to, n: p.add.length }); S.lastImport = localToday();
  save(); recompute(); UI.ref = bounds().hi;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
function resetDemo() { const o = S; S = defaults(); S.theme = o.theme; }

/* ===== analisi ===== */
const UI = { tab: 'home', per: 'w', ref: null, q: '', cat: '', type: 'all', lim: 80, stage: null, err: '', busy: false, sel: null };
function bounds() { if (!S.tx.length) return null; let lo = '9999', hi = '0'; for (const t of S.tx) { if (t.d < lo) lo = t.d; if (t.d > hi) hi = t.d; } return { lo, hi }; }
function range(per, ref) {
  if (per === 'w') { const f = addDays(ref, -((D(ref).getUTCDay() + 6) % 7)); return { from: f, to: addDays(f, 6) }; }
  if (per === 'm') { const ym = ref.slice(0, 7); return { from: ym + '-01', to: monthEnd(ym) }; }
  return { from: ref.slice(0, 4) + '-01-01', to: ref.slice(0, 4) + '-12-31' };
}
const shift = (per, ref, n) => per === 'w' ? addDays(ref, 7 * n) : per === 'm' ? addMonths(ref.slice(0, 7), n) + '-01' : (+ref.slice(0, 4) + n) + '-01-01';
const baseName = l => l.replace(/^(Addebito diretto · |Bonifico (da|a) |Bancomat Pay (da|a) )/, '').replace(/ · (stipendio|affitto)$/, '');
const isExp = c => c.g === 'need' || c.g === 'want' || c.g === 'un';
function analyze(from, to) {
  const o = { inc: 0, out: 0, save: 0, neu: 0, fix: 0, g: { need: 0, want: 0, un: 0 }, cat: new Map(), mer: new Map(), day: new Map(), exp: [], n: 0 };
  for (const t of S.tx) {
    if (t.d < from || t.d > to) continue; o.n++;
    const c = catOf(t);
    if (c.g === 'income') o.inc += t.a; else if (c.g === 'neutral') o.neu += t.a; else if (c.g === 'save') o.save -= t.a;
    else {
      const s = -t.a; o.out += s; o.g[c.g] += s; if (c.fix) o.fix += s;
      const e = o.cat.get(c.n) || { c, s: 0, n: 0 }; e.s += s; e.n++; o.cat.set(c.n, e);
      o.day.set(t.d, (o.day.get(t.d) || 0) + s);
      if (t.a < 0) {
        o.exp.push(t); const k = mkey(t.label), nm = baseName(t.label), m = o.mer.get(k) || { nm, s: 0, n: 0, c }; m.s += s; m.n++; if (nm.length < m.nm.length) m.nm = nm; o.mer.set(k, m);
      }
    }
  }
  return o;
}
/* periodo corrente + precedente, a parità di giorni se quello corrente è incompleto */
function current() {
  const b = bounds(), R = range(UI.per, UI.ref), P0 = range(UI.per, shift(UI.per, R.from, -1));
  const partial = b.hi >= R.from && b.hi < R.to, end = partial ? b.hi : R.to, days = diffD(R.from, end) + 1;
  const pe = partial ? addDays(P0.from, days - 1) : P0.to, P = { from: P0.from, to: pe < P0.to ? pe : P0.to };
  return { R, P, partial, end, days, A: analyze(R.from, R.to), B: P.from >= b.lo || (P.to >= b.lo && UI.per !== 'w') ? analyze(P.from, P.to) : null };
}
const perName = { w: 'settimana', m: 'mese', y: 'anno' };
function perLabel(R) {
  if (UI.per === 'y') return R.from.slice(0, 4);
  if (UI.per === 'm') return cap(fmtD(R.from, { month: 'long', year: 'numeric' }));
  return fds(R.from) + ' – ' + fds(R.to);
}
function monthlyIncome() {
  if (S.income > 0) return S.income;
  const by = {}; for (const t of S.tx) if (CAT.get(t.id) === 'Stipendio' && t.a > 0) by[t.d.slice(0, 7)] = (by[t.d.slice(0, 7)] || 0) + t.a;
  const v = Object.values(by); return v.length ? sum(v) / v.length : 0;
}
function balance() { return S.bal ? S.bal.base + sum(S.tx.filter(t => t.d >= S.bal.lo), t => t.a) : null; }
function recurring() {
  const g = new Map(), b = bounds(); if (!b) return [];
  for (const t of S.tx) {
    const c = catOf(t); if (t.a >= 0 || c.g === 'neutral' || t.man) continue;
    const k = mkey(t.label), e = g.get(k) || { nm: baseName(t.label), a: [], ds: [], dd: false, c, skip: false };
    e.a.push(-t.a); e.ds.push(t.d); if (/^addebito diretto/i.test(t.op)) e.dd = true;
    if (['Spesa alimentare', 'Ristoranti e bar', 'Trasporti', 'Contanti', 'Regali'].includes(c.n)) e.skip = true; g.set(k, e);
  }
  const out = [];
  for (const e of g.values()) {
    e.ds.sort(); const med = median(e.a), months = new Set(e.ds.map(d => d.slice(0, 7))).size, stable = e.a.every(a => Math.abs(a - med) <= Math.max(1, med * .1));
    if (!(months >= 2 && (e.dd || (stable && !e.skip && e.a.length <= months + 1))) && !(e.dd && months === 1)) continue;
    const gaps = e.ds.slice(1).map((d, i) => diffD(e.ds[i], d)).filter(x => x > 5), every = gaps.length ? Math.max(1, Math.round(median(gaps) / 30.4)) : 1, last = e.ds[e.ds.length - 1];
    const ym = addMonths(last.slice(0, 7), every), next = [ym + last.slice(7), monthEnd(ym)].sort()[0];
    if (diffD(next, b.hi) > 25) continue; /* non si ripete più */
    out.push({ nm: e.nm, amt: med, every, last, next, c: e.c });
  }
  return out.sort((a, b) => a.next < b.next ? -1 : 1);
}
/* fine mese = già speso + ritmo delle spese variabili + ricorrenti ancora attesi */
function forecast() {
  const b = bounds(); if (!b) return null;
  const ym = b.hi.slice(0, 7), end = monthEnd(ym), left = diffD(b.hi, end), A = analyze(ym + '-01', end);
  const rec = recurring(), recKeys = new Set(rec.map(r => mkey(r.nm))), f0 = addDays(b.hi, -59), from = f0 > b.lo ? f0 : b.lo, days = diffD(from, b.hi) + 1;
  const V = analyze(from, b.hi), vari = V.exp.filter(t => !recKeys.has(mkey(t.label)) && !catOf(t).fix);
  /* le singole spese molto alte non fanno ritmo */
  const lim = vari.length > 5 ? median(vari.map(t => -t.a)) * 12 : Infinity, rate = sum(vari.filter(t => -t.a <= lim), t => -t.a) / days;
  const due = rec.filter(r => r.next > b.hi && r.next <= end && isExp(r.c)), inc = Math.max(A.inc, monthlyIncome());
  return { ym, out: A.out, total: A.out + rate * left + sum(due, r => r.amt), left, rate, due, inc, A, enough: days >= 21 };
}
function unusual(list) {
  const by = {}; for (const t of S.tx) { const c = catOf(t); if (t.a < 0 && isExp(c) && !c.fix) (by[c.n] = by[c.n] || []).push(-t.a); }
  return list.filter(t => { const c = catOf(t), v = by[c.n]; return !c.fix && v && v.length >= 5 && -t.a >= 40 && -t.a > 3 * median(v); }).sort((a, b) => a.a - b.a).slice(0, 5);
}

/* ===== grafici ===== */
const tip = h => ` data-tip="${esc(h)}"`;
function donut(A) {
  const by = new Map(); let rest = 0; const restN = [];
  for (const e of A.cat.values()) { if (e.s <= 0.005) continue; if (e.c.slot) by.set(e.c.slot, e); else { rest += e.s; restN.push(e.c.n); } }
  const seg = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => ({ n: e.c.n, e: e.c.e, s: e.s, col: colorOf(e.c), cat: e.c.n }));
  if (rest > 0) seg.push({ n: restN.length > 1 ? 'Altro' : restN[0], e: '▪️', s: rest, col: 'var(--other)', cat: restN.length === 1 ? restN[0] : '', det: restN.join(', ') });
  const tot = sum(seg, x => x.s); if (!tot) return '';
  const cx = 110, r = 84, w = 30, C = 2 * Math.PI * r, gap = seg.length > 1 ? 2.5 : 0; let off = 0, h = '';
  for (const x of seg) {
    const len = x.s / tot * C, vis = Math.max(1, len - gap);
    h += `<circle class="seg" cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${x.col}" stroke-width="${w}" stroke-dasharray="${vis} ${C - vis}" stroke-dashoffset="${-off}" transform="rotate(-90 ${cx} ${cx})"${tip(`<b>${esc(x.n)}</b><br>${eur(x.s)} · ${Math.round(x.s / tot * 100)}%${x.det && x.n === 'Altro' ? '<br>' + esc(x.det) : ''}`)}/>`;
    const p = x.s / tot; if (p >= .08) { const a = (off + len / 2) / r - Math.PI / 2; h += `<text class="dl" x="${cx + r * Math.cos(a)}" y="${cx + r * Math.sin(a) + 5}" text-anchor="middle">${x.e}</text>`; }
    off += len;
  }
  return `<svg class="donut" viewBox="0 0 220 220" role="img" aria-label="Spese per categoria, totale ${eur0(tot)}">${h}<text class="dt" x="110" y="108" text-anchor="middle">${money0(tot)}</text><text class="ds" x="110" y="128" text-anchor="middle">spesi</text></svg>`;
}
function nice(max) { if (!(max > 0)) return 100; const m = Math.pow(10, Math.floor(Math.log10(max))); for (const k of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (k * m >= max) return k * m; return max; }
const bar = (x, y, w, h, c, o = 1) => { if (h <= 0) return ''; const r = Math.min(4, w / 2, h); return `<path d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" fill="${c}" opacity="${o}"/>`; };
function axis(mx, W, L, T, ph) { return [0, .5, 1].map(k => { const y = T + ph - k * ph; return `<line class="gl" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text class="ax" x="${L - 6}" y="${y + 4}" text-anchor="end">${S.hide ? '' : (k * mx).toLocaleString('it-IT', { maximumFractionDigits: 0 })}</text>`; }).join(''); }
function trendChart() {
  const b = bounds(), W = 340, H = 180, L = 40, T = 10, ph = H - T - 24, pw = W - L, items = [], per = UI.per === 'w' ? 'w' : 'm';
  if (UI.per === 'y') for (let i = 0; i < 12; i++) { const f = UI.ref.slice(0, 4) + '-' + String(i + 1).padStart(2, '0'); items.push({ from: f + '-01', to: monthEnd(f) }); }
  else for (let i = per === 'w' ? 7 : 5; i >= 0; i--) { const r = range(per, shift(per, range(per, UI.ref).from, -i)); if (r.to >= b.lo) items.push(r); }
  items.forEach(x => { const A = analyze(x.from, x.to); x.out = Math.max(0, A.out); x.inc = Math.max(0, A.inc); });
  const two = per === 'm', mx = nice(Math.max(...items.map(x => two ? Math.max(x.out, x.inc) : x.out))), slot = pw / items.length, Y = v => v / mx * ph; let h = axis(mx, W, L, T, ph);
  const avgOf = items.slice(0, -1).filter(x => x.from >= b.lo), avg = avgOf.length ? sum(avgOf, x => x.out) / avgOf.length : 0;
  items.forEach((x, i) => {
    const X = L + slot * i, bw = Math.min(two ? 16 : 26, slot * (two ? .36 : .62)), lab = two ? fmtD(x.from, { month: 'short' }) : fmtD(x.from, { day: 'numeric', month: 'numeric' }), cur = x.from <= UI.ref && x.to >= UI.ref;
    const t = `<b>${two ? cap(fmtD(x.from, { month: 'long', year: 'numeric' })) : fds(x.from) + ' – ' + fds(x.to)}</b><br>Uscite: ${eur(x.out)}<br>Entrate: ${eur(x.inc)}`;
    h += `<g${tip(t)}><rect x="${X}" y="${T}" width="${slot}" height="${ph + 24}" fill="transparent"/>` + (two ? bar(X + slot / 2 - bw - 1, T + ph - Y(x.inc), bw, Y(x.inc), 'var(--inc)') + bar(X + slot / 2 + 1, T + ph - Y(x.out), bw, Y(x.out), 'var(--exp)') : bar(X + (slot - bw) / 2, T + ph - Y(x.out), bw, Y(x.out), 'var(--exp)', cur ? 1 : .45)) + `<text class="ax${cur ? ' on' : ''}" x="${X + slot / 2}" y="${H - 6}" text-anchor="middle">${lab}</text></g>`;
  });
  if (!two && avg) h += `<line x1="${L}" x2="${W}" y1="${T + ph - Y(avg)}" y2="${T + ph - Y(avg)}" stroke="var(--t2)" stroke-width="1.5" stroke-dasharray="4 4"/>`;
  const leg = two ? '<div class="leg"><span><i style="background:var(--inc)"></i>Entrate</span><span><i style="background:var(--exp)"></i>Uscite</span></div>' : avg ? `<div class="leg"><span><i class="dash"></i>Media settimanale ${money0(avg)}</span></div>` : '';
  const tb = `<details><summary>Vedi i numeri</summary><table><tr><th>${two ? 'Mese' : 'Settimana dal'}</th><th>Entrate</th><th>Uscite</th></tr>${items.map(x => `<tr><td>${two ? fmtD(x.from, { month: 'short', year: '2-digit' }) : fds(x.from)}</td><td>${money0(x.inc)}</td><td>${money0(x.out)}</td></tr>`).join('')}</table></details>`;
  return `${leg}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Andamento">${h}</svg>${tb}`;
}
function cumChart(C) {
  const W = 340, H = 170, L = 40, T = 10, ph = H - T - 24, n = diffD(C.R.from, C.R.to) + 1, pr = range(UI.per, shift(UI.per, C.R.from, -1));
  const mk = (from, m) => { let a = 0; const A = analyze(from, addDays(from, m - 1)); return Array.from({ length: m }, (_, i) => a += A.day.get(addDays(from, i)) || 0); };
  const cur = mk(C.R.from, C.days), prev = C.B ? mk(pr.from, diffD(pr.from, pr.to) + 1) : null, mx = nice(Math.max(...cur, ...(prev || [0]), 1)), X = i => L + (W - L - 6) * i / Math.max(1, n - 1), Y = v => T + ph - Math.max(0, v) / mx * ph;
  const path = a => a.map((v, i) => (i ? 'L' : 'M') + X(Math.min(i, n - 1)).toFixed(1) + ',' + Y(v).toFixed(1)).join('');
  let h = axis(mx, W, L, T, ph);
  if (prev) h += `<path d="${path(prev)}" fill="none" stroke="var(--t3)" stroke-width="2" stroke-dasharray="5 4"/>`;
  h += `<path d="${path(cur)}L${X(cur.length - 1)},${T + ph}L${L},${T + ph}Z" fill="var(--exp)" opacity=".12"/><path d="${path(cur)}" fill="none" stroke="var(--exp)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${X(cur.length - 1)}" cy="${Y(cur[cur.length - 1])}" r="4.5" fill="var(--exp)" stroke="var(--card)" stroke-width="2"/>`;
  const step = (W - L) / n;
  for (let i = 0; i < n; i++) h += `<rect x="${X(i) - step / 2}" y="${T}" width="${step}" height="${ph}" fill="transparent"${tip(`<b>${fds(addDays(C.R.from, i))}</b><br>${i < cur.length ? 'Finora: ' + eur(cur[i]) : 'Non ancora importato'}${prev && prev[i] != null ? '<br>Periodo prima: ' + eur(prev[i]) : ''}`)}/>`;
  h += `<text class="ax" x="${L}" y="${H - 6}">${fds(C.R.from)}</text><text class="ax" x="${W}" y="${H - 6}" text-anchor="end">${fds(C.R.to)}</text>`;
  return `<div class="leg"><span><i style="background:var(--exp)"></i>Questo periodo</span>${prev ? '<span><i class="dash"></i>Periodo precedente</span>' : ''}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Spesa cumulata">${h}</svg>`;
}
function calendar() {
  const ym = UI.ref.slice(0, 7), n = +monthEnd(ym).slice(8), A = analyze(ym + '-01', monthEnd(ym)), lead = (D(ym + '-01').getUTCDay() + 6) % 7, vals = [...A.day.values()].filter(v => v > 0).sort((a, b) => a - b);
  const q = k => vals[Math.min(vals.length - 1, Math.floor(vals.length * k))] || 0, cuts = [q(.25), q(.5), q(.75), q(.92)];
  let h = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<b>${x}</b>`).join('') + '<i></i>'.repeat(lead);
  for (let d = 1; d <= n; d++) { const k = ym + '-' + String(d).padStart(2, '0'), v = A.day.get(k) || 0, l = v <= 0 ? 0 : 1 + cuts.filter(c => v > c).length; h += `<button class="h${Math.min(l, 5)}" data-act="day" data-d="${k}" aria-label="${fds(k)}: ${eur0(v)}">${d}</button>`; }
  return `<div class="cal">${h}</div><div class="leg end"><span>Poco</span><span class="ramp"><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i><i class="h5"></i></span><span>Molto</span></div>`;
}

/* ===== componenti ===== */
const money = n => S.hide ? '••••' : eur(n), money0 = n => S.hide ? '•••' : eur0(n);
const card = (t, body, sub, right) => `<section class="card"><header><div><h2>${t}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right || ''}</header>${body}</section>`;
function chg(cur, prev, goodUp) {
  if (prev == null || prev <= 0) return '';
  const p = Math.round((cur / prev - 1) * 100), good = p === 0 ? null : (p > 0) === !!goodUp;
  return `<span class="chg ${good == null ? '' : good ? 'ok' : 'ko'}">${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p) > 999 ? '>999' : Math.abs(p)}%</span>`;
}
function perBar(C) {
  const b = bounds();
  return `<div class="segm" role="group" aria-label="Periodo">${[['w', 'Settimana'], ['m', 'Mese'], ['y', 'Anno']].map(([k, l]) => `<button data-act="per" data-k="${k}" aria-pressed="${UI.per === k}">${l}</button>`).join('')}</div>
  <div class="nav2"><button data-act="mv" data-n="-1" aria-label="Precedente"${C.R.from <= b.lo ? ' disabled' : ''}>‹</button><strong>${perLabel(C.R)}</strong><button data-act="mv" data-n="1" aria-label="Successivo"${C.R.to >= b.hi ? ' disabled' : ''}>›</button></div>`;
}
function txRow(t) {
  const c = catOf(t);
  return `<button class="tx" data-act="tx" data-id="${esc(t.id)}"${UI.sel ? ` aria-pressed="${UI.sel.has(t.id)}"><span class="sl"></span>` : '>'}<span class="ic" style="--c:${colorOf(c)}">${c.e}</span><span class="tm"><b>${esc(baseName(t.label))}</b><small>${esc(t.note || (SUG.has(t.id) ? 'Forse: ' + SUG.get(t.id) : c.n))}${t.pend ? ' · in sospeso' : ''}${t.man ? ' · manuale' : ''}</small></span><span class="am ${t.a > 0 ? 'pos' : ''}">${S.hide ? '••••' : sgn(t.a)}</span></button>`;
}
function empty() {
  return `<section class="hero"><p>Benvenuto in Spese</p><h1>Dove vanno i tuoi soldi?</h1><p>Importa i movimenti da Intesa e scoprilo.</p></section>
  ${card('Inizia da qui', `<button class="btn big" data-act="tab" data-k="imp">📥 Importa da Intesa</button><button class="btn sec big" data-act="demo">✨ Prova con dati di esempio</button><p class="note">I movimenti restano solo su questo telefono.</p>`)}`;
}
function banners() {
  let h = '';
  if (!storageOK) h += '<div class="ban bad">⚠️ Salvataggio non disponibile: apri l’app dalla Home e non in navigazione privata.</div>';
  if (S.demo) return h + '<div class="ban">✨ Stai guardando <b>dati di esempio</b>. <button data-act="undemo">Esci</button></div>';
  const age = S.lastImport ? diffD(S.lastImport, localToday()) : 0;
  if (age >= 7) h += `<div class="ban">🗓️ Ultimo import ${age} giorni fa. <button data-act="tab" data-k="imp">Aggiorna</button></div>`;
  const un = S.tx.filter(t => catOf(t).g === 'un'); if (un.length) h += `<div class="ban">❓ ${plur(un.length, 'spesa', 'spese')} da classificare. <button data-act="gocat" data-c="${UNC}">Sistema</button></div>`;
  return h;
}

/* ===== sezioni ===== */
function vHome() {
  if (!S.tx.length) return empty();
  const C = current(), { A, B } = C, net = A.inc - A.out, bal = balance(), n = perName[UI.per];
  let h = banners() + perBar(C);
  h += `<section class="hero"><div class="ht"><p>Usciti ${UI.per === 'w' ? 'questa settimana' : UI.per === 'm' ? 'nel mese' : 'nell’anno'}</p><button data-act="hide" aria-label="Mostra o nascondi importi">${S.hide ? '🙈' : '👁️'}</button></div><h1>${money(A.out)}</h1>
   <p>${B && B.out > 0 && !S.hide ? `${chg(A.out, B.out)} rispetto a prima${C.partial ? ', a parità di giorni' : ''}` : money(A.out / C.days) + ' al giorno'}</p>
   <div class="h3"><div><small>Entrate</small><b>${money0(A.inc)}</b></div><div><small>${net >= 0 ? 'Risparmiati' : 'Differenza'}</small><b>${money0(net)}</b></div><div><small>${bal == null ? 'Al giorno' : 'Saldo conto'}</small><b>${money0(bal == null ? A.out / C.days : bal)}</b></div></div></section>`;
  if (!A.n) h += card('Nessun movimento', '<p class="note">In questo periodo non c’è niente. Usa le frecce per spostarti.</p>');
  const top = [...A.cat.values()].filter(e => e.s > 0).sort((a, b) => b.s - a.s);
  if (top.length) h += card('Dove spendi di più', donut(A) + catList(top.slice(0, 5), A.out, B), 'Tocca una fetta o una categoria', '<button class="lnk" data-act="tab" data-k="an">Tutte</button>');
  const ins = insights(C, top); if (ins.length) h += card('In breve', `<ul class="ins">${ins.map(([e, t]) => `<li><span>${e}</span><p>${t}</p></li>`).join('')}</ul>`);
  h += card('Andamento', trendChart(), UI.per === 'w' ? 'Uscite delle ultime settimane' : 'Entrate e uscite per mese');
  const last = S.tx.filter(t => t.d >= C.R.from && t.d <= C.R.to).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 5);
  if (last.length) h += card('Ultimi movimenti', last.map(txRow).join(''), '', '<button class="lnk" data-act="tab" data-k="tx">Tutti</button>');
  return h;
}
function catList(list, tot, B) {
  const mx = Math.max(...list.map(e => e.s), 1);
  return `<div class="cl">${list.map(e => `<button data-act="gocat" data-c="${esc(e.c.n)}"><span class="ic" style="--c:${colorOf(e.c)}">${e.c.e}</span><span class="cm"><span class="cr"><b>${esc(e.c.n)}</b><b>${money0(e.s)}</b></span><span class="tr"><i style="width:${Math.max(1.5, e.s / mx * 100)}%;background:${colorOf(e.c)}"></i></span><span class="cr sm"><span>${Math.round(e.s / Math.max(tot, .01) * 100)}% · ${plur(e.n, 'movimento', 'movimenti')}</span>${B && B.cat.get(e.c.n) ? chg(e.s, B.cat.get(e.c.n).s) : ''}</span></span></button>`).join('')}</div>`;
}
function insights(C, top) {
  const { A, B } = C, o = [];
  if (top[0] && A.out > 0) { const m = [...A.mer.values()].filter(x => x.c.n === top[0].c.n).sort((a, b) => b.s - a.s)[0]; o.push([top[0].c.e, `<b>${esc(top[0].c.n)}</b> pesa per il ${Math.round(top[0].s / A.out * 100)}% delle uscite${m ? `, soprattutto <b>${esc(m.nm)}</b> (${money0(m.s)})` : ''}.`]); }
  if (B) { const up = top.filter(e => !e.c.fix).map(e => ({ e, d: e.s - ((B.cat.get(e.c.n) || { s: 0 }).s) })).sort((a, b) => b.d - a.d)[0]; if (up && up.d >= 15) o.push(['📈', `Hai speso ${money0(up.d)} in più del periodo prima in <b>${esc(up.e.c.n)}</b>.`]); }
  const small = A.exp.filter(t => -t.a <= 10); if (small.length >= 4) o.push(['☕', `${small.length} piccole spese sotto i 10 € fanno <b>${money0(sum(small, t => -t.a))}</b>.`]);
  const f = forecast(); if (f && f.enough && f.left > 0 && UI.ref.slice(0, 7) === f.ym) o.push(['🔮', `A fine mese potresti arrivare a <b>${money0(f.total)}</b> di uscite.`]);
  return o;
}
function vAn() {
  if (!S.tx.length) return empty();
  const C = current(), { A, B } = C, top = [...A.cat.values()].filter(e => Math.abs(e.s) > .005).sort((a, b) => b.s - a.s);
  let h = perBar(C);
  if (!top.length) return h + card('Nessuna spesa', '<p class="note">In questo periodo non risultano uscite.</p>');
  h += card('Spese per categoria', donut(A) + catList(top, A.out, B), B ? 'Le percentuali con freccia confrontano il periodo precedente' : '');
  h += card('Ritmo di spesa', cumChart(C), 'Quanto hai speso giorno dopo giorno');
  const g = [['need', 'Necessità', 'var(--s1)'], ['want', 'Desideri', 'var(--s2)'], ['un', 'Da classificare', 'var(--other)']].map(x => [...x, Math.max(0, A.g[x[0]])]).filter(x => x[3] > 0), gt = sum(g, x => x[3]);
  if (gt) h += card('Necessità o desideri?', `<div class="stack">${g.map(x => `<i style="flex:${x[3]};background:${x[2]}"${tip(`<b>${x[1]}</b><br>${eur(x[3])}`)}></i>`).join('')}</div><div class="leg">${g.map(x => `<span><i style="background:${x[2]}"></i>${x[1]} ${money0(x[3])} (${Math.round(x[3] / gt * 100)}%)</span>`).join('')}</div><p class="note">Spese fisse (casa, utenze, abbonamenti…): ${money0(A.fix)}.</p>`);
  h += card('Calendario', calendar(), cap(fmtD(UI.ref.slice(0, 7) + '-01', { month: 'long', year: 'numeric' })) + ' · tocca un giorno');
  const mer = [...A.mer.values()].sort((a, b) => b.s - a.s).slice(0, 8), mm = mer[0] ? mer[0].s : 1;
  h += card('Negozi e servizi', `<div class="cl">${mer.map(m => `<button data-act="goq" data-q="${esc(m.nm)}"><span class="ic" style="--c:${colorOf(m.c)}">${m.c.e}</span><span class="cm"><span class="cr"><b>${esc(m.nm)}</b><b>${money0(m.s)}</b></span><span class="tr"><i style="width:${m.s / mm * 100}%;background:var(--exp)"></i></span><span class="cr sm"><span>${plur(m.n, 'volta', 'volte')} · media ${money(m.s / m.n)}</span></span></span></button>`).join('')}</div>`, 'Chi riceve di più da te');
  const u = unusual(A.exp); if (u.length) h += card('Spese insolite', u.map(txRow).join(''), 'Molto più alte del solito per la loro categoria');
  return h;
}
function filtered() {
  const q = UI.q.toLowerCase().trim();
  return S.tx.filter(t => { const c = catOf(t); return (!UI.cat || c.n === UI.cat) && (!UI.day || t.d === UI.day) && (UI.type === 'all' || (UI.type === 'out' ? t.a < 0 : UI.type === 'in' ? t.a > 0 : t.pend)) && (!q || (t.label + ' ' + t.op + ' ' + (t.note || '') + ' ' + c.n).toLowerCase().includes(q) || eur(Math.abs(t.a)).includes(q)); }).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
}
function txList() {
  const L = filtered(), out = sum(L.filter(t => t.a < 0), t => -t.a), inc = sum(L.filter(t => t.a > 0), t => t.a); let h = `<p class="note">${plur(L.length, 'movimento', 'movimenti')} · uscite ${money0(out)} · entrate ${money0(inc)}</p>`, d = ''; 
  if (L.length) h += `<div class="selh">${UI.sel ? `<button class="mini" data-act="selall">${L.every(t => UI.sel.has(t.id)) ? 'Deseleziona tutti' : `Seleziona tutti (${L.length})`}</button><button class="mini" data-act="seloff">Fine</button>` : '<button class="mini" data-act="selon">☑️ Seleziona più movimenti</button>'}</div>`;
  const ns = L.filter(t => SUG.has(t.id)).length; if (ns && UI.cat === UNC && !UI.sel) h += `<button class="btn sec big" data-act="acc">✨ Accetta ${plur(ns, 'suggerimento', 'suggerimenti')}</button><p class="note">Vengono dalle tue scelte passate. Dove non ti convincono, tocca il movimento e correggi prima.</p>`;
  for (const t of L.slice(0, UI.lim)) { if (t.d !== d) { d = t.d; h += `<h3 class="dh">${cap(fmtD(d, { weekday: 'long', day: 'numeric', month: 'long', year: d.slice(0, 4) === localToday().slice(0, 4) ? undefined : 'numeric' }))}</h3>`; } h += txRow(t); }
  if (L.length > UI.lim) h += '<button class="btn sec big" data-act="more">Mostra altri</button>';
  return h;
}
/* selezione multipla: UI.sel = insieme degli id scelti, null se spenta */
const selTx = () => S.tx.filter(t => UI.sel.has(t.id));
function selBar() { const L = selTx(); return `<span>${L.length ? `<b>${plur(L.length, 'scelto', 'scelti')}</b><small>${S.hide ? '••••' : sgn(sum(L, t => t.a))}</small>` : 'Tocca i movimenti da scegliere'}</span><button class="btn" data-act="selcat"${L.length ? '' : ' disabled'}>Categoria</button>`; }
function vTx() {
  if (!S.tx.length) return empty();
  return `<div class="flt"><input type="search" id="q" placeholder="Cerca negozio, nota o importo" value="${esc(UI.q)}" aria-label="Cerca"><div class="two"><select id="fc" aria-label="Categoria"><option value="">Tutte le categorie</option>${S.cats.map(c => `<option value="${esc(c.n)}"${c.n === UI.cat ? ' selected' : ''}>${c.e} ${esc(c.n)}</option>`).join('')}</select><select id="ft" aria-label="Tipo">${[['all', 'Tutti'], ['out', 'Uscite'], ['in', 'Entrate'], ['pend', 'In sospeso']].map(([k, l]) => `<option value="${k}"${k === UI.type ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
  ${UI.q || UI.cat || UI.day || UI.type !== 'all' ? `<button class="lnk" data-act="clr">✕ Togli filtri${UI.day ? ' (' + fds(UI.day) + ')' : ''}</button>` : ''}</div>
  <section class="card" id="list">${txList()}</section><button class="btn sec big" data-act="addtx">＋ Aggiungi spesa in contanti</button>${UI.sel ? `<div id="selbar">${selBar()}</div>` : ''}`;
}
function vPlan() {
  if (!S.tx.length) return empty();
  const f = forecast(), A = f.A, mName = cap(fmtD(f.ym + '-01', { month: 'long' })); let h = '';
  const st = (v, b) => v > b ? ['ko', '✕ Superato'] : v > .85 * b ? ['wa', '! Quasi finito'] : ['ok', '✓ Ok'];
  h += `<section class="hero"><p>Previsione di fine ${mName.toLowerCase()}</p><h1>${f.enough ? money0(f.total) : '—'}</h1><p>${f.enough ? `Già usciti ${money0(f.out)}, mancano ${plur(f.left, 'giorno', 'giorni')}` : 'Servono almeno 3 settimane di movimenti'}</p>${f.enough && f.inc > 0 ? `<div class="h3"><div><small>Entrate previste</small><b>${money0(f.inc)}</b></div><div><small>Ti restano</small><b>${money0(f.inc - f.total)}</b></div><div><small>Ritmo al giorno</small><b>${money0(f.rate)}</b></div></div>` : ''}</section>`;
  const bl = S.cats.filter(c => S.budgets[c.n] > 0 && isExp(c)), left = +monthEnd(f.ym).slice(8) - +bounds().hi.slice(8);
  h += card('Budget di ' + mName.toLowerCase(), bl.length ? bl.map(c => { const v = Math.max(0, (A.cat.get(c.n) || { s: 0 }).s), b = S.budgets[c.n], s = st(v, b); return `<div class="bud"><div class="cr"><b>${c.e} ${esc(c.n)}</b><span class="stt ${s[0]}">${s[1]}</span></div><span class="tr"><i class="${s[0]}" style="width:${Math.min(100, v / b * 100)}%"></i></span><div class="cr sm"><span>${money0(v)} di ${money0(b)}</span><span>${v <= b ? 'restano ' + money0(b - v) + (left > 0 ? ' · ' + money0((b - v) / left) + '/giorno' : '') : 'oltre di ' + money0(v - b)}</span></div></div>`; }).join('') : '<p class="note">Dai un limite mensile alle categorie che vuoi tenere sotto controllo.</p>', '', '<button class="lnk" data-act="bud">Modifica</button>');
  const inc = monthlyIncome();
  if (inc > 0) { const fr = +bounds().hi.slice(8) / +monthEnd(f.ym).slice(8), rows = [['Necessità', A.g.need, S.pct[0], 0], ['Desideri', A.g.want, S.pct[1], 0], ['Risparmio', inc - A.out, S.pct[2], 1]];
    h += card('Regola ' + S.pct.join('/'), rows.map(([n, v, p, up]) => { const t = inc * p / 100, ok = up ? v >= t : v <= t; return `<div class="bud"><div class="cr"><b>${n}</b><span class="stt ${ok ? 'ok' : 'ko'}">${ok ? '✓ ' : '✕ '}${Math.round(v / inc * 100)}% su ${p}%</span></div><span class="tr"><i class="${ok ? 'ok' : 'ko'}" style="width:${Math.max(0, Math.min(100, v / t * 100))}%"></i></span><div class="cr sm"><span>${money0(v)}</span><span>${up ? 'obiettivo' : 'massimo'} ${money0(t)}</span></div></div>`; }).join('') + (fr < 1 ? '<p class="note">Il mese non è finito: il risparmio scenderà con le prossime spese.</p>' : ''), 'Su un reddito mensile di ' + money0(inc)); }
  const rec = recurring(), rm = sum(rec, r => r.amt / r.every);
  h += card('Spese ricorrenti', rec.length ? rec.map(r => `<div class="tx"><span class="ic" style="--c:${colorOf(r.c)}">${r.c.e}</span><span class="tm"><b>${esc(r.nm)}</b><small>${r.next > bounds().hi ? 'attesa verso il ' + fds(r.next) : 'attesa dal ' + fds(r.next)}${r.every > 1 ? ' · ogni ' + r.every + ' mesi' : ''}</small></span><span class="am">${money(r.amt)}</span></div>`).join('') : '<p class="note">Compaiono da sole quando un pagamento si ripete in mesi diversi.</p>', rec.length ? `Circa ${money0(rm)} al mese, ${money0(rm * 12)} l’anno` : '');
  h += card('Obiettivi di risparmio', S.goals.map(g => { const p = Math.min(1, g.s / g.t), m = g.d ? Math.max(1, Math.ceil(diffD(localToday(), g.d) / 30.4)) : 0, r = 26, L = 2 * Math.PI * r; return `<div class="goal"><svg viewBox="0 0 64 64" width="64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--track)" stroke-width="8"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--inc)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${p * L} ${L}" transform="rotate(-90 32 32)"/><text class="ax on" x="32" y="36" text-anchor="middle">${Math.round(p * 100)}%</text></svg><div class="tm"><b>${esc(g.n)}</b><small>${money0(g.s)} di ${money0(g.t)}${p < 1 && g.d ? ` · ${money0((g.t - g.s) / m)}/mese entro il ${fdl(g.d)}` : p >= 1 ? ' · raggiunto 🎉' : ''}</small></div><button class="mini" data-act="goaladd" data-id="${g.id}">Versa</button><button class="mini" data-act="goal" data-id="${g.id}" aria-label="Modifica">✎</button></div>`; }).join('') || '<p class="note">Vacanza, auto, fondo di emergenza: segna quanto vuoi mettere da parte.</p>', '', '<button class="lnk" data-act="goal">Nuovo</button>');
  return h;
}
function vImp() {
  const st = UI.stage; let h = '';
  if (UI.err) h += `<div class="ban bad" role="alert">⚠️ ${esc(UI.err)}</div>`;
  if (UI.busy) h += '<div class="ban">Leggo i movimenti…</div>';
  if (st) { const p = st.plan, n = p.add.length + p.removed.length + p.booked.length;
    return h + card(p.add.length ? `${plur(p.add.length, 'movimento nuovo', 'movimenti nuovi')}` : 'Niente di nuovo', `<ul class="chk"><li>Dal ${fdl(p.from)} al ${fdl(p.to)}: ${p.total} letti</li><li>${p.dup} già presenti, saltati</li>${p.removed.length + p.booked.length ? `<li>${p.removed.length + p.booked.length} in sospeso aggiornati</li>` : ''}${st.skipped ? `<li>${st.skipped} righe senza data o importo, ignorate</li>` : ''}</ul>${p.add.slice(0, 4).map(t => `<div class="tx"><span class="tm"><b>${esc(baseName(t.label))}</b><small>${fds(t.d)}</small></span><span class="am ${t.a > 0 ? 'pos' : ''}">${sgn(t.a)}</span></div>`).join('')}<button class="btn big" data-act="commit"${n ? '' : ' disabled'}>Aggiungi</button><button class="btn sec big" data-act="unstage">Annulla</button>`); }
  h += card('Importa da Intesa', `<ol class="steps"><li>App Intesa: <b>Tutti i movimenti → Esporta Excel</b></li><li>In Condividi tocca <b>Invia a Spese</b></li><li>Torna qui e tocca il pulsante</li></ol><button class="btn big" data-act="clip">📋 Importa dagli appunti</button><p class="note">Se compare “Incolla”, toccalo. I doppioni vengono scartati: puoi esportare anche un periodo più lungo.</p>`);
  h += card('Altri modi', `<label class="btn sec big">📄 Scegli il file Excel<input type="file" id="file" hidden></label><details><summary>Incolla a mano</summary><textarea id="paste" placeholder="Tieni premuto e scegli Incolla"></textarea></details><details><summary>Come creare il comando “Invia a Spese”</summary>${shortcutHelp()}</details>`);
  if (S.batches.length) h += card('Import fatti', S.batches.slice(0, 12).map(b => `<div class="tx"><span class="tm"><b>${plur(b.n, 'movimento', 'movimenti')}</b><small>${fds(b.from)} – ${fds(b.to)} · importati il ${new Date(b.at).toLocaleDateString('it-IT')}</small></span><button class="mini" data-act="unb" data-id="${b.id}">Annulla</button></div>`).join(''));
  return h;
}
const shortcutHelp = () => `<ol class="steps"><li>Apri <b>Comandi Rapidi</b> e tocca <b>＋</b></li><li>Chiamalo <b>Invia a Spese</b></li><li>Nei dettagli (ⓘ) attiva <b>Mostra nel foglio di condivisione</b></li><li>Come tipo di elemento ricevuto lascia solo <b>File</b></li><li>Aggiungi l’azione <b>Codifica Base64</b> applicata a <b>Input del comando rapido</b></li><li>Aggiungi l’azione <b>Copia negli appunti</b></li></ol><p class="note">I nomi possono cambiare un po’ secondo la versione di iOS. Il file non viene salvato.</p>`;
function vSet() {
  const bal = balance();
  return card('Conto', `<label class="fl">Saldo attuale del conto (€)<input inputmode="decimal" id="sbal" value="${bal == null ? '' : bal.toFixed(2).replace('.', ',')}" placeholder="Facoltativo"></label><label class="fl">Reddito netto mensile (€)<input inputmode="decimal" id="sinc" value="${S.income || ''}" placeholder="${monthlyIncome() ? Math.round(monthlyIncome()) + ' rilevato dagli stipendi' : 'es. 1800'}"></label><div class="two3">${['Necessità %', 'Desideri %', 'Risparmio %'].map((l, i) => `<label class="fl">${l}<input inputmode="numeric" data-pct="${i}" value="${S.pct[i]}"></label>`).join('')}</div><p class="note">Il saldo si aggiorna da solo con gli import successivi.</p>`)
    + card('Backup', `<p class="note">I dati sono solo su questo telefono: se elimini l’app li perdi. ${S.lastBackup ? 'Ultimo backup: ' + fdl(S.lastBackup) + '.' : 'Non hai ancora fatto un backup.'}</p><button class="btn big" data-act="backup"${S.tx.length && !S.demo ? '' : ' disabled'}>⬆️ Salva backup</button><label class="btn sec big">⬇️ Ripristina backup<input type="file" id="restore" hidden></label><button class="btn sec big" data-act="csv"${S.tx.length ? '' : ' disabled'}>Esporta CSV</button>`, 'Accetta anche il backup di Bilancio spese')
    + card('Categorie', S.cats.map((c, i) => `<div class="crow"><span>${c.e}</span><b>${esc(c.n)}</b>${c.lock ? `<small>${GROUPS[c.g]}</small>` : `<select data-cg="${i}" aria-label="Gruppo di ${esc(c.n)}">${['need', 'want', 'save', 'income', 'neutral'].map(g => `<option value="${g}"${g === c.g ? ' selected' : ''}>${GROUPS[g]}</option>`).join('')}</select>`}</div>`).join('') + '<button class="btn sec big" data-act="newcat">＋ Nuova categoria</button>', '“Escluso dai totali” non conta nelle spese')
    + card('Le tue regole', (S.rules.length ? '' : '<p class="note">Ancora nessuna.</p>') + S.rules.map((r, i) => `<div class="crow"><span class="rt">${esc(r.t.split('|').slice(0, 4).join(', '))}${r.t.split('|').length > 4 ? '…' : ''}<small>→ ${esc(r.c)}</small></span><button class="mini" data-act="delrule" data-i="${i}" aria-label="Elimina regola">✕</button></div>`).join('') + `<details><summary>Negozi già riconosciuti dall’app</summary>${BASE.map(r => `<div class="crow"><span class="rt">${esc(r.c)}<small>${esc(r.t.replace(/\*/g, '').split('|').join(', '))}</small></span><button class="mini" data-act="offrule" data-k="${r.k}" aria-pressed="${!S.off.includes(r.k)}">${S.off.includes(r.k) ? 'Spenta' : 'Attiva'}</button></div>`).join('')}</details>`, 'Hanno la precedenza. Ne crei di nuove cambiando categoria a un movimento')
    + card('Aspetto e dati', `<label class="fl">Tema<select id="theme">${[['auto', 'Come il telefono'], ['light', 'Chiaro'], ['dark', 'Scuro']].map(([k, l]) => `<option value="${k}"${S.theme === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn dng big" data-act="wipe">Cancella tutti i dati</button><p class="note">IBAN e numeri di carta vengono scartati durante l’import. L’app non invia dati a nessuno.<br>Versione ${VER}</p>`);
}

/* ===== render ===== */
const TABS = [['home', '🏠', 'Home'], ['an', '📊', 'Analisi'], ['imp', '＋', 'Importa'], ['tx', '🧾', 'Movimenti'], ['plan', '🎯', 'Piano']];
const TITLES = { home: 'Spese', an: 'Analisi', imp: 'Importa', tx: 'Movimenti', plan: 'Piano', set: 'Impostazioni' };
function render(top) {
  const b = bounds(); if (b && (!UI.ref || UI.ref > range(UI.per, b.hi).to)) UI.ref = b.hi;
  if (S.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.theme;
  $('#title').textContent = TITLES[UI.tab];
  $('#tabs').innerHTML = TABS.map(([k, e, l]) => `<button data-act="tab" data-k="${k}" class="${k === 'imp' ? 'plus' : ''}"${UI.tab === k ? ' aria-current="page"' : ''}><span>${e}</span>${l}</button>`).join('');
  $('#main').innerHTML = { home: vHome, an: vAn, imp: vImp, tx: vTx, plan: vPlan, set: vSet }[UI.tab]();
  hideTip(); if (top) scrollTo(0, 0);
}
let tT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 3200); }
function showTip(h, x, y) { if (S.hide) h = h.replace(/[−-]?[\d.]+(,\d+)?\s?€/g, '•••'); const t = $('#tip'); t.innerHTML = h; t.style.display = 'block'; const w = t.offsetWidth, hh = t.offsetHeight; t.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; t.style.top = Math.max(8, y - hh - 16) + 'px'; }
function hideTip() { $('#tip').style.display = 'none'; }
let sheetOK = null;
function sheet(title, body, ok, okLabel = 'Salva') { sheetOK = ok; $('#sheet').innerHTML = `<form method="dialog"><header><h2>${title}</h2><button type="button" class="x" data-act="close" aria-label="Chiudi">✕</button></header>${body}${ok ? `<button class="btn big" type="submit">${okLabel}</button>` : ''}</form>`; $('#sheet').showModal(); }
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
async function stage(get) {
  UI.err = ''; UI.stage = null; UI.busy = true; UI.tab = 'imp'; render(true);
  try { const r = await get(); UI.stage = { plan: planImport(r.txs), skipped: r.skipped }; } catch (e) { UI.err = e.message || 'Non riesco a leggere i dati.'; }
  UI.busy = false; render(true);
}
async function shareFile(name, text, type) {
  const f = new File([text], name, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return true;
}
function editTx(t) {
  const c = CAT.get(t.id), key = shopKey(t.label), pre = SUG.get(t.id) || c;
  sheet(esc(baseName(t.label)), `<p class="bigam ${t.a > 0 ? 'pos' : ''}">${sgn(t.a)}</p><p class="note">${cap(fmtD(t.d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}<br>${esc(t.op)}<br>${SUG.has(t.id) ? '✨ Suggerita dalle tue scelte passate: <b>' + esc(pre) + '</b>' : 'Perché qui: ' + esc(whyText(t))}</p>
   <div class="pick">${S.cats.map(x => `<label><input type="radio" name="cat" value="${esc(x.n)}"${x.n === pre ? ' checked' : ''}><span>${x.e}<small>${esc(x.n)}</small></span></label>`).join('')}</div>
   ${key ? `<label class="ck"><input type="checkbox" id="all" data-solo${SOLO.has(pre) ? '' : ' checked'}> Usa questa categoria per tutti i movimenti “${esc(key)}”</label>` : ''}<label class="fl">Nota<input id="note" value="${esc(t.note || '')}" maxlength="80"></label>${t.man ? '<button type="button" class="btn dng big" data-act="deltx">Elimina movimento</button>' : ''}`, () => {
    const r = document.querySelector('input[name=cat]:checked'), n = r ? r.value : c; t.note = val('note');
    if (n !== c) { delete t.fr; const all = document.getElementById('all'); if (all && all.checked) { S.rules = S.rules.filter(x => x.t !== key); S.rules.unshift({ t: key, c: n }); S.tx.forEach(x => { if (shopKey(x.label) === key && !SOLO.has(x.cat)) { delete x.cat; delete x.fr; } }); } recompute(); if (CAT.get(t.id) !== n) t.cat = n; }
    save(); recompute(); toast('Salvato');
  }); $('#sheet').dataset.id = t.id;
}
function goalSheet(g) {
  sheet(g ? 'Modifica obiettivo' : 'Nuovo obiettivo', `<label class="fl">Nome<input id="gn" required maxlength="40" value="${g ? esc(g.n) : ''}" placeholder="es. Vacanza"></label><label class="fl">Quanto ti serve (€)<input id="gt" inputmode="decimal" required value="${g ? g.t : ''}"></label><label class="fl">Già da parte (€)<input id="gs" inputmode="decimal" value="${g ? g.s : ''}"></label><label class="fl">Entro il (facoltativo)<input id="gd" type="date" value="${g && g.d || ''}"></label>${g ? `<button type="button" class="btn dng big" data-act="goaldel" data-id="${g.id}">Elimina</button>` : ''}`, () => {
    const t = parseAmount(val('gt')); if (!val('gn') || !(t > 0)) return toast('Servono nome e importo'); const o = { id: g ? g.id : uid(), n: val('gn'), t, s: Math.max(0, parseAmount(val('gs')) || 0), d: val('gd') };
    if (g) Object.assign(g, o); else S.goals.push(o); save();
  });
}

/* ===== azioni ===== */
const ACT = {
  tab(a) { UI.tab = a.dataset.k; UI.err = ''; UI.sel = null; if (UI.tab !== 'imp') UI.stage = null; render(true); },
  per(a) { UI.per = a.dataset.k; const h = bounds().hi; if (UI.ref > h) UI.ref = h; render(); },
  mv(a) { const h = bounds().hi, n = +a.dataset.n; let r = shift(UI.per, range(UI.per, UI.ref).from, n); if (range(UI.per, r).to >= h) r = h; UI.ref = r; render(); },
  hide() { S.hide = !S.hide; save(); render(); },
  gocat(a) { Object.assign(UI, { sel: null, tab: 'tx', cat: a.dataset.c, q: '', type: 'all', day: '', lim: 80 }); render(true); },
  goq(a) { Object.assign(UI, { sel: null, tab: 'tx', cat: '', q: a.dataset.q, type: 'all', day: '', lim: 80 }); render(true); },
  day(a) { Object.assign(UI, { sel: null, tab: 'tx', cat: '', q: '', type: 'all', day: a.dataset.d, lim: 80 }); render(true); },
  clr() { Object.assign(UI, { cat: '', q: '', type: 'all', day: '' }); render(); },
  more() { UI.lim += 150; $('#list').innerHTML = txList(); },
  tx(a) {
    const id = a.dataset.id, t = S.tx.find(x => x.id === id); if (!t) return; if (!UI.sel) return editTx(t);
    if (!UI.sel.delete(id)) UI.sel.add(id); a.setAttribute('aria-pressed', UI.sel.has(id)); $('#selbar').innerHTML = selBar();
    const b = document.querySelector('[data-act=selall]'), L = filtered(); if (b) b.textContent = L.every(x => UI.sel.has(x.id)) ? 'Deseleziona tutti' : `Seleziona tutti (${L.length})`;
  },
  selon() { UI.sel = new Set(); render(); },
  seloff() { UI.sel = null; render(); },
  selall() { const L = filtered(), all = L.every(t => UI.sel.has(t.id)); L.forEach(t => all ? UI.sel.delete(t.id) : UI.sel.add(t.id)); render(); },
  selcat() {
    const L = selTx(), keys = [...new Set(L.map(t => shopKey(t.label)).filter(Boolean))];
    if (!L.length) return;
    sheet(plur(L.length, 'movimento scelto', 'movimenti scelti'), `<div class="pick">${S.cats.map(x => `<label><input type="radio" name="cat" required value="${esc(x.n)}"><span>${x.e}<small>${esc(x.n)}</small></span></label>`).join('')}</div>
     ${keys.length ? `<label class="ck"><input type="checkbox" id="all"> Ricorda per ${keys.length === 1 ? `“${esc(keys[0])}”` : `questi ${keys.length} negozi`}: vale anche per gli altri loro movimenti e per i prossimi import</label>` : ''}<label class="fl">Nota per tutti (facoltativa)<input id="note" maxlength="80" placeholder="es. Londra"></label>`, () => {
      const r = document.querySelector('input[name=cat]:checked'), all = document.getElementById('all'), note = val('note'); if (!r) return; const n = r.value;
      if (all && all.checked) { S.rules = S.rules.filter(x => !keys.includes(x.t)); keys.forEach(k => S.rules.unshift({ t: k, c: n })); }
      L.forEach(t => { t.cat = n; delete t.fr; if (note) t.note = note; });
      save(); recompute(); UI.sel = filtered().length ? new Set() : null; toast(plur(L.length, 'movimento', 'movimenti') + ' in ' + n);
    }, 'Assegna');
  },
  deltx() { if (!confirm('Eliminare questo movimento?')) return; const id = $('#sheet').dataset.id, x = S.tx.find(t => t.id === id); if (x && S.bal && x.d >= S.bal.lo) S.bal.base += x.a; S.tx =S.tx.filter(t => t.id !== id); save(); recompute(); $('#sheet').close(); render(); },
  addtx() {
    sheet('Aggiungi movimento', `<div class="two"><label class="fl">Tipo<select id="ns"><option value="-1">Uscita</option><option value="1">Entrata</option></select></label><label class="fl">Importo (€)<input id="na" inputmode="decimal" required></label></div><label class="fl">Descrizione<input id="nl" required maxlength="60"></label><label class="fl">Data<input id="nd" type="date" value="${localToday()}" required></label><label class="fl">Categoria<select id="nc">${S.cats.map(c => `<option value="${esc(c.n)}">${c.e} ${esc(c.n)}</option>`).join('')}</select></label><p class="note">Se hai già importato il prelievo, mettilo in “Escluso dai totali” per non contare due volte i contanti.</p>`, () => {
      const v = parseAmount(val('na')); if (!(v > 0) || !val('nl') || !val('nd')) return toast('Servono importo, descrizione e data');
      const c = val('nc'); S.tx.push({ id: 'man' + uid(), d: val('nd'), op: 'Inserito a mano', label: val('nl'), a: Math.round(v * 100) / 100 * +val('ns'), intesa: '', pend: false, man: true, cat: c });
      if (S.bal) S.bal.base -= S.tx[S.tx.length - 1].d >= S.bal.lo ? S.tx[S.tx.length - 1].a : 0; /* i contanti non toccano il saldo del conto */
      save(); recompute();
    }, 'Aggiungi');
  },
  async clip() {
    let t; try { t = await navigator.clipboard.readText(); } catch (e) { UI.err = 'Non ho potuto leggere gli appunti. Tocca “Incolla” quando compare, oppure usa “Incolla a mano” qui sotto.'; return render(); }
    stage(() => fromText(t));
  },
  commit() { const n = UI.stage.plan.add.length; commitImport(UI.stage); UI.stage = null; UI.tab = 'home'; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(' ').catch(() => {}); render(true); toast(plur(n, 'movimento aggiunto', 'movimenti aggiunti')); },
  unstage() { UI.stage = null; render(true); },
  unb(a) { if (!confirm('Togliere i movimenti aggiunti con questo import?')) return; S.tx = S.tx.filter(t => t.b !== a.dataset.id); S.batches = S.batches.filter(b => b.id !== a.dataset.id); save(); recompute(); render(); },
  bud() {
    const h = bounds().hi, m = [1, 2, 3].map(k => addMonths(h.slice(0, 7), -k)).filter(x => x + '-01' >= bounds().lo).map(x => analyze(x + '-01', monthEnd(x))), L = S.cats.filter(isExp).filter(c => c.g !== 'un');
    sheet('Budget mensili', `<p class="note">Lascia vuoto dove non vuoi un limite.${m.length ? ' In grigio la tua media mensile.' : ''}</p>${L.map((c, i) => `<label class="crow"><span>${c.e}</span><b>${esc(c.n)}</b><input inputmode="decimal" id="b${i}" value="${S.budgets[c.n] || ''}" placeholder="${m.length ? Math.round(Math.max(0, sum(m, A => (A.cat.get(c.n) || { s: 0 }).s) / m.length)) : ''}"></label>`).join('')}`, () => { L.forEach((c, i) => { const v = parseAmount(val('b' + i)); if (v > 0) S.budgets[c.n] = v; else delete S.budgets[c.n]; }); save(); });
  },
  goal(a) { goalSheet(S.goals.find(g => g.id === a.dataset.id)); },
  goaldel(a) { if (!confirm('Eliminare questo obiettivo?')) return; S.goals = S.goals.filter(g => g.id !== a.dataset.id); save(); $('#sheet').close(); render(); },
  goaladd(a) { const g = S.goals.find(x => x.id === a.dataset.id); sheet('Versa in ' + esc(g.n), '<label class="fl">Importo (€)<input id="gv" inputmode="decimal" required></label><p class="note">Aggiorna solo il conteggio qui: non sposta soldi.</p>', () => { const v = parseAmount(val('gv')); if (!isFinite(v)) return toast('Importo non valido'); g.s = Math.max(0, g.s + v); save(); }, 'Aggiungi'); },
  newcat() {
    sheet('Nuova categoria', `<div class="two"><label class="fl">Emoji<input id="ce" maxlength="4" value="🏷️"></label><label class="fl">Gruppo<select id="cg">${['need', 'want', 'save', 'income', 'neutral'].map(g => `<option value="${g}">${GROUPS[g]}</option>`).join('')}</select></label></div><label class="fl">Nome<input id="cn" required maxlength="30"></label>`, () => {
      const n = val('cn'); if (!n || S.cats.some(c => c.n.toLowerCase() === n.toLowerCase())) return toast('Nome vuoto o già usato'); S.cats.splice(S.cats.findIndex(c => c.n === UNC), 0, { n, e: val('ce') || '🏷️', g: val('cg'), slot: 0, fix: false, lock: false }); save(); recompute();
    });
  },
  acc() { const L = filtered().filter(t => SUG.has(t.id)); L.forEach(t => { t.cat = SUG.get(t.id); }); save(); recompute(); render(); toast(plur(L.length, 'movimento classificato', 'movimenti classificati')); },
  offrule(a) { const k = a.dataset.k; S.off = S.off.includes(k) ? S.off.filter(x => x !== k) : [...S.off, k]; save(); recompute(); render(); },
  delrule(a) { S.rules.splice(+a.dataset.i, 1); save(); recompute(); render(); },
  async backup() { if (await shareFile('spese-backup-' + localToday() + '.json', JSON.stringify(S), 'application/json')) { S.lastBackup = localToday(); save(); render(); } },
  csv() { const q = s => '"' + String(s).replace(/^([=+@-])/, "'$1").replace(/"/g, '""') + '"'; shareFile('movimenti-' + localToday() + '.csv', '\uFEFFData;Descrizione;Categoria;Nota;Importo\n' + [...S.tx].sort((a, b) => a.d < b.d ? 1 : -1).map(t => [t.d.split('-').reverse().join('/'), q(t.label), q(CAT.get(t.id)), q(t.note || ''), String(t.a).replace('.', ',')].join(';')).join('\n'), 'text/csv'); },
  wipe() { if (!confirm('Cancellare tutti i movimenti, i budget e gli obiettivi? Non si può annullare.')) return; const th = S.theme; S = defaults(); S.theme = th; UI.ref = null; save(); recompute(); UI.tab = 'home'; render(true); },
  demo() { makeDemo(); render(true); },
  undemo() { resetDemo(); UI.ref = null; save(); recompute(); UI.tab = 'home'; render(true); },
  close() { $('#sheet').close(); }
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'), t = e.target.closest('[data-tip]');
  if (t) showTip(t.dataset.tip, e.clientX, e.clientY); else hideTip();
  if (a && !a.disabled) ACT[a.dataset.act](a);
});
document.addEventListener('mousemove', e => { if (!matchMedia('(hover:hover)').matches) return; const t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t.dataset.tip, e.clientX, e.clientY); else hideTip(); });
document.addEventListener('scroll', () => hideTip(), { passive: true });
document.addEventListener('submit', e => { if (sheetOK) { sheetOK(); sheetOK = null; render(); } });
document.addEventListener('input', e => { if (e.target.id === 'q') { UI.q = e.target.value; UI.lim = 80; $('#list').innerHTML = txList(); } });
document.addEventListener('paste', e => {
  if (UI.tab !== 'imp') return; const f = e.clipboardData && e.clipboardData.files[0], t = e.clipboardData && e.clipboardData.getData('text/plain');
  if (f) { e.preventDefault(); stage(() => readFile(f)); } else if (t) { e.preventDefault(); stage(() => fromText(t)); }
});
document.addEventListener('change', async e => {
  const t = e.target, f = t.files && t.files[0];
  if (t.name === 'cat') { const all = document.querySelector('#all[data-solo]'); if (all) all.checked = !SOLO.has(t.value); }
  if (t.id === 'file' && f) stage(() => readFile(f));
  else if (t.id === 'fc') { UI.cat = t.value; UI.lim = 80; render(); }
  else if (t.id === 'ft') { UI.type = t.value; UI.lim = 80; render(); }
  else if (t.id === 'theme') { S.theme = t.value; save(); render(); }
  else if (t.id === 'sinc') { S.income = Math.max(0, parseAmount(t.value) || 0); save(); toast('Salvato'); }
  else if (t.id === 'sbal') { const v = parseAmount(t.value); if (isFinite(v)) { const lo = S.tx.length ? bounds().lo : localToday(); S.bal = { lo, base: v - sum(S.tx.filter(x => x.d >= lo), x => x.a) }; } else S.bal = null; save(); toast('Salvato'); }
  else if (t.dataset.pct) { S.pct[+t.dataset.pct] = Math.max(0, Math.min(100, parseInt(t.value) || 0)); save(); if (sum(S.pct) !== 100) toast('Le percentuali fanno ' + sum(S.pct) + ', non 100'); }
  else if (t.dataset.cg) { S.cats[+t.dataset.cg].g = t.value; save(); recompute(); }
  else if (t.id === 'restore' && f) {
    try {
      const o = JSON.parse(await f.text()); if (!Array.isArray(o.tx) || !o.tx.every(x => /^\d{4}-\d\d-\d\d$/.test(x.d) && typeof x.a === 'number' && x.id)) throw 0;
      if (!confirm(`Sostituire i dati attuali con il backup (${o.tx.length} movimenti)?`)) return;
      const old = !!o.cfg, d = defaults(); /* o.cfg = backup della vecchia app Bilancio spese */
      if (old) { const names = new Set(d.cats.map(c => c.n)); S = { ...d, tx: o.tx.map(x => { const c = x.cat === 'Trasferimenti P2P' ? P2P : x.cat, y = { ...x, op: x.op || '', label: x.label || '' }; if (names.has(c)) y.cat = c; else delete y.cat; return y; }), batches: o.batches || [], lastImport: localToday() }; }
      else { S = { ...d, ...o }; migrate(); }
      UI.ref = null; save(); recompute(); UI.tab = 'home'; render(true); toast('Backup ripristinato');
    } catch (err) { toast('File di backup non valido'); }
  }
});

/* ===== dati di esempio (inventati) ===== */
function makeDemo() {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, tx = [], end = localToday();
  const add = (d, op, label, a, intesa) => { if (d <= end) tx.push({ id: 'demo' + tx.length, d, op, label, a: Math.round(a * 100) / 100, intesa: intesa || '', pend: false }); };
  const start = addMonths(end.slice(0, 7), -5) + '-01', P = 'Pagamento Tramite Pos';
  for (let i = 0; i <= 5; i++) {
    const ym = addMonths(end.slice(0, 7), i - 5);
    add(ym + '-01', 'Bonifico', 'Bonifico a Proprietario Casa · affitto', -620); add(ym + '-27', 'Bonifico', 'Bonifico da Azienda Esempio · stipendio', 1850);
    add(ym + '-05', 'Addebito Diretto', 'Addebito diretto · Iliad Italia', -9.99); add(ym + '-08', P, 'Netflix', -13.99); add(ym + '-12', P, 'Spotify', -11.99); add(ym + '-15', P, 'Palestra Centro', -39);
    if (i % 2) add(ym + '-18', 'Addebito Diretto', 'Addebito diretto · Enel Energia', -70 - rnd() * 35); add(ym + '-28', 'Bonifico', 'Bonifico a Directa', -150);
  }
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = D(d).getUTCDay();
    if (w === 6 || w === 3) add(d, P, rnd() > .5 ? 'Esselunga' : 'Lidl', -(18 + rnd() * 45)); if (w && w < 6 && rnd() > .45) add(d, P, 'Bar Sport', -(1.3 + rnd() * 4), 'Ristoranti e bar');
    if ((w === 5 || w === 6) && rnd() > .35) add(d, P, ['Pizzeria Da Mario', 'Glovo', 'Sushi Kai'][rnd() * 3 | 0], -(12 + rnd() * 28), 'Ristoranti e bar'); if (rnd() > .86) add(d, P, 'Amazon', -(9 + rnd() * 60)); if (rnd() > .88) add(d, P, 'Q8 Stazione', -(25 + rnd() * 30));
    if (rnd() > .95) add(d, P, 'Farmacia Comunale', -(6 + rnd() * 20)); if (rnd() > .94) add(d, P, 'Cinema Lux', -(8 + rnd() * 12)); if (rnd() > .96) add(d, 'Bancomat Pay', 'Bancomat Pay a Anna B.', -(5 + rnd() * 20));
  }
  add(addDays(end, -40), P, 'Ryanair', -138.4); add(addDays(end, -16), P, 'Mediaworld', -249); add(addDays(end, -3), P, 'Negozio Sconosciuto', -34.5);
  const th = S.theme; S = defaults(); Object.assign(S, { theme: th, demo: true, tx, budgets: { 'Spesa alimentare': 350, 'Ristoranti e bar': 180, 'Shopping e tech': 120 }, goals: [{ id: 'g1', n: 'Vacanza estiva', t: 1200, s: 450, d: addMonths(end.slice(0, 7), 6) + '-01' }] });
  UI.ref = null; save(); recompute(); UI.tab = 'home';
}

load(); recompute(); render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
