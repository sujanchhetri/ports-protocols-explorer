/** Data embedded in index.html by the Rust builder. */

export interface PortInfo {
  id: string;
  port: number;
  proto: 'tcp' | 'udp' | 'both';
  name: string;
  cat: string;
  enc: 'plain' | 'secure' | 'mixed';
  what: string;
}

export interface FlowNode {
  id: string;
  label: string;
  sub: string;
}

export interface FlowStep {
  from: string;
  to: string;
  label: string;
  note: string;
  cite: string;
  state: string;
  both: boolean;
}

export interface Flow {
  id: string;
  title: string;
  tagline: string;
  port: string;
  proto: string;
  nodes: FlowNode[];
  steps: FlowStep[];
  sources: { t: string; u: string }[];
}

export interface SiteData {
  ports: PortInfo[];
  flows: Flow[];
}

export function readData(): SiteData {
  const el = document.getElementById('ppe-data');
  if (!el || !el.textContent) return { ports: [], flows: [] };
  return JSON.parse(el.textContent) as SiteData;
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T | null =>
  root.querySelector<T>(sel);

export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] =>
  Array.from(root.querySelectorAll<T>(sel));

export function protoLabel(p: string): string {
  return p === 'tcp' ? 'TCP' : p === 'udp' ? 'UDP' : 'TCP+UDP';
}

let toastTimer = 0;
export function toast(msg: string): void {
  const t = $('.toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 1800);
}
