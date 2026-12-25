import { canonique, validerComposition, type Composition, type CoucheComposee } from "./composition.js";
import {
  rouvrirDiagramme, type ContexteDiagramme, type DefinitionDiagramme, type ResultatAnalytiqueDiagramme, type SourceDiagramme,
} from "./contrats-diagramme.js";
import { cleObjetDiagramme } from "./presentation-diagramme.js";
import { lireTimeline } from "./timeline-diagramme.js";
import type { VueDiagramme } from "./vue-diagramme.js";

type Version = DefinitionDiagramme["gabarit"];
type RepereMetrique = Extract<SourceDiagramme["spatial"]["repereLocal"], { unite: "m" }>;
type ReferenceArtefact = Pick<ResultatAnalytiqueDiagramme, "id" | "version" | "empreinte">;

type Elevation =
  | { readonly mode: "planimetrique" }
  | { readonly mode: "vertical"; readonly reference: Version };

export interface ObjetGeometriqueDiagramme {
  readonly id: string;
  readonly couleur: string;
  /** Couples XY en planimétrie, triplets XYZ avec un référentiel vertical. */
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
  /** Voie, cours d'eau ou autre ligne : couples de sommets reliés ; `triangles` est alors vide. */
  readonly segments?: readonly number[];
}

/** Géométrie déjà résolue dans le repère local par l'hôte de la lecture.
 * Cette valeur de travail ne fait partie ni de la définition ni des données enregistrées. */
export interface GeometrieCoucheDiagramme {
  readonly coucheId: string;
  readonly versionId: string;
  readonly empreinteSource: string;
  readonly repere: RepereMetrique;
  readonly elevation: Elevation;
  readonly artefact?: { readonly resultat: ReferenceArtefact; readonly contenu: ReferenceArtefact };
  /** Résultat L02 dont le WKB local a été relu et vérifié par le serveur. */
  readonly resultatLocal?: ReferenceArtefact;
  readonly objets: readonly ObjetGeometriqueDiagramme[];
}

export interface LectureGeometrieDiagramme {
  readonly referenceVerdict: string;
  /** Centre de la projection locale (longitude, latitude), pour poser les repères de la composition courante. */
  readonly centre?: readonly [number, number];
  readonly couches: readonly GeometrieCoucheDiagramme[];
}

/** Entrée de l'aperçu présentée par l'hôte de la réouverture. */
export interface LectureAxonometrie {
  readonly definition: unknown;
  readonly contexte: ContexteDiagramme;
  readonly geometries: LectureGeometrieDiagramme | null;
}

export interface RefusGeometrieDiagramme { readonly coucheId: string | null; readonly titre: string; readonly motif: string }

/** Réponse du serveur après vérification de la révision et de ses sources. */
export type LectureAxonometrieTransmise =
  | { readonly etat: "indisponible"; readonly refus: readonly RefusGeometrieDiagramme[] }
  | {
    readonly etat: "disponible";
    readonly definition: DefinitionDiagramme;
    readonly contexte: Omit<ContexteDiagramme, "empreinteEntrees">;
    readonly empreinteEntrees: string;
    readonly geometries: LectureGeometrieDiagramme;
  };

export interface ObjetAxonometrie {
  readonly objetId: string;
  readonly coucheId: string;
  readonly versionId: string;
  readonly sourceObjetId: string;
  readonly positions: Float64Array;
  readonly indices: Uint32Array;
  /** Couples de sommets d'une ligne ; `indices` est alors vide. Aucune largeur n'est déduite. */
  readonly segments?: Uint32Array;
  readonly couleur: string;
  readonly opacite: number;
}

export interface CalqueAxonometrie {
  readonly coucheId: string;
  /** Ordre déclaré de la composition, utilisé pour l’espacement de présentation. */
  readonly rang: number;
  /** Priorité locale aux calques visibles, utilisée par le rendu et la sélection. */
  readonly rangVisible: number;
  readonly elevation: Elevation;
  readonly objets: readonly ObjetAxonometrie[];
}

