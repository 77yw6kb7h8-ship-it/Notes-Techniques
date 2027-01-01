//! Lecture du dossier de notes : quels fichiers, et à quels codes erreur ils répondent.
//!
//! Un fichier est rattaché à un code de deux façons, qui se cumulent :
//! 1. le code figure dans son nom ou dans celui d'un sous-dossier ;
//! 2. une ligne de `references.csv` l'associe à ce code.

use serde::Serialize;
use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::Path;
use std::time::UNIX_EPOCH;
use unicode_normalization::UnicodeNormalization;

pub const FICHIER_REFERENCES: &str = "references.csv";

const EXTENSIONS: &[&str] = &[
    "pdf", "md", "txt", "html", "htm", "png", "jpg", "jpeg", "webp", "gif", "doc", "docx", "odt",
    "rtf", "xls", "xlsx", "ods", "ppt", "pptx",
];

/// Texte français et valeurs à y placer ({0}, {1}…) : la page le traduit au besoin.
#[derive(Serialize, Clone, Debug)]
pub struct Message {
    pub texte: &'static str,
    pub valeurs: Vec<String>,
}

impl Message {
    pub fn new(texte: &'static str, valeurs: &[&dyn std::fmt::Display]) -> Self {
        Message { texte, valeurs: valeurs.iter().map(|v| v.to_string()).collect() }
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Note {
    /// Chemin relatif au dossier, avec des `/`.
    pub fichier: String,
    pub titre: String,
    pub ext: String,
    pub codes: Vec<String>,
    /// Codes venant de `references.csv`, modifiables depuis l'interface.
    pub codes_csv: Vec<String>,
    pub modifie: u64,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Index {
    pub notes: Vec<Note>,
    /// Anomalies à montrer à l'utilisateur (lignes CSV sans fichier, dossier illisible…).
    pub alertes: Vec<Message>,
}

/// Repère les codes dans un texte : (début, fin, code), positions en caractères.
/// Accepte P0301, p0301, P0301-12 (sous-code UDS, rendu P030112) et jusqu'à six chiffres.
fn reperer(texte: &[char]) -> Vec<(usize, usize, String)> {
    let mut trouves = Vec::new();
    let mut i = 0;
    while i < texte.len() {
        let lettre = texte[i].to_ascii_uppercase();
        let isole = i == 0 || !texte[i - 1].is_alphanumeric();
        if isole && "PBCU".contains(lettre) && texte.get(i + 1).is_some_and(|c| c.is_ascii_digit())
        {
            let mut fin = i + 1;
            while texte.get(fin).is_some_and(|c| c.is_ascii_hexdigit()) {
                fin += 1;
            }
            let longueur = fin - i - 1;
            let borne = |n: usize| !texte.get(n).is_some_and(|c| c.is_alphanumeric());
            if (4..=6).contains(&longueur) && borne(fin) {
                let mut code: String = texte[i..fin].iter().collect();
                if longueur == 4
                    && matches!(texte.get(fin), Some('-' | ':'))
                    && texte.get(fin + 1).is_some_and(|c| c.is_ascii_digit())
                    && texte.get(fin + 2).is_some_and(|c| c.is_ascii_hexdigit())
                    && borne(fin + 3)
                {
                    code.extend(&texte[fin + 1..fin + 3]);
                    fin += 3;
                }
                trouves.push((i, fin, code.to_ascii_uppercase()));
                i = fin;
                continue;
            }
        }
        i += 1;
    }
    trouves
}

pub fn extraire_codes(texte: &str) -> Vec<String> {
    let caracteres: Vec<char> = texte.chars().collect();
    let uniques: BTreeSet<String> = reperer(&caracteres).into_iter().map(|(_, _, c)| c).collect();
    uniques.into_iter().collect()
}

/// « P0301 - Raté_d'allumage » devient « Raté d'allumage ».
fn titre_depuis_nom(nom: &str) -> String {
    let caracteres: Vec<char> = nom.chars().collect();
    let mut reste = String::new();
    let mut position = 0;
    for (debut, fin, _) in reperer(&caracteres) {
        reste.extend(&caracteres[position..debut]);
        reste.push(' ');
        position = fin;
    }
    reste.extend(&caracteres[position..]);
    let propre = reste.replace('_', " ").split_whitespace().collect::<Vec<_>>().join(" ");
    let propre = propre.trim_matches(|c: char| " -–—:,+&".contains(c));
    if propre.is_empty() { nom.to_string() } else { propre.to_string() }
}

/// macOS peut stocker « é » en deux caractères et Excel en un seul : on compare une forme commune.
fn cle(chemin: &str) -> String {
    chemin.trim().replace('\\', "/").nfc().collect::<String>().to_lowercase()
}

pub fn decoder(octets: Vec<u8>) -> String {
    let texte = match String::from_utf8(octets) {
        Ok(t) => t,
        // Les exports CSV d'Excel en français sont souvent en Latin-1.
        Err(e) => e.into_bytes().iter().map(|&o| o as char).collect(),
    };
    texte.strip_prefix('\u{feff}').map(str::to_string).unwrap_or(texte)
}

fn separateur(texte: &str) -> char {
    let premiere = texte.lines().next().unwrap_or("");
    [';', '\t', ',']
        .into_iter()
        .max_by_key(|s| (premiere.matches(*s).count(), *s == ';'))
        .unwrap()
}

fn champs(ligne: &str, sep: char) -> Vec<String> {
    let mut sortie = vec![String::new()];
    let mut entre_guillemets = false;
    let mut suite = ligne.chars().peekable();
    while let Some(c) = suite.next() {
        if c == '"' {
            if entre_guillemets && suite.peek() == Some(&'"') {
                suite.next();
                sortie.last_mut().unwrap().push('"');
            } else {
                entre_guillemets = !entre_guillemets;
            }
        } else if c == sep && !entre_guillemets {
            sortie.push(String::new());
        } else {
            sortie.last_mut().unwrap().push(c);
        }
    }
    sortie.into_iter().map(|c| c.trim().to_string()).collect()
}

fn citer(champ: &str, sep: char) -> String {
    if champ.contains(sep) || champ.contains('"') {
        format!("\"{}\"", champ.replace('"', "\"\""))
    } else {
        champ.to_string()
    }
}

/// Retrouve la note visée par une cellule : chemin complet, ou nom seul s'il est unique.
fn resoudre(notes: &[Note], fichier: &str) -> Option<usize> {
    let cherche = cle(fichier);
    if let Some(i) = notes.iter().position(|n| cle(&n.fichier) == cherche) {
        return Some(i);
    }
    let fin = format!("/{cherche}");
    let mut candidats = notes.iter().enumerate().filter(|(_, n)| cle(&n.fichier).ends_with(&fin));
    match (candidats.next(), candidats.next()) {
        (Some((i, _)), None) => Some(i),
        _ => None,
    }
}

fn parcourir(racine: &Path, relatif: &str, index: &mut Index) -> io::Result<()> {
    for entree in fs::read_dir(racine.join(relatif))? {
        let entree = entree?;
        let Ok(nom) = entree.file_name().into_string() else { continue };
        if nom.starts_with('.') || nom.starts_with("~$") {
            continue;
        }
        let chemin = if relatif.is_empty() { nom.clone() } else { format!("{relatif}/{nom}") };
        let genre = entree.file_type()?;
        if genre.is_dir() {
            if let Err(e) = parcourir(racine, &chemin, index) {
                index.alertes.push(Message::new("Sous-dossier illisible : {0} ({1})", &[&chemin, &e]));
            }
            continue;
        }
        let Some((souche, ext)) = nom.rsplit_once('.') else { continue };
        let ext = ext.to_ascii_lowercase();
        if !EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }
        // Un fichier supprimé entre-temps ou un lien cassé ne doit pas bloquer tout l'index.
        let Ok(infos) = fs::metadata(entree.path()) else { continue };
        if !infos.is_file() {
            continue;
        }
        let modifie = infos
            .modified()
            .ok()
            .and_then(|d| d.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_secs());
        let sans_ext = &chemin[..chemin.len() - ext.len() - 1];
        index.notes.push(Note {
            codes: extraire_codes(sans_ext),
            codes_csv: Vec::new(),
            titre: titre_depuis_nom(souche),
            fichier: chemin,
            ext,
            modifie,
        });
    }
    Ok(())
}

fn lire_references(dossier: &Path) -> io::Result<Option<String>> {
    match fs::read(dossier.join(FICHIER_REFERENCES)) {
        Ok(octets) => Ok(Some(decoder(octets))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn indexer(dossier: &Path) -> io::Result<Index> {
    let mut index = Index::default();
    parcourir(dossier, "", &mut index)?;
    match lire_references(dossier) {
        Ok(Some(texte)) => appliquer_references(&texte, &mut index),
        Ok(None) => {}
        Err(e) => index.alertes.push(Message::new("references.csv illisible : {0}", &[&e])),
    }
    index.notes.sort_by_key(|n| cle(&n.fichier));
    Ok(index)
}

fn appliquer_references(texte: &str, index: &mut Index) {
    let sep = separateur(texte);
    for (numero, ligne) in texte.lines().enumerate() {
        let cellules = champs(ligne, sep);
        if cellules.iter().all(String::is_empty) {
            continue;
        }
        let codes = extraire_codes(&cellules[0]);
        let fichier = cellules.get(1).map(String::as_str).unwrap_or("");
        if codes.is_empty() || fichier.is_empty() {
            if numero > 0 {
                index.alertes.push(Message::new(
                    "references.csv, ligne {0} : code ou fichier manquant",
                    &[&(numero + 1)],
                ));
            }
            continue;
        }
        let Some(i) = resoudre(&index.notes, fichier) else {
            index.alertes.push(Message::new(
                "references.csv, ligne {0} : fichier introuvable, {1}",
                &[&(numero + 1), &fichier],
            ));
            continue;
        };
        let note = &mut index.notes[i];
        for code in codes {
            if !note.codes.contains(&code) {
                note.codes.push(code.clone());
            }
            if !note.codes_csv.contains(&code) {
                note.codes_csv.push(code);
            }
        }
        note.codes.sort();
        if let Some(titre) = cellules.get(2).filter(|t| !t.is_empty()) {
            note.titre = titre.clone();
        }
    }
}

/// Remplace les codes associés à `fichier` dans `references.csv`, sans toucher aux autres lignes.
pub fn referencer(dossier: &Path, fichier: &str, codes: &[String]) -> io::Result<()> {
    let index = indexer(dossier)?;
    let cible = index
        .notes
        .iter()
        .position(|n| n.fichier == fichier)
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "fichier absent du dossier"))?;
    let texte = lire_references(dossier)?.unwrap_or_else(|| "code;fichier;titre\n".into());
    let sep = separateur(&texte);

    let mut titre = String::new();
    let mut lignes: Vec<String> = Vec::new();
    for ligne in texte.lines() {
        let cellules = champs(ligne, sep);
        let vise = !extraire_codes(&cellules[0]).is_empty()
            && cellules.get(1).is_some_and(|f| resoudre(&index.notes, f) == Some(cible));
        if !vise {
            lignes.push(ligne.to_string());
        } else if titre.is_empty() {
            titre = cellules.get(2).cloned().unwrap_or_default();
        }
    }
    if !codes.is_empty() {
        lignes.push(format!(
            "{}{sep}{}{sep}{}",
            codes.join(" "),
            citer(fichier, sep),
            citer(&titre, sep)
        ));
    }
    // Écriture à côté puis renommage : une coupure ne peut pas laisser un CSV tronqué.
    let provisoire = dossier.join(".references.csv.tmp");
    fs::write(&provisoire, format!("\u{feff}{}\n", lignes.join("\n")))?;
    fs::rename(&provisoire, dossier.join(FICHIER_REFERENCES))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn dossier(nom: &str, fichiers: &[&str]) -> PathBuf {
        let d = std::env::temp_dir().join(format!("notes-test-{}-{nom}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        for f in fichiers {
            let p = d.join(f);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, "x").unwrap();
        }
        d
    }

    fn codes(d: &Path, fichier: &str) -> Vec<String> {
        let i = indexer(d).unwrap();
        i.notes.iter().find(|n| cle(&n.fichier) == cle(fichier)).unwrap().codes.clone()
    }

    #[test]
    fn repere_les_formes_de_codes() {
        assert_eq!(extraire_codes("P0301 - Raté"), ["P0301"]);
        assert_eq!(extraire_codes("note_p0301_v2"), ["P0301"]);
        assert_eq!(extraire_codes("P0301-12 bobine"), ["P030112"]);
        assert_eq!(extraire_codes("P12345 et U0100"), ["P12345", "U0100"]);
        assert_eq!(extraire_codes("P0300-P0304"), ["P0300", "P0304"]);
        assert_eq!(extraire_codes("P0301-2024"), ["P0301"]);
    }

    #[test]
    fn ignore_ce_qui_n_est_pas_un_code() {
        for t in ["NT-2024-017", "XP0301", "BACCEE", "P030", "P0301234", "Café", ""] {
            assert!(extraire_codes(t).is_empty(), "{t}");
        }
    }

    #[test]
    fn titre_sans_le_code() {
        assert_eq!(titre_depuis_nom("P0301 - Raté_d'allumage"), "Raté d'allumage");
        assert_eq!(titre_depuis_nom("P0300 P0301 - Ratés"), "Ratés");
        assert_eq!(titre_depuis_nom("P0301"), "P0301");
    }

    #[test]
    fn code_du_sous_dossier_et_fichiers_ignores() {
        let d = dossier("sous", &["P0420/fiche.pdf", ".cache/P0001.pdf", "P0002.exe", "~$P0003.docx"]);
        let i = indexer(&d).unwrap();
        assert_eq!(i.notes.len(), 1);
        assert_eq!(i.notes[0].codes, ["P0420"]);
    }

    #[test]
    fn csv_latin1_et_accents_decomposes() {
        // Nom décomposé sur le disque (e + accent), composé et en Latin-1 dans le CSV.
        let d = dossier("accents", &["Re\u{301}gime.pdf"]);
        fs::write(d.join(FICHIER_REFERENCES), b"code;fichier;titre\r\nP0335;R\xe9gime.pdf;Capteur r\xe9gime\r\n").unwrap();
        let i = indexer(&d).unwrap();
        assert_eq!(i.notes[0].codes, ["P0335"]);
        assert_eq!(i.notes[0].titre, "Capteur régime");
        assert!(i.alertes.is_empty());
    }

    #[test]
    fn csv_signale_les_lignes_fausses() {
        let d = dossier("alertes", &["a/x.pdf", "b/x.pdf"]);
        fs::write(d.join(FICHIER_REFERENCES), "code,fichier\nP0001,absent.pdf\nP0002,x.pdf\nrien,a/x.pdf\n").unwrap();
        // x.pdf existe deux fois : on refuse de deviner.
        assert_eq!(indexer(&d).unwrap().alertes.len(), 3);
    }

    #[test]
    fn referencer_remplace_sans_toucher_au_reste() {
        let d = dossier("ecrire", &["NT;1.pdf", "NT2.pdf"]);
        fs::write(d.join(FICHIER_REFERENCES), "code;fichier;titre;auteur\nP0001;NT2.pdf;Deux;Léa\nP0002;\"NT;1.pdf\";Un;Max\n").unwrap();
        referencer(&d, "NT;1.pdf", &["P0003".into(), "P0004".into()]).unwrap();
        assert_eq!(codes(&d, "NT;1.pdf"), ["P0003", "P0004"]);
        let texte = lire_references(&d).unwrap().unwrap();
        assert!(texte.contains("P0001;NT2.pdf;Deux;Léa"));
        assert!(texte.contains(";Un"));
        referencer(&d, "NT;1.pdf", &[]).unwrap();
        assert!(codes(&d, "NT;1.pdf").is_empty());
        assert_eq!(codes(&d, "NT2.pdf"), ["P0001"]);
        assert!(referencer(&d, "../ailleurs.pdf", &["P0001".into()]).is_err());
    }
}
