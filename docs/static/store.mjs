// Rondine online — al posto di lib/store.mjs: niente disco, tutto nel browser (localStorage).
// Le reti arrivano già allenate sul mondo dimostrativo (static/reti.json, caricate da boot.mjs).
const K = 'rondine.dati.';
export const ROOT = '.', DATA = 'localStorage';
export function readJSON(name, def) {
  if (name === 'reti.json') return globalThis.__RONDINE_RETI || def;
  try { const v = localStorage.getItem(K + name); return v ? JSON.parse(v) : def; } catch { return def; }
}
export function writeJSON(name, obj) { try { localStorage.setItem(K + name, JSON.stringify(obj)); } catch {} }
export function log(...a) { console.debug('[rondine]', ...a); }
const DEFAULTS = { keys: { travelpayouts: '', serpapi: '', duffel: '', kiwi: '', skyscanner: '', amadeus: '', ignav: '' }, bag: 'trolley', hourValue: 10, groundTransport: false, priceSource: 'auto', claudeModel: '', maxSerpPerMonth: 200, councilMembers: ['munger', 'taleb', 'kahneman'], notify: false };
// nella versione online le chiavi non si usano: le fonti vere non accettano richieste dai browser
export function settings() { const s = readJSON('impostazioni.json', {}); return { ...DEFAULTS, ...s, keys: { ...DEFAULTS.keys } }; }
export function saveSettings(patch) { const { keys, ...rest } = patch || {}; writeJSON('impostazioni.json', { ...readJSON('impostazioni.json', {}), ...rest }); return settings(); }
export const masked = (v) => (v ? v.slice(0, 3) + '•'.repeat(Math.max(4, v.length - 6)) + v.slice(-3) : '');
const CACHE = new Map();
export function cacheGet(k, ttl) { const h = CACHE.get(k); return h && Date.now() - h.at < ttl ? h.v : null; }
export function cacheSet(k, v) { CACHE.set(k, { at: Date.now(), v }); }
export function appendObservations() {}
// lo storico dei prezzi raccolti dal tuo Claude, caricato da boot.mjs
export function readObservations() { return globalThis.__RONDINE_STORICO || []; }
export function quota() { return 0; }
export function useQuota() {}
