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

/** « 0 code » en français, « 0 codes » en anglais. */
const accorder = (n, modele) => t(n > 1 || (n === 0 && langue === "en") ? `${modele}s` : modele, n);
const traduire = (message) => t(message.texte, ...message.valeurs);
const sansAccent = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const adresse = (note) => "note/" + note.fichier.split("/").map(encodeURIComponent).join("/");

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
    throw new Error(t("L'application ne répond plus. Relancez-la, puis rechargez la page."));
  }
  const resultat = await reponse.json();
  if (!reponse.ok) throw new Error(traduire(resultat.erreur));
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
      if (resultats.length) message = t("Aucune note pour {0}. Voici celles du code {1}.", code, base);
    }
    if (!resultats.length) {
      message = code ? t("Aucune note pour {0} dans ce dossier.", code) : t("Aucun code ni titre ne correspond à « {0} ».", saisie);
      if (code?.length >= 5) proposer = code;
    } else if (!message && resultats.length > MAX_RESULTATS) {
      message = t("{0} notes correspondent. Continuez la saisie pour préciser.", resultats.length);
    }
  }

  const zone = $("message");
  zone.replaceChildren(creer("span", { textContent: message }));
  if (proposer && donnees.local && donnees.notes.length) {
    zone.append(creer("button", {
      type: "button", className: "plein", textContent: t("Associer un fichier à {0}", proposer),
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
    creer("span", { className: "code", textContent: code || t("Aucun") }),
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
  $("rang").textContent = t("{0} sur {1}", rang + 1, liste.length);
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
  fermerPdf();
  zone.scrollTo(0, 0);
  if (note.ext === "pdf" && TACTILE) {
    afficherPdf(zone, url);
  } else if (["pdf", "html", "htm"].includes(note.ext)) {
    const cadre = creer("iframe", { title: note.titre });
    // Une note HTML ne peut ni exécuter de script ni toucher à l'application.
    if (note.ext !== "pdf") cadre.sandbox = "";
    cadre.src = url;
    zone.replaceChildren(cadre);
  } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(note.ext)) {
    zone.replaceChildren(creer("img", { src: url, alt: note.titre }));
  } else if (["md", "txt"].includes(note.ext)) {
    const page = creer("div", { className: "texte" });
    zone.replaceChildren(page);
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((t) => page.append(...(note.ext === "md" ? miseEnForme(t) : [creer("pre", { textContent: t })])))
      .catch(() => page.append(t("Cette note n'a pas pu être lue. Elle a peut-être été déplacée.")));
  } else {
    const action = donnees.local
      ? creer("button", { type: "button", className: "plein", textContent: t("Ouvrir le fichier"), onclick: ouvrirAilleurs })
      : creer("a", { className: "plein", textContent: t("Télécharger"), href: url, download: note.fichier.split("/").pop() });
    zone.replaceChildren(creer("div", { className: "sans-apercu" },
      creer("p", { textContent: t("Les fichiers {0} s'ouvrent dans leur application.", note.ext.toUpperCase()) }), action));
  }
}

/* PDF sur écran tactile : Safari n'affiche que la première page d'un PDF intégré, on dessine donc les pages */

const TACTILE = matchMedia("(pointer: coarse)").matches;
const ZOOMS = [1, 1.5, 2, 3];
let pdf = null;

function fermerPdf() {
  pdf?.observateur?.disconnect();
  pdf?.chargement?.destroy();
  pdf = null;
  $("zoom").hidden = true;
}

async function afficherPdf(zone, url) {
  const courant = (pdf = { zoom: 0 });
  zone.replaceChildren(creer("p", { className: "attente", textContent: t("Chargement de la note…") }));
  try {
    const [lib, reponse] = await Promise.all([import("./pdf.mjs"), fetch(url)]);
    if (!reponse.ok) throw new Error(reponse.status);
    const data = await reponse.arrayBuffer();
    if (pdf !== courant) return;
    lib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.mjs", document.baseURI).href;
    courant.chargement = lib.getDocument({ data, wasmUrl: new URL("./", document.baseURI).href });
    const doc = await courant.chargement.promise;
    const pages = creer("div", { className: "pages" });
    // Seules les pages proches de l'écran sont dessinées : l'iPhone limite la mémoire des images.
    courant.observateur = new IntersectionObserver((vues) => vues.forEach((v) => {
      if (v.isIntersecting) dessiner(v.target);
      else v.target.replaceChildren();
    }), { root: zone, rootMargin: "800px 0px" });
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      if (pdf !== courant) return;
      const { width, height } = page.getViewport({ scale: 1 });
      const el = creer("div", { className: "page", page });
      el.style.aspectRatio = `${width} / ${height}`;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", t("Page {0} sur {1}", n, doc.numPages));
      pages.append(el);
      if (n === 1) zone.replaceChildren(pages);
      courant.observateur.observe(el);
    }
    $("zoom").hidden = false;
    reglerZoom(0);
  } catch {
    if (pdf === courant) {
      zone.replaceChildren(creer("p", { className: "attente", textContent: navigator.onLine
        ? t("Cette note n'a pas pu être lue. Elle a peut-être été déplacée.")
        : t("Cette note n'est pas disponible hors connexion. Ouvrez-la une première fois avec du réseau.") }));
    }
  }
}

async function dessiner(el) {
  const base = el.page.getViewport({ scale: 1 });
  const largeur = Math.min(el.clientWidth * Math.min(devicePixelRatio, 3), 3000);
  const viewport = el.page.getViewport({ scale: largeur / base.width });
  const canvas = creer("canvas", { width: Math.round(viewport.width), height: Math.round(viewport.height) });
  el.dessin = canvas;
  try {
    await el.page.render({ canvas, viewport }).promise;
    if (el.dessin === canvas) el.replaceChildren(canvas);
  } catch { /* note fermée pendant le dessin */ }
}

function reglerZoom(pas) {
  const zone = $("apercu");
  const pages = zone.querySelector(".pages");
  if (!pdf || !pages) return;
  const avant = ZOOMS[pdf.zoom];
  pdf.zoom = Math.max(0, Math.min(ZOOMS.length - 1, pdf.zoom + pas));
  const rapport = ZOOMS[pdf.zoom] / avant;
  // Le centre de l'écran reste en place quand on change d'échelle.
  const x = (zone.scrollLeft + zone.clientWidth / 2) * rapport - zone.clientWidth / 2;
  const y = (zone.scrollTop + zone.clientHeight / 2) * rapport - zone.clientHeight / 2;
  pages.style.width = `${ZOOMS[pdf.zoom] * 100}%`;
  if (pas) zone.scrollTo(x, y);
  $("reduire").disabled = pdf.zoom === 0;
  $("agrandir").disabled = pdf.zoom === ZOOMS.length - 1;
  if (pas) pages.querySelectorAll(".page").forEach((el) => { if (el.firstChild) dessiner(el); });
}
$("reduire").onclick = () => reglerZoom(-1);
$("agrandir").onclick = () => reglerZoom(1);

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
    await appeler("api/ouvrir", { fichier: lecture.liste[lecture.rang].note.fichier });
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
  remplir("consultes", liste, t("Les codes que vous ouvrez s'affichent ici."));
}

