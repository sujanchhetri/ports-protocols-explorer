<div align="center">

# 🔌 Ports & Protocols Explorer

**An interactive explorer of 64 network ports and 6 protocol walkthroughs (DNS, TCP, TLS 1.3, DHCP, SSH, HTTP), with glowing packets crossing a network diagram, a searchable port table, a quiz and every fact linked to IANA and the RFCs.**

[![Live site](https://img.shields.io/badge/live-sujanchhetri.github.io%2Fports--protocols--explorer-3ee6ff?style=for-the-badge&labelColor=060a14)](https://sujanchhetri.github.io/ports-protocols-explorer/)

![Rust](https://img.shields.io/badge/Rust-builder-000?logo=rust)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/hosted%20on-GitHub%20Pages-222?logo=github)
![Check](https://github.com/sujanchhetri/ports-protocols-explorer/actions/workflows/check.yml/badge.svg)
![Visitors](https://hits.sh/sujanchhetri.github.io/ports-protocols-explorer.svg?label=visitors&color=3ee6ff)

<img src="assets/preview-desktop.png" alt="Ports & Protocols Explorer on desktop" width="720">

</div>

## What's on it

- **6 animated packet flows**, each message in the order its RFC describes, with the section cited:
  DNS lookup (stub → recursive → root → TLD → authoritative) · TCP three-way handshake and close · TLS 1.3 full handshake · DHCP DORA · SSH from connect to shell · HTTP/1.1 request and response.
- **Network-diagram stage** in SVG: nodes light up as sender and receiver, a glowing packet with a trail crosses the wire, two packets pass each other for messages both sides send. Play / pause, step forward and back, restart, speed, ← → keys, and a clickable sequence list. TCP shows connection states after each step.
- **64 ports** from FTP to WireGuard. Each row has what it's for, the secure alternative (or how to encrypt it), what to think about before exposing it to the internet, its IANA service name and registered transports, and links to its IANA registry entry and RFC or official docs.
- **Search and filters:** number, name or purpose; TCP / UDP; encrypted / cleartext; 13 categories; "hide learned".
- **Learned ticks** per port with a progress ring in the header, saved in `localStorage`.
- **"What's this port?" quiz:** port → service, service → port, or mixed. Score, streak and best streak saved in `localStorage`. Keys 1–4 answer.
- **Deep links:** `#p-443` opens and highlights a port, `#f-dns` opens and plays a flow.
- **Motion:** live network canvas in the hero, counters, reveal-on-scroll, scroll progress bar, answer bursts. All of it respects `prefers-reduced-motion`.
- **Sources section** listing all 81 sources: the IANA registry, 52 RFCs from the RFC Editor and the projects' own docs.

<p align="center"><img src="assets/preview-flow.png" alt="The TLS 1.3 handshake mid-animation" width="720"></p>
<p align="center"><img src="assets/preview-mobile.png" alt="Mobile view with port 443 opened" width="260"></p>

## How it's built

```
data/ports.toml        ← categories and ports: transport, IANA name, purpose, secure alternative, risk, sources
data/flows.toml        ← flows: nodes and ordered steps (from, to, label, note, RFC section)
templates/page.html    ← layout and styles with {{PLACEHOLDER}} slots
src/main.rs            ← Rust builder: validates the data and writes index.html
ts/*.ts                ← TypeScript: packet animation, port table, quiz, effects, storage
assets/js/             ← compiled JavaScript (committed, served by Pages)
```

The Rust builder checks the data before writing `index.html`:

- ports are 1–65535, in ascending order, and transport is `tcp`, `udp` or `both`;
- **port + transport is unique** (`both` counts as tcp and udp);
- IANA transports are `tcp` / `udp` / `sctp`, and a port with no IANA name has no IANA transports;
- every category exists and is used; encryption is `plain`, `secure` or `mixed`;
- every link is `https://` and on an allowed source host (RFC Editor, IANA, man7.org, or the project's official docs);
- flows have unique ids, 2–5 nodes, and every step's `from` / `to` is one of its nodes.

It escapes every value, embeds the flow and quiz data as JSON, and fails if any `{{PLACEHOLDER}}` is left unfilled. Each port's IANA link is built from its number.

## Add a port

1. Add a `[[port]]` block to `data/ports.toml` in number order:

   ```toml
   [[port]]
   port = 6514
   proto = "tcp"                        # tcp · udp · both
   name = "Syslog over TLS"
   iana_name = "syslog-tls"             # "" if IANA has no entry
   iana = ["tcp"]                       # transports IANA registers ([] if none)
   cat = "ops"                          # a [[category]] id
   enc = "secure"                       # plain · secure · mixed
   what = "What it's for, quoting the spec."
   secure = "The secure alternative or how to encrypt it."
   risk = "What to think about before exposing it."
   spec = "https://www.rfc-editor.org/rfc/rfc5425.html"
   spec_title = "RFC 5425 · TLS Transport Mapping for Syslog"
   more = [{ t = "Another source", u = "https://…" }]   # optional
   ```

2. Rebuild: `cargo run --release` writes `index.html` or tells you what's wrong.

## Add a flow

Add a `[[flow]]` to `data/flows.toml` with `id` (becomes `#f-id`), `title`, `tagline`, `port`, `proto`, `sources`, 2–5 `nodes`, then one `[[flow.step]]` per message:

```toml
[[flow.step]]
from = "c"
to = "s"
label = "ClientHello"
note = "What happens, quoting the RFC."
cite = "RFC 8446 §2"
state = "optional: states after this step"
both = false                         # true sends packets both ways at once
```

## Run it locally

```sh
npm ci && npm run build      # compile TypeScript → assets/js
cargo run --release          # build index.html from the data
python3 -m http.server       # open http://localhost:8000
```

CI (`.github/workflows/check.yml`) type-checks and compiles the TypeScript, fails if the committed JS is stale, and runs `cargo run --release -- --check` to validate the data and confirm `index.html` is current.

## Licence

MIT © Sujan Chhetri · Built by Sujan Chhetri · [Najus Digital](https://najusdigital.com)