export type RefusAxonometrie = "definition-invalide" | "lecture-indisponible" | "preuve-incoherente"
  | "geometrie-indisponible" | "surface-absente" | "repere-incompatible";

export type VueAxonometrie =
  | { readonly etat: "indisponible"; readonly motif: RefusAxonometrie; readonly actualisationVolontaire: boolean }
  | { readonly etat: "disponible"; readonly calques: readonly CalqueAxonometrie[]; readonly repere: RepereMetrique;
      readonly referenceVerdict: string; readonly diagrammeId: string; readonly revision: number;
      readonly espacementM: number;
      /** Point de vue enregistré avec cette révision. */
      readonly vue?: VueDiagramme;
      readonly narration?: {
        timeline: Extract<ReturnType<typeof lireTimeline>, {etat:"presente"}>;
        poses: NonNullable<DefinitionDiagramme["presentation"]["timeline"]>;
      } };

const refuser = (motif: RefusAxonometrie, actualisationVolontaire = false): VueAxonometrie =>
  ({ etat: "indisponible", motif, actualisationVolontaire });

const memeVersion = (a: Version, b: Version) => a.id === b.id && a.version === b.version;
const memeRepere = (a: RepereMetrique, b: RepereMetrique) =>
  a.id === b.id && a.unite === b.unite && b.origine?.length === 3 && b.axes?.length === 3
  && a.origine.every((v, i) => v === b.origine[i])
  && a.axes.every((v, i) => v === b.axes[i]);

function geometrieAutorisee(d: DefinitionDiagramme, couche: GeometrieCoucheDiagramme): boolean {
  if (couche.resultatLocal) {
    const ref = couche.resultatLocal;
    const seul = d.resultats[0];
    const methode = d.demande.methode;
    return !couche.artefact && d.decoupage.mode === "zone" && d.decoupage.unite === "m" &&
      methode.id === "gde-intersection-laea" && methode.version === "2" &&
      couche.elevation.mode === "planimetrique" &&
      d.resultats.length === 1 && !!seul && seul.artefacts.length === 0 && memeVersion(seul, ref) && seul.empreinte === ref.empreinte;
  }
  if (!couche.artefact) return d.decoupage.mode === "aucun";
  const { resultat, contenu } = couche.artefact;
  // G5-004 : une réponse ancienne peut porter un artefact vide ; elle est refusée, elle ne lève pas d'erreur.
  if (!resultat || !contenu) return false;
  return d.resultats.some(r => memeVersion(r, resultat) && r.empreinte === resultat.empreinte
    && r.artefacts.some(a => memeVersion(a, contenu) && a.empreinte === contenu.empreinte));
}

function axesAdmis(repere: RepereMetrique, resultatLocal: ReferenceArtefact | undefined) {
  if (resultatLocal) return repere.id === "laea-zone" && repere.transformation.id === "laea-wgs84-zone" &&
    repere.transformation.version === "1" && canonique(repere.axes) === canonique(["E", "N", "Z"]);
  return canonique(repere.axes) === canonique(["est", "nord", "haut"]);
}

