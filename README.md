# DawaSaathi

**Find the Jan Aushadhi generic that matches your prescription, from the official price list, with agents that show their work.**

DawaSaathi (Hindi for "medicine companion") is an open agentic website for India. A patient types or pastes what is printed on their strips, or a whole prescription. DawaSaathi returns the Jan Aushadhi product with the same active ingredients, strength, dosage form and release type, along with:

- its official MRP;
- the price per dose and per month;
- every way the near matches differ.

It is built on the [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) protocol, so other agent websites can call it too.

- Live site: https://karthaa.github.io/dawasaathi/
- Example link: https://karthaa.github.io/dawasaathi/?q=Pantoprazole+40+mg+%2B+Domperidone+30+mg+SR#find
- Entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/)

![Search results for Pantoprazole 40 mg + Domperidone 30 mg SR](img/screens/results.jpg)

## The problem

Jan Aushadhi Kendras are the Government of India's generic medicine stores, run under PMBJP. They sell quality-tested generics at government-set prices, often a small fraction of branded MRPs. But a patient holding a branded strip, such as "Pan-D", rarely knows which of the 2,453 Jan Aushadhi products is the same medicine.

A wrong guess is risky. "Pantoprazole 40 + Domperidone 30 **SR**" and "Pantoprazole 40 + Domperidone **10**" look alike, but they are different medicines.

## What DawaSaathi does

- **Matches compositions exactly.** It reads active ingredients, salts, strength (including per-ml concentrations and IU), dosage form and release type (SR, ER, CR, MR, GR, EC, DR, ODT and so on). Each result gets one of three tiers:
  - **Same medicine**;
  - **Close, but check**, with each difference spelled out;
  - **Related only**.
- **Uses the official list only.** Every product, code and MRP comes from a dated snapshot of the PMBI Product & MRP List, and nothing is estimated. PMBI lists 353 products as "MRP under process", and DawaSaathi shows them that way.
- **Shows the money.** It gives the price per tablet or capsule and per 30 days. Enter the MRP and pack size printed on your own strip, and it shows what you would save per month and per year.
- **Keeps a printable medicine list** for the pharmacist, stored only in your browser.
- **Reads prescriptions with agents.** Paste a prescription in any language, such as "Tab Telma 40 1-0-0, Tab Glycomet SR 500 1-0-1, Tab Atorva 10 0-0-1". Two agents handle it:
  1. A prescription-reader agent splits it into medicines and turns 1-0-1, OD, BD or TDS into doses per day.
  2. It searches for each medicine with the page's own search.
  3. The assistant shows one table and builds your list.
- **Refuses to guess.** If it doesn't recognise a brand name, it says so and asks for the composition printed on the strip. The agents give no medical advice, and they direct emergencies to 112.
- **Is itself a service.** Any other agent website can call DawaSaathi's network, after its own visitor agrees, and use its read-only search and price comparison.

## Screenshots

