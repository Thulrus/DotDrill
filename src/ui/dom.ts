type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown> | null;

/** Small hyperscript helper: h('button', { class: 'x', onclick: fn }, 'Label'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (k === 'html') el.innerHTML = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: (Child | Child[])[]): void {
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'number' ? String(c) : c);
  }
}

/** Parses SVG markup into an element. */
export function svg(markup: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  return document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
}

export function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function toast(msg: string, ms = 2600): void {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

export function fmtTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtSec(ms: number | null | undefined, d = 2): string {
  return ms === null || ms === undefined ? '–' : `${(ms / 1000).toFixed(d)} s`;
}

export function fmtMm(v: number | null | undefined, d = 1): string {
  return v === null || v === undefined ? '–' : `${v.toFixed(d)} mm`;
}

/** Labelled range input with a live value readout. */
export function slider(label: string, value: number, min: number, max: number, step: number, unit: string, onInput: (v: number) => void): HTMLElement {
  const out = h('output', null, `${value}${unit}`);
  const input = h('input', { type: 'range', min, max, step, value: String(value) });
  input.addEventListener('input', () => { out.textContent = `${input.value}${unit}`; onInput(Number(input.value)); });
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label, out), input);
}

export function segmented<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void): HTMLElement {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  const render = (v: T) => {
    wrap.replaceChildren(...options.map(([k, label]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(k === v), class: k === v ? 'on' : '',
      onclick: () => { render(k); onChange(k); },
    }, label)));
  };
  render(value);
  return wrap;
}

export function toggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox' });
  input.checked = value;
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'check' }, input, h('span', null, label));
}
