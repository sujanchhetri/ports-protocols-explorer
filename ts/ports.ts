/** Port table: search, filters, expandable rows, learned ticks and deep links. */

import { $, $$, toast } from './data.js';
import { load, save } from './store.js';
import { reducedMotion } from './motion.js';

const RING = 94.25; // 2πr for r = 15

interface Filters {
  q: string;
  proto: string;
  enc: string;
  cat: string;
  hideLearned: boolean;
}

export class PortTable {
  private rows: HTMLElement[];
  private learned: Set<string>;
  private f: Filters = { q: '', proto: 'all', enc: 'all', cat: 'all', hideLearned: false };
  private total: number;

  constructor() {
    this.rows = $$<HTMLElement>('.prow');
    this.total = this.rows.length;
    const ids = new Set(this.rows.map((r) => r.id));
    this.learned = new Set(load<string[]>('learned', []).filter((id) => ids.has(id)));
    this.bind();
    this.syncLearned();
    this.apply();
  }

  private bind(): void {
    for (const row of this.rows) {
      const btn = $<HTMLButtonElement>('.prow-btn', row);
      btn?.addEventListener('click', () => this.toggle(row));
      const cb = $<HTMLInputElement>('input[data-learn]', row);
      if (cb) {
        cb.checked = this.learned.has(row.id);
        cb.addEventListener('change', () => this.setLearned(row.id, cb.checked));
      }
    }
    const q = $<HTMLInputElement>('#q');
    let t = 0;
    q?.addEventListener('input', () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        this.f.q = q.value.trim().toLowerCase();
        this.apply(true);
      }, 80);
    });
    this.segment('proto');
    this.segment('enc');
    $$<HTMLButtonElement>('.chip[data-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        $$<HTMLButtonElement>('.chip[data-cat]').forEach((o) => {
          o.classList.toggle('on', o === b);
          o.setAttribute('aria-pressed', String(o === b));
        });
        this.f.cat = b.dataset.cat || 'all';
        this.apply(true);
      }),
    );
    const hide = $<HTMLInputElement>('#hide-learned');
    hide?.addEventListener('change', () => {
      this.f.hideLearned = hide.checked;
      this.apply();
    });
    $('#reset-learned')?.addEventListener('click', () => {
      if (!this.learned.size) return;
      if (!window.confirm('Clear all learned ticks?')) return;
      this.learned.clear();
      this.rows.forEach((r) => {
        const cb = $<HTMLInputElement>('input[data-learn]', r);
        if (cb) cb.checked = false;
      });
      this.syncLearned();
      this.apply();
    });
  }

  private segment(key: 'proto' | 'enc'): void {
    const btns = $$<HTMLButtonElement>(`.tools .seg button[data-${key}]`);
    btns.forEach((b) =>
      b.addEventListener('click', () => {
        btns.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        this.f[key] = (key === 'proto' ? b.dataset.proto : b.dataset.enc) || 'all';
        this.apply(true);
      }),
    );
  }

  private matches(r: HTMLElement): boolean {
    const d = r.dataset;
    const f = this.f;
    if (f.proto !== 'all' && d.proto !== f.proto && d.proto !== 'both') return false;
    if (f.enc !== 'all' && d.enc !== f.enc) return false;
    if (f.cat !== 'all' && d.cat !== f.cat) return false;
    if (f.hideLearned && this.learned.has(r.id)) return false;
    if (f.q) {
      if (/^\d+$/.test(f.q)) return (d.port || '').startsWith(f.q);
      return f.q.split(/\s+/).every((w) => (d.search || '').includes(w));
    }
    return true;
  }

  /** After a filter change, bring the list back into view if it shrank above the viewport. */
  private refocus(): void {
    const list = $('#plist');
    const meta = $('#ports .meta-row');
    if (list && meta && list.getBoundingClientRect().bottom < 160) {
      meta.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  apply(user = false): void {
    let n = 0;
    for (const r of this.rows) {
      const ok = this.matches(r);
      r.hidden = !ok;
      if (ok) n++;
    }
    const shown = $('#shown');
    if (shown) shown.textContent = n === this.total ? `${n} ports` : `${n} of ${this.total} ports`;
    $('#empty')?.classList.toggle('show', n === 0);
    if (user) this.refocus();
  }

  toggle(row: HTMLElement, force?: boolean): void {
    const open = force ?? !row.classList.contains('open');
    row.classList.toggle('open', open);
    $('.prow-btn', row)?.setAttribute('aria-expanded', String(open));
    const d = $('.prow-d', row);
    if (d) d.hidden = !open;
    if (open && force === undefined) history.replaceState(null, '', `#${row.id}`);
  }

  private setLearned(id: string, on: boolean): void {
    if (on) this.learned.add(id);
    else this.learned.delete(id);
    this.syncLearned();
    if (on) {
      const n = this.learned.size;
      toast(n === this.total ? `All ${n} ports learned!` : `✓ Learned · ${n}/${this.total}`);
    }
    if (this.f.hideLearned) window.setTimeout(() => this.apply(), 500);
  }

  private syncLearned(): void {
    save('learned', [...this.learned]);
    const n = this.learned.size;
    this.rows.forEach((r) => r.classList.toggle('learned', this.learned.has(r.id)));
    $$('.lcount').forEach((e) => (e.textContent = String(n)));
    const ring = $<SVGCircleElement>('.pill .rf');
    if (ring) ring.style.strokeDashoffset = String(RING * (1 - n / Math.max(1, this.total)));
    const bar = $('#lbar');
    if (bar) bar.style.width = `${(n / Math.max(1, this.total)) * 100}%`;
  }

  /** Open a port from a #p-… link: clear filters that hide it, expand, scroll, flash. */
  open(id: string): boolean {
    const row = document.getElementById(id);
    if (!row || !row.classList.contains('prow')) return false;
    if (row.hidden) this.clearFilters();
    row.classList.add('in');
    this.toggle(row, true);
    row.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    return true;
  }

  private clearFilters(): void {
    this.f = { q: '', proto: 'all', enc: 'all', cat: 'all', hideLearned: false };
    const q = $<HTMLInputElement>('#q');
    if (q) q.value = '';
    const hide = $<HTMLInputElement>('#hide-learned');
    if (hide) hide.checked = false;
    $$<HTMLButtonElement>('.tools .seg button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.proto || b.dataset.enc) === 'all')));
    $$<HTMLButtonElement>('.chip[data-cat]').forEach((b) => {
      b.classList.toggle('on', b.dataset.cat === 'all');
      b.setAttribute('aria-pressed', String(b.dataset.cat === 'all'));
    });
    this.apply();
  }
}
