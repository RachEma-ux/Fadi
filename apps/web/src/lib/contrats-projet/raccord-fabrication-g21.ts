import {
  encombrementImpression, solideDuRelief, versDessin, type GrilleRelief, type Triplet,
} from "@parcours/sandbox-planche-model";
import { canonique } from "@parcours/geodata-model";
import { comparerSiteK1, type RepereDessinK1 } from "./comparaison-k1";
import { lireContratK1, type ContratK1, type PorteeK1 } from "./contrat-geodata-k1";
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
