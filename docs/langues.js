"use strict";

/* Le français est écrit dans la page et sert de clé ; l'anglais est ici.
   `node tests/traductions.mjs` signale tout texte sans traduction. */
const ANGLAIS = {
  // Page
  "Notes techniques": "Technical notes",
  "Navigation principale": "Main navigation",
  "Langue": "Language",
  "Index": "Index",
  "Référencer": "Add codes",
  "Dossier": "Folder",
  "Tapez le code,": "Enter the code,",
  "ouvrez la note": "open the note",
  "Code erreur": "Fault code",
  "Ouvrir la note": "Open the note",
  "Parcourir l'index": "Browse the index",
  "Notes trouvées": "Notes found",
  "Accès rapides": "Quick access",
  "Derniers codes consultés": "Recently viewed codes",
  "Notes modifiées récemment": "Recently updated notes",
  "Fichiers sans code": "Files without a code",
  "Donner un code": "Add a code",
  "Dossier lu": "Current folder",
  "Changer": "Change",
  "Mettez le code dans le nom du fichier et la note se référence toute seule. Un nom peut porter plusieurs codes. Si le fichier doit garder son nom d'origine, associez-lui ses codes ici : ils sont notés dans references.csv, à côté de vos notes.":
    "Put the code in the file name and the note is indexed automatically. A name can hold several codes. If the file has to keep its original name, link its codes here: they are saved in references.csv, next to your notes.",
  "Tous les codes": "All codes",
  "Filtrer par famille": "Filter by family",
  "Une note manque à l'appel ?": "Is a note missing?",
  "Référencer un fichier": "Add codes to a file",
  "Chercher un autre code": "Look up another code",
  "Note précédente": "Previous note",
  "Note suivante": "Next note",
  "Ouvrir le fichier": "Open the file",
  "Fermer": "Close",
  "Fichier du dossier": "File in the folder",
  "Codes associés": "Linked codes",
  "Séparez les codes par un espace. Videz le champ pour retirer l'association.": "Separate codes with a space. Clear the field to remove the link.",
  "Enregistrer": "Save",
  "Annuler": "Cancel",

  // Familles et groupes de codes
  "Motopropulseur": "Powertrain",
  "Moteur, boîte de vitesses, dépollution": "Engine, transmission, emissions",
  "Châssis": "Chassis",
  "Freinage, direction, suspension": "Brakes, steering, suspension",
  "Carrosserie": "Body",
  "Habitacle, airbags, confort": "Cabin, airbags, comfort",
  "Réseau": "Network",
  "Communication entre calculateurs": "Communication between control units",
  "Mesure air et carburant": "Fuel and air metering",
  "Circuit d'injection": "Injector circuit",
  "Allumage et ratés de combustion": "Ignition and misfires",
  "Dépollution": "Emission controls",
  "Vitesse et ralenti": "Vehicle speed and idle control",
  "Calculateur et sorties": "Control unit and outputs",
  "Transmission": "Transmission",
  "Autres codes P0": "Other P0 codes",
  "Autres codes motopropulseur": "Other powertrain codes",

  // Recherche et listes
  "Aucune note pour {0}. Voici celles du code {1}.": "No note for {0}. Here are the notes for {1}.",
  "Aucune note pour {0} dans ce dossier.": "No note for {0} in this folder.",
  "Aucun code ni titre ne correspond à « {0} ».": "No code or title matches “{0}”.",
  "{0} notes correspondent. Continuez la saisie pour préciser.": "{0} notes match. Keep typing to narrow them down.",
  "Associer un fichier à {0}": "Link a file to {0}",
  "Aucun": "None",
  "Tous": "All",
  "{0} sur {1}": "{0} of {1}",
  "{0} code": "{0} code",
  "{0} codes": "{0} codes",
  "{0} note": "{0} note",
  "{0} notes": "{0} notes",
  "{0} fichier": "{0} file",
  "{0} fichiers": "{0} files",
  "{0} pour {1}": "{0} across {1}",
  "{0} à référencer : {1}": "{0} to index: {1}",
  "Tous les fichiers du dossier ont au moins un code.": "Every file in the folder has at least one code.",
  "Dossier d'exemple, avec des notes fictives. Choisissez le vôtre pour commencer.": "Sample folder with fictional notes. Choose your own to get started.",
  "Aucun dossier choisi.": "No folder selected.",
  "Le dossier ne contient encore aucune note.": "The folder has no notes yet.",
  "Les codes que vous ouvrez s'affichent ici.": "Codes you open appear here.",
  "Aucun code de cette famille dans le dossier.": "No code from this family in the folder.",
  "Aucun code référencé pour l'instant.": "No codes indexed yet.",

  // Lecture et référencement
  "Télécharger": "Download",
  "Les fichiers {0} s'ouvrent dans leur application.": "{0} files open in their own app.",
  "Cette note n'a pas pu être lue. Elle a peut-être été déplacée.": "This note could not be read. It may have been moved.",
  "Le dossier ne contient aucune note à référencer.": "The folder has no notes to add codes to.",
  "{0} (sans code)": "{0} (no code)",
  "Déjà trouvé grâce à son nom : {0}": "Already found from its name: {0}",
  "Code non reconnu : {0}. Format attendu : P0301.": "Code not recognised: {0}. Expected format: P0301.",

  "Chargement de la note…": "Loading the note…",
  "Page {0} sur {1}": "Page {0} of {1}",
  "Réduire": "Zoom out",
  "Agrandir": "Zoom in",
  "Cette note n'est pas disponible hors connexion. Ouvrez-la une première fois avec du réseau.": "This note is not available offline. Open it once while connected.",
  "Notes publiées avec l'application.": "Notes published with the app.",
  "Notes d'exemple, fictives : ne pas s'en servir pour une réparation.": "Fictional sample notes: do not use them for a repair.",

  // Messages du serveur
  "L'application ne répond plus. Relancez-la, puis rechargez la page.": "The app is not responding. Restart it, then reload the page.",
  "Dossier illisible : {0}. Vérifiez que {1} est accessible, ou choisissez un autre dossier.": "The folder cannot be read: {0}. Check that {1} is available, or choose another folder.",
  "Sous-dossier illisible : {0} ({1})": "Subfolder cannot be read: {0} ({1})",
  "references.csv illisible : {0}": "references.csv cannot be read: {0}",
  "references.csv, ligne {0} : code ou fichier manquant": "references.csv, line {0}: missing code or file",
  "references.csv, ligne {0} : fichier introuvable, {1}": "references.csv, line {0}: file not found, {1}",
  "Cette note n'est plus dans le dossier.": "This note is no longer in the folder.",
  "Action réservée à l'ordinateur qui héberge les notes.": "Only the computer that hosts the notes can do this.",
  "Requête refusée.": "Request denied.",
  "Requête illisible : {0}": "Invalid request: {0}",
  "Aucun code reconnu. Format attendu : P0301.": "No code recognised. Expected format: P0301.",
  "Enregistrement impossible : {0}": "Could not save: {0}",
  "Adresse inconnue.": "Unknown address.",
  "Adresse refusée.": "Address denied.",
  "Méthode refusée.": "Method not allowed.",
  "Relancez l'application avec --dossier <chemin>.": "Restart the app with --dossier <path>.",
  "Dossier non enregistré : {0}": "Folder not saved: {0}",
  "Ouverture impossible : {0}": "Could not open: {0}",
  "Fenêtre de choix indisponible : {0}": "Folder picker unavailable: {0}",
};

let langue = "fr";
try {
  if (localStorage.getItem("langue") === "en") langue = "en";
} catch { /* stockage refusé : français */ }

/** Traduit un texte français et remplace {0}, {1}… par les valeurs données. */
function t(francais, ...valeurs) {
  const texte = langue === "en" ? ANGLAIS[francais] ?? francais : francais;
  return texte.replace(/\{(\d)\}/g, (_, i) => valeurs[i]);
}
