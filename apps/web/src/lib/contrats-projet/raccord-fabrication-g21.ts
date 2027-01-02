import {
  analyserDecoupe, classerDecales, contoursStrateMm, encombrementImpression, gravureSuivante, lacunesRelief, solideDuRelief, stratesDuRelief, tailleDecoupeMm,
  versDessin, type AnalyseDecoupe, type GrilleRelief, type TraceDecoupe, type Triplet,
} from "@parcours/sandbox-planche-model";
import { canonique } from "@parcours/geodata-model";
import { comparerSiteK1, type RepereDessinK1 } from "./comparaison-k1";
import { lireContratK1, type ContratK1, type PorteeK1, type VersionK1 } from "./contrat-geodata-k1";
import { controlerFabricationG21, type RaccordG21, type ResultatG21 } from "./fabrication-geodata-g21";
import { demandeK1, type RelireK1 } from "./lecture-k1";
import { grilleDuRecuK1, recuDuTerrainK1, type RecuTerrainNumeriqueK1 } from "./recu-terrain-k1";

/**
 * G21-a (22.12.2026) : impression 3D du relief d'un site, raccord entre le contrôle G21 (contrat GeoData) et
 * l'impression 3D de la Planche (F22). Vit ici parce que GeoData n'importe jamais la Planche.
 *
 * Règles du visa : la fabrication demande les droits export et téléchargement, relus au serveur au moment du contrôle
 * (la relecture K1 les exige pour la version du relief) ; le site du document relu est comparé à celui du dessin ;
 * l'épaisseur du socle est saisie, sans valeur par défaut ; un relief à lacunes est refusé avec le nombre de points
 * manquants ; le bilan se calcule ici, dans la Planche. Un refus des droits par le serveur se signale par `droits`.
 */
export interface DemandeReliefG21 {
  readonly echelle: number;
  readonly plateauMm: Triplet;
  readonly seuilMm: number;
  readonly socleMm: number;
}

export type ResultatReliefG21 = ResultatG21
  | { readonly ok: false; readonly motif: "socle" | "document" | "annule" };

/**
 * Grille du relief relu, en mètres du dessin ; une lacune reste `null`. `null` si le relevé n'est pas celui du document
 * (site, version, produit, système vertical, positions) : ce que la vue 3D écarte ne se fabrique pas.
 */
export function grilleReliefK1(contrat: ContratK1, recu: RecuTerrainNumeriqueK1): GrilleRelief | null {
  const { site, repere, terrain } = contrat;
  if (!terrain || !recuDuTerrainK1(recu, terrain, site.empreinte)) return null;
  return grilleDuRecuK1(repere, terrain, recu);
}

/** Raccord du mode impression : le solide fermé du relief, puis l'encombrement F22 sur le plateau. */
export function raccordReliefG21(grille: GrilleRelief, socleMm: number): RaccordG21 {
  return {
    contours: () => null,
    decoupe: () => null,
    relief: () => grille.map(rang => rang.map(p => p as { x: number; y: number; z: number })),
    impression: (_relief, plateauMm, echelle, seuilMm) => {
      const solide = solideDuRelief(grille, socleMm * echelle / 1000);
      if (!solide.ok) return null;
      const enc = encombrementImpression([solide.maillage], [plateauMm[0], plateauMm[1], plateauMm[2]], echelle);
      if (!enc.ok) return null;
      // Le solide contient le socle plein sous tout le relief : sa paroi la plus mince est le plus petit des trois
      // côtés imprimés du socle (épaisseur saisie, largeur, longueur). Les reliefs fins du dessus (crêtes) ne sont pas
      // mesurés : le résumé le dit (« relief fin non évalué »).
      const [largeur, longueur] = enc.dimensionsMm;
      return { dimensionsMm: enc.dimensionsMm, depasse: enc.depasse,
        epaisseursConformes: socleMm >= seuilMm && (largeur ?? 0) >= seuilMm && (longueur ?? 0) >= seuilMm };
    },
  };
}

