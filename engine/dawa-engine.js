// DawaSaathi matching engine.
//
// Pure functions, no DOM: the page, the site actions and the Node tests all use this
// module, so a visitor who searches by hand and an agent that searches for them get the
// same answer from the same rules.
//
// The engine reads a composition such as "Telmisartan 40 mg tablet" or the name of a
// Jan Aushadhi product such as "Diclofenac Sodium Prolonged Release Tablets IP 100 mg"
// into active ingredients, strengths, a dosage form and a release type, then compares
// them. It never guesses: anything it cannot read stays unread and is reported as such.

/** Words that name a dosage form, mapped to a canonical form. Order matters: longer first. */
const FORM_PATTERNS = [
  ["eye drops", /\beye\s*drops?\b|\bophthalmic\b/],
  ["ear drops", /\bear\s*drops?\b|\botic\b/],
  ["nasal spray", /\bnasal\s*spray\b/],
  ["nasal drops", /\bnasal\s*drops?\b/],
  ["inhaler", /\binhaler\b|\bmdi\b|\bmetered\s*dose\b|\brotacaps?\b|\bdry\s*powder\s*inhal/],
  ["respules", /\brespules?\b|\bnebuli[sz]er\s*solution\b|\binhalation\s*solution\b/],
  ["dry syrup", /\bdry\s*syrup\b|\bpowder\s*for\s*oral\s*suspension\b/],
  ["suspension", /\bsuspension\b/],
  ["syrup", /\bsyrup\b/],
  ["oral solution", /\boral\s*(solution|liquid)\b|\belixir\b/],
  ["drops", /\bdrops?\b/],
  ["injection", /\binjection\b|\binj\b|\binfusion\b|\bampoule\b|\bvial\b|\bpre-?filled\s*syringe\b/],
  ["capsule", /\bcap(sule)?s?\b|\bsoftgels?\b/],
  ["tablet", /\btab(let)?s?\b|\bcaplets?\b/],
  ["cream", /\bcream\b/],
  ["ointment", /\bointment\b/],
  ["gel", /\bgel\b/],
  ["lotion", /\blotion\b/],
  ["sachet", /\bsachets?\b|\bgranules\b/],
  ["powder", /\bpowder\b|\bdusting\b/],
  ["spray", /\bspray\b/],
  ["suppository", /\bsuppositor(y|ies)\b/],
  ["shampoo", /\bshampoo\b/],
  ["soap", /\bsoap\b/],
  ["patch", /\bpatch(es)?\b|\btransdermal\b/],
  ["mouthwash", /\bmouth\s*wash\b|\bgargle\b/],
];

/** Forms a person can swap only with the prescriber's say-so are kept apart; these are one family each. */
const FORM_FAMILY = {
  tablet: "oral solid",
  capsule: "oral solid",
  sachet: "oral solid",
  syrup: "oral liquid",
  suspension: "oral liquid",
  "dry syrup": "oral liquid",
  "oral solution": "oral liquid",
  drops: "drops",
};

/** Release types. A different release type is never the same medicine. */
const RELEASE_PATTERNS = [
  ["extended release", /\b(sustained|prolonged|extended|modified|controlled)[\s-]*release\b|\b(sr|er|xr|xl|pr|cr|mr)\b|\bretard\b|\bonce[\s-]*a[\s-]*day\b/],
  ["delayed release", /\bgastro[\s-]*resistant\b|\benteric[\s-]*coated\b|\bdelayed[\s-]*release\b|\b(ec|dr|gr)\b/],
  ["orally disintegrating", /\borally[\s-]*disintegrating\b|\bmouth[\s-]*dissolving\b|\b(odt|md)\b|\bmelts?\b/],
  ["dispersible", /\bdispersible\b|\b(dt)\b/],
  ["chewable", /\bchewable\b/],
  ["effervescent", /\beffervescent\b/],
];

