// Draws DawaSaathi's page and wires its forms. Every button calls a method on App.page,
// the same methods the assistant calls through site-actions.js, so what the assistant
// does shows up here at once.
import { App } from "./script.js";

const $ = (sel, root = document) => root.querySelector(sel);

/** Make an element with text, never HTML. */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (key === "class") {
      node.className = value;
    } else if (key.startsWith("on")) {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const rupee = (v) => (v === null || v === undefined ? "—" : `₹${Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const TIER_LABEL = {
  same: ["Same medicine", "tier-same"],
  check: ["Close, but check", "tier-check"],
  related: ["Related only", "tier-related"],
};

class PageView {
  static start(page) {
    PageView.page = page;
    PageView.drawStats(page);
    // Subscribe before wiring the search, so a linked search (?q=) is drawn too.
    page.subscribe((kind) => {
      if (kind === "search" && page.lastSearch) {
        PageView.drawResults(page.lastSearch);
      }
      if (kind === "list") {
        PageView.drawList(page.listState());
      }
    });
    PageView.drawList(page.listState());
    PageView.wireSearch(page);
    document.body.classList.add("ready");
  }

  static drawStats(page) {
    const info = page.info();
    const molecules = page.catalog.baseNames.length;
    $("#stat-products").textContent = info.data.products.toLocaleString("en-IN");
    $("#stat-molecules").textContent = molecules.toLocaleString("en-IN");
    $("#stat-date").textContent = new Date(`${info.data.retrieved}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    for (const node of document.querySelectorAll("[data-product-count]")) {
      node.textContent = info.data.products.toLocaleString("en-IN");
    }
  }

  static wireSearch(page) {
    const form = $("#search-form");
    const input = $("#search-input");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = page.search(input.value, 6);
      if (!result.ok) {
        PageView.showSearchError(result.reason);
      }
    });
    for (const chip of document.querySelectorAll("[data-example]")) {
      chip.addEventListener("click", () => {
        input.value = chip.dataset.example;
        const result = page.search(input.value, 6);
        if (!result.ok) {
          PageView.showSearchError(result.reason);
        }
        $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    // A link such as /?q=Telmisartan+40#find opens with that search done, so other sites
    // and pharmacists can link straight to a result. The page never writes the visitor's
    // own searches into the address.
    const linked = new URLSearchParams(location.search).get("q");
    if (linked && linked.trim().length >= 3 && linked.length <= 200) {
      input.value = linked.trim();
      const result = page.search(input.value, 6);
      if (!result.ok) {
        PageView.showSearchError(result.reason);
      }
    }
  }

  static showSearchError(reason) {
    const box = $("#results");
    box.replaceChildren(el("p", { class: "notice warn", role: "alert" }, reason));
  }

  static drawResults(result) {
    const box = $("#results");
    const u = result.understood || {};
    const pieces = (u.ingredients || []).map((i) => `${titleCase(i.name)}${i.strength ? ` ${i.strength}` : ""}${i.spellingCorrected ? ` (read "${i.typed}" as ${i.name})` : ""}`);
    const read = el("div", { class: "understood" },
      el("span", { class: "understood-label" }, "We read"),
      el("strong", {}, pieces.length ? pieces.join(" + ") : "no ingredient we know"),
      u.form ? el("span", { class: "pill" }, u.form) : null,
      u.release ? el("span", { class: "pill" }, u.release) : null,
    );
    const nodes = [read];
    if (u.brandHint) {
      nodes.push(el("p", { class: "notice info" },
        el("strong", {}, `"${result.query}" looks like a brand. `),
        `Its usual composition is ${u.brandHint.composition}. `,
        u.brandHint.note));
    }
    if (result.unresolved && result.unresolved.length) {
      nodes.push(el("p", { class: "notice warn" }, `Not in the Jan Aushadhi list: ${result.unresolved.join(", ")}. If that is a brand, type the composition printed under it.`));
    }
    if (!result.results.length) {
      nodes.push(el("p", { class: "empty" }, result.hint || "No match in the Jan Aushadhi list."));
      box.replaceChildren(...nodes);
      return;
    }
    nodes.push(el("p", { class: "result-count" }, `${result.totalMatches} product${result.totalMatches === 1 ? "" : "s"} share an ingredient. Best matches first.`));
    const grid = el("div", { class: "result-grid" });
    for (const r of result.results) {
      grid.append(PageView.resultCard(r));
    }
    nodes.push(grid);
    box.replaceChildren(...nodes);
  }

  static resultCard(r) {
    const [label, cls] = TIER_LABEL[r.tier];
    const card = el("article", { class: `result-card ${cls}`, "data-drug-code": r.drugCode });
    const head = el("header", {},
      el("span", { class: `tier ${cls}` }, label),
      el("span", { class: "code" }, `Drug code ${r.drugCode}`));
    const name = el("h3", {}, r.genericName);
    const price = el("div", { class: "price-row" },
      el("div", {}, el("span", { class: "price" }, r.mrp === null ? "MRP under process" : rupee(r.mrp)), el("span", { class: "pack" }, ` for ${r.unitSize}`)),
      r.pricePerDose !== null ? el("div", { class: "per-dose" }, `${rupee(r.pricePerDose)} per ${r.form === "capsule" ? "capsule" : "tablet"}`) : null);
    const meta = el("p", { class: "meta" }, r.group);
    const diffs = r.differences.length
      ? el("ul", { class: "diffs" }, r.differences.map((d) => el("li", {}, d)))
      : el("p", { class: "ok-line" }, "✓ Same ingredients, strength, form and release type as you asked.");
    const compare = PageView.compareForm(r);
    const actions = el("div", { class: "card-actions" },
      el("button", {
        type: "button",
        class: "btn small",
        onclick: () => {
          const res = PageView.page.addToList({ drugCode: r.drugCode, dosesPerDay: 1 });
          PageView.flash(card, res.ok ? "Added to your list." : res.reason, !res.ok);
        },
      }, "Add to my list"),
      r.pricePerDose !== null ? el("button", {
        type: "button",
        class: "btn small ghost",
        "aria-expanded": "false",
        onclick: (event) => {
          const open = compare.hidden;
          compare.hidden = !open;
          event.currentTarget.setAttribute("aria-expanded", String(open));
          if (open) {
            compare.querySelector("input").focus();
          }
        },
      }, "Compare with my brand") : null);
    card.append(head, name, price, meta, diffs, actions, compare);
    return card;
  }

  static compareForm(r) {
    const out = el("div", { class: "compare-out", "aria-live": "polite" });
    const id = `c${r.drugCode}`;
    const form = el("form", { class: "compare", hidden: true },
      el("p", { class: "compare-help" }, "From your own strip or bottle:"),
      el("div", { class: "fields" },
        el("label", { for: `${id}-mrp` }, "MRP ₹", el("input", { id: `${id}-mrp`, name: "mrp", type: "number", min: "0.01", step: "0.01", required: true, inputmode: "decimal", placeholder: "e.g. 98.50" })),
        el("label", { for: `${id}-pack` }, "Tablets in pack", el("input", { id: `${id}-pack`, name: "pack", type: "number", min: "1", step: "1", required: true, inputmode: "numeric", placeholder: "e.g. 15" })),
        el("label", { for: `${id}-doses` }, "Doses a day", el("input", { id: `${id}-doses`, name: "doses", type: "number", min: "0.5", max: "12", step: "0.5", value: "1", required: true }))),
      el("div", { class: "compare-actions" },
        el("button", { type: "submit", class: "btn small" }, "Work out my saving"),
        el("button", {
          type: "button",
          class: "btn small ghost",
          onclick: () => {
            const f = form.elements;
            const res = PageView.page.addToList({ drugCode: r.drugCode, dosesPerDay: Number(f.doses.value), brandMrp: f.mrp.value ? Number(f.mrp.value) : null, brandPackCount: f.pack.value ? Number(f.pack.value) : null });
            out.replaceChildren(el("p", { class: res.ok ? "notice ok" : "notice warn" }, res.ok ? "Saved to your list with your brand's price." : res.reason));
          },
        }, "Save to my list")),
      out);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const f = form.elements;
      const res = PageView.page.comparePrice(r.drugCode, Number(f.mrp.value), Number(f.pack.value), Number(f.doses.value));
      if (!res.ok) {
        out.replaceChildren(el("p", { class: "notice warn" }, res.reason));
        return;
      }
      const pct = Math.max(Math.min(res.savingPercent, 100), -100);
      out.replaceChildren(
        el("div", { class: "saving" },
          el("div", { class: "saving-big" }, res.perMonth.saving >= 0 ? `Save ${rupee(res.perMonth.saving)} a month` : `Jan Aushadhi costs ${rupee(-res.perMonth.saving)} more a month`),
          el("div", { class: "bars", role: "img", "aria-label": `Brand ${rupee(res.brand.perDose)} per dose, Jan Aushadhi ${rupee(res.janAushadhi.perDose)} per dose` },
            el("div", { class: "bar brand", style: "--w:100%" }, el("span", {}, `Your brand ${rupee(res.brand.perDose)}/dose`)),
            el("div", { class: "bar jan", style: `--w:${Math.max(4, 100 - pct)}%` }, el("span", {}, `Jan Aushadhi ${rupee(res.janAushadhi.perDose)}/dose`))),
          el("p", { class: "small" }, `${res.savingPercent}% less per dose. ${res.note}`)));
    });
    return form;
  }

  static flash(card, text, warn) {
    let note = card.querySelector(".flash");
    if (!note) {
      note = el("p", { class: "flash", role: "status" });
      card.append(note);
    }
    note.className = `flash ${warn ? "warn" : "ok"}`;
    note.textContent = text;
  }

  static drawList(state) {
    const box = $("#list-body");
    $("#list-count").textContent = state.count ? `${state.count} medicine${state.count === 1 ? "" : "s"}` : "empty";
    if (!state.count) {
      box.replaceChildren(el("p", { class: "empty" }, "Your list is empty. Add medicines from the search results, or ask the assistant to read a prescription for you."));
      $("#list-totals").replaceChildren();
      return;
    }
    const table = el("table", { class: "list-table" },
      el("thead", {}, el("tr", {},
        el("th", { scope: "col" }, "Jan Aushadhi product"),
        el("th", { scope: "col" }, "Doses/day"),
        el("th", { scope: "col", class: "num" }, "Jan Aushadhi / 30 days"),
        el("th", { scope: "col", class: "num" }, "Your brand / 30 days"),
        el("th", { scope: "col", class: "num" }, "Saving"),
        el("th", { scope: "col" }, el("span", { class: "sr-only" }, "Remove")))),
      el("tbody", {}, state.items.map((row) => el("tr", {},
        el("td", {}, el("strong", {}, row.genericName), el("div", { class: "small" }, `Code ${row.drugCode} · ${row.unitSize} · ${row.mrp === null ? "MRP under process" : rupee(row.mrp)}`)),
        el("td", {}, String(row.dosesPerDay)),
        el("td", { class: "num" }, rupee(row.janAushadhiPer30Days)),
        el("td", { class: "num" }, row.brand ? rupee(row.brand.per30Days) : el("span", { class: "muted" }, "not given")),
        el("td", { class: "num saving-cell" }, row.brand ? rupee(row.brand.saving30Days) : "—"),
        el("td", {}, el("button", {
          type: "button",
          class: "icon-btn",
          "aria-label": `Remove ${row.genericName}`,
          onclick: () => PageView.page.removeFromList(row.drugCode),
        }, "✕"))))));
    box.replaceChildren(table);
    const t = state.totals;
    // replaceChildren would print a null as the text "null", so leave the missing rows out.
    $("#list-totals").replaceChildren(...[
      el("div", { class: "total" }, el("span", {}, "Jan Aushadhi, 30 days"), el("strong", {}, rupee(t.janAushadhiPer30Days))),
      t.brandPer30Days !== null ? el("div", { class: "total" }, el("span", {}, `Your brands, 30 days (${t.withBrandPrices} with prices)`), el("strong", {}, rupee(t.brandPer30Days))) : null,
      t.saving30Days !== null ? el("div", { class: "total big" }, el("span", {}, "You could save"), el("strong", {}, `${rupee(t.saving30Days)} a month · ${rupee(t.savingPerYear)} a year`)) : null,
    ].filter(Boolean));
  }
}

function titleCase(s) {
  return String(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function wireListButtons() {
  $("#print-list").addEventListener("click", () => window.print());
  const clear = $("#clear-list");
  clear.addEventListener("click", () => {
    const page = App.page;
    if (!page || !page.list.length) {
      return;
    }
    // Clearing cannot be undone, so ask in place first.
    const bar = $("#clear-confirm");
    bar.hidden = false;
    $("#clear-confirm-text").textContent = `Remove all ${page.list.length} medicine${page.list.length === 1 ? "" : "s"} from your list? This cannot be undone.`;
    $("#clear-yes").focus();
  });
  $("#clear-yes").addEventListener("click", () => {
    App.page.clearList(App.page.version);
    $("#clear-confirm").hidden = true;
    clear.focus();
  });
  $("#clear-no").addEventListener("click", () => {
    $("#clear-confirm").hidden = true;
    clear.focus();
  });
}

App.ready
  .then((page) => {
    wireListButtons();
    PageView.start(page);
  })
  .catch((error) => {
    console.error(error);
    const box = document.querySelector("#results");
    if (box) {
      box.replaceChildren(el("p", { class: "notice warn", role: "alert" }, "The medicine list could not load. Reload the page to try again."));
    }
  });
