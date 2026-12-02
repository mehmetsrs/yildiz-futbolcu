type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; style?: string };

/** Hafif DOM oluşturucu: h('div', {class:'x', onclick: fn}, ...çocuklar) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'value' && 'value' in el) (el as HTMLInputElement).value = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el: Element): void { while (el.firstChild) el.removeChild(el.firstChild); }

let toastTimer: number | undefined;
export function toast(msg: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast' }); document.body.appendChild(t); }
  t.textContent = msg;
  t.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t!.className = ''; }, 3200);
}

export function modal(title: string, body: Child, actions: { label: string; kind?: string; onClick: () => void }[]): () => void {
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'modal-wrap' },
    h('div', { class: 'modal', role: 'dialog' },
      h('h2', null, title),
      h('div', { class: 'modal-body' }, body),
      h('div', { class: 'modal-actions' }, actions.map((a) => h('button', { class: `btn ${a.kind ?? ''}`, onclick: () => { close(); a.onClick(); } }, a.label))),
    ));
  document.body.appendChild(wrap);
  return close;
}

export function bar(label: string, value: number, max = 100, cls = ''): HTMLElement {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const tone = pct >= 66 ? 'hi' : pct >= 36 ? 'mid' : 'lo';
  return h('div', { class: `bar ${cls}` },
    h('div', { class: 'bar-top' }, h('span', null, label), h('b', null, Math.round(value))),
    h('div', { class: 'bar-track' }, h('div', { class: `bar-fill ${tone}`, style: `width:${pct}%` })));
}

export function badge(text: string, kind = ''): HTMLElement { return h('span', { class: `badge ${kind}` }, text); }
