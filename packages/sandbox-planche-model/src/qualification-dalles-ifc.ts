import { aireSignee } from "./dalles.js";
import { guidIfc, niveauEcrit } from "./echanges-ifc.js";
import { plusProchesSegments, projeterSurSegment, type Id, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, lireIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import {
  creerLecteurQualificationIfc, PAS_COORDONNEE_IFC, type DemandeQualificationIfc,
  type MotifLectureQualificationIfc, type ObjetIfcQualificationRelu,
} from "./lecture-qualification-ifc.js";
import { v3, type Vec3 } from "./vecteur.js";

type PointPlan = Readonly<{ x: number; y: number }>;
type Cote = readonly [PointPlan, PointPlan];
type Anneau = Readonly<{ ferme: boolean; points: readonly PointPlan[] }>;

export type MotifContourDalle = "sommets-insuffisants-ou-invalides" | "aire-invalide" | "segment-sous-tolerance"
  | "auto-croisement" | "contact-non-adjacent";
export type AnomalieTrouDalleIfc = "hote-invalide" | "contour-invalide" | "hors-dalle" | "recouvrement";
export type MotifQualificationDalleIfc = MotifLectureQualificationIfc | AnomalieTrouDalleIfc | "preuve-non-concordante"
  | "epaisseur-non-attestee" | "flancs-non-verticaux";

export interface ReferenceDalleSource {
  readonly piece: string;
  readonly revision: string;
  readonly dalleId: string;
}

export interface AttestationDalleIfc {
  readonly source: ReferenceDalleSource;
  readonly occurrenceId: Id;
  readonly niveauId: Id;
  readonly contour: Anneau;
  readonly trous: readonly (Anneau & { readonly id: string; readonly hoteId: string })[];
  /** La cote de la face inférieure et l'épaisseur viennent de la même attestation. */
  readonly altitudeBaseM: number | null;
  readonly epaisseurM: number | null;
}

export type DemandeDalleIfc = Omit<DemandeQualificationIfc, "classe"> & { readonly source: ReferenceDalleSource };

interface TrouDalleIfc {
  readonly id: string;
  readonly aireM2: number | null;
  readonly fonction: null;
  readonly motifs: readonly AnomalieTrouDalleIfc[];
}

/**
 * Contrat de retour. `globalId` n'est rendu que pour une identité relue dans l'IFC. `niveauId` reprend le niveau
 * DEMANDÉ : il n'atteste pas le rattachement, que seul `motifs` vide établit pour l'ensemble de la dalle.
 * Le statut se lit MESURE PAR MESURE : chaque métrage (`epaisseurM`, `aireBruteM2`, `aireVidesM2`, `aireNetteM2`,
 * aire de chaque trou) est soit un nombre attesté, soit `null` (non évalué). Un motif n'annule pas forcément toutes
 * les mesures : une épaisseur peut rester attestée alors que les aires sont `null` (ex. `corps-ifc-non-concordant`).
 * L'interface affiche chaque mesure `null` avec les motifs, jamais une valeur par défaut.
 */
export interface QualificationDalleIfc {
  readonly source: ReferenceDalleSource;
  readonly occurrenceId: Id;
  readonly globalId: string | null;
  /** Niveau de la demande, repris tel quel même sur refus ; non attesté si `motifs` n'est pas vide. */
  readonly niveauId: Id | null;
  readonly fonction: null;
  readonly epaisseurM: number | null;
  readonly aireBruteM2: number | null;
  readonly aireVidesM2: number | null;
  readonly aireNetteM2: number | null;
  readonly motifsHote: readonly MotifContourDalle[];
  /** Sommets du contour répétés à la suite dans l'attestation, lus une seule fois ; absent : aucun. */
  readonly sommetsRepetes?: number;
  readonly motifs: readonly MotifQualificationDalleIfc[];
  readonly trous: readonly TrouDalleIfc[];
}

// Critère de coïncidence et de segment nul de Q04 / D-012, en mètres.
const TOLERANCE_CONTOUR_M = 0.001;
const cotes = (p: readonly PointPlan[]): Cote[] => p.map((a, i) => [a, p[(i + 1) % p.length]!]);
const longueur = ([a, b]: Cote) => Math.hypot(b.x - a.x, b.y - a.y);
const plan = (p: PointPlan) => v3(p.x, p.y, 0);
const orientation = (a: PointPlan, b: PointPlan, c: PointPlan) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function aire(points: readonly PointPlan[]): number {
  const origine = points[0]!;
  return Math.abs(aireSignee(points.map(p => ({ x: p.x - origine.x, y: p.y - origine.y }))));
}

function distanceAuSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const q = projeterSurSegment(p, a, b).point;
  return Math.hypot(p.x - q.x, p.y - q.y);
}

