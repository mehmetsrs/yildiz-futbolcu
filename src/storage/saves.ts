import { makeReferees } from '../engine/referee';
import { assignSignatures } from '../engine/identity';
import { setupCups } from '../engine/cups';
import { ensureLocker } from '../engine/locker';
import { ensureLife } from '../engine/life';
import { ensureMarket, migrateSecondTiers } from '../engine/market';
import { ensureChronicle } from '../engine/chronicle';
import { ensureLegacy } from '../engine/legacy';
import { setupNational } from '../engine/national';
import { Rng } from '../core/rng';
import type { World } from '../core/types';
import { seasonLabel } from '../core/types';
import { SAVE_VERSION } from '../engine/worldGen';

/**
 * KAYIT SİSTEMİ — %100 çevrimdışı
 *  Birincil: IndexedDB ('yildiz-futbolcu' DB, 'saves' store) — büyük dünya verisi (MB'larca) için.
 *  Yedek  : localStorage — slot meta + (sığarsa) tam kayıt kopyası. IndexedDB yoksa/bozulursa devreye girer.
 *  Slotlar: 1–5 manuel kariyer slotu; her slotun ayrıca bir "yedek" (backup) kopyası vardır.
 *  Dışa/İçe aktarma: JSON dosyası olarak cihaza indirilebilir / geri yüklenebilir.
 */
export const SLOT_COUNT = 5;
const DB_NAME = 'yildiz-futbolcu';
const STORE = 'saves';
const LS_PREFIX = 'yf-save-';
const LS_META = 'yf-meta';

export interface SlotMeta { slot: number; name: string; club: string; season: string; week: number; ovr: number; savedAt: number; backupAt?: number }

let dbPromise: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbPut(key: string, value: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((res) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
      tx.onabort = () => res(false);
    } catch { res(false); }
  });
}
async function idbGet(key: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((res) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => res((req.result as string) ?? null);
      req.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function idbDel(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((res) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    } catch { res(); }
  });
}

const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const lsDel = (k: string) => { try { localStorage.removeItem(k); } catch { /* yok say */ } };

export function readMeta(): (SlotMeta | null)[] {
  const raw = lsGet(LS_META);
  let arr: (SlotMeta | null)[] = [];
  try { arr = raw ? JSON.parse(raw) : []; } catch { arr = []; }
  return Array.from({ length: SLOT_COUNT }, (_, i) => arr[i] ?? null);
}
function writeMeta(m: (SlotMeta | null)[]) { lsSet(LS_META, JSON.stringify(m)); }

export function metaFor(w: World, slot: number): SlotMeta {
  const p = w.players[w.user.playerId];
  const ovr = Math.round(p.a.reduce((a, b) => a + b, 0) / p.a.length);
  return { slot, name: `${p.fn} ${p.ln}`.trim(), club: p.club ? w.clubs[p.club].name : 'Serbest', season: seasonLabel(w.season), week: w.week, ovr, savedAt: Date.now() };
}

export async function saveWorld(w: World, slot: number, kind: 'main' | 'backup' = 'main'): Promise<{ idb: boolean; ls: boolean }> {
  const data = JSON.stringify(w);
  const key = `${LS_PREFIX}${slot}${kind === 'backup' ? '-backup' : ''}`;
  const idb = await idbPut(key, data);
  const ls = lsSet(key, data); // sığmazsa false döner (kota)
  if (!ls && !idb) throw new Error('Kayıt yapılamadı: depolama alanı yok.');
  const meta = readMeta();
  const m = metaFor(w, slot);
  if (kind === 'backup') m.backupAt = Date.now();
  else if (meta[slot - 1]?.backupAt) m.backupAt = meta[slot - 1]!.backupAt;
  meta[slot - 1] = kind === 'backup' && meta[slot - 1] ? { ...meta[slot - 1]!, backupAt: Date.now() } : m;
  writeMeta(meta);
  return { idb, ls };
}

export function migrate(w: World): World {
  if (!w.media) w.media = [];
  if (w.user.unpaidOwed == null) w.user.unpaidOwed = 0;
  if (w.user.skipped == null) w.user.skipped = 0;
  if (w.user.loanFrom === undefined) w.user.loanFrom = null;
  // v2: hakemler, imza hareketleri, kart cezaları, kaptanlık
  if (!w.refs || !w.refs.length) w.refs = makeReferees(w.seed);
  assignSignatures(w);
  if (w.user.sigGoals == null) w.user.sigGoals = 0;
  if (w.user.captain == null) w.user.captain = false;
  // v3: kupalar, milli takım, ödüller
  if (!w.cups) { const r = new Rng(w.rng ^ 0x3c3); setupCups(w, r, null); w.rng = r.s; }
  if (!w.national) { const r = new Rng(w.rng ^ 0x4d4); setupNational(w, r); w.rng = r.s; }
  if (!w.awards) w.awards = [];
  // v4: soyunma odası ve medya
  ensureLocker(w);
  // v5: yaşam dengesi
  ensureLife(w);
  // v6: Avrupa ikinci ligleri, piyasa, tesisler, katsayı, kulüp hedefleri
  if ((w.version ?? 0) < 6) migrateSecondTiers(w);
  ensureMarket(w);
  // v7: kariyer tarihçesi
  ensureChronicle(w);
  // v8: efsane statüsü
  ensureLegacy(w);
  w.version = SAVE_VERSION;
  return w;
}

export async function loadWorld(slot: number, kind: 'main' | 'backup' = 'main'): Promise<World | null> {
  const key = `${LS_PREFIX}${slot}${kind === 'backup' ? '-backup' : ''}`;
  const raw = (await idbGet(key)) ?? lsGet(key);
  if (!raw) return null;
  try { return migrate(JSON.parse(raw) as World); } catch { return null; }
}

export async function deleteSlot(slot: number): Promise<void> {
  for (const k of [`${LS_PREFIX}${slot}`, `${LS_PREFIX}${slot}-backup`]) { await idbDel(k); lsDel(k); }
  const meta = readMeta();
  meta[slot - 1] = null;
  writeMeta(meta);
}

export function exportFile(w: World): void {
  const blob = new Blob([JSON.stringify(w)], { type: 'application/json' });
  const a = document.createElement('a');
  const p = w.players[w.user.playerId];
  a.href = URL.createObjectURL(blob);
  a.download = `yildiz-${p.ln}-${seasonLabel(w.season)}-h${w.week}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function parseImport(text: string): World {
  const w = JSON.parse(text) as World;
  if (!w || !w.players || !w.clubs || !w.user || typeof w.season !== 'number') throw new Error('Geçersiz kayıt dosyası.');
  return migrate(w);
}
