"use strict";

const $ = (id) => document.getElementById(id);
const champ = $("code");
const MAX_RESULTATS = 6;

const FAMILLES = {
  P: ["Motopropulseur", "Moteur, boîte de vitesses, dépollution"],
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

let donnees = { notes: [], alertes: [], local: false, dossier: null };
let resultats = [];
let choisi = 0;
let filtre = "";
let lecture = { liste: [], rang: 0 };

/* Petits outils */

function creer(balise, props = {}, ...enfants) {
  const el = Object.assign(document.createElement(balise), props);
  el.append(...enfants);
  return el;
}

const accorder = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const sansAccent = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const adresse = (note) => "/note/" + note.fichier.split("/").map(encodeURIComponent).join("/");

async function appeler(chemin, corps) {
  const options = corps && {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Notes": "1" },
    body: JSON.stringify(corps),
  };
  let reponse;
  try {
    reponse = await fetch(chemin, options);
  } catch {
    throw new Error("L'application ne répond plus. Relancez-la, puis rechargez la page.");
  }
  const resultat = await reponse.json();
  if (!reponse.ok) throw new Error(resultat.erreur);
  return resultat;
}

/* Recherche */

/** « p 03-01 », « PO301 » et « 0301 » donnent P0301. Rend null si la saisie n'est pas un code. */
function lireCode(saisie) {
  let t = saisie.toUpperCase().replace(/[\s\-.:_]/g, "");
  if (/^\d/.test(t)) t = "P" + t;
  t = t.slice(0, 1) + t.slice(1).replace(/O/g, "0");
  return /^[PBCU](\d[0-9A-F]{0,5})?$/.test(t) ? t : null;
}

function parCode(prefixe) {
  return donnees.notes
    .map((note) => ({ note, code: note.codes.find((c) => c === prefixe) ?? note.codes.find((c) => c.startsWith(prefixe)) }))
    .filter((r) => r.code)
    .sort((a, b) => a.code.localeCompare(b.code) || a.note.titre.localeCompare(b.note.titre, "fr"));
}

function parTitre(saisie) {
  const mots = sansAccent(saisie).split(/\s+/).filter(Boolean);
  return donnees.notes
    .filter((n) => mots.every((m) => sansAccent(`${n.titre} ${n.fichier}`).includes(m)))
    .map((note) => ({ note, code: note.codes[0] ?? "" }));
}

function chercher() {
  const saisie = champ.value.trim();
  const code = lireCode(saisie);
  let message = "";
  let proposer = "";
  resultats = [];
  choisi = 0;

  if (saisie) {
    resultats = code ? parCode(code) : parTitre(saisie);
    const base = code?.slice(0, 5);
    if (!resultats.length && code?.length > 5) {
      resultats = parCode(base);
      if (resultats.length) message = `Aucune note pour ${code}. Voici celles du code ${base}.`;
    }
    if (!resultats.length) {
      message = code ? `Aucune note pour ${code} dans ce dossier.` : `Aucun code ni titre ne correspond à « ${saisie} ».`;
      if (code?.length >= 5) proposer = code;
    } else if (!message && resultats.length > MAX_RESULTATS) {
      message = `${resultats.length} notes correspondent. Continuez la saisie pour préciser.`;
    }
  }

  const zone = $("message");
  zone.replaceChildren(creer("span", { textContent: message }));
  if (proposer && donnees.local && donnees.notes.length) {
    zone.append(creer("button", {
      type: "button", className: "plein", textContent: `Associer un fichier à ${proposer}`,
      onclick: () => ouvrirReference(proposer),
    }));
  }
  document.body.classList.toggle("trouve", resultats.length > 0);
  afficherResultats();
}

function afficherResultats() {
  const visibles = resultats.slice(0, MAX_RESULTATS);
  $("resultats").replaceChildren(...visibles.map((r, i) => {
    const li = creer("li", { className: "ligne", id: `resultat-${i}`, onclick: () => lire(resultats, i) }, ...cellules(r));
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", i === choisi);
    return li;
  }));
  champ.setAttribute("aria-expanded", visibles.length > 0);
  if (visibles.length) champ.setAttribute("aria-activedescendant", `resultat-${choisi}`);
  else champ.removeAttribute("aria-activedescendant");
}

function cellules({ note, code }) {
  return [
    creer("span", { className: "code", textContent: code || "Aucun" }),
    creer("span", { className: "titre", textContent: note.titre, title: note.fichier }),
    creer("span", { className: "ext", textContent: note.ext.toUpperCase() }),
  ];
}

const ligne = (r, liste, rang) =>
  creer("button", { type: "button", className: "ligne", onclick: () => lire(liste, rang) }, ...cellules(r));

/* Lecteur */

function lire(liste, rang) {
  lecture = { liste, rang };
  const { note, code } = liste[rang];
  $("lecteur-code").textContent = code;
  $("lecteur-titre").textContent = note.titre;
  $("defile").hidden = liste.length < 2;
  $("rang").textContent = `${rang + 1} sur ${liste.length}`;
  $("precedente").disabled = $("suivante").disabled = false;
  afficherApercu(note);
  if (!$("lecteur").open) $("lecteur").showModal();
  if (code) {
    history.replaceState(null, "", `#${code}`);
    memoriser(code, note.fichier);
  }
}

function afficherApercu(note) {
  const zone = $("apercu");
  const url = adresse(note);
  zone.scrollTop = 0;
  if (["pdf", "html", "htm"].includes(note.ext)) {
    zone.replaceChildren(creer("iframe", { src: url, title: note.titre }));
  } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(note.ext)) {
    zone.replaceChildren(creer("img", { src: url, alt: note.titre }));
  } else if (["md", "txt"].includes(note.ext)) {
    const page = creer("div", { className: "texte" });
    zone.replaceChildren(page);
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((t) => page.append(...(note.ext === "md" ? miseEnForme(t) : [creer("pre", { textContent: t })])))
      .catch(() => page.append("Cette note n'a pas pu être lue. Elle a peut-être été déplacée."));
  } else {
    const action = donnees.local
      ? creer("button", { type: "button", className: "plein", textContent: "Ouvrir le fichier", onclick: ouvrirAilleurs })
      : creer("a", { className: "plein", textContent: "Télécharger", href: url, download: note.fichier.split("/").pop() });
    zone.replaceChildren(creer("div", { className: "sans-apercu" },
      creer("p", { textContent: `Les fichiers ${note.ext.toUpperCase()} s'ouvrent dans leur application.` }), action));
  }
}

