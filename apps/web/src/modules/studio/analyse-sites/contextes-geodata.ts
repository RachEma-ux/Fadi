/**
 * T12-5 · Studio 05, onglet Données → « Contextes GeoData » : jeux de contexte préparés dans GeoData (onglet Cartes) et
 * import de leurs couches prêtes. Logique pure, sans DOM ni appel : lecture des réponses de l'API GeoData et mise en mots.
 * Studio 05 ne dépend pas du module GeoData : seulement du client API partagé et du modèle pur `@parcours/geodata-model`.
 * Un compte inconnu est « Non évalué », jamais zéro ; une couche en dépassement ou non évaluée n'est jamais importée.
 */
import { coucheOsmDeId, LIMITES_LECTURE_EMPRISE, type EtatCoucheJeu } from "@parcours/geodata-model";
import { CONTEXTES_GEODATA_MAX_STUDIO05, FORMAT_CONTEXTE_GEODATA_STUDIO05, type ContexteGeoDataStudio05 } from "@parcours/domain-model";

/**
 * Instant ISO en heure suisse (Europe/Zurich, CET / CEST), « 22.12.2026 07:00 » ; illisible : rendu tel quel, jamais
 * deviné. Format fixe, indépendant de la langue et du fuseau du navigateur (revue E-27 de T12-5, P2-b).
 */
