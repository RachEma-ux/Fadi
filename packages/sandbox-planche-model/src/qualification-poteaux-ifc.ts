/** Qualification d’un export de la Planche. Les preuves sont contrôlées par l’appelant. */
import type { Id, Modele } from "./geometrie-libre.js";
import { coordonneeIfcPlanche, creerLecteurQualificationIfc, PAS_COORDONNEE_IFC, type RelireQualificationIfc } from "./lecture-qualification-ifc.js";
import { type MaillagePlanche, volumePourImpression } from "./representation.js";
import { empreinteModele } from "./versions-l7.js";

export interface SectionPoteauPlancheAttestee {
  readonly plancheId: string;
  readonly empreinteModele: string;
  readonly occurrenceId: Id;
  readonly niveauId: Id;
  /** Référence de la pièce structure dont l'appelant a vérifié la provenance. */
  readonly sourceStructure: string;
  readonly profil: "rectangle";
  readonly largeurM: number;
  readonly profondeurM: number;
  readonly hauteurM?: number;
}

export interface OptionsQualificationPoteaux {
  readonly plancheId: string;
  readonly preuves: readonly SectionPoteauPlancheAttestee[];
}

export interface PoteauIfcAQualifier {
  readonly occurrenceId: Id;
  readonly globalId: string;
  readonly maillage: MaillagePlanche;
}

type MotifQualificationPoteau =
  | "niveau-non-resolu"
  | "section-non-attestee"
  | "section-ambigue"
  | "section-non-concordante"
  | "definition-step-dupliquee"
  | "lien-ifc-non-concordant"
  | "hauteur-non-attestee"
  | "corps-ifc-non-concordant";

export interface PoteauIfcQualifie {
  readonly occurrenceId: Id;
  readonly niveauId: Id | null;
  readonly globalId: string | null;
  readonly sourceStructure: string | null;
  readonly sectionM2: number | null;
  readonly volumeM3: number | null;
  readonly motifs: readonly MotifQualificationPoteau[];
}

function indexerPreuves(modele: Modele, options?: OptionsQualificationPoteaux) {
  const parOccurrence = new Map<Id, SectionPoteauPlancheAttestee[]>();
  if (!options?.preuves.length || !options.plancheId.trim()) return parOccurrence;
  const empreinte = empreinteModele(modele);
  for (const preuve of options.preuves) {
    if (preuve.plancheId !== options.plancheId || preuve.empreinteModele !== empreinte) continue;
    const preuves = parOccurrence.get(preuve.occurrenceId);
    if (preuves) preuves.push(preuve);
    else parOccurrence.set(preuve.occurrenceId, [preuve]);
  }
  return parOccurrence;
}

const positif = (valeur: number | undefined): valeur is number =>
  valeur !== undefined && Number.isFinite(valeur) && valeur > 0;

// exporterIfcStructure écrit les coordonnées au micromètre. Une longueur d’arête
// peut être affectée par l’arrondi des deux extrémités sur les deux axes du plan.
const TOLERANCE_COTE_IFC = Math.SQRT2 * PAS_COORDONNEE_IFC;
const concordeCote = (a: number, b: number): boolean => Math.abs(a - b) <= TOLERANCE_COTE_IFC;

type PrismePoteau = NonNullable<ReturnType<typeof mesurerPrismePoteau>>;

function sommetsConcordants(attendus: PrismePoteau["sommets"], relus: PrismePoteau["sommets"]): boolean {
  // Les placements des corps Planche sont absolus, sans changement d’unité.
  const restants = new Set(attendus.map((point) => point.map(coordonneeIfcPlanche).join(",")));
  return restants.size === attendus.length && relus.length === attendus.length
    && relus.every((point) => restants.delete(point.join(",")));
}

function volumeConcordant(prisme: PrismePoteau, largeur: number, profondeur: number, hauteur: number): boolean {
  const delta = TOLERANCE_COTE_IFC;
  const min = Math.max(0, largeur - delta) * Math.max(0, profondeur - delta) * Math.max(0, hauteur - delta);
  const max = (largeur + delta) * (profondeur + delta) * (hauteur + delta);
  return prisme.volumeM3 >= min && prisme.volumeM3 <= max;
}

