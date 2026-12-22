import { FORMAT_K1, lireEnveloppeSite, pointGeographique, type EnveloppeSiteGeoData } from "@parcours/geodata-model";

// Défini une seule fois dans le modèle GeoData, commun au producteur (API) et au lecteur.
export { FORMAT_K1 };
export const UNITES_K1 = Object.freeze({ position: "deg", nord: "deg", dessin: "m", altitude: "m" } as const);

export interface RepereK1 {
  readonly crs: "EPSG:4326";
  readonly axes: "lon-lat";
  readonly origine: { readonly lon: number; readonly lat: number };
  /** Nord vrai horaire depuis +Y, comme l'Emplacement du dessin. */
  readonly nord: number;
  readonly zero: number | null;
  readonly systemeVertical: string | null;
  readonly unites: typeof UNITES_K1;
}

export interface VersionK1 {
  readonly versionId: string;
  readonly empreinteVersion: string;
}

/** Renvoi aux profils de C3. Une maille non couverte n'acquiert aucune cote. */
export interface TerrainK1 extends VersionK1 {
  readonly produit: "MNT" | "MNS";
  readonly systemeVertical: string;
  readonly profils: readonly (readonly {
    readonly lon: number; readonly lat: number; readonly couverte: boolean;
  }[])[];
}

export interface ContratK1 {
  readonly format: typeof FORMAT_K1;
  readonly site: EnveloppeSiteGeoData;
  readonly repere: RepereK1;
  readonly terrain: TerrainK1 | null;
  /** Indices dans site.sources, hors terrain, dans l'ordre de lecture. */
  readonly contexte: readonly number[];
}

/** État relu par le consommateur hors du document, après contrôle des droits courants. */
export interface PorteeK1 {
  readonly empreinteSite: string;
  readonly versionsAutorisees: readonly (VersionK1 & {
    readonly produit?: TerrainK1["produit"];
    readonly systemeVertical?: string;
  })[];
}

type ErreurK1 = "format-inconnu" | "site-invalide" | "repere-invalide" | "terrain-invalide"
  | "contexte-invalide" | "version-inaccessible" | "vertical-different";
export type LectureK1 = { readonly ok: true; readonly contrat: ContratK1 } | { readonly ok: false; readonly erreur: ErreurK1 };
const refus = (erreur: ErreurK1): LectureK1 => ({ ok: false, erreur });

function champs(v: unknown, cles: readonly string[]): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === cles.length
    && cles.every(cle => Object.hasOwn(v, cle));
}

const texte = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const coordonnees = (lon: unknown, lat: unknown) =>
  typeof lon === "number" && typeof lat === "number" && pointGeographique(lon, lat) !== null;

function repereValide(v: unknown, site: EnveloppeSiteGeoData): v is RepereK1 {
  if (!champs(v, ["crs", "axes", "origine", "nord", "zero", "systemeVertical", "unites"])) return false;
  const origine = v["origine"], unites = v["unites"], nord = v["nord"];
  const point = site.reference.entree.point;
  return v["crs"] === site.reference.entree.crs && v["axes"] === "lon-lat"
    && champs(origine, ["lon", "lat"]) && coordonnees(origine["lon"], origine["lat"])
    && (!point || (point.lon === origine["lon"] && point.lat === origine["lat"]))
    && typeof nord === "number" && nord >= 0 && nord < 360
    && (v["zero"] === null || Number.isFinite(v["zero"]) && texte(v["systemeVertical"]))
    && (v["systemeVertical"] === null || texte(v["systemeVertical"]))
    && champs(unites, Object.keys(UNITES_K1)) && Object.entries(UNITES_K1).every(([k, u]) => unites[k] === u);
}

function terrainValide(v: unknown): v is TerrainK1 {
  if (!champs(v, ["versionId", "empreinteVersion", "produit", "systemeVertical", "profils"])
    || !texte(v["versionId"]) || !texte(v["empreinteVersion"]) || !texte(v["systemeVertical"])
    || (v["produit"] !== "MNT" && v["produit"] !== "MNS")) return false;
  const lignes = v["profils"];
  if (!Array.isArray(lignes) || !lignes.length || !Array.isArray(lignes[0])) return false;
  const largeur = lignes[0].length;
  // Même plafond de chargement que C3. Les trous restent localisés dans la grille.
  if (!largeur || lignes.length * largeur > 40_000) return false;
  for (const ligne of lignes) {
    if (!Array.isArray(ligne) || ligne.length !== largeur) return false;
    for (const p of ligne) {
      if (!champs(p, ["lon", "lat", "couverte"]) || !coordonnees(p["lon"], p["lat"])
        || typeof p["couverte"] !== "boolean") return false;
    }
  }
  return true;
}

const memeVersion = (a: VersionK1, b: VersionK1) =>
  a.versionId === b.versionId && a.empreinteVersion === b.empreinteVersion;

export function contexteK1(site: EnveloppeSiteGeoData): number[] {
  return site.sources.flatMap((s, i) => s.rubrique === "terrain" ? [] : [i]);
}

/** Lecture seule, sans reprojection ni accès implicite à une version plus récente. */
export function lireContratK1(v: unknown, attendu: PorteeK1): LectureK1 {
  if (!champs(v, ["format", "site", "repere", "terrain", "contexte"]) || v["format"] !== FORMAT_K1)
    return refus("format-inconnu");
  const lecture = lireEnveloppeSite(v["site"]);
  if (!lecture.ok || lecture.enveloppe.empreinte !== attendu.empreinteSite) return refus("site-invalide");
  const site = lecture.enveloppe;
  const repere = v["repere"], lignes = v["contexte"], terrain = v["terrain"];
  if (!repereValide(repere, site)) return refus("repere-invalide");
  const contexte = contexteK1(site);
  if (!Array.isArray(lignes) || lignes.length !== contexte.length || contexte.some((n, i) => n !== lignes[i]))
    return refus("contexte-invalide");
  if (site.sources.some(s => !attendu.versionsAutorisees.some(a => memeVersion(a, s)))) return refus("version-inaccessible");
  if (terrain !== null) {
    if (!terrainValide(terrain)) return refus("terrain-invalide");
    const source = attendu.versionsAutorisees.find(a => memeVersion(a, terrain) && a.produit === terrain.produit);
    if (!source) return refus("version-inaccessible");
    if (repere.zero === null || terrain.systemeVertical !== repere.systemeVertical
      || source.systemeVertical !== repere.systemeVertical) return refus("vertical-different");
  }
  return { ok: true, contrat: structuredClone({ format: FORMAT_K1, site, repere, terrain, contexte }) };
}
