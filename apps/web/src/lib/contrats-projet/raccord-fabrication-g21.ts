import {
  analyserDecoupe, encombrementImpression, solideDuRelief, tailleDecoupeMm, versDessin, type AnalyseDecoupe, type GrilleRelief, type Triplet,
} from "@parcours/sandbox-planche-model";
import { canonique } from "@parcours/geodata-model";
import { comparerSiteK1, type RepereDessinK1 } from "./comparaison-k1";
import { lireContratK1, type ContratK1, type PorteeK1, type VersionK1 } from "./contrat-geodata-k1";
import { controlerFabricationG21, type RaccordG21, type ResultatG21 } from "./fabrication-geodata-g21";
import { demandeK1, type RelireK1 } from "./lecture-k1";
import type { RecuTerrainNumeriqueK1 } from "./tuilage-k1-traitements";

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

/** Grille du relief relu, en mètres du dessin ; une lacune reste `null`. */
export function grilleReliefK1(contrat: ContratK1, recu: RecuTerrainNumeriqueK1): GrilleRelief | null {
  const { repere, terrain } = contrat;
  if (!terrain || repere.zero === null || recu.profils.length !== terrain.profils.length) return null;
  const emplacement = { longitude: repere.origine.lon, latitude: repere.origine.lat, nord: repere.nord };
  const zero = repere.zero;
  const grille: ({ x: number; y: number; z: number } | null)[][] = [];
  for (let i = 0; i < terrain.profils.length; i++) {
    const attendu = terrain.profils[i]!, lu = recu.profils[i];
    if (!lu || lu.length !== attendu.length) return null;
    grille.push(attendu.map((p, j) => {
      const q = lu[j]!;
      return q.altitude === null || !p.couverte ? null : { ...versDessin(emplacement, p.lon, p.lat), z: q.altitude - zero };
    }));
  }
  return grille;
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

/**
 * Relit le document K1 au serveur (droits courants compris), le compare au fichier et au dessin, puis contrôle
 * l'impression du relief. Aucune valeur du fichier n'entre dans le calcul : la grille vient de la relecture.
 */
export async function controlerReliefG21(brut: unknown, dessin: RepereDessinK1 | null, demande: DemandeReliefG21,
  relire: RelireK1, signal: AbortSignal, refusDroits: (erreur: unknown) => boolean,
): Promise<{ readonly resultat: ResultatReliefG21; readonly grille: GrilleRelief | null }> {
  if (!(Number.isFinite(demande.socleMm) && demande.socleMm > 0)) return { resultat: { ok: false, motif: "socle" }, grille: null };
  let reponse: { contrat: unknown; portee: PorteeK1; recu: RecuTerrainNumeriqueK1 | null; qualification: { nomsVerticaux?: readonly string[] } | null };
  try {
    reponse = await relire(demandeK1(brut), signal) as typeof reponse;
  } catch (erreur) {
    if (signal.aborted) return { resultat: { ok: false, motif: "annule" }, grille: null };
    return { resultat: { ok: false, motif: refusDroits(erreur) ? "droits" : "document" }, grille: null };
  }
  const { contrat, portee, recu, qualification } = reponse;
  const relu = lireContratK1(contrat, portee), fichier = lireContratK1(brut, portee);
  if (!relu.ok || !fichier.ok || canonique(relu.contrat) !== canonique(fichier.contrat)) return { resultat: { ok: false, motif: "document" }, grille: null };
  const t = relu.contrat.terrain;
  if (!t || !recu) return { resultat: { ok: false, motif: "terrain" }, grille: null };
  const comparaison = comparerSiteK1(relu.contrat.repere, dessin, { nomsVerticaux: [t.systemeVertical, ...qualification?.nomsVerticaux ?? []] });
  if (comparaison.etat !== "conforme") return { resultat: { ok: false, motif: "site" }, grille: null };
  const grille = grilleReliefK1(relu.contrat, recu);
  if (!grille) return { resultat: { ok: false, motif: "document" }, grille: null };
  // Une altitude absente à la relecture (ou un point non couvert du document) est une lacune : refus avec son nombre.
  const total = grille.reduce((n, rang) => n + rang.length, 0);
  const manquants = grille.reduce((n, rang) => n + rang.filter((p) => p === null).length, 0);
  if (manquants > 0) return { resultat: { ok: false, motif: "couverture", manquants, total }, grille: null };
  const resultat = controlerFabricationG21(contrat, portee,
    { mode: "impression", echelle: demande.echelle, plateauMm: demande.plateauMm, seuilMm: demande.seuilMm },
    // Les droits export et téléchargement viennent d'être relus au serveur pour cette version : la relecture a réussi.
    () => true, raccordReliefG21(grille, demande.socleMm));
  return { resultat, grille };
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