/** Compare le modèle, la preuve et le même fichier IFC. N’ajoute rien au document ni au fichier. */
export function qualifierPoteauxIfc(
  modele: Modele,
  contenu: string,
  poteaux: readonly PoteauIfcAQualifier[],
  options: OptionsQualificationPoteaux | undefined,
  relire: RelireQualificationIfc,
): PoteauIfcQualifie[] {
  if (poteaux.length === 0) return [];
  const preuvesParOccurrence = indexerPreuves(modele, options);
  const lecteur = creerLecteurQualificationIfc(contenu, relire);
  return poteaux.map(({ occurrenceId, globalId, maillage }) => {
    const niveauId = modele.racine.occurrences[occurrenceId]?.niveau ?? null;
    const niveau = niveauId === null ? undefined : modele.annotations?.niveaux?.[niveauId];
    const demande = {
      occurrenceId, globalId, classe: "IfcColumn",
      niveau: niveauId === null || !niveau ? null : { id: niveauId, altitude: niveau.altitude, ifc: niveau.ifc },
    };
    const identite = lecteur.lireIdentite(demande);
    const motifs: MotifQualificationPoteau[] = [];
    const res = {
      occurrenceId, niveauId, globalId: identite.globalId, sourceStructure: null, sectionM2: null, volumeM3: null, motifs,
    };

    if (!identite.ok) {
      const { motif } = identite;
      motifs.push(motif === "niveau-non-resolu" || motif === "definition-step-dupliquee" ? motif : "lien-ifc-non-concordant");
    }
    const preuves = preuvesParOccurrence.get(occurrenceId) ?? [];
    const preuve = preuves[0];
    if (preuves.length > 1) {
      motifs.push("section-ambigue");
    } else if (typeof preuve?.sourceStructure !== "string" || !preuve.sourceStructure.trim()) {
      motifs.push("section-non-attestee");
    } else if (preuve.niveauId !== niveauId || preuve.profil !== "rectangle"
      || !positif(preuve.largeurM) || !positif(preuve.profondeurM) || !positif(preuve.largeurM * preuve.profondeurM)) {
      motifs.push("section-non-concordante");
    }
    if (motifs.length || !preuve) return res;

    const lecture = lecteur.lire(demande);
    const geometrie = maillage.id === occurrenceId ? mesurerPrismePoteau(maillage) : null;
    const relu = lecture.ok ? mesurerPrismePoteau(lecture.corps) : null;
    if (!geometrie || !relu || !sommetsConcordants(geometrie.sommets, relu.sommets)) {
      motifs.push("corps-ifc-non-concordant");
      return res;
    }
    const cotes = [preuve.largeurM, preuve.profondeurM].sort((a, b) => a - b);
    if (cotes.some((cote, i) => !concordeCote(cote, geometrie.cotesM[i]!) || !concordeCote(cote, relu.cotesM[i]!))) {
      motifs.push("section-non-concordante");
      return res;
    }

    const sectionM2 = preuve.largeurM * preuve.profondeurM;
    const qualifie = { ...res, sourceStructure: preuve.sourceStructure, sectionM2 };
    const hauteur = preuve.hauteurM;
    if (!positif(hauteur)) {
      motifs.push("hauteur-non-attestee");
      return qualifie;
    }
    const volumeM3 = sectionM2 * hauteur;
    if (!positif(volumeM3) || !concordeCote(hauteur, geometrie.hauteurM) || !concordeCote(hauteur, relu.hauteurM)
      || !volumeConcordant(geometrie, preuve.largeurM, preuve.profondeurM, hauteur)
      || !volumeConcordant(relu, preuve.largeurM, preuve.profondeurM, hauteur)) {
      motifs.push("corps-ifc-non-concordant");
      return qualifie;
    }
    return { ...qualifie, volumeM3 };
  });
}

type SommetPrisme = readonly [number, number, number];
type TrianglePrisme = readonly [number, number, number];
type CyclePrisme = readonly [number, number, number, number];