function afficherFamilles(entrees) {
  const nombre = (l) => entrees.filter((e) => e.code[0] === l).length;
  const boutons = Object.entries(FAMILLES).map(([lettre, [nom, detail]], i) => {
    const b = creer("button", { type: "button", className: i ? "" : "ouvert", onclick: () => { filtrer(lettre); $("index").scrollIntoView(); } },
      creer("span", { className: "nom", textContent: t(nom) }),
      creer("span", { className: "lettre", textContent: lettre }),
      creer("span", { className: "detail", textContent: `${t(detail)}. ${accorder(nombre(lettre), "{0} code")}.` }));
    const deplier = () => boutons.forEach((x) => x.classList.toggle("ouvert", x === b));
    b.addEventListener("pointerenter", deplier);
    b.addEventListener("focus", deplier);
    return b;
  });
  $("familles").replaceChildren(...boutons);
}

const groupe = (code) =>
  code.startsWith("P0") ? (GROUPES_P0[code[2]] ? t(GROUPES_P0[code[2]]) : t("Autres codes P0"))
  : code[0] === "P" ? t("Autres codes motopropulseur")
  : t(FAMILLES[code[0]][0]);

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
    const b = creer("button", { type: "button", textContent: l ? t(FAMILLES[l][0]) : t("Tous"), onclick: () => filtrer(l) });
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
  if (!liste.length) blocs.push(creer("p", { textContent: filtre ? t("Aucun code de cette famille dans le dossier.") : t("Aucun code référencé pour l'instant.") }));
  $("liste").replaceChildren(...blocs);
  $("total").textContent = t("{0} pour {1}",
    accorder(new Set(toutes.map((e) => e.code)).size, "{0} code"),
    accorder(donnees.notes.filter((n) => n.codes.length).length, "{0} note"));
  window.ScrollTrigger?.refresh();
}

