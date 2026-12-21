import {
  calendrierAnalyse, classeAnalyse, classesAnalyse, decouperInstantsAnalyse, egal, grilleAnalyse, inclinaisonEnsoleillement,
  MAX_INSTANTS_ANALYSE, PALETTE_ANALYSE, pasPeriodeValides, resumerHeuresEnsoleillement,
  type ClassesAnalyse, type FaceAnalyse, type ResultatEnsoleillement, type Vec3,
} from "@parcours/sandbox-planche-model";

/** Identifiant de révision persistant ou jeton d'entrées déjà utilisé par F17 en mémoire. */
type RevisionF17 = string | object;

interface ProvenanceF17 {
  readonly revision: RevisionF17;
  readonly reference: string;
}

interface LectureF17 {
  readonly revision: RevisionF17;
  readonly provenance: ProvenanceF17 | null;
  readonly resultat: ResultatEnsoleillement;
  /** Faces lues par le calcul natif, dans le même repère et la même révision. */
  readonly faces: readonly FaceAnalyse[];
}

interface PorteeF17 {
  readonly revision: RevisionF17;
  /** Autorité relue par l'hôte pour ce document. */
  readonly lectureAutorisee: boolean;
}

interface PointSurcoucheF17 {
  readonly position: Vec3;
  readonly aire: number;
  readonly heuresParJour: number;
  readonly classe: number;
}

type IdentiteFace = Pick<FaceAnalyse, "cle" | "objet">;

type FaceSurcoucheF17 = IdentiteFace & (
  | { readonly etat: "non-evalue"; readonly heuresParJour: null }
  | {
      readonly etat: "evalue";
      readonly normale: Vec3;
      readonly heuresParJour: number;
      readonly points: readonly PointSurcoucheF17[];
    }
);

export interface SurcoucheF17 {
  readonly provenance: ProvenanceF17;
  readonly unite: "h/j";
  readonly classes: ClassesAnalyse;
  readonly palette: readonly string[];
  readonly faces: readonly FaceSurcoucheF17[];
  readonly legale: boolean;
  readonly jours: number;
  readonly joursCalcules: number;
  readonly periode: ResultatEnsoleillement["periode"];
  readonly hypotheses: readonly string[];
  readonly conformite: ResultatEnsoleillement["conformite"];
}

type MotifF17 = "resultat-absent" | "lecture-refusee" | "revision-absente" | "revision-perimee" | "provenance-absente"
  | "resultat-incompatible" | "echantillons-absents";

type LectureSurcoucheF17 =
  | { readonly etat: "non-evalue"; readonly valeur: null; readonly motif: MotifF17 }
  | { readonly etat: "evalue"; readonly valeur: SurcoucheF17 };

const refus = (motif: MotifF17): LectureSurcoucheF17 => ({ etat: "non-evalue", valeur: null, motif });
const vecteurFini = ({ x, y, z }: Vec3): boolean => Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
const dureeValide = (v: number): boolean => Number.isFinite(v) && v >= 0;
// La durée native additionne jusqu'à MAX_INSTANTS_ANALYSE intervalles. Tolérance relative à ce seul arrondi.
const arrondiHeures = (heures: number): number => Math.abs(heures) * (Number.EPSILON * MAX_INSTANTS_ANALYSE);
const memesHeures = (lu: number, calcule: number): boolean => dureeValide(lu) && Math.abs(lu - calcule) <= arrondiHeures(calcule);
const memeContour = (a: readonly Vec3[], b: readonly Vec3[]): boolean =>
  a.length === b.length && a.every((p, i) => egal(p, b[i]!, 0));

function memeFaceCalculee(geometrie: FaceAnalyse, face: ResultatEnsoleillement["faces"][number]): boolean {
  const repere = face.repere;
  return !!repere && geometrie.objet === face.objet && geometrie.aire === face.aire
    && vecteurFini(repere.normale) && (face.points === 0 || Math.hypot(repere.normale.x, repere.normale.y, repere.normale.z) > 0)
    && egal(geometrie.normale, repere.normale, 0) && face.inclinaison === inclinaisonEnsoleillement(repere.normale)
    && memeContour(geometrie.exterieur, repere.exterieur)
    && geometrie.trous.length === repere.trous.length
    && geometrie.trous.every((trou, i) => memeContour(trou, repere.trous[i]!));
}