interface MaillagePrisme {
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
}

interface MesurePrismePoteau {
  readonly cotesM: readonly [number, number];
  readonly hauteurM: number;
  readonly volumeM3: number;
  readonly sommets: readonly SommetPrisme[];
}

function maillagePrismeSoude(mesh: MaillagePrisme) {
  if (mesh.positions.length % 3 !== 0 || mesh.triangles.length !== 36) return null;
  const sommets: SommetPrisme[] = [];
  const indiceParPoint = new Map<string, number>();
  const correspondances: number[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i]!, y = mesh.positions[i + 1]!, z = mesh.positions[i + 2]!;
    if (![x, y, z].every(Number.isFinite)) return null;
    // Une même coordonnée ne dépend pas du signe du zéro fourni par le lecteur.
    const point: SommetPrisme = [x + 0, y + 0, z + 0];
    const cle = point.join(",");
    let indice = indiceParPoint.get(cle);
    if (indice === undefined) {
      if (sommets.length === 8) return null;
      indice = sommets.length;
      sommets.push(point);
      indiceParPoint.set(cle, indice);
    }
    correspondances.push(indice);
  }
  if (sommets.length !== 8) return null;

  const triangles: TrianglePrisme[] = [];
  const utilises = new Set<number>();
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const [a, b, c] = mesh.triangles.slice(i, i + 3).map((j) =>
      Number.isInteger(j) && j >= 0 ? correspondances[j] : undefined);
    if (a === undefined || b === undefined || c === undefined || a === b || b === c || c === a) return null;
    triangles.push([a, b, c]);
    utilises.add(a).add(b).add(c);
  }
  return utilises.size === 8 ? { sommets, triangles } : null;
}

const distancePrismeXY = (a: SommetPrisme, b: SommetPrisme): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

function cycleRectanglePrisme(sommets: readonly SommetPrisme[], bas: CyclePrisme): CyclePrisme | null {
  const [origine, ...autres] = bas;
  const [x, y] = sommets[origine]!;
  const candidats: CyclePrisme[] = [];
  for (const oppose of autres) {
    const voisins = autres.filter((i) => i !== oppose);
    const premier = voisins[0]!, second = voisins[1]!;
    const p = sommets[premier]!;
    const q = sommets[second]!;
    const d = sommets[oppose]!;
    const ux = p[0] - x, uy = p[1] - y;
    const vx = q[0] - x, vy = q[1] - y;
    const a = Math.hypot(ux, uy), b = Math.hypot(vx, vy);
    const ecartDiagonale = Math.hypot(d[0] - p[0] - vx, d[1] - p[1] - vy);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0 || ecartDiagonale > 2 * TOLERANCE_COTE_IFC) continue;
    const cosinus = (ux / a) * (vx / b) + (uy / a) * (vy / b);
    const petit = Math.min(a, b), grand = Math.max(a, b);
    const ecartAngleDroit = Math.abs(cosinus) * petit / (1 + petit / grand);
    if (ecartAngleDroit <= TOLERANCE_COTE_IFC) candidats.push([origine, premier, oppose, second]);
  }
  return candidats.length === 1 ? candidats[0]! : null;
}

function hautsCorrespondantsPrisme(sommets: readonly SommetPrisme[], bas: CyclePrisme, haut: CyclePrisme): CyclePrisme | null {
  const ordre: number[] = [];
  for (const i of bas) {
    const p = sommets[i]!;
    const candidats = haut.filter((j) => distancePrismeXY(p, sommets[j]!) <= TOLERANCE_COTE_IFC);
    if (candidats.length !== 1) return null;
    ordre.push(candidats[0]!);
  }
  return new Set(ordre).size === 4 ? [ordre[0]!, ordre[1]!, ordre[2]!, ordre[3]!] : null;
}

function trianglePrismeNonDegenere(sommets: readonly SommetPrisme[], [a, b, c]: TrianglePrisme): boolean {
  const p = sommets[a]!, q = sommets[b]!, r = sommets[c]!;
  const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
  const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
  const aireDouble = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  return aireDouble > 0 && Number.isFinite(aireDouble);
}

