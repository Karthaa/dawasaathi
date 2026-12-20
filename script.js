// DawaSaathi's page: search the official Jan Aushadhi list, compare prices with the
// visitor's brand, and keep a medicine list. The page's own forms and buttons, the
// assistant's site actions (site-actions.js) and the tests all call the same methods on
// App.page, so a visitor and an agent always get the same answer from the same rules.
import { Catalog } from "./engine/dawa-engine.js";

/**
 * One page object, App.page, holds the catalog and the visitor's medicine list.
 *
 * Operations check their whole input first. They refuse by returning
 * {ok: false, reason, field} and then change nothing. They never move focus or clear
 * what the visitor typed, so the assistant cannot disturb the visitor's own work.
 */
export class Page {
  /**
   * :param catalog: The loaded Catalog.
   * :param storage: A Storage-like object (localStorage in the browser), or null.
   */
  constructor(catalog, storage = null) {
    this.catalog = catalog;
    this.storage = storage;
    this.version = 0;
    this.list = [];
    this.lastSearch = null;
    this.listeners = new Set();
    this.restore();
  }

  /** Links the page and the assistant give visitors. */
  static LINKS = {
    officialList: "https://janaushadhi.gov.in/product-portfolio/product-mrp-list",
    officialKendraLocator: "https://janaushadhi.gov.in/",
    officialHelpline: "1800-180-8080 (PMBJP toll-free)",
    sourceCode: "https://github.com/Karthaa/dawasaathi",
  };

  /** The most medicines a list can hold. */
  static MAX_LIST = 25;

  /**
   * Call fn after every change to the list or the last search.
   */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(kind) {
    for (const fn of this.listeners) {
      try {
        fn(kind, this);
      } catch (error) {
        console.error("Page listener failed", error);
      }
    }
  }

  /**
   * The price of one tablet or capsule, not rounded, or null when the official list has
   * no MRP for it or does not sell it by the unit. Totals use it; the page shows it rounded.
   */
  static exactUnitPrice(item) {
    return item && item.priced && item.pack && item.pack.count ? item.mrp / item.pack.count : null;
  }

  static refusal(reason, field) {
    return field ? { ok: false, reason, field } : { ok: false, reason };
  }

  /**
   * What this site is, where its data comes from and what it cannot do.
   */
  info() {
    const src = this.catalog.source;
    return {
      site: "DawaSaathi",
      purpose: "Finds the Jan Aushadhi (Government of India generic medicine scheme) product with the same active ingredients, strength, dosage form and release type as the medicine on a visitor's strip or prescription, and compares prices.",
      unofficial: "DawaSaathi is an independent open-source project. It is not run by, or affiliated with, PMBI or the Government of India.",
      data: {
        source: src.title,
        publisher: src.publisher,
        url: src.url,
        retrieved: src.retrieved,
        products: this.catalog.items.length,
        productsWithoutPublishedMrp: this.catalog.items.filter((i) => !i.priced).length,
      },
      cannotDo: [
        "Give medical advice, diagnose, or say whether a medicine suits a person. A doctor or pharmacist decides that.",
        "Know the prices of branded medicines. The visitor gives the MRP printed on their own pack.",
        "Tell live stock at real Jan Aushadhi Kendras. The official locator and helpline do that.",
        "Order or deliver medicines, or take payment.",
        "Read photos. Type or paste the text instead.",
      ],
      links: Page.LINKS,
    };
  }

