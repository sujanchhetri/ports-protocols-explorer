//! Builds `index.html` from `data/ports.toml`, `data/flows.toml` and `templates/page.html`.
//!
//!     cargo run --release            # build index.html
//!     cargo run --release -- --check # fail if index.html is out of date (CI)

use serde::Deserialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt::Write as _;
use std::{env, fs, process};

const PORTS: &str = "data/ports.toml";
const FLOWS: &str = "data/flows.toml";
const TEMPLATE: &str = "templates/page.html";
const OUTPUT: &str = "index.html";
const REPO: &str = "https://github.com/sujanchhetri/ports-protocols-explorer";
const IANA_SEARCH: &str = "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=";
const IANA_REGISTRY: &str = "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml";

const PROTOS: [&str; 3] = ["tcp", "udp", "both"];
const IANA_PROTOS: [&str; 3] = ["tcp", "udp", "sctp"];
const ENCS: [&str; 3] = ["plain", "secure", "mixed"];

/// Hosts a source link may point at: the RFC Editor, man7.org and the projects' own documentation.
const SOURCE_HOSTS: [&str; 19] = [
    "www.rfc-editor.org",
    "www.iana.org",
    "man7.org",
    "learn.microsoft.com",
    "openvpn.net",
    "docs.oasis-open.org",
    "upnp.org",
    "docs.docker.com",
    "dev.mysql.com",
    "www.postgresql.org",
    "www.rabbitmq.com",
    "redis.io",
    "support.xerox.com",
    "git-scm.com",
    "docs.memcached.org",
    "www.mongodb.com",
    "tailscale.com",
    "www.wireguard.com",
    "community.openvpn.net",
];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PortFile {
    category: Vec<Category>,
    port: Vec<Port>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Category {
    id: String,
    label: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    t: String,
    u: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Port {
    port: i64,
    proto: String,
    name: String,
    iana_name: String,
    iana: Vec<String>,
    cat: String,
    enc: String,
    what: String,
    secure: String,
    risk: String,
    spec: Option<String>,
    spec_title: Option<String>,
    #[serde(default)]
    more: Vec<Link>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FlowFile {
    flow: Vec<Flow>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Node {
    id: String,
    label: String,
    sub: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Step {
    from: String,
    to: String,
    label: String,
    note: String,
    cite: String,
    state: Option<String>,
    #[serde(default)]
    both: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Flow {
    id: String,
    title: String,
    tagline: String,
    port: String,
    proto: String,
    sources: Vec<Link>,
    nodes: Vec<Node>,
    step: Vec<Step>,
}

fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            // Keeps data from ever looking like a template slot.
            '{' => out.push_str("&#123;"),
            '}' => out.push_str("&#125;"),
            _ => out.push(ch),
        }
    }
    out
}

/// JSON string literal, safe to embed inside a <script> element.
fn js(s: &str) -> String {
    let mut out = String::from("\"");
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            '\t' => out.push_str("\\t"),
            '<' => out.push_str("\\u003c"),
            '>' => out.push_str("\\u003e"),
            '&' => out.push_str("\\u0026"),
            '{' => out.push_str("\\u007b"),
            '}' => out.push_str("\\u007d"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !s.starts_with('-')
        && !s.ends_with('-')
}

fn host_of(u: &str) -> &str {
    u.trim_start_matches("https://").split('/').next().unwrap_or("")
}

fn check_url(errors: &mut Vec<String>, what: &str, u: &str) {
    if !u.starts_with("https://") {
        errors.push(format!("{what}: link must start with https:// (got {u:?})"));
    } else if !SOURCE_HOSTS.contains(&host_of(u)) {
        errors.push(format!(
            "{what}: {:?} isn't an allowed source host. Use the RFC Editor or the project's official docs (allowed: {})",
            host_of(u),
            SOURCE_HOSTS.join(", ")
        ));
    } else if u.contains(char::is_whitespace) {
        errors.push(format!("{what}: link contains whitespace"));
    }
}

/// The transports a `proto` value covers.
fn transports(proto: &str) -> &'static [&'static str] {
    match proto {
        "tcp" => &["tcp"],
        "udp" => &["udp"],
        "both" => &["tcp", "udp"],
        _ => &[],
    }
}

/// Anchor id for a port: `p-443`, or `p-443-udp` when the same number appears more than once.
fn port_id(p: &Port, counts: &HashMap<i64, usize>) -> String {
    if counts.get(&p.port).copied().unwrap_or(0) > 1 {
        format!("p-{}-{}", p.port, p.proto)
    } else {
        format!("p-{}", p.port)
    }
}

fn validate(pf: &PortFile, ff: &FlowFile) -> Result<(), String> {
    let mut errors: Vec<String> = Vec::new();

    let mut cats = HashSet::new();
    for c in &pf.category {
        if !is_slug(&c.id) {
            errors.push(format!("category id {:?} must be lowercase letters, digits and '-'", c.id));
        }
        if !cats.insert(c.id.as_str()) {
            errors.push(format!("category {:?} is listed twice", c.id));
        }
        if c.label.trim().is_empty() {
            errors.push(format!("category {:?} needs a label", c.id));
        }
    }

    let mut seen: HashMap<(i64, &str), &str> = HashMap::new();
    let mut prev = 0i64;
    for p in &pf.port {
        let at = format!("port {} ({})", p.port, p.name);
        if !(1..=65535).contains(&p.port) {
            errors.push(format!("{at}: port must be between 1 and 65535"));
        }
        if p.port < prev {
            errors.push(format!("{at}: keep ports in ascending order (comes after {prev})"));
        }
        prev = p.port;
        if !PROTOS.contains(&p.proto.as_str()) {
            errors.push(format!("{at}: proto must be one of {} (got {:?})", PROTOS.join(", "), p.proto));
        }
        for t in transports(&p.proto) {
            if let Some(other) = seen.insert((p.port, t), &p.name) {
                errors.push(format!("{at}: {}/{t} is already used by {other:?} (port + transport must be unique)", p.port));
            }
        }
        let mut iset = HashSet::new();
        for t in &p.iana {
            if !IANA_PROTOS.contains(&t.as_str()) {
                errors.push(format!("{at}: iana transports must be tcp, udp or sctp (got {t:?})"));
            }
            if !iset.insert(t.as_str()) {
                errors.push(format!("{at}: iana lists {t:?} twice"));
            }
        }
        if p.iana.is_empty() != p.iana_name.trim().is_empty() {
            errors.push(format!("{at}: iana_name and iana go together: both empty (not registered) or both filled"));
        }
        if !cats.contains(p.cat.as_str()) {
            errors.push(format!("{at}: unknown category {:?}", p.cat));
        }
        if !ENCS.contains(&p.enc.as_str()) {
            errors.push(format!("{at}: enc must be one of {} (got {:?})", ENCS.join(", "), p.enc));
        }
        for (field, v) in [("name", &p.name), ("what", &p.what), ("secure", &p.secure), ("risk", &p.risk)] {
            if v.trim().is_empty() {
                errors.push(format!("{at}: {field} is empty"));
            }
        }
        match (&p.spec, &p.spec_title) {
            (Some(u), Some(t)) => {
                check_url(&mut errors, &format!("{at} spec"), u);
                if t.trim().is_empty() {
                    errors.push(format!("{at}: spec_title is empty"));
                }
            }
            (None, None) => {}
            _ => errors.push(format!("{at}: spec and spec_title go together")),
        }
        for l in &p.more {
            check_url(&mut errors, &format!("{at} more"), &l.u);
            if l.t.trim().is_empty() {
                errors.push(format!("{at}: a `more` link has no title"));
            }
        }
    }
    for c in &pf.category {
        if !pf.port.iter().any(|p| p.cat == c.id) {
            errors.push(format!("category {:?} has no ports", c.id));
        }
    }
    if pf.port.len() < 4 {
        errors.push("the quiz needs at least four ports".into());
    }

    let mut fids = HashSet::new();
    for f in &ff.flow {
        let at = format!("flow {:?}", f.id);
        if !is_slug(&f.id) {
            errors.push(format!("{at}: id must be lowercase letters, digits and '-' (it becomes #f-{})", f.id));
        }
        if !fids.insert(f.id.as_str()) {
            errors.push(format!("{at}: id is used twice"));
        }
        for (field, v) in [("title", &f.title), ("tagline", &f.tagline), ("port", &f.port), ("proto", &f.proto)] {
            if v.trim().is_empty() {
                errors.push(format!("{at}: {field} is empty"));
            }
        }
        if f.sources.is_empty() {
            errors.push(format!("{at}: cite at least one source"));
        }
        for l in &f.sources {
            check_url(&mut errors, &format!("{at} source"), &l.u);
        }
        if !(2..=5).contains(&f.nodes.len()) {
            errors.push(format!("{at}: needs 2 to 5 nodes (has {})", f.nodes.len()));
        }
        let mut nids = HashSet::new();
        for n in &f.nodes {
            if !is_slug(&n.id) || !nids.insert(n.id.as_str()) {
                errors.push(format!("{at}: node id {:?} must be a unique slug", n.id));
            }
            if n.label.trim().is_empty() {
                errors.push(format!("{at}: node {:?} needs a label", n.id));
            }
        }
        if f.step.len() < 2 {
            errors.push(format!("{at}: needs at least two steps"));
        }
        for (i, s) in f.step.iter().enumerate() {
            let sat = format!("{at} step {}", i + 1);
            if !nids.contains(s.from.as_str()) {
                errors.push(format!("{sat}: from = {:?} isn't one of the flow's nodes", s.from));
            }
            if !nids.contains(s.to.as_str()) {
                errors.push(format!("{sat}: to = {:?} isn't one of the flow's nodes", s.to));
            }
            if s.from == s.to {
                errors.push(format!("{sat}: from and to are the same node"));
            }
            for (field, v) in [("label", &s.label), ("note", &s.note), ("cite", &s.cite)] {
                if v.trim().is_empty() {
                    errors.push(format!("{sat}: {field} is empty"));
                }
            }
        }
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join("\n  • "))
    }
}

fn proto_label(p: &str) -> &'static str {
    match p {
        "tcp" => "TCP",
        "udp" => "UDP",
        _ => "TCP+UDP",
    }
}

fn enc_label(e: &str) -> &'static str {
    match e {
        "secure" => "encrypted",
        "plain" => "cleartext",
        _ => "can encrypt",
    }
}

