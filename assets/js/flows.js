/** Animated protocol walkthroughs: nodes on an SVG stage, glowing packets between them. */
import { $, $$ } from './data.js';
import { reducedMotion } from './motion.js';
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs))
        e.setAttribute(k, String(v));
    parent?.appendChild(e);
    return e;
}
const sleep = (ms) => new Promise((r) => window.setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Point where the line from a box's centre towards `to` leaves the box. */
function edge(b, to, pad = 6) {
    const dx = to.x - b.x;
    const dy = to.y - b.y;
    if (dx === 0 && dy === 0)
        return { x: b.x, y: b.y };
    const tx = dx === 0 ? Infinity : (b.w / 2 + pad) / Math.abs(dx);
    const ty = dy === 0 ? Infinity : (b.h / 2 + pad) / Math.abs(dy);
    const t = Math.min(tx, ty);
    return { x: b.x + dx * t, y: b.y + dy * t };
}
export class FlowPlayer {
    constructor(flows, svg) {
        this.cur = 0;
        this.idx = -1;
        this.playing = false;
        this.speed = 1;
        this.token = 0;
        this.boxes = new Map();
        this.nodeEls = new Map();
        this.linkEls = new Map();
        this.pktLayer = null;
        this.W = 800;
        this.H = 380;
        this.flows = flows;
        this.svg = svg;
        this.bind();
        this.select(0, false);
        let rt = 0;
        new ResizeObserver(() => {
            window.clearTimeout(rt);
            rt = window.setTimeout(() => {
                if (Math.abs(svg.getBoundingClientRect().width - this.W) > 2)
                    this.redraw();
            }, 120);
        }).observe(svg);
    }
    get flow() {
        return this.flows[this.cur];
    }
    indexOf(id) {
        return this.flows.findIndex((f) => f.id === id);
    }
    bind() {
        $$('.ftab').forEach((b) => b.addEventListener('click', () => {
            const i = this.indexOf(b.dataset.flow || '');
            if (i >= 0) {
                this.select(i, true);
                history.replaceState(null, '', `#f-${this.flow.id}`);
                this.play();
            }
        }));
        $('#b-play')?.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
        $('#b-next')?.addEventListener('click', () => this.stepBy(1));
        $('#b-prev')?.addEventListener('click', () => this.stepBy(-1));
        $('#b-restart')?.addEventListener('click', () => {
            this.pause();
            this.go(-1, false);
            this.play();
        });
        $('#b-speed')?.addEventListener('change', (e) => {
            this.speed = Number(e.target.value) || 1;
        });
        document.addEventListener('keydown', (e) => {
            const t = e.target;
            if (t.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey)
                return;
            const sec = $('#flows');
            if (!sec)
                return;
            const r = sec.getBoundingClientRect();
            if (r.bottom < 120 || r.top > window.innerHeight - 120)
                return;
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                this.stepBy(1);
            }
            else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                this.stepBy(-1);
            }
        });
    }
    select(i, focusTab) {
        this.pause();
        this.cur = i;
        this.idx = -1;
        $$('.ftab').forEach((b, j) => {
            b.classList.toggle('on', j === i);
            b.setAttribute('aria-selected', String(j === i));
        });
        if (focusTab)
            $$('.ftab')[i]?.focus({ preventScroll: true });
        const f = this.flow;
        const set = (id, v) => {
            const n = $(id);
            if (n)
                n.textContent = v;
        };
        set('#f-title', f.title);
        set('#f-tag', f.tagline);
        set('#f-port', `${f.proto} · port ${f.port}`);
        const src = $('#f-src');
        if (src) {
            src.textContent = 'Sources: ';
            f.sources.forEach((s) => {
                const a = document.createElement('a');
                a.href = s.u;
                a.target = '_blank';
                a.rel = 'noopener';
                a.textContent = s.t.split(' · ')[0];
                a.title = s.t;
                src.appendChild(a);
            });
        }
        this.renderList();
        this.redraw();
        this.caption();
    }
    renderList() {
        const ol = $('#steplist');
        if (!ol)
            return;
        ol.textContent = '';
        const names = new Map(this.flow.nodes.map((n) => [n.id, n.label]));
        this.flow.steps.forEach((s, i) => {
            const li = document.createElement('li');
            const b = document.createElement('button');
            b.type = 'button';
            const arrow = s.both ? '⇄' : '→';
            b.innerHTML = `<span class="si">${String(i + 1).padStart(2, '0')}</span><span><span class="sl"></span><span class="sd"></span></span>`;
            b.querySelector('.sl').textContent = s.label;
            b.querySelector('.sd').textContent = `${names.get(s.from)} ${arrow} ${names.get(s.to)}`;
            b.addEventListener('click', () => {
                this.pause();
                void this.go(i, true);
            });
            li.appendChild(b);
            ol.appendChild(li);
        });
    }
    /** Lay out nodes for the current size and draw the static stage. */
    redraw() {
        const svg = this.svg;
        const small0 = window.innerWidth < 560;
        svg.style.height = `${this.flow.nodes.length > 2 ? (small0 ? 330 : 390) : small0 ? 230 : 270}px`;
        const r = svg.getBoundingClientRect();
        this.W = Math.max(280, Math.round(r.width));
        this.H = Math.max(240, Math.round(r.height));
        const { W, H } = this;
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.textContent = '';
        this.boxes.clear();
        this.nodeEls.clear();
        this.linkEls.clear();
        const defs = el('defs', {}, svg);
        const flt = el('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
        el('feGaussianBlur', { stdDeviation: 4, result: 'b' }, flt);
        const m = el('feMerge', {}, flt);
        el('feMergeNode', { in: 'b' }, m);
        el('feMergeNode', { in: 'SourceGraphic' }, m);
        const nodes = this.flow.nodes;
        const small = W < 640;
        const bw = Math.round(Math.min(160, Math.max(small ? 92 : 120, W * (nodes.length > 2 ? 0.16 : 0.2))));
        const bh = small ? 50 : 58;
        const pos = [];
        if (nodes.length === 2) {
            pos.push({ x: Math.max(bw / 2 + 12, W * 0.16), y: H / 2 }, { x: Math.min(W - bw / 2 - 12, W * 0.84), y: H / 2 });
        }
        else {
            // first node left, second centre, the rest stacked on the right
            const rest = nodes.length - 2;
            pos.push({ x: Math.max(bw / 2 + 8, W * 0.13), y: H / 2 });
            pos.push({ x: W * (small ? 0.47 : 0.44), y: H / 2 });
            for (let k = 0; k < rest; k++) {
                pos.push({ x: Math.min(W - bw / 2 - 8, W * 0.85), y: (H * (k + 1)) / (rest + 1) });
            }
        }
        nodes.forEach((n, i) => this.boxes.set(n.id, { ...pos[i], w: bw, h: bh }));
        // links: every pair that exchanges a packet
        const linkLayer = el('g', {}, svg);
        for (const s of this.flow.steps) {
            const key = [s.from, s.to].sort().join('|');
            if (this.linkEls.has(key))
                continue;
            const a = this.boxes.get(s.from);
            const b = this.boxes.get(s.to);
            this.linkEls.set(key, el('line', { class: 'link', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, linkLayer));
        }
        const nodeLayer = el('g', {}, svg);
        nodes.forEach((n) => {
            const b = this.boxes.get(n.id);
            const g = el('g', { class: 'node', transform: `translate(${b.x - b.w / 2},${b.y - b.h / 2})` }, nodeLayer);
            el('rect', { width: b.w, height: b.h, rx: 12 }, g);
            el('circle', { class: 'led', cx: 12, cy: 13, r: 3.5 }, g);
            const lbl = el('text', { class: 'nl', x: b.w / 2, y: b.h / 2 - 1, 'text-anchor': 'middle' }, g);
            lbl.textContent = n.label;
            if (small)
                lbl.setAttribute('style', 'font-size:12px');
            const sub = el('text', { class: 'ns', x: b.w / 2, y: b.h / 2 + 15, 'text-anchor': 'middle' }, g);
            sub.textContent = n.sub.length > (small ? 14 : 22) ? n.sub.slice(0, small ? 13 : 21) + '…' : n.sub;
            if (small)
                sub.setAttribute('style', 'font-size:9.5px');
            this.nodeEls.set(n.id, g);
        });
        this.pktLayer = el('g', {}, svg);
        this.mark();
    }
    /** Highlight nodes, links and the step list for the current step. */
    mark() {
        const s = this.flow.steps[this.idx];
        this.nodeEls.forEach((g, id) => {
            g.classList.toggle('src', !!s && (id === s.from || (s.both && id === s.to)));
            g.classList.toggle('dst', !!s && id === s.to && !s.both);
        });
        this.linkEls.forEach((l, key) => l.classList.toggle('hot', !!s && key === [s.from, s.to].sort().join('|')));
        $$('#steplist li').forEach((li, i) => {
            li.classList.toggle('cur', i === this.idx);
            li.classList.toggle('done', i < this.idx);
        });
        const cur = $$('#steplist li')[this.idx];
        const list = $('.steps');
        if (cur && list && list.scrollHeight > list.clientHeight) {
            list.scrollTo({ top: cur.offsetTop - list.clientHeight / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
        }
        const meter = $('#meter');
        if (meter)
            meter.style.width = `${((this.idx + 1) / this.flow.steps.length) * 100}%`;
        const prev = $('#b-prev');
        if (prev)
            prev.disabled = this.idx < 0;
        const next = $('#b-next');
        if (next)
            next.disabled = this.idx >= this.flow.steps.length - 1;
    }
    caption() {
        const f = this.flow;
        const s = f.steps[this.idx];
        const set = (id, v) => {
            const n = $(id);
            if (n)
                n.textContent = v;
        };
        if (!s) {
            set('#cap-step', `${f.steps.length} steps · press play`);
            set('#cap-label', f.title);
            set('#cap-note', f.tagline);
            set('#cap-cite', '');
            set('#cap-state', '');
            return;
        }
        const names = new Map(f.nodes.map((n) => [n.id, n.label]));
        set('#cap-step', `Step ${this.idx + 1} of ${f.steps.length} · ${names.get(s.from)} ${s.both ? '⇄' : '→'} ${names.get(s.to)}`);
        set('#cap-label', s.label);
        set('#cap-note', s.note);
        set('#cap-cite', `↳ ${s.cite}`);
        set('#cap-state', s.state);
    }
    /** Send one packet along a line; resolves when it arrives. */
    packet(from, to, label, magenta, dur, labelUp) {
        const layer = this.pktLayer;
        if (!layer)
            return Promise.resolve();
        const a = edge(from, to);
        const b = edge(to, from);
        const g = el('g', { class: `pkt${magenta ? ' m' : ''}` }, layer);
        const halo = el('circle', { class: 'halo', r: 11, filter: 'url(#glow)' }, g);
        el('circle', { class: 'core', r: 4.5 }, g);
        const trail = el('line', { stroke: magenta ? '#ff4fd8' : '#3ee6ff', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: 0.55 }, layer);
        layer.insertBefore(trail, g);
        let lab = null;
        if (this.W >= 640 && label) {
            // the label sits still above the middle of the wire while the packet crosses it
            lab = el('g', { class: 'plabel' }, layer);
            const txt = label.length > 44 ? label.slice(0, 43) + '…' : label;
            const lw = txt.length * 7.3 + 18;
            el('rect', { width: lw, height: 24, rx: 7, x: -lw / 2, y: -12 }, lab);
            const t = el('text', { x: 0, y: 4, 'text-anchor': 'middle' }, lab);
            t.textContent = txt;
            const mx = Math.min(this.W - lw / 2 - 6, Math.max(lw / 2 + 6, (a.x + b.x) / 2));
            const my = Math.min(this.H - 16, Math.max(16, (a.y + b.y) / 2 + (labelUp ? -24 : 24)));
            lab.setAttribute('transform', `translate(${mx},${my})`);
            if (dur > 0) {
                lab.style.opacity = '0';
                lab.style.transition = 'opacity .25s';
                requestAnimationFrame(() => lab && (lab.style.opacity = '1'));
            }
        }
        const place = (p) => {
            const x = a.x + (b.x - a.x) * p;
            const y = a.y + (b.y - a.y) * p;
            g.setAttribute('transform', `translate(${x},${y})`);
            const tp = Math.max(0, p - 0.18);
            trail.setAttribute('x1', String(a.x + (b.x - a.x) * tp));
            trail.setAttribute('y1', String(a.y + (b.y - a.y) * tp));
            trail.setAttribute('x2', String(x));
            trail.setAttribute('y2', String(y));
        };
        const finish = () => {
            place(1);
            trail.remove();
            halo.setAttribute('r', '16');
            halo.style.transition = 'opacity .5s, r .5s';
            window.setTimeout(() => {
                g.style.transition = 'opacity .4s';
                g.style.opacity = '0';
            }, 350);
            window.setTimeout(() => g.remove(), 900);
        };
        if (dur <= 0) {
            finish();
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            const t0 = performance.now();
            const tick = (now) => {
                if (!g.isConnected)
                    return resolve();
                const p = Math.min(1, (now - t0) / dur);
                place(ease(p));
                if (p < 1)
                    requestAnimationFrame(tick);
                else {
                    finish();
                    resolve();
                }
            };
            requestAnimationFrame(tick);
        });
    }
    /** Jump to step `i` (-1 = before the first step). */
    async go(i, animate) {
        this.idx = Math.max(-1, Math.min(i, this.flow.steps.length - 1));
        if (this.pktLayer)
            this.pktLayer.textContent = '';
        this.mark();
        this.caption();
        const s = this.flow.steps[this.idx];
        if (!s)
            return;
        const a = this.boxes.get(s.from);
        const b = this.boxes.get(s.to);
        if (!a || !b)
            return;
        const dur = animate && !reducedMotion() ? 1150 / this.speed : 0;
        if (s.both) {
            await Promise.all([this.packet(a, b, s.label, false, dur, true), this.packet(b, a, '', true, dur, false)]);
        }
        else {
            await this.packet(a, b, s.label, a.x > b.x, dur, true);
        }
    }
    stepBy(d) {
        this.pause();
        void this.go(this.idx + d, true);
    }
    async play() {
        if (this.playing)
            return;
        if (this.idx >= this.flow.steps.length - 1)
            this.idx = -1;
        this.playing = true;
        const my = ++this.token;
        this.setPlayBtn();
        while (this.playing && my === this.token && this.idx < this.flow.steps.length - 1) {
            await this.go(this.idx + 1, true);
            if (!this.playing || my !== this.token)
                return;
            await sleep((reducedMotion() ? 2600 : 1500) / this.speed);
        }
        if (my === this.token) {
            this.playing = false;
            this.setPlayBtn();
        }
    }
    pause() {
        this.playing = false;
        this.token++;
        this.setPlayBtn();
    }
    setPlayBtn() {
        const b = $('#b-play');
        if (!b)
            return;
        const end = this.idx >= this.flow.steps.length - 1;
        b.textContent = this.playing ? '❚❚ Pause' : end ? '↻ Replay' : '▶ Play';
        b.setAttribute('aria-label', this.playing ? 'Pause' : end ? 'Replay' : 'Play');
    }
    /** Open a flow from a #f-id link. */
    open(id) {
        const i = this.indexOf(id);
        if (i < 0)
            return false;
        this.select(i, false);
        return true;
    }
}