function contact([p, q]: Cote, [r, s]: Cote): boolean {
  const a = plan(p), b = plan(q), c = plan(r), d = plan(s);
  const proche = plusProchesSegments(a, b, c, d);
  return (proche !== null && proche.d <= TOLERANCE_CONTOUR_M) ||
    Math.min(distanceAuSegment(a, c, d), distanceAuSegment(b, c, d), distanceAuSegment(c, a, b), distanceAuSegment(d, a, b))
      <= TOLERANCE_CONTOUR_M;
}

function croisement([a, b]: Cote, [c, d]: Cote): boolean {
  return orientation(a, b, c) * orientation(a, b, d) < 0 && orientation(c, d, a) * orientation(c, d, b) < 0;
}

/**
 * Contour lu : un sommet répété à la suite n'y figure qu'une fois (décision du 25.12.2026). Seulement si l'aire reste
 * exactement la même ; tout autre défaut, un côté court compris, reste un motif de `motifsContour`.
 */
function lireContour(anneau: Anneau): { contour: Anneau; sommetsRepetes: number } {
  const brut = anneau.points;
  const points = brut.filter((p, i) => { const q = brut[(i + 1) % brut.length]!; return p.x !== q.x || p.y !== q.y; });
  const sommetsRepetes = brut.length - points.length;
  if (!sommetsRepetes || points.length < 3 || aire(points) !== aire(brut)) return { contour: anneau, sommetsRepetes: 0 };
  return { contour: { ferme: anneau.ferme, points }, sommetsRepetes };
}

function motifsContour(anneau: Anneau): MotifContourDalle[] {
  const p = anneau.points;
  if (p.length < 3 || p.some(q => !Number.isFinite(q.x) || !Number.isFinite(q.y))) return ["sommets-insuffisants-ou-invalides"];
  const motifs = new Set<MotifContourDalle>();
  const surface = aire(p);
  if (!Number.isFinite(surface) || surface <= 0) motifs.add("aire-invalide");
  const bords = cotes(p);
  if (bords.some(c => longueur(c) <= TOLERANCE_CONTOUR_M)) motifs.add("segment-sous-tolerance");
  for (const [i, premier] of bords.entries()) for (let j = i + 2; j < bords.length; j++) {
    if (i === 0 && j === bords.length - 1) continue;
    const second = bords[j]!;
    if (contact(premier, second)) motifs.add(croisement(premier, second) ? "auto-croisement" : "contact-non-adjacent");
  }
  return [...motifs];
}

function dansAnneau(p: PointPlan, bords: readonly Cote[]): boolean {
  let contenu = false;
  for (const [a, b] of bords) {
    if (a.y > p.y !== b.y > p.y && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) contenu = !contenu;
  }
  return contenu;
}

function controlerTrous(preuve: AttestationDalleIfc, hoteValide: boolean): TrouDalleIfc[] {
  const contour = cotes(preuve.contour.points);
  const trous = preuve.trous.map(t => {
    const motifs: AnomalieTrouDalleIfc[] = [];
    const bords = cotes(t.points);
    if (!hoteValide || !t.id.trim() || t.hoteId !== preuve.source.dalleId) motifs.push("hote-invalide");
    if (!t.ferme || motifsContour(t).length) motifs.push("contour-invalide");
    if (!motifs.length && (!t.points.every(p => dansAnneau(p, contour)) || bords.some(a => contour.some(b => contact(a, b)))))
      motifs.push("hors-dalle");
    return { id: t.id, bords, motifs };
  });
  const candidats = trous.filter(t => t.motifs.length === 0);
  for (const [i, t] of candidats.entries()) for (const u of candidats.slice(i + 1)) {
    if (t.id === u.id || dansAnneau(t.bords[0]![0], u.bords) || dansAnneau(u.bords[0]![0], t.bords) ||
      t.bords.some(a => u.bords.some(b => contact(a, b)))) {
      if (!t.motifs.includes("recouvrement")) t.motifs.push("recouvrement");
      if (!u.motifs.includes("recouvrement")) u.motifs.push("recouvrement");
    }
  }
  return trous.map(({ id, motifs }) => ({ id, motifs, aireM2: null, fonction: null }));
}