fn range_of(port: i64) -> &'static str {
    match port {
        0..=1023 => "system",
        1024..=49151 => "user",
        _ => "dynamic",
    }
}

fn link(t: &str, u: &str) -> String {
    format!("<a href=\"{}\" target=\"_blank\" rel=\"noopener\">{}</a>", esc(u), esc(t))
}

fn render(pf: &PortFile, ff: &FlowFile) -> BTreeMap<&'static str, String> {
    let mut out = BTreeMap::new();
    let cat_label: HashMap<&str, &str> = pf.category.iter().map(|c| (c.id.as_str(), c.label.as_str())).collect();
    let mut counts: HashMap<i64, usize> = HashMap::new();
    for p in &pf.port {
        *counts.entry(p.port).or_default() += 1;
    }

    // Category filter chips.
    let mut chips = String::from("<button class=\"chip on\" type=\"button\" data-cat=\"all\" aria-pressed=\"true\">All</button>");
    for c in &pf.category {
        let n = pf.port.iter().filter(|p| p.cat == c.id).count();
        let _ = write!(
            chips,
            "<button class=\"chip\" type=\"button\" data-cat=\"{id}\" aria-pressed=\"false\">{l} <span>{n}</span></button>",
            id = esc(&c.id),
            l = esc(&c.label)
        );
    }
    out.insert("CAT_CHIPS", chips);

    // Port rows.
    let mut rows = String::new();
    for (i, p) in pf.port.iter().enumerate() {
        let id = port_id(p, &counts);
        let iana_line = if p.iana.is_empty() {
            "<b>IANA:</b> not in the registry".to_string()
        } else {
            format!("<b>IANA:</b> <code>{}</code> on {}", esc(&p.iana_name), esc(&p.iana.join(" · ")))
        };
        let mut srcs = String::new();
        let iana_title = if p.iana.is_empty() {
            format!("IANA registry search for {} (no entry)", p.port)
        } else {
            format!("IANA registry · port {}", p.port)
        };
        let _ = write!(srcs, "<li>{}</li>", link(&iana_title, &format!("{IANA_SEARCH}{}", p.port)));
        if let (Some(u), Some(t)) = (&p.spec, &p.spec_title) {
            let _ = write!(srcs, "<li>{}</li>", link(t, u));
        }
        for l in &p.more {
            let _ = write!(srcs, "<li>{}</li>", link(&l.t, &l.u));
        }
        let search = format!("{} {} {} {} {} {}", p.port, p.name, p.iana_name, cat_label.get(p.cat.as_str()).unwrap_or(&""), p.what, proto_label(&p.proto)).to_lowercase();
        let _ = write!(
            rows,
            "<article class=\"prow reveal\" id=\"{id}\" data-port=\"{port}\" data-proto=\"{proto}\" data-cat=\"{cat}\" data-enc=\"{enc}\" data-search=\"{search}\" style=\"--i:{i}\">\
<div class=\"prow-h\"><button class=\"prow-btn\" type=\"button\" aria-expanded=\"false\" aria-controls=\"{id}-d\">\
<span class=\"pnum\">{port}</span><span class=\"pmain\"><span class=\"pname\">{name}</span><span class=\"pmeta\"><span class=\"tp tp-{proto}\">{pl}</span><span class=\"cat\">{cl}</span><span class=\"rng\">{rng}</span></span></span>\
<span class=\"enc enc-{enc}\">{el}</span><span class=\"chev\" aria-hidden=\"true\"></span></button>\
<label class=\"learn\" title=\"Mark as learned\"><input type=\"checkbox\" data-learn=\"{id}\"><span class=\"sr\">Mark port {port} {name} as learned</span><span class=\"tick\" aria-hidden=\"true\"></span></label></div>\
<div class=\"prow-d\" id=\"{id}-d\" hidden><div class=\"pd-grid\"><div><h4>What it's for</h4><p>{what}</p><p class=\"iana\">{iana_line}</p></div>\
<div><h4>Secure it</h4><p>{secure}</p></div><div><h4>If it faces the internet</h4><p>{risk}</p></div></div>\
<div class=\"pd-foot\"><ul class=\"srcs\">{srcs}</ul><a class=\"deep\" href=\"#{id}\">#{id}</a></div></div></article>",
            port = p.port,
            proto = esc(&p.proto),
            cat = esc(&p.cat),
            enc = esc(&p.enc),
            search = esc(&search),
            name = esc(&p.name),
            pl = proto_label(&p.proto),
            cl = esc(cat_label.get(p.cat.as_str()).unwrap_or(&"")),
            rng = range_of(p.port),
            el = enc_label(&p.enc),
            what = esc(&p.what),
            secure = esc(&p.secure),
            risk = esc(&p.risk),
        );
    }
    out.insert("PORT_ROWS", rows);

    // Flow tabs and noscript summaries.
    let mut tabs = String::new();
    for (i, f) in ff.flow.iter().enumerate() {
        let _ = write!(
            tabs,
            "<button class=\"ftab{on}\" type=\"button\" role=\"tab\" id=\"tab-{id}\" data-flow=\"{id}\" aria-selected=\"{sel}\" aria-controls=\"stage\"><span class=\"ft-n\">{n:02}</span><span class=\"ft-t\">{t}</span><span class=\"ft-p\">{proto} · {port}</span></button>",
            on = if i == 0 { " on" } else { "" },
            sel = i == 0,
            id = esc(&f.id),
            n = i + 1,
            t = esc(&f.title),
            proto = esc(&f.proto),
            port = esc(&f.port)
        );
    }
    out.insert("FLOW_TABS", tabs);

    // Sources: IANA, every spec and flow source, de-duplicated, with what cites them.
    let mut src: BTreeMap<String, (String, Vec<String>)> = BTreeMap::new();
    for p in &pf.port {
        let mut add = |u: &str, t: &str| {
            let e = src.entry(u.to_string()).or_insert_with(|| (t.to_string(), Vec::new()));
            let tag = format!("{}", p.port);
            if !e.1.contains(&tag) {
                e.1.push(tag);
            }
        };
        if let (Some(u), Some(t)) = (&p.spec, &p.spec_title) {
            add(u, t);
        }
        for l in &p.more {
            add(&l.u, &l.t);
        }
    }
    for f in &ff.flow {
        for l in &f.sources {
            let e = src.entry(l.u.clone()).or_insert_with(|| (l.t.clone(), Vec::new()));
            e.1.push(format!("{} flow", f.title));
        }
    }
    let mut list = format!(
        "<li>{} <span>every port's registry entry · searched per port</span></li>",
        link("IANA · Service Name and Transport Protocol Port Number Registry", IANA_REGISTRY)
    );
    // RFCs first in number order, then everything else by title.
    let rfc_num = |u: &str| -> Option<u32> {
        let rest = u.strip_prefix("https://www.rfc-editor.org/rfc/rfc")?;
        rest.split('.').next()?.parse().ok()
    };
    let mut ordered: Vec<(&String, &(String, Vec<String>))> = src.iter().collect();
    ordered.sort_by(|(ua, (ta, _)), (ub, (tb, _))| match (rfc_num(ua), rfc_num(ub)) {
        (Some(x), Some(y)) => x.cmp(&y),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => ta.to_lowercase().cmp(&tb.to_lowercase()),
    });
    let mut rfcs = 0;
    for (u, (t, by)) in ordered {
        if host_of(u) == "www.rfc-editor.org" {
            rfcs += 1;
        }
        let _ = write!(list, "<li>{} <span>{}</span></li>", link(t, u), esc(&by.join(" · ")));
    }
    out.insert("SOURCES", list);

    // JSON for the scripts.
    let mut j = String::from("{\"ports\":[");
    for (i, p) in pf.port.iter().enumerate() {
        if i > 0 {
            j.push(',');
        }
        let _ = write!(
            j,
            "{{\"id\":{},\"port\":{},\"proto\":{},\"name\":{},\"cat\":{},\"enc\":{},\"what\":{}}}",
            js(&port_id(p, &counts)),
            p.port,
            js(&p.proto),
            js(&p.name),
            js(&p.cat),
            js(&p.enc),
            js(&p.what)
        );
    }
    j.push_str("],\"flows\":[");
    for (i, f) in ff.flow.iter().enumerate() {
        if i > 0 {
            j.push(',');
        }
        let nodes: Vec<String> = f
            .nodes
            .iter()
            .map(|n| format!("{{\"id\":{},\"label\":{},\"sub\":{}}}", js(&n.id), js(&n.label), js(&n.sub)))
            .collect();
        let steps: Vec<String> = f
            .step
            .iter()
            .map(|s| {
                format!(
                    "{{\"from\":{},\"to\":{},\"label\":{},\"note\":{},\"cite\":{},\"state\":{},\"both\":{}}}",
                    js(&s.from),
                    js(&s.to),
                    js(&s.label),
                    js(&s.note),
                    js(&s.cite),
                    js(s.state.as_deref().unwrap_or("")),
                    s.both
                )
            })
            .collect();
        let sources: Vec<String> = f.sources.iter().map(|l| format!("{{\"t\":{},\"u\":{}}}", js(&l.t), js(&l.u))).collect();
        let _ = write!(
            j,
            "{{\"id\":{},\"title\":{},\"tagline\":{},\"port\":{},\"proto\":{},\"nodes\":[{}],\"steps\":[{}],\"sources\":[{}]}}",
            js(&f.id),
            js(&f.title),
            js(&f.tagline),
            js(&f.port),
            js(&f.proto),
            nodes.join(","),
            steps.join(","),
            sources.join(",")
        );
    }
    j.push_str("]}");
    out.insert("DATA", j);

    let steps: usize = ff.flow.iter().map(|f| f.step.len()).sum();
    out.insert("N_PORTS", pf.port.len().to_string());
    out.insert("N_FLOWS", ff.flow.len().to_string());
    out.insert("N_STEPS", steps.to_string());
    out.insert("N_CATS", pf.category.len().to_string());
    out.insert("N_SOURCES", (src.len() + 1).to_string());
    out.insert("N_RFCS", rfcs.to_string());
    out.insert("N_SECURE", pf.port.iter().filter(|p| p.enc == "secure").count().to_string());
    out.insert("N_PLAIN", pf.port.iter().filter(|p| p.enc == "plain").count().to_string());
    out.insert("REPO", REPO.to_string());
    out
}

