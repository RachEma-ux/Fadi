/**
 * T12-6 · la commande C3 « Charger le contexte depuis l'emplacement » lit un jeu de contexte préparé dans GeoData, sur
 * la session du compte, sans import du module GeoData ni de `geodata-model` (adresses écrites en toutes lettres) :
 * - `GET /geodata/api/contexte/jeux` : jeux du compte ;
 * - `GET /geodata/api/contexte/jeux/:id/etat` : bornage (emprise WGS 84) et état recompté de chaque couche, avec son rôle
 *   (déclaré par la couche, sinon `null`, et rôles que sa géométrie permet) ;
 * - `POST /geodata/api/contexte/jeux/:id/import` : objets des couches prêtes, à la révision vue (409 : état recompté).
 *
 * Rôle d'une couche (visa du 22.12.2026) : la géométrie limite les rôles possibles, elle ne les décide pas. Le rôle vient de
 * la déclaration de la couche ; sinon la ligne dit « Rôle non déclaré » et l'utilisateur choisit parmi les rôles
 * compatibles, sans présélection ; sans choix, la couche n'est pas posée. Aucune hauteur n'est inventée (règle F09.9).
 * Pur sauf les trois lectures, testé.
 */
import type { ContexteLu, EmpriseWgs84 } from "@parcours/sandbox-planche-model";
import { lireContexte } from "./contexte-geodata";
import { appel } from "./terrain-geodata";

export const ADRESSE_JEUX_CONTEXTE = "/geodata/api/contexte/jeux";

export type RolePlanche = "voirie" | "bati";
const ROLES: readonly RolePlanche[] = ["voirie", "bati"];

export interface JeuPlanche { readonly id: string; readonly nom: string; readonly coteM: number; readonly revision: number; /** GEO-479 : borné par une zone, `coteM` est alors le plus grand côté du rectangle qui l'entoure. */ readonly borneParZone?: true }

export interface CouchePlanche {
  readonly coucheId: string;
  readonly versionId: string;
  /** Titre lisible, sinon `null` : une couche illisible reste anonyme et sans rôle. */
  readonly titre: string | null;
  /** T12-7 : nom gardé à l'enregistrement du jeu, rendu par le serveur pour une couche vraiment retirée seulement. */
  readonly titreEnregistre?: string | null;
  readonly etat: "prete" | "depassement" | "non-evaluee";
  readonly disponibles: number | null;
  readonly plafond: number;
  readonly motif: string | null;
  readonly role: { readonly declare: RolePlanche | null; readonly compatibles: readonly RolePlanche[] } | null;
}

