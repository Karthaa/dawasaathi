// Registers DawaSaathi's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action wraps a method of App.page, the object the page's own search box and
// buttons use, so the rules live in one place (script.js and engine/dawa-engine.js).
// Operations return {ok: false, reason, field} when they refuse input, before changing
// anything, and throw only on unexpected failures. A throw is reported as "unknown".
import { App } from "./script.js";

/**
 * Wait for the medicine list to load, then return the page object.
 */
async function page() {
  const p = App.page || (await App.ready);
  if (!p) {
    throw new Error("The medicine list is not loaded on this page.");
  }
  return p;
}

/**
 * Describes the site's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.getPageStateAction());
    actions.register(SiteActions.findGenericAction());
    actions.register(SiteActions.comparePriceAction());
    actions.register(SiteActions.addToListAction());
    actions.register(SiteActions.removeFromListAction());
    actions.register(SiteActions.clearListAction());
  }

  static getPageStateAction() {
    return {
      name: "get_page_state",
      description: "Read what DawaSaathi is, where its price data comes from (official PMBI Jan Aushadhi Product & MRP List and its date), what it cannot do, its links (official list, Kendra locator, helpline and source code), the visitor's medicine list with per-dose and 30-day costs and its version, and the last search. Call it before answering about the list, the data or the site, and again in each turn that needs the list: the visitor can also change it on the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => (await page()).getState(),
    };
  }

  static findGenericAction() {
    return {
      name: "find_generic",
      description: "Search the official Jan Aushadhi list for ONE medicine. Give the composition as printed on the strip, with strength, form and release type when known, e.g. 'Telmisartan 40 mg tablet', 'Metformin 500 mg SR', 'Pantoprazole 40 mg + Domperidone 30 mg SR capsule'. A few well-known brand names are also understood (e.g. 'Dolo 650'). Returns what was understood, and results with tier 'same' (same actives, strength, form and release), 'check' (same actives, something differs: read 'differences') or 'related' (shares some actives only, not a substitute), each with drugCode, genericName, unitSize, MRP and pricePerDose. The page shows the same results to the visitor.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 3, maxLength: 200, description: "One medicine's composition, e.g. 'Atorvastatin 10 mg tablet'." },
          limit: { type: "integer", minimum: 1, maximum: 10, description: "How many results, default 6." },
        },
      },
      execute: async (args) => (await page()).search(args.query, args.limit ?? 6),
    };
  }

  static comparePriceAction() {
    return {
      name: "compare_price",
      description: "Work out the saving for one Jan Aushadhi product against the visitor's own brand: give the drugCode from website_find_generic, the MRP printed on the visitor's pack and how many tablets or capsules that pack holds, and doses per day. Only call it with prices the visitor gave you: never estimate a brand price. Returns per-dose and 30-day prices and the saving.",
      effect: "read",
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
      execute: async (args) => (await page()).comparePrice(args.drugCode, args.brandMrp, args.brandPackCount, args.dosesPerDay ?? 1),
    };
  }

  static addToListAction() {
    return {
      name: "add_to_list",
      description: "Add one Jan Aushadhi product to the visitor's medicine list on this page, or update it if it is there. Call it only when the visitor asks for a list or agrees, with a drugCode from website_find_generic whose tier is 'same' (or 'check' if the visitor confirmed the difference). dosesPerDay comes from the prescription (1-0-1 is 2, OD is 1, BD is 2, TDS is 3). Add brandMrp and brandPackCount only if the visitor gave them. The visitor can remove it on the page. Returns the list with 30-day totals.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["drugCode", "dosesPerDay"],
        properties: {
          drugCode: { type: "integer", minimum: 1, description: "Jan Aushadhi drug code from website_find_generic." },
          dosesPerDay: { type: "number", minimum: 0.01, maximum: 12, description: "Doses a day from the prescription." },
          brandMrp: { type: "number", minimum: 0.01, maximum: 100000, description: "Optional: MRP printed on the visitor's own pack." },
          brandPackCount: { type: "integer", minimum: 1, maximum: 1000, description: "Optional, with brandMrp: tablets or capsules in that pack." },
        },
      },
      execute: async (args) => (await page()).addToList(args),
    };
  }

  static removeFromListAction() {
    return {
      name: "remove_from_list",
      description: "Remove one product from the visitor's medicine list, by drugCode. Call it only when the visitor asks. They can add it back. Returns the list.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["drugCode"],
        properties: {
          drugCode: { type: "integer", minimum: 1, description: "Drug code of a product on the list, from website_get_page_state." },
        },
      },
      execute: async (args) => (await page()).removeFromList(args.drugCode),
    };
  }

  static clearListAction() {
    return {
      name: "clear_list",
      description: "Remove every medicine from the visitor's list. It cannot be undone. Call it only when the visitor asks to clear or empty the list. In the same turn, first call website_get_page_state and pass its list.version as expectedVersion: a stale version is refused. The browser asks the visitor to confirm.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "list.version from website_get_page_state in this turn." },
        },
      },
      execute: async (args) => (await page()).clearList(args.expectedVersion),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
