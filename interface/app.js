"use strict";

const $ = (id) => document.getElementById(id);
const champ = $("code");
const MAX_RESULTATS = 40;
const TACTILE = matchMedia("(pointer: coarse)").matches;
// Même condition que dans style.css : un téléphone, debout ou couché.
const TELEPHONE = matchMedia("(max-width: 760px), (max-height: 500px) and (pointer: coarse)");


let donnees = { notes: [], alertes: [], local: false, dossier: null };
let resultats = [];
let choisi = 0;
let filtre = "";
let portee = "";
let marque = lireReglage("marque");
if (!MARQUES[marque]) marque = "";
let lecture = { liste: [], rang: 0 };

/* Petits outils */

function lireReglage(nom) {
  try {
    return localStorage.getItem(nom) ?? "";
  } catch {
    return "";
  }
}

function garderReglage(nom, valeur) {
  try {
    localStorage.setItem(nom, valeur);
  } catch { /* stockage refusé : le choix vaut pour cette visite */ }
}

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

/** Définitions d'un code ou d'un début de code. Une marque choisie passe avant les autres. */
function definir(code) {
  const base = code.slice(0, 5);
  const toutes = base.length === 5 ? definitionsDuCode.get(base) ?? [] : definitions.filter((d) => d.code.startsWith(base));
  const liste = toutes.filter((d) => pourMarque(d, marque));
  return liste.length ? { liste } : { liste: toutes, autres: toutes.length > 0 };
}

