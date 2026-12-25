/**
 * Registre des commandes de la Planche (lot 9, EX-CMD-01) : toutes les commandes livrées (objets, contexte, lien,
 * Navigateur, vue, débit, pièce) dans une seule liste — identifiant stable, icône, libellé, raccourci, famille — et une
 * seule résolution du clavier. Identifiant, famille, icône, raccourci et ordre viennent du registre unique du Sandbox
 * (`REGISTRE_SANDBOX`, lot 2) ; seul le libellé (clé du catalogue de messages) vient des listes de chaque famille. Les
 * barres, « Outils ▾ », le menu et le clavier lisent ces mêmes entrées ; l'exécution et la disponibilité restent celles
 * de chaque famille (aucune logique d'opération dupliquée ici). Sans React ni DOM.
 */
import { ENTREE_DEUX_TEMPS, entreesSandbox, FAMILLES_DEUX_TEMPS, normaliserRaccourci, secondTemps, texteRecherche, troisTemps, type FamilleCommandeSandbox, type FamilleDeuxTemps, type Pictogramme } from "@parcours/sandbox-planche-model";
import type { CleMessage } from "../messages";
import { COMMANDE_CHIFFRAGE, COMMANDE_PROFILS_RENDU_REGISTRE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, COMMANDES_LISTE_VOLUME, COMMANDES_CONTEXTE, COMMANDES_CONTROLE, COMMANDES_DEBIT, COMMANDES_DECOUPE, COMMANDES_DYNAMIQUE, COMMANDES_EMPLACEMENT, COMMANDES_NAVIGATEUR, COMMANDES_NIVEAUX, COMMANDES_LOCAUX, COMMANDES_METRES, COMMANDES_NUMEROTATION, COMMANDES_MUR, COMMANDES_PLAN, COMMANDES_FEUILLES, COMMANDES_ACCROCHAGE, COMMANDES_RESERVES, COMMANDES_ENVELOPPE, COMMANDES_CONSULTATION, COMMANDES_FONDS, COMMANDES_REFERENCES, COMMANDES_PDF, COMMANDES_DXF, COMMANDES_TRAVAUX, COMMANDES_BALISE, COMMANDES_SCENE, COMMANDES_GABARIT, COMMANDES_ECHANGE, COMMANDES_VERSION, COMMANDES_MODELISATION, COMMANDES_IFC, COMMANDES_FABRICANT, COMMANDES_KML, COMMANDES_REDRESSEMENT, COMMANDES_SOLEIL, COMMANDES_TERRAIN, COMMANDES_VISIONNEUSE, COMMANDES_LOT, COMMANDES_NUAGE, COMMANDES_TELEMETRE, COMMANDES_PLAN_DE_VOL, COMMANDES_SCENE_PRESENTATION, COMMANDES_LECTEUR, COMMANDES_PUBLICATION, COMMANDES_BIBLIOTHEQUE, COMMANDES_ELEVATIONS, COMMANDES_TYPES_MURS, COMMANDES_MENUISERIES, COMMANDES_EDITION_MUR, COMMANDES_SESSION_DESSIN, COMMANDES_REPETER, COMMANDES_RESEAUX, COMMANDES_FABRICATION, COMMANDES_MATIERES, COMMANDES_AGENTS, COMMANDES_HISTORIQUE, COMMANDES_RESERVATION, COMMANDES_REDUCTION_MAILLAGE, COMMANDES_VOLUME_BATIMENT, COMMANDES_MURS_SCAN, COMMANDES_CONGE, COMMANDES_SCRIPTS, COMMANDES_PIECE, COMMANDES_OBJETS, COMMANDES_VUE, COMMANDES_ATELIER_BOIS, COMMANDES_MACROS } from "./commandes-objets";
import { COMMANDES_REPERES } from "./commandes-reperes";
import { type Cle, raccourciClavier } from "./outils-planche";

export type FamilleCommande = FamilleCommandeSandbox;