/** Relief relu au serveur et prêt à fabriquer, ou le motif du refus. */
type LectureReliefG21 =
  | { readonly ok: true; readonly grille: GrilleRelief; readonly contrat: ContratK1; readonly brut: unknown; readonly portee: PorteeK1 }
  | { readonly ok: false; readonly motif: "annule" | "droits" | "document" | "terrain" | "site" }
  | { readonly ok: false; readonly motif: "couverture"; readonly manquants: number; readonly total: number };

/**
 * Relit le document K1 au serveur (droits courants compris) et le compare au fichier et au dessin. Aucune valeur du
 * fichier n'entre dans le calcul : la grille vient de la relecture. Une altitude absente est une lacune, jamais comblée.
 */
async function lireReliefG21(brut: unknown, dessin: RepereDessinK1 | null, relire: RelireK1, signal: AbortSignal, refusDroits: (erreur: unknown) => boolean): Promise<LectureReliefG21> {
  let reponse: { contrat: unknown; portee: PorteeK1; recu: RecuTerrainNumeriqueK1 | null; qualification: { nomsVerticaux?: readonly string[] } | null };
  try {
    reponse = await relire(demandeK1(brut), signal) as typeof reponse;
  } catch (erreur) {
    return { ok: false, motif: signal.aborted ? "annule" : refusDroits(erreur) ? "droits" : "document" };
  }
  const { contrat, portee, recu, qualification } = reponse;
  const relu = lireContratK1(contrat, portee), fichier = lireContratK1(brut, portee);
  if (!relu.ok || !fichier.ok || canonique(relu.contrat) !== canonique(fichier.contrat)) return { ok: false, motif: "document" };
  const t = relu.contrat.terrain;
  if (!t || !recu) return { ok: false, motif: "terrain" };
  const comparaison = comparerSiteK1(relu.contrat.repere, dessin, { nomsVerticaux: [t.systemeVertical, ...qualification?.nomsVerticaux ?? []] });
  if (comparaison.etat !== "conforme") return { ok: false, motif: "site" };
  const grille = grilleReliefK1(relu.contrat, recu);
  if (!grille) return { ok: false, motif: "document" };
  // Une altitude absente à la relecture (ou un point non couvert du document) est une lacune : refus avec son nombre.
  const { manquants, total } = lacunesRelief(grille);
  if (manquants > 0) return { ok: false, motif: "couverture", manquants, total };
  return { ok: true, grille, contrat: relu.contrat, brut: contrat, portee };
}

/** Contrôle l'impression du relief relu : solide fermé, plateau, socle. */
export async function controlerReliefG21(brut: unknown, dessin: RepereDessinK1 | null, demande: DemandeReliefG21,
  relire: RelireK1, signal: AbortSignal, refusDroits: (erreur: unknown) => boolean,
): Promise<{ readonly resultat: ResultatReliefG21; readonly grille: GrilleRelief | null }> {
  if (!(Number.isFinite(demande.socleMm) && demande.socleMm > 0)) return { resultat: { ok: false, motif: "socle" }, grille: null };
  const lu = await lireReliefG21(brut, dessin, relire, signal, refusDroits);
  if (!lu.ok) return { resultat: lu, grille: null };
  const { grille, brut: contrat, portee } = lu;
  const resultat = controlerFabricationG21(contrat, portee,
    { mode: "impression", echelle: demande.echelle, plateauMm: demande.plateauMm, seuilMm: demande.seuilMm },
    // Les droits export et téléchargement viennent d'être relus au serveur pour cette version : la relecture a réussi.
    () => true, raccordReliefG21(grille, demande.socleMm));
  return { resultat, grille };
}

/**
 * GWS-274, GWS-290 (E65) : relief du site découpé en strates d'une matière. Même relecture et mêmes droits que
 * l'impression 3D. Épaisseur et largeur du trait saisies, jamais fournies ; chaque contour coupé est décalé de la moitié
 * du trait hors de la pièce par le moteur de sections partagé, chargé au contrôle.
 */
