/**
 * Fournisseur OpenStreetMap simulé, pour les recettes sur base jetable. Deux rôles dans un fichier :
 *  - importé par la recette, `ouvrirFournisseur()` ouvre un serveur local dont le comportement se règle (`mode`) :
 *    « repond », « panne » (503) ou « muet » (la requête reste ouverte, rien ne revient) ;
 *  - préchargé dans l'API de la recette (`node --import lib-osm-simule.mjs`, avec `FADI_OSM_SIMULE`), il y détourne les
 *    seules requêtes adressées au fournisseur réglé. L'adresse, la fiche, le budget, le recul et les motifs restent ceux
 *    du code servi. Seul le délai du fournisseur est raccourci (`FADI_OSM_SIMULE_DELAI_MS`), pour ne pas attendre 90 s.
 * Les objets rendus sont fabriqués, posés dans la zone demandée ; aucune requête ne sort de la machine.
 */
import { createServer } from "node:http";

const SIMULE = process.env.FADI_OSM_SIMULE;
export const DELAI_FOURNISSEUR_MS = 90_000;
if (SIMULE) {
  const hote = new URL(process.env.OSM_OVERPASS_URL).hostname;
  const fetchReel = globalThis.fetch;
  const delaiReel = AbortSignal.timeout.bind(AbortSignal);
  AbortSignal.timeout = (ms) => delaiReel(ms === DELAI_FOURNISSEUR_MS ? Number(process.env.FADI_OSM_SIMULE_DELAI_MS) : ms);
  globalThis.fetch = (url, init) => fetchReel(new URL(String(url?.url ?? url)).hostname === hote ? SIMULE : url, init);
}

export async function ouvrirFournisseur() {
  const f = { mode: "repond", recues: [], url: "", fermer: async () => {} };
  const serveur = createServer(async (req, res) => {
    let corps = "";
    for await (const m of req) corps += m;
    const requete = new URLSearchParams(corps).get("data") ?? "";
    const recue = { couche: requete.includes("highway") ? "voirie" : "bati", mode: f.mode, t: Date.now() };
    f.recues.push(recue);
    // Muet : l'heure où l'API renonce est celle où elle ferme la connexion.
    if (f.mode === "muet") { res.on("close", () => { recue.abandon = Date.now(); }); return; }
    if (f.mode === "panne") { res.writeHead(503).end(); return; }
    const [s, o, n, e] = /\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/.exec(requete).slice(1).map(Number);
    const x = (o + e) / 2, y = (s + n) / 2, id = Math.round((x + 180) * 1e4) * 1e7 + Math.round((y + 90) * 1e4);
    const pts = (l) => l.map(([lon, lat]) => ({ lon, lat }));
    const objet = requete.includes("highway")
      ? { type: "way", id, tags: { highway: "residential" }, geometry: pts([[x, y], [x, y + 0.002]]) }
      : { type: "way", id, tags: { building: "yes" }, geometry: pts([[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.0002], [x, y]]) };
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ osm3s: { timestamp_osm_base: new Date().toISOString() }, elements: [objet] }));
  });
  await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
  f.url = `http://127.0.0.1:${serveur.address().port}/`;
  f.fermer = () => new Promise((r) => { serveur.closeAllConnections(); serveur.close(r); });
  return f;
}
