/**
 * Contexte du site depuis l'emplacement (F09.9, voirie et bâti) : lecture des couches publiées par GeoData, sur la
 * session du compte, sans import du module GeoData (adresses écrites en toutes lettres) et sans rien y modifier.
 * - `GET /geodata/api/catalogue` : couches consultables ; sont proposées les couches vectorielles qui recoupent
 *   l'emprise et autorisent consultation et export : linéaires **qualifiées** qui exposent la balise OSM `highway` pour
 *   la voirie (une couche de canaux, de cours d'eau ou de lignes électriques n'est pas de la voirie : écartée et comptée,
 *   jamais supposée), surfaciques **qualifiées** qui exposent
 *   la balise OSM `building` pour le bâti (une version provisoire, ou une couche de polygones qui ne se déclare pas
 *   bâtie, commune ou parcelle, n'est pas proposée) ;
 * - `GET /geodata/api/couches/:id/objets-emprise` : objets exacts de la couche dans l'emprise, avec leur provenance. Une
 *   couche OpenStreetMap dont une zone n'a pas été lue répond 409 avec les zones et leur motif (`zonesNonLues`).
 */
import type { ContexteLu, EmpriseWgs84, ObjetContexteLu, ReferenceFicheConnecteur } from "@parcours/sandbox-planche-model";
import { appel, ErreurTerrainGeoData } from "./terrain-geodata";

export const ADRESSE_GEODATA = "/geodata/api";
/** Pages du catalogue lues au plus (200 couches chacune) : au-delà, la liste le dit (`complete: false`). */
const PAGES_MAX = 5;