export interface DemandeStratesG21 {
  readonly echelle: number;
  readonly plateauMm: readonly [number, number];
  readonly epaisseurMm: number;
  readonly traitMm: number;
  readonly largeurMinMm: number;
}
export interface AnalyseStrates {
  readonly strates: readonly { readonly numero: number; readonly traces: readonly TraceDecoupe[] }[];
  /** Taille de la pièce finie ; la ligne coupée dépasse d'un demi-trait de chaque côté. */
  readonly tailleMm: readonly [number, number];
  readonly empriseM: readonly [number, number];
  /** Hauteur réelle d'une strate et altitude du bas de la première, dans le système vertical du relief. */
  readonly epaisseurM: number;
  readonly altitudeBasM: number;
  readonly systemeVertical: string;
  readonly points: number;
  /** Pièces partout plus étroites que la largeur minimale saisie : dites, jamais retirées. */
  readonly piecesFines: { readonly nombre: number; readonly premiere: number } | null;
}
export type ResultatStratesG21 = { readonly ok: true } | Exclude<LectureReliefG21, { ok: true }>
  | { readonly ok: false; readonly motif: "saisie" | "plateau" | "controle" }
  | { readonly ok: false; readonly motif: "nombre"; readonly nombre: number; readonly max: number };
export interface ControleStratesG21 { readonly resultat: ResultatStratesG21; readonly analyse: AnalyseStrates | null }

/** La compensation ne doit supprimer ni trou ni pièce, ni réunir deux pièces. */
export function memeRepartitionDesTrous(finis: readonly number[], coupes: readonly number[]): boolean {
  const avant = [...finis].sort((a, b) => a - b), apres = [...coupes].sort((a, b) => a - b);
  return avant.length === apres.length && avant.every((nombre, index) => nombre === apres[index]);
}

export async function controlerStratesG21(brut: unknown, dessin: RepereDessinK1 | null, demande: DemandeStratesG21,
  relire: RelireK1, signal: AbortSignal, refusDroits: (erreur: unknown) => boolean): Promise<ControleStratesG21> {
  const refus = (resultat: ResultatStratesG21): ControleStratesG21 => ({ resultat, analyse: null });
  const { echelle, plateauMm, epaisseurMm, traitMm, largeurMinMm } = demande;
  if (![echelle, ...plateauMm, epaisseurMm, traitMm, largeurMinMm].every((v) => Number.isFinite(v) && v > 0)) return refus({ ok: false, motif: "saisie" });
  const lu = await lireReliefG21(brut, dessin, relire, signal, refusDroits);
  if (!lu.ok) return refus(lu);
  const { terrain, repere } = lu.contrat;
  if (!terrain || repere.zero === null) return refus({ ok: false, motif: "terrain" });
  const epaisseurM = epaisseurMm * echelle / 1000;
  const r = stratesDuRelief(lu.grille, epaisseurM);
  if (!r.ok) return refus(r.motif === "nombre" ? r : r.motif === "lacunes" ? { ok: false, motif: "couverture", manquants: r.manquants, total: r.total } : { ok: false, motif: "controle" });
  const { chargerManifold } = await import("../calcul/manifold");
  const M = await chargerManifold();
  if (signal.aborted) return refus({ ok: false, motif: "annule" });
  let fines = 0, premiere = 0;
  const strates: { numero: number; traces: TraceDecoupe[] }[] = [];
  for (const [i, s] of r.strates.entries()) {
    const libres: { delete(): void }[] = [], garder = <T extends { delete(): void }>(x: T): T => { libres.push(x); return x; };
    try {
      const finie = garder(new M.CrossSection(contoursStrateMm(s, echelle).map((c) => c.map((p) => [p.x, p.y] as [number, number])), "NonZero"));
      const coupee = garder(finie.offset(traitMm / 2, "Miter"));
      const piecesFinies = finie.decompose().map(garder), piecesCoupees = coupee.decompose().map(garder);
      if (!memeRepartitionDesTrous(piecesFinies.map((x) => x.toPolygons().length - 1), piecesCoupees.map((x) => x.toPolygons().length - 1)))
        return refus({ ok: false, motif: "controle" });
      const n = piecesFinies.filter((piece) => garder(piece.offset(-largeurMinMm / 2, "Miter")).isEmpty()).length;
      if (n > 0 && fines === 0) premiere = s.numero;
      fines += n;
      const suivante = r.strates[i + 1];
      const traces: TraceDecoupe[] = [
        ...classerDecales(coupee.toPolygons().map((c) => c.map(([x, y]) => ({ x, y })))).map((c) => ({ ...c, ferme: true })),
        ...(suivante ? gravureSuivante(suivante, echelle, r.empriseM) : []).map((g) => ({ ...g, classe: "gravure" as const })),
      ];
      strates.push({ numero: s.numero, traces });
    } finally { for (const x of libres) x.delete(); }
  }
  if (strates.some((s) => !s.traces.some((t) => t.classe === "exterieure"))) return refus({ ok: false, motif: "controle" });
  const tailleMm = tailleDecoupeMm(r.empriseM, echelle);
  const analyse: AnalyseStrates = { strates, tailleMm, empriseM: r.empriseM, epaisseurM, altitudeBasM: r.basM + repere.zero, systemeVertical: terrain.systemeVertical,
    points: lu.grille.length * lu.grille[0]!.length, piecesFines: fines > 0 ? { nombre: fines, premiere } : null };
  const tient = tailleMm[0] + traitMm <= plateauMm[0] && tailleMm[1] + traitMm <= plateauMm[1];
  return { resultat: tient ? { ok: true } : { ok: false, motif: "plateau" }, analyse };
}