From a live run on the published site, with a free model through OpenRouter (details under [Testing](#testing)):

![The assistant's answer for a pasted prescription: three exact matches and the monthly total](img/screens/assistant-prescription.jpg)

![Developer view: the front agent hands the prescription to prescription_reader, which calls the page's search once per medicine](img/screens/agent-trace.jpg)

![The medicine list the assistant built, with doses per day and the 30-day total](img/screens/my-list.jpg)

![Clearing the list: the browser asks first and names every medicine that will go](img/screens/clear-confirm.jpg)

## How it works

![Architecture: everything runs in the visitor's browser](img/architecture.svg)

| Part | File | What it does |
|---|---|---|
| Matching engine | `engine/dawa-engine.js` | A pure, deterministic ES module that does the parsing, typo-tolerant name matching (Damerau-Levenshtein), tiers, differences and price maths. No model is involved. |
| Catalog | `data/catalog.json` | 2,453 products in 68 groups. `scripts/build_catalog.mjs` builds it from the CSV snapshot and records the snapshot's SHA-256. |
| Page object | `script.js` | `App.page` handles search, compare, add, remove, clear and state. The page's own buttons and the agents call the same methods, so the rules live in one place. |
| Page UI | `ui.js`, `index.html`, `styles.css` | Results cards, price comparison, the list and the print view. All DOM is built with `textContent`, never `innerHTML`. |
| Website actions | `site-actions.js` | Six tools for the agents: `get_page_state`, `find_generic` and `compare_price` (read), `add_to_list` and `remove_from_list` (write), and `clear_list` (irreversible). |
| Agent network | `dawasaathi.hocon` → `dawasaathi.network.json` | `dawasaathi_assistant` (the front agent) and `prescription_reader` (a specialist). Under the grounding rules, facts come only from tool results. |
| Confirmation | `site.js` | Clearing the list opens a dialog that lists exactly what will be removed. A stale list version or an empty list is refused before any dialog opens. |
| Action bridge | `bridge/bridge-actions.js` | Shares the read-only `get_page_state`, `find_generic` and `compare_price` with every site. It runs on a fresh page object with no storage, so a caller can never see a visitor's list. |
| Runtime | `runtime/` | The reference `nsdeploy` browser runtime from cognizant-ai-labs/agentic-web, unchanged. |

Model calls go from the visitor's browser to the router they choose, using their own key. That can be Otari, OpenRouter or any OpenAI-compatible provider. The site has no server and holds no secrets.

## The data

- **Source:** the *Product & MRP List* of the Pradhan Mantri Bhartiya Janaushadhi Pariyojana, published by the Pharmaceuticals & Medical Devices Bureau of India (PMBI), Department of Pharmaceuticals, Government of India: https://janaushadhi.gov.in/product-portfolio/product-mrp-list
- **Snapshot:** retrieved on 21 December 2026 and kept unmodified in `data/source/janaushadhi_product_mrp_list_2026-12-21.csv`. Its SHA-256 is `6daf4990…12beaa`, recorded in `data/catalog.json`.
- **Permission:** PMBI's copyright policy allows its material to be reproduced free of charge, with PMBI's permission and a prominent acknowledgement of the source. Every page acknowledges the source, and the maintainer is asking PMBI for permission. If PMBI declines, the snapshot will be replaced by links to the official list.
- **Independence:** DawaSaathi is an independent open-source project. It is not run by, or affiliated with, PMBI or the Government of India.

## Run it

Any static file server works. With Node 20 or later:

```shell
git clone https://github.com/Karthaa/dawasaathi && cd dawasaathi
npx --yes serve -l 8080 .        # or any static server
```

Then open http://localhost:8080/ and add your own AI provider key in "AI model settings".

For other sites to be able to call it, serve the agent files with CORS, as `vercel.json` and `_headers` do.

After a new snapshot, rebuild the catalog. After editing `dawasaathi.hocon`, rebuild the network:

```shell
node scripts/build_catalog.mjs
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs dawasaathi.hocon --manifest agent-manifest.json
```

## Testing

```shell
npm test        # node --test "tests/*.test.mjs"
```

On 21 December 2026, all 32 tests passed.

`tests/engine.test.mjs` checks the engine against the real snapshot:
- Nine common prescriptions each match the right drug code as "same": Telmisartan 40, Atorvastatin 10, Metformin 500 SR, Telmisartan + Amlodipine, Amoxycillin + Clavulanate, Levothyroxine 50 mcg, Vitamin D3 60000 IU, Paracetamol 500, and Pantoprazole + Domperidone SR.
- Typos and brand names still match.
- Unknown names are reported, never guessed.
- A missing release type is pointed out.
- A different strength is never "same".
- The price maths matches a hand calculation: ₹150 for 15 tablets is ₹300 a month, against ₹37.14 for the Jan Aushadhi product.

`tests/agentified.test.mjs` runs the real runtime and the real page code with a scripted model:
- The network validates, and the grounding rules are present.
- Every action matches the manifest.
- Writes change exactly what they should.
- The irreversible action is hidden without a confirmation handler.
- Declining the dialog changes nothing.
- A stale or empty list opens no dialog.
- The dialog lists what will be removed, and only its confirm button confirms.
- A chat form that bundles the irreversible action runs nothing.
- The bridge shares only public reads, and never a list.

The Open Agentic Web conformance check (`conformance/check_site.mjs` from the challenge repo, run with Chrome 158 on a local server) gave these results:
- **Pass:** all file checks (S1, M1 to M5, L1, N1 to N12, F1, R1) and page checks P1, P3, P5 and P6.
- **P4:** passes for `clear_list`. It warns that `remove_from_list` has "remove" in its name. That action is a write on purpose, because a removed medicine can be added back.
- **P2:** the one real model request could not run, because the build machine's network blocks the model router. It runs in the judges' check.

### Live run with a real model

On 21 December 2026, on https://karthaa.github.io/dawasaathi/, with `z-ai/glm-5.3:free` through OpenRouter (connected with the page's own "Connect with OpenRouter" button):

1. "Tab Telma 40 1-0-0, Tab Glycomet SR 500 1-0-1, Tab Atorva 10 0-0-1. Which Jan Aushadhi medicines are the same, and what will a month cost?"
   - The front agent called `prescription_reader` once. The reader called `website_find_generic` three times, once per medicine.
   - The answer matched codes 300, 372 and 266, all "same", at 1, 2 and 1 doses a day: ₹37.14 + ₹64.74 + ₹27.24 = ₹129.12 for 30 days. It invented no brand prices and offered to add the three.
   - The whole message took 43 seconds: four model calls, and 9 ms for the three searches.
2. "Yes, add all three to my list." Three `website_add_to_list` calls. The page's list showed the three medicines and ₹129.12.
3. "Please clear my medicine list." `website_get_page_state`, then `website_clear_list` with the list's version. The browser's confirmation named all three medicines. That run stopped at the dialog; what happens after the visitor confirms or declines is covered by the automated tests above.

An earlier run on the same day, before the prescription reader was told to answer in plain text, tried to draw a card twice and ran past the runtime's 90-second limit for one message. That is why its instructions now say to answer in one short line per medicine.

The screenshots above come from this run. The page was saved from the browser and drawn again at 1280 pixels wide, and the last characters of the key are masked.

## Safety and privacy

- **No medical advice.** Matches are about composition only. The page and the agents tell the visitor to confirm any switch with their doctor or pharmacist.
- **Nothing tracked.** There are no accounts, analytics, cookies or server. The medicine list lives in the browser's local storage.
- **Your key stays with your provider.** The visitor's key and messages go only to the AI provider they choose, and the conformance check confirms the key goes nowhere else.
- **No sensitive questions.** The agents never ask for passwords, card details, Aadhaar or other ID numbers.
- **Confirmation first.** The only irreversible action, clearing the list, always asks in the browser before it runs.

## Limitations

- **Prices date.** Prices are MRPs from the snapshot date. Kendras can sell below MRP, and PMBI updates the list, so the date is shown everywhere.
- **No live stock.** To know whether a Kendra has a product today, use the official locator or the PMBJP helpline, 1800-180-8080.
- **Few brand names.** Only about 30 very common Indian brands are recognised. For any other brand, the visitor types the composition printed on the strip.
- **Text only.** It cannot read photos yet.
- **Free models are slow.** With the free model we tested, a three-medicine prescription took 43 to 55 seconds, and the runtime gives each message 90 seconds. A faster model, chosen in ⚙ AI model settings, shortens the wait.
- **Insulin and some biologicals** parse imperfectly, because the official names mix units and devices.
- **Not a clinical judgement.** "Same composition" says nothing about bioequivalence, excipients or the patient. Those are for the doctor or pharmacist.

## Roadmap

- Read a photo of a strip or prescription, using the visitor's own model.
- Find the nearest Kendra from the official store list.
- Translate the page text into Hindi, Malayalam and Tamil. The agents already reply in the visitor's language.
- Refresh the snapshot automatically every month, with a diff of price changes.
- Bring in partner agent sites, such as Kendra stock, teleconsultation and health-record sites, that call DawaSaathi's shared search.

## AI assistance

This project was built with substantial help from an AI coding agent (Claude, by Anthropic), directed and reviewed by the author. The design, code, tests and this README were written with that help. They were checked with the automated tests and the official conformance check above. The website's own assistant uses whatever model the visitor connects.

## Credits and licence

- **Code:** MIT licence, see `LICENSE`.
- **From agentic-web:** `runtime/`, `site.js`, `chat-follow.js` and the test harness in `tests/` (`agentified.test.mjs` and the stub and scripted-model modules) come from, or are adapted from, [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web). They are under the Apache License 2.0 (`runtime/LICENSE.txt`).
- **Data:** © Pharmaceuticals & Medical Devices Bureau of India (PMBI). See "The data" above.

Made by Sreehari S Kartha, Kerala, India.