/** Salt and ester words. The base molecule is what matters for a match; the salt is reported. */
const SALT_WORDS = new Set([
  "hydrochloride", "hcl", "dihydrochloride", "hydrobromide", "sodium", "potassium", "calcium",
  "magnesium", "maleate", "besylate", "besilate", "mesylate", "mesilate", "succinate", "tartrate",
  "bitartrate", "citrate", "sulphate", "sulfate", "bisulphate", "bisulfate", "phosphate", "fumarate",
  "hemifumarate", "bromide", "acetate", "dihydrate", "monohydrate", "trihydrate", "sesquihydrate",
  "hyclate", "medoxomil", "axetil", "mofetil", "dipropionate", "propionate", "valerate", "furoate",
  "butyrate", "embonate", "pamoate", "lactate", "gluconate", "nitrate", "oxalate", "malate",
  "hemihydrate", "disodium", "trometamol", "tromethamine", "diethylamine", "dimeglumine",
  "meglumine", "anhydrous", "ethanolate", "monosodium", "xinafoate", "proxetil", "pivoxil",
  "silicate", "decanoate", "enanthate", "stearate", "palmitate", "benzoate", "benzathine",
  "procaine", "ip", "bp", "usp", "eq", "equivalent",
]);

/** Spellings and names that mean the same molecule, mapped to one canonical name. */
const SYNONYMS = {
  acetaminophen: "paracetamol",
  amoxycillin: "amoxicillin",
  "acetylsalicylic acid": "aspirin",
  albuterol: "salbutamol",
  levalbuterol: "levosalbutamol",
  glyburide: "glibenclamide",
  frusemide: "furosemide",
  "vitamin d3": "cholecalciferol",
  "vit d3": "cholecalciferol",
  "vitamin b12": "cyanocobalamin",
  mecobalamin: "methylcobalamin",
  clavulanate: "clavulanic acid",
  "clavulanate potassium": "clavulanic acid",
  "potassium clavulanate": "clavulanic acid",
  "diluted potassium clavulanate": "clavulanic acid",
  levamlodipine: "s-amlodipine",
  "s amlodipine": "s-amlodipine",
  escitalopram: "escitalopram",
  "l-thyroxine": "levothyroxine",
  thyroxine: "levothyroxine",
  "thyroxine sodium": "levothyroxine",
  "levothyroxine sodium": "levothyroxine",
  "dl-methionine": "methionine",
  cefuroxime: "cefuroxime",
  "insulin human": "insulin",
  "human insulin": "insulin",
  "nicoumalone": "acenocoumarol",
  "acenocoumarol": "acenocoumarol",
  "rabeprazole": "rabeprazole",
  "sulphamethoxazole": "sulfamethoxazole",
  "sulfamethoxazole": "sulfamethoxazole",
  "co-trimoxazole": "sulfamethoxazole + trimethoprim",
  "ondansetron": "ondansetron",
  "pantoprazole": "pantoprazole",
  "esomeprazole": "esomeprazole",
  "ursodiol": "ursodeoxycholic acid",
  "udca": "ursodeoxycholic acid",
  "ors": "oral rehydration salts",
  "dapagliflozin propanediol": "dapagliflozin",
  "vildagliptin": "vildagliptin",
  "sitagliptin": "sitagliptin",
  "teneligliptin": "teneligliptin",
  "glimiperide": "glimepiride",
  "metformin hcl": "metformin",
};

/** Units the engine can compare, converted to a base unit. */
const UNIT_FACTORS = {
  mg: ["mg", 1],
  mcg: ["mg", 0.001],
  "µg": ["mg", 0.001],
  ug: ["mg", 0.001],
  g: ["mg", 1000],
  gm: ["mg", 1000],
  gram: ["mg", 1000],
  grams: ["mg", 1000],
  iu: ["iu", 1],
  "i.u.": ["iu", 1],
  "i.u": ["iu", 1],
  units: ["iu", 1],
  unit: ["iu", 1],
  lac: ["iu", 100000],
  "%": ["%", 1],
  ml: ["ml", 1],
};

const STRENGTH_RE = /(\d+(?:\.\d+)?)\s*(mcg|µg|ug|mg|gm|grams?|g|i\.u\.?|iu|units?|lac|ml|%)(?:\s*(?:w\/w|w\/v|v\/v))?(?:\s*(?:\/|per)\s*(\d+(?:\.\d+)?)?\s*(ml|g|gm|tablet|capsule|dose|puff|actuation|spray|drop))?/i;

/**
 * Normalize text: Unicode, spaces, quotes, case.
 *
 * :param text: Any text.
 * :return: Lowercase text with single spaces.
 */
export function normalizeText(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/[\u00a0\u2009\u200b]/g, " ")
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Find the dosage form named in the text.
 *
 * :param text: Normalized text.
 * :return: The canonical form, or null when none is named.
 */
