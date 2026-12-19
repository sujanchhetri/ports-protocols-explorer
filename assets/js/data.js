/** Data embedded in index.html by the Rust builder. */
export function readData() {
    const el = document.getElementById('ppe-data');
    if (!el || !el.textContent)
        return { ports: [], flows: [] };
    return JSON.parse(el.textContent);
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export function protoLabel(p) {
    return p === 'tcp' ? 'TCP' : p === 'udp' ? 'UDP' : 'TCP+UDP';
}
let toastTimer = 0;
export function toast(msg) {
    const t = $('.toast');
    if (!t)
        return;
    t.textContent = msg;
    t.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('show'), 1800);
}