interface IncidenceArete<T> { cote: readonly [T, T]; sens: boolean; double: boolean }

function ajouterIncidence<T>(aretes: Map<string, IncidenceArete<T>>, cote: readonly [T, T], cle: (p: T) => string): boolean {
  const debut = cle(cote[0]), fin = cle(cote[1]);
  if (debut === fin) return false;
  const sens = debut < fin;
  const k = sens ? `${debut}|${fin}` : `${fin}|${debut}`;
  const precedent = aretes.get(k);
  if (!precedent) aretes.set(k, { cote, sens, double: false });
  else if (precedent.double || precedent.sens === sens) return false;
  else precedent.double = true;
  return true;
}

function corpsFerme(corps: ObjetIfcQualificationRelu): boolean {
  const positions = corps.positions;
  const cle = (i: number) => `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`;
  const aretes = new Map<string, IncidenceArete<number>>();
  for (let i = 0; i < corps.triangles.length; i += 3) {
    const a = corps.triangles[i]!, b = corps.triangles[i + 1]!, c = corps.triangles[i + 2]!;
    if (!ajouterIncidence(aretes, [a, b], cle) || !ajouterIncidence(aretes, [b, c], cle) ||
      !ajouterIncidence(aretes, [c, a], cle)) return false;
  }
  return [...aretes.values()].every(a => a.double);
}

/** Les arêtes intérieures d'une face triangulée sont partagées en sens contraires. */
function frontiereFace(corps: ObjetIfcQualificationRelu, z: number): { bords: Cote[]; aireM2: number } | null {
  const points = corps.positions;
  const p = (i: number) => ({ x: points[3 * i]!, y: points[3 * i + 1]! });
  const surFace = (i: number) => Math.abs(points[3 * i + 2]! - z) <= PAS_COORDONNEE_IFC;
  const clePoint = (q: PointPlan) => `${q.x},${q.y}`;
  const aretes = new Map<string, IncidenceArete<PointPlan>>();
  let surface = 0;
  let orientationFace = 0;
  for (let i = 0; i < corps.triangles.length; i += 3) {
    const indices = corps.triangles.slice(i, i + 3);
    if (!indices.every(surFace)) continue;
    const a = p(indices[0]!), b = p(indices[1]!), c = p(indices[2]!);
    const deuxAires = orientation(a, b, c);
    const sensFace = Math.sign(deuxAires);
    if (sensFace === 0 || (orientationFace && sensFace !== orientationFace)) return null;
    orientationFace = sensFace;
    surface += Math.abs(deuxAires) / 2;
    if (!cotes([a, b, c]).every(cote => ajouterIncidence(aretes, cote, clePoint))) return null;
  }
  const bords = [...aretes.values()].filter(a => !a.double).map(a => a.cote);
  return surface > 0 && Number.isFinite(surface) && bords.length ? { bords, aireM2: surface } : null;
}

/** Vérifie sur chaque côté l'union des intervalles collinéaires, quelle que soit leur subdivision. */
function couvre(cote: Cote, segments: readonly Cote[]): boolean {
  const [a, b] = cote;
  const l = longueur(cote);
  if (l <= PAS_COORDONNEE_IFC) return false;
  const tol = PAS_COORDONNEE_IFC / l;
  const t = (p: PointPlan) => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l);
  const intervalles: [number, number][] = [];
  for (const [p, q] of segments) {
    if (Math.abs(orientation(a, b, p)) > PAS_COORDONNEE_IFC * l || Math.abs(orientation(a, b, q)) > PAS_COORDONNEE_IFC * l) continue;
    const debut = t(p), fin = t(q);
    const min = Math.max(0, Math.min(debut, fin));
    const max = Math.min(1, Math.max(debut, fin));
    if (max > min) intervalles.push([min, max]);
  }
  let atteint = 0;
  for (const [debut, fin] of intervalles.sort((a, b) => a[0] - b[0])) {
    if (debut > atteint + tol || debut < atteint - tol) return false;
    atteint = Math.max(atteint, fin);
  }
  return atteint >= 1 - tol;
}