export function detectForm(text) {
  const lower = String(text).toLowerCase();
  for (const [form, re] of FORM_PATTERNS) {
    if (re.test(lower)) {
      return form;
    }
  }
  return null;
}

/**
 * Find the release type named in the text.
 *
 * :param text: Normalized text.
 * :return: The release type, or null when none is named (a product that names none is
 *   an immediate-release product; a visitor who names none has not said).
 */
export function detectRelease(text) {
  const lower = String(text).toLowerCase();
  for (const [release, re] of RELEASE_PATTERNS) {
    if (re.test(lower)) {
      return release;
    }
  }
  return null;
}

/** Vitamin names whose digits would otherwise be read as strengths. */
const VITAMIN_NAMES = [
  [/\bvit(amin)?\.?\s*d\s*3\b|\bd3\b/g, "cholecalciferol"],
  [/\bvit(amin)?\.?\s*d\s*2\b/g, "ergocalciferol"],
  [/\bvit(amin)?\.?\s*b\s*12\b/g, "cyanocobalamin"],
  [/\bvit(amin)?\.?\s*b\s*6\b/g, "pyridoxine"],
  [/\bvit(amin)?\.?\s*b\s*1\b/g, "thiamine"],
  [/\bvit(amin)?\.?\s*k\s*2\s*-?\s*7\b|\bmenaquinone\s*-?\s*7\b/g, "menaquinone-7"],
  [/\bco-?enzyme\s*q\s*10\b|\bcoq\s*10\b|\bubidecarenone\b/g, "coenzyme-q"],
  [/\bomega\s*-?\s*3\b/g, "omega-three"],
];

/** Well-known Indian brands and the composition printed on their packs. A hint only. */
export const BRAND_HINTS = {
  "dolo 650": "Paracetamol 650 mg tablet",
  "calpol 650": "Paracetamol 650 mg tablet",
  "calpol 500": "Paracetamol 500 mg tablet",
  "crocin advance": "Paracetamol 500 mg tablet",
  "crocin 650": "Paracetamol 650 mg tablet",
  "pan 40": "Pantoprazole 40 mg gastro-resistant tablet",
  "pantocid 40": "Pantoprazole 40 mg gastro-resistant tablet",
  "pan-d": "Pantoprazole 40 mg + Domperidone 30 mg prolonged release capsule",
  "pan d": "Pantoprazole 40 mg + Domperidone 30 mg prolonged release capsule",
  "telma 40": "Telmisartan 40 mg tablet",
  "telma-am": "Telmisartan 40 mg + Amlodipine 5 mg tablet",
  "telma am": "Telmisartan 40 mg + Amlodipine 5 mg tablet",
  "telma-h": "Telmisartan 40 mg + Hydrochlorothiazide 12.5 mg tablet",
  "telma h": "Telmisartan 40 mg + Hydrochlorothiazide 12.5 mg tablet",
  "glycomet 500": "Metformin 500 mg tablet",
  "glycomet sr 500": "Metformin 500 mg sustained release tablet",
  "ecosprin 75": "Aspirin 75 mg gastro-resistant tablet",
  "ecosprin 150": "Aspirin 150 mg gastro-resistant tablet",
  "thyronorm 50": "Thyroxine sodium 50 mcg tablet",
  "thyronorm 25": "Thyroxine sodium 25 mcg tablet",
  "thyronorm 100": "Thyroxine sodium 100 mcg tablet",
  "eltroxin 50": "Thyroxine sodium 50 mcg tablet",
  "azithral 500": "Azithromycin 500 mg tablet",
  "azee 500": "Azithromycin 500 mg tablet",
  "augmentin 625": "Amoxicillin 500 mg + Clavulanic acid 125 mg tablet",
  "montair lc": "Montelukast 10 mg + Levocetirizine 5 mg tablet",
  "atorva 10": "Atorvastatin 10 mg tablet",
  "atorva 20": "Atorvastatin 20 mg tablet",
  "rosuvas 10": "Rosuvastatin 10 mg tablet",
  "amlong 5": "Amlodipine 5 mg tablet",
  "stamlo 5": "Amlodipine 5 mg tablet",
  "cetzine": "Cetirizine 10 mg tablet",
  "allegra 120": "Fexofenadine 120 mg tablet",
  "omez 20": "Omeprazole 20 mg gastro-resistant capsule",
  "razo 20": "Rabeprazole 20 mg gastro-resistant tablet",
  "zerodol-p": "Aceclofenac 100 mg + Paracetamol 325 mg tablet",
  "zerodol p": "Aceclofenac 100 mg + Paracetamol 325 mg tablet",
  "combiflam": "Ibuprofen 400 mg + Paracetamol 325 mg tablet",
};