export interface EntreeRegistre {
  readonly id: string;
  readonly famille: FamilleCommande;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  /** Raccourci canonique (forme du catalogue : « Alt+Maj+U »). */
  readonly raccourci: string;
}

/** Libellé de chaque commande livrée, par identifiant. */
const LIBELLES: ReadonlyMap<string, CleMessage> = new Map<string, CleMessage>([
  ...[...COMMANDES_ATELIER_BOIS, ...COMMANDES_OBJETS, ...COMMANDES_CONTEXTE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, ...COMMANDES_LISTE_VOLUME, ...COMMANDES_NAVIGATEUR, ...COMMANDES_VUE, ...COMMANDES_DEBIT, ...COMMANDES_DECOUPE, ...COMMANDES_PIECE, ...COMMANDES_REPERES, ...COMMANDES_CONTROLE, ...COMMANDES_DYNAMIQUE, ...COMMANDES_EMPLACEMENT, ...COMMANDES_SCRIPTS, ...COMMANDES_NIVEAUX, ...COMMANDES_LOCAUX, ...COMMANDES_METRES, ...COMMANDES_NUMEROTATION, ...COMMANDES_MUR, ...COMMANDES_PLAN, ...COMMANDES_FEUILLES, ...COMMANDES_ACCROCHAGE, ...COMMANDES_RESERVES, ...COMMANDES_ENVELOPPE, ...COMMANDES_CONSULTATION, ...COMMANDES_FONDS, ...COMMANDES_REFERENCES, ...COMMANDES_PDF, ...COMMANDES_DXF, ...COMMANDES_TRAVAUX, ...COMMANDES_BALISE, ...COMMANDES_SCENE, ...COMMANDES_GABARIT, ...COMMANDES_ECHANGE, ...COMMANDES_VERSION, ...COMMANDES_MODELISATION, ...COMMANDES_IFC, ...COMMANDES_FABRICANT, ...COMMANDES_KML, ...COMMANDES_REDRESSEMENT, ...COMMANDES_SOLEIL, ...COMMANDES_TERRAIN, ...COMMANDES_VISIONNEUSE, ...COMMANDES_LOT, ...COMMANDES_NUAGE, ...COMMANDES_TELEMETRE, ...COMMANDES_PLAN_DE_VOL, ...COMMANDES_SCENE_PRESENTATION, ...COMMANDES_LECTEUR, ...COMMANDES_PUBLICATION, ...COMMANDES_BIBLIOTHEQUE, ...COMMANDES_ELEVATIONS, ...COMMANDES_TYPES_MURS, ...COMMANDES_MENUISERIES, ...COMMANDES_EDITION_MUR, ...COMMANDES_REDUCTION_MAILLAGE, ...COMMANDES_VOLUME_BATIMENT, ...COMMANDES_MURS_SCAN, ...COMMANDES_CONGE, ...COMMANDES_SESSION_DESSIN, ...COMMANDES_MATIERES, ...COMMANDES_AGENTS, ...COMMANDES_HISTORIQUE, ...COMMANDES_RESERVATION, ...COMMANDES_REPETER, ...COMMANDES_RESEAUX, ...COMMANDES_FABRICATION, ...COMMANDES_MACROS].map((c) => [c.id, c.libelle] as const),
  [COMMANDE_CHIFFRAGE.id, COMMANDE_CHIFFRAGE.libelle],
  ["visite-virtuelle", "commande.visite-virtuelle"],
  [COMMANDE_PROFILS_RENDU_REGISTRE.id, COMMANDE_PROFILS_RENDU_REGISTRE.libelle],
]);

export const REGISTRE_COMMANDES: readonly EntreeRegistre[] = entreesSandbox("commande").map((e) => {
  const libelle = LIBELLES.get(e.id);
  if (!libelle || e.raccourci === null) throw new Error(`Registre du Sandbox : commande « ${e.id} » sans libellé ni raccourci`);
  return { id: e.id, famille: e.famille as FamilleCommande, picto: e.pictogramme, libelle, raccourci: e.raccourci };
});