export function heureSuisse(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p["day"]}.${p["month"]}.${p["year"]} ${p["hour"]}:${p["minute"]}`;
}

/** Titre des couches importées, en un seul gabarit traduisible. */
export const titreImport = (lueLe: string, revision: number): string => `Importé le ${heureSuisse(lueLe)} (heure suisse) · révision ${revision}`;

/** Chemins de l'API GeoData lus par Studio 05 (client API partagé). */
export const API_JEUX_CONTEXTE = "/geodata/api/contexte/jeux";

/** Jeu tel que la liste le rend (sans centre). */
export interface JeuListe {
  readonly id: string;
  readonly nom: string;
  readonly origineCentre: "site" | "vue" | "zone";
  readonly coteM: number;
  readonly revision: number;
  readonly couches: number;
}

export interface CoucheEtat {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  /** T12-7 : nom gardé à l'enregistrement du jeu, rendu par le serveur pour une couche vraiment retirée seulement. */
  readonly titreEnregistre?: string | null;
  readonly etat: EtatCoucheJeu;
}

/** État d'un jeu, recompté par le serveur à chaque ouverture. */
export interface EtatJeu {
  readonly revision: number;
  readonly couches: readonly CoucheEtat[];
  /** Attribution OpenStreetMap de la fiche de source rendue par GeoData ; `null` sans fiche valide (jamais de repli). */
  readonly attributionOsm?: string | null;
}

/** Couche importée : objets et provenance de la version, telles que GeoData les rend. */
export interface CoucheImportee {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly producteur: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly plafond: number;
  readonly objets: readonly { readonly code: string; readonly geometrie: unknown }[];
}

export interface ImportJeu {
  /** `borneParZone` (GEO-479) : borné par une zone de son auteur ; ni le nom ni le contour de la zone ne sont rendus. */
  readonly jeu: { readonly id: string; readonly revision: number; readonly nom: string; readonly borneParZone?: true };
  readonly lueLe: string;
  readonly couches: readonly CoucheImportee[];
}

/** Entier groupé par milliers avec une espace fine insécable (U+202F). */
export const nombreFr = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): string | null => (typeof v === "string" ? v : null);
const entier = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Liste des jeux lue ; un jeu mal formé est écarté, jamais complété. Seuls les jeux qui ont au moins une couche sont gardés. */
export function lireJeux(corps: unknown): JeuListe[] | null {
  if (!objet(corps) || !Array.isArray(corps["jeux"])) return null;
  return corps["jeux"].flatMap((j): JeuListe[] => {
    if (!objet(j) || typeof j["id"] !== "string" || typeof j["nom"] !== "string" || !entier(j["coteM"]) || !entier(j["revision"]) || !entier(j["couches"])) return [];
    if (j["origineCentre"] !== "site" && j["origineCentre"] !== "vue" && j["origineCentre"] !== "zone") return [];
    return j["couches"] > 0 ? [{ id: j["id"], nom: j["nom"], origineCentre: j["origineCentre"], coteM: j["coteM"], revision: j["revision"], couches: j["couches"] }] : [];
  });
}

const ETATS = new Set(["prete", "depassement", "non-evaluee"]);
const lireEtatCouche = (c: unknown): CoucheEtat | null => {
  if (!objet(c) || typeof c["coucheId"] !== "string" || typeof c["versionId"] !== "string" || !objet(c["etat"]) || !ETATS.has(String(c["etat"]["etat"]))) return null;
  const e = c["etat"];
  if (!entier(e["plafond"])) return null;
  if (e["etat"] === "prete" && !entier(e["disponibles"])) return null;
  if (e["etat"] === "depassement" && e["disponibles"] !== null && !entier(e["disponibles"])) return null;
  if (e["etat"] === "non-evaluee" && typeof e["motif"] !== "string") return null;
  return { coucheId: c["coucheId"], versionId: c["versionId"], titre: texte(c["titre"]), titreEnregistre: texte(c["titreEnregistre"]), etat: e as unknown as EtatCoucheJeu };
};

/** État d'un jeu (`/etat`, ou corps d'un 409 d'import) ; une couche mal formée devient « non évaluée », jamais prête. */
export function lireEtatJeu(corps: unknown): EtatJeu | null {
  if (!objet(corps) || !entier(corps["revision"]) || !Array.isArray(corps["couches"])) return null;
  const a = corps["attributionOsm"];
  return {
    revision: corps["revision"],
    attributionOsm: objet(a) && typeof a["attribution"] === "string" && a["attribution"] ? a["attribution"] : null,
    couches: corps["couches"].map((c) => lireEtatCouche(c) ?? {
      coucheId: objet(c) && typeof c["coucheId"] === "string" ? c["coucheId"] : "?", versionId: objet(c) && typeof c["versionId"] === "string" ? c["versionId"] : "?",
      titre: null, titreEnregistre: null, etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 0, motif: "etat-illisible" },
    }),
  };
}

/** Réponse d'import lue ; toute couche mal formée rend la réponse illisible (rien n'est importé à moitié). */
export function lireImport(corps: unknown): ImportJeu | null {
  if (!objet(corps) || !objet(corps["jeu"]) || typeof corps["lueLe"] !== "string" || !Array.isArray(corps["couches"])) return null;
  const j = corps["jeu"];
  if (typeof j["id"] !== "string" || !entier(j["revision"]) || typeof j["nom"] !== "string") return null;
  const couches: CoucheImportee[] = [];
  for (const c of corps["couches"]) {
    if (!objet(c) || typeof c["coucheId"] !== "string" || typeof c["versionId"] !== "string" || !entier(c["plafond"]) || !Array.isArray(c["objets"])) return null;
    if (c["objets"].length > c["plafond"] || !c["objets"].every((o) => objet(o) && typeof o["code"] === "string")) return null;
    couches.push({
      coucheId: c["coucheId"], versionId: c["versionId"], titre: texte(c["titre"]), source: texte(c["source"]), producteur: texte(c["producteur"]),
      libelle: texte(c["libelle"]), licence: texte(c["licence"]), attribution: texte(c["attribution"]), plafond: c["plafond"],
      objets: c["objets"] as CoucheImportee["objets"],
    });
  }
  return { jeu: { id: j["id"], revision: j["revision"], nom: j["nom"], ...(j["borneParZone"] === true ? { borneParZone: true as const } : {}) }, lueLe: corps["lueLe"], couches };
}

/** Couches prêtes d'un état : les seules demandées à l'import. */
export const couchesPretes = (e: EtatJeu): CoucheEtat[] => e.couches.filter((c) => c.etat.etat === "prete");

const pluriel = (n: number, un: string, plusieurs: string) => (n === 1 ? un : plusieurs.replace("{0}", nombreFr(n)));

/** Bornage d'un jeu en une phrase (le centre n'est jamais rendu à Studio 05). */
// Espace insécable pleine (et non fine) dans le résumé : visible dans la police de Studio, comme « 1 000 » dans la Planche.
export const texteBornage = (j: Pick<JeuListe, "coteM" | "origineCentre">): string =>
  j.origineCentre === "zone" ? `Zone de ${nombreFr(j.coteM).replace(/\u202f/g, "\u00a0")} m au plus`
    : `Carré de ${nombreFr(j.coteM).replace(/\u202f/g, "\u00a0")} m centré sur ${j.origineCentre === "site" ? "le site" : "la vue"}`;

/**
 * Résumé d'une ligne d'un jeu, l'essentiel d'abord (coupé à 390 px, visa du 22.12.2026) : avant ouverture, son nombre
 * de couches ; ouvert, les états recomptés ; le bornage ensuite.
 */
export function sommaireJeu(j: JeuListe, e: EtatJeu | null): string {
  if (!e) return `${pluriel(j.couches, "1 couche", "{0} couches")} · ${texteBornage(j)}`;
  const pretes = e.couches.filter((c) => c.etat.etat === "prete").length;
  const refusees = e.couches.filter((c) => c.etat.etat === "depassement").length;
  const non = e.couches.filter((c) => c.etat.etat === "non-evaluee").length;
  return [pretes === 0 ? "aucune couche prête" : pluriel(pretes, "1 couche prête", "{0} couches prêtes"),
    ...(refusees ? [pluriel(refusees, "1 refusée", "{0} refusées")] : []), ...(non ? [pluriel(non, "1 non évaluée", "{0} non évaluées")] : []),
    texteBornage(j)].join(" · ");
}

const MOTIFS: Readonly<Record<string, string>> = {
  "couche-non-lisible": "couche non lisible avec vos droits.",
  "couche-matricielle": "couche matricielle, sans objet.",
  "filtre-refuse": "propriété de filtre non exposée.",
  "emprise-refusee": "bornage refusé par le serveur.",
  "site-supprime": "le site de ce jeu a été supprimé ; recentrez le jeu dans GeoData.",
  "centre-invalide": "centre du jeu inconnu ; recentrez le jeu dans GeoData.",
  "etat-illisible": "état illisible.",
};

/**
 * Titre d'une couche : celui de GeoData ; pour une couche retirée du catalogue, le nom gardé à l'enregistrement du jeu
 * (T12-7) ; sinon un libellé neutre (une couche illisible reste anonyme).
 */
export const titreCouche = (c: Pick<CoucheEtat, "titre"> & { readonly titreEnregistre?: string | null }): string =>
  c.titre ?? (c.titreEnregistre ? `${c.titreEnregistre} · retirée du catalogue` : "Couche non lisible");

/** Ligne d'une couche : prête avec son nombre d'objets, refusée avec l'écart et les gestes, non évaluée avec son motif. */
export function ligneCouche(c: CoucheEtat): string {
  const e = c.etat;
  const t = titreCouche(c);
  if (e.etat === "prete") return `${t} · ${pluriel(e.disponibles, "1 objet", "{0} objets")} · prête`;
  if (e.etat === "depassement") {
    const d = e.disponibles === null ? `plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}` : nombreFr(e.disponibles);
    return `${t} · refusée : ${d} objets pour un plafond de ${nombreFr(e.plafond)}. Réduisez le bornage ou filtrez par classe dans GeoData.`;
  }
  if (e.motif === "maille-non-lue") {
    const n = e.zones?.length ?? 0;
    return `${t} · Non évalué : ${n === 0 ? "zones OpenStreetMap non lues" : pluriel(n, "1 zone non lue", "{0} zones non lues")} dans GeoData.`;
  }
  return `${t} · Non évalué : ${MOTIFS[e.motif] ?? `${e.motif}.`}`;
}

/** Libellé du geste d'import. */
export const texteImporter = (n: number): string => (n === 0 ? "Aucune couche prête à importer" : pluriel(n, "Importer la couche prête", "Importer les {0} couches prêtes"));

/**
 * Attribution affichée tant qu'une couche OpenStreetMap figure dans le jeu : celle de la fiche de source rendue par
 * GeoData (GEO-OSM P3-1, aucune valeur de repli dans le code), et rappel que chaque couche publiée garde la source et la
 * licence de sa version.
 */
export function texteAttribution(e: EtatJeu): string | null {
  const osm = e.couches.some((c) => coucheOsmDeId(c.coucheId) !== null);
  const publiees = e.couches.some((c) => coucheOsmDeId(c.coucheId) === null);
  if (!osm && !publiees) return null;
  const fiche = osm ? e.attributionOsm ?? null : null;
  if (!fiche && !publiees) return null;
  return [...(fiche ? [fiche] : []), ...(publiees ? ["couches publiées : source et licence de leur version"] : [])].join(" · ");
}

/** Provenance d'une couche importée, en une ligne : nombre d'objets, source, licence, libellé de version. */
export function provenance(c: CoucheImportee): string {
  return [`${titreCouche(c)} · ${pluriel(c.objets.length, "1 objet importé", "{0} objets importés")}`,
    `source de la version : ${c.source ?? "non renseignée"}`, `licence de la version : ${c.licence ?? "non renseignée"}`, ...(c.libelle ? [c.libelle] : [])].join(" · ");
}

/** Message d'un refus d'import (409) : rien n'a été importé, l'état est recompté. */
export function texteRefusImport(code: string, coucheIds: readonly string[], e: EtatJeu | null): string {
  if (code === "revision_conflict") return "Le jeu a été modifié dans GeoData depuis son ouverture : rien n'a été importé, le jeu est relu.";
  const noms = coucheIds.map((id) => titreCouche(e?.couches.find((c) => c.coucheId === id) ?? { titre: null }));
  return `${noms.length === 1 ? `La couche « ${noms[0]} » n'est plus prête` : "Des couches ne sont plus prêtes"} : rien n'a été importé. États recomptés.`;
}

