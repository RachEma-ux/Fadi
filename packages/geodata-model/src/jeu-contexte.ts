/**
 * T12-1 · Jeu de contexte (logique pure). Un jeu de contexte est préparé dans l'onglet Cartes de GeoData : un bornage
 * (carré centré sur l'emplacement du site ou sur la vue, ou contour d'une zone d'étude, GEO-479), des couches consultables, et pour chacune un plafond d'objets.
 * Studio 05 l'importe. L'administrateur GeoData crée des gabarits qui préremplissent un jeu.
 *
 * Règles tenues ici :
 * - les limites du serveur (côté et nombre d'objets d'une lecture par emprise, F09.9) ne sont jamais dépassées ; un
 *   gabarit ou un jeu peut seulement les abaisser ;
 * - une couche dont les objets disponibles dépassent son plafond n'est pas importable : aucun objet n'est retiré en
 *   silence ; trois gestes sont proposés (réduire le côté, filtrer par classe, relever le plafond sous la limite) ;
 * - un nombre d'objets inconnu est « non évalué », jamais zéro ;
 * - le centre d'un jeu posé sur un site privé n'est rendu qu'au compte propriétaire.
 *
 * Aucune donnée ici : gabarits, jeux et comptes vivent en base et passent par l'API (T12-2).
 */
import { z } from "zod";
import { BORNES_FILTRE_CLASSE } from "./filtre-classe.js";
import { MAILLES_MAX_EMPRISE_OSM } from "./osm-emprise.js";

// ——— Limites et choix ———

/**
 * Limites du serveur pour une lecture d'objets par emprise (F09.9) : côté maximal de l'emprise, en degrés sur chaque axe,
 * et nombre maximal d'objets rendus. **Source unique** : la route `objets-emprise` de l'API les lit ici. Tenue de la
 * lecture, pas une règle métier ; gardées jusqu'à une mesure (choix 2 de T12).
 */
export const LIMITES_LECTURE_EMPRISE = Object.freeze({ coteMaxDegres: 0.02, objetsMax: 5000 });

/**
 * Gabarit facultatif : un jeu libre est permis (choix 5 de T12). Les neuf choix de T12 ont été adoptés provisoirement
 * par le coordinateur le 22.12.2026, sous délégation de Roch, qui peut les changer :
 * `docs/workstreams/geodata/T12-DECISION-CHOIX.md`. Seuls ceux que le code lit sont ici.
 */
export const GABARIT_OBLIGATOIRE = false;

/**
 * Jeux de contexte au plus par espace personnel (choix provisoire, T12-DECISION-CHOIX) : borne la liste rendue et la
 * création ; au-delà, l'utilisateur supprime un jeu avant d'en créer un autre.
 */
export const JEUX_CONTEXTE_MAX_PAR_ESPACE = 200;

/** Marge d'arrondi sur la limite de côté (1e-6°, environ 0,1 m), lue aussi par la lecture par emprise. */
export const MARGE_DEGRES_CONTEXTE = 1e-6;
/** Mètres par degré de latitude (sphère de rayon moyen 6 371 008,8 m), pour un bornage indicatif en WGS 84. */
export const METRES_PAR_DEGRE = (Math.PI * 6_371_008.8) / 180;

// ——— Bornage ———

/** Emprise [ouest, sud, est, nord] en WGS 84 (repère `geographic`, degrés), comme `bbox` de la lecture par emprise. */
export type EmpriseContexte = readonly [number, number, number, number];

/** Valeurs d'un jeu neuf sans gabarit (T12-3) : lues par l'écran, jamais recopiées. */
export const JEU_CONTEXTE_PAR_DEFAUT = { nom: "Jeu de contexte", coteM: 1000 } as const;
/** Centre du bornage : WGS 84, repère tagué `geographic` (jamais cadastral ni local), longitude puis latitude en degrés. */
export interface CentreContexte { readonly repere: "geographic"; readonly longitude: number; readonly latitude: number }
/** « zone » (GEO-479) : le jeu est borné par le contour d'une zone d'étude du compte, copié à l'enregistrement. */
export const ORIGINES_CENTRE = ["site", "vue", "zone"] as const;
export type OrigineCentre = (typeof ORIGINES_CENTRE)[number];