  /**
   * Search the official list for a composition.
   *
   * :param query: Composition or well-known brand, such as "Telmisartan 40 mg tablet".
   * :param limit: Results to return, 1 to 10.
   * :return: The search result, which the page also shows, or a refusal.
   */
  search(query, limit = 6) {
    const text = typeof query === "string" ? query.trim() : "";
    if (text.length < 3) {
      return Page.refusal("Type at least 3 letters of the medicine's composition, as printed on the strip.", "query");
    }
    if (text.length > 200) {
      return Page.refusal("Search one medicine at a time, in under 200 characters.", "query");
    }
    const n = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 10) : 6;
    const found = this.catalog.search(text, { limit: n });
    const result = {
      ok: true,
      query: text,
      understood: found.understood,
      unresolved: found.unresolved,
      totalMatches: found.totalMatches || 0,
      results: found.results.map((r) => ({
        tier: r.tier,
        drugCode: r.drugCode,
        genericName: r.genericName,
        unitSize: r.unitSize,
        mrp: r.priced ? r.mrp : null,
        pricePerDose: r.unitPrice,
        // Worked out from the exact unit price, so the assistant never multiplies a
        // rounded per-dose price. Multiply by doses per day for a dose plan.
        pricePer30DaysAtOneDoseADay: Page.exactUnitPrice(this.catalog.byCode.get(r.drugCode)) === null
          ? null
          : round2(Page.exactUnitPrice(this.catalog.byCode.get(r.drugCode)) * 30),
        group: r.group,
        form: r.form,
        release: r.release,
        differences: r.differences.map((d) => d.text),
      })),
      tiers: {
        same: "Same active ingredients, strength, form and release type.",
        check: "Same active ingredients, but something differs: read the differences.",
        related: "Shares some active ingredients only. Not a substitute.",
      },
    };
    if (!found.results.length) {
      result.hint = found.unresolved.length
        ? `No ingredient called ${found.unresolved.join(", ")} is in the Jan Aushadhi list. If that is a brand name, type the composition printed under it on the strip.`
        : "Nothing in the Jan Aushadhi list matches. Check the spelling of the composition on the strip.";
    }
    this.lastSearch = result;
    this.notify("search");
    return result;
  }

  /**
   * Compare the visitor's brand price with Jan Aushadhi's, per dose and per month.
   */
  comparePrice(drugCode, brandMrp, brandPackCount, dosesPerDay = 1) {
    const code = Number(drugCode);
    if (!Number.isInteger(code) || !this.catalog.byCode.has(code)) {
      return Page.refusal(`There is no Jan Aushadhi product with drug code ${drugCode}. Search first and use a drug code from the results.`, "drugCode");
    }
    const mrp = Number(brandMrp);
    const pack = Number(brandPackCount);
    const doses = Number(dosesPerDay);
    if (!(mrp > 0 && mrp <= 100000)) {
      return Page.refusal("Give the MRP printed on your pack, in rupees.", "brandMrp");
    }
    if (!(Number.isInteger(pack) && pack >= 1 && pack <= 1000)) {
      return Page.refusal("Give how many tablets or capsules your pack holds, as a whole number.", "brandPackCount");
    }
    if (!(doses > 0 && doses <= 12)) {
      return Page.refusal("Doses per day must be more than 0 and at most 12. Once a week is 0.143.", "dosesPerDay");
    }
    return this.catalog.comparePrice(code, mrp, pack, doses);
  }

  /**
   * Add a Jan Aushadhi product to the visitor's list, or update it if it is there.
   */
  addToList({ drugCode, dosesPerDay = 1, brandMrp = null, brandPackCount = null } = {}) {
    const code = Number(drugCode);
    const item = this.catalog.byCode.get(code);
    if (!Number.isInteger(code) || !item) {
      return Page.refusal(`There is no Jan Aushadhi product with drug code ${drugCode}.`, "drugCode");
    }
    const doses = Number(dosesPerDay);
    if (!(doses > 0 && doses <= 12)) {
      return Page.refusal("Doses per day must be more than 0 and at most 12. Once a week is 0.143.", "dosesPerDay");
    }
    const hasBrand = brandMrp !== null && brandMrp !== undefined && brandMrp !== "";
    if (hasBrand) {
      const check = this.comparePrice(code, brandMrp, Number(brandPackCount), doses);
      if (!check.ok) {
        return check;
      }
    }
    const existing = this.list.find((x) => x.drugCode === code);
    if (!existing && this.list.length >= Page.MAX_LIST) {
      return Page.refusal(`The list holds at most ${Page.MAX_LIST} medicines. Remove one first.`);
    }
    const entry = {
      drugCode: code,
      dosesPerDay: doses,
      brandMrp: hasBrand ? Number(brandMrp) : null,
      brandPackCount: hasBrand ? Number(brandPackCount) : null,
    };
    if (existing) {
      Object.assign(existing, entry);
    } else {
      this.list.push(entry);
    }
    this.changed();
    return { ok: true, added: !existing, updated: Boolean(existing), list: this.listState() };
  }

  /**
   * Remove one product from the list.
   */
  removeFromList(drugCode) {
    const code = Number(drugCode);
    const index = this.list.findIndex((x) => x.drugCode === code);
    if (index < 0) {
      return Page.refusal(`Drug code ${drugCode} is not on the list.`, "drugCode");
    }
    this.list.splice(index, 1);
    this.changed();
    return { ok: true, removed: code, list: this.listState() };
  }

  /**
   * Check, without changing anything, whether clearList(expectedVersion) would run.
   * The confirmation dialog calls it too, so a refused call never opens a dialog.
   *
   * :return: null when clearing would run, otherwise {ok: false, reason, field}.
   */
  checkClear(expectedVersion) {
    if (expectedVersion !== undefined && expectedVersion !== this.version) {
      return Page.refusal("The list changed since it was last read. Read it again first.", "expectedVersion");
    }
    if (!this.list.length) {
      return Page.refusal("The list is already empty.");
    }
    return null;
  }

  /**
   * Empty the list. It cannot be undone, so the caller passes the list version it saw.
   *
   * :param expectedVersion: The version from listState() or getState(); a stale one is
   *   refused, so a list the visitor changed meanwhile is never cleared by mistake.
   */
  clearList(expectedVersion) {
    const refused = this.checkClear(expectedVersion);
    if (refused) {
      return refused;
    }
    const removed = this.list.length;
    this.list = [];
    this.changed();
    return { ok: true, removed, list: this.listState() };
  }

  changed() {
    this.version += 1;
    this.persist();
    this.notify("list");
  }

  /**
   * The list with prices per dose and per 30 days.
   */
  listState() {
    let monthJan = 0;
    let monthBrand = 0;
    let comparable = 0;
    const items = this.list.map((entry) => {
      const item = this.catalog.byCode.get(entry.drugCode);
      const exact = Page.exactUnitPrice(item);
      const perDose = item.unitPrice;
      const month = exact !== null ? round2(exact * 30 * entry.dosesPerDay) : null;
      const row = {
        drugCode: entry.drugCode,
        genericName: item.genericName,
        unitSize: item.unitSize,
        mrp: item.priced ? item.mrp : null,
        dosesPerDay: entry.dosesPerDay,
        janAushadhiPerDose: perDose,
        janAushadhiPer30Days: month,
        brand: null,
      };
      if (month !== null) {
        monthJan += month;
      }
      if (entry.brandMrp !== null && perDose !== null) {
        const brandPerDose = entry.brandMrp / entry.brandPackCount;
        const brandMonth = round2(brandPerDose * 30 * entry.dosesPerDay);
        row.brand = {
          mrp: entry.brandMrp,
          packCount: entry.brandPackCount,
          perDose: round2(brandPerDose),
          per30Days: brandMonth,
          saving30Days: round2(brandMonth - month),
        };
        monthBrand += brandMonth;
        comparable += 1;
      }
      return row;
    });
    const comparableJan = items.filter((r) => r.brand).reduce((sum, r) => sum + r.janAushadhiPer30Days, 0);
    return {
      version: this.version,
      count: items.length,
      items,
      totals: {
        janAushadhiPer30Days: round2(monthJan),
        withBrandPrices: comparable,
        brandPer30Days: comparable ? round2(monthBrand) : null,
        saving30Days: comparable ? round2(monthBrand - comparableJan) : null,
        savingPerYear: comparable ? round2((monthBrand - comparableJan) * 12.17) : null,
      },
      note: "Totals use MRPs. Items without a published MRP are left out of the totals.",
    };
  }

  /**
   * Everything the assistant may read: site facts, the list and the last search.
   */
  getState() {
    return {
      ...this.info(),
      list: this.listState(),
      lastSearch: this.lastSearch
        ? { query: this.lastSearch.query, results: this.lastSearch.results.slice(0, 3) }
        : null,
    };
  }

  persist() {
    if (!this.storage) {
      return;
    }
    try {
      this.storage.setItem(App.STORAGE_KEY, JSON.stringify(this.list));
    } catch (error) {
      console.warn("Could not save the list", error);
    }
  }

  restore() {
    if (!this.storage) {
      return;
    }
    try {
      const saved = JSON.parse(this.storage.getItem(App.STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) {
        this.list = saved
          .filter((x) => x && this.catalog.byCode.has(Number(x.drugCode)))
          .slice(0, Page.MAX_LIST)
          .map((x) => ({
            drugCode: Number(x.drugCode),
            dosesPerDay: Number(x.dosesPerDay) > 0 ? Number(x.dosesPerDay) : 1,
            brandMrp: x.brandMrp === null ? null : Number(x.brandMrp),
            brandPackCount: x.brandPackCount === null ? null : Number(x.brandPackCount),
          }));
      }
    } catch (error) {
      this.list = [];
    }
  }
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * Loads the catalog and the page object, and draws the page.
 */
export class App {
  static STORAGE_KEY = "dawasaathi.list.v1";

  /** The page object. Set once the catalog loads. */
  static page = null;

  /** Resolves to App.page once it exists. */
  static ready = null;

  /**
   * Load the catalog from data/catalog.json next to this file.
   */
  static async load(fetchImpl = globalThis.fetch, storage = globalThis.localStorage ?? null) {
    const url = new URL("./data/catalog.json", import.meta.url);
    const res = await fetchImpl(url);
    if (!res.ok) {
      throw new Error(`Could not load the medicine list (${res.status}).`);
    }
    const catalog = new Catalog(await res.json());
    App.page = new Page(catalog, storage);
    return App.page;
  }
}

// Load on the site's own page only. The action bridge's hidden frame (bridge/) has no
// list and must not read the visitor's saved list.
if (typeof document !== "undefined" && document.getElementById("find")) {
  App.ready = App.load();
} else {
  App.ready = Promise.resolve(null);
}
