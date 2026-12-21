import {
  pointGeographique, validerGeometrieSite, type EmpriseVue, type OrigineSite, type PointGeographique,
} from "@parcours/geodata-model";
import { versDessin } from "@parcours/core-geometry";
import type { Emplacement } from "@parcours/sandbox-planche-model";
import { lireContratK1, type ContratK1, type LectureK1, type PorteeK1, type VersionK1 } from "./contrat-geodata-k1";

interface PointDessin {
  readonly x: number;
  readonly y: number;
}

/** La fiche ou la déclaration est fournie par l'hôte avec les coordonnées qu'elle atteste. */
interface FicheControleA10 extends VersionK1 {
  readonly fiche: string;
}

export type ProvenanceRepereA10 =
  | { readonly genre: "declaration"; readonly reference: string }
  | ({ readonly genre: "source" } & FicheControleA10);

/** Association version/fiche établie par l'hôte à partir de son catalogue courant. */
export interface PorteeRepereA10 extends PorteeK1 {
  readonly fichesControleAutorisees?: readonly FicheControleA10[];
}

export interface PointControleA10 {
  readonly id: string;
  readonly geographique: PointGeographique;
  readonly dessin: PointDessin;
  readonly provenance: ProvenanceRepereA10;
}

interface ParcelleA10 {
  readonly geometrie: unknown;
  readonly origine: OrigineSite;
  readonly provenance: ProvenanceRepereA10;
}

interface DomaineRepereA10 {
  readonly emprise: EmpriseVue;
  readonly provenance: ProvenanceRepereA10;
}

export interface DemandeRepereA10 {
  /** Emprise WGS 84 où l'hôte a qualifié le plan tangent pour ce site. */
  readonly domaineQualifie: DomaineRepereA10 | null;
  readonly parcelle?: ParcelleA10;
  readonly pointsControle?: readonly PointControleA10[];
}

type Evaluation<V, M extends string> =
  | { readonly etat: "evalue"; readonly valeur: V }
  | { readonly etat: "non-evalue"; readonly valeur: null; readonly motif: M };

type AnneauDessin = readonly PointDessin[];
type PolygoneDessin = readonly AnneauDessin[];

interface EcartControle {
  readonly id: string;
  readonly projete: PointDessin;
  /** Calculé moins déclaré, dans les axes du BIM, en mètres. */
  readonly ecart: PointDessin;
  readonly distance: number;
  readonly provenance: ProvenanceRepereA10;
}

type MotifCommun = "emprise-non-qualifiee" | "hors-emprise-qualifiee" | "provenance-non-qualifiee";
type MotifParcelle = MotifCommun | "parcelle-absente" | "contour-invalide";
type MotifControle = MotifCommun | "points-controle-absents" | "point-controle-invalide" | "points-controle-non-independants";
type MotifRelief = "terrain-absent" | "zero-non-declare" | "vertical-different" | "version-numerique-non-attestee";

export interface RepereA10 {
  readonly empreinteSite: string;
  readonly emplacement: Emplacement;
  readonly zero: number | null;
  readonly systemeVertical: string | null;
  readonly parcelle: Evaluation<{ readonly polygones: readonly PolygoneDessin[]; readonly provenance: ProvenanceRepereA10 }, MotifParcelle>;
  readonly controle: Evaluation<{ readonly points: readonly EcartControle[]; readonly ecartMax: number }, MotifControle>;
  /** Les profils K1 livrent la couverture. Le reçu numérique relève de GeoData. */
  readonly relief: { readonly etat: "non-evalue"; readonly valeur: null; readonly motif: MotifRelief };
}

type ResultatRepereA10 = Extract<LectureK1, { ok: false }> | { readonly ok: true; readonly valeur: RepereA10 };

const nonEvalue = <M extends string>(motif: M) => ({ etat: "non-evalue", valeur: null, motif }) as const;
const evalue = <V>(valeur: V) => ({ etat: "evalue", valeur }) as const;

const contient = ([ouest, sud, est, nord]: EmpriseVue, lon: number, lat: number): boolean =>
  lon >= ouest && lon <= est && lat >= sud && lat <= nord;

function empriseLocale(emprise: EmpriseVue | null, origine: ContratK1["repere"]["origine"]): EmpriseVue | null {
  if (!emprise || emprise.length !== 4 || Math.abs(origine.lat) === 90) return null;
  const [ouest, sud, est, nord] = emprise;
  return ouest < est && sud < nord && pointGeographique(ouest, sud) && pointGeographique(est, nord)
    && origine.lon - ouest < 180 && est - origine.lon < 180
    && contient(emprise, origine.lon, origine.lat) ? emprise : null;
}

type VerifierProvenance = (provenance: ProvenanceRepereA10) => boolean;

function provenanceQualifiee(provenance: ProvenanceRepereA10, site: ContratK1["site"], fiches: readonly FicheControleA10[]): boolean {
  if (provenance.genre === "declaration") return provenance.reference.trim().length > 0;
  if (!/^docs\/geodata\/sources\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.json$/i.test(provenance.fiche)) return false;
  if (!fiches.some((f) => f.fiche === provenance.fiche && f.versionId === provenance.versionId
    && f.empreinteVersion === provenance.empreinteVersion)) return false;
  return site.sources.some((s, i) => s.versionId === provenance.versionId
    && s.empreinteVersion === provenance.empreinteVersion && s.qualification === "qualifiee"
    && site.reference.lectures[i]?.provenance.droits?.calcul === "autorise");
}