function alerter(...messages) {
  $("alerte").hidden = !messages.length;
  $("alerte").replaceChildren(...messages.map((textContent) => creer("p", { textContent })));
}

function afficher(nouvelles) {
  donnees = nouvelles;
  document.body.classList.toggle("est-local", donnees.local);
  const alertes = donnees.alertes.map(traduire);
  if (donnees.erreur) alertes.unshift(t("Dossier illisible : {0}. Vérifiez que {1} est accessible, ou choisissez un autre dossier.", donnees.erreur, donnees.dossier));
  alerter(...alertes);

  const sans = donnees.notes.filter((n) => !n.codes.length);
  $("sans-code").textContent = sans.length
    ? t("{0} à référencer : {1}", accorder(sans.length, "{0} fichier"), sans.slice(0, 3).map((n) => n.fichier.split("/").pop()).join(", ") + (sans.length > 3 ? "…" : ""))
    : t("Tous les fichiers du dossier ont au moins un code.");
  $("dossier").textContent = donnees.publie
    ? (donnees.exemple ? t("Notes d'exemple, fictives : ne pas s'en servir pour une réparation.") : t("Notes publiées avec l'application."))
    : donnees.exemple
    ? t("Dossier d'exemple, avec des notes fictives. Choisissez le vôtre pour commencer.")
    : donnees.dossier ?? t("Aucun dossier choisi.");

  const recentes = [...donnees.notes].sort((a, b) => b.modifie - a.modifie).slice(0, 4)
    .map((note) => ({ note, code: note.codes[0] ?? "" }));
  remplir("modifies", recentes, t("Le dossier ne contient encore aucune note."));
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
  if (!tri.length) return alerter(t("Le dossier ne contient aucune note à référencer."));
  $("reference-fichier").replaceChildren(...tri.map((n) =>
    creer("option", { value: n.fichier, textContent: n.codes.length ? n.fichier : t("{0} (sans code)", n.fichier) })));
  $("reference-erreur").textContent = "";
  choisirFichier(code);
  $("reference").showModal();
  $("reference-codes").focus();
}

function choisirFichier(ajout = "") {
  const note = donnees.notes.find((n) => n.fichier === $("reference-fichier").value);
  const nom = note.codes.filter((c) => !note.codes_csv.includes(c));
  $("reference-nom").textContent = nom.length ? t("Déjà trouvé grâce à son nom : {0}", nom.join(", ")) : "";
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
    $("reference-erreur").textContent = t("Code non reconnu : {0}. Format attendu : P0301.", faux.join(", "));
    return;
  }
  try {
    afficher(await appeler("api/reference", { fichier: $("reference-fichier").value, codes: mots.join(" ") }));
    $("reference").close();
  } catch (err) {
    $("reference-erreur").textContent = err.message;
  }
};

