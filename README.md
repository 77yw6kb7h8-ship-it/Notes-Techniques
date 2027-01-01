# Notes techniques

Saisir un code erreur (P0301, C0035, U0100…), appuyer sur Entrée, lire la note.

## Lancer

Dans Dev Servers, « Notes techniques », ou à la main :

    cargo build --release
    ./target/release/notes-techniques [--dossier CHEMIN] [--port 8798] [--reseau]

Puis http://localhost:8798/. Une adresse comme http://localhost:8798/#P0420 ouvre directement la note du code.

Le bouton « Dossier » choisit le dossier des notes et le retient. Sans choix, l'application lit `exemples/` (notes fictives).
`--reseau` autorise la consultation depuis les autres appareils ; référencer et changer de dossier restent réservés à l'ordinateur.

## Version en ligne et iPhone

https://77yw6kb7h8-ship-it.github.io/Notes-Techniques/

Sur iPhone : ouvrir l'adresse dans Safari, puis Partager › « Sur l'écran d'accueil ». L'application s'ouvre alors en plein écran ; les notes déjà lues restent disponibles sans réseau.

Cette version est en consultation seule et **publique, notes comprises**. Elle se trouve dans `docs/`, servi par GitHub Pages. Pour la mettre à jour, puis envoyer le résultat sur GitHub :

    ./target/release/notes-techniques --exporter docs [--dossier CHEMIN]

Sans `--dossier`, seules les notes fictives de `exemples/` sont publiées.

## Langues

Le bouton FR / EN change la langue de l'interface et retient le choix ; le français est la langue par défaut. Le contenu des notes n'est pas traduit.
Les textes anglais sont dans `interface/langues.js`. Après un changement de texte : `node tests/traductions.mjs`.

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
