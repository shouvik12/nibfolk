// Reads "$1,299", "4.5k", "12 MB", "3 days ago" or "12 Mar 2026" as something sortable.
//#if sort
function parseValue(text, type) {
  let t = String(text ?? "").trim();
  if (!t || /^([-–—]|n\/a)$/i.test(t)) return null;
  if (type === "number") {
    if (!/\d/.test(t)) return t.split(/[★⭐]/).length - 1 || null;
    if (/\d,\d{1,2}(?![\d,.])/.test(t)) t = t.replace(/\.(?=\d{3})/g, "").replace(",", ".");
    else t = t.replace(/(\d)[,\u00a0\u202f'](?=\d)/g, "$1");
    const m = t.match(/([-−]\s*)?[^\d\s.\-−]{0,3}\s*(\d*\.?\d+)\s*([a-z]+)?/i);
    const unit = { k: 1e3, m: 1e6, b: 1e9, bn: 1e9, lakh: 1e5, cr: 1e7, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };
    return (m[1] ? -1 : 1) * parseFloat(m[2]) * (unit[(m[3] || "").toLowerCase()] || 1);
  }
  if (/^(just )?now|^today/i.test(t)) return Date.now();
  if (/^yesterday/i.test(t)) return Date.now() - 864e5;
  const ago = t.match(/(\d+|an?)\s*(mo|s|m|h|d|w|y)[a-z]*\s+ago/i);
  if (ago) {
    const secs = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, mo: 2629800, y: 31557600 };
    // 1 only for "a"/"an"; a written number counts as itself, so 0 stays 0.
    return Date.now() - (/^\d/.test(ago[1]) ? +ago[1] : 1) * secs[ago[2].toLowerCase()] * 1000;
  }
  // (?<!\d) stops an ISO date like 2026-03-12 matching as 26-03-12 (26 Mar 2012);
  // it then falls through to Date.parse below, which reads it correctly.
  const dmy = type === "dmy" && t.match(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (dmy) return Date.UTC(dmy[3].length < 3 ? 2000 + +dmy[3] : +dmy[3], dmy[2] - 1, +dmy[1]);
  t = t.replace(/(\d)(st|nd|rd|th)\b/i, "$1");
  t = t.slice(Math.max(0, t.search(/\d|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i)));
  const time = Date.parse(/\d{4}|\d[/.-]\d/.test(t) ? t : t + " 2000");
  return isNaN(time) ? null : time;
}

function sortChoices(fields) {
  const words = { text: ["A to Z", "Z to A"], number: ["low to high", "high to low"], date: ["oldest first", "newest first"] };
  return fields.filter((f) => f.sort).flatMap((f) =>
    ["asc", "desc"].map((dir, i) => ({ value: f.key + ":" + dir, label: f.label + ", " + (words[f.type] || words.date)[i] })));
}

//#end
//#if filter
function choices(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

//#end
// Search, then filter, then sort, then cut to a page. Rows with no value sort last.
function runList(rows, read, opts, state) {
  let out = rows;
  //#if search
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  const searched = opts.fields.filter((f) => f.search);
  out = out.filter((row) => {
    const text = searched.map((f) => read(row, f) ?? "").join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  //#end
  //#if filter
  out = out.filter((row) => opts.fields.every((f) => !state.picks[f.key] || read(row, f) === state.picks[f.key]));
  //#end
  //#if sort
  const [key, dir] = state.sort.split(":");
  const by = opts.fields.find((f) => f.key === key);
  if (by) {
    const flip = dir === "desc" ? -1 : 1;
    const text = by.type === "text";
    out = out
      .map((row) => [row, text ? read(row, by) || null : parseValue(read(row, by), by.type)])
      .sort(([, a], [, b]) => {
        if (a === null || b === null) return (a === null) - (b === null);
        return flip * (text ? a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }) : a - b);
      })
      .map(([row]) => row);
  }
  //#end
  const size = opts.pageSize || out.length || 1;
  const pages = Math.max(1, Math.ceil(out.length / size));
  const page = Math.min(state.page, pages);
  const from = opts.more ? 0 : (page - 1) * size;
  return { rows: out.slice(from, page * size), total: out.length, from, page, pages };
}

function countText({ rows, total, from }) {
  if (!total) return "No matches";
  return rows.length === total ? total + (total === 1 ? " item" : " items") : from + 1 + "–" + (from + rows.length) + " of " + total;
}
//#if numbers

function pageNumbers(page, pages) {
  const all = Array.from({ length: pages }, (_, i) => i + 1);
  if (pages < 6) return all;
  return all
    .filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2)
    .flatMap((n, i, kept) => (i && n - kept[i - 1] > 1 ? ["…", n] : [n]));
}
//#end