/** Commande dont le raccourci correspond à l'événement clavier (touche physique relue sous Alt, macOS), sinon `null`. */
export function commandeDuClavier(c: Cle): EntreeRegistre | null {
  const r = raccourciClavier(c);
  if (!r) return null;
  return REGISTRE_COMMANDES.find((e) => normaliserRaccourci(e.raccourci) === r) ?? null;
}

/**
 * (Cas 4, lot C1, étape 2) Outils rangés dans une famille du menu par familles (« Ctrl+Maj+Espace, Maj+B, B » : Baie) :
 * la touche de la famille ouverte les choisit, la liste de la famille et la recherche les montrent.
 */
export const OUTILS_TROIS_TEMPS: readonly { readonly id: string; readonly raccourci: string }[] = entreesSandbox("outil").flatMap((e) => (e.raccourci !== null && troisTemps(e.raccourci) ? [{ id: e.id, raccourci: e.raccourci }] : []));

/** Commandes en deux temps (« Ctrl+Maj+Espace, R »), dans l'ordre du registre. */
export const COMMANDES_DEUX_TEMPS: readonly EntreeRegistre[] = REGISTRE_COMMANDES.filter((e) => secondTemps(e.raccourci) !== null);

/** Second temps : commande dont la seconde touche correspond à l'événement, sinon `null`. */
export function commandeDuSecondTemps(c: Cle): EntreeRegistre | null {
  // Cas 2, lot 8 : secondes touches en chiffres, lues sur la touche physique (AZERTY donne « & », Maj donne « ! »).
  const chiffre = c.code && /^(Digit|Numpad)[0-9]$/.test(c.code) ? c.code.slice(-1) : null;
  // Copie champ par champ : un KeyboardEvent étalé (`...e`) perd ses accesseurs (shiftKey, ctrlKey…).
  const r = raccourciClavier(chiffre ? { key: chiffre, code: c.code, ctrlKey: c.ctrlKey, shiftKey: c.shiftKey, altKey: c.altKey, ...(c.metaKey !== undefined ? { metaKey: c.metaKey } : {}) } : c);
  if (!r) return null;
  return COMMANDES_DEUX_TEMPS.find((e) => secondTemps(e.raccourci) === r) ?? null;
}

/** Touche lue au second ou au troisième temps : chiffres sur la touche physique, Ctrl et Alt ignorés (Maj gardé). */
function toucheDuTemps(c: Cle): string | null {
  const chiffre = c.code && /^(Digit|Numpad)[0-9]$/.test(c.code) ? c.code.slice(-1) : null;
  return raccourciClavier({ key: chiffre ?? c.key, ...(c.code !== undefined ? { code: c.code } : {}), ctrlKey: false, shiftKey: c.shiftKey, altKey: false }) || null;
}

/** Menu par familles (28 novembre 2026) : commandes en trois temps (« Ctrl+Maj+Espace, Maj+I, N »), dans l'ordre du registre. */
export const COMMANDES_TROIS_TEMPS: readonly EntreeRegistre[] = REGISTRE_COMMANDES.filter((e) => troisTemps(e.raccourci) !== null);
/**
 * Familles qui ont au moins une commande ou un outil : seules elles s'affichent dans l'encadré. (F02, 29 novembre 2026 :
 * la famille Modification ne range encore que des outils.)
 */
export const FAMILLES_AFFICHEES = FAMILLES_DEUX_TEMPS.filter((f) => [...COMMANDES_TROIS_TEMPS, ...OUTILS_TROIS_TEMPS].some((e) => troisTemps(e.raccourci)!.famille === f.id));
/** Famille dont la porte (Maj + lettre) correspond à l'événement au second temps, sinon `null`. */
/**
 * Familles affichées quand des commandes d'extensions installées passent aussi par le menu (protocole 1.8) : celles du
 * registre, plus celles où une extension range une commande, dans l'ordre des familles.
 */
