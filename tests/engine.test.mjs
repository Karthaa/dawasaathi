// Checks the matching engine against the real snapshot of the official PMBI list.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Catalog, parseComposition, detectForm, detectRelease } from "../engine/dawa-engine.js";

const catalog = new Catalog(JSON.parse(await readFile(new URL("../data/catalog.json", import.meta.url), "utf8")));

/**
 * The top result for a query.
 */
function top(query) {
  return catalog.search(query, { limit: 3 }).results[0];
}

test("the snapshot has every product of the official list", () => {
  assert.equal(catalog.items.length, 2453);
  assert.equal(catalog.source.retrieved, "2026-12-21");
});

test("common prescriptions match the same product", () => {
  const cases = [
    ["Telmisartan 40", 300],
    ["Atorvastatin 10", 266],
    ["Metformin 500 SR", 372],
    ["Telmisartan 40 + Amlodipine 5", 417],
    ["Amoxycillin 500 + clavulanic acid 125", 39],
    ["Levothyroxine 50 mcg", 1221],
    ["Vitamin D3 60000 IU", 2047],
    ["Paracetamol 500", 23],
    ["Pantoprazole 40 mg + Domperidone 30 mg SR capsule", 465],
  ];
  for (const [query, code] of cases) {
    const result = top(query);
    assert.ok(result, `${query}: no result`);
    assert.equal(result.drugCode, code, `${query} matched ${result.genericName}`);
    assert.equal(result.tier, "same", `${query}: ${JSON.stringify(result.differences)}`);
  }
});

test("a typo in a molecule name still matches", () => {
  assert.equal(top("Atorvastain 10").drugCode, 266);
});

test("well-known brands map to their composition", () => {
  assert.equal(top("Dolo 650").drugCode, 511);
  assert.equal(top("Thyronorm 50").drugCode, 1221);
});

test("an unknown name is reported, never guessed", () => {
  const result = catalog.search("Zyxolophan 20", { limit: 3 });
  assert.deepEqual(result.unresolved, ["zyxolophan"]);
  assert.equal(result.results.filter((r) => r.tier === "same").length, 0);
});

test("a release type the visitor did not name is pointed out", () => {
  const result = top("Pantoprazole 40");
  assert.equal(result.drugCode, 212);
  assert.ok(result.differences.some((d) => d.kind === "release_note"), JSON.stringify(result.differences));
});

test("a different strength is never 'same'", () => {
  const results = catalog.search("Telmisartan 80", { limit: 6 }).results;
  for (const r of results) {
    if (r.tier === "same") {
      assert.match(r.genericName, /80\s*mg/i, `${r.genericName} is not 80 mg`);
    }
  }
});

test("compositions, forms and release types parse", () => {
  const parsed = parseComposition("Pantoprazole 40mg + Domperidone 30mg");
  assert.deepEqual(parsed.ingredients.map((i) => [i.base, i.strength.value, i.strength.unit]), [["pantoprazole", 40, "mg"], ["domperidone", 30, "mg"]]);
  assert.equal(detectForm("Metformin 500 mg SR tablet"), "tablet");
  assert.equal(detectRelease("Metformin 500 mg SR tablet"), "extended release");
  assert.equal(detectRelease("Pantoprazole gastro-resistant tablets"), "delayed release");
  assert.equal(detectRelease("Telmisartan 40 mg"), null);
});

test("price comparison uses the visitor's own MRP and pack", () => {
  const result = catalog.comparePrice(300, 150, 15, 1);
  assert.equal(result.ok, true);
  assert.equal(result.janAushadhi.mrp, 12.38);
  assert.equal(result.perMonth.brand, 300);
  assert.equal(result.perMonth.janAushadhi, 37.14);
  assert.equal(result.perMonth.saving, 262.86);
});