export type MotifBornage = "centre-invalide" | "traverse-antimeridien" | "cote-invalide" | "cote-au-dela-du-gabarit" | "cote-au-dela-de-la-limite"
  | "zone-absente" | "zone-au-dela-du-gabarit" | "zone-au-dela-de-la-limite";

/**
 * Emprise [ouest, sud, est, nord] d'un carré de `coteM` mètres centré sur `centre`, et sa validité contre la limite du
 * serveur (côté en degrés sur les deux axes) et le côté maximal du gabarit. Rien n'est réduit ni recadré : un côté trop
 * grand est refusé avec son motif.
 */
export function bornageCarre(centre: CentreContexte, coteM: number, coteMaxGabaritM: number | null = null):
  { readonly ok: true; readonly emprise: EmpriseContexte } | { readonly ok: false; readonly motif: MotifBornage } {
  const { longitude: x, latitude: y } = centre;
  if (centre.repere !== "geographic" || !Number.isFinite(x) || !Number.isFinite(y) || x < -180 || x > 180 || y < -85 || y > 85) return { ok: false, motif: "centre-invalide" };
  if (!Number.isFinite(coteM) || coteM <= 0) return { ok: false, motif: "cote-invalide" };
  if (coteMaxGabaritM !== null && coteM > coteMaxGabaritM) return { ok: false, motif: "cote-au-dela-du-gabarit" };
  const dLat = coteM / METRES_PAR_DEGRE;
  const dLon = dLat / Math.cos((y * Math.PI) / 180);
  const limite = LIMITES_LECTURE_EMPRISE.coteMaxDegres + MARGE_DEGRES_CONTEXTE;
  if (dLat > limite || dLon > limite) return { ok: false, motif: "cote-au-dela-de-la-limite" };
  const arrondi = (v: number) => Math.round(v * 1e7) / 1e7;
  const emprise: EmpriseContexte = [arrondi(x - dLon / 2), arrondi(y - dLat / 2), arrondi(x + dLon / 2), arrondi(y + dLat / 2)];
  if (emprise[0] < -180 || emprise[2] > 180) return { ok: false, motif: "traverse-antimeridien" };
  return { ok: true, emprise };
}

/** Rectangle qui entoure une zone, mesuré : largeur est-ouest à la latitude de son milieu, hauteur nord-sud, en mètres. */
export interface MesureZone { readonly centre: CentreContexte; readonly largeurM: number; readonly hauteurM: number; readonly coteM: number }

/** Mesure du rectangle [ouest, sud, est, nord] d'une zone ; `null` s'il n'est pas une emprise WGS 84. */
export function mesurerZone(emprise: EmpriseContexte): MesureZone | null {
  const [o, s, e, n] = emprise;
  if (![o, s, e, n].every(Number.isFinite) || o < -180 || e > 180 || s < -85 || n > 85 || !(o < e && s < n)) return null;
  const latitude = (s + n) / 2;
  const hauteurM = (n - s) * METRES_PAR_DEGRE;
  const largeurM = (e - o) * METRES_PAR_DEGRE * Math.cos((latitude * Math.PI) / 180);
  return { centre: { repere: "geographic", longitude: (o + e) / 2, latitude }, largeurM, hauteurM, coteM: Math.max(largeurM, hauteurM) };
}

/** Emprise d'une géométrie GeoJSON surfacique (Polygon, MultiPolygon), sinon `null`. */
export function empriseDeZone(geometrie: { readonly type: string; readonly coordinates: unknown } | null | undefined): EmpriseContexte | null {
  if (geometrie?.type !== "Polygon" && geometrie?.type !== "MultiPolygon") return null;
  let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const polygones = (geometrie.type === "Polygon" ? [geometrie.coordinates] : geometrie.coordinates) as readonly (readonly (readonly (readonly number[])[])[])[];
  for (const anneaux of polygones) for (const [x, y] of anneaux[0] ?? []) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    o = Math.min(o, x!); s = Math.min(s, y!); e = Math.max(e, x!); n = Math.max(n, y!);
  }
  return o < e && s < n ? [o, s, e, n] : null;
}