// ——— T12-5b : jeux retenus par l'étude (références seulement) ———

/** Référence retenue après un import réussi : identifiant, révision, couches et nombre d'objets, date ; jamais les objets. */
export function referenceDeImport(i: ImportJeu): ContexteGeoDataStudio05 {
  return {
    format: FORMAT_CONTEXTE_GEODATA_STUDIO05, jeuId: i.jeu.id, revision: i.jeu.revision, nom: i.jeu.nom,
    couches: i.couches.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId, objets: c.objets.length })), importeLe: i.lueLe,
    ...(i.jeu.borneParZone ? { bornage: "zone" as const } : {}),
  };
}

/** Liste retenue après un import : la référence du même jeu est remplacée ; au-delà de 10 jeux, `null` (rien n'est retenu). */
export function retenir(liste: readonly ContexteGeoDataStudio05[], r: ContexteGeoDataStudio05): ContexteGeoDataStudio05[] | null {
  const i = liste.findIndex((x) => x.jeuId === r.jeuId);
  if (i >= 0) return liste.map((x, k) => (k === i ? r : x));
  return liste.length >= CONTEXTES_GEODATA_MAX_STUDIO05 ? null : [...liste, r];
}

/** État d'un jeu retenu, relu au retour : inaccessible, révision changée, couche qui n'est plus prête, ou à jour. */
export type EtatRetenu =
  | { readonly cas: "inaccessible" }
  | { readonly cas: "revision"; readonly actuelle: number }
  | { readonly cas: "couches"; readonly lignes: readonly string[] }
  | { readonly cas: "a-jour" };