/**
 * Split an ingredient name into its base molecule and salt words.
 *
 * :param name: Normalized ingredient name, such as "diclofenac sodium".
 * :return: {base, salt} where salt is "" when there is none.
 */
export function splitSalt(name) {
  const cleaned = name
    .replace(/\((?![^)]*\d)[^)]*\)/g, " ")
    .replace(/[^a-z0-9\s\-+./]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const direct = SYNONYMS[cleaned];
  if (direct) {
    return { base: direct, salt: "" };
  }
  const words = cleaned.split(" ").filter(Boolean);
  if (words.length <= 1) {
    return { base: SYNONYMS[cleaned] || cleaned, salt: "" };
  }
  const keep = [words[0]];
  const salt = [];
  for (const w of words.slice(1)) {
    if (SALT_WORDS.has(w)) {
      salt.push(w);
    } else {
      keep.push(w);
    }
  }
  let base = keep.join(" ");
  base = SYNONYMS[base] || base;
  return { base, salt: salt.filter((w) => !["ip", "bp", "usp", "eq", "equivalent"].includes(w)).join(" ") };
}

/**
 * Read one strength such as "500 mg", "125mg/5ml" or "1.16% w/w".
 *
 * :param match: A STRENGTH_RE match.
 * :return: {value, unit, per, perUnit, text} with value in the base unit (mg, iu, %, ml).
 */
function readStrength(match) {
  const unitKey = match[2].toLowerCase().replace(/\.$/, ".");
  const [unit, factor] = UNIT_FACTORS[unitKey] || UNIT_FACTORS[unitKey.replace(/\.$/, "")] || [unitKey, 1];
  const value = Number.parseFloat(match[1]) * factor;
  let per = null;
  let perUnit = null;
  if (match[4]) {
    perUnit = match[4].toLowerCase() === "gm" ? "g" : match[4].toLowerCase();
    per = match[3] ? Number.parseFloat(match[3]) : 1;
  }
  return { value: roundTo(value, 6), unit, per, perUnit, text: match[0].trim() };
}

function roundTo(value, digits) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** Words that are not part of an ingredient name. */
const FILLER_RE = /\b(tablets?|tabs?|capsules?|caps?|injection|inj|syrup|suspension|oral|solution|liquid|drops?|eye|ear|nasal|cream|ointment|gel|lotion|powder|sachets?|granules|spray|inhaler|respules?|for|of|each|contains?|containing|film|coated|uncoated|hard|soft|gelatin|gelatine|plain|ip|bp|usp|i\.p\.|b\.p\.|sterile|single|use|dose|kit|combi\s*pack|combipack|combo\s*pack|pack|dry|syrups?|mono|in|with|as|base|elemental|equivalent|eq\.?|to|sustained|prolonged|extended|modified|controlled|release|gastro|resistant|enteric|delayed|orally|disintegrating|dispersible|chewable|effervescent|mouth|dissolving|sr|er|xr|xl|pr|cr|mr|ec|dr|gr|odt|md|dt|w\/w|w\/v|v\/v|vial|ampoule|bottle|tube|strip|pre-?filled|syringe|infusion|topical|external|vaginal|rectal|daily|once|a|day|the|new|janaushadhi|brand)\b/g;

/**
 * Read a composition or product name into active ingredients, form and release.
 *
 * :param text: Text such as "Atorvastatin 10mg And Cholecalciferol 1000 IU Tablet".
 * :return: {ingredients: [{name, base, salt, strength}], form, release, text}.
 */