/**
 * G21-b (22.12.2026) : découpe laser des contours d'une couche du contexte K1. Les contours viennent de la route
 * `POST /geodata/api/terrain/k1/contours` (six usages relus, découpe à l'emprise du site au serveur) ; ils sont convertis
 * en mètres du dessin par `versDessin`, puis analysés dans la Planche (`analyserDecoupe`). Rien n'est réparé ni fusionné.
 */
export interface DemandeContoursG21 {
  readonly versionId: string;
  readonly empreinteVersion: string;
  readonly echelle: number;
  readonly plateauMm: readonly [number, number];
  readonly largeurMinMm: number;
}

export interface ReponseContoursK1 {
  readonly versionId: string; readonly empreinteVersion: string;
  readonly titre: string | null; readonly licence: string | null; readonly attribution: string | null;
  readonly emprise: readonly (readonly [number, number])[];
  readonly polygones: readonly (readonly (readonly (readonly [number, number])[])[])[];
  readonly nonDecoupes: number; readonly invalides: number;
}

export type RelireContoursK1 = (demande: { document: ReturnType<typeof demandeK1>; versionId: string; empreinteVersion: string }, signal: AbortSignal) => Promise<unknown>;

export type ResultatContoursG21 = ResultatG21
  | { readonly ok: false; readonly motif: "document" | "annule" | "volume" | "vide" | "hors-contexte" | "bande" }
  | { readonly ok: false; readonly motif: "ouverts"; readonly ouverts: number; readonly total: number }
  | { readonly ok: false; readonly motif: "invalides"; readonly invalides: number };

export interface ControleContoursG21 {
  readonly resultat: ResultatContoursG21;
  readonly analyse: Extract<AnalyseDecoupe, { ok: true }> | null;
  readonly couche: Pick<ReponseContoursK1, "titre" | "licence" | "attribution" | "nonDecoupes" | "invalides"> | null;
}

/** Raccord du mode laser : contours analysés, taille découpée dans le repère de la pièce. */
export function raccordContoursG21(analyse: Extract<AnalyseDecoupe, { ok: true }>): RaccordG21 {
  return {
    contours: () => analyse.contours.map((c) => ({ classe: c.classe, points: [...c.points, c.points[0]!] })),
    decoupe: (_contours, _profil, echelle) => {
      const [largeur, hauteur] = tailleDecoupeMm(analyse.empriseM, echelle);
      return { largeur, hauteur };
    },
    relief: () => null,
    impression: () => null,
  };
}

/**
 * Relit le document K1 (comparé au fichier et au dessin), puis les contours de la version choisie au serveur, et
 * contrôle la découpe : contours fermés, plateau, bande la plus fine. Les contacts et les bords coupés sont dits, pas refusés.
 */