/** Un triangle latéral a deux sommets sur un même plateau. Son arête horizontale
 * doit en border la face et sa projection entière suivre cette même rive, même subdivisée. */
function flancsVerticaux(corps: ObjetIfcQualificationRelu, bas: number, basse: readonly Cote[], haute: readonly Cote[]): boolean {
  const { positions, triangles } = corps;
  const enBas = (i: number) => Math.abs(positions[3 * i + 2]! - bas) <= PAS_COORDONNEE_IFC;
  const point = (i: number) => ({ x: positions[3 * i]!, y: positions[3 * i + 1]! });
  const cle = (p: PointPlan, q: PointPlan) => `${p.x},${p.y}|${q.x},${q.y}`;
  // Le flanc et le plateau parcourent leur arête commune en sens inverses.
  const indexer = (rives: readonly Cote[]) => new Set(rives.map(([p, q]) => cle(q, p)));
  const bordBas = indexer(basse), bordHaut = indexer(haute);
  for (let i = 0; i < triangles.length; i += 3) {
    const t = triangles.slice(i, i + 3);
    if (t.every(enBas) || !t.some(enBas)) continue;
    const horizontal = t.findIndex((v, k) => enBas(v) === enBas(t[(k + 1) % 3]!));
    const u = t[horizontal]!;
    const a = point(u), b = point(t[(horizontal + 1) % 3]!), c = point(t[(horizontal + 2) % 3]!);
    const inferieur = enBas(u);
    if (!(inferieur ? bordBas : bordHaut).delete(cle(a, b))) return false;
    if (Math.abs(orientation(a, b, c)) > PAS_COORDONNEE_IFC * longueur([a, b])) return false;
    if (distanceAuSegment(plan(c), plan(a), plan(b)) <= PAS_COORDONNEE_IFC) continue;
    const projection: Cote = longueur([a, c]) > longueur([b, c]) ? [a, c] : [b, c];
    if (!couvre(projection, inferieur ? basse : haute)) return false;
  }
  return bordBas.size === 0 && bordHaut.size === 0;
}

function relireFaces(corps: ObjetIfcQualificationRelu, bas: number, haut: number) {
  const tol = PAS_COORDONNEE_IFC;
  if (haut - bas <= 2 * tol || !corpsFerme(corps)) return null;
  for (let i = 2; i < corps.positions.length; i += 3) {
    const z = corps.positions[i]!;
    if (Math.abs(z - bas) > tol && Math.abs(z - haut) > tol) return null;
  }
  const basse = frontiereFace(corps, bas), haute = frontiereFace(corps, haut);
  return basse && haute ? [basse, haute] as const : null;
}

