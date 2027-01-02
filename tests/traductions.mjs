// Vérifie que chaque texte affiché a sa traduction anglaise, avec les mêmes valeurs {0}, {1}…
import { readFileSync } from "node:fs";
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const ANGLAIS = new Function(`${lire("interface/langues.js")}; return ANGLAIS;`)();

const textes = new Set(["Notes techniques"]);
const page = lire("interface/index.html").split("<body>")[1].replace(/<div class="langues"[\s\S]*?<\/div>/, "");
for (const [, s] of page.matchAll(/>([^<>]+)</g)) if (s.trim()) textes.add(s.trim());
for (const [, s] of lire("interface/index.html").matchAll(/aria-label="([^"]+)"/g)) textes.add(s);

const app = lire("interface/bibliotheque.js") + lire("interface/app.js");
for (const [, s] of app.matchAll(/\bt\("([^"]+)"/g)) textes.add(s);
for (const [, s] of app.matchAll(/accorder\([^;]*?"(\{0\} \w+)"/g)) textes.add(s).add(`${s}s`);
// Tables de familles et de groupes
for (const bloc of app.matchAll(/const (?:FAMILLES|GROUPES_P0|FILTRES|PORTEES) = \{([\s\S]*?)\n\};/g))
  for (const [, s] of bloc[1].replaceAll(`"":`, "").matchAll(/"([^"]+)"/g)) textes.add(s);
for (const f of ["src/main.rs", "src/index.rs"])
  for (const [, s] of lire(f).matchAll(/Message::new\(\s*"([^"]+)"/g)) textes.add(s);

const valeurs = (s) => (s.match(/\{\d\}/g) ?? []).sort().join();
const absents = [...textes].filter((s) => !(s in ANGLAIS));
const inutiles = Object.keys(ANGLAIS).filter((s) => !textes.has(s));
const decales = Object.entries(ANGLAIS).filter(([fr, en]) => valeurs(fr) !== valeurs(en)).map(([fr]) => fr);
console.log(`${textes.size} textes, ${absents.length} sans traduction, ${inutiles.length} inutilisés, ${decales.length} aux valeurs différentes`);
for (const [nom, liste] of Object.entries({ absents, inutiles, decales })) for (const s of liste) console.log(`  ${nom} : ${s}`);
process.exit(absents.length || decales.length ? 1 : 0);
