//! Notes techniques : serveur local qui relie un code erreur à la note rangée dans un dossier.

mod export;
mod index;

use index::{extraire_codes, indexer, referencer, Index, Message};
use serde::{Deserialize, Serialize};
use std::fs;
use std::net::{IpAddr, UdpSocket};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex, RwLock};
use tiny_http::{Header, Method, Request, Response, Server};

type Reponse = Response<std::io::Cursor<Vec<u8>>>;

const CSP_PAGE: &str = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'";
/// Une note HTML s'affiche, mais ne peut ni exécuter de script ni parler à l'application.
const CSP_NOTE_HTML: &str = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'";

const JS: &str = "text/javascript; charset=utf-8";

macro_rules! fichiers {
    ($($nom:literal, $mime:expr, $source:literal;)*) => {
        &[$(($nom, $mime, include_bytes!(concat!("../interface/", $source)) as &[u8])),*]
    };
}

/// Tous les fichiers de l'application, intégrés au programme : (nom servi, type, contenu).
const APPLICATION: &[(&str, &str, &[u8])] = fichiers![
    "index.html", "text/html; charset=utf-8", "index.html";
    "style.css", "text/css; charset=utf-8", "style.css";
    "langues.js", JS, "langues.js";
    "app.js", JS, "app.js";
    "bibliotheque.js", JS, "bibliotheque.js";
    "codes.csv", "text/csv; charset=utf-8", "codes.csv";
    "gsap.js", JS, "vendor/gsap.min.js";
    "scrolltrigger.js", JS, "vendor/ScrollTrigger.min.js";
    "pdf.mjs", JS, "vendor/pdf/pdf.min.mjs";
    "pdf.worker.mjs", JS, "vendor/pdf/pdf.worker.min.mjs";
    "jbig2.wasm", "application/wasm", "vendor/pdf/jbig2.wasm";
    "openjpeg.wasm", "application/wasm", "vendor/pdf/openjpeg.wasm";
    "qcms_bg.wasm", "application/wasm", "vendor/pdf/qcms_bg.wasm";
    "geist.woff2", "font/woff2", "vendor/geist-latin-wght-normal.woff2";
    "geist-mono.woff2", "font/woff2", "vendor/geist-mono-latin-wght-normal.woff2";
    "manifest.webmanifest", "application/manifest+json", "manifest.webmanifest";
    "icone-180.png", "image/png", "icones/icone-180.png";
    "icone-192.png", "image/png", "icones/icone-192.png";
    "icone-512.png", "image/png", "icones/icone-512.png";
];

struct Etat {
    dossier: RwLock<Option<PathBuf>>,
    /// Dernier index calculé : seuls les fichiers qui y figurent peuvent être servis ou ouverts.
    index: RwLock<Index>,
    ecriture: Mutex<()>,
}

#[derive(Serialize)]
struct VueIndex<'a> {
    dossier: Option<String>,
    exemple: bool,
    local: bool,
    /// Version en ligne, sans serveur : consultation seule.
    publie: bool,
    erreur: Option<String>,
    #[serde(flatten)]
    index: &'a Index,
}

#[derive(Serialize, Deserialize)]
struct Config {
    dossier: PathBuf,
}

#[derive(Deserialize)]
struct Demande {
    #[serde(default)]
    fichier: String,
    #[serde(default)]
    codes: String,
    #[serde(default)]
    langue: String,
}

fn chemin_config() -> Option<PathBuf> {
    let base = if cfg!(windows) {
        PathBuf::from(std::env::var_os("APPDATA")?)
    } else if cfg!(target_os = "macos") {
        PathBuf::from(std::env::var_os("HOME")?).join("Library/Application Support")
    } else {
        PathBuf::from(std::env::var_os("HOME")?).join(".config")
    };
    Some(base.join("Notes Techniques/config.json"))
}

fn lire_config() -> Option<PathBuf> {
    let texte = fs::read_to_string(chemin_config()?).ok()?;
    serde_json::from_str::<Config>(&texte).ok().map(|c| c.dossier)
}