/** Qualifie une dalle à partir de son attestation et de l'IFC Planche effectivement exporté. */
export function qualifierDalleIfc(lecteur: ReturnType<typeof creerLecteurQualificationIfc>, demande: DemandeDalleIfc,
  attestation: AttestationDalleIfc | null): QualificationDalleIfc {
  const { source, occurrenceId } = demande;
  const lu = attestation && lireContour(attestation.contour);
  const preuve = attestation && { ...attestation, contour: lu!.contour };
  const requete = { ...demande, classe: "IfcSlab" };
  const identite = lecteur.lireIdentite(requete);
  const base = { source, occurrenceId, globalId: identite.globalId, niveauId: identite.niveauId,
    fonction: null, epaisseurM: null, aireBruteM2: null, aireVidesM2: null, aireNetteM2: null };
  const motifs: MotifQualificationDalleIfc[] = [];
  if (!identite.ok) motifs.push(identite.motif);
  if (!preuve || !source.piece.trim() || !source.revision.trim() || !source.dalleId.trim() ||
    preuve.source.piece !== source.piece || preuve.source.revision !== source.revision || preuve.source.dalleId !== source.dalleId ||
    preuve.occurrenceId !== occurrenceId || preuve.niveauId !== demande.niveau?.id) {
    return { ...base, motifsHote: [], motifs: [...motifs, "preuve-non-concordante"], trous: [] };
  }
  const repetes = lu!.sommetsRepetes ? { sommetsRepetes: lu!.sommetsRepetes } : {};
  const motifsHote = motifsContour(preuve.contour);
  const hoteValide = preuve.contour.ferme && motifsHote.length === 0;
  if (!hoteValide) motifs.push("hote-invalide");
  const trous = controlerTrous(preuve, hoteValide);
  for (const t of trous) for (const motif of t.motifs) if (!motifs.includes(motif)) motifs.push(motif);
  const { altitudeBaseM: bas, epaisseurM } = preuve;
  if (bas === null || epaisseurM === null || !Number.isFinite(bas) || !Number.isFinite(epaisseurM) || epaisseurM <= 0) {
    motifs.push("epaisseur-non-attestee");
    return { ...base, ...repetes, motifsHote, motifs, trous };
  }
  if (motifs.length) return { ...base, ...repetes, motifsHote, motifs, trous };
  const relu = lecteur.lire(requete);
  if (!relu.ok) return { ...base, ...repetes, motifsHote, motifs: [relu.motif], trous };
  const faces = relireFaces(relu.corps, bas, bas + epaisseurM);
  if (!faces) return { ...base, ...repetes, motifsHote, motifs: ["corps-ifc-non-concordant"], trous };
  if (!flancsVerticaux(relu.corps, bas, faces[0].bords, faces[1].bords)) {
    return { ...base, ...repetes, motifsHote, motifs: ["flancs-non-verticaux"], trous };
  }
  const aireBruteM2 = aire(preuve.contour.points);
  const aires = preuve.trous.map(t => aire(t.points));
  const aireVidesM2 = aires.reduce((somme, a) => somme + a, 0);
  const aireNetteM2 = aireBruteM2 - aireVidesM2;
  const bords = cotes(preuve.contour.points).concat(preuve.trous.flatMap(t => cotes(t.points)));
  const toleranceAire = bords.reduce((acc, bord) => acc + longueur(bord) * PAS_COORDONNEE_IFC, 0);
  const conforme = faces.every(face => Math.abs(face.aireM2 - aireNetteM2) <= toleranceAire &&
    bords.every(c => couvre(c, face.bords)) && face.bords.every(c => couvre(c, bords)));
  if (aireNetteM2 <= 0 || !conforme) {
    return { ...base, ...repetes, epaisseurM, motifsHote, motifs: ["corps-ifc-non-concordant"], trous };
  }
  return { ...base, ...repetes, epaisseurM, aireBruteM2, aireVidesM2, aireNetteM2, motifsHote, motifs,
    trous: trous.map((t, i) => ({ ...t, aireM2: aires[i]! })) };
}

/** Lie le relevé au même instantané Planche que son IFC, en faisant écrire les octets par l'exporteur stock. */
export function creerReleveDallesIfc(modele: Modele, options: OptionsExportIfcStructure) {
  const schemaIfc = options.schema;
  const ecrit = exporterIfcStructure(modele, options);
  const lecteur = creerLecteurQualificationIfc(ecrit.contenu, lireIfcStructure);
  const idsEcrits = new Set(ecrit.globalIds);
  const parGlobalId = new Map<string, { occurrenceId: Id; niveau: DemandeQualificationIfc["niveau"] } | null>();
  for (const occ of Object.values(modele.racine.occurrences)) {
    const globalId = occ.ifc?.globalId ?? guidIfc(`objet|${occ.id}`);
    parGlobalId.set(globalId, parGlobalId.has(globalId) ? null : {
      occurrenceId: occ.id, niveau: niveauEcrit(modele.annotations?.niveaux, occ.niveau),
    });
  }

  function qualifier(demande: DemandeDalleIfc, preuve: AttestationDalleIfc | null):
  QualificationDalleIfc & { schemaIfc: OptionsExportIfcStructure["schema"] } {
    const { globalId, occurrenceId, source, niveau } = demande;
    const ecriture = parGlobalId.get(globalId);
    if (!idsEcrits.has(globalId) || ecriture?.occurrenceId !== occurrenceId ||
      !niveau || ecriture.niveau?.id !== niveau.id || ecriture.niveau.altitude !== niveau.altitude) {
      return { source, occurrenceId, globalId: null, niveauId: niveau?.id ?? null, fonction: null, epaisseurM: null,
        aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, motifsHote: [],
        motifs: ["lien-ifc-non-concordant"], trous: [], schemaIfc };
    }
    return { ...qualifierDalleIfc(lecteur, { ...demande, niveau: ecriture.niveau }, preuve), schemaIfc };
  }

  return { contenu: ecrit.contenu, globalIds: ecrit.globalIds, qualifier };
}
