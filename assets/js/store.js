/** localStorage helpers that never throw (private mode, blocked storage, previews). */
const PREFIX = 'ppe:';
export function load(key, fallback) {
    try {
        const raw = window.localStorage.getItem(PREFIX + key);
        return raw === null ? fallback : JSON.parse(raw);
    }
    catch {
        return fallback;
    }
}
export function save(key, value) {
    try {
        window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    }
    catch {
        /* storage unavailable: progress lives for this visit only */
    }
}
