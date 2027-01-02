"use strict";

// Ces deux valeurs sont remplies par `notes-techniques --exporter`.
const VERSION = "d9b397424e0fcb80";
const FICHIERS = ["./", "style.css", "langues.js", "app.js", "bibliotheque.js", "codes.csv", "gsap.js", "scrolltrigger.js", "pdf.mjs", "pdf.worker.mjs", "jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm", "geist.woff2", "geist-mono.woff2", "manifest.webmanifest", "icone-180.png", "icone-192.png", "icone-512.png"];
const APPLI = `appli-${VERSION}`;
const NOTES = "notes";

// L'application s'installe d'un bloc : jamais de mélange entre deux versions.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(APPLI)
    .then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((noms) => Promise.all(noms.filter((n) => n.startsWith("appli-") && n !== APPLI).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

/** Réseau d'abord, pour lire la note à jour ; copie gardée pour le hors ligne. */
async function noteAJour(requete) {
  const cache = await caches.open(NOTES);
  try {
    const reponse = await fetch(requete, { cache: "no-cache" });
    if (reponse.ok) await cache.put(requete.url, reponse.clone());
    return reponse;
  } catch (erreur) {
    const copie = await cache.match(requete.url);
    if (copie) return copie;
    throw erreur;
  }
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const base = new URL(self.registration.scope);
  if (e.request.method !== "GET" || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const chemin = url.pathname.slice(base.pathname.length);
  if (chemin.startsWith("api/") || chemin.startsWith("note/")) {
    e.respondWith(noteAJour(e.request));
  } else {
    e.respondWith(caches.open(APPLI)
      .then((c) => c.match(chemin ? e.request : "./", { ignoreSearch: true }))
      .then((copie) => copie ?? fetch(e.request)));
  }
});