/** Présente le résultat natif d'une révision déjà calculée. La légende dérive de ses seuls échantillons. */
export function lireSurcoucheF17(lecture: LectureF17 | null, portee: PorteeF17): LectureSurcoucheF17 {
  if (!portee.lectureAutorisee) return refus("lecture-refusee");
  if (!lecture) return refus("resultat-absent");
  const { revision, resultat, provenance } = lecture;
  if (!revision || (typeof revision === "string" && !revision.trim())) return refus("revision-absente");
  if (revision !== portee.revision) return refus("revision-perimee");
  if (!provenance || typeof provenance.reference !== "string" || !provenance.reference.trim()) return refus("provenance-absente");
  if (provenance.revision !== revision) return refus("revision-perimee");

  const { annee, jours, joursCalcules, conformite, periode } = resultat;
  const calendrier = Number.isSafeInteger(annee) ? calendrierAnalyse(periode, annee) : null;
  if (!calendrier || jours !== calendrier.jours || !(jours > 0)
    || !pasPeriodeValides(periode)
    || conformite !== "non-evaluee"
    || !(periode.de >= 0 && periode.de < periode.a && periode.a <= 24)
    || resultat.faces.length !== resultat.grille.length || resultat.faces.length !== resultat.valeurs.length) {
    return refus("resultat-incompatible");
  }
  const decoupage = decouperInstantsAnalyse(periode, jours);
  if (!decoupage || joursCalcules !== decoupage.calcules) return refus("resultat-incompatible");
  const heuresMax = (periode.a - periode.de) * jours;

  const grille = grilleAnalyse(lecture.faces, resultat.pas);
  if (!grille.ok) return refus("resultat-incompatible");
  const geometries = new Map(lecture.faces.map((face, i) => [face.cle, { face, points: grille.points[i]! }]));
  if (geometries.size !== lecture.faces.length || geometries.size !== resultat.faces.length) return refus("resultat-incompatible");
  const facesLues = new Set<string>();
  const echantillons: number[] = [];
  for (const [i, face] of resultat.faces.entries()) {
    if (!face?.cle || facesLues.has(face.cle)) return refus("resultat-incompatible");
    const geometrie = geometries.get(face.cle);
    const points = resultat.grille[i];
    const valeurs = resultat.valeurs[i];
    if (!geometrie || !memeFaceCalculee(geometrie.face, face) || !points || !valeurs
      || points.length !== face.points || points.length !== valeurs.length || points.length !== geometrie.points.length) {
      return refus("resultat-incompatible");
    }
    facesLues.add(face.cle);
    for (const [j, point] of points.entries()) {
      const valeur = valeurs[j];
      const attendu = geometrie.points[j]!;
      if (!point?.position || !vecteurFini(point.position) || !Number.isFinite(point.aire) || point.aire <= 0
        || point.aire !== attendu.aire || !egal(point.position, attendu.position, 0)
        || valeur === undefined || !dureeValide(valeur) || valeur > heuresMax + arrondiHeures(heuresMax)) {
        return refus("resultat-incompatible");
      }
      echantillons.push(valeur / jours);
    }
    const bilan = resumerHeuresEnsoleillement(points, valeurs);
    if (!memesHeures(face.moyenne, bilan.moyenne) || !memesHeures(face.min, bilan.min) || !memesHeures(face.max, bilan.max)) {
      return refus("resultat-incompatible");
    }
  }
  const classes = classesAnalyse(echantillons);
  if (!classes) return refus("echantillons-absents");

  const faces = resultat.faces.map((face, i): FaceSurcoucheF17 => {
    const { cle, objet } = face;
    if (face.points === 0) return { cle, objet, etat: "non-evalue", heuresParJour: null };
    const points = resultat.grille[i]!.map(({ position, aire }, j) => {
      const heuresParJour = resultat.valeurs[i]![j]! / jours;
      return { position: { ...position }, aire, heuresParJour, classe: classeAnalyse(heuresParJour, classes.min, classes.pas) };
    });
    return {
      cle, objet, etat: "evalue", normale: { ...face.repere.normale },
      heuresParJour: face.moyenne / jours, points,
    };
  });
  return {
    etat: "evalue",
    valeur: {
      provenance: { ...provenance }, unite: "h/j", classes, palette: PALETTE_ANALYSE, faces,
      legale: resultat.legale, jours, joursCalcules, periode: structuredClone(resultat.periode),
      hypotheses: [...resultat.hypotheses], conformite,
    },
  };
}
