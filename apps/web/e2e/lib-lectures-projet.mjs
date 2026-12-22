/**
 * Lectures d'un projet (`GET /projects/:projectId/…`), tirées du code des routes du serveur : une route ajoutée entre
 * d'elle-même dans la recette « position ». Seules les routes déclarées en clair (`x.get("/chemin", …)`,
 * `x.use("/chemin", y)`) sont lues ; un montage inconnu est signalé plutôt qu'ignoré. `lecturesHorsProjet` donne de même
 * les lectures sans paramètre des autres modules (historique, notifications, revues…), qui citent des projets.
 */
import { readdirSync, readFileSync } from "node:fs";

const RACINE = new URL("../../api/src/routes/", import.meta.url);

function visiteur() {
  const lectures = new Map(), montages = new Map();
  for (const f of readdirSync(RACINE).filter((x) => x.endsWith(".ts") && !/\.(test|scenarios)\.ts$/.test(x))) {
    const texte = readFileSync(new URL(f, RACINE), "utf8");
    // Un routeur construit par une fonction (`export const xRouter = creer()`) s'appelle « router » dans son fichier.
    const exporte = /export const (\w+Router)\s*=\s*(?!Router\()\w+\(/.exec(texte)?.[1];
    const nom = (v) => (v === "router" && exporte ? exporte : v);
    const constantes = Object.fromEntries([...texte.matchAll(/const (\w+)\s*=\s*"(\/[^"]*)"/g)].map((m) => [m[1], m[2]]));
    for (const m of texte.matchAll(/\b(\w*[rR]outer)\.get\(\s*(?:"([^"]+)"|(\w+))/g)) {
      const chemin = m[2] ?? constantes[m[3]];
      if (chemin === undefined) throw new Error(`Lecture non reconnue dans ${f} : ${m[0]}`);
      lectures.set(nom(m[1]), [...(lectures.get(nom(m[1])) ?? []), chemin]);
    }
    for (const m of texte.matchAll(/\b(\w*[rR]outer)\.use\(\s*(?:"([^"]+)"\s*,\s*)?(\w+Router)\s*\)/g)) montages.set(nom(m[1]), [...(montages.get(nom(m[1])) ?? []), [m[2] ?? "", m[3]]]);
  }
  const chemins = [];
  const visiter = (routeur, prefixe) => {
    for (const c of lectures.get(routeur) ?? []) chemins.push(prefixe + (c === "/" ? "" : c));
    for (const [p, r] of montages.get(routeur) ?? []) visiter(r, prefixe + p);
  };
  return { chemins, visiter };
}

/** Chemins complets, dans l'ordre des montages : `/projects/:projectId/parcels/:parcelId`… */
export function lecturesProjet() {
  const { chemins, visiter } = visiteur();
  visiter("projectsRouter", "/projects");
  return [...new Set(chemins)];
}

/** Lectures sans paramètre des autres modules. GeoData est à part : il ne connaît aucun projet (test GEO 04). */
export function lecturesHorsProjet() {
  const { chemins, visiter } = visiteur();
  const app = readFileSync(new URL("../app.ts", RACINE), "utf8");
  // Un même montage peut poser plusieurs routeurs : `app.use("/studio05/api/studies", limite, aRouter, bRouter)`.
  for (const m of app.matchAll(/app\.use\(\s*"([^"]+)"(.*)/g)) for (const [r] of m[2].matchAll(/\w+Router\b(?!\()/g)) if (!["projectsRouter", "geodataRouter"].includes(r)) visiter(r, m[1]);
  return [...new Set(chemins)].filter((c) => !c.includes(":"));
}
