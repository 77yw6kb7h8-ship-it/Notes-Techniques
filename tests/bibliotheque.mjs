// Vérifie codes.csv : chaque ligne a quatre champs, un code valide, une marque connue, et aucun doublon.
import { readFileSync } from "node:fs";
const lire = (f) => readFileSync(new URL(`../interface/${f}`, import.meta.url), "utf8");
const { MARQUES, estConstructeur } = new Function(`${lire("bibliotheque.js")}; return { MARQUES, estConstructeur };`)();
const [entete, ...lignes] = lire("codes.csv").trimEnd().split("\n");
const vus = new Set();
const erreurs = entete === "code;marque;francais;anglais" ? [] : ["en-tête inattendu"];
const compte = {};
for (const l of lignes) {
  const champs = l.split(";");
  const [code, marque, fr, en] = champs;
  if (champs.length !== 4 || !fr || !en) erreurs.push(`champs : ${l}`);
  if (!/^[PCBU][0-3][0-9A-F]{3}$/.test(code)) erreurs.push(`code : ${l}`);
  if (marque && !MARQUES[marque]) erreurs.push(`marque : ${l}`);
  if (estConstructeur(code) !== !!marque) erreurs.push(`générique ou constructeur : ${l}`);
  if (vus.has(code + marque)) erreurs.push(`doublon : ${l}`);
  vus.add(code + marque);
  compte[marque || "génériques"] = (compte[marque || "génériques"] ?? 0) + 1;
}
console.log(`${lignes.length} définitions, ${erreurs.length} erreurs`, compte);
erreurs.slice(0, 20).forEach((e) => console.log(`  ${e}`));
process.exit(erreurs.length ? 1 : 0);
