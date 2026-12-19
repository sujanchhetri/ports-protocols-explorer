/** "What's this port?" quiz with score, streak and best streak saved in localStorage. */

import { $, $$, protoLabel, type PortInfo } from './data.js';
import { load, save } from './store.js';
import { reducedMotion, fitCanvas, rand } from './motion.js';

type Mode = 'mix' | 'num' | 'name';

interface Stats {
  right: number;
  total: number;
  streak: number;
  best: number;
}

const shuffle = <T>(a: T[]): T[] => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const tag = (p: PortInfo) => `${p.port}/${protoLabel(p.proto)}`;

export class Quiz {
  private ports: PortInfo[];
  private mode: Mode = 'mix';
  private stats: Stats;
  private answer: PortInfo | null = null;
  private answered = false;
  private recent: number[] = [];

  constructor(ports: PortInfo[]) {
    this.ports = ports;
    const s = load<Partial<Stats>>('quiz', {});
    this.stats = { right: s.right || 0, total: s.total || 0, streak: s.streak || 0, best: s.best || 0 };
    $$<HTMLButtonElement>('.qmode button').forEach((b) =>
      b.addEventListener('click', () => {
        $$<HTMLButtonElement>('.qmode button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        this.mode = (b.dataset.mode as Mode) || 'mix';
        this.next();
      }),
    );
    $('#qnext')?.addEventListener('click', () => this.next());
    $('#q-reset')?.addEventListener('click', () => {
      this.stats = { right: 0, total: 0, streak: 0, best: 0 };
      this.persist();
      this.renderStats([]);
    });
    document.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
      const sec = $('#quiz');
      if (!sec) return;
      const r = sec.getBoundingClientRect();
      if (r.bottom < 100 || r.top > window.innerHeight - 100) return;
      if (/^[1-4]$/.test(e.key) && !this.answered) {
        $$<HTMLButtonElement>('#qopts .qopt')[Number(e.key) - 1]?.click();
      } else if (e.key === 'Enter' && this.answered && !t.closest('button, a')) {
        this.next();
      }
    });
    this.renderStats([]);
    this.next();
  }

  private pick(): PortInfo {
    let p: PortInfo;
    let guard = 0;
    do {
      p = this.ports[Math.floor(Math.random() * this.ports.length)];
    } while (this.recent.includes(p.port) && guard++ < 50);
    this.recent.push(p.port);
    if (this.recent.length > Math.min(16, this.ports.length - 4)) this.recent.shift();
    return p;
  }

  /** Three wrong options: one or two from the same category when possible, for a fair challenge. */
  private distractors(a: PortInfo): PortInfo[] {
    const others = this.ports.filter((p) => p.port !== a.port && p.name !== a.name);
    const same = shuffle(others.filter((p) => p.cat === a.cat)).slice(0, 2);
    const rest = shuffle(others.filter((p) => !same.includes(p)));
    return [...same, ...rest].slice(0, 3);
  }

  next(): void {
    const a = this.pick();
    this.answer = a;
    this.answered = false;
    const kind: 'num' | 'name' = this.mode === 'mix' ? (Math.random() < 0.55 ? 'num' : 'name') : this.mode;
    const opts = shuffle([a, ...this.distractors(a)]);
    const qq = $('#qq');
    const sub = $('#qsub');
    if (qq && sub) {
      qq.textContent = '';
      if (kind === 'num') {
        qq.append('What usually listens on ');
        const b = document.createElement('span');
        b.className = 'big';
        b.textContent = tag(a);
        qq.append(b, '?');
        sub.textContent = 'Pick the service.';
      } else {
        qq.append('Which port does ');
        const b = document.createElement('span');
        b.className = 'big';
        b.textContent = a.name;
        qq.append(b, ' use?');
        sub.textContent = 'Pick the default port.';
      }
    }
    const box = $('#qopts');
    if (box) {
      box.textContent = '';
      opts.forEach((o, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'qopt';
        const k = document.createElement('span');
        k.className = 'k';
        k.textContent = String(i + 1);
        btn.append(k, kind === 'num' ? o.name : tag(o));
        btn.addEventListener('click', () => this.choose(btn, o, opts));
        box.appendChild(btn);
      });
    }
    const fb = $('#qfb');
    if (fb) fb.textContent = '';
  }

  private choose(btn: HTMLButtonElement, o: PortInfo, opts: PortInfo[]): void {
    if (this.answered || !this.answer) return;
    this.answered = true;
    const a = this.answer;
    const ok = o.port === a.port;
    const btns = $$<HTMLButtonElement>('#qopts .qopt');
    btns.forEach((b, i) => {
      b.disabled = true;
      if (opts[i].port === a.port) b.classList.add('right');
    });
    if (!ok) btn.classList.add('wrong');
    this.stats.total++;
    const bumped: string[] = ['#q-score'];
    if (ok) {
      this.stats.right++;
      this.stats.streak++;
      bumped.push('#q-streak');
      if (this.stats.streak > this.stats.best) {
        this.stats.best = this.stats.streak;
        bumped.push('#q-best');
      }
      this.burst(btn);
    } else {
      this.stats.streak = 0;
    }
    this.persist();
    this.renderStats(bumped);
    const fb = $('#qfb');
    if (fb) {
      fb.textContent = '';
      const b = document.createElement('b');
      b.className = ok ? 'ok' : 'no';
      b.textContent = ok ? '✓ Right. ' : `✗ It's ${tag(a)} · ${a.name}. `;
      const link = document.createElement('a');
      link.href = `#${a.id}`;
      link.textContent = ' Open its row →';
      fb.append(b, a.what, link);
    }
    $<HTMLButtonElement>('#qnext')?.focus({ preventScroll: true });
  }

  private persist(): void {
    save('quiz', this.stats);
  }

  private renderStats(bump: string[]): void {
    const set = (id: string, v: string) => {
      const e = $(id);
      if (!e) return;
      e.textContent = v;
      if (bump.includes(id)) {
        e.classList.remove('bump');
        void e.offsetWidth;
        e.classList.add('bump');
      }
    };
    set('#q-score', `${this.stats.right}/${this.stats.total}`);
    set('#q-streak', String(this.stats.streak));
    set('#q-best', String(this.stats.best));
  }

  /** Little packets fly out of the right answer. */
  private burst(from: HTMLElement): void {
    if (reducedMotion()) return;
    const cv = $<HTMLCanvasElement>('#qfx');
    if (!cv) return;
    const ctx = fitCanvas(cv);
    if (!ctx) return;
    const box = cv.getBoundingClientRect();
    const r = from.getBoundingClientRect();
    const ox = r.left + r.width / 2 - box.left;
    const oy = r.top + r.height / 2 - box.top;
    const cols = ['#3ee6ff', '#ff4fd8', '#b4ff5a', '#ffc24b'];
    const ps = Array.from({ length: 34 }, () => {
      const a = rand(0, Math.PI * 2);
      const v = rand(2, 7);
      return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: cols[Math.floor(rand(0, 4))], life: 1 };
    });
    const tick = () => {
      ctx.clearRect(0, 0, box.width, box.height);
      let alive = 0;
      for (const p of ps) {
        if (p.life <= 0) continue;
        alive++;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.95;
        p.vy *= 0.95;
        p.life -= 0.022;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.c;
        ctx.shadowColor = p.c;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (alive) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, box.width, box.height);
    };
    requestAnimationFrame(tick);
  }
}