export function parseComposition(text, options = {}) {
  let norm = normalizeText(text);
  for (const [re, name] of VITAMIN_NAMES) {
    norm = norm.replace(re, name);
  }
  const form = detectForm(norm);
  const release = detectRelease(norm);
  let work = norm
    .replace(/±\s*\d+(\.\d+)?\s*\.?/g, " ")
    .replace(/\(\s*as\s+[^)]*\)/g, " ")
    .replace(/\(\s*(\d+)\s*(tablets?|capsules?)\s*\)/g, " ");

  // "losartan + s- amlodipine tablet (50/2.5 mg)": names joined by "+" and one slash list of strengths.
  const slash = work.match(/^(.*?)\(\s*(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+)\s*(mg|mcg|g|iu)\s*\)/);
  if (slash && /\+/.test(slash[1])) {
    const names = slash[1]
      .replace(FILLER_RE, " ")
      .split("+")
      .map((n) => n.replace(/\s+/g, " ").replace(/-\s+/g, "-").trim())
      .filter(Boolean);
    const values = slash[2].split("/").map((v) => v.trim());
    if (names.length === values.length) {
      const ingredients = names.map((name, i) => {
        const m = `${values[i]} ${slash[3]}`.match(STRENGTH_RE);
        const { base, salt } = splitSalt(name);
        return { name, base, salt, strength: m ? readStrength(m) : null };
      });
      return { ingredients, form, release, text: norm };
    }
  }

  // Keep strengths in parentheses, drop other parenthetical notes.
  work = work.replace(/\(([^)]*)\)/g, (all, inner) => (/\d/.test(inner) && !/units of|activity/.test(inner) ? ` ${inner} ` : " "));
  const segments = work
    .split(/,|;|\+|&|\band\b|\bwith\b|\bplus\b/)
    .map((s) => s.trim())
    .filter(Boolean);

  const ingredients = [];
  let pendingName = null;
  for (const segment of segments) {
    const m = segment.match(STRENGTH_RE);
    let name = segment;
    let strength = null;
    if (m) {
      strength = readStrength(m);
      name = segment.replace(m[0], " ");
    } else if (options.assumeMg) {
      // "Telmisartan 40" on a prescription means 40 mg. Say that it was assumed.
      const bare = segment.match(/(?:^|\s)(\d+(?:\.\d+)?)(?:\s|$)/);
      if (bare) {
        const value = Number.parseFloat(bare[1]);
        strength = { value, unit: "mg", per: null, perUnit: null, text: `${bare[1]} mg (assumed)`, assumed: true };
        name = segment.replace(bare[0], " ");
      }
    }
    name = name
      .replace(FILLER_RE, " ")
      .replace(/\b\d+(\.\d+)?\b/g, " ")
      .replace(/[^a-z\s\-]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^-+|-+$/g, "")
      .trim();
    if (name && name.length >= 3) {
      if (strength) {
        if (pendingName) {
          ingredients.push(makeIngredient(pendingName, null));
        }
        ingredients.push(makeIngredient(name, strength));
        pendingName = null;
      } else {
        if (pendingName) {
          ingredients.push(makeIngredient(pendingName, null));
        }
        pendingName = name;
      }
    } else if (strength && pendingName) {
      ingredients.push(makeIngredient(pendingName, strength));
      pendingName = null;
    } else if (strength && ingredients.length && !ingredients[ingredients.length - 1].strength) {
      ingredients[ingredients.length - 1].strength = strength;
    }
  }
  if (pendingName) {
    ingredients.push(makeIngredient(pendingName, null));
  }
  // The same base named twice (e.g. "diclofenac gel ... (diclofenac diethylamine)") is one ingredient.
  const merged = [];
  for (const ing of ingredients) {
    const prev = merged.find((x) => x.base === ing.base);
    if (prev) {
      if (!prev.strength && ing.strength) {
        prev.strength = ing.strength;
      }
      if (!prev.salt && ing.salt) {
        prev.salt = ing.salt;
      }
    } else {
      merged.push(ing);
    }
  }
  return { ingredients: merged, form, release, text: norm };
}

function makeIngredient(name, strength) {
  const { base, salt } = splitSalt(name);
  return { name, base, salt, strength };
}

/**
 * Read a pack size such as "10's", "30's in Bottle", "100 ml" or "15 g".
 *
 * :param unitSize: The unit size as published.
 * :return: {count, volume, volumeUnit, text}; count is the number of doses (tablets,
 *   capsules, sachets) when the pack says so, else null.
 */
export function parsePack(unitSize) {
  const t = normalizeText(unitSize);
  const count = t.match(/^(\d+)\s*'?\s*s\b/) || t.match(/^(\d+)\s*(tablets?|capsules?|sachets?|strips?)\b/) || t.match(/^(\d+)\s*sachet/);
  const vol = t.match(/(\d+(?:\.\d+)?)\s*(ml|g|gm)\b/);
  return {
    count: count ? Number.parseInt(count[1], 10) : null,
    volume: vol ? Number.parseFloat(vol[1]) : null,
    volumeUnit: vol ? (vol[2] === "gm" ? "g" : vol[2]) : null,
    text: unitSize,
  };
}

/**
 * Damerau-Levenshtein distance, capped for speed.
 */
function editDistance(a, b, cap = 3) {
  if (Math.abs(a.length - b.length) > cap) {
    return cap + 1;
  }
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) d[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > cap) {
      return cap + 1;
    }
  }
  return d[a.length][b.length];
}

