import type { World } from '../core/types';
import type { PendingMatch } from '../engine/pending';
import { saveWorld } from '../storage/saves';
import { toast } from './dom';

/** Uygulama durumu ve ekran yönlendirme. */
export const app = {
  root: null as unknown as HTMLElement,
  world: null as World | null,
  slot: 1,
  tab: 'home',
  cleanup: null as null | (() => void),
  /** hızlı mod (kaydedilmez) */
  quick: null as null | 'penalti' | 'frikik',
  /** özel maç (jübile) */
  special: null as null | PendingMatch,
};

type Screen = () => HTMLElement;
export function show(screen: Screen): void {
  app.cleanup?.();
  app.cleanup = null;
  app.root.replaceChildren(screen());
  window.scrollTo(0, 0);
}

export async function autosave(silent = true): Promise<void> {
  if (!app.world || app.quick) return;
  try {
    const r = await saveWorld(app.world, app.slot);
    if (!silent) toast(r.idb ? `Slot ${app.slot} kaydedildi.` : `Slot ${app.slot} kaydedildi (yedek depolama).`, 'good');
  } catch (e) {
    toast('Kayıt başarısız: ' + (e as Error).message, 'bad');
  }
}