export const famillesAvec = (extensions: readonly { readonly raccourci: string }[]): readonly (typeof FAMILLES_DEUX_TEMPS)[number][] =>
  FAMILLES_DEUX_TEMPS.filter((f) => FAMILLES_AFFICHEES.includes(f) || extensions.some((e) => troisTemps(e.raccourci)?.famille === f.id));
export function familleDeLaPorte(c: Cle, familles: readonly { readonly id: FamilleDeuxTemps; readonly porte: string }[] = FAMILLES_AFFICHEES): FamilleDeuxTemps | null {
  const r = toucheDuTemps(c);
  return (r ? familles.find((f) => f.porte === r)?.id : undefined) ?? null;
}
/** Commandes d'une famille, dans l'ordre du registre. */
export const commandesDeLaFamille = <T extends { readonly raccourci: string } = EntreeRegistre>(f: FamilleDeuxTemps, liste: readonly T[] = COMMANDES_TROIS_TEMPS as unknown as readonly T[]): readonly T[] =>
  liste.filter((e) => troisTemps(e.raccourci)?.famille === f);
/** Troisième temps : commande de la famille ouverte dont la touche correspond à l'événement, sinon `null`. */
export function commandeDuTroisiemeTemps<T extends { readonly raccourci: string } = EntreeRegistre>(f: FamilleDeuxTemps, c: Cle, liste: readonly T[] = COMMANDES_TROIS_TEMPS as unknown as readonly T[]): T | null {
  const r = toucheDuTemps(c);
  return (r && commandesDeLaFamille<T>(f, liste).find((e) => troisTemps(e.raccourci)!.touche === r)) || null;
}
/** Touches affichées après l'entrée : « N » (deux temps) ou « Maj+I, N » (trois temps). */
export function touchesApresEntree(e: { readonly raccourci: string }): string {
  const t = troisTemps(e.raccourci);
  if (t) return `${FAMILLES_DEUX_TEMPS.find((f) => f.id === t.famille)!.porte}, ${t.touche}`;
  return secondTemps(e.raccourci) ?? "";
}
/**
 * Recherche de l'encadré : commandes en deux ou trois temps (de la famille ouverte seulement, si une famille est ouverte)
 * dont le libellé contient le texte tapé, sans casse ni accents. Texte vide : aucune.
 */
export function rechercherCommandes<T extends { readonly raccourci: string } = EntreeRegistre>(texte: string, libelleDe: (e: T) => string, famille: FamilleDeuxTemps | null = null, liste: readonly T[] = [...COMMANDES_DEUX_TEMPS, ...COMMANDES_TROIS_TEMPS] as unknown as readonly T[]): readonly T[] {
  const q = texteRecherche(texte);
  if (!q) return [];
  return liste.filter((e) => (famille === null || troisTemps(e.raccourci)?.famille === famille) && texteRecherche(libelleDe(e)).includes(q));
}

/** L'événement est la touche d'entrée des raccourcis en deux temps. */
export const estEntreeDeuxTemps = (c: Cle): boolean => raccourciClavier(c) === ENTREE_DEUX_TEMPS;

/**
 * Commandes que le clavier route par le registre : celles qui ont un modificateur ou une touche de fonction. Les touches
 * nues (G Créer un composant) et Échap / Origine (Fermer) gardent leur garde propre dans la Planche (saisie en cours,
 * outil Sélection).
 */
export const routeeParLeRegistre = (e: EntreeRegistre): boolean => secondTemps(e.raccourci) !== null || troisTemps(e.raccourci) !== null || /^(Ctrl\+)?(Alt\+)?(Maj\+)?F\d+$/.test(e.raccourci) || /^(Ctrl\+|Alt\+|Maj\+)+[A-Z0-9]$/.test(e.raccourci);