/**
 * Bornage par une zone (GEO-479) : le rectangle qui l'entoure, contrôlé contre la même limite du serveur que le carré et
 * contre le côté maximal du gabarit. Rien n'est réduit : une zone trop grande est refusée. Le tri exact des objets
 * (contour et trous) est fait par le serveur, sur le contour copié dans le jeu.
 */
export function bornageZone(emprise: EmpriseContexte | null, coteMaxGabaritM: number | null = null):
  { readonly ok: true; readonly emprise: EmpriseContexte; readonly mesure: MesureZone } | { readonly ok: false; readonly motif: MotifBornage; readonly mesure: MesureZone | null } {
  const mesure = emprise ? mesurerZone(emprise) : null;
  if (!emprise || !mesure) return { ok: false, motif: "zone-absente", mesure: null };
  if (coteMaxGabaritM !== null && mesure.coteM > coteMaxGabaritM) return { ok: false, motif: "zone-au-dela-du-gabarit", mesure };
  const limite = LIMITES_LECTURE_EMPRISE.coteMaxDegres + MARGE_DEGRES_CONTEXTE;
  if (emprise[2] - emprise[0] > limite || emprise[3] - emprise[1] > limite) return { ok: false, motif: "zone-au-dela-de-la-limite", mesure };
  return { ok: true, emprise, mesure };
}

/** Plus grand côté (m) permis par la limite du serveur à cette latitude (l'axe est-ouest est le plus contraint). */
export function coteMaxAuCentre(latitude: number): number | null {
  if (!Number.isFinite(latitude) || latitude < -85 || latitude > 85) return null;
  return Math.floor(LIMITES_LECTURE_EMPRISE.coteMaxDegres * METRES_PAR_DEGRE * Math.cos((latitude * Math.PI) / 180));
}

// ——— Gabarits ———

export const GEOMETRIES_CONTEXTE = ["ligne", "polygone", "point"] as const;
export type GeometrieContexte = (typeof GEOMETRIES_CONTEXTE)[number];

const nom = z.string().trim().min(1).max(120);
const plafond = z.number().int().positive();
const critere = z.strictObject({
  /** Propriété que la couche doit exposer (`highway`, `building`…) : la couche n'est jamais choisie par son nom. */
  propriete: z.string().trim().min(1).max(64),
  geometrie: z.enum(GEOMETRIES_CONTEXTE),
  plafond,
});

export const schemaGabaritContexte = z.strictObject({
  nom,
  description: z.string().max(2000).default(""),
  couches: z.array(critere).min(1).max(20),
  coteDefautM: z.number().positive(),
  coteMaxM: z.number().positive(),
});
export type GabaritContexteSaisi = z.input<typeof schemaGabaritContexte>;
export type GabaritContexte = z.output<typeof schemaGabaritContexte> & {
  readonly id: string; readonly etat: "actif" | "archive"; readonly revision: number;
};

export type MotifGabarit = "saisie-invalide" | "plafond-au-dela-de-la-limite" | "cote-defaut-au-dela-du-maximum" | "cote-au-dela-de-la-limite"
  | "critere-en-double";

/**
 * Valide la saisie d'un gabarit. Le côté maximal est contrôlé contre la limite du serveur sur l'axe nord-sud (le seul
 * qui ne dépend pas de la latitude) ; l'axe est-ouest l'est à la pose du jeu, au centre réel (`bornageCarre`).
 */
