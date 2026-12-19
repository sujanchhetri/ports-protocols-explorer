/** Entry point: wires up the flows, the port table, the quiz and the page effects. */
import { $, readData } from './data.js';
import { FlowPlayer } from './flows.js';
import { PortTable } from './ports.js';
import { Quiz } from './quiz.js';
import { heroNet, reveals, counters, scrollUi, onFirstView } from './effects.js';
import { reducedMotion } from './motion.js';
document.documentElement.classList.remove('no-js');
const data = readData();
const table = new PortTable();
const stage = $('#stage');
const player = stage && data.flows.length ? new FlowPlayer(data.flows, stage) : null;
new Quiz(data.ports);
heroNet(data.ports.map((p) => String(p.port)));
reveals();
counters();
scrollUi();
let routed = false;
/** Deep links: #p-443 opens a port row, #f-dns opens a flow. */
function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith('p-')) {
        routed = table.open(h) || routed;
    }
    else if (h.startsWith('f-') && player) {
        if (player.open(h.slice(2))) {
            routed = true;
            $('#flows')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
            void player.play();
        }
    }
}
window.addEventListener('hashchange', route);
// wait a frame so layout (and the stage size) is settled before scrolling
requestAnimationFrame(() => {
    route();
    // first visit to the flows section starts the DNS walkthrough by itself
    if (player && !routed && !reducedMotion())
        onFirstView($('#stage'), () => void player.play());
});