function maillage(objet: ObjetGeometriqueDiagramme, couche: GeometrieCoucheDiagramme, style: CoucheComposee): ObjetAxonometrie | "surface-absente" | null {
  const { id, positions, triangles, segments } = objet;
  const taille = segments ? 2 : 3;
  const primitives = segments ?? triangles;
  const couleur = style.style.mode === "simple" ? style.style.couleur : objet.couleur;
  const dimensions = couche.elevation.mode === "vertical" ? 3 : 2;
  const sommets = positions.length / dimensions;
  if (sommets < taille || !Number.isInteger(sommets) || primitives.length < taille || primitives.length % taille !== 0
    || (segments && triangles.length)
    || !/^#[0-9a-f]{6}$/i.test(couleur)) return null;
  const xyz = new Float64Array(sommets * 3);
  for (let i = 0; i < sommets; i++) {
    const x = positions[i * dimensions]!, y = positions[i * dimensions + 1]!;
    // Origine de présentation d'un calque planimétrique, jamais une altitude.
    const z = dimensions === 3 ? positions[i * dimensions + 2]! : 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    xyz[i * 3] = x;
    xyz[i * 3 + 1] = y;
    xyz[i * 3 + 2] = z;
  }
  for (const i of primitives) if (!Number.isInteger(i) || i < 0 || i >= sommets) return null;
  // Reconstituer uniquement les faces surfaciques et les segments de longueur non nulle. La boîte Three et
  // l'origine locale ne doivent jamais inclure les sommets orphelins.
  const remap = new Map<number, number>();
  const points: number[] = [], indices: number[] = [];
  const garder = (...sommetsGardes: number[]) => {
    for (const i of sommetsGardes) {
      if (!remap.has(i)) {
        remap.set(i, points.length / 3);
        points.push(xyz[i]!, xyz[i + 1]!, xyz[i + 2]!);
      }
      indices.push(remap.get(i)!);
    }
  };
  if (segments) for (let f = 0; f < segments.length; f += 2) {
    const a = segments[f]! * 3, b = segments[f + 1]! * 3;
    const longueur = Math.hypot(xyz[b]! - xyz[a]!, xyz[b + 1]! - xyz[a + 1]!, xyz[b + 2]! - xyz[a + 2]!);
    if (!Number.isFinite(longueur)) return null;
    if (longueur > 0) garder(a, b);
  }
  for (let f = 0; f < triangles.length; f += 3) {
    const a = triangles[f]! * 3, b = triangles[f + 1]! * 3, c = triangles[f + 2]! * 3;
    const ux = xyz[b]! - xyz[a]!, uy = xyz[b + 1]! - xyz[a + 1]!, uz = xyz[b + 2]! - xyz[a + 2]!;
    const vx = xyz[c]! - xyz[a]!, vy = xyz[c + 1]! - xyz[a + 1]!, vz = xyz[c + 2]! - xyz[a + 2]!;
    const doubleAire = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!Number.isFinite(doubleAire)) return null;
    if (doubleAire === 0) continue;
    garder(a, b, c);
  }
  if (!indices.length) return "surface-absente";
  return {
    objetId: cleObjetDiagramme(couche.coucheId, couche.versionId, id), coucheId: couche.coucheId,
    versionId: couche.versionId, sourceObjetId: id, positions: Float64Array.from(points), couleur,
    ...(segments ? { indices: new Uint32Array(), segments: Uint32Array.from(indices) } : { indices: Uint32Array.from(indices) }),
    opacite: style.opacite,
  };
}

/** Vérifie la réouverture en consultation et les attestations des géométries.
 * Les coordonnées analytiques d'origine ne sont jamais réécrites. */
