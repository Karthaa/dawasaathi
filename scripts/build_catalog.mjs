// Builds data/catalog.json from the official PMBI "Product & MRP List" CSV snapshot.
// Usage: node scripts/build_catalog.mjs data/source/<file>.csv data/catalog.json
// The catalog keeps the official fields as published (drug code, generic name, unit size,
// MRP, group). Parsing happens in the browser with engine/dawa-engine.js, so the page,
// the agents and the tests all read the same rules.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const [, , src, out] = process.argv;
if (!src || !out) {
  console.error("Usage: node scripts/build_catalog.mjs <source.csv> <catalog.json>");
  process.exit(1);
}

/** Parse one CSV line with quoted fields. */
function parseLine(line) {
  const fields = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      fields.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  fields.push(cur);
  return fields;
}

const raw = readFileSync(src, "utf8");
const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
const header = parseLine(lines[0]);
const expected = ["Sr No", "Drug Code", "Generic Name", "Unit Size", "MRP", "Group Name"];
if (header.join("|") !== expected.join("|")) {
  throw new Error(`Unexpected header: ${header.join("|")}`);
}
const clean = (s) => s.normalize("NFKC").replace(/[\u00a0\u2009\u200b]/g, " ").replace(/\s+/g, " ").trim();
const groups = [];
const items = [];
const seen = new Set();
for (const line of lines.slice(1)) {
  const f = parseLine(line);
  if (f.length !== 6) {
    throw new Error(`Bad row: ${line}`);
  }
  const code = Number.parseInt(f[1], 10);
  if (!Number.isInteger(code) || seen.has(code)) {
    throw new Error(`Bad or duplicate drug code: ${f[1]}`);
  }
  seen.add(code);
  const group = clean(f[5]);
  let gi = groups.indexOf(group);
  if (gi < 0) {
    groups.push(group);
    gi = groups.length - 1;
  }
  const mrp = Number.parseFloat(f[4]);
  items.push([code, clean(f[2]), clean(f[3]), Number.isFinite(mrp) ? mrp : 0, gi]);
}
const catalog = {
  source: {
    title: "Product & MRP List, Pradhan Mantri Bhartiya Janaushadhi Pariyojana (PMBJP)",
    publisher: "Pharmaceuticals & Medical Devices Bureau of India (PMBI), Department of Pharmaceuticals, Government of India",
    url: "https://janaushadhi.gov.in/product-portfolio/product-mrp-list",
    retrieved: "2026-12-21",
    sha256_of_snapshot: createHash("sha256").update(raw).digest("hex"),
    note: "Snapshot of the public list as published, reproduced with attribution. Products with MRP 0 are listed by PMBI as 'under process'. Prices can change: check at the Kendra.",
  },
  fields: ["drugCode", "genericName", "unitSize", "mrp", "group"],
  count: items.length,
  groups,
  items,
};
writeFileSync(out, JSON.stringify(catalog));
console.log(`Wrote ${out}: ${items.length} products, ${groups.length} groups.`);