/**
 * Tell whether two strengths are the same amount.
 */
function sameStrength(a, b) {
  if (!a || !b) {
    return null;
  }
  if (a.unit !== b.unit) {
    return false;
  }
  const pa = a.per ? `${a.per}${a.perUnit}` : "";
  const pb = b.per ? `${b.per}${b.perUnit}` : "";
  if (pa !== pb) {
    // 25 mg/ml and 125 mg/5 ml are the same concentration.
    if (a.per && b.per && a.perUnit === b.perUnit) {
      return Math.abs(a.value / a.per - b.value / b.per) <= 0.005 * Math.max(a.value / a.per, b.value / b.per);
    }
    return false;
  }
  return Math.abs(a.value - b.value) <= 0.005 * Math.max(a.value, b.value);
}

function formsCompatible(queryForm, itemForm) {
  if (!queryForm || !itemForm) {
    return true;
  }
  return queryForm === itemForm;
}

function formsRelated(a, b) {
  return a && b && FORM_FAMILY[a] && FORM_FAMILY[a] === FORM_FAMILY[b];
}

/**
 * The Jan Aushadhi catalog with parsed entries and search.
 */
export class Catalog {
  /**
   * :param data: The object in data/catalog.json.
   */
  constructor(data) {
    this.source = data.source;
    this.groups = data.groups;
    this.items = data.items.map(([drugCode, genericName, unitSize, mrp, group]) => {
      const parsed = parseComposition(genericName);
      const pack = parsePack(unitSize);
      const unitPrice = mrp > 0 && pack.count ? roundTo(mrp / pack.count, 2) : null;
      return {
        drugCode,
        genericName,
        unitSize,
        mrp,
        group: data.groups[group],
        parsed,
        pack,
        unitPrice,
        priced: mrp > 0,
      };
    });
    this.byCode = new Map(this.items.map((item) => [item.drugCode, item]));
    this.baseIndex = new Map();
    for (const item of this.items) {
      for (const ing of item.parsed.ingredients) {
        if (!this.baseIndex.has(ing.base)) {
          this.baseIndex.set(ing.base, []);
        }
        this.baseIndex.get(ing.base).push(item);
      }
    }
    this.baseNames = [...this.baseIndex.keys()];
  }

  /**
   * Read a well-known brand name at the start of a query.
   *
   * :param query: What the visitor typed, such as "Dolo 650".
   * :return: {brand, composition, note} or null.
   */
  static brandHint(query) {
    const q = normalizeText(query).replace(/\b(tablets?|tabs?|capsules?|caps?)\b/g, " ").replace(/\s+/g, " ").trim();
    const keys = Object.keys(BRAND_HINTS).sort((a, b) => b.length - a.length);
    for (const key of keys) {
      if (q === key || q.startsWith(`${key} `)) {
        return {
          brand: key,
          composition: BRAND_HINTS[key],
          note: "Brand hint from DawaSaathi's own short list of well-known brands. Check the composition printed under the brand name on your strip: makers can change it.",
        };
      }
    }
    return null;
  }

  /**
   * Find the catalog's name for an ingredient the visitor typed, allowing small typos.
   *
   * :param base: Base molecule name from the query.
   * :return: {base, corrected} or null when nothing is close.
   */
  resolveBase(base) {
    if (this.baseIndex.has(base)) {
      return { base, corrected: false };
    }
    // "amlodipine besylate" typed as "amlodipin": allow small typos on longer names.
    if (base.length >= 5) {
      let best = null;
      let bestD = base.length >= 8 ? 2 : 1;
      for (const name of this.baseNames) {
        const d = editDistance(base, name, bestD);
        if (d <= bestD && (!best || d < best.d)) {
          best = { name, d };
          bestD = d;
        }
      }
      if (best) {
        return { base: best.name, corrected: true };
      }
      // A first word that matches, e.g. "metformin" for "metformin hydrochloride sustained".
      const prefix = this.baseNames.filter((n) => n.split(" ")[0] === base.split(" ")[0]);
      if (prefix.length === 1) {
        return { base: prefix[0], corrected: true };
      }
    }
    return null;
  }

