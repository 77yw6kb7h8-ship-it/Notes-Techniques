//! Version en ligne : l'application, l'index et les notes en simples fichiers, sans serveur.

use crate::index::{decoder, indexer, Index};
use crate::{VueIndex, APPLICATION};
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::io;
use std::path::Path;
use unicode_normalization::UnicodeNormalization;

const SERVICE: &str = include_str!("../interface/sw.js");

pub fn exporter(dossier: &Path, cible: &Path, exemple: bool) -> io::Result<usize> {
    let mut index = indexer(dossier)?;
    for a in std::mem::take(&mut index.alertes) {
        let mut texte = a.texte.to_string();
        for (i, v) in a.valeurs.iter().enumerate() {
            texte = texte.replace(&format!("{{{i}}}"), v);
        }
        eprintln!("Attention : {texte}");
    }

    // On ne vide que ce qu'un export précédent a écrit.
    let notes = cible.join("note");
    if notes.exists() {
        if !cible.join("sw.js").exists() {
            return Err(io::Error::other("le dossier cible contient déjà autre chose qu'un export"));
        }
        fs::remove_dir_all(&notes)?;
    }
    fs::create_dir_all(cible.join("api"))?;

    for note in &mut index.notes {
        let source = dossier.join(&note.fichier);
        // git range les noms accentués sous forme composée : l'index doit porter le même nom.
        note.fichier = note.fichier.nfc().collect();
        let sortie = notes.join(&note.fichier);
        fs::create_dir_all(sortie.parent().unwrap())?;
        if matches!(note.ext.as_str(), "md" | "txt") {
            fs::write(sortie, decoder(fs::read(source)?))?;
        } else {
            fs::copy(source, sortie)?;
        }
    }
    let nombre = index.notes.len();
    fs::write(cible.join("api/index.json"), vue(&index, exemple))?;

    let mut empreinte = DefaultHasher::new();
    SERVICE.hash(&mut empreinte);
    for (nom, _, octets) in APPLICATION {
        octets.hash(&mut empreinte);
        fs::write(cible.join(nom), octets)?;
    }
    let liste = APPLICATION
        .iter()
        .map(|(nom, _, _)| if *nom == "index.html" { "./" } else { nom })
        .collect::<Vec<_>>()
        .join("\", \"");
    let service = SERVICE
        .replace("__VERSION__", &format!("{:016x}", empreinte.finish()))
        .replace("__FICHIERS__", &liste);
    fs::write(cible.join("sw.js"), service)?;
    // GitHub Pages doit servir les fichiers tels quels.
    fs::write(cible.join(".nojekyll"), "")?;
    Ok(nombre)
}

/// Le chemin du dossier sur l'ordinateur n'est jamais publié.
fn vue(index: &Index, exemple: bool) -> Vec<u8> {
    let vue = VueIndex { dossier: None, exemple, local: false, publie: true, erreur: None, index };
    serde_json::to_vec(&vue).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exporte_sans_chemin_local_et_refuse_un_dossier_etranger() {
        let base = std::env::temp_dir().join(format!("notes-export-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let (source, cible) = (base.join("source"), base.join("cible"));
        fs::create_dir_all(source.join("Cha\u{302}ssis")).unwrap();
        fs::write(source.join("Cha\u{302}ssis/C0035.txt"), b"roue arri\xe8re").unwrap();
        for _ in 0..2 {
            assert_eq!(exporter(&source, &cible, false).unwrap(), 1);
        }
        let json = fs::read_to_string(cible.join("api/index.json")).unwrap();
        assert!(json.contains("Ch\u{e2}ssis/C0035.txt") && !json.contains(base.to_str().unwrap()));
        assert_eq!(fs::read_to_string(cible.join("note/Ch\u{e2}ssis/C0035.txt")).unwrap(), "roue arrière");
        assert!(!fs::read_to_string(cible.join("sw.js")).unwrap().contains("__"));

        let autre = base.join("autre");
        fs::create_dir_all(autre.join("note")).unwrap();
        assert!(exporter(&source, &autre, false).is_err());
        assert!(autre.join("note").exists());
    }
}
