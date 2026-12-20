// The actions DawaSaathi shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls DawaSaathi's network, the bridge loads this module in a hidden frame on
// DawaSaathi's origin, which has no page. Only names in "actions.agentTools" reach the
// calling site's agents.
//
// Every shared action is a read of public data: the official PMBI Product & MRP List
// and the site's own facts. None of them can see or change a visitor's medicine list.
import { Page } from "../script.js";
import { Catalog } from "../engine/dawa-engine.js";

/**
 * Shares DawaSaathi's medicine search and price comparison with other agent sites.
 *
 * Each read runs here, on DawaSaathi's origin, with the same Page class the site's own
 * page uses, on a fresh Page with no storage, so a caller never sees a saved list.
 */
class BridgeActions {
  /**
   * Every site on the web. These reads return only what the public page shows: matches
   * and prices from the official list, and the site's facts.
   */
  static EVERY_SITE = ["*"];

  /** The catalog next to the site's page. */
  static CATALOG_URL = new URL("../data/catalog.json", import.meta.url).href;

  /** A promise of the fresh page object, made on first use. */
  static loading = null;

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.findGenericAction());
    actions.register(BridgeActions.comparePriceAction());
  }

  /**
   * Load the catalog once and make a page object with no storage.
   *
   * :param fetchImpl: The fetch function, replaced in tests.
   * :return: A promise of the page object.
   */
  static page(fetchImpl = globalThis.fetch) {
    if (!BridgeActions.loading) {
      BridgeActions.loading = (async () => {
        const res = await fetchImpl(BridgeActions.CATALOG_URL);
        if (!res.ok) {
          throw new Error(`Could not load the medicine list (${res.status}).`);
        }
        return new Page(new Catalog(await res.json()), null);
      })();
      // A failed load is not kept, so the next call tries again.
      BridgeActions.loading.catch(() => {
        BridgeActions.loading = null;
      });
    }
    return BridgeActions.loading;
  }

  static readStateAction() {
    return {
      // Same name and input as the page's own action, so the network's instructions fit both.
      name: "get_page_state",
      description: "Read what DawaSaathi is, where its price data comes from (official PMBI Jan Aushadhi Product & MRP List and its date), what it cannot do, and its links (official list, Kendra locator, helpline and source code). Called from another site, it has no medicine list: the visitor keeps that on DawaSaathi's own page. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => ({
        ...(await BridgeActions.page()).info(),
        list: null,
        listNote: "Called from another site: the medicine list lives on DawaSaathi's own page.",
      }),
    };
  }

  static findGenericAction() {
    return {
      name: "find_generic",
      description: "Search the official Jan Aushadhi list for ONE medicine. Give the composition as printed on the strip, with strength, form and release type when known, e.g. 'Telmisartan 40 mg tablet', 'Metformin 500 mg SR'. A few well-known brand names are also understood (e.g. 'Dolo 650'). Returns what was understood, and results with tier 'same' (same actives, strength, form and release), 'check' (same actives, something differs: read 'differences') or 'related' (shares some actives only, not a substitute), each with drugCode, genericName, unitSize, MRP and pricePerDose.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 3, maxLength: 200, description: "One medicine's composition, e.g. 'Atorvastatin 10 mg tablet'." },
          limit: { type: "integer", minimum: 1, maximum: 10, description: "How many results, default 6." },
        },
      },
      execute: async (args) => (await BridgeActions.page()).search(args.query, args.limit ?? 6),
    };
  }

  static comparePriceAction() {
    return {
      name: "compare_price",
      description: "Work out the saving for one Jan Aushadhi product against the visitor's own brand: give the drugCode from website_find_generic, the MRP printed on the visitor's pack and how many tablets or capsules that pack holds, and doses per day. Only call it with prices the visitor gave: never estimate a brand price. Returns per-dose and 30-day prices and the saving.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["drugCode", "brandMrp", "brandPackCount"],
        properties: {
          drugCode: { type: "integer", minimum: 1, description: "Jan Aushadhi drug code from website_find_generic." },
          brandMrp: { type: "number", minimum: 0.01, maximum: 100000, description: "MRP in rupees printed on the visitor's pack." },
          brandPackCount: { type: "integer", minimum: 1, maximum: 1000, description: "Tablets or capsules in that pack." },
          dosesPerDay: { type: "number", minimum: 0.01, maximum: 12, description: "Doses a day, default 1." },
        },
      },
      execute: async (args) => (await BridgeActions.page()).comparePrice(args.drugCode, args.brandMrp, args.brandPackCount, args.dosesPerDay ?? 1),
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
export { BridgeActions };