function projeterParcelle(parcelle: ParcelleA10 | undefined, emprise: EmpriseVue | null, emplacement: Emplacement, verifier: VerifierProvenance): RepereA10["parcelle"] {
  if (!parcelle) return nonEvalue("parcelle-absente");
  if (!verifier(parcelle.provenance)) return nonEvalue("provenance-non-qualifiee");
  if (!emprise) return nonEvalue("emprise-non-qualifiee");
  const lecture = validerGeometrieSite(parcelle.geometrie, parcelle.origine);
  if (!lecture.ok || lecture.geometrie.type === "Point") return nonEvalue("contour-invalide");
  const g = lecture.geometrie;
  const polygones = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  if (polygones.some((p) => p.some((a) => a.some(([lon, lat]) => !contient(emprise, lon, lat))))) {
    return nonEvalue("hors-emprise-qualifiee");
  }
  return evalue({
    polygones: polygones.map((p) => p.map((a) => a.map(([lon, lat]) => versDessin(emplacement, lon, lat)))),
    provenance: { ...parcelle.provenance },
  });
}

function deuxDirections(points: readonly PointDessin[]): boolean {
  const premier = points.find((p) => p.x !== 0 || p.y !== 0);
  if (!premier) return false;
  const longueur = Math.hypot(premier.x, premier.y);
  return points.some((p) => {
    const l = Math.hypot(p.x, p.y);
    return l > 0 && (premier.x / longueur) * (p.y / l) !== (premier.y / longueur) * (p.x / l);
  });
}

function controler(points: readonly PointControleA10[], emprise: EmpriseVue | null, emplacement: Emplacement, verifier: VerifierProvenance): RepereA10["controle"] {
  if (points.length < 2) return nonEvalue("points-controle-absents");
  if (points.some((p) => !verifier(p.provenance))) return nonEvalue("provenance-non-qualifiee");
  if (!emprise) return nonEvalue("emprise-non-qualifiee");

  const ids = new Set<string>();
  const positions = new Set<string>();
  const ecarts: EcartControle[] = [];
  let ecartMax = 0;
  for (const p of points) {
    const { lon, lat, repere } = p.geographique;
    if (!p.id.trim() || repere !== "geographic" || !pointGeographique(lon, lat)
      || !Number.isFinite(p.dessin.x) || !Number.isFinite(p.dessin.y)) return nonEvalue("point-controle-invalide");
    if (!contient(emprise, lon, lat)) return nonEvalue("hors-emprise-qualifiee");
    const position = JSON.stringify([lon, lat]);
    if (ids.has(p.id) || positions.has(position)) return nonEvalue("points-controle-non-independants");
    ids.add(p.id);
    positions.add(position);
    const projete = versDessin(emplacement, lon, lat);
    const ecart = { x: projete.x - p.dessin.x, y: projete.y - p.dessin.y };
    const distance = Math.hypot(ecart.x, ecart.y);
    if (!Number.isFinite(distance)) return nonEvalue("point-controle-invalide");
    ecartMax = Math.max(ecartMax, distance);
    ecarts.push({ id: p.id, projete, ecart, distance, provenance: { ...p.provenance } });
  }
  if (!deuxDirections(points.map((p) => p.dessin)) || !deuxDirections(ecarts.map((p) => p.projete))) {
    return nonEvalue("points-controle-non-independants");
  }
  return evalue({ points: ecarts, ecartMax });
}

/** Positionnement en mètres du dessin. L'hôte fournit l'autorisation courante et le domaine qualifié. */
export function preparerRepereK1(brut: unknown, portee: PorteeRepereA10, demande: DemandeRepereA10): ResultatRepereA10 {
  const lecture = lireContratK1(brut, portee);
  const verticaleRefusee = !lecture.ok && lecture.erreur === "vertical-different";
  // Le lecteur a déjà qualifié le site, le repère horizontal et la version à ce stade.
  // Revalider la planimétrie séparément, sans conserver le terrain refusé.
  const plane = verticaleRefusee ? lireContratK1({ ...(brut as ContratK1), terrain: null }, portee) : lecture;
  if (!plane.ok) return plane;
  const { site, repere, terrain } = plane.contrat;
  const emplacement = { longitude: repere.origine.lon, latitude: repere.origine.lat, nord: repere.nord };
  const fiches = portee.fichesControleAutorisees ?? [];
  const verifier: VerifierProvenance = (p) => provenanceQualifiee(p, site, fiches);
  const domaine = demande.domaineQualifie;
  const emprise = domaine && verifier(domaine.provenance) ? empriseLocale(domaine.emprise, repere.origine) : null;
  const motifRelief = verticaleRefusee ? (repere.zero === null ? "zero-non-declare" : "vertical-different")
    : terrain ? "version-numerique-non-attestee" : "terrain-absent";
  return {
    ok: true,
    valeur: {
      empreinteSite: site.empreinte,
      emplacement,
      zero: repere.zero,
      systemeVertical: repere.systemeVertical,
      parcelle: projeterParcelle(demande.parcelle, emprise, emplacement, verifier),
      controle: controler(demande.pointsControle ?? [], emprise, emplacement, verifier),
      relief: nonEvalue(motifRelief),
    },
  };
}
