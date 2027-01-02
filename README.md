# Notes techniques

Saisir un code erreur (P0301, C0035, U0100…), lire sa définition, ouvrir la note technique.

## Lancer

Dans Dev Servers, « Notes techniques », ou à la main :

    cargo build --release
    ./target/release/notes-techniques [--dossier CHEMIN] [--port 8798] [--reseau]

Puis http://localhost:8798/. Une adresse comme http://localhost:8798/#P0420 ouvre directement la note du code.

Le bouton « Dossier » choisit le dossier des notes et le retient. Sans choix, l'application lit `exemples/` (notes fictives).
`--reseau` autorise la consultation depuis les autres appareils ; référencer et changer de dossier restent réservés à l'ordinateur.

## Bibliothèque de codes

`interface/codes.csv` (`code;marque;francais;anglais`) contient 10 317 définitions, soit 9 948 codes différents. Le fichier se modifie dans un tableur ; ensuite, `node tests/bibliotheque.mjs`, puis recompiler.

| Marque | Définitions | Source |
|---|---|---|
| Génériques (toutes marques) | 9 341 | [Wal33D/dtc-database](https://github.com/Wal33D/dtc-database), licence MIT |
| VAG | 540 | même base, complétée par [jseobd](https://github.com/statictoad/jseobd), licence MIT |
| BMW | 250 | Wal33D/dtc-database |
| Mercedes | 32 | Wal33D/dtc-database |
| Opel | 103 | codes relevés sur [troublecodes.net](https://www.troublecodes.net/opelcodes/), libellés réécrits |
| PSA | 34 | jseobd, seulement les entrées rattachées à un calculateur PSA |
| Renault, Dacia | 17 | codes relevés sur [sans-detour.com](https://sans-detour.com/tous-les-codes-defaut-renault/), libellés réécrits |

Limites :
- Les libellés français ont été traduits pour cette application ; la fiche de chaque code montre aussi le libellé anglais.
- Le sens d'un code constructeur peut changer selon le modèle et le calculateur : il est donné à titre indicatif.
- La liste PSA de jseobd mélange des codes Ford ; ils ont été écartés.
- Les codes Renault DFxxx n'y sont pas : leur numéro dépend du modèle et du moteur.

Ajouter une marque : ses lignes dans `codes.csv`, son nom dans `MARQUES` (`interface/bibliotheque.js`).

## Version en ligne et iPhone

https://77yw6kb7h8-ship-it.github.io/Notes-Techniques/

Sur iPhone : ouvrir l'adresse dans Safari, puis Partager › « Sur l'écran d'accueil ». L'application s'ouvre alors en plein écran ; la bibliothèque et les notes déjà lues restent disponibles sans réseau.

Sur téléphone, la saisie et les commandes sont en bas de l'écran. Le pavé intégré évite d'alterner entre lettres et chiffres ; « ABC » ouvre le clavier de l'iPhone pour chercher avec des mots.

Cette version est en consultation seule et **publique, notes comprises**. Elle se trouve dans `docs/`, servi par GitHub Pages. Pour la mettre à jour, puis envoyer le résultat sur GitHub :

    ./target/release/notes-techniques --exporter docs [--dossier CHEMIN]

Sans `--dossier`, seules les notes fictives de `exemples/` sont publiées.

## Langues

Le bouton FR / EN change la langue de l'interface et retient le choix ; le français est la langue par défaut. Le contenu des notes n'est pas traduit.
Les textes anglais de l'interface sont dans `interface/langues.js`, ceux des codes dans `interface/codes.csv`. Après un changement de texte : `node tests/traductions.mjs`.

## Référencer une note

1. **Par le nom** du fichier ou d'un sous-dossier : `P0301 - Raté d'allumage.pdf`, `P0300 P0301.pdf`, `P0420/fiche.pdf`.
2. **Par `references.csv`**, dans le dossier des notes, rempli depuis l'application ou dans Excel :

       code;fichier;titre
       P0335;NT-2024-017.pdf;Capteur de régime vilebrequin

Un code compte une lettre (P, B, C, U), puis 4 à 6 caractères dont le premier est un chiffre. `P0301-12` est lu comme P030112.
Le texte contenu dans les PDF n'est pas analysé.

Lecture dans la page : PDF (dessinés par PDF.js sur écran tactile), images, Markdown, texte, HTML. Word, Excel et autres s'ouvrent dans leur application.

## Code

- `src/index.rs` : lecture du dossier et de `references.csv` (tests : `cargo test`).
- `src/main.rs` : serveur local.
- `src/export.rs` : version en ligne.
- `interface/` : page web, intégrée au programme ; recompiler après une modification.