export interface EtatJeuPlanche {
  readonly revision: number;
  readonly emprise: EmpriseWgs84 | null;
  readonly couches: readonly CouchePlanche[];
  /** Attribution OpenStreetMap de la fiche de source rendue par GeoData (état et refus 409), sinon `null` : aucun repli. */
  readonly attributionOsm: string | null;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const role = (v: unknown): v is RolePlanche => ROLES.includes(v as RolePlanche);

/** Côté d'un jeu : tout nombre fini et positif, comme le serveur l'accepte (750,5 m compris), jamais arrondi. */
const cotePositif = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Liste des jeux relue ; un jeu mal formé ou sans couche est écarté. */
export function lireJeuxPlanche(corps: unknown): JeuPlanche[] | null {
  if (!objet(corps) || !Array.isArray(corps["jeux"])) return null;
  return corps["jeux"].flatMap((j): JeuPlanche[] =>
    objet(j) && typeof j["id"] === "string" && typeof j["nom"] === "string" && cotePositif(j["coteM"]) && entier(j["revision"]) && entier(j["couches"]) && j["couches"] > 0
      ? [{ id: j["id"], nom: j["nom"], coteM: j["coteM"], revision: j["revision"], ...(j["origineCentre"] === "zone" ? { borneParZone: true as const } : {}) }] : []);
}

const lireEmprise = (v: unknown): EmpriseWgs84 | null =>
  Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number" && Number.isFinite(x)) && v[0] < v[2] && v[1] < v[3] ? [v[0], v[1], v[2], v[3]] : null;

function lireRole(v: unknown): CouchePlanche["role"] {
  if (!objet(v) || !Array.isArray(v["compatibles"])) return null;
  const compatibles = v["compatibles"].filter(role);
  const declare = role(v["declare"]) && compatibles.includes(v["declare"]) ? v["declare"] : null;
  return { declare, compatibles };
}

/** Couche relue ; mal formée, elle devient « non évaluée » (motif `etat-illisible`), jamais prête. */
function lireCouche(c: unknown): CouchePlanche {
  const r = objet(c) ? c : {};
  const e = objet(r["etat"]) ? r["etat"] : {};
  const base = { coucheId: typeof r["coucheId"] === "string" ? r["coucheId"] : "?", versionId: typeof r["versionId"] === "string" ? r["versionId"] : "?",
    titre: typeof r["titre"] === "string" && r["titre"].trim() !== "" ? r["titre"] : null,
    titreEnregistre: typeof r["titreEnregistre"] === "string" && r["titreEnregistre"].trim() !== "" ? r["titreEnregistre"] : null, role: lireRole(r["role"]) };
  const plafond = entier(e["plafond"]) ? e["plafond"] : 0;
  if (e["etat"] === "prete" && entier(e["disponibles"]) && base.coucheId !== "?" && base.versionId !== "?") return { ...base, etat: "prete", disponibles: e["disponibles"], plafond, motif: null };
  if (e["etat"] === "depassement") return { ...base, etat: "depassement", disponibles: entier(e["disponibles"]) ? e["disponibles"] : null, plafond, motif: null };
  return { ...base, etat: "non-evaluee", disponibles: null, plafond, motif: e["etat"] === "non-evaluee" && typeof e["motif"] === "string" ? e["motif"] : "etat-illisible" };
}

/** État d'un jeu (`/etat`, ou corps d'un 409 d'import, qui n'a pas d'emprise : `emprise` reprend alors `avant`). */
export function lireEtatJeuPlanche(corps: unknown, avant: EmpriseWgs84 | null = null): EtatJeuPlanche | null {
  if (!objet(corps) || !entier(corps["revision"]) || !Array.isArray(corps["couches"])) return null;
  const a = corps["attributionOsm"];
  return { revision: corps["revision"], emprise: "emprise" in corps ? lireEmprise(corps["emprise"]) : avant, couches: corps["couches"].map(lireCouche),
    attributionOsm: objet(a) && typeof a["attribution"] === "string" && a["attribution"].trim() !== "" ? a["attribution"] : null };
}

/** Rôle retenu d'une couche : le rôle déclaré, sinon le choix de l'utilisateur s'il est compatible, sinon aucun. */
export function roleRetenu(c: CouchePlanche, choix: RolePlanche | undefined): { readonly role: RolePlanche; readonly origine: "declare" | "choisi" } | null {
  if (!c.role) return null;
  if (c.role.declare) return { role: c.role.declare, origine: "declare" };
  return choix && c.role.compatibles.includes(choix) ? { role: choix, origine: "choisi" } : null;
}

/** Couches prêtes rangées par rôle retenu ; une couche sans rôle n'est dans aucune liste (elle n'est pas posée). */
export function couchesParRole(e: EtatJeuPlanche, choix: Readonly<Record<string, RolePlanche>>): Record<RolePlanche, CouchePlanche[]> {
  const r: Record<RolePlanche, CouchePlanche[]> = { voirie: [], bati: [] };
  for (const c of e.couches) {
    const k = c.etat === "prete" ? roleRetenu(c, choix[c.coucheId]) : null;
    if (k) r[k.role].push(c);
  }
  return r;
}

// Nombres écrits en français, langue source (D-163) : la traduction de l'affichage les met à l'anglaise.
const nombre = (n: number) => n.toLocaleString("fr-FR");
const ROLE_TEXTE: Readonly<Record<RolePlanche, string>> = { voirie: "Voirie", bati: "Bâti" };
export const texteRole = (r: RolePlanche): string => ROLE_TEXTE[r];

const MOTIFS: Readonly<Record<string, string>> = {
  "couche-non-lisible": "couche non lisible avec vos droits.",
  "couche-matricielle": "couche matricielle, sans objet.",
  "filtre-refuse": "propriété de filtre non exposée.",
  "maille-non-lue": "zones OpenStreetMap non lues dans GeoData.",
  "site-supprime": "le site de ce jeu a été supprimé ; recentrez le jeu dans GeoData.",
  "centre-invalide": "centre du jeu inconnu ; recentrez le jeu dans GeoData.",
  "etat-illisible": "état illisible.",
};

/**
 * Titre d'une couche : celui de GeoData ; pour une couche retirée du catalogue, le nom gardé à l'enregistrement du jeu
 * (T12-7) ; sinon « Couche non lisible » (une couche illisible reste anonyme).
 */
export const titreCouchePlanche = (c: Pick<CouchePlanche, "titre" | "titreEnregistre">): string =>
  c.titre ?? (c.titreEnregistre ? `${c.titreEnregistre} · retirée du catalogue` : "Couche non lisible");

/** Ligne d'une couche : titre, puis prête avec ses objets, refusée avec l'écart, ou non évaluée avec son motif. */
export function ligneCouchePlanche(c: CouchePlanche): string {
  const t = titreCouchePlanche(c);
  if (c.etat === "prete") return `${t} · ${c.disponibles === 1 ? "1 objet" : `${nombre(c.disponibles ?? 0)} objets`} · prête`;
  if (c.etat === "depassement") return `${t} · refusée · ${c.disponibles === null ? "trop d’objets" : `${nombre(c.disponibles)} objets`} · plafond ${nombre(c.plafond)}`;
  return `${t} · Non évalué : ${MOTIFS[c.motif ?? ""] ?? `${c.motif}.`}`;
}

/** Résumé recompté : « 2 couches prêtes · 1 refusée · 1 non évaluée ». */
export function resumeJeuPlanche(e: EtatJeuPlanche): string {
  const n = (etat: CouchePlanche["etat"]) => e.couches.filter((c) => c.etat === etat).length;
  const p = n("prete"), r = n("depassement"), x = n("non-evaluee");
  return [p === 0 ? "aucune couche prête" : p === 1 ? "1 couche prête" : `${p} couches prêtes`,
    ...(r ? [r === 1 ? "1 refusée" : `${r} refusées`] : []), ...(x ? [x === 1 ? "1 non évaluée" : `${x} non évaluées`] : [])].join(" · ");
}

/** Motif quand le jeu posé a changé dans GeoData depuis la pose (rien ne bouge seul : « Relire le jeu » est un geste). */
export function texteJeuChange(posee: number, actuelle: number | null): string | null {
  if (actuelle === null) return "Jeu non accessible";
  return actuelle === posee ? null : `Jeu modifié dans GeoData depuis la pose (révision ${posee}, maintenant ${actuelle})`;
}

/** Réponse d'import relue en lectures de couches (provenance de chaque version gardée), sinon `null` : rien à moitié. */
export function lireImportPlanche(corps: unknown, emprise: EmpriseWgs84): { readonly revision: number; readonly nom: string | null; readonly couches: readonly ContexteLu[] } | null {
  if (!objet(corps) || !objet(corps["jeu"]) || !entier(corps["jeu"]["revision"]) || !Array.isArray(corps["couches"])) return null;
  const couches: ContexteLu[] = [];
  for (const c of corps["couches"]) {
    if (!objet(c) || typeof c["coucheId"] !== "string" || typeof c["versionId"] !== "string" || !Array.isArray(c["objets"])) return null;
    couches.push(lireContexte(c, emprise));
  }
  const nom = corps["jeu"]["nom"];
  return { revision: corps["jeu"]["revision"], nom: typeof nom === "string" ? nom : null, couches };
}

export async function listerJeuxPlanche(): Promise<JeuPlanche[] | null> {
  return lireJeuxPlanche(await appel(ADRESSE_JEUX_CONTEXTE));
}

export async function etatJeuPlanche(id: string): Promise<EtatJeuPlanche | null> {
  return lireEtatJeuPlanche(await appel(`${ADRESSE_JEUX_CONTEXTE}/${encodeURIComponent(id)}/etat`));
}

export async function importerJeuPlanche(id: string, revision: number, couches: readonly CouchePlanche[], emprise: EmpriseWgs84) {
  return lireImportPlanche(await appel(`${ADRESSE_JEUX_CONTEXTE}/${encodeURIComponent(id)}/import`, {
    method: "POST", body: JSON.stringify({ revisionAttendue: revision, couches: couches.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId })) }),
  }), emprise);
}