function chercher() {
  const saisie = champ.value.trim();
  const code = lireCode(saisie);
  const complet = code?.length >= 5;
  let message = "";
  let proposer = "";
  resultats = [];
  choisi = 0;

  if (saisie) {
    let notes = code ? parCode(code) : parTitre(saisie);
    const base = code?.slice(0, 5);
    if (!notes.length && code?.length > 5) {
      notes = parCode(base);
      if (notes.length) message = t("Aucune note pour {0}. Voici celles du code {1}.", code, base);
    }
    const trouvees = code ? definir(code) : { liste: definitionsParTexte(sansAccent(saisie).split(/\s+/).filter(Boolean)).filter((d) => pourMarque(d, marque)) };
    resultats = [...notes, ...trouvees.liste.map((def) => ({ code: def.code, def }))];
    if (!resultats.length) {
      if (complet) proposer = code;
      message = !code ? t("Aucun code ni titre ne correspond à « {0} ».", saisie)
        : !definitions.length ? t("Aucune note pour {0} dans ce dossier.", code)
        : complet && estConstructeur(code) ? t("{0} est un code constructeur, absent de la bibliothèque. Consultez la documentation de la marque.", code)
        : t("{0} n'est pas dans la bibliothèque. Vérifiez la saisie.", code);
    } else if (trouvees.autres && complet) {
      message = t("Pas de définition {0} pour {1}. Voici celles des autres marques.", MARQUES[marque][0], base);
    } else if (!message && resultats.length > MAX_RESULTATS) {
      message = t("{0} réponses. Continuez la saisie pour préciser.", resultats.length);
    }
  }

  const zone = $("message");
  zone.replaceChildren(creer("span", { textContent: message }));
  if (proposer && donnees.local && donnees.notes.length) {
    zone.append(creer("button", {
      type: "button", className: "contour", textContent: t("Associer un fichier à {0}", proposer),
      onclick: () => ouvrirReference(proposer),
    }));
  }
  document.body.classList.toggle("trouve", resultats.length > 0);
  document.body.classList.toggle("saisi", !!saisie);
  $("vider").hidden = !saisie;
  $("pave").querySelectorAll("[data-famille]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.famille === code?.[0]));
  afficherResultats();
  $("resultats").scrollTo(0, 0);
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

function cellules({ note, def, code }) {
  const notes = def && parCode(def.code).length;
  return [
    creer("span", { className: "code", textContent: code || t("Aucun") }),
    creer("span", { className: "titre", textContent: def ? libelle(def) : note.titre, title: def ? "" : note.fichier }),
    def
      ? creer("span", { className: `ext ${def.marque ? "propre" : ""}` }, nomMarque(def), ...(notes ? [creer("b", { textContent: accorder(notes, "{0} note") })] : []))
      : creer("span", { className: "ext fichier", textContent: t("Note {0}", note.ext.toUpperCase()) }),
  ];
}

const ligne = (r, liste, rang) =>
  creer("button", { type: "button", className: "ligne", onclick: () => lire(liste, rang) }, ...cellules(r));

/* Lecteur */

function lire(liste, rang) {
  lecture = { liste, rang };
  const { note, def, code } = liste[rang];
  $("lecteur").classList.toggle("definition", !!def);
  $("lecteur-code").textContent = code;
  $("lecteur-titre").textContent = def ? nomMarque(def) : note.titre;
  $("defile").hidden = liste.length < 2;
  $("rang").textContent = t("{0} sur {1}", rang + 1, liste.length);
  $("precedente").disabled = $("suivante").disabled = false;
  if (def) afficherFiche(def);
  else afficherApercu(note);
  if (!$("lecteur").open) $("lecteur").showModal();
  if (code) {
    history.replaceState(null, "", `#${code}`);
    memoriser(code, note?.fichier ?? "", def?.marque ?? "");
  }
}

/** Fiche d'un code : son sens, comment il se lit, et les notes du dossier qui en parlent. */
function afficherFiche(def) {
  const { code } = def;
  const propre = estConstructeur(code);
  const autres = definitionsDuCode.get(code).filter((d) => d !== def).map((d) => ({ code, def: d }));
  const notes = parCode(code);
  const paire = (terme, sens) => creer("div", {}, creer("dt", { textContent: terme }), creer("dd", { textContent: sens }));
  const section = (titre, ...contenu) => creer("section", {}, creer("h3", { textContent: titre }), ...contenu);

  const fiche = creer("div", { className: "fiche" }, creer("p", { className: "sens", textContent: libelle(def) }));
  if (langue === "fr" && !["RENAULT"].includes(def.marque)) {
    fiche.append(creer("p", { className: "origine" }, t("Libellé anglais :"), " ", creer("span", { lang: "en", textContent: def.en })));
  }
  if (notes.length) {
    fiche.append(section(t("Notes du dossier"), ...notes.map((r, i) => ligne(r, notes, i))));
  } else if (donnees.local && donnees.notes.length) {
    fiche.append(section(t("Notes du dossier"), creer("p", { textContent: t("Aucune note pour ce code.") }),
      creer("button", { type: "button", className: "contour", textContent: t("Associer un fichier à {0}", code), onclick: () => { $("lecteur").close(); ouvrirReference(code); } })));
  }
  if (autres.length) fiche.append(section(t("Même code, autres marques"), ...autres.map((r, i) => ligne(r, autres, i))));
  fiche.append(section(t("Lecture du code"), creer("dl", {},
    paire(code[0], `${t(FAMILLES[code[0]][0])}. ${t(FAMILLES[code[0]][1])}.`),
    paire(code[1], propre ? t("Code propre au constructeur") : t("Code générique, commun à toutes les marques")),
    paire(code.slice(2), propre ? t("Défaut défini par {0}", MARQUES[def.marque]?.[1] ?? t("la marque")) : groupe(code)))));
  fiche.append(creer("p", { className: "avis", textContent: propre
    ? t("Sens indicatif : il peut changer selon le modèle et le calculateur. Vérifiez-le dans la documentation du constructeur.")
    : t("Un code désigne un circuit ou un symptôme, pas forcément la pièce à remplacer.") }));
  fermerPdf();
  $("apercu").replaceChildren(fiche);
  $("apercu").scrollTo(0, 0);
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
  // Le haut gauche de l'écran reste en place, pour ne pas perdre le début des lignes.
  const x = zone.scrollLeft * rapport;
  const y = zone.scrollTop * rapport;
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

function memoriser(code, fichier, marqueDuCode) {
  const liste = [{ code, fichier, marque: marqueDuCode }, ...consultes().filter((c) => c.code !== code)].slice(0, 12);
  garderReglage("consultes", JSON.stringify(liste));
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
    .map(({ code, fichier, marque: m }) => ({
      code,
      note: fichier ? donnees.notes.find((n) => n.fichier === fichier && n.codes.includes(code)) : undefined,
      def: fichier ? undefined : definitionsDuCode.get(code)?.find((d) => d.marque === m),
    }))
    .filter((r) => r.note || r.def);
  remplir("consultes", liste.slice(0, 5), t("Les codes que vous ouvrez s'affichent ici."));
  // Écran de recherche du téléphone, tant que rien n'est saisi.
  $("recents").replaceChildren(
    creer("p", { textContent: liste.length ? t("Derniers codes consultés") : t("Composez le code lu par la valise. Sans lettre, c'est un code P.") }),
    ...liste.slice(0, 6).map((r, i) => creer("button", { type: "button", textContent: r.code, onclick: () => lire(liste, i) })));
}

function afficherFamilles(entrees) {
  const nombre = (l) => new Set(entrees.filter((e) => e.code[0] === l).map((e) => e.code)).size;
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

const ordre = (e) => Object.keys(FAMILLES).indexOf(e.code[0]);

function entreesNotes() {
  return donnees.notes
    .flatMap((note) => note.codes.map((code) => ({ note, code })))
    .sort((a, b) => ordre(a) - ordre(b) || a.code.localeCompare(b.code) || a.note.titre.localeCompare(b.note.titre, "fr"));
}

const FILTRES = {
  "": "Tous", P: "Motopropulseur", C: "Châssis", B: "Carrosserie", U: "Réseau", X: "Constructeur",
};
const PORTEES = {
  "": "Bibliothèque", notes: "Avec une note",
};
const PAR_LOT = 80;
const suite = new IntersectionObserver((vues) => vues.forEach((v) => v.isIntersecting && v.target.click()), { rootMargin: "600px 0px" });

function boutonsFiltre(id, choix, actif, action) {
  $(id).replaceChildren(...Object.entries(choix).map(([valeur, texte]) => {
    const b = creer("button", { type: "button", textContent: t(texte), onclick: () => action(valeur) });
    b.setAttribute("aria-pressed", valeur === actif);
    return b;
  }));
}

function filtrer(lettre) {
  filtre = lettre;
  const notes = entreesNotes();
  const toutes = portee === "notes" || !definitions.length ? notes
    : definitions.filter((d) => pourMarque(d, marque)).map((def) => ({ code: def.code, def }));
  const liste = toutes.filter((e) => (filtre === "X" ? estConstructeur(e.code) : e.code.startsWith(filtre)));
  boutonsFiltre("portee", PORTEES, portee, (p) => { portee = p; filtrer(filtre); });
  boutonsFiltre("filtres", FILTRES, filtre, filtrer);

  // Dix mille lignes d'un coup figeraient un téléphone : la liste s'allonge au défilement.
  suite.disconnect();
  const zone = $("liste");
  let courant = "";
  let rang = 0;
  const allonger = () => {
    const blocs = [];
    for (const fin = Math.min(rang + PAR_LOT, liste.length); rang < fin; rang++) {
      const titre = groupe(liste[rang].code);
      if (titre !== courant) blocs.push(creer("h3", { textContent: (courant = titre) }));
      blocs.push(ligne(liste[rang], liste, rang));
    }
    if (rang < liste.length) {
      const bouton = creer("button", { type: "button", className: "suite", textContent: t("Afficher la suite"), onclick: () => { suite.unobserve(bouton); bouton.remove(); allonger(); } });
      blocs.push(bouton);
      suite.observe(bouton);
    }
    zone.append(...blocs);
  };
  zone.replaceChildren();
  zone.scrollTo(0, 0);
  if (liste.length) allonger();
  else zone.append(creer("p", { textContent: filtre ? t("Aucun code de cette famille.") : t("Aucun code référencé pour l'instant.") }));

  const nombre = (e) => new Set(e.map((x) => x.code)).size.toLocaleString(langue);
  $("total").textContent = t("{0} codes dans la bibliothèque, {1} avec une note.", definitions.length ? definitionsDuCode.size.toLocaleString(langue) : "…", nombre(notes));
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
  afficherFamilles(definitions.length ? [...definitionsDuCode.keys()].map((code) => ({ code })) : entreesNotes());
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
  $("marque").replaceChildren(
    creer("option", { value: "", textContent: t("Toutes marques") }),
    ...Object.entries(MARQUES).map(([cle, [, nom]]) => creer("option", { value: cle, textContent: nom })));
  $("marque").value = marque;
  construirePave();
  choisirClavier(clavierTexte);
  revelerMethode();
}

$("marque").onchange = () => {
  marque = $("marque").value;
  garderReglage("marque", marque);
  chercher();
  filtrer(filtre);
};

document.querySelectorAll("[data-langue]").forEach((b) => (b.onclick = () => {
  langue = b.dataset.langue;
  garderReglage("langue", langue);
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
  $(`resultat-${choisi}`).scrollIntoView({ block: "nearest", behavior: "instant" });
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
  if (!TACTILE && scrollY < innerHeight / 2) {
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

let dernierIndex = "";
async function actualiser() {
  try {
    const nouvelles = await appeler("api/index.json");
    // Rien de neuf : on ne touche pas à la page, la liste garde sa position.
    if (dernierIndex === (dernierIndex = JSON.stringify(nouvelles))) return;
    afficher(nouvelles);
  } catch (e) {
    alerter(e.message);
  }
}
// Une note ajoutée dans le Finder apparaît dès qu'on revient sur la page.
addEventListener("focus", () => { if (!document.querySelector("dialog[open]")) actualiser(); });

/* Téléphone : pavé de saisie, écrans et clavier */

let clavierTexte = false;

/** Un code mélange lettres et chiffres : ce pavé évite d'alterner entre les deux claviers de l'iPhone. */
function construirePave() {
  const ecrire = (valeur) => { champ.value = valeur; chercher(); };
  const familles = Object.entries(FAMILLES).map(([lettre, [nom, , court]]) => {
    const b = creer("button", { type: "button", onclick: () => ecrire(lettre + champ.value.replace(/^[PCBU]/i, "")) },
      creer("b", { textContent: lettre }), creer("span", { textContent: t(court ?? nom) }));
    b.dataset.famille = lettre;
    b.setAttribute("aria-pressed", champ.value[0]?.toUpperCase() === lettre);
    return b;
  });
  const touches = [..."123ABC456DEF7890"].map((c) => creer("button", {
    type: "button", className: /\d/.test(c) ? "chiffre" : "hexa", textContent: c,
    onclick: () => { if (champ.value.length < 7) ecrire((champ.value || "P") + c); },
  }));
  const effacer = creer("button", { type: "button", className: "effacer", onclick: () => ecrire(champ.value.slice(0, -1)) });
  effacer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>';
  effacer.setAttribute("aria-label", t("Effacer le dernier caractère"));
  $("pave").replaceChildren(creer("div", { className: "familles-pave" }, ...familles), creer("div", { className: "touches" }, ...touches, effacer));
}

function choisirClavier(texte) {
  clavierTexte = texte;
  const pave = TACTILE && TELEPHONE.matches && !texte;
  document.body.classList.toggle("avec-pave", pave);
  // En lecture seule, l'iPhone ne sort pas son propre clavier.
  champ.readOnly = pave;
  champ.autocapitalize = texte ? "none" : "characters";
  champ.placeholder = pave || !TELEPHONE.matches ? "P0301" : t("Code ou mots");
  $("bascule").textContent = texte ? "123" : "ABC";
  $("bascule").setAttribute("aria-label", texte ? t("Revenir au pavé de codes") : t("Chercher avec des mots"));
  $("bascule").setAttribute("aria-pressed", texte);
}
$("bascule").onclick = () => {
  choisirClavier(!clavierTexte);
  champ.value = "";
  chercher();
  if (clavierTexte) champ.focus();
  else champ.blur();
};
champ.addEventListener("click", () => { if (champ.readOnly) $("bascule").classList.add("signale"); });
$("bascule").addEventListener("animationend", () => $("bascule").classList.remove("signale"));
$("vider").onclick = () => {
  champ.value = "";
  chercher();
  if (!champ.readOnly) champ.focus();
};
TELEPHONE.addEventListener("change", () => choisirClavier(clavierTexte));

function montrer(vue) {
  document.body.dataset.vue = vue;
  $("onglets").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.vue === vue));
}
$("onglets").onclick = (e) => {
  const vue = e.target.closest("button")?.dataset.vue;
  if (!vue) return;
  // Toucher l'onglet déjà ouvert ramène au début, comme dans les applications de l'iPhone.
  if (vue === document.body.dataset.vue) document.querySelectorAll(".index-liste, .bento, #resultats").forEach((z) => z.scrollTo({ top: 0, behavior: "smooth" }));
  montrer(vue);
};
montrer("recherche");

// L'iPhone pose son clavier par-dessus la page : on réduit l'application à la partie visible.
const suivreClavier = () => {
  const v = visualViewport;
  const ouvert = TELEPHONE.matches && v.scale < 1.01 && innerHeight - v.height > 120;
  document.body.classList.toggle("clavier-ouvert", ouvert);
  document.body.style.setProperty("--vue", ouvert ? `${v.height}px` : "");
  document.body.style.setProperty("--vue-haut", ouvert ? `${v.offsetTop}px` : "");
};
if (window.visualViewport) ["resize", "scroll"].forEach((e) => visualViewport.addEventListener(e, suivreClavier));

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
  // La recherche dans les notes marche tout de suite, la bibliothèque (1,3 Mo) s'ajoute dès qu'elle est lue.
  const bibliotheque = chargerBibliotheque().catch(() => alerter(t("La bibliothèque de codes n'a pas pu être lue. Rechargez la page.")));
  await actualiser();
  await bibliotheque;
  afficher(donnees);
  if (lien?.length >= 5) {
    champ.value = lien;
    chercher();
    if (resultats.length) lire(resultats, 0);
  }
  // Version en ligne : installable et consultable sans réseau.
  if (donnees.publie && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