export interface CoucheContexte {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const objet = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** Emprise [ouest, sud, est, nord] d'une géométrie GeoJSON (sommets de tous ses anneaux), sinon `null`. */
export function empriseGeoJson(g: unknown): EmpriseWgs84 | null {
  const pts: [number, number][] = [];
  const parcourir = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") { pts.push([c[0], c[1]]); return; }
    for (const x of c) parcourir(x);
  };
  parcourir(objet(g)["coordinates"]);
  if (pts.length === 0 || pts.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

const recoupe = (a: EmpriseWgs84, b: EmpriseWgs84) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function coucheVectorielle(c: unknown, emprise: EmpriseWgs84, type: "ligne" | "polygone"): CoucheContexte | null {
  const r = objet(c);
  const v = objet(r["version"]);
  const droits = objet(v["droits"]);
  const e = typeof r["emprise"] === "string" ? (() => { try { return empriseGeoJson(JSON.parse(r["emprise"] as string)); } catch { return null; } })() : empriseGeoJson(r["emprise"]);
  if (typeof r["id"] !== "string" || typeof v["id"] !== "string" || r["typeGeometrie"] !== type || (r["raster"] !== null && r["raster"] !== undefined)) return null;
  if (droits["consultation"] !== "autorise" || droits["export"] !== "autorise" || !e || !recoupe(e, emprise)) return null;
  return { coucheId: r["id"], versionId: v["id"], titre: texte(r["titre"]) ?? r["id"], source: texte(objet(v["source"])["titre"]), libelle: texte(v["libelle"]), licence: texte(v["licence"]), attribution: texte(v["attribution"]) };
}

const qualifieeAvec = (c: unknown, balise: string): boolean => {
  const r = objet(c);
  const exposees = Array.isArray(r["proprietesExposees"]) ? r["proprietesExposees"] : [];
  return objet(objet(r["version"])["qualification"])["etat"] === "qualifiee" && exposees.includes(balise);
};

/**
 * Couche de voirie retenue (linéaire, version qualifiée, balise `highway` exposée), sinon `null`. Une couche linéaire
 * qui ne se déclare pas voirie (canaux, cours d'eau, lignes électriques) n'est jamais supposée en être. Pur, testé.
 */
export const coucheContexte = (c: unknown, emprise: EmpriseWgs84): CoucheContexte | null =>
  qualifieeAvec(c, "highway") ? coucheVectorielle(c, emprise, "ligne") : null;

/** Couche linéaire consultable dans l'emprise mais non attestée comme voirie : comptée pour le refus explicite. */
const lineaireNonVoirie = (c: unknown, emprise: EmpriseWgs84): boolean => !qualifieeAvec(c, "highway") && coucheVectorielle(c, emprise, "ligne") !== null;

/** Couche de bâti retenue (surfacique, version qualifiée, balise `building` exposée), sinon `null`. Pur, testé. */
export function coucheBati(c: unknown, emprise: EmpriseWgs84): CoucheContexte | null {
  return qualifieeAvec(c, "building") ? coucheVectorielle(c, emprise, "polygone") : null;
}

/** Couches consultables qui recoupent l'emprise : linéaires (voirie) et surfaciques qualifiées (bâti). */
export async function lireCouchesContexte(emprise: EmpriseWgs84): Promise<{ readonly couches: readonly CoucheContexte[]; readonly bati: readonly CoucheContexte[]; readonly ecartees: number; readonly complete: boolean }> {
  const couches: CoucheContexte[] = [];
  let ecartees = 0;
  const bati: CoucheContexte[] = [];
  let debut: number | null = 0;
  for (let page = 0; page < PAGES_MAX && debut !== null; page++) {
    const r = objet(await appel(`${ADRESSE_GEODATA}/catalogue?debut=${debut}`));
    for (const c of Array.isArray(r["couches"]) ? r["couches"] : []) {
      const k = coucheContexte(c, emprise);
      if (k) couches.push(k);
      else if (lineaireNonVoirie(c, emprise)) ecartees++;
      const b = coucheBati(c, emprise);
      if (b) bati.push(b);
    }
    debut = typeof r["suivant"] === "number" ? r["suivant"] : null;
  }
  return { couches, bati, ecartees, complete: debut === null };
}

/** Référence de fiche de connecteur relue : clé, empreintes SHA-256 et mention, sinon absente. */
export function lireFicheConnecteur(v: unknown): ReferenceFicheConnecteur | null {
  const f = objet(v);
  const cle = texte(f["cle"]), mention = texte(f["mention"]);
  const empreintes = Array.isArray(f["empreintes"]) ? f["empreintes"].filter((e): e is string => typeof e === "string" && /^[0-9a-f]{64}$/.test(e)) : [];
  return cle && mention && empreintes.length > 0 ? { cle, empreintes, mention } : null;
}

/** Réponse relue : seuls les champs attendus sont gardés. Pur, testé. */
export function lireContexte(v: unknown, emprise: EmpriseWgs84): ContexteLu {
  const r = objet(v);
  const objets = (Array.isArray(r["objets"]) ? r["objets"] : []).flatMap((o): ObjetContexteLu[] => {
    const q = objet(o);
    if (typeof q["code"] !== "string") return [];
    const p = typeof q["proprietes"] === "object" && q["proprietes"] !== null && !Array.isArray(q["proprietes"]) ? objet(q["proprietes"]) : null;
    const proprietes = p ? Object.fromEntries(Object.entries(p).filter(([, x]) => typeof x === "string" || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) as [string, string | number | boolean][]) : null;
    return [{ code: q["code"], nom: texte(q["nom"]), geometrie: q["geometrie"] ?? null, ...(proprietes ? { proprietes } : {}) }];
  });
  const fiche = lireFicheConnecteur(r["ficheConnecteur"]);
  return { coucheId: String(r["coucheId"] ?? ""), versionId: String(r["versionId"] ?? ""), titre: texte(r["titre"]), source: texte(r["source"]), libelle: texte(r["libelle"]),
    licence: texte(r["licence"]), attribution: texte(r["attribution"]), ...(fiche ? { ficheConnecteur: fiche } : {}), emprise, objets };
}

/** Objets exacts de la couche dans l'emprise. */
export async function lireObjetsEmprise(c: CoucheContexte, emprise: EmpriseWgs84): Promise<ContexteLu> {
  const bbox = emprise.map((x) => x.toFixed(7)).join(",");
  return lireContexte(await appel(`${ADRESSE_GEODATA}/couches/${encodeURIComponent(c.coucheId)}/objets-emprise?version=${encodeURIComponent(c.versionId)}&bbox=${encodeURIComponent(bbox)}`), emprise);
}

/** Zone OpenStreetMap à lire dans GeoData : sa position par rapport à l'emplacement et le motif donné par le serveur. */
export interface ZoneNonLue {
  readonly zone: string;
  readonly motif: string;
}

/** Position d'une zone, par ligne (sud, même, nord) puis par colonne (ouest, même, est). */
const POSITIONS_ZONE = [
  ["Zone au sud-ouest de l’emplacement", "Zone au sud de l’emplacement", "Zone au sud-est de l’emplacement"],
  ["Zone à l’ouest de l’emplacement", "Zone de l’emplacement", "Zone à l’est de l’emplacement"],
  ["Zone au nord-ouest de l’emplacement", "Zone au nord de l’emplacement", "Zone au nord-est de l’emplacement"],
] as const;

/** Côté de l'intervalle par rapport à `v` : 0 avant, 1 contient `v` (bord bas compris, comme la grille), 2 après. */
const cote = (v: number, bas: number, haut: number): 0 | 1 | 2 => (haut <= v ? 0 : bas > v ? 2 : 1);
/** Neuf décimales : le milieu d'une emprise ne tombe pas à côté d'un bord par arrondi flottant. */
const arrondi = (v: number) => Math.round(v * 1e9) / 1e9;

/**
 * Zones nommées par un refus « osm-non-evalue », sinon `null` (autre erreur). Une zone mal formée ne fait pas perdre les
 * autres : sa position ou son motif est « non évalué » ; sans liste, le refus reste reconnu et la liste est vide.
 * L'emprise demandée est centrée sur l'emplacement ; aucune coordonnée n'est rendue. Pur, testé.
 */
export function zonesNonLues(erreur: unknown, emprise: EmpriseWgs84): readonly ZoneNonLue[] | null {
  const corps = erreur instanceof ErreurTerrainGeoData ? objet(erreur.corps) : {};
  if (corps["error"] !== "osm-non-evalue") return null;
  const mailles: unknown[] = Array.isArray(corps["mailles"]) ? corps["mailles"] : [];
  const x = arrondi((emprise[0] + emprise[2]) / 2), y = arrondi((emprise[1] + emprise[3]) / 2);
  return mailles.map((m) => {
    const e: unknown = objet(m)["emprise"], motif = texte(objet(m)["motif"]) ?? "Motif non évalué.";
    if (!Array.isArray(e) || e.length !== 4 || !e.every((v): v is number => typeof v === "number" && Number.isFinite(v))) return { zone: "Position non évaluée", motif };
    const [ouest, sud, est, nord] = e.map(arrondi) as [number, number, number, number];
    return { zone: POSITIONS_ZONE[cote(y, sud, nord)][cote(x, ouest, est)], motif };
  });
}

/** Résumé du bâti lu, accordé en nombre (zéro et un au singulier). Pur, testé. */
export function resumeBati(emprises: number, hauteurs: number): string {
  if (emprises > 1) return hauteurs > 1 ? `${emprises} emprises, ${hauteurs} hauteurs évaluées` : `${emprises} emprises, ${hauteurs} hauteur évaluée`;
  return `${emprises} emprise, ${hauteurs} hauteur évaluée`;
}