export function validerGabarit(x: unknown):
  { readonly ok: true; readonly gabarit: z.output<typeof schemaGabaritContexte> } | { readonly ok: false; readonly motifs: readonly MotifGabarit[] } {
  const lu = schemaGabaritContexte.safeParse(x);
  if (!lu.success) return { ok: false, motifs: ["saisie-invalide"] };
  const g = lu.data;
  const motifs: MotifGabarit[] = [];
  if (g.couches.some((c) => c.plafond > LIMITES_LECTURE_EMPRISE.objetsMax)) motifs.push("plafond-au-dela-de-la-limite");
  if (g.coteDefautM > g.coteMaxM) motifs.push("cote-defaut-au-dela-du-maximum");
  if (g.coteMaxM / METRES_PAR_DEGRE > LIMITES_LECTURE_EMPRISE.coteMaxDegres + MARGE_DEGRES_CONTEXTE) motifs.push("cote-au-dela-de-la-limite");
  const cles = g.couches.map((c) => `${c.propriete}|${c.geometrie}`);
  if (new Set(cles).size !== cles.length) motifs.push("critere-en-double");
  return motifs.length ? { ok: false, motifs } : { ok: true, gabarit: g };
}

/** Gabarits proposés à l'utilisateur : les actifs seulement ; un gabarit archivé reste lisible dans les jeux existants. */
export const gabaritsProposes = (gabarits: readonly GabaritContexte[]): GabaritContexte[] => gabarits.filter((g) => g.etat === "actif");

// ——— Couches candidates (entrées du catalogue) ———

export interface CoucheCandidate {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string;
  readonly geometrie: GeometrieContexte;
  readonly attribution: string | null;
}

const objet = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * Une entrée du catalogue (forme `/catalogue`) peut-elle entrer dans un jeu ? Vectorielle, de géométrie connue, version
 * qualifiée, droits `consultation` et `export` autorisés (les objets sortent de GeoData), propriétés exposées lues.
 * Rien n'est supposé : une entrée incomplète n'est pas candidate.
 */
/** Candidate du catalogue, avec les propriétés exposées et le libellé de sa version (fiche ; `null` s'il manque). */
export function coucheCandidate(entree: unknown): (CoucheCandidate & { readonly proprietes: readonly string[]; readonly versionLibelle: string | null }) | null {
  const r = objet(entree), v = objet(r["version"]), droits = objet(v["droits"]);
  const id = texte(r["id"]), versionId = texte(v["id"]);
  const geometrie = r["typeGeometrie"];
  if (!id || !versionId || !(GEOMETRIES_CONTEXTE as readonly unknown[]).includes(geometrie)) return null;
  if (r["raster"] !== null && r["raster"] !== undefined) return null;
  if (objet(v["qualification"])["etat"] !== "qualifiee") return null;
  if (droits["consultation"] !== "autorise" || droits["export"] !== "autorise") return null;
  const proprietes = Array.isArray(r["proprietesExposees"]) ? r["proprietesExposees"].filter((p): p is string => typeof p === "string") : [];
  return { coucheId: id, versionId, titre: texte(r["titre"]) ?? id, geometrie: geometrie as GeometrieContexte, attribution: texte(v["attribution"]), proprietes, versionLibelle: texte(v["libelle"]) };
}

// ——— Jeux ———

export const schemaCoucheJeu = z.strictObject({
  coucheId: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  versionId: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  plafond,
  /**
   * Filtre par classe : seuls les objets dont la propriété exposée `propriete` vaut l'une des `valeurs` (par exemple
   * `highway` : `primary`, `secondary`) ; `null` = tous. Le serveur refuse une propriété que la couche n'expose pas.
   */
  filtre: z.strictObject({
    propriete: z.string().trim().min(1).max(BORNES_FILTRE_CLASSE.longueurMax),
    valeurs: z.array(z.string().trim().min(1).max(BORNES_FILTRE_CLASSE.longueurMax)).min(1).max(BORNES_FILTRE_CLASSE.valeursMax),
  }).nullable().default(null),
});
export const schemaJeuContexte = z.strictObject({
  nom,
  gabaritId: z.string().min(1).max(64).nullable(),
  centre: z.strictObject({ repere: z.literal("geographic"), longitude: z.number(), latitude: z.number() }),
  origineCentre: z.enum(ORIGINES_CENTRE),
  coteM: z.number().positive(),
  /**
   * Zone d'étude qui borne le jeu (origine « zone » seulement). `null` avec cette origine : la zone a été supprimée, le
   * contour copié reste. Le contour n'est jamais pris de l'écran : le serveur le copie de la zone du compte.
   */
  zoneId: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/).nullable().default(null),
  couches: z.array(schemaCoucheJeu).max(20),
});
export type CoucheJeu = z.output<typeof schemaCoucheJeu>;
export type JeuContexte = z.output<typeof schemaJeuContexte>;