fn ecrire_config(dossier: &Path) -> Result<(), String> {
    let chemin = chemin_config().ok_or("dossier de réglages introuvable")?;
    fs::create_dir_all(chemin.parent().unwrap()).map_err(|e| e.to_string())?;
    let texte = serde_json::to_string_pretty(&Config { dossier: dossier.into() }).unwrap();
    fs::write(chemin, texte).map_err(|e| e.to_string())
}

fn entete(nom: &str, valeur: &str) -> Header {
    Header::from_bytes(nom, valeur).expect("en-tête valide")
}

fn reponse(statut: u16, mime: &str, corps: impl Into<Vec<u8>>) -> Reponse {
    Response::from_data(corps)
        .with_status_code(statut)
        .with_header(entete("Content-Type", mime))
        .with_header(entete("X-Content-Type-Options", "nosniff"))
        .with_header(entete("Cache-Control", "no-cache"))
}

fn json(statut: u16, valeur: &impl Serialize) -> Reponse {
    reponse(statut, "application/json; charset=utf-8", serde_json::to_vec(valeur).unwrap())
}

fn erreur(statut: u16, message: Message) -> Reponse {
    json(statut, &serde_json::json!({ "erreur": message }))
}

/// Réponse lue telle quelle dans la page, donc dans les deux langues.
fn note_absente() -> Reponse {
    let texte = "Cette note n'est plus dans le dossier.\nThis note is no longer in the folder.\n";
    reponse(404, "text/plain; charset=utf-8", texte)
}

fn decoder_url(texte: &str) -> Option<String> {
    let o = texte.as_bytes();
    let mut sortie = Vec::with_capacity(o.len());
    let mut i = 0;
    while i < o.len() {
        if o[i] == b'%' {
            let hexa = std::str::from_utf8(o.get(i + 1..i + 3)?).ok()?;
            sortie.push(u8::from_str_radix(hexa, 16).ok()?);
            i += 3;
        } else {
            sortie.push(o[i]);
            i += 1;
        }
    }
    String::from_utf8(sortie).ok()
}

