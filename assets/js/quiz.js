/** "What's this port?" quiz with score, streak and best streak saved in localStorage. */
import { $, $$, protoLabel } from './data.js';
import { load, save } from './store.js';
import { reducedMotion, fitCanvas, rand } from './motion.js';
const shuffle = (a) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
};
const tag = (p) => `${p.port}/${protoLabel(p.proto)}`;
export class Quiz {
    constructor(ports) {
        this.mode = 'mix';
        this.answer = null;
        this.answered = false;
        this.recent = [];
        this.ports = ports;
        const s = load('quiz', {});
        this.stats = { right: s.right || 0, total: s.total || 0, streak: s.streak || 0, best: s.best || 0 };
        $$('.qmode button').forEach((b) => b.addEventListener('click', () => {
            $$('.qmode button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
            this.mode = b.dataset.mode || 'mix';
            this.next();
        }));
        $('#qnext')?.addEventListener('click', () => this.next());
        $('#q-reset')?.addEventListener('click', () => {
            this.stats = { right: 0, total: 0, streak: 0, best: 0 };
            this.persist();
            this.renderStats([]);
        });
        document.addEventListener('keydown', (e) => {
            const t = e.target;
            if (t.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey)
                return;
            const sec = $('#quiz');
            if (!sec)
                return;
            const r = sec.getBoundingClientRect();
            if (r.bottom < 100 || r.top > window.innerHeight - 100)
                return;
            if (/^[1-4]$/.test(e.key) && !this.answered) {
                $$('#qopts .qopt')[Number(e.key) - 1]?.click();
            }
            else if (e.key === 'Enter' && this.answered && !t.closest('button, a')) {
                this.next();
            }
        });
        this.renderStats([]);
        this.next();
    }
    pick() {
        let p;
        let guard = 0;
        do {
            p = this.ports[Math.floor(Math.random() * this.ports.length)];
        } while (this.recent.includes(p.port) && guard++ < 50);
        this.recent.push(p.port);
        if (this.recent.length > Math.min(16, this.ports.length - 4))
            this.recent.shift();
        return p;
    }
    /** Three wrong options: one or two from the same category when possible, for a fair challenge. */
    distractors(a) {
        const others = this.ports.filter((p) => p.port !== a.port && p.name !== a.name);
        const same = shuffle(others.filter((p) => p.cat === a.cat)).slice(0, 2);
        const rest = shuffle(others.filter((p) => !same.includes(p)));
        return [...same, ...rest].slice(0, 3);
    }
    next() {
        const a = this.pick();
        this.answer = a;
        this.answered = false;
        const kind = this.mode === 'mix' ? (Math.random() < 0.55 ? 'num' : 'name') : this.mode;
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
            }
            else {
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
        if (fb)
            fb.textContent = '';
    }
    choose(btn, o, opts) {
        if (this.answered || !this.answer)
            return;
        this.answered = true;
        const a = this.answer;
        const ok = o.port === a.port;
        const btns = $$('#qopts .qopt');
        btns.forEach((b, i) => {
            b.disabled = true;
            if (opts[i].port === a.port)
                b.classList.add('right');
        });
        if (!ok)
            btn.classList.add('wrong');
        this.stats.total++;
        const bumped = ['#q-score'];
        if (ok) {
            this.stats.right++;
            this.stats.streak++;
            bumped.push('#q-streak');
            if (this.stats.streak > this.stats.best) {
                this.stats.best = this.stats.streak;
                bumped.push('#q-best');
            }
            this.burst(btn);
        }
        else {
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
        $('#qnext')?.focus({ preventScroll: true });
    }
    persist() {
        save('quiz', this.stats);
    }
    renderStats(bump) {
        const set = (id, v) => {
            const e = $(id);
            if (!e)
                return;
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
    burst(from) {
        if (reducedMotion())
            return;
        const cv = $('#qfx');
        if (!cv)
            return;
        const ctx = fitCanvas(cv);
        if (!ctx)
            return;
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
                if (p.life <= 0)
                    continue;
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
            if (alive)
                requestAnimationFrame(tick);
            else
                ctx.clearRect(0, 0, box.width, box.height);
        };
        requestAnimationFrame(tick);
    }
}