export type MotifJeu = "saisie-invalide" | "gabarit-requis" | "gabarit-introuvable" | "gabarit-archive" | "couche-en-double" | "plafond-au-dela-de-la-limite" | MotifBornage;

/**
 * Valide un jeu saisi, avec son gabarit s'il en a un. Le gabarit borne le côté (son côté maximal) ; le plafond d'une
 * couche reste libre sous la limite du serveur. Un gabarit archivé ne peut plus préparer un nouveau jeu. Un jeu borné par
 * une zone est jugé sur `empriseZone`, l'emprise du contour que l'appelant a lu ; son centre et son côté saisis ne comptent pas.
 */
export function validerJeu(x: unknown, gabarit: GabaritContexte | null, nouveau = true, empriseZone: EmpriseContexte | null = null):
  { readonly ok: true; readonly jeu: JeuContexte; readonly emprise: EmpriseContexte } | { readonly ok: false; readonly motifs: readonly MotifJeu[] } {
  const lu = schemaJeuContexte.safeParse(x);
  if (!lu.success) return { ok: false, motifs: ["saisie-invalide"] };
  const jeu = lu.data;
  const motifs: MotifJeu[] = [];
  if (GABARIT_OBLIGATOIRE && jeu.gabaritId === null) motifs.push("gabarit-requis");
  // Le gabarit fourni doit être celui que le jeu désigne, et seulement lui.
  const gabaritDuJeu = gabarit !== null && jeu.gabaritId !== null && gabarit.id === jeu.gabaritId;
  if ((jeu.gabaritId !== null || gabarit !== null) && !gabaritDuJeu) motifs.push("gabarit-introuvable");
  if (gabaritDuJeu && nouveau && gabarit.etat === "archive") motifs.push("gabarit-archive");
  const cles = jeu.couches.map((c) => c.coucheId);
  if (new Set(cles).size !== cles.length) motifs.push("couche-en-double");
  if (jeu.couches.some((c) => c.plafond > LIMITES_LECTURE_EMPRISE.objetsMax)) motifs.push("plafond-au-dela-de-la-limite");
  const coteMax = gabaritDuJeu ? gabarit.coteMaxM : null;
  const b = jeu.origineCentre === "zone" ? bornageZone(empriseZone, coteMax) : bornageCarre(jeu.centre, jeu.coteM, coteMax);
  if (!b.ok) motifs.push(b.motif);
  return motifs.length || !b.ok ? { ok: false, motifs } : { ok: true, jeu, emprise: b.emprise };
}

/**
 * Préremplit un jeu depuis un gabarit : côté par défaut, et pour chaque critère toutes les couches candidates qui
 * exposent la propriété avec la bonne géométrie (aucune n'est choisie par son nom). Un critère sans candidate est rendu
 * dans `critereSansCouche`, pour que l'interface le dise.
 */
export function preremplirJeu(gabarit: GabaritContexte, entrees: readonly unknown[], centre: CentreContexte, origineCentre: OrigineCentre):
  { readonly jeu: JeuContexte; readonly critereSansCouche: readonly string[] } {
  const candidates = entrees.map(coucheCandidate).filter((c): c is NonNullable<typeof c> => c !== null);
  const couches: CoucheJeu[] = [];
  const critereSansCouche: string[] = [];
  for (const c of gabarit.couches) {
    const trouvees = candidates.filter((k) => k.geometrie === c.geometrie && k.proprietes.includes(c.propriete));
    if (!trouvees.length) critereSansCouche.push(`${c.propriete}|${c.geometrie}`);
    for (const k of trouvees) {
      if (!couches.some((x) => x.coucheId === k.coucheId)) couches.push({ coucheId: k.coucheId, versionId: k.versionId, plafond: c.plafond, filtre: null });
    }
  }
  return { jeu: { nom: gabarit.nom, gabaritId: gabarit.id, centre, origineCentre, coteM: gabarit.coteDefautM, zoneId: null, couches }, critereSansCouche };
}