fn build() -> Result<(String, usize, usize), String> {
    let raw = fs::read_to_string(PORTS).map_err(|e| format!("can't read {PORTS}: {e}"))?;
    let pf: PortFile = toml::from_str(&raw).map_err(|e| format!("{PORTS} has an error:\n{e}"))?;
    let raw = fs::read_to_string(FLOWS).map_err(|e| format!("can't read {FLOWS}: {e}"))?;
    let ff: FlowFile = toml::from_str(&raw).map_err(|e| format!("{FLOWS} has an error:\n{e}"))?;
    validate(&pf, &ff).map_err(|e| format!("the data needs fixing:\n  • {e}"))?;

    let mut page = fs::read_to_string(TEMPLATE).map_err(|e| format!("can't read {TEMPLATE}: {e}"))?;
    page = page.replace(
        "{{GENERATED_NOTE}}",
        "Generated by the Rust builder from data/ports.toml and data/flows.toml. Do not edit by hand; run `cargo run --release`.",
    );
    for (k, v) in render(&pf, &ff) {
        let slot = format!("{{{{{k}}}}}");
        if !page.contains(&slot) {
            return Err(format!("{TEMPLATE} has no {slot} slot"));
        }
        page = page.replace(&slot, &v);
    }
    if let Some(pos) = page.find("{{") {
        let end = page[pos..].find("}}").map_or((pos + 20).min(page.len()), |e| pos + e + 2);
        return Err(format!("{TEMPLATE} has an unfilled placeholder {}", &page[pos..end]));
    }
    Ok((page, pf.port.len(), ff.flow.len()))
}

fn main() {
    let check = env::args().any(|a| a == "--check");
    match build() {
        Ok((page, n, f)) => {
            if check {
                if fs::read_to_string(OUTPUT).unwrap_or_default() != page {
                    eprintln!("✗ {OUTPUT} is out of date. Run `cargo run --release` and commit the result.");
                    process::exit(1);
                }
                println!("✓ {OUTPUT} is up to date ({n} ports, {f} flows)");
            } else if let Err(e) = fs::write(OUTPUT, page) {
                eprintln!("✗ can't write {OUTPUT}: {e}");
                process::exit(1);
            } else {
                println!("✓ Built {OUTPUT}: {n} ports, {f} flows");
            }
        }
        Err(e) => {
            eprintln!("✗ {e}");
            process::exit(1);
        }
    }
}