fn mime(ext: &str) -> &'static str {
    match ext {
        "pdf" => "application/pdf",
        "md" | "txt" => "text/plain; charset=utf-8",
        "html" | "htm" => "text/html; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

fn valeur<'a>(requete: &'a Request, nom: &'static str) -> Option<&'a str> {
    requete.headers().iter().find(|h| h.field.equiv(nom)).map(|h| h.value.as_str())
}

/// Un site web ne peut pas viser l'application en faisant pointer son nom de domaine sur ce Mac.
fn hote_accepte(requete: &Request) -> bool {
    let Some(hote) = valeur(requete, "Host") else { return false };
    let nom = match hote.strip_prefix('[') {
        Some(v6) => v6.split(']').next().unwrap_or(""),
        None => hote.split(':').next().unwrap_or(""),
    };
    nom == "localhost" || nom.parse::<IpAddr>().is_ok()
}

/// Vrai si la requête vient de cette machine : on ne peut réserver un port que sur sa propre adresse.
fn est_local(requete: &Request) -> bool {
    requete.remote_addr().is_some_and(|a| a.ip().is_loopback() || UdpSocket::bind((a.ip(), 0)).is_ok())
}

fn est_exemple(dossier: &Path) -> bool {
    fs::canonicalize("exemples").is_ok_and(|e| fs::canonicalize(dossier).is_ok_and(|d| d == e))
}

impl Etat {
    fn vue(&self, local: bool) -> Reponse {
        let dossier = self.dossier.read().unwrap().clone();
        let (index, erreur) = match &dossier {
            None => (Index::default(), None),
            Some(d) => match indexer(d) {
                Ok(i) => (i, None),
                Err(e) => (Index::default(), Some(e.to_string())),
            },
        };
        let sortie = json(
            200,
            &VueIndex {
                exemple: dossier.as_deref().is_some_and(est_exemple),
                dossier: dossier.map(|d| d.display().to_string()),
                local,
                publie: false,
                erreur,
                index: &index,
            },
        );
        *self.index.write().unwrap() = index;
        sortie
    }

    /// Chemin réel d'un fichier, à condition qu'il fasse partie de l'index.
    fn chemin(&self, fichier: &str) -> Option<(PathBuf, String)> {
        let dossier = self.dossier.read().unwrap().clone()?;
        let index = self.index.read().unwrap();
        let note = index.notes.iter().find(|n| n.fichier == fichier)?;
        Some((dossier.join(&note.fichier), note.ext.clone()))
    }

    fn note(&self, url: &str) -> Reponse {
        let Some((chemin, ext)) = decoder_url(url).and_then(|f| self.chemin(&f)) else {
            return note_absente();
        };
        let octets = match fs::read(&chemin) {
            Ok(o) => o,
            Err(_) => return note_absente(),
        };
        match ext.as_str() {
            "md" | "txt" => reponse(200, mime(&ext), index::decoder(octets)),
            "html" | "htm" => reponse(200, mime(&ext), index::decoder(octets))
                .with_header(entete("Content-Security-Policy", CSP_NOTE_HTML)),
            _ => reponse(200, mime(&ext), octets),
        }
    }

    fn action(&self, requete: &mut Request) -> Reponse {
        if !est_local(requete) {
            return erreur(403, Message::new("Action réservée à l'ordinateur qui héberge les notes.", &[]));
        }
        // En-tête maison : un autre site ne peut pas l'envoyer sans autorisation préalable.
        if valeur(requete, "X-Notes").is_none() {
            return erreur(403, Message::new("Requête refusée.", &[]));
        }
        let demande: Demande = match serde_json::from_reader(requete.as_reader()) {
            Ok(d) => d,
            Err(e) => return erreur(400, Message::new("Requête illisible : {0}", &[&e])),
        };
        match requete.url() {
            "/api/dossier" => self.choisir_dossier(&demande.langue),
            "/api/ouvrir" => match self.chemin(&demande.fichier) {
                Some((chemin, _)) => ouvrir(&chemin),
                None => erreur(404, Message::new("Cette note n'est plus dans le dossier.", &[])),
            },
            "/api/reference" => {
                let codes = extraire_codes(&demande.codes);
                if codes.is_empty() && !demande.codes.trim().is_empty() {
                    return erreur(400, Message::new("Aucun code reconnu. Format attendu : P0301.", &[]));
                }
                let Some(dossier) = self.dossier.read().unwrap().clone() else {
                    return erreur(400, Message::new("Aucun dossier choisi.", &[]));
                };
                let _verrou = self.ecriture.lock().unwrap();
                match referencer(&dossier, &demande.fichier, &codes) {
                    Ok(()) => self.vue(true),
                    Err(e) => erreur(500, Message::new("Enregistrement impossible : {0}", &[&e])),
                }
            }
            _ => erreur(404, Message::new("Adresse inconnue.", &[])),
        }
    }

    fn choisir_dossier(&self, langue: &str) -> Reponse {
        if !cfg!(target_os = "macos") {
            return erreur(501, Message::new("Relancez l'application avec --dossier <chemin>.", &[]));
        }
        let invite = if langue == "en" { "Technical notes folder" } else { "Dossier des notes techniques" };
        let script = format!("activate\nPOSIX path of (choose folder with prompt \"{invite}\")");
        let sortie = match Command::new("osascript").args(["-e", &script]).output() {
            Ok(s) => s,
            Err(e) => return erreur(500, Message::new("Fenêtre de choix indisponible : {0}", &[&e])),
        };
        let chemin = String::from_utf8_lossy(&sortie.stdout).trim_end_matches('\n').to_string();
        // Fenêtre annulée : on garde le dossier actuel.
        if sortie.status.success() && !chemin.is_empty() {
            let dossier = PathBuf::from(chemin);
            if let Err(e) = ecrire_config(&dossier) {
                return erreur(500, Message::new("Dossier non enregistré : {0}", &[&e]));
            }
            *self.dossier.write().unwrap() = Some(dossier);
        }
        self.vue(true)
    }

    fn repondre(&self, requete: &mut Request) -> Reponse {
        if !hote_accepte(requete) {
            return erreur(403, Message::new("Adresse refusée.", &[]));
        }
        if *requete.method() == Method::Post {
            return self.action(requete);
        }
        if *requete.method() != Method::Get {
            return erreur(405, Message::new("Méthode refusée.", &[]));
        }
        let url = requete.url().split('?').next().unwrap_or("/").to_string();
        let fichier = if url == "/" { "index.html" } else { &url[1..] };
        if let Some((_, mime, octets)) = APPLICATION.iter().find(|(nom, _, _)| *nom == fichier) {
            let r = reponse(200, mime, *octets);
            return if url == "/" { r.with_header(entete("Content-Security-Policy", CSP_PAGE)) } else { r };
        }
        match url.as_str() {
            "/api/index.json" => self.vue(est_local(requete)),
            _ => match url.strip_prefix("/note/") {
                Some(fichier) => self.note(fichier),
                None => erreur(404, Message::new("Adresse inconnue.", &[])),
            },
        }
    }
}

fn ouvrir(chemin: &Path) -> Reponse {
    let programme = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(windows) {
        "explorer"
    } else {
        "xdg-open"
    };
    match Command::new(programme).arg(chemin).spawn() {
        Ok(mut enfant) => {
            std::thread::spawn(move || enfant.wait());
            json(200, &serde_json::json!({ "ok": true }))
        }
        Err(e) => erreur(500, Message::new("Ouverture impossible : {0}", &[&e])),
    }
}

const AIDE: &str = "Usage : notes-techniques [--dossier CHEMIN] [--port 8798] [--reseau]
         notes-techniques --exporter CIBLE [--dossier CHEMIN]

  --dossier CHEMIN  dossier des notes (sinon : le dernier choisi, puis ./exemples)
  --port N          port local, 8798 par défaut
  --reseau          consultation possible depuis les autres appareils du réseau
  --exporter CIBLE  écrit une version en ligne, notes comprises, à publier telle quelle";

fn main() {
    let mut port = 8798u16;
    let mut adresse = "127.0.0.1";
    let mut dossier = None;
    let mut cible = None;
    let mut arguments = std::env::args().skip(1);
    while let Some(a) = arguments.next() {
        match a.as_str() {
            "--port" => match arguments.next().and_then(|p| p.parse().ok()) {
                Some(p) => port = p,
                None => quitter("--port attend un nombre."),
            },
            "--dossier" => match arguments.next() {
                Some(d) => dossier = Some(PathBuf::from(d)),
                None => quitter("--dossier attend un chemin."),
            },
            "--exporter" => match arguments.next() {
                Some(c) => cible = Some(PathBuf::from(c)),
                None => quitter("--exporter attend un chemin."),
            },
            "--reseau" => adresse = "0.0.0.0",
            _ => quitter(AIDE),
        }
    }
    if let Some(cible) = cible {
        // Jamais le dossier retenu par l'application : publier ses notes doit être un choix explicite.
        let dossier = dossier.unwrap_or_else(|| PathBuf::from("exemples"));
        return match export::exporter(&dossier, &cible, est_exemple(&dossier)) {
            Ok(n) => println!("{n} notes de {} exportées dans {}", dossier.display(), cible.display()),
            Err(e) => quitter(&format!("Export impossible : {e}")),
        };
    }
    let dossier = dossier
        .or_else(lire_config)
        .or_else(|| fs::canonicalize("exemples").ok());

    let serveur = match Server::http((adresse, port)) {
        Ok(s) => Arc::new(s),
        Err(e) => quitter(&format!("Port {port} indisponible : {e}")),
    };
    println!("Notes techniques : http://localhost:{port}/");
    if let Some(d) = &dossier {
        println!("Dossier : {}", d.display());
    }
    let etat = Arc::new(Etat {
        dossier: RwLock::new(dossier),
        index: RwLock::default(),
        ecriture: Mutex::new(()),
    });
    let fils: Vec<_> = (0..4)
        .map(|_| {
            let (serveur, etat) = (serveur.clone(), etat.clone());
            std::thread::spawn(move || {
                while let Ok(mut requete) = serveur.recv() {
                    let r = etat.repondre(&mut requete);
                    let _ = requete.respond(r);
                }
            })
        })
        .collect();
    for f in fils {
        let _ = f.join();
    }
}

fn quitter(message: &str) -> ! {
    eprintln!("{message}");
    std::process::exit(2)
}