export async function controlerContoursG21(brut: unknown, dessin: RepereDessinK1 | null, demande: DemandeContoursG21,
  relire: RelireK1, relireContours: RelireContoursK1, signal: AbortSignal, refusDroits: (erreur: unknown) => boolean,
  refusVolume: (erreur: unknown) => boolean,
): Promise<ControleContoursG21> {
  const sans = (resultat: ResultatContoursG21): ControleContoursG21 => ({ resultat, analyse: null, couche: null });
  const echec = (erreur: unknown) => sans(signal.aborted ? { ok: false, motif: "annule" } : { ok: false, motif: refusDroits(erreur) ? "droits" : "document" });
  let reponse: { contrat: unknown; portee: PorteeK1; qualification: { nomsVerticaux?: readonly string[] } | null };
  try { reponse = await relire(demandeK1(brut), signal) as typeof reponse; } catch (e) { return echec(e); }
  const relu = lireContratK1(reponse.contrat, reponse.portee), fichier = lireContratK1(brut, reponse.portee);
  if (!relu.ok || !fichier.ok || canonique(relu.contrat) !== canonique(fichier.contrat)) return sans({ ok: false, motif: "document" });
  const k = relu.contrat;
  const verticaux = [k.terrain?.systemeVertical, ...reponse.qualification?.nomsVerticaux ?? []].filter((v): v is string => typeof v === "string");
  const comparaison = comparerSiteK1(k.repere, dessin, { nomsVerticaux: verticaux });
  if (comparaison.etat !== "conforme") return sans({ ok: false, motif: "site" });
  const source = k.contexte.map((i) => k.site.sources[i]!).find((s) => s.versionId === demande.versionId && s.empreinteVersion === demande.empreinteVersion);
  if (!source) return sans({ ok: false, motif: "hors-contexte" });
  let c: ReponseContoursK1;
  try {
    c = await relireContours({ document: demandeK1(brut), versionId: demande.versionId, empreinteVersion: demande.empreinteVersion }, signal) as ReponseContoursK1;
  } catch (e) {
    if (!signal.aborted && refusVolume(e)) return sans({ ok: false, motif: "volume" });
    return echec(e);
  }
  if (c.versionId !== demande.versionId || c.empreinteVersion !== demande.empreinteVersion) return sans({ ok: false, motif: "document" });
  const couche = { titre: c.titre, licence: c.licence, attribution: c.attribution, nonDecoupes: c.nonDecoupes, invalides: c.invalides };
  if (c.invalides > 0) return { resultat: { ok: false, motif: "invalides", invalides: c.invalides }, analyse: null, couche };
  const emplacement = { longitude: k.repere.origine.lon, latitude: k.repere.origine.lat, nord: k.repere.nord };
  const enDessin = ([lon, lat]: readonly [number, number]) => versDessin(emplacement, lon, lat);
  const analyse = analyserDecoupe(c.polygones.map((p) => p.map((a) => a.map(enDessin))), c.emprise.map(enDessin));
  if (!analyse.ok) return { resultat: analyse.motif === "vide" ? { ok: false, motif: "vide" } : { ok: false, motif: "ouverts", ouverts: analyse.ouverts, total: analyse.total }, analyse: null, couche };
  const resultat = controlerFabricationG21(reponse.contrat, reponse.portee,
    { mode: "laser", source: { versionId: source.versionId, empreinteVersion: source.empreinteVersion } as VersionK1, echelle: demande.echelle, profil: "laser" },
    // Les six usages de la version viennent d'être relus au serveur : la lecture des contours a réussi.
    () => true, raccordContoursG21(analyse));
  if (!resultat.ok) return { resultat, analyse, couche };
  const [l, h] = tailleDecoupeMm(analyse.empriseM, demande.echelle);
  if (l > demande.plateauMm[0] || h > demande.plateauMm[1]) return { resultat: { ok: false, motif: "plateau" }, analyse, couche };
  if (analyse.bandeM !== null && analyse.bandeM * 1000 / demande.echelle < demande.largeurMinMm) return { resultat: { ok: false, motif: "bande" }, analyse, couche };
  return { resultat, analyse, couche };
}
