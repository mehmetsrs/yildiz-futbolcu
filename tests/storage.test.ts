import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { generateWorld } from '../src/engine/worldGen';
import { saveWorld, loadWorld, readMeta, deleteSlot, parseImport } from '../src/storage/saves';

beforeAll(() => {
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { if (v.length > 4_000_000) throw new Error('QuotaExceeded'); mem.set(k, v); },
    removeItem: (k: string) => mem.delete(k),
  };
});

describe('kayıt sistemi', () => {
  it('kaydeder, yükler, yedekler ve siler', async () => {
    const w = generateWorld({ fn: 'Kayıt', ln: 'Test', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'trabzonspor', seed: 3 });
    const r = await saveWorld(w, 2);
    expect(r.idb).toBe(true);
    const meta = readMeta();
    expect(meta[1]?.club).toBe('Trabzonspor');
    w.week = 7;
    await saveWorld(w, 2, 'backup');
    const back = await loadWorld(2, 'backup');
    expect(back?.week).toBe(7);
    const main = await loadWorld(2);
    expect(main?.week).toBe(1);
    expect(Object.keys(main!.players).length).toBe(Object.keys(w.players).length);
    expect(parseImport(JSON.stringify(w)).week).toBe(7);
    await deleteSlot(2);
    expect(readMeta()[1]).toBeNull();
    expect(await loadWorld(2)).toBeNull();
    console.log('kayıt boyutu (KB):', Math.round(JSON.stringify(w).length / 1024));
  });
});