  /**
   * Find Jan Aushadhi products for a composition.
   *
   * :param query: Text such as "Telmisartan 40 mg + Amlodipine 5 mg tablet".
   * :param options: {limit} at most 20 results.
   * :return: {query, understood, unresolved, results}. Each result has a tier:
   *   "same" when actives, strengths, form and release all match; "check" when the
   *   actives match but something differs; "related" when it shares some actives only.
   */
  search(query, options = {}) {
    const limit = Math.min(Math.max(options.limit || 8, 1), 20);
    const brandHint = Catalog.brandHint(query);
    const parsed = parseComposition(brandHint ? brandHint.composition : query, { assumeMg: true });
    const unresolved = [];
    const wanted = [];
    for (const ing of parsed.ingredients) {
      const resolved = this.resolveBase(ing.base);
      if (resolved) {
        wanted.push({ ...ing, base: resolved.base, corrected: resolved.corrected, typed: ing.base });
      } else {
        unresolved.push(ing.name);
      }
    }
    const understood = {
      ingredients: wanted.map((w) => ({
        name: w.base,
        typed: w.typed,
        spellingCorrected: w.corrected,
        strength: w.strength ? w.strength.text : null,
        salt: w.salt || null,
      })),
      form: parsed.form,
      release: parsed.release,
      brandHint,
    };
    if (!wanted.length) {
      return { query, understood, unresolved, results: [], totalMatches: 0 };
    }
    const candidates = new Set();
    for (const w of wanted) {
      for (const item of this.baseIndex.get(w.base) || []) {
        candidates.add(item);
      }
    }
    const results = [];
    for (const item of candidates) {
      results.push(this.compare(wanted, parsed, item));
    }
    // Release type the visitor did not name: when the same medicine comes in more than one
    // release type, only the immediate-release one counts as the same; the others need a
    // look at the strip. When it comes in one release type only, that one is the match.
    if (!parsed.release) {
      const exact = results.filter((r) => r.tier === "same");
      const releases = new Set(exact.map((r) => r.release));
      for (const r of exact) {
        if (r.release !== "immediate") {
          if (releases.size > 1) {
            r.tier = "check";
            r.differences.unshift({ kind: "release", text: `This one is ${r.release}. Pick it only if your strip says so${r.release.endsWith("release") ? " (for example SR, ER, XR, GR or EC)" : ""}.` });
          } else {
            r.differences.unshift({ kind: "release_note", text: `This is ${r.release}. Check that your strip says the same.` });
          }
        }
      }
    }
    const tierRank = { same: 0, check: 1, related: 2 };
    const oral = (r) => (!parsed.form && (r.form === "tablet" || r.form === "capsule") ? 1 : 0);
    results.sort((a, b) => tierRank[a.tier] - tierRank[b.tier]
      || b.score - a.score
      || oral(b) - oral(a)
      || (a.priced === b.priced ? 0 : a.priced ? -1 : 1)
      || (a.unitPrice ?? Infinity) - (b.unitPrice ?? Infinity)
      || a.drugCode - b.drugCode);
    return { query, understood, unresolved, results: results.slice(0, limit), totalMatches: results.length };
  }