// ——— État d'une couche dans le bornage ———

/**
 * Compte rendu par l'API (T12-2) : il s'arrête à la limite plus un (`auDela`), sans rendre d'objet. `non-evalue` porte
 * son motif (maille OSM non lue, droit inconnu, compte non demandé…).
 */
export type CompteObjets =
  | { readonly etat: "compte"; readonly nombre: number; readonly auDela: boolean }
  /**
   * `zones` : emprises des mailles OpenStreetMap du bornage encore à lire (motif `maille-non-lue`), si connues — l'écran
   * dit leur nombre et les hachure sur la carte ; elles ne disent rien de plus que le bornage, déjà connu de l'écran.
   */
  | { readonly etat: "non-evalue"; readonly motif: string; readonly zones?: readonly EmpriseContexte[] };

/** Lit un compte reçu ; toute forme inattendue est « non évalué », jamais zéro. */
export function lireCompteObjets(x: unknown): CompteObjets {
  const r = objet(x);
  if (r["etat"] === "compte" && typeof r["nombre"] === "number" && Number.isSafeInteger(r["nombre"]) && r["nombre"] >= 0 && typeof r["auDela"] === "boolean") {
    return { etat: "compte", nombre: r["nombre"], auDela: r["auDela"] };
  }
  const motif = texte(r["motif"]) ?? "compte-illisible";
  const zones = Array.isArray(r["zones"]) && r["zones"].length >= 1 && r["zones"].length <= MAILLES_MAX_EMPRISE_OSM
    && r["zones"].every((z) => Array.isArray(z) && z.length === 4 && z.every((v) => typeof v === "number" && Number.isFinite(v)))
    ? (r["zones"] as EmpriseContexte[]) : null;
  return zones ? { etat: "non-evalue", motif, zones } : { etat: "non-evalue", motif };
}

export const GESTES_DEPASSEMENT = ["reduire-cote", "filtrer-classe", "relever-plafond"] as const;
export type GesteDepassement = (typeof GESTES_DEPASSEMENT)[number];

export type EtatCoucheJeu =
  | { readonly etat: "prete"; readonly disponibles: number; readonly retenus: number; readonly plafond: number }
  | { readonly etat: "depassement"; readonly disponibles: number | null; readonly retenus: 0; readonly plafond: number; readonly gestes: readonly GesteDepassement[] }
  | { readonly etat: "non-evaluee"; readonly disponibles: null; readonly retenus: null; readonly plafond: number; readonly motif: string; readonly zones?: readonly EmpriseContexte[] };

/**
 * État d'une couche : prête si ses objets disponibles tiennent sous son plafond (tous retenus) ; en dépassement sinon
 * (aucun retenu, gestes proposés ; « relever le plafond » seulement s'il reste sous la limite du serveur) ; non évaluée si
 * le compte est inconnu. Un compte arrêté à la limite (`auDela`) n'a pas de nombre exact : `disponibles` est `null`.
 */
export function etatCoucheJeu(couche: Pick<CoucheJeu, "plafond">, compte: CompteObjets): EtatCoucheJeu {
  const { plafond } = couche;
  if (compte.etat === "non-evalue") {
    const e = { etat: "non-evaluee", disponibles: null, retenus: null, plafond, motif: compte.motif } as const;
    return compte.zones === undefined ? e : { ...e, zones: compte.zones };
  }
  if (!compte.auDela && compte.nombre <= plafond) return { etat: "prete", disponibles: compte.nombre, retenus: compte.nombre, plafond };
  const gestes: GesteDepassement[] = ["reduire-cote", "filtrer-classe"];
  if (plafond < LIMITES_LECTURE_EMPRISE.objetsMax && (compte.auDela ? false : compte.nombre <= LIMITES_LECTURE_EMPRISE.objetsMax)) gestes.push("relever-plafond");
  return { etat: "depassement", disponibles: compte.auDela ? null : compte.nombre, retenus: 0, plafond, gestes };
}