document.querySelectorAll("[data-action=dossier]").forEach((b) => (b.onclick = async () => {
  b.disabled = true;
  try {
    afficher(await appeler("api/dossier", { langue }));
  } catch (e) {
    alerter(e.message);
  } finally {
    b.disabled = false;
  }
}));

/* Langue */

// Textes écrits dans la page, relevés avant tout affichage dynamique.
const textesFixes = [];
const releve = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (releve.nextNode()) {
  const noeud = releve.currentNode;
  const francais = noeud.data.trim();
  if (!francais || noeud.parentElement.closest(".langues, #methode")) continue;
  const [avant, apres] = noeud.data.split(francais);
  textesFixes.push(() => { noeud.data = avant + t(francais) + apres; });
}
document.querySelectorAll("[aria-label]").forEach((el) => {
  const francais = el.getAttribute("aria-label");
  textesFixes.push(() => el.setAttribute("aria-label", t(francais)));
});
const methode = $("methode").textContent;
let revelation = null;

function appliquerLangue() {
  document.documentElement.lang = langue;
  document.title = t("Notes techniques");
  textesFixes.forEach((traduireTexte) => traduireTexte());
  document.querySelectorAll("[data-langue]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.langue === langue));
  revelerMethode();
}

document.querySelectorAll("[data-langue]").forEach((b) => (b.onclick = () => {
  langue = b.dataset.langue;
  try {
    localStorage.setItem("langue", langue);
  } catch { /* stockage refusé : le choix vaut pour cette visite */ }
  appliquerLangue();
  afficher(donnees);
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
  if (resultats.length) {
    champ.blur();
    lire(resultats, choisi);
  }
  else if (!champ.value.trim()) champ.focus();
};
$("precedente").onclick = () => defiler(-1);
$("suivante").onclick = () => defiler(1);
$("externe").onclick = ouvrirAilleurs;
$("fermer").onclick = () => $("lecteur").close();
$("lecteur").onclose = () => {
  fermerPdf();
  $("apercu").replaceChildren();
  history.replaceState(null, "", location.pathname);
  // Prêt pour le code suivant : la prochaine frappe remplace l'ancien.
  if (scrollY < innerHeight / 2) {
    champ.focus({ preventScroll: true });
    champ.select();
  }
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
    afficher(await appeler("api/index.json"));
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
  });
  media.add("(min-width: 761px) and (min-height: 600px)", () => {
    ScrollTrigger.create({
      trigger: ".index", pin: ".index-titre", pinSpacing: false, start: "top top",
      end: () => `+=${Math.max(0, document.querySelector(".index").offsetHeight - document.querySelector(".index-titre").offsetHeight)}`,
      invalidateOnRefresh: true,
    });
  });
}

/** Mode d'emploi : ses mots s'éclairent au défilement, à refaire quand la langue change. */
function revelerMethode() {
  revelation?.scrollTrigger.kill();
  revelation?.kill();
  revelation = null;
  const texte = $("methode");
  texte.textContent = t(methode);
  if (!window.gsap || !window.ScrollTrigger || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const mots = texte.textContent.split(" ").map((m) => creer("span", { textContent: m }));
  texte.replaceChildren(...mots.flatMap((m) => [m, " "]));
  revelation = gsap.fromTo(mots, { opacity: 0.18 }, { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: texte, start: "top 80%", end: "bottom 55%", scrub: true } });
}

(async () => {
  animer();
  appliquerLangue();
  const lien = lireCode(decodeURIComponent(location.hash.slice(1)));
  await actualiser();
  if (lien?.length >= 5) {
    champ.value = lien;
    chercher();
    if (resultats.length === 1) lire(resultats, 0);
  }
  // Version en ligne : installable et consultable sans réseau.
  if (donnees.publie && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