/** Markdown courant (titres, listes, gras), construit sans innerHTML : une note ne peut rien injecter. */
function miseEnForme(texte) {
  const blocs = [];
  const enrichir = (t) => t.split(/\*\*(.+?)\*\*/g).map((m, i) => (i % 2 ? creer("strong", { textContent: m }) : m));
  let paragraphe = null;
  for (const brute of texte.split(/\r?\n/)) {
    const l = brute.trim();
    const titre = l.match(/^(#{1,6})\s+(.*)/);
    const puce = l.match(/^(?:([-*])|\d+[.)])\s+(.*)/);
    if (titre) {
      blocs.push(creer("h3", { className: `niveau-${titre[1].length}` }, ...enrichir(titre[2])));
    } else if (puce) {
      const genre = puce[1] ? "UL" : "OL";
      if (blocs.at(-1)?.tagName !== genre) blocs.push(creer(genre));
      blocs.at(-1).append(creer("li", {}, ...enrichir(puce[2])));
    } else if (l) {
      if (paragraphe) paragraphe.append(" ", ...enrichir(l));
      else blocs.push((paragraphe = creer("p", {}, ...enrichir(l))));
      continue;
    }
    paragraphe = null;
  }
  return blocs;
}

function defiler(pas) {
  const { liste, rang } = lecture;
  if (liste.length > 1) lire(liste, (rang + pas + liste.length) % liste.length);
}

async function ouvrirAilleurs() {
  try {
    await appeler("/api/ouvrir", { fichier: lecture.liste[lecture.rang].note.fichier });
  } catch (e) {
    alerter(e.message);
    $("lecteur").close();
  }
}

/* Codes consultés, gardés dans ce navigateur */

function consultes() {
  try {
    const liste = JSON.parse(localStorage.getItem("consultes"));
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function memoriser(code, fichier) {
  const liste = [{ code, fichier }, ...consultes().filter((c) => c.code !== code)].slice(0, 12);
  try {
    localStorage.setItem("consultes", JSON.stringify(liste));
  } catch { /* stockage refusé : la liste reste simplement vide */ }
  afficherConsultes();
}

/* Affichage de la page */

function remplir(id, liste, vide) {
  $(id).replaceChildren(...(liste.length
    ? liste.map((r, i) => creer("li", {}, ligne(r, liste, i)))
    : [creer("li", { textContent: vide })]));
}

function afficherConsultes() {
  const liste = consultes()
    .map(({ code, fichier }) => ({ code, note: donnees.notes.find((n) => n.fichier === fichier && n.codes.includes(code)) }))
    .filter((r) => r.note)
    .slice(0, 5);
  remplir("consultes", liste, "Les codes que vous ouvrez s'affichent ici.");
}

function afficherFamilles(entrees) {
  const nombre = (l) => entrees.filter((e) => e.code[0] === l).length;
  const boutons = Object.entries(FAMILLES).map(([lettre, [nom, detail]], i) => {
    const b = creer("button", { type: "button", className: i ? "" : "ouvert", onclick: () => { filtrer(lettre); $("index").scrollIntoView(); } },
      creer("span", { className: "nom", textContent: nom }),
      creer("span", { className: "lettre", textContent: lettre }),
      creer("span", { className: "detail", textContent: `${detail}. ${accorder(nombre(lettre), "code")}.` }));
    const deplier = () => boutons.forEach((x) => x.classList.toggle("ouvert", x === b));
    b.addEventListener("pointerenter", deplier);
    b.addEventListener("focus", deplier);
    return b;
  });
  $("familles").replaceChildren(...boutons);
}

const groupe = (code) =>
  code.startsWith("P0") ? GROUPES_P0[code[2]] ?? "Autres codes P0"
  : code[0] === "P" ? "Autres codes motopropulseur"
  : FAMILLES[code[0]][0];

const ordre = (e) => Object.keys(FAMILLES).indexOf(e.code[0]);

function entreesIndex() {
  return donnees.notes
    .flatMap((note) => note.codes.map((code) => ({ note, code })))
    .sort((a, b) => ordre(a) - ordre(b) || a.code.localeCompare(b.code) || a.note.titre.localeCompare(b.note.titre, "fr"));
}

function filtrer(lettre) {
  filtre = lettre;
  const toutes = entreesIndex();
  const liste = toutes.filter((e) => e.code.startsWith(filtre));
  $("filtres").replaceChildren(...["", ...Object.keys(FAMILLES)].map((l) => {
    const b = creer("button", { type: "button", textContent: l ? FAMILLES[l][0] : "Tous", onclick: () => filtrer(l) });
    b.setAttribute("aria-pressed", l === filtre);
    return b;
  }));
  const blocs = [];
  let courant = "";
  liste.forEach((e, i) => {
    if (groupe(e.code) !== courant) {
      courant = groupe(e.code);
      blocs.push(creer("h3", { textContent: courant }));
    }
    blocs.push(ligne(e, liste, i));
  });
  if (!liste.length) blocs.push(creer("p", { textContent: filtre ? "Aucun code de cette famille dans le dossier." : "Aucun code référencé pour l'instant." }));
  $("liste").replaceChildren(...blocs);
  $("total").textContent = `${accorder(new Set(toutes.map((e) => e.code)).size, "code")} pour ${accorder(donnees.notes.filter((n) => n.codes.length).length, "note")}`;
  window.ScrollTrigger?.refresh();
}

function alerter(...messages) {
  $("alerte").hidden = !messages.length;
  $("alerte").replaceChildren(...messages.map((textContent) => creer("p", { textContent })));
}

function afficher(nouvelles) {
  donnees = nouvelles;
  document.body.classList.toggle("est-local", donnees.local);
  const alertes = [...donnees.alertes];
  if (donnees.erreur) alertes.unshift(`${donnees.erreur}. Vérifiez que ${donnees.dossier} est accessible, ou choisissez un autre dossier.`);
  alerter(...alertes);

  const sans = donnees.notes.filter((n) => !n.codes.length);
  $("sans-code").textContent = sans.length
    ? `${accorder(sans.length, "fichier")} à référencer : ${sans.slice(0, 3).map((n) => n.fichier.split("/").pop()).join(", ")}${sans.length > 3 ? "…" : ""}`
    : "Tous les fichiers du dossier ont au moins un code.";
  $("dossier").textContent = donnees.exemple
    ? "Dossier d'exemple, avec des notes fictives. Choisissez le vôtre pour commencer."
    : donnees.dossier ?? "Aucun dossier choisi.";

  const recentes = [...donnees.notes].sort((a, b) => b.modifie - a.modifie).slice(0, 4)
    .map((note) => ({ note, code: note.codes[0] ?? "" }));
  remplir("modifies", recentes, "Le dossier ne contient encore aucune note.");
  afficherConsultes();
  afficherFamilles([...new Set(entreesIndex().map((e) => e.code))].map((code) => ({ code })));
  filtrer(filtre);
  const garde = choisi;
  chercher();
  if (garde < Math.min(resultats.length, MAX_RESULTATS)) {
    choisi = garde;
    afficherResultats();
  }
}

/* Référencement */

function ouvrirReference(code = "") {
  const tri = [...donnees.notes].sort((a, b) => !!a.codes.length - !!b.codes.length);
  if (!tri.length) return alerter("Le dossier ne contient aucune note à référencer.");
  $("reference-fichier").replaceChildren(...tri.map((n) =>
    creer("option", { value: n.fichier, textContent: n.codes.length ? n.fichier : `${n.fichier} (sans code)` })));
  $("reference-erreur").textContent = "";
  choisirFichier(code);
  $("reference").showModal();
  $("reference-codes").focus();
}

function choisirFichier(ajout = "") {
  const note = donnees.notes.find((n) => n.fichier === $("reference-fichier").value);
  const nom = note.codes.filter((c) => !note.codes_csv.includes(c));
  $("reference-nom").textContent = nom.length ? `Déjà trouvé grâce à son nom : ${nom.join(", ")}` : "";
  $("reference-codes").value = [...note.codes_csv, ajout].filter(Boolean).join(" ");
}

let ajoutDemande = "";
document.querySelectorAll("[data-action=referencer]").forEach((b) => (b.onclick = () => { ajoutDemande = ""; ouvrirReference(); }));
$("reference-fichier").onchange = () => choisirFichier(ajoutDemande);
$("reference-annuler").onclick = () => $("reference").close();
$("reference-form").onsubmit = async (e) => {
  e.preventDefault();
  // Chaque mot doit être un code : une faute de frappe ne doit pas disparaître en silence.
  const mots = $("reference-codes").value.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const faux = mots.filter((m) => !/^[PBCU]\d([0-9A-F]{3,5}|[0-9A-F]{3}-\d[0-9A-F])$/.test(m));
  if (faux.length) {
    $("reference-erreur").textContent = `Code non reconnu : ${faux.join(", ")}. Format attendu : P0301.`;
    return;
  }
  try {
    afficher(await appeler("/api/reference", { fichier: $("reference-fichier").value, codes: mots.join(" ") }));
    $("reference").close();
  } catch (err) {
    $("reference-erreur").textContent = err.message;
  }
};

document.querySelectorAll("[data-action=dossier]").forEach((b) => (b.onclick = async () => {
  b.disabled = true;
  try {
    afficher(await appeler("/api/dossier", {}));
  } catch (e) {
    alerter(e.message);
  } finally {
    b.disabled = false;
  }
}));

/* Clavier et événements */

champ.oninput = chercher;
champ.onkeydown = (e) => {
  const nombre = Math.min(resultats.length, MAX_RESULTATS);
  if (!nombre || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  choisi = (choisi + (e.key === "ArrowDown" ? 1 : -1) + nombre) % nombre;
  afficherResultats();
};
$("recherche").onsubmit = (e) => {
  e.preventDefault();
  if (resultats.length) lire(resultats, choisi);
  else if (!champ.value.trim()) champ.focus();
};
$("precedente").onclick = () => defiler(-1);
$("suivante").onclick = () => defiler(1);
$("externe").onclick = ouvrirAilleurs;
$("fermer").onclick = () => $("lecteur").close();
$("lecteur").onclose = () => {
  $("apercu").replaceChildren();
  history.replaceState(null, "", location.pathname);
  // Prêt pour le code suivant : la prochaine frappe remplace l'ancien.
  if (scrollY < innerHeight / 2) champ.select();
};
addEventListener("keydown", (e) => {
  if ($("lecteur").open) {
    if (e.key === "ArrowLeft") defiler(-1);
    if (e.key === "ArrowRight") defiler(1);
  } else if (e.key === "/" && !/INPUT|SELECT/.test(document.activeElement.tagName) && !$("reference").open) {
    e.preventDefault();
    scrollTo({ top: 0 });
    champ.select();
  }
});

async function actualiser() {
  try {
    afficher(await appeler("/api/index"));
  } catch (e) {
    alerter(e.message);
  }
}
// Une note ajoutée dans le Finder apparaît dès qu'on revient sur la page.
addEventListener("focus", () => { if (!document.querySelector("dialog[open]")) actualiser(); });

/* Prise diagnostic : deux rangées de huit broches */
for (let i = 0; i < 16; i++) {
  const haut = i < 8;
  const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const attributs = { x: (haut ? 112 : 132) + (i % 8) * (haut ? 56 : 51), y: haut ? 82 : 194, width: 24, height: 46, rx: 5 };
  for (const [k, v] of Object.entries(attributs)) r.setAttribute(k, v);
  $("broches").append(r);
}

/* Mouvement : jamais sur la saisie ni sur les résultats, qui doivent rester instantanés */
function animer() {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const media = gsap.matchMedia();
  media.add("(prefers-reduced-motion: no-preference)", () => {
    gsap.from(".prise", { xPercent: 18, yPercent: 14, rotation: 6, duration: 1.1, ease: "power3.out" });
    gsap.to(".prise", { yPercent: -18, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    const texte = $("methode");
    const mots = texte.textContent.split(" ").map((m) => creer("span", { textContent: m }));
    texte.replaceChildren(...mots.flatMap((m) => [m, " "]));
    gsap.fromTo(mots, { opacity: 0.18 }, { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: texte, start: "top 80%", end: "bottom 55%", scrub: true } });
  });
  media.add("(min-width: 761px)", () => {
    ScrollTrigger.create({
      trigger: ".index", pin: ".index-titre", pinSpacing: false, start: "top top",
      end: () => `+=${Math.max(0, document.querySelector(".index").offsetHeight - document.querySelector(".index-titre").offsetHeight)}`,
      invalidateOnRefresh: true,
    });
  });
}

(async () => {
  animer();
  const lien = lireCode(decodeURIComponent(location.hash.slice(1)));
  await actualiser();
  if (lien?.length >= 5) {
    champ.value = lien;
    chercher();
    if (resultats.length === 1) lire(resultats, 0);
  }
})();
