"use strict";

/* Bibliothèque de codes : définitions génériques (toutes marques) et définitions propres à un constructeur.
   Les données sont dans codes.csv (code;marque;francais;anglais), modifiable dans un tableur. */

const MARQUES = {
  RENAULT: ["Renault", "Renault, Dacia"],
  PSA: ["PSA", "Peugeot, Citroën, DS"],
  VAG: ["VAG", "Volkswagen, Audi, Seat, Skoda"],
  BMW: ["BMW", "BMW, Mini"],
  MERCEDES: ["Mercedes", "Mercedes-Benz"],
  OPEL: ["Opel", "Opel"],
};
const FAMILLES = {
  P: ["Motopropulseur", "Moteur, boîte de vitesses, dépollution", "Moteur"],
  C: ["Châssis", "Freinage, direction, suspension"],
  B: ["Carrosserie", "Habitacle, airbags, confort"],
  U: ["Réseau", "Communication entre calculateurs"],
};
// Troisième caractère des codes génériques P0xxx (SAE J2012).
const GROUPES_P0 = {
  0: "Mesure air et carburant", 1: "Mesure air et carburant", 2: "Circuit d'injection",
  3: "Allumage et ratés de combustion", 4: "Dépollution", 5: "Vitesse et ralenti",
  6: "Calculateur et sorties", 7: "Transmission", 8: "Transmission", 9: "Transmission",
};

let definitions = [];
let definitionsDuCode = new Map();

async function chargerBibliotheque() {
  const reponse = await fetch("codes.csv");
  if (!reponse.ok) throw new Error(reponse.status);
  const lignes = (await reponse.text()).split(/\r?\n/).slice(1);
  definitions = lignes.filter(Boolean).map((l) => {
    const [code, marque, fr, en] = l.split(";");
    return { code, marque, fr, en };
  });
  definitionsDuCode = Map.groupBy
    ? Map.groupBy(definitions, (d) => d.code)
    : definitions.reduce((m, d) => m.set(d.code, [...(m.get(d.code) ?? []), d]), new Map());
}

/** Deuxième caractère : P1, P30 à P33, puis B, C et U en 1 ou 2 sont laissés aux constructeurs. */
const estConstructeur = (code) => (code[0] === "P" ? /^P(1|3[0-3])/ : /^[BCU][12]/).test(code);
// Espace insécable : le deux-points français ne passe jamais seul à la ligne.
const libelle = (def) => (langue === "en" ? def.en : def.fr.replaceAll(" : ", "\u00a0: "));
const nomMarque = (def) => (def.marque ? MARQUES[def.marque][0] : t("Générique"));
const pourMarque = (def, marque) => !marque || !def.marque || def.marque === marque;

/** Recherche par mots, dans les deux langues. Le texte sans accent n'est calculé qu'à la première recherche. */
function definitionsParTexte(mots) {
  // Un nombre se cherche entier : « cylindre 2 » ne doit pas trouver le cylindre 12.
  const tests = mots.map((m) => (/^\d+$/.test(m) ? (x) => new RegExp(`(?<!\\d)${m}(?!\\d)`).test(x) : (x) => x.includes(m)));
  return definitions.filter((d) => {
    d.recherche ??= sansAccent(`${d.fr} ${d.en}`);
    return tests.every((trouve) => trouve(d.recherche));
  });
}

function groupe(code) {
  if (estConstructeur(code)) return t("Codes constructeur {0}", code.slice(0, 2));
  if (/^P0[A-F]/.test(code)) return t("Propulsion hybride et électrique");
  if (code.startsWith("P0")) return t(GROUPES_P0[code[2]]);
  if (code[0] === "P") return t("Codes génériques {0}", code.slice(0, 2));
  return t(FAMILLES[code[0]][0]);
}