  /**
   * Compare what the visitor wants with one product, and say every difference.
   */
  compare(wanted, parsed, item) {
    const differences = [];
    const itemIngs = item.parsed.ingredients;
    let shared = 0;
    let score = 0;
    for (const w of wanted) {
      const hit = itemIngs.find((x) => x.base === w.base);
      if (!hit) {
        differences.push({ kind: "missing_ingredient", text: `Does not contain ${w.base}.` });
        continue;
      }
      shared += 1;
      score += 10;
      if (w.strength) {
        const same = sameStrength(w.strength, hit.strength);
        if (same === true) {
          score += 5;
        } else if (hit.strength) {
          differences.push({ kind: "strength", text: `${titleCase(w.base)} is ${hit.strength.text} here, not ${w.strength.text}.` });
        } else {
          differences.push({ kind: "strength_unknown", text: `The strength of ${w.base} could not be read from this product's name.` });
        }
      }
      if (w.salt && hit.salt && w.salt !== hit.salt) {
        differences.push({ kind: "salt", text: `Salt form differs: ${hit.salt} here, ${w.salt} asked.` });
      }
    }
    const extras = itemIngs.filter((x) => !wanted.some((w) => w.base === x.base));
    for (const extra of extras) {
      differences.push({ kind: "extra_ingredient", text: `Also contains ${extra.base}${extra.strength ? ` ${extra.strength.text}` : ""}.` });
    }
    if (!parsed.form && item.parsed.form === "injection") {
      differences.push({ kind: "form", text: "This is an injection, given by a health worker. You did not name a form; pick it only if your prescription is for an injection." });
    }
    if (parsed.form && item.parsed.form && !formsCompatible(parsed.form, item.parsed.form)) {
      differences.push({
        kind: "form",
        text: `It is a ${item.parsed.form}, not a ${parsed.form}${formsRelated(parsed.form, item.parsed.form) ? " (same route, different form)" : ""}.`,
      });
    }
    const itemRelease = item.parsed.release || "immediate";
    if (parsed.release && parsed.release !== itemRelease) {
      differences.push({ kind: "release", text: `Release type differs: ${itemRelease} here, ${parsed.release} asked. These are not interchangeable.` });
    }
    if (!item.priced) {
      differences.push({ kind: "price", text: "PMBI lists no MRP yet (under process)." });
    }
    const blocking = differences.filter((d) => d.kind !== "price" && d.kind !== "release_note");
    let tier = "related";
    if (shared === wanted.length && extras.length === 0) {
      tier = blocking.length === 0 ? "same" : "check";
    }
    return {
      tier,
      score,
      drugCode: item.drugCode,
      genericName: item.genericName,
      unitSize: item.unitSize,
      mrp: item.mrp,
      priced: item.priced,
      unitPrice: item.unitPrice,
      group: item.group,
      form: item.parsed.form,
      release: itemRelease,
      differences,
    };
  }

  /**
   * Compare the visitor's brand price with the Jan Aushadhi price, per dose.
   *
   * :param drugCode: Jan Aushadhi drug code.
   * :param brandMrp: The MRP printed on the visitor's pack, in rupees.
   * :param brandPackCount: How many tablets or capsules that pack holds.
   * :param dosesPerDay: How many the visitor takes a day, for a 30-day estimate.
   * :return: {ok, ...} with per-dose prices and savings, or {ok: false, reason}.
   */
  comparePrice(drugCode, brandMrp, brandPackCount, dosesPerDay = 1) {
    const item = this.byCode.get(Number(drugCode));
    if (!item) {
      return { ok: false, reason: `No Jan Aushadhi product has drug code ${drugCode}.` };
    }
    if (!item.priced) {
      return { ok: false, reason: `PMBI has not published an MRP for drug code ${drugCode} yet ("under process"), so no saving can be worked out.` };
    }
    if (!item.pack.count) {
      return { ok: false, reason: `Drug code ${drugCode} is sold as "${item.unitSize}", not by the tablet or capsule, so a per-dose comparison would be a guess.` };
    }
    if (!(brandMrp > 0) || !(brandPackCount >= 1)) {
      return { ok: false, reason: "Give the MRP printed on your pack and how many tablets or capsules it holds." };
    }
    if (!(dosesPerDay > 0 && dosesPerDay <= 12)) {
      return { ok: false, reason: "Doses per day must be between 1 and 12." };
    }
    const brandUnit = brandMrp / brandPackCount;
    const janUnit = item.mrp / item.pack.count;
    const savingPerDose = brandUnit - janUnit;
    const monthDoses = 30 * dosesPerDay;
    return {
      ok: true,
      drugCode: item.drugCode,
      genericName: item.genericName,
      janAushadhi: { mrp: item.mrp, packCount: item.pack.count, perDose: roundTo(janUnit, 2) },
      brand: { mrp: roundTo(brandMrp, 2), packCount: brandPackCount, perDose: roundTo(brandUnit, 2) },
      dosesPerDay,
      perMonth: {
        janAushadhi: roundTo(janUnit * monthDoses, 2),
        brand: roundTo(brandUnit * monthDoses, 2),
        saving: roundTo(savingPerDose * monthDoses, 2),
      },
      savingPercent: roundTo((savingPerDose / brandUnit) * 100, 1),
      note: "Prices are MRPs: shops may sell below MRP. Same composition is not always the same medicine for you: confirm with your doctor or pharmacist before switching.",
    };
  }
}

function titleCase(s) {
  return s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}
