/** Page-wide motion: the hero network, reveal-on-scroll, counters, scroll bar and nav highlight. */
import { $, $$ } from './data.js';
import { reducedMotion, finePointer, fitCanvas, rand } from './motion.js';
/** Hero background: a drifting network with glowing packets hopping along its links. */
export function heroNet(labels) {
    const cv = $('#net');
    if (!cv)
        return;
    let ctx = fitCanvas(cv);
    let W = 0;
    let H = 0;
    let nodes = [];
    let edges = [];
    let packets = [];
    const mouse = { x: -999, y: -999 };
    const cols = ['#3ee6ff', '#ff4fd8', '#b4ff5a', '#ffc24b'];
    let running = true;
    let raf = 0;
    const setup = () => {
        ctx = fitCanvas(cv);
        const r = cv.getBoundingClientRect();
        W = r.width;
        H = r.height;
        const n = Math.round(Math.min(46, Math.max(16, (W * H) / 22000)));
        nodes = Array.from({ length: n }, (_, i) => ({
            x: rand(0, W),
            y: rand(0, H),
            vx: rand(-0.12, 0.12),
            vy: rand(-0.12, 0.12),
            r: rand(1.6, 3.4),
            label: i % 3 === 0 ? `:${labels[i % labels.length]}` : '',
        }));
        // link each node to its two nearest neighbours
        const set = new Set();
        edges = [];
        nodes.forEach((a, i) => {
            const near = nodes
                .map((b, j) => ({ j, d: (a.x - b.x) ** 2 + (a.y - b.y) ** 2 }))
                .filter((o) => o.j !== i)
                .sort((p, q) => p.d - q.d)
                .slice(0, 2);
            for (const o of near) {
                const k = i < o.j ? `${i}-${o.j}` : `${o.j}-${i}`;
                if (!set.has(k)) {
                    set.add(k);
                    edges.push([i, o.j]);
                }
            }
        });
        packets = Array.from({ length: Math.min(14, edges.length) }, () => spawn());
    };
    const spawn = () => {
        const [a, b] = edges[Math.floor(Math.random() * edges.length)];
        const flip = Math.random() < 0.5;
        return { a: flip ? b : a, b: flip ? a : b, t: 0, v: rand(0.004, 0.011), c: cols[Math.floor(rand(0, cols.length))] };
    };
    const draw = (move) => {
        if (!ctx)
            return;
        ctx.clearRect(0, 0, W, H);
        if (move) {
            for (const n of nodes) {
                n.x += n.vx;
                n.y += n.vy;
                if (n.x < -20 || n.x > W + 20)
                    n.vx *= -1;
                if (n.y < -20 || n.y > H + 20)
                    n.vy *= -1;
            }
        }
        ctx.lineWidth = 1;
        for (const [i, j] of edges) {
            const a = nodes[i];
            const b = nodes[j];
            const md = Math.min(Math.hypot(a.x - mouse.x, a.y - mouse.y), Math.hypot(b.x - mouse.x, b.y - mouse.y));
            const hot = md < 160 ? 1 - md / 160 : 0;
            ctx.strokeStyle = `rgba(62,230,255,${0.08 + hot * 0.35})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        }
        ctx.font = '11px "JetBrains Mono", monospace';
        for (const n of nodes) {
            const md = Math.hypot(n.x - mouse.x, n.y - mouse.y);
            const hot = md < 140 ? 1 - md / 140 : 0;
            ctx.fillStyle = `rgba(217,228,255,${0.35 + hot * 0.6})`;
            ctx.beginPath();
            ctx.arc(n.x, n.y, n.r + hot * 2, 0, Math.PI * 2);
            ctx.fill();
            if (n.label) {
                ctx.fillStyle = `rgba(130,147,186,${0.35 + hot * 0.5})`;
                ctx.fillText(n.label, n.x + 7, n.y - 6);
            }
        }
        for (const p of packets) {
            if (move)
                p.t += p.v;
            const a = nodes[p.a];
            const b = nodes[p.b];
            const x = a.x + (b.x - a.x) * p.t;
            const y = a.y + (b.y - a.y) * p.t;
            ctx.shadowColor = p.c;
            ctx.shadowBlur = 14;
            ctx.fillStyle = p.c;
            ctx.beginPath();
            ctx.arc(x, y, 2.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        }
        if (move)
            packets = packets.map((p) => (p.t >= 1 ? spawn() : p));
    };
    const loop = () => {
        draw(true);
        if (running)
            raf = requestAnimationFrame(loop);
    };
    setup();
    if (reducedMotion()) {
        draw(false);
    }
    else {
        raf = requestAnimationFrame(loop);
        new IntersectionObserver(([e]) => {
            const vis = e.isIntersecting && !document.hidden;
            if (vis && !running) {
                running = true;
                raf = requestAnimationFrame(loop);
            }
            else if (!vis) {
                running = false;
                cancelAnimationFrame(raf);
            }
        }).observe(cv);
    }
    if (finePointer()) {
        const hero = cv.parentElement;
        hero.addEventListener('pointermove', (e) => {
            const r = cv.getBoundingClientRect();
            mouse.x = e.clientX - r.left;
            mouse.y = e.clientY - r.top;
            if (reducedMotion())
                draw(false);
        });
        hero.addEventListener('pointerleave', () => {
            mouse.x = mouse.y = -999;
        });
    }
    let rt = 0;
    window.addEventListener('resize', () => {
        window.clearTimeout(rt);
        rt = window.setTimeout(() => {
            setup();
            if (reducedMotion())
                draw(false);
        }, 150);
    });
}
/** Fade elements in as they scroll into view. */
export function reveals() {
    const els = $$('.reveal');
    if (reducedMotion() || !('IntersectionObserver' in window)) {
        els.forEach((e) => e.classList.add('in'));
        return;
    }
    const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (e.isIntersecting) {
                e.target.classList.add('in');
                io.unobserve(e.target);
            }
        }
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach((e) => io.observe(e));
}
/** Count the hero numbers up from zero. */
export function counters() {
    const els = $$('[data-count]');
    if (reducedMotion())
        return;
    els.forEach((el, i) => {
        const target = Number(el.dataset.count) || 0;
        const t0 = performance.now() + i * 120;
        const dur = 1300;
        el.textContent = '0';
        const tick = (now) => {
            const p = Math.min(1, Math.max(0, (now - t0) / dur));
            el.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3))));
            if (p < 1)
                requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
}
/** Scroll progress bar and active nav link. */
export function scrollUi() {
    const bar = $('.scrollbar');
    const links = $$('.nav a');
    const secs = links.map((a) => document.querySelector(a.getAttribute('href') || '')).filter((s) => !!s);
    let ticking = false;
    const update = () => {
        ticking = false;
        const h = document.documentElement.scrollHeight - window.innerHeight;
        if (bar)
            bar.style.transform = `scaleX(${h > 0 ? window.scrollY / h : 0})`;
        let active = -1;
        secs.forEach((s, i) => {
            if (s.getBoundingClientRect().top < window.innerHeight * 0.4)
                active = i;
        });
        links.forEach((a, i) => a.classList.toggle('on', i === active));
    };
    window.addEventListener('scroll', () => {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }, { passive: true });
    update();
}
/** Run `fn` once when the element first scrolls into view. */
export function onFirstView(el, fn) {
    if (!el)
        return;
    const io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) {
            io.disconnect();
            fn();
        }
    }, { threshold: 0.35 });
    io.observe(el);
}