export function preparerAxonometrie(valeur: unknown, contexte: ContexteDiagramme,
  geometries: LectureGeometrieDiagramme | null, apparenceCourante?: Composition): VueAxonometrie {
  if (contexte.usage !== "consultation") return refuser("lecture-indisponible");
  const lecture = rouvrirDiagramme(valeur, contexte);
  if (lecture.etat === "invalide") return refuser("definition-invalide");
  if (lecture.etat === "indisponible")
    return refuser(lecture.motif ? "preuve-incoherente" : "lecture-indisponible", lecture.actualisationVolontaire);
  const { definition, referenceVerdict } = lecture;
  if (!geometries || !Array.isArray(geometries.couches) || geometries.couches.some(couche => !couche) ||
    definition.disponibilite.etat !== "disponible") return refuser("geometrie-indisponible");
  if (geometries.referenceVerdict !== referenceVerdict) return refuser("preuve-incoherente");

  const parCouche = new Map(geometries.couches.map(couche => [couche.coucheId, couche]));
  const sources = new Map(definition.sources.map(source => [source.coucheId, source]));
  if (parCouche.size !== geometries.couches.length || geometries.couches.some(c => !sources.has(c.coucheId)))
    return refuser("preuve-incoherente");
  const styles = new Map(definition.presentation.carte.couches.map(c => [c.coucheId, c]));
  const actuelle = validerComposition(apparenceCourante ?? definition.presentation.carte);
  if (!actuelle.ok || actuelle.composition.couches.length !== styles.size
    || actuelle.composition.couches.some(c => sources.get(c.coucheId)?.versionId !== c.versionId))
    return refuser("preuve-incoherente");
  const calques: CalqueAxonometrie[] = [];
  let repere: RepereMetrique | undefined;
  let vertical: Version | undefined;
  for (const [rang, style] of actuelle.composition.couches.entries()) {
    if (!style.visible || style.opacite === 0) continue;
    const source = sources.get(style.coucheId)!;
    const styleDeLaLecture = styles.get(style.coucheId)!;
    if (canonique(style.filtre) !== canonique(styleDeLaLecture.filtre)
      || (style.style.mode !== "simple" && canonique(style.style) !== canonique(styleDeLaLecture.style)))
      return refuser("geometrie-indisponible");
    const couche = parCouche.get(source.coucheId);
    if (!couche || !Array.isArray(couche.objets) || (couche.elevation?.mode !== "planimetrique" &&
      (couche.elevation?.mode !== "vertical" || !couche.elevation.reference))) return refuser("geometrie-indisponible");
    if (!couche.objets.length) return refuser("surface-absente");
    if (couche.versionId !== source.versionId || couche.empreinteSource !== source.empreinte
      || !geometrieAutorisee(definition, couche)) return refuser("preuve-incoherente");
    const attendu = source.spatial.repereLocal;
    if (!("transformation" in attendu) || !couche.repere?.transformation || !axesAdmis(attendu, couche.resultatLocal) || !memeRepere(attendu, couche.repere)
      || !memeVersion(attendu.transformation, couche.repere.transformation)
      || (repere && !memeRepere(repere, couche.repere))) return refuser("repere-incompatible");
    repere ??= attendu;
    if (couche.elevation.mode === "vertical") {
      const reference = source.spatial.vertical;
      if (!("id" in reference) || !memeVersion(reference, couche.elevation.reference)
        || (vertical && !memeVersion(vertical, reference))) return refuser("repere-incompatible");
      vertical ??= reference;
    }
    const ids = new Set<string>();
    const objets: ObjetAxonometrie[] = [];
    for (const objet of couche.objets) {
      if (typeof objet?.id !== "string" || !objet.id.trim() || ids.has(objet.id)) return refuser("preuve-incoherente");
      if (!Array.isArray(objet.positions) || !Array.isArray(objet.triangles)
        || (objet.segments !== undefined && !Array.isArray(objet.segments))) return refuser("geometrie-indisponible");
      ids.add(objet.id);
      const maillageObjet = maillage(objet, couche, style);
      if (maillageObjet === "surface-absente") return refuser(maillageObjet);
      if (!maillageObjet) return refuser("geometrie-indisponible");
      objets.push(maillageObjet);
    }
    calques.push({ coucheId: source.coucheId, rang, rangVisible: calques.length, elevation: couche.elevation, objets });
  }
  if (!repere || !calques.some(c => c.objets.length)) return refuser("geometrie-indisponible");
  const timeline = lireTimeline(definition);
  return { etat: "disponible", calques, repere, referenceVerdict, diagrammeId: definition.id, revision: definition.revision,
    espacementM: definition.presentation.espacementM,
    ...(definition.presentation.vue ? { vue: definition.presentation.vue } : {}),
    ...(timeline.etat === "presente" ? { narration: { timeline, poses: definition.presentation.timeline! } } : {}) };
}