function facesPrismeFermees(
  sommets: readonly SommetPrisme[],
  triangles: readonly TrianglePrisme[],
  bas: CyclePrisme,
  haut: CyclePrisme,
): boolean {
  const faces: readonly CyclePrisme[] = [
    bas, haut, ...bas.map((a, i): CyclePrisme => {
      const j = (i + 1) % 4;
      return [a, bas[j]!, haut[j]!, haut[i]!];
    }),
  ];
  const parFace = faces.map(() => [] as TrianglePrisme[]);
  const aretes = new Map<string, { nombre: number; orientation: number }>();
  for (const triangle of triangles) {
    if (!trianglePrismeNonDegenere(sommets, triangle)) return false;
    const f = faces.findIndex((face) => triangle.every((i) => face.includes(i)));
    if (f < 0) return false;
    parFace[f]!.push(triangle);
    for (const [i, a] of triangle.entries()) {
      const b = triangle[(i + 1) % 3]!;
      const croissante = a < b;
      const cle = croissante ? `${a},${b}` : `${b},${a}`;
      const arete = aretes.get(cle) ?? { nombre: 0, orientation: 0 };
      arete.nombre++;
      arete.orientation += croissante ? 1 : -1;
      aretes.set(cle, arete);
    }
  }
  if ([...aretes.values()].some(({ nombre, orientation }) => nombre !== 2 || orientation !== 0)) return false;
  // Deux triangles qui partagent une arête du bord se chevaucheraient.
  // Leur intersection doit être exactement une diagonale du rectangle.
  return parFace.every((ts, i) => {
    if (ts.length !== 2) return false;
    const [premier, second] = [ts[0]!, ts[1]!];
    const communs = premier.filter((s) => second.includes(s));
    const face = faces[i]!;
    return communs.length === 2 && Math.abs(face.indexOf(communs[0]!) - face.indexOf(communs[1]!)) === 2;
  });
}

/** Mesure les sommets et le volume d'un prisme rectangulaire vertical relu en IFC. */
function mesurerPrismePoteau(mesh: MaillagePrisme): MesurePrismePoteau | null {
  const soude = maillagePrismeSoude(mesh);
  if (!soude) return null;
  const { sommets, triangles } = soude;
  const altitudes = [...new Set(sommets.map((s) => s[2]))].sort((a, b) => a - b);
  if (altitudes.length !== 2) return null;
  const hauteurM = altitudes[1]! - altitudes[0]!;
  if (!(hauteurM > 0) || !Number.isFinite(hauteurM)) return null;

  const dessous = sommets.flatMap((s, i) => s[2] === altitudes[0] ? [i] : []);
  const dessus = sommets.flatMap((s, i) => s[2] === altitudes[1] ? [i] : []);
  if (dessous.length !== 4 || dessus.length !== 4) return null;
  const bas = cycleRectanglePrisme(sommets, [dessous[0]!, dessous[1]!, dessous[2]!, dessous[3]!]);
  if (!bas) return null;
  const haut = hautsCorrespondantsPrisme(sommets, bas, [dessus[0]!, dessus[1]!, dessus[2]!, dessus[3]!]);
  if (!haut || !facesPrismeFermees(sommets, triangles, bas, haut)) return null;

  const cote = (i: number, j: number) => distancePrismeXY(sommets[i]!, sommets[j]!);
  const longueur = (cote(bas[0], bas[1]) + cote(bas[2], bas[3])) / 2;
  const largeur = (cote(bas[0], bas[3]) + cote(bas[1], bas[2])) / 2;
  const volumeM3 = volumePourImpression({ positions: sommets.flat(), triangles: triangles.flat() });
  if (!(volumeM3 > 0) || ![longueur, largeur, volumeM3].every(Number.isFinite)) return null;
  return {
    cotesM: longueur <= largeur ? [longueur, largeur] : [largeur, longueur],
    hauteurM,
    volumeM3,
    sommets: [...sommets].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]),
  };
}