/** `e` = état relu (`null` si le jeu est absent ou illisible pour ce compte : 404, réponse illisible). */
export function etatRetenu(r: ContexteGeoDataStudio05, e: EtatJeu | null): EtatRetenu {
  if (!e || r.nom === undefined) return { cas: "inaccessible" };
  if (e.revision !== r.revision) return { cas: "revision", actuelle: e.revision };
  const lignes = r.couches.flatMap((c) => {
    const k = e.couches.find((x) => x.coucheId === c.coucheId && x.versionId === c.versionId);
    if (!k) return ["Couche retirée du jeu"];
    return k.etat.etat === "prete" ? [] : [ligneCouche(k)];
  });
  return lignes.length ? { cas: "couches", lignes } : { cas: "a-jour" };
}

/** Titre d'un jeu retenu : son nom pour le propriétaire du jeu ; sinon ni nom ni identifiant. */
export const titreRetenu = (r: ContexteGeoDataStudio05, e: EtatRetenu): string =>
  e.cas === "inaccessible" || r.nom === undefined ? "Jeu de contexte non accessible" : r.nom;

/** Mise en mots de l'état d'un jeu retenu. */
export function texteRetenu(r: ContexteGeoDataStudio05, e: EtatRetenu): string {
  // Date de l'import en heure suisse, jamais la date UTC (revue E-27 de T12-5b, P2-a : 23.12 à 0 h 30 n'est pas le 22.12).
  const date = heureSuisse(r.importeLe).slice(0, 10);
  if (e.cas === "inaccessible") return "Ce jeu n'existe plus dans GeoData ou n'est pas lisible avec votre compte.";
  if (e.cas === "revision") return `Le jeu a changé dans GeoData (révision ${r.revision} retenue le ${date}, maintenant ${e.actuelle}) : relisez-le à la révision actuelle.`;
  if (e.cas === "couches") return `Révision ${r.revision} retenue le ${date} : une couche n'est plus prête.`;
  return `À jour : révision ${r.revision} retenue le ${date}, ${pluriel(r.couches.length, "1 couche", "{0} couches")}.`;
}

/** Bornage d'un jeu retenu, dit à tout lecteur de l'étude (GEO-479) : jamais le nom ni le contour de la zone. */
export const texteBornageRetenu = (r: Pick<ContexteGeoDataStudio05, "bornage">): string | null =>
  r.bornage === "zone" ? "Ce jeu est borné par une zone de son auteur." : null;

/** Couches à demander pour passer à la révision actuelle : les couches retenues encore présentes et prêtes. */
export function couchesRevisionActuelle(r: ContexteGeoDataStudio05, e: EtatJeu): CoucheEtat[] {
  return e.couches.filter((k) => k.etat.etat === "prete" && r.couches.some((c) => c.coucheId === k.coucheId && c.versionId === k.versionId));
}