/** Résumé d'une ligne d'un jeu : couches prêtes, en dépassement, non évaluées. */
export function resumeJeu(etats: readonly EtatCoucheJeu[]): { readonly pretes: number; readonly depassement: number; readonly nonEvaluees: number } {
  return {
    pretes: etats.filter((e) => e.etat === "prete").length,
    depassement: etats.filter((e) => e.etat === "depassement").length,
    nonEvaluees: etats.filter((e) => e.etat === "non-evaluee").length,
  };
}

/**
 * Couches importables à l'instant de l'import : seules les prêtes, recomptées par l'appelant juste avant et associées
 * par identifiant de couche. Une couche passée en dépassement ou devenue non évaluée n'est pas importée (jamais d'import
 * partiel). Une couche sans état, ou un état sans couche, est rendu dans `ecarts` : rien n'est apparié par position.
 */
export function couchesImportables<T extends { readonly coucheId: string }>(couches: readonly T[], etats: ReadonlyMap<string, EtatCoucheJeu>):
  { readonly importables: T[]; readonly ecarts: { readonly sansEtat: string[]; readonly sansCouche: string[] } } {
  const ids = new Set(couches.map((c) => c.coucheId));
  return {
    importables: couches.filter((c) => etats.get(c.coucheId)?.etat === "prete"),
    ecarts: { sansEtat: couches.filter((c) => !etats.has(c.coucheId)).map((c) => c.coucheId), sansCouche: [...etats.keys()].filter((id) => !ids.has(id)) },
  };
}

// ——— Site privé ———

/**
 * Centre d'un jeu tel que rendu à un compte : un jeu posé sur un site privé ne rend son centre qu'à son propriétaire.
 * Le site privé n'est jamais désactivé par un jeu.
 */
export function centreRendu(jeu: Pick<JeuContexte, "centre">, surSitePrive: boolean, estProprietaire: boolean): CentreContexte | null {
  return surSitePrive && !estProprietaire ? null : jeu.centre;
}

// ——— Rôle d'une couche pour la Planche (T12-6) ———

export const ROLES_CONTEXTE = ["voirie", "bati"] as const;
export type RoleContexte = (typeof ROLES_CONTEXTE)[number];

/** Rôle d'une couche d'un jeu : déclaré par la couche (ou sa fiche), sinon `null` ; rôles que sa géométrie permet. */
export interface RoleCoucheContexte {
  readonly declare: RoleContexte | null;
  readonly compatibles: readonly RoleContexte[];
}

/** Balise par laquelle une couche se déclare voirie ou bâti (celle des couches OSM à l'emprise et de F09.9). */
const BALISE_ROLE: Readonly<Record<RoleContexte, string>> = Object.freeze({ voirie: "highway", bati: "building" });
const GEOMETRIE_ROLE: Readonly<Record<RoleContexte, GeometrieContexte>> = Object.freeze({ voirie: "ligne", bati: "polygone" });

/**
 * Rôle d'une couche lue par la Planche. La géométrie limite les rôles possibles (ligne : voirie, polygone : bâti, point :
 * aucun), elle ne les décide pas. Le rôle déclaré vient de la couche : balise `highway` ou `building` exposée par une
 * version qualifiée (la déclaration des couches OSM à l'emprise est la même) ; sans déclaration, `declare` est `null` et
 * l'utilisateur choisit parmi les rôles compatibles. Pur, testé.
 */
export function roleCoucheContexte(c: { readonly typeGeometrie: unknown; readonly proprietesExposees: readonly unknown[]; readonly qualifiee: boolean }): RoleCoucheContexte {
  const compatibles = ROLES_CONTEXTE.filter((r) => GEOMETRIE_ROLE[r] === c.typeGeometrie);
  const declares = compatibles.filter((r) => c.qualifiee && c.proprietesExposees.includes(BALISE_ROLE[r]));
  return { declare: declares.length === 1 ? declares[0]! : null, compatibles };
}
