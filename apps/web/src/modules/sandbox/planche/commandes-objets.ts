import { NUMEROS_MACRO, type NumeroMacro, type ScriptPersonnel } from "@parcours/sandbox-planche-model";
import { analyserRangement, verifierSourceRangement, type DemandeRangement, type ApercuRangement } from "@parcours/sandbox-planche-model";
/**
 * Commandes d'objet de la Planche (lot Objets O-1, D-202, D-203) : Grouper, Créer un composant, Éclater. Chacune a sa
 * propre icône, sa place dans la barre d'actions flottante et un raccourci clavier (règle d'or, `AGENTS.md`) ; leur
 * disponibilité se calcule ici, sans React ni DOM, pour que le menu, la barre et le clavier disent la même chose.
 */
import { type Modele, type Pictogramme, contexte, definitionsAtteintes, entreeCommande, normaliserRaccourci } from "@parcours/sandbox-planche-model";
import type { CleMessage } from "../messages";
import { motifRemonteeNavigateur } from "./navigateur-objets";

/** Pictogramme et raccourci d'une commande : lus au registre unique du Sandbox (`REGISTRE_SANDBOX`, lot 2), jamais recopiés. */
function depuisRegistre(id: string): { readonly picto: Pictogramme; readonly raccourci: string } {
  const e = entreeCommande(id);
  if (e.raccourci === null) throw new Error(`Registre du Sandbox : commande « ${id} » sans raccourci`);
  return { picto: e.pictogramme, raccourci: e.raccourci };
}

/** Objet unique du contexte ouvert (déclaration en panneau), jamais un objet hors du contexte. */
export function occurrenceSeuleSelectionnee(m: Modele, selection: readonly string[], dans?: string): string | null {
  if (selection.length !== 1) return null;
  const id = selection[0]!;
  return contexte(m, dans).occurrences[id] ? id : null;
}

export type IdCommandeObjet = "groupe" | "composant" | "eclater" | "rendre-unique" | "diviser-courbe" | "filtrer-selection" | "boucle-faces" | "jeu-voisins" | "reinitialiser-echelle" | "reinitialiser-inclinaison" | "coller-meme-endroit";

export interface CommandeObjet {
  readonly id: IdCommandeObjet;
  /** Pictogramme propre (registre), jamais partagé avec un outil ni avec le type d'objet du Navigateur. */
  readonly picto: Pictogramme;
  /** Libellé au catalogue de messages. */
  readonly libelle: CleMessage;
  /** Nom court, visible sous l'icône dans la barre d'actions. */
  readonly court: CleMessage;
  /** Raccourci canonique (forme du catalogue : « Ctrl+Maj+G »). */
  readonly raccourci: string;
  /** Commande d'arête (O-3) : elle n'apparaît dans la barre d'actions que lorsqu'elle s'applique à la sélection. */
  readonly contextuelle?: true;
}

/**
 * Ordre d'affichage dans la barre d'actions : créer un objet, le dissoudre, le rendre unique (O-3) ; puis les commandes
 * d'arête d'O-3 (Diviser, Diviser en segments), présentes seulement quand la sélection en contient.
 */
export const COMMANDES_OBJETS: readonly CommandeObjet[] = [
  { id: "groupe", ...depuisRegistre("groupe"), libelle: "planche.menu.groupe", court: "planche.objets.court.groupe" },
  { id: "composant", ...depuisRegistre("composant"), libelle: "planche.menu.composant", court: "planche.objets.court.composant" },
  { id: "eclater", ...depuisRegistre("eclater"), libelle: "planche.menu.eclater", court: "planche.objets.court.eclater" },
  { id: "rendre-unique", ...depuisRegistre("rendre-unique"), libelle: "planche.menu.rendre-unique", court: "planche.objets.court.rendre-unique" },
  { id: "diviser-courbe", ...depuisRegistre("diviser-courbe"), libelle: "planche.menu.diviser-courbe", court: "planche.objets.court.diviser-courbe", contextuelle: true },
  // F05, lot 1 (point 37) : Filtrer la sélection, dans la barre seulement quand la sélection mêle au moins deux types.
  { id: "filtrer-selection", ...depuisRegistre("filtrer-selection"), libelle: "planche.menu.filtrer-selection", court: "planche.objets.court.filtrer-selection", contextuelle: true },
  { id: "boucle-faces", ...depuisRegistre("boucle-faces"), libelle: "planche.boucle-faces.titre", court: "planche.boucle-faces.court", contextuelle: true },
  { id: "jeu-voisins", ...depuisRegistre("jeu-voisins"), libelle: "planche.jeux-voisins.titre", court: "planche.jeux-voisins.court", contextuelle: true },
  { id: "reinitialiser-echelle", ...depuisRegistre("reinitialiser-echelle"), libelle: "planche.menu.reinitialiser-echelle", court: "planche.f05.4.echelle", contextuelle: true },
  { id: "reinitialiser-inclinaison", ...depuisRegistre("reinitialiser-inclinaison"), libelle: "planche.menu.reinitialiser-inclinaison", court: "planche.f05.4.inclinaison", contextuelle: true },
  // PL1-212 : dans la barre d'actions seulement quand une copie est gardée.
  { id: "coller-meme-endroit", ...depuisRegistre("coller-meme-endroit"), libelle: "planche.menu.coller-meme-endroit", court: "planche.objets.court.coller-meme-endroit", contextuelle: true },
];

export const commandeObjet = (id: IdCommandeObjet): CommandeObjet => COMMANDES_OBJETS.find((c) => c.id === id) as CommandeObjet;

/** Ce que la disponibilité doit savoir de la sélection, dans le contexte d'édition courant. */
export interface EtatSelectionObjets {
  readonly lecture: boolean;
  /** Entités de géométrie ou objets sélectionnés (annotations exclues). */
  readonly entites: number;
  /** Groupes et composants sélectionnés. */
  readonly objets: number;
  /** Tous les objets sélectionnés sont verrouillés. */
  readonly verrouilles: boolean;
  /** Objets sélectionnés dont la définition a plusieurs occurrences (Rendre unique, O-3). */
  readonly partages?: number;
  /** Arêtes sélectionnées, directement ou par leurs faces (Diviser, O-3). */
  readonly aretes?: number;
  /** Courbes touchées par la sélection (Diviser en segments, O-3). */
  readonly courbes?: number;
  /** (F05, lot 1) Types différents dans la sélection (faces, arêtes, groupes, composants, cotes, textes, guides, plans). */
  readonly types?: number;
  readonly faces?: number;
  readonly reinitialiserEchelle?: boolean;
  readonly reinitialiserInclinaison?: boolean;
  /** (PL1-212) Une copie est gardée dans le presse-papiers de la Planche. */
  readonly copie?: boolean;
}

/** Disponibilité et motif (clé du catalogue de messages) quand la commande est grisée. */
export interface Disponibilite {
  readonly disponible: boolean;
  readonly motif: CleMessage | null;
}

export function disponibiliteObjet(id: IdCommandeObjet, s: EtatSelectionObjets): Disponibilite {
  // Filtrer ne modifie pas le dessin : offert aussi en lecture seule, dès que la sélection mêle deux types.
  if (id === "filtrer-selection") return (s.types ?? 0) >= 2 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.objets.motif.filtrer" };
  if (id === "jeu-voisins") return s.objets === 1 && s.entites === 1
    ? { disponible: true, motif: null } : { disponible: false, motif: "planche.jeux-voisins.motif.absent" };
  if (id === "boucle-faces") return s.faces === 1 && (s.aretes ?? 0) <= 1 && s.entites === 1 + (s.aretes ?? 0)
    ? { disponible: true, motif: null } : { disponible: false, motif: "planche.boucle-faces.motif.depart" };
  if (s.lecture) return { disponible: false, motif: "planche.objets.motif.lecture" };
  if (id === "coller-meme-endroit") return s.copie ? { disponible: true, motif: null } : { disponible: false, motif: "planche.presse-papiers.vide" };
  if (id === "reinitialiser-echelle" || id === "reinitialiser-inclinaison") {
    return (id === "reinitialiser-echelle" ? s.reinitialiserEchelle : s.reinitialiserInclinaison)
      ? { disponible:true, motif:null } : { disponible:false, motif:"planche.f05.4.indisponible" };
  }
  if (id === "rendre-unique") {
    if (s.objets === 0) return { disponible: false, motif: "planche.objets.motif.eclater" };
    if ((s.partages ?? 0) === 0) return { disponible: false, motif: "planche.objets.motif.unique" };
    return { disponible: true, motif: null };
  }
  if (id === "diviser-courbe") return (s.courbes ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.objets.motif.courbe" };
  if (id === "eclater") {
    if (s.objets === 0) return { disponible: false, motif: "planche.objets.motif.eclater" };
    if (s.verrouilles) return { disponible: false, motif: "planche.objets.motif.verrouille" };
    return { disponible: true, motif: null };
  }
  if (s.entites === 0) return { disponible: false, motif: "planche.objets.motif.vide" };
  return { disponible: true, motif: null };
}

/**
 * Commandes du contexte d'édition (Objets O-2) : Fermer remonte d'un niveau, Fermer tout revient à la racine. Leur barre
 * est le fil d'Ariane (au-dessus du dessin, visible seulement dans un groupe ou un composant) ; leurs raccourcis
 * marchent avec n'importe quel outil (Échap seul ne sort d'un objet qu'avec Sélection, comme SketchUp).
 */
export type IdCommandeContexte = "fermer" | "fermer-tout";
export interface CommandeContexte {
  readonly id: IdCommandeContexte;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_CONTEXTE: readonly CommandeContexte[] = [
  { id: "fermer", ...depuisRegistre("fermer"), libelle: "planche.contexte.fermer" },
  { id: "fermer-tout", ...depuisRegistre("fermer-tout"), libelle: "planche.contexte.fermer-tout" },
];

/**
 * Commande des liens d'extrusion (Objets O-2, EX-UI-06) : Détacher le lien. Sa barre est la barre d'état, à côté du statut
 * « Liée aux arêtes sources » qu'elle lève (visible au toucher) ; elle figure aussi dans « Outils ▾ » et au menu.
 */
export interface CommandeLien {
  readonly id: "detacher-lien";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDE_DETACHER_LIEN: CommandeLien = { id: "detacher-lien", ...depuisRegistre("detacher-lien"), libelle: "planche.lien.detacher", court: "planche.lien.detacher.court" };

/** F11.6 : ouvrir le chiffrage (porte Bâtiment, Maj+4), commande seule de sa famille dans les listes. */
export interface CommandeChiffrage {
  readonly id: "chiffrage";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDE_CHIFFRAGE: CommandeChiffrage = { id: "chiffrage", ...depuisRegistre("chiffrage"), libelle: "planche.chiffrage.titre" };

/**
 * Famille F04, lot 1 (maquette f04-lot1c) : Finaliser le volume composé — il devient un groupe ordinaire (son résultat),
 * ses sources sont retirées. Sa barre est la barre d'état, où le recours d'une retouche refusée l'offre ; elle figure aussi
 * dans « Outils ▾ » et se lance au clavier (porte Modification, lettre F) sur un volume composé fermé sélectionné.
 */
export interface CommandeVolume {
  readonly id: "finaliser-volume";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDE_FINALISER_VOLUME: CommandeVolume = { id: "finaliser-volume", ...depuisRegistre("finaliser-volume"), libelle: "planche.volume.finaliser.operation", court: "planche.volume.finaliser" };

/**
 * F04.2 (revue #761) : gestes de la liste « Opérations du volume » (Info entité). Ce sont des actions, pas des réglages :
 * chacune est une commande (icône propre, entrée Outils ▾, raccourci de la porte Modification) qui agit sur la ligne
 * courante de la liste ; les contrôles de chaque ligne appellent la même commande.
 */
export type IdCommandeListeVolume = "changer-operation-volume" | "activer-operation-volume" | "monter-operation-volume" | "descendre-operation-volume" | "annuler-recalcul-volume";
export interface CommandeListeVolume {
  readonly id: IdCommandeListeVolume;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
const listeVolume = (id: IdCommandeListeVolume, libelle: CleMessage): CommandeListeVolume => ({ id, ...depuisRegistre(id), libelle });
export const COMMANDES_LISTE_VOLUME: readonly CommandeListeVolume[] = [
  listeVolume("changer-operation-volume", "planche.volume.commande.changer"),
  listeVolume("activer-operation-volume", "planche.volume.commande.activer"),
  listeVolume("monter-operation-volume", "planche.volume.commande.monter"),
  listeVolume("descendre-operation-volume", "planche.volume.commande.descendre"),
  listeVolume("annuler-recalcul-volume", "planche.volume.commande.annuler"),
];
export const commandeListeVolume = (id: IdCommandeListeVolume): CommandeListeVolume => COMMANDES_LISTE_VOLUME.find((c) => c.id === id)!;


/**
 * Commandes du Navigateur (Objets O-4) : Nouveau groupe vide, Déplacer vers un groupe…, Renommer. Leur barre est celle du
 * Navigateur (l'arbre qu'elles modifient) ; elles figurent aussi dans « Outils ▾ » et au menu contextuel.
 */
export type IdCommandeNavigateur = "groupe-vide" | "deplacer-vers" | "renommer" | "remonter-navigateur";
export interface CommandeNavigateur {
  readonly id: IdCommandeNavigateur;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_NAVIGATEUR: readonly CommandeNavigateur[] = [
  { id: "groupe-vide", ...depuisRegistre("groupe-vide"), libelle: "planche.menu.groupe-vide" },
  { id: "deplacer-vers", ...depuisRegistre("deplacer-vers"), libelle: "planche.menu.deplacer-vers" },
  { id: "renommer", ...depuisRegistre("renommer"), libelle: "planche.menu.renommer" },
  // F05.2 : Remonter l'objet sélectionné d'un niveau (vers le contexte parent), comme l'action de la ligne du Navigateur.
  { id: "remonter-navigateur", ...depuisRegistre("remonter-navigateur"), libelle: "planche.navigateur.remonter" },
];

/** Actions contextuelles au chemin d'une seule ligne, sans nouveau raccourci ni nouvelle porte. */
export const COMMANDES_LIGNE_NAVIGATEUR = [
  { id: "cibler", libelle: "planche.navigateur.cibler" },
  { id: "renommer", libelle: "planche.menu.renommer" },
  { id: "remonter", libelle: "planche.navigateur.remonter" },
  { id: "isoler", libelle: "planche.menu.isoler" },
  { id: "masquer", libelle: "planche.menu.masquer" },
  { id: "supprimer", libelle: "planche.navigateur.supprimer" },
] as const satisfies readonly { readonly id: string; readonly libelle: CleMessage }[];

export function disponibiliteRemonteeNavigateur(modele: Modele, chemin: readonly string[], lecture: boolean): Disponibilite {
  switch (motifRemonteeNavigateur(modele, chemin, lecture)) {
    case "lecture": return { disponible: false, motif: "planche.objets.motif.lecture" };
    case "verrouille": return { disponible: false, motif: "planche.objets.motif.verrouille" };
    case "racine": return { disponible: false, motif: "planche.navigateur.remontee-racine" };
    case "partage": return { disponible: false, motif: "planche.navigateur.remontee-partage" };
    case "absent": return { disponible: false, motif: "planche.navigateur.remontee-absent" };
    case null: return { disponible: true, motif: null };
  }
}

export function disponibiliteNavigateur(id: IdCommandeNavigateur, s: EtatSelectionObjets): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.objets.motif.lecture" };
  if (id === "groupe-vide") return { disponible: true, motif: null };
  if (id === "renommer") return s.objets === 1 && s.entites === 1 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.objets.motif.renommer" };
  // Le détail (racine, partage, verrou) est jugé sur le chemin par disponibiliteRemonteeNavigateur, au moment d'agir.
  if (id === "remonter-navigateur") return s.objets === 1 && s.entites === 1 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.navigateur.remontee-absent" };
  if (s.entites === 0) return { disponible: false, motif: "planche.objets.motif.deplacer" };
  if (s.verrouilles) return { disponible: false, motif: "planche.objets.motif.verrouille" };
  return { disponible: true, motif: null };
}

/** Raccourcis des commandes d'objet, de contexte, du Navigateur, de lien et de vue, normalisés (pour le contrôle des collisions). */
export const raccourcisObjets = (): readonly string[] => [...COMMANDES_OBJETS, ...COMMANDES_CONTEXTE, ...COMMANDES_NAVIGATEUR, COMMANDE_DETACHER_LIEN, ...COMMANDES_VUE, ...COMMANDES_DEBIT, ...COMMANDES_DECOUPE, ...COMMANDES_PIECE, ...COMMANDES_CONTROLE, ...COMMANDES_DYNAMIQUE, ...COMMANDES_EMPLACEMENT, ...COMMANDES_SCRIPTS, ...COMMANDES_NIVEAUX, ...COMMANDES_LOCAUX, ...COMMANDES_NUMEROTATION, ...COMMANDES_MUR, ...COMMANDES_PLAN, ...COMMANDES_FEUILLES, ...COMMANDES_ACCROCHAGE, ...COMMANDES_RESERVES, ...COMMANDES_ENVELOPPE, ...COMMANDES_CONSULTATION, ...COMMANDES_FONDS, ...COMMANDES_BALISE, ...COMMANDES_SCENE, ...COMMANDES_GABARIT, ...COMMANDES_ECHANGE, ...COMMANDES_VERSION, ...COMMANDES_MODELISATION, ...COMMANDES_SOLEIL].map((c) => normaliserRaccourci(c.raccourci));

/** Cible proposée par « Déplacer vers un groupe… » : `id` absent = racine. */
export interface CibleDeplacement {
  readonly id: string | undefined;
  readonly nom: string;
  readonly profondeur: number;
}

/**
 * Cibles de « Déplacer vers un groupe… » (O-4) : la racine puis chaque groupe ou composant de l'arbre, sauf le contexte
 * d'où l'on part, les objets déplacés et tout ce qu'ils contiennent (un objet n'entre pas dans lui-même).
 */
export function ciblesDeplacement(m: Modele, deplaces: readonly string[], dans: string | undefined, nom: (id: string, defNom: string) => string, racine: string): CibleDeplacement[] {
  const exclus = new Set(deplaces);
  const r: CibleDeplacement[] = dans === undefined ? [] : [{ id: undefined, nom: racine, profondeur: 0 }];
  // Revue O-4 : ni une autre occurrence du composant d'où l'on part (même contenu), ni une définition contenue par un
  // objet déplacé (cycle par un composant partagé).
  const ici = contexte(m, dans).occurrences;
  const interdites = new Set<string>(deplaces.flatMap((id) => (ici[id] ? [...definitionsAtteintes(m, ici[id]!.definition)] : [])));
  let defDans: string | undefined;
  const trouver = (c: Modele["racine"], p: number): void => {
    if (p > 16 || defDans !== undefined) return;
    for (const o of Object.values(c.occurrences)) {
      if (o.id === dans) defDans = o.definition;
      const d = m.definitions[o.definition];
      if (d) trouver(d.contenu, p + 1);
    }
  };
  if (dans !== undefined) trouver(m.racine, 0);
  const parcourir = (c: Modele["racine"], profondeur: number) => {
    if (profondeur > 16) return;
    for (const o of Object.values(c.occurrences)) {
      if (exclus.has(o.id)) continue;
      const d = m.definitions[o.definition];
      if (o.id !== dans && !o.verrouille && o.definition !== defDans && !interdites.has(o.definition)) r.push({ id: o.id, nom: nom(o.id, d?.nom ?? ""), profondeur: profondeur + 1 });
      if (d) parcourir(d.contenu, profondeur + 1);
    }
  };
  parcourir(m.racine, 0);
  return r;
}

export interface CibleRangement extends CibleDeplacement {
  readonly chemin: readonly string[];
  readonly apercu: Extract<ApercuRangement, { ok: true }>;
}

/** Afficher chaque occurrence physique, pas seulement l’identifiant d’un enfant partagé. */
export function ciblesRangement(m: Modele, d: Pick<DemandeRangement, "ids" | "source">,
  nom: (id: string) => string, racine: string): CibleRangement[] {
  const r: CibleRangement[] = [];
  const S = verifierSourceRangement(m, d);
  if (!S.ok) return r;
  const verifier = (chemin: readonly string[]) => {
    const a = analyserRangement(m, { ...d, cible: chemin }, S);
    const id = chemin.at(-1);
    if (a.ok && (a.peutToutes || a.peutUnique)) r.push({ id, chemin, nom: id ? nom(id) : racine, profondeur: chemin.length, apercu: a });
  };
  verifier([]);
  const parcourir = (c: Modele["racine"], p: readonly string[]) => {
    if (p.length >= 16 || r.length >= 5000) return;
    for (const o of Object.values(c.occurrences)) {
      const dfn = m.definitions[o.definition];
      if (!dfn || o.verrouille) continue;
      const chemin = [...p, o.id];
      verifier(chemin); parcourir(dfn.contenu, chemin);
    }
  };
  parcourir(m.racine, []);
  return r;
}

/** Étape du fil d'Ariane : `id` absent = racine de la Planche. */
export interface EtapeFil {
  readonly id: string | undefined;
  readonly nom: string;
}

/** Fil d'Ariane du contexte ouvert : racine, puis chaque objet du chemin, le dernier étant le contexte courant. */
export function filAriane(chemin: readonly string[], nom: (id: string) => string, racine: string): EtapeFil[] {
  return [{ id: undefined, nom: racine }, ...chemin.map((id) => ({ id, nom: nom(id) }))];
}

/**
 * Liens d'extrusion rompus par une opération (Grouper, Créer un composant) : les surfaces liées à leurs arêtes sources
 * ne le restent qu'à la racine de la Planche (D-196) ; l'interface le dit au lieu de le taire (EX-LINK-02).
 */
export function liensRompus(avant: Modele, apres: Modele): number {
  const n = (m: Modele) => Object.keys(m.annotations?.extrusions ?? {}).length;
  return Math.max(0, n(avant) - n(apres));
}

/**
 * Commandes de vue (Objets O-5) : Isoler (bascule avec restauration : la vue seule change, rien n'est masqué dans le
 * modèle) et Masquer le reste du modèle (bascule, effective dans un groupe ou un composant ouvert). Isoler vit dans la
 * barre d'actions (avec une sélection, ou pendant l'isolement) ; Masquer le reste dans le fil d'Ariane ; toutes deux dans
 * « Outils ▾ ».
 */
export type IdCommandeVue = "isoler" | "masquer-reste" | "zoom-plus" | "zoom-moins";
export interface CommandeVue {
  readonly id: IdCommandeVue;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_VUE: readonly CommandeVue[] = [
  { id: "isoler", ...depuisRegistre("isoler"), libelle: "planche.menu.isoler", court: "planche.objets.court.isoler" },
  { id: "masquer-reste", ...depuisRegistre("masquer-reste"), libelle: "planche.affichage.masquer-reste", court: "planche.objets.court.masquer-reste" },
  // Lot 4 : zoom par pas, toujours disponible (barre d'actions au toucher, raccourci partout).
  { id: "zoom-plus", ...depuisRegistre("zoom-plus"), libelle: "actions.zoom.plus", court: "actions.zoom.plus" },
  { id: "zoom-moins", ...depuisRegistre("zoom-moins"), libelle: "actions.zoom.moins", court: "actions.zoom.moins" },
];
/** Facteur de chaque pas de zoom (avant, arrière). */
export const PAS_ZOOM: Readonly<Record<"zoom-plus" | "zoom-moins", number>> = { "zoom-plus": 1.25, "zoom-moins": 0.8 };

/**
 * Lot L14 : commandes de la liste de débit de la Planche (règle d'or : icône, barre du panneau, raccourci). Ouvrir la
 * liste, renuméroter les repères, poser les étiquettes, les effacer ensemble, exporter le CSV.
 */
export type IdCommandeDebit = "liste-debit" | "renumeroter" | "etiquettes" | "effacer-etiquettes" | "exporter-debit";
export interface CommandeDebit {
  readonly id: IdCommandeDebit;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_DEBIT: readonly CommandeDebit[] = [
  { id: "liste-debit", ...depuisRegistre("liste-debit"), libelle: "planche.debit.ouvrir", court: "planche.debit.court.ouvrir" },
  { id: "renumeroter", ...depuisRegistre("renumeroter"), libelle: "planche.debit.renumeroter", court: "planche.debit.court.renumeroter" },
  { id: "etiquettes", ...depuisRegistre("etiquettes"), libelle: "planche.debit.etiquettes", court: "planche.debit.court.etiquettes" },
  { id: "effacer-etiquettes", ...depuisRegistre("effacer-etiquettes"), libelle: "planche.debit.effacer-etiquettes", court: "planche.debit.court.effacer-etiquettes" },
  { id: "exporter-debit", ...depuisRegistre("exporter-debit"), libelle: "planche.debit.exporter", court: "planche.debit.court.exporter" },
];

/**
 * F08, lot 2 (maquettes f08-lot2a et 2b, validation 101) : porte Mise en page (Maj+S) — Optimiser la découpe (O) ouvre
 * le panneau Plan de coupe et place les pièces panneau ; Exporter les plans de coupe (Maj+O), aussi bouton du panneau.
 */
export type IdCommandeDecoupe = "optimiser-decoupe" | "exporter-plans-decoupe";
export interface CommandeDecoupe {
  readonly id: IdCommandeDecoupe;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_DECOUPE: readonly CommandeDecoupe[] = [
  { id: "optimiser-decoupe", ...depuisRegistre("optimiser-decoupe"), libelle: "planche.decoupe.optimiser", court: "planche.decoupe.court.optimiser" },
  { id: "exporter-plans-decoupe", ...depuisRegistre("exporter-plans-decoupe"), libelle: "planche.decoupe.exporter", court: "planche.decoupe.court.exporter" },
];

/**
 * Extension « Contrôle et nettoyage » : ouvrir le relevé, nettoyer ce qui est coché (règle d'or : icône, barre du
 * panneau, raccourci).
 */
export type IdCommandeControle = "controle-impression-3d" | "controle-decoupe-laser" | "controler" | "nettoyer" | "defaut-precedent" | "defaut-suivant" | "corriger-defaut" | "preparer-fond-dao" | "designer-cote-fond-dao" | "reparer-solide" | "objets-lourds" | "verifier-exigences-bim" | "fusionner-volumes" | "pieces-permis";
export interface CommandeControle {
  readonly id: IdCommandeControle;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_CONTROLE: readonly CommandeControle[] = [
  { id: "controle-impression-3d", ...depuisRegistre("controle-impression-3d"), libelle: "planche.impression.titre", court: "planche.impression.titre" },
  { id: "controle-decoupe-laser", ...depuisRegistre("controle-decoupe-laser"), libelle: "planche.decoupe.titre", court: "planche.decoupe.titre" },
  { id: "controler", ...depuisRegistre("controler"), libelle: "planche.controle.controler", court: "planche.controle.court.controler" },
  { id: "nettoyer", ...depuisRegistre("nettoyer"), libelle: "planche.controle.nettoyer", court: "planche.controle.court.nettoyer" },
  // Cas 2, lot 3 : parcours et correction des défauts, fond DAO, volumes, pièces du permis.
  { id: "defaut-precedent", ...depuisRegistre("defaut-precedent"), libelle: "planche.controle.defaut-precedent", court: "planche.controle.court.defaut-precedent" },
  { id: "defaut-suivant", ...depuisRegistre("defaut-suivant"), libelle: "planche.controle.defaut-suivant", court: "planche.controle.court.defaut-suivant" },
  { id: "corriger-defaut", ...depuisRegistre("corriger-defaut"), libelle: "planche.controle.corriger-defaut", court: "planche.controle.court.corriger-defaut" },
  { id: "preparer-fond-dao", ...depuisRegistre("preparer-fond-dao"), libelle: "planche.controle.preparer-fond-dao", court: "planche.controle.court.preparer-fond-dao" },
  // F06, lot 1 : cote d'aplatissement relevée sur un point désigné dans la vue.
  { id: "designer-cote-fond-dao", ...depuisRegistre("designer-cote-fond-dao"), libelle: "planche.controle.designer-cote-fond-dao", court: "planche.controle.court.designer-cote-fond-dao" },
  // F06, lot 3 : réparer un solide ouvert (diagnostic par motif, réparation en un pas).
  { id: "reparer-solide", ...depuisRegistre("reparer-solide"), libelle: "planche.controle.reparer-solide", court: "planche.controle.court.reparer-solide" },
  // F06, lot 4 : objets les plus lourds (classement sans seuil, rien n'est modifié).
  { id: "objets-lourds", ...depuisRegistre("objets-lourds"), libelle: "planche.controle.objets-lourds", court: "planche.controle.court.objets-lourds" },
  // F16, lot 5 : vérifier les exigences BIM (section du relevé, rien n'est corrigé).
  { id: "verifier-exigences-bim", ...depuisRegistre("verifier-exigences-bim"), libelle: "planche.controle.verifier-exigences-bim", court: "planche.controle.court.verifier-exigences-bim" },
  { id: "fusionner-volumes", ...depuisRegistre("fusionner-volumes"), libelle: "planche.controle.fusionner-volumes", court: "planche.controle.court.fusionner-volumes" },
  { id: "pieces-permis", ...depuisRegistre("pieces-permis"), libelle: "planche.controle.pieces-permis", court: "planche.controle.court.pieces-permis" },
];

/** Disponibilité : le contrôle toujours ; le nettoyage hors lecture, à la racine, avec quelque chose de coché à retirer. */
export function disponibiliteControle(
  id: IdCommandeControle,
  s: { readonly aNettoyer: boolean; readonly dansObjet: boolean; readonly lecture: boolean; readonly defauts?: number; readonly corrigeable?: boolean; readonly objetsSelectionnes?: number },
): Disponibilite {
  if (id === "controle-impression-3d" || id === "controle-decoupe-laser" || id === "controler" || id === "pieces-permis" || id === "objets-lourds" || id === "verifier-exigences-bim") return { disponible: true, motif: null };
  if (id === "defaut-precedent" || id === "defaut-suivant") return (s.defauts ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.aucun-defaut" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "corriger-defaut") return s.corrigeable ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.sans-correction" };
  // Le fond DAO se prépare dans l'objet ouvert (l'import) ou dans l'import sélectionné à la racine.
  if (id === "preparer-fond-dao" || id === "designer-cote-fond-dao") return s.dansObjet || (s.objetsSelectionnes ?? 0) === 1 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.import" };
  if (s.dansObjet) return { disponible: false, motif: "planche.controle.motif.objet" };
  // Réparer le solide : un seul groupe ou composant sélectionné à la racine.
  if (id === "reparer-solide") return (s.objetsSelectionnes ?? 0) === 1 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.objet-seul" };
  if (id === "fusionner-volumes") return (s.objetsSelectionnes ?? 0) >= 2 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.volumes" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (s.dansObjet) return { disponible: false, motif: "planche.controle.motif.objet" };
  return s.aNettoyer ? { disponible: true, motif: null } : { disponible: false, motif: "planche.controle.motif.rien" };
}

/** Extension « Composants dynamiques » : ouvrir le panneau, redessiner le composant sélectionné (règle d'or). */
export type IdCommandeDynamique = "ajuster-face-dynamique" | "composant-dynamique" | "redessiner-composant" | "disperser-faces" | "varier-hasard" | "varier-loi";
export interface CommandeDynamique {
  readonly id: IdCommandeDynamique;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_DYNAMIQUE: readonly CommandeDynamique[] = [
  { id: "ajuster-face-dynamique", ...depuisRegistre("ajuster-face-dynamique"), libelle: "planche.ajuster-dynamique.titre", court: "planche.ajuster-dynamique.titre" },
  { id: "disperser-faces", ...depuisRegistre("disperser-faces"), libelle: "planche.varier.disperser", court: "planche.varier.disperser" },
  { id: "varier-hasard", ...depuisRegistre("varier-hasard"), libelle: "planche.varier.varier", court: "planche.varier.varier" },
  { id: "varier-loi", ...depuisRegistre("varier-loi"), libelle: "planche.varier.loi", court: "planche.varier.loi" },
  { id: "composant-dynamique", ...depuisRegistre("composant-dynamique"), libelle: "planche.dynamique.ouvrir", court: "planche.dynamique.court.ouvrir" },
  { id: "redessiner-composant", ...depuisRegistre("redessiner-composant"), libelle: "planche.dynamique.redessiner", court: "planche.dynamique.court.redessiner" },
];

/** Disponibilité : le panneau toujours ; redessiner hors lecture, avec un composant dynamique sélectionné seul. */
export function disponibiliteDynamique(id: IdCommandeDynamique, s: { readonly dynamique: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "composant-dynamique") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "disperser-faces" || id === "varier-hasard" || id === "varier-loi") return { disponible: true, motif: null };
  return s.dynamique ? { disponible: true, motif: null } : { disponible: false, motif: "planche.dynamique.motif.selection" };
}

/** Extension « Emplacement » : ouvrir le panneau, aligner le nord sur l'arête sélectionnée, afficher la flèche du nord. */
export type IdCommandeEmplacement = "emplacement" | "nord-arete" | "afficher-nord" | "point-de-base";
export interface CommandeEmplacement {
  readonly id: IdCommandeEmplacement;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_EMPLACEMENT: readonly CommandeEmplacement[] = [
  { id: "emplacement", ...depuisRegistre("emplacement"), libelle: "planche.emplacement.ouvrir", court: "planche.emplacement.court.ouvrir" },
  { id: "nord-arete", ...depuisRegistre("nord-arete"), libelle: "planche.emplacement.nord-arete", court: "planche.emplacement.court.nord-arete" },
  { id: "afficher-nord", ...depuisRegistre("afficher-nord"), libelle: "planche.emplacement.afficher-nord", court: "planche.emplacement.court.afficher-nord" },
  { id: "point-de-base", ...depuisRegistre("point-de-base"), libelle: "planche.point-de-base.ouvrir", court: "planche.point-de-base.court" },
];

/** Disponibilité : panneau et flèche toujours ; le nord par une arête hors lecture, avec une seule arête non verticale. */
export function disponibiliteEmplacement(id: IdCommandeEmplacement, s: { readonly arete: boolean; readonly position: boolean; readonly lecture: boolean }): Disponibilite {
  if (id !== "nord-arete") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  // Le nord s'enregistre avec la position : sans position saisie, rien n'est créé (aucune coordonnée inventée).
  if (!s.position) return { disponible: false, motif: "planche.emplacement.motif.position" };
  return s.arete ? { disponible: true, motif: null } : { disponible: false, motif: "planche.emplacement.motif.arete" };
}

/** Extension « Scripts » : ouvrir le panneau, exécuter le script affiché. */
export type IdCommandeScripts = "scripts" | "executer-script";
export interface CommandeScripts {
  readonly id: IdCommandeScripts;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_SCRIPTS: readonly CommandeScripts[] = [
  { id: "scripts", ...depuisRegistre("scripts"), libelle: "planche.scripts.ouvrir", court: "planche.scripts.court.ouvrir" },
  { id: "executer-script", ...depuisRegistre("executer-script"), libelle: "planche.scripts.executer", court: "planche.scripts.court.executer" },
];

/**
 * Disponibilité : le panneau toujours ; exécuter avec un texte non vide et aucun script en cours. Un projet en lecture
 * seule peut lancer un script (une mesure, par exemple) : son résultat n'est simplement jamais appliqué au dessin.
 */
export function disponibiliteScripts(id: IdCommandeScripts, s: { readonly vide: boolean; readonly enCours: boolean }): Disponibilite {
  if (id === "scripts") return { disponible: true, motif: null };
  if (s.enCours) return { disponible: false, motif: "planche.scripts.motif.encours" };
  return s.vide ? { disponible: false, motif: "planche.scripts.motif.vide" } : { disponible: true, motif: null };
}

export const COMMANDES_MACROS = NUMEROS_MACRO.map(numero=>{
  const id=`macro-${numero}` as const;
  // Libellé de registre propre à chaque numéro (« Macro 3 »), pour la grille, le menu par familles et la recherche.
  return { id,numero,...depuisRegistre(id),libelle:`planche.macro.commande.${numero}` as CleMessage };
});
export function disponibiliteMacro(script:ScriptPersonnel|null,s:{readonly lecture:boolean;readonly prise:boolean;readonly enCours:boolean}):Disponibilite {
  if(!script)return {disponible:false,motif:"planche.macro.motif.non-affectee"};
  if(!script.code.trim())return {disponible:false,motif:"planche.macro.motif.script-vide"};
  if(s.lecture)return {disponible:false,motif:"planche.debit.motif.lecture"};
  if(s.prise)return {disponible:false,motif:"planche.scripts.prise.executer-refus"};
  if(s.enCours)return {disponible:false,motif:"planche.scripts.motif.encours"};
  return {disponible:true,motif:null};
}
export type IdCommandeMacro=`macro-${NumeroMacro}`;

/**
 * Niveaux d'étage (cas 4 du catalogue, étape 1) : ouvrir le panneau, ajouter un niveau, travailler sur le niveau
 * choisi (plan de travail à son altitude), rattacher la sélection au niveau choisi (règle d'or : icône, barre, raccourci).
 */
export type IdCommandeNiveau = "niveaux" | "ajouter-niveau" | "travailler-niveau" | "rattacher-niveau" | "supprimer-niveau" | "etage" | "repeter-etage" | "retablir-exceptions" | "detacher-etage" | "altitude-variable" | "variantes" | "recopier-variante" | "nouvelle-variante" | "comparer-variantes" | "retenir-variante" | "supprimer-variante";
export interface CommandeNiveau {
  readonly id: IdCommandeNiveau;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_NIVEAUX: readonly CommandeNiveau[] = [
  { id: "niveaux", ...depuisRegistre("niveaux"), libelle: "planche.niveaux.ouvrir", court: "planche.niveaux.court.ouvrir" },
  { id: "ajouter-niveau", ...depuisRegistre("ajouter-niveau"), libelle: "planche.niveaux.ajouter", court: "planche.niveaux.court.ajouter" },
  { id: "travailler-niveau", ...depuisRegistre("travailler-niveau"), libelle: "planche.niveaux.travailler", court: "planche.niveaux.court.travailler" },
  { id: "rattacher-niveau", ...depuisRegistre("rattacher-niveau"), libelle: "planche.niveaux.rattacher", court: "planche.niveaux.court.rattacher" },
  { id: "supprimer-niveau", ...depuisRegistre("supprimer-niveau"), libelle: "planche.niveaux.supprimer.libelle", court: "planche.niveaux.supprimer" },
  // Lot C1, étape 1a : sélecteur d'étage posé dans la vue (Ctrl+Maj+Espace, Maj+B, E).
  { id: "etage", ...depuisRegistre("etage"), libelle: "planche.etage.ouvrir", court: "planche.etage.court" },
  // Lot C1, étape 1c : étages répétés (Maj+B, R), rétablir les exceptions (Maj+B, X), détacher l'étage (Maj+B, D).
  { id: "repeter-etage", ...depuisRegistre("repeter-etage"), libelle: "planche.etages.repeter", court: "planche.etages.court.repeter" },
  { id: "retablir-exceptions", ...depuisRegistre("retablir-exceptions"), libelle: "planche.etages.retablir", court: "planche.etages.court.retablir" },
  { id: "detacher-etage", ...depuisRegistre("detacher-etage"), libelle: "planche.etages.detacher", court: "planche.etages.court.detacher" },
  // Lot C1, étape 1c, deuxième partie : altitude variable (Maj+B, A).
  { id: "altitude-variable", ...depuisRegistre("altitude-variable"), libelle: "planche.arase.ouvrir", court: "planche.arase.court" },
  // Lot C1, étape 5 : variantes nommées (Maj+B, Maj+V) ; recopier un objet de la base dans la variante active (Maj+B, Maj+C).
  { id: "variantes", ...depuisRegistre("variantes"), libelle: "planche.variantes.ouvrir", court: "planche.variantes.court" },
  { id: "recopier-variante", ...depuisRegistre("recopier-variante"), libelle: "planche.variantes.recopier", court: "planche.variantes.court.recopier" },
  // Gestion des variantes (panneau Variantes) : nouvelle depuis l'active (Maj+N), comparer (Maj+Q), retenir l'active dans la
  // base après aperçu (Maj+T), supprimer l'active (Maj+X).
  { id: "nouvelle-variante", ...depuisRegistre("nouvelle-variante"), libelle: "planche.variantes.nouvelle", court: "planche.variantes.court.nouvelle" },
  { id: "comparer-variantes", ...depuisRegistre("comparer-variantes"), libelle: "planche.variantes.comparer.titre", court: "planche.variantes.comparer" },
  { id: "retenir-variante", ...depuisRegistre("retenir-variante"), libelle: "planche.variantes.commande.retenir", court: "planche.variantes.court.retenir" },
  { id: "supprimer-variante", ...depuisRegistre("supprimer-variante"), libelle: "planche.variantes.commande.supprimer", court: "planche.variantes.supprimer" },
];

/**
 * Disponibilité : le panneau toujours ; ajouter hors lecture ; travailler avec un niveau choisi (le plan de travail est
 * un état d'interface, permis en lecture) ; rattacher hors lecture, à la racine, avec un niveau choisi et au moins un
 * objet (groupe ou composant) sélectionné.
 */
export function disponibiliteNiveau(id: IdCommandeNiveau, s: { readonly choisi: boolean; readonly objets: number; readonly dansObjet: boolean; readonly lecture: boolean; readonly niveaux?: number; readonly lie?: boolean; readonly exceptions?: number; readonly varianteActive?: boolean; readonly objetsBase?: number; readonly variantes?: number }): Disponibilite {
  if (id === "niveaux" || id === "variantes") return { disponible: true, motif: null };
  if (id === "comparer-variantes") return (s.variantes ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.variantes.motif.aucune" };
  if (id === "nouvelle-variante") return s.lecture ? { disponible: false, motif: "planche.debit.motif.lecture" } : { disponible: true, motif: null };
  if (id === "retenir-variante" || id === "supprimer-variante") {
    if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
    return s.varianteActive ? { disponible: true, motif: null } : { disponible: false, motif: "planche.variantes.motif.base" };
  }
  if (id === "recopier-variante") {
    if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
    if (!s.varianteActive) return { disponible: false, motif: "planche.variantes.motif.base" };
    return (s.objetsBase ?? 0) > 0 && !s.dansObjet ? { disponible: true, motif: null } : { disponible: false, motif: "planche.variantes.motif.objets" };
  }
  // Le sélecteur d'étage est un réglage de la vue (permis en lecture) ; il lui faut au moins un niveau déclaré.
  if (id === "etage") return (s.niveaux ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.etage.motif.aucun" };
  if (id === "travailler-niveau") return s.choisi ? { disponible: true, motif: null } : { disponible: false, motif: "planche.niveaux.motif.choisi" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "ajouter-niveau") return { disponible: true, motif: null };
  if (!s.choisi) return { disponible: false, motif: "planche.niveaux.motif.choisi" };
  if (id === "supprimer-niveau") return { disponible: true, motif: null };
  // Étages répétés : la source n'est pas elle-même liée ; détacher et rétablir demandent un étage lié (et une exception).
  if (id === "repeter-etage") return s.lie ? { disponible: false, motif: "planche.etages.motif.lie" } : { disponible: true, motif: null };
  if (id === "detacher-etage") return s.lie ? { disponible: true, motif: null } : { disponible: false, motif: "planche.etages.motif.pas-lie" };
  if (id === "altitude-variable") return { disponible: true, motif: null };
  if (id === "retablir-exceptions") return (s.exceptions ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.etages.motif.exceptions" };
  if (s.dansObjet) return { disponible: false, motif: "planche.niveaux.motif.racine" };
  return s.objets > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.niveaux.motif.objets" };
}

/**
 * Locaux (cas 4 du catalogue, étape 3) : ouvrir le panneau, créer un local sur la face de sol choisie (règle d'or :
 * icône, barre, raccourci).
 */
export type IdCommandeLocal = "unite-de-vie" | "cheminement-accessible" | "hauteurs-libres" | "fiche-programme" | "confronter-surfaces" | "plan-surfaces" | "attestation-surfaces" | "surfaces-regles" | "locaux" | "trouver-pieces" | "creer-local" | "supprimer-local" | "zones-thermiques" | "exporter-energie";
export interface CommandeLocal {
  readonly id: IdCommandeLocal;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_LOCAUX: readonly CommandeLocal[] = [
  { id: "locaux", ...depuisRegistre("locaux"), libelle: "planche.locaux.ouvrir", court: "planche.locaux.court.ouvrir" },
  { id: "trouver-pieces", ...depuisRegistre("trouver-pieces"), libelle: "planche.locaux.trouver-pieces", court: "planche.locaux.court.trouver-pieces" },
  { id: "creer-local", ...depuisRegistre("creer-local"), libelle: "planche.locaux.creer", court: "planche.locaux.court.creer" },
  { id: "supprimer-local", ...depuisRegistre("supprimer-local"), libelle: "planche.locaux.supprimer.libelle", court: "planche.locaux.supprimer" },
  // F17, lot 7 : former une zone thermique (section « Zones thermiques » du panneau), exporter vers la simulation énergétique.
  { id: "zones-thermiques", ...depuisRegistre("zones-thermiques"), libelle: "planche.zones.former.libelle", court: "planche.zones.former" },
  { id: "exporter-energie", ...depuisRegistre("exporter-energie"), libelle: "planche.zones.export.titre", court: "planche.zones.export.court" },
  { id: "surfaces-regles", ...depuisRegistre("surfaces-regles"), libelle: "planche.locaux.surfaces", court: "planche.locaux.surfaces" },
  { id: "unite-de-vie", ...depuisRegistre("unite-de-vie"), libelle: "planche.locaux.unite-de-vie", court: "planche.locaux.unite-de-vie" },
  { id: "cheminement-accessible", ...depuisRegistre("cheminement-accessible"), libelle: "planche.locaux.cheminement-accessible", court: "planche.locaux.cheminement-accessible" },
  { id: "hauteurs-libres", ...depuisRegistre("hauteurs-libres"), libelle: "planche.locaux.hauteurs-libres", court: "planche.locaux.hauteurs-libres" },
  { id: "fiche-programme", ...depuisRegistre("fiche-programme"), libelle: "planche.locaux.fiche-programme", court: "planche.locaux.fiche-programme" },
  { id: "confronter-surfaces", ...depuisRegistre("confronter-surfaces"), libelle: "planche.locaux.confronter-surfaces", court: "planche.locaux.confronter-surfaces" },
  { id: "plan-surfaces", ...depuisRegistre("plan-surfaces"), libelle: "planche.locaux.plan-surfaces", court: "planche.locaux.plan-surfaces" },
  { id: "attestation-surfaces", ...depuisRegistre("attestation-surfaces"), libelle: "planche.locaux.attestation-surfaces", court: "planche.locaux.attestation-surfaces" },
];
/** Commandes de la barre du tableau des locaux (les deux du lot 7 ont leur place dans la section Zones et la porte Échanges). */
export const COMMANDES_BARRE_LOCAUX: readonly IdCommandeLocal[] = ["trouver-pieces", "creer-local", "supprimer-local"];

/** Disponibilité : le panneau toujours ; créer hors lecture, à la racine, avec une face de sol (horizontale) sans local choisie seule. */
export function disponibiliteLocal(id: IdCommandeLocal, s: { readonly face: "aucune" | "horizontale" | "inclinee" | "prise"; readonly dansObjet: boolean; readonly lecture: boolean; readonly choisi?: boolean; readonly locauxChoisis?: number; readonly zones?: number }): Disponibilite {
  if (id === "fiche-programme") return { disponible: true, motif: null };
  if (id === "hauteurs-libres") return { disponible: true, motif: null };
  if (id === "cheminement-accessible") return { disponible: true, motif: null };
  if (id === "unite-de-vie") return { disponible: true, motif: null };
  if (id === "surfaces-regles" || id === "confronter-surfaces" || id === "plan-surfaces" || id === "attestation-surfaces" || id === "locaux") return { disponible: true, motif: null };
  // Exporter : ouvre la boîte (lecture permise : rien n'est écrit dans la Planche) ; il faut au moins une zone.
  if (id === "exporter-energie") return (s.zones ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.zones.motif.aucune-zone" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "zones-thermiques") return (s.locauxChoisis ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.zones.motif.locaux" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "supprimer-local") return s.choisi ? { disponible: true, motif: null } : { disponible: false, motif: "planche.locaux.motif.choisi" };
  if (s.dansObjet) return { disponible: false, motif: "planche.locaux.motif.racine" };
  if (id === "trouver-pieces") return { disponible: true, motif: null };
  if (s.face === "aucune") return { disponible: false, motif: "planche.locaux.motif.face" };
  if (s.face === "inclinee") return { disponible: false, motif: "planche.locaux.motif.inclinee" };
  if (s.face === "prise") return { disponible: false, motif: "planche.locaux.motif.prise" };
  return { disponible: true, motif: null };
}

/** Cas 2 du catalogue, lot 1 : ouvrir le panneau « Numérotation », numéroter la sélection en série (règle d'or). */
export type IdCommandeNumerotation = "numerotation" | "numeroter-serie";
export interface CommandeNumerotation {
  readonly id: IdCommandeNumerotation;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_NUMEROTATION: readonly CommandeNumerotation[] = [
  { id: "numerotation", ...depuisRegistre("numerotation"), libelle: "planche.numeroter.ouvrir", court: "planche.numeroter.court.ouvrir" },
  { id: "numeroter-serie", ...depuisRegistre("numeroter-serie"), libelle: "planche.numeroter.serie", court: "planche.numeroter.court.serie" },
];

/** Disponibilité : le panneau toujours ; numéroter hors lecture, avec au moins un groupe ou composant sélectionné. */
export function disponibiliteNumerotation(id: IdCommandeNumerotation, s: { readonly objets: number; readonly lecture: boolean }): Disponibilite {
  if (id === "numerotation") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.objets > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.numeroter.motif.selection" };
}

/** Murs à épaisseur (cas 4 du catalogue, étape 4) : Murs depuis les arêtes, dans la barre d'options de l'outil Mur. */
export type IdCommandeMur = "murs-depuis-aretes";
export interface CommandeMur {
  readonly id: IdCommandeMur;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_MUR: readonly CommandeMur[] = [{ id: "murs-depuis-aretes", ...depuisRegistre("murs-depuis-aretes"), libelle: "planche.mur.depuis-aretes", court: "planche.mur.court.depuis-aretes" }];

/** Disponibilité : hors lecture, à la racine, des arêtes horizontales choisies, une épaisseur et une hauteur valides. */
export function disponibiliteMur(_id: IdCommandeMur, s: { readonly aretes: number; readonly parametres: boolean; readonly dansObjet: boolean; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (s.dansObjet) return { disponible: false, motif: "planche.mur.motif.racine" };
  if (s.aretes === 0) return { disponible: false, motif: "planche.mur.motif.aretes" };
  if (!s.parametres) return { disponible: false, motif: "planche.mur.motif.parametres" };
  return { disponible: true, motif: null };
}

/**
 * Plan vectoriel (cas 4 du catalogue, étape 5) : ouvrir le panneau, exporter le SVG, rafraîchir l'aperçu, aller aux
 * motifs de hachure, en créer, en importer d'un fichier .pat, en supprimer (règle d'or : icône, barre, raccourci).
 */
export type IdCommandePlan = "plan-vectoriel" | "exporter-plan-svg" | "exporter-facades-communes" | "poser-facades-feuille" | "rafraichir-plan" | "motifs-hachure" | "nouveau-motif" | "importer-motif" | "supprimer-motif";
export interface CommandePlan {
  readonly id: IdCommandePlan;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_PLAN: readonly CommandePlan[] = (["plan-vectoriel", "exporter-plan-svg", "exporter-facades-communes", "poser-facades-feuille", "rafraichir-plan", "motifs-hachure", "nouveau-motif", "importer-motif", "supprimer-motif"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.plan.${id}` as CleMessage, court: `planche.plan.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir, rafraîchir et aller aux motifs toujours ; exporter avec un dessin ; modifier les motifs hors lecture. */
export function disponibilitePlan(id: IdCommandePlan, s: { readonly dessin: boolean; readonly motifChoisi: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "plan-vectoriel" || id === "rafraichir-plan" || id === "motifs-hachure") return { disponible: true, motif: null };
  if (id === "exporter-plan-svg" || id === "exporter-facades-communes") return s.dessin ? { disponible: true, motif: null } : { disponible: false, motif: "planche.plan.motif.vide" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "poser-facades-feuille") return { disponible: true, motif: null };
  if (id === "supprimer-motif" && !s.motifChoisi) return { disponible: false, motif: "planche.plan.motif.choisi" };
  return { disponible: true, motif: null };
}

/**
 * Feuilles (cas 4 du catalogue, étape 6) : ouvrir le panneau, créer et supprimer une feuille, ajouter et supprimer une
 * fenêtre de vue, exporter la feuille ou le jeu coché en PDF vectoriel (règle d'or : icône, barre, raccourci).
 */
export type IdCommandeFeuille = "feuilles" | "fiche-objet" | "habiller-feuille" | "nouvelle-feuille" | "supprimer-feuille" | "ajouter-fenetre" | "supprimer-fenetre" | "exporter-feuille-pdf" | "exporter-jeu-pdf" | "exporter-feuille-svg" | "exporter-feuille-html" | "controler-lisibilite" | "imprimer-feuille" | "echelle-vraie" | "proposer-echelle-format" | "lier-fenetres" | "extraire-detail" | "profil-en-long" | "coter-fenetre" | "coter-niveaux" | "cote-controle" | "points-coordonnes" | "noter-objet" | "surface-hachuree" | "poser-symbole" | "installer-trio" | "preparer-jeu-trio";
export interface CommandeFeuille {
  readonly id: IdCommandeFeuille;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_FEUILLES: readonly CommandeFeuille[] = (["feuilles", "fiche-objet", "habiller-feuille", "nouvelle-feuille", "supprimer-feuille", "ajouter-fenetre", "supprimer-fenetre", "exporter-feuille-pdf", "exporter-jeu-pdf", "exporter-feuille-svg", "exporter-feuille-html", "controler-lisibilite", "imprimer-feuille", "echelle-vraie", "proposer-echelle-format", "lier-fenetres", "extraire-detail", "profil-en-long", "coter-fenetre", "coter-niveaux", "cote-controle", "points-coordonnes", "noter-objet", "surface-hachuree", "poser-symbole", "installer-trio", "preparer-jeu-trio"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.feuilles.${id}` as CleMessage, court: `planche.feuilles.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; exporter avec une feuille (ou des feuilles cochées) ; modifier hors lecture. */
export function disponibiliteFeuille(id: IdCommandeFeuille, s: { readonly feuille: boolean; readonly fenetre: boolean; readonly cochees: number; readonly lecture: boolean; readonly liable?: boolean; readonly derivable?: boolean; readonly coupe?: boolean; readonly arete?: boolean; readonly planTrio?: boolean; readonly feuilleVide?: boolean }): Disponibilite {
  if (id === "feuilles") return { disponible: true, motif: null };
  if (id === "exporter-feuille-pdf" || id === "exporter-feuille-svg" || id === "exporter-feuille-html" || id === "controler-lisibilite" || id === "imprimer-feuille" || id === "echelle-vraie") return s.feuille ? { disponible: true, motif: null } : { disponible: false, motif: "planche.feuilles.motif.feuille" };
  if (id === "exporter-jeu-pdf") return s.cochees > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.feuilles.motif.cochees" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if ((id === "supprimer-feuille" || id === "ajouter-fenetre" || id === "profil-en-long" || id === "habiller-feuille") && !s.feuille) return { disponible: false, motif: "planche.feuilles.motif.feuille" };
  if ((id === "supprimer-fenetre" || id === "proposer-echelle-format" || id === "lier-fenetres") && !s.fenetre) return { disponible: false, motif: "planche.feuilles.motif.fenetre" };
  if (id === "lier-fenetres" && !s.liable) return { disponible: false, motif: "planche.feuilles.motif.lier" };
  if (id === "extraire-detail" && !s.derivable) return { disponible: false, motif: "planche.feuilles.motif.detail" };
  // (C2, D4a) Coter dans une fenêtre ; chaîne des niveaux sur une coupe ; cote de contrôle sur l'arête sélectionnée.
  if ((id === "coter-fenetre" || id === "coter-niveaux") && !s.fenetre) return { disponible: false, motif: "planche.feuilles.motif.fenetre" };
  if (id === "coter-niveaux" && !s.coupe) return { disponible: false, motif: "planche.feuilles.motif.coupe" };
  if (id === "cote-controle" && !s.feuille) return { disponible: false, motif: "planche.feuilles.motif.feuille" };
  if (id === "cote-controle" && !s.arete) return { disponible: false, motif: "planche.feuilles.motif.arete" };
  // (C2, D4c) Repérage : points, notes et surfaces dans une fenêtre ; symboles et flèches sur la feuille.
  if ((id === "points-coordonnes" || id === "noter-objet" || id === "surface-hachuree") && !s.fenetre) return { disponible: false, motif: "planche.feuilles.motif.fenetre" };
  if (id === "poser-symbole" && !s.feuille) return { disponible: false, motif: "planche.feuilles.motif.feuille" };
  // (C2, D5) Trio sur la feuille vide choisie ; jeu de trois nouvelles feuilles : un plan de coupe désigné dans les deux cas.
  if (id === "installer-trio" && !s.feuille) return { disponible: false, motif: "planche.feuilles.motif.feuille" };
  if (id === "installer-trio" && !s.feuilleVide) return { disponible: false, motif: "planche.feuilles.motif.feuille-vide" };
  if ((id === "installer-trio" || id === "preparer-jeu-trio") && !s.planTrio) return { disponible: false, motif: "planche.feuilles.motif.plan-trio" };
  return { disponible: true, motif: null };
}

/**
 * Réserves de chantier (cas 4 du catalogue, étape 7b) : ouvrir le panneau, lever (ou rouvrir) et supprimer la réserve
 * choisie (règle d'or : icône, barre, raccourci). L'outil Réserve épingle (registre des outils).
 */
export type IdCommandeReserve = "reserves" | "lever-reserve" | "supprimer-reserve";
export interface CommandeReserve {
  readonly id: IdCommandeReserve;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_RESERVES: readonly CommandeReserve[] = (["reserves", "lever-reserve", "supprimer-reserve"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.reserves.${id}` as CleMessage, court: `planche.reserves.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; lever et supprimer avec une réserve choisie, hors lecture. */
export function disponibiliteReserve(id: IdCommandeReserve, s: { readonly reserve: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "reserves") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (!s.reserve) return { disponible: false, motif: "planche.reserves.motif.reserve" };
  return { disponible: true, motif: null };
}

/**
 * Contrôle de l'enveloppe (cas 4 du catalogue, étape 7c) : ouvrir le panneau, désigner l'enveloppe (l'objet choisi),
 * basculer le contrôle, ajouter / supprimer une règle de hauteur (règle d'or : icône, barre, raccourci).
 */
export type IdCommandeEnveloppe = "enveloppe" | "definir-enveloppe" | "controler-enveloppe" | "ajouter-regle-hauteur" | "supprimer-regle-hauteur";
export interface CommandeEnveloppe {
  readonly id: IdCommandeEnveloppe;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_ENVELOPPE: readonly CommandeEnveloppe[] = (["enveloppe", "definir-enveloppe", "controler-enveloppe", "ajouter-regle-hauteur", "supprimer-regle-hauteur"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.enveloppe.${id}` as CleMessage, court: `planche.enveloppe.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; définir avec un seul objet choisi ; supprimer une règle avec une règle choisie ; ajouter sous 32 règles ; hors lecture. */
export function disponibiliteEnveloppe(id: IdCommandeEnveloppe, s: { readonly objet: boolean; readonly regle: boolean; readonly lecture: boolean; readonly plein?: boolean }): Disponibilite {
  if (id === "enveloppe") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "definir-enveloppe" && !s.objet) return { disponible: false, motif: "planche.enveloppe.motif.objet" };
  if (id === "supprimer-regle-hauteur" && !s.regle) return { disponible: false, motif: "planche.enveloppe.motif.regle" };
  if (id === "ajouter-regle-hauteur" && s.plein) return { disponible: false, motif: "planche.enveloppe.motif.plein" };
  return { disponible: true, motif: null };
}

/**
 * Liens de consultation (cas 4 du catalogue, étape 7d) : ouvrir le panneau (Fichier ▸ Partager un lien), créer un lien
 * figé, copier et révoquer le lien choisi (règle d'or : icône, barre, raccourci).
 */
export type IdCommandeConsultation = "partager-lien" | "creer-lien" | "copier-lien" | "revoquer-lien";
export interface CommandeConsultation {
  readonly id: IdCommandeConsultation;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_CONSULTATION: readonly CommandeConsultation[] = (["partager-lien", "creer-lien", "copier-lien", "revoquer-lien"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.consultation.${id}` as CleMessage, court: `planche.consultation.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; créer hors lecture et hors envoi ; copier et révoquer un lien choisi encore actif. */
export function disponibiliteConsultation(id: IdCommandeConsultation, s: { readonly lien: boolean; readonly actif: boolean; readonly occupe: boolean; readonly echeance?: boolean }): Disponibilite {
  if (id === "partager-lien") return { disponible: true, motif: null };
  if (s.occupe) return { disponible: false, motif: "planche.consultation.motif.occupe" };
  if (id === "creer-lien") return s.echeance === false ? { disponible: false, motif: "planche.consultation.motif.echeance" } : { disponible: true, motif: null };
  if (!s.lien) return { disponible: false, motif: "planche.consultation.motif.lien" };
  if (!s.actif) return { disponible: false, motif: "planche.consultation.motif.inactif" };
  return { disponible: true, motif: null };
}

/**
 * Fonds calés (cas 4 du catalogue, lot C4, étape 1) : ouvrir le panneau, importer un fond, caler, verrouiller, supprimer
 * le point ou le fond choisi (règle d'or : icône, barre, raccourci). L'outil Calage pose les points (registre des outils).
 */
export type IdCommandeFond = "fonds" | "importer-fond" | "caler-fond" | "verrouiller-fond" | "supprimer-point-calage" | "supprimer-fond" | "exporter-fiche" | "importer-fiche" | "importer-orthophoto" | "exporter-calage-fond" | "appliquer-fiche" | "ignorer-fiche" | "poser-orthophoto";
export interface CommandeFond {
  readonly id: IdCommandeFond;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_FONDS: readonly CommandeFond[] = (["fonds", "importer-fond", "caler-fond", "verrouiller-fond", "supprimer-point-calage", "supprimer-fond", "exporter-fiche", "importer-fiche", "importer-orthophoto", "exporter-calage-fond", "appliquer-fiche", "ignorer-fiche", "poser-orthophoto"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.fonds.${id}` as CleMessage, court: `planche.fonds.court.${id}` as CleMessage }));

/**
 * Disponibilité : ouvrir, exporter la fiche, importer une fiche et l'ignorer toujours ; importer hors lecture ; appliquer
 * une fiche reçue hors lecture ; poser l'orthophoto en attente ; exporter le calage d'un fond calé avec un point de base ;
 * le reste sur le fond choisi (déverrouillé, sauf verrouiller).
 */
export function disponibiliteFond(id: IdCommandeFond, s: { readonly fond: boolean; readonly verrouille: boolean; readonly point: boolean; readonly lecture: boolean; readonly cale?: boolean; readonly pointDeBase?: boolean; readonly fiche?: boolean; readonly orthophoto?: boolean }): Disponibilite {
  if (id === "fonds" || id === "exporter-fiche" || id === "importer-fiche") return { disponible: true, motif: null };
  if (id === "ignorer-fiche") return s.fiche ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fonds.motif.fiche" };
  if (id === "exporter-calage-fond") {
    if (!s.fond) return { disponible: false, motif: "planche.fonds.motif.fond" };
    if (!s.cale) return { disponible: false, motif: "planche.fonds.motif.non-cale" };
    return s.pointDeBase ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fonds.motif.point-de-base" };
  }
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "importer-fond") return { disponible: true, motif: null };
  if (id === "importer-orthophoto") return s.pointDeBase ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fonds.motif.point-de-base" };
  if (id === "appliquer-fiche") return s.fiche ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fonds.motif.fiche" };
  if (id === "poser-orthophoto") return s.orthophoto ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fonds.motif.orthophoto" };
  if (!s.fond) return { disponible: false, motif: "planche.fonds.motif.fond" };
  if (id === "verrouiller-fond" || id === "supprimer-fond") return { disponible: true, motif: null };
  if (s.verrouille) return { disponible: false, motif: "planche.fonds.motif.verrouille" };
  if (id === "supprimer-point-calage" && !s.point) return { disponible: false, motif: "planche.fonds.motif.point" };
  return { disponible: true, motif: null };
}

/**
 * Références verrouillées (cas 4, lot C4, étape 3) : ouvrir le panneau, charger, recharger, verrouiller, masquer,
 * contrôler le récolement, supprimer (règle d'or : icône, barre, raccourci en deux temps).
 */
export type IdCommandeReference = "references" | "charger-reference" | "recharger-reference" | "verrouiller-reference" | "afficher-reference" | "controler-recolement" | "supprimer-reference" | "reference-planche" | "extraire-planche-liee" | "reperer-ecarts-visa" | "piece-visa";
export interface CommandeReference {
  readonly id: IdCommandeReference;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_REFERENCES: readonly CommandeReference[] = (["references", "charger-reference", "recharger-reference", "verrouiller-reference", "afficher-reference", "controler-recolement", "supprimer-reference", "reference-planche", "extraire-planche-liee", "reperer-ecarts-visa", "piece-visa"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.references.${id}` as CleMessage, court: `planche.references.court.${id}` as CleMessage }));

/**
 * PDF reçu (cas 4, lot C4, étape 4) : ouvrir le panneau, ouvrir un PDF, mesurer, pointer la barre d'échelle, confirmer
 * l'échelle, insérer la page, poser une page scannée en fond (règle d'or : icône, barre, raccourci en deux temps).
 */
export type IdCommandePdf = "pdf-recu" | "ouvrir-pdf" | "mesurer-pdf" | "barre-echelle-pdf" | "confirmer-echelle-pdf" | "inserer-pdf" | "poser-fond-pdf";
export interface CommandePdf {
  readonly id: IdCommandePdf;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_PDF: readonly CommandePdf[] = (["pdf-recu", "ouvrir-pdf", "mesurer-pdf", "barre-echelle-pdf", "confirmer-echelle-pdf", "inserer-pdf", "poser-fond-pdf"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.pdf.${id}` as CleMessage, court: `planche.pdf.court.${id}` as CleMessage }));

/**
 * Disponibilité : ouvrir le panneau toujours ; ouvrir un PDF hors lecture ; mesurer et pointer la barre sur une page
 * vectorielle ; confirmer avec une échelle proposée ; insérer une page vectorielle à l'échelle confirmée (hors lecture) ;
 * poser en fond une page scannée à l'échelle confirmée (hors lecture).
 */
export function disponibilitePdf(id: IdCommandePdf, s: { readonly page: boolean; readonly vectorielle: boolean; readonly image: boolean; readonly proposee: boolean; readonly confirmee: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "pdf-recu") return { disponible: true, motif: null };
  if (id === "ouvrir-pdf") return s.lecture ? { disponible: false, motif: "planche.debit.motif.lecture" } : { disponible: true, motif: null };
  if (!s.page) return { disponible: false, motif: "planche.pdf.motif.page" };
  if (id === "mesurer-pdf" || id === "barre-echelle-pdf") return s.vectorielle ? { disponible: true, motif: null } : { disponible: false, motif: "planche.pdf.motif.vectorielle" };
  if (id === "confirmer-echelle-pdf") return s.proposee ? { disponible: true, motif: null } : { disponible: false, motif: "planche.pdf.motif.proposee" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (!s.confirmee) return { disponible: false, motif: "planche.pdf.motif.confirmee" };
  if (id === "inserer-pdf") return s.vectorielle ? { disponible: true, motif: null } : { disponible: false, motif: "planche.pdf.motif.vectorielle" };
  return s.image ? { disponible: true, motif: null } : { disponible: false, motif: "planche.pdf.motif.image" };
}

/**
 * Feuilles en DXF (cas 4, lot C4, étape 5) : ouvrir le panneau, exporter les feuilles cochées (un fichier DXF par feuille
 * ou par vue) ; règle d'or : icône, barre, raccourci en deux temps.
 */
export type IdCommandeDxf = "feuilles-dxf" | "exporter-dxf";
export interface CommandeDxf {
  readonly id: IdCommandeDxf;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_DXF: readonly CommandeDxf[] = (["feuilles-dxf", "exporter-dxf"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.dxf.${id}` as CleMessage, court: `planche.dxf.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; exporter dès qu'une feuille est cochée (l'export ne modifie rien, permis en lecture). */
export function disponibiliteDxf(id: IdCommandeDxf, s: { readonly cochees: number }): Disponibilite {
  if (id === "feuilles-dxf") return { disponible: true, motif: null };
  return s.cochees > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.dxf.motif.cochees" };
}

/** Statut des travaux (cas 4, lot C4, étape 5) : ouvrir le panneau, poser Existant, À démolir ou Projeté sur la sélection. */
export type IdCommandeTravaux = "statut-travaux" | "statut-existant" | "statut-a-demolir" | "statut-projete";
export interface CommandeTravaux {
  readonly id: IdCommandeTravaux;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_TRAVAUX: readonly CommandeTravaux[] = (["statut-travaux", "statut-existant", "statut-a-demolir", "statut-projete"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.travaux.${id}` as CleMessage, court: `planche.travaux.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; poser un statut sur au moins un objet (groupe ou composant) choisi, hors lecture. */
export function disponibiliteTravaux(id: IdCommandeTravaux, s: { readonly objets: number; readonly lecture: boolean }): Disponibilite {
  if (id === "statut-travaux") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.objets > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.travaux.motif.objets" };
}

/** Disponibilité : ouvrir toujours ; charger hors lecture ; le reste sur la référence choisie ; récolement : chargée et visible. */
export function disponibiliteReference(id: IdCommandeReference, s: { readonly reference: boolean; readonly chargee: boolean; readonly lecture: boolean; readonly objets?: boolean; readonly maillage?: boolean; readonly pieceVisa?: boolean }): Disponibilite {
  if (id === "references") return { disponible: true, motif: null };
  // C5 groupe 1 (056) : repérer les écarts exige une référence chargée et maillée (pas un nuage) ; la pièce de visa,
  // un contrôle à jour du dessin courant. Lecture seule permise : rien n'est écrit dans le dessin.
  if (id === "reperer-ecarts-visa" || id === "piece-visa") {
    if (!s.reference) return { disponible: false, motif: "planche.references.motif.reference" };
    if (!s.chargee || !s.maillage) return { disponible: false, motif: "planche.references.motif.chargee" };
    if (id === "piece-visa" && !s.pieceVisa) return { disponible: false, motif: "planche.references.motif.piece-visa" };
    return { disponible: true, motif: null };
  }
  if (id === "controler-recolement") {
    if (!s.reference) return { disponible: false, motif: "planche.references.motif.reference" };
    return s.chargee ? { disponible: true, motif: null } : { disponible: false, motif: "planche.references.motif.chargee" };
  }
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "charger-reference" || id === "reference-planche") return { disponible: true, motif: null };
  // (F19, lot 3) Extraire : un ou plusieurs groupes ou composants de la racine choisis.
  if (id === "extraire-planche-liee") return s.objets ? { disponible: true, motif: null } : { disponible: false, motif: "planche.references.planche.motif-extraire" };
  return s.reference ? { disponible: true, motif: null } : { disponible: false, motif: "planche.references.motif.reference" };
}

/** Lot L17 : commandes d'édition d'une pièce (bloc de l'Info entité ; règle d'or : icône, barre, raccourci). */
export type IdCommandePiece = "piece-section" | "piece-rotation" | "declarer-panneau";
export interface CommandePiece {
  readonly id: IdCommandePiece;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_PIECE: readonly CommandePiece[] = [
  { id: "piece-section", ...depuisRegistre("piece-section"), libelle: "planche.piece.section", court: "planche.piece.court.section" },
  { id: "piece-rotation", ...depuisRegistre("piece-rotation"), libelle: "planche.piece.rotation", court: "planche.piece.court.rotation" },
  // F08, lot 0 (maquette f08-lot0c) : une boîte déjà dessinée devient une pièce panneau (porte Bâtiment, Maj+B, 2).
  { id: "declarer-panneau", ...depuisRegistre("declarer-panneau"), libelle: "planche.panneau.declarer", court: "planche.panneau.court.declarer" },
];
/** Commandes de la barre « Édition de la pièce » (profilé) : la déclaration en panneau vit dans la porte Bâtiment. */
export const COMMANDES_BARRE_PIECE: readonly CommandePiece[] = COMMANDES_PIECE.filter((c) => c.id !== "declarer-panneau");

/** Disponibilité des commandes de pièce : une seule pièce sélectionnée, hors lecture, une section choisie (section). */
export function disponibilitePiece(id: IdCommandePiece, s: { readonly piece: boolean; readonly section: boolean; readonly lecture: boolean; readonly objet?: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "declarer-panneau") return s.objet ? { disponible: true, motif: null } : { disponible: false, motif: "planche.panneau.motif.selection" };
  if (!s.piece) return { disponible: false, motif: "planche.piece.motif.piece" };
  if (id === "piece-section" && !s.section) return { disponible: false, motif: "planche.piece.motif.section" };
  return { disponible: true, motif: null };
}

/** (F08, lot 2) Optimiser : au moins une pièce panneau dans la portée ; exporter : au moins un format placé. */
export function disponibiliteDecoupe(id: IdCommandeDecoupe, s: { readonly pieces: number; readonly formats: number }): Disponibilite {
  if (s.pieces === 0) return { disponible: false, motif: "planche.decoupe.motif.vide" };
  if (id === "exporter-plans-decoupe" && s.formats === 0) return { disponible: false, motif: "planche.decoupe.motif.sans-plan" };
  return { disponible: true, motif: null };
}

/** Disponibilité des commandes de débit : une liste non vide (hors lecture pour les écritures) ; des étiquettes à effacer. */
export function disponibiliteDebit(id: IdCommandeDebit, s: { readonly lignes: number; readonly etiquettes: number; readonly lecture: boolean }): Disponibilite {
  if (id === "liste-debit") return { disponible: true, motif: null };
  if (id === "exporter-debit") return s.lignes > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.debit.motif.vide" };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "effacer-etiquettes") return s.etiquettes > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.debit.motif.sans-etiquette" };
  return s.lignes > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.debit.motif.vide" };
}

export function disponibiliteVue(id: IdCommandeVue, s: { readonly entites: number; readonly isole: boolean; readonly dansObjet: boolean }): Disponibilite {
  if (id === "zoom-plus" || id === "zoom-moins") return { disponible: true, motif: null };
  if (id === "isoler") return s.isole || s.entites > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.objets.motif.isoler" };
  return s.dansObjet ? { disponible: true, motif: null } : { disponible: false, motif: "planche.contexte.motif" };
}

/** Cas 2 du catalogue, lot 2 : accrochage et saisie (panneaux « Accrochage » et « Mètre · Mesure », Info entité). */
export type IdCommandeAccrochage = "accrochage" | "forcer-sommet" | "forcer-milieu" | "forcer-intersection" | "forcer-quadrant" | "forcer-axe" | "forcer-guide" | "metre-mesure" | "guide-reseau" | "repartir" | "remettre-echelle";
export interface CommandeAccrochage {
  readonly id: IdCommandeAccrochage;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
const accrochage = (id: IdCommandeAccrochage): CommandeAccrochage => ({ id, ...depuisRegistre(id), libelle: `planche.accrochage.${id}` as CleMessage, court: `planche.accrochage.court.${id}` as CleMessage });
export const COMMANDES_ACCROCHAGE: readonly CommandeAccrochage[] = (["accrochage", "forcer-sommet", "forcer-milieu", "forcer-intersection", "forcer-quadrant", "forcer-axe", "forcer-guide", "metre-mesure", "guide-reseau", "repartir", "remettre-echelle"] as const).map(accrochage);
/** Genre forcé par chaque commande « forcer-… » (Alt + 1 à 6). */
export const GENRE_FORCE: Readonly<Partial<Record<IdCommandeAccrochage, "sommet" | "milieu" | "intersection" | "quadrant" | "axe" | "guide">>> = {
  "forcer-sommet": "sommet",
  "forcer-milieu": "milieu",
  "forcer-intersection": "intersection",
  "forcer-quadrant": "quadrant",
  "forcer-axe": "axe",
  "forcer-guide": "guide",
};

/**
 * Disponibilité : les panneaux et le genre forcé toujours ; guide en réseau avec un guide du Mètre ; répartir avec une
 * mesure du Mètre et une sélection ; remise à l'échelle avec un seul objet choisi et deux distances valides. Hors lecture.
 */
export function disponibiliteAccrochage(id: IdCommandeAccrochage, s: { readonly lecture: boolean; readonly guide: boolean; readonly mesure: boolean; readonly selection: number; readonly echelle: boolean }): Disponibilite {
  if (id === "accrochage" || id === "metre-mesure" || GENRE_FORCE[id]) return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "guide-reseau") return s.guide ? { disponible: true, motif: null } : { disponible: false, motif: "planche.accrochage.motif.guide" };
  if (id === "repartir") {
    if (!s.mesure) return { disponible: false, motif: "planche.accrochage.motif.mesure" };
    return s.selection > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.accrochage.motif.selection" };
  }
  return s.echelle ? { disponible: true, motif: null } : { disponible: false, motif: "planche.accrochage.motif.echelle" };
}

/**
 * Cas 2 du catalogue, lot 4 : balises (panneau Balises), scènes et plans de coupe (panneau Scènes, Info entité) et gabarit
 * d'agence (panneau « Nouvelle Planche »).
 */
export type IdCommandeBalise = "verrouiller-balise" | "balises-phase" | "classer-selection" | "vue-etat";
/** F14, lot 1 : renommer et dupliquer la scène active, nouveau dossier de scènes (famille « Matières et rendu », Maj+M). */
export type IdCommandeScene = "scenes-types" | "avancer-coupe" | "reculer-coupe" | "scene-face-coupe" | "creer-faces-coupe" | "actualiser-faces-coupe" | "grille-niveaux-faces-coupe" | "renommer-scene" | "dupliquer-scene" | "dossier-scenes" | "exporter-images-scenes" | "recalculer-vignettes-scenes";
export type IdCommandeGabarit = "gabarit" | "importer-gabarit" | "enregistrer-gabarit" | "creer-planche-gabarit";
export interface CommandeLot4<I extends string> {
  readonly id: I;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
const lot4 = <I extends string>(famille: "balise" | "scene" | "gabarit" | "echange" | "version" | "modelisation") => (id: I): CommandeLot4<I> => ({ id, ...depuisRegistre(id), libelle: `planche.${famille}.${id}` as CleMessage, court: `planche.${famille}.court.${id}` as CleMessage });
export const COMMANDES_BALISE: readonly CommandeLot4<IdCommandeBalise>[] = (["verrouiller-balise", "balises-phase", "classer-selection", "vue-etat"] as const).map(lot4<IdCommandeBalise>("balise"));
export const COMMANDES_SCENE: readonly CommandeLot4<IdCommandeScene>[] = (["scenes-types", "avancer-coupe", "reculer-coupe", "scene-face-coupe", "creer-faces-coupe", "actualiser-faces-coupe", "grille-niveaux-faces-coupe", "renommer-scene", "dupliquer-scene", "dossier-scenes", "exporter-images-scenes", "recalculer-vignettes-scenes"] as const).map(lot4<IdCommandeScene>("scene"));
export const COMMANDES_GABARIT: readonly CommandeLot4<IdCommandeGabarit>[] = (["gabarit", "importer-gabarit", "enregistrer-gabarit", "creer-planche-gabarit"] as const).map(lot4<IdCommandeGabarit>("gabarit"));
/** Cas 2, lot 6 : panneau « Fichier natif et image » (Alt + F1). L'export avec rapport passe par Fichier > Exporter. */
/** « importer-svg » : F15, lot 1, ouvrir un fichier SVG avec ses groupes (Ctrl+Maj+Espace, Maj+I, S). */
export type IdCommandeEchange = "exporter-gltf" | "natif-image" | "importer-svg";
export const COMMANDES_ECHANGE: readonly CommandeLot4<IdCommandeEchange>[] = (["exporter-gltf", "natif-image", "importer-svg"] as const).map(lot4<IdCommandeEchange>("echange"));
/** Le fichier natif et l'image se lisent et s'écrivent toujours, même en consultation. */
export const disponibiliteEchange = (_id: IdCommandeEchange): Disponibilite => ({ disponible: true, motif: null });
/** Cas 2, lot 7 : versions, jalons et brouillon (raccourcis en deux temps : Ctrl+Maj+Espace, puis une touche). */
export type IdCommandeVersion = "versions" | "poser-jalon" | "consultation" | "comparer" | "brouillon" | "fiche-projet" | "appliquer-brouillon" | "garder-brouillon" | "abandonner-brouillon";
export const COMMANDES_VERSION: readonly CommandeLot4<IdCommandeVersion>[] = (["versions", "poser-jalon", "consultation", "comparer", "brouillon", "fiche-projet", "appliquer-brouillon", "garder-brouillon", "abandonner-brouillon"] as const).map(lot4<IdCommandeVersion>("version"));
/**
 * Poser un jalon écrit dans le registre de la Planche : refusé en lecture (consultation comprise). Les panneaux s'ouvrent
 * toujours ; la consultation se quitte toujours.
 */
export function disponibiliteVersion(id: IdCommandeVersion, s: { readonly lecture: boolean; readonly brouillon?: boolean }): Disponibilite {
  if (id === "appliquer-brouillon" || id === "garder-brouillon" || id === "abandonner-brouillon") {
    if (!s.brouillon) return { disponible: false, motif: "planche.brouillon.motif.aucun" };
    if (s.lecture && id !== "abandonner-brouillon") return { disponible: false, motif: "planche.debit.motif.lecture" };
    return { disponible: true, motif: null };
  }
  if (id === "poser-jalon" && s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return { disponible: true, motif: null };
}

/** Cas 2, lot 8 : outils de modélisation et composants (raccourcis en deux temps : Ctrl+Maj+Espace, puis un chiffre). */
export type IdCommandeModelisation =
  | "extrusion-hauteur"
  | "creer-couches"
  | "prolonger-arete"
  | "composants-agence"
  | "ajuster-baie"
  | "remplacer-occurrences"
  | "soustraire-garder"
  | "caler-deux-points"
  | "selection-altitudes"
  | "selection-boite"
  | "miroir-lisible"
  | "ecreter-enveloppe"
  | "vue-ortho"
  | "verticales-droites"
  | "eclater-axonometrie"
  | "echelle-graphique"
  | "aire-projetee";
export const COMMANDES_MODELISATION: readonly CommandeLot4<IdCommandeModelisation>[] = ([
  "extrusion-hauteur",
  "creer-couches",
  "prolonger-arete",
  "composants-agence",
  "ajuster-baie",
  "remplacer-occurrences",
  "soustraire-garder",
  "caler-deux-points",
  "selection-altitudes",
  "selection-boite",
  "miroir-lisible",
  "ecreter-enveloppe",
  "vue-ortho",
  "verticales-droites",
  "eclater-axonometrie",
  "echelle-graphique",
  "aire-projetee",
] as const).map(lot4<IdCommandeModelisation>("modelisation"));
/** Commandes du lot 8 qui modifient le dessin : refusées en lecture (consultation, vue éclatée comprises). */
const MODIFIENT_L8: ReadonlySet<IdCommandeModelisation> = new Set(["creer-couches", "prolonger-arete", "ajuster-baie", "remplacer-occurrences", "soustraire-garder", "caler-deux-points", "miroir-lisible", "ecreter-enveloppe"]);
/**
 * Disponibilité d'une commande du lot 8. Les panneaux s'ouvrent toujours ; « Soustraire » ouvre son panneau s'il est
 * fermé (`panneau` faux), puis agit. Les motifs disent ce qu'il faut choisir.
 */
export function disponibiliteModelisation(
  id: IdCommandeModelisation,
  s: { readonly lecture: boolean; readonly faces: number; readonly aretes: number; readonly objets: number; readonly selection: number; readonly panneau: boolean; readonly gardeCorps?: boolean },
): Disponibilite {
  if (id === "soustraire-garder" && !s.panneau) return { disponible: true, motif: null };
  if (MODIFIENT_L8.has(id) && s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "creer-couches" && s.faces !== 1) return { disponible: false, motif: "planche.l8.motif.face" };
  if (id === "prolonger-arete" && (s.aretes < 1 || s.selection !== 2)) return { disponible: false, motif: "planche.l8.motif.arete-limite" };
  // Un garde-corps se pose aussi sans rien choisir : ses extrémités sont cliquées dans la vue.
  if (id === "ajuster-baie" && s.faces + s.aretes < 1 && s.objets !== 1 && !s.gardeCorps) return { disponible: false, motif: "planche.l8.motif.baie" };
  if ((id === "remplacer-occurrences" || id === "caler-deux-points") && s.objets < 1) return { disponible: false, motif: "planche.l8.motif.objets" };
  if ((id === "soustraire-garder" || id === "ecreter-enveloppe") && s.objets < 2) return { disponible: false, motif: "planche.l8.motif.deux-objets" };
  if ((id === "miroir-lisible" || id === "aire-projetee") && s.selection < 1) return { disponible: false, motif: "planche.l8.motif.selection" };
  return { disponible: true, motif: null };
}

/** Balises : verrouiller la balise courante ; classer une sélection ; balises de phase et vues d'état sur un dessin modifiable. */
export function disponibiliteBalise(id: IdCommandeBalise, s: { readonly lecture: boolean; readonly courante: boolean; readonly selection: number; readonly phases: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "verrouiller-balise") return s.courante ? { disponible: true, motif: null } : { disponible: false, motif: "planche.balise.motif.courante" };
  if (id === "classer-selection") return s.selection > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.balise.motif.selection" };
  if (id === "vue-etat") return s.phases ? { disponible: true, motif: null } : { disponible: false, motif: "planche.balise.motif.phases" };
  return { disponible: true, motif: null };
}

/** Scènes : scènes types avec un gabarit qui en déclare ; décalage et scène face à la coupe avec un plan de coupe choisi. */
export function disponibiliteScene(id: IdCommandeScene, s: { readonly lecture: boolean; readonly typesGabarit: number; readonly plan: boolean; readonly active?: boolean; readonly facesCoupe?: number; readonly dans?: boolean; readonly nombreScenes?: number }): Disponibilite {
  if(id==="exporter-images-scenes"||id==="recalculer-vignettes-scenes")return (s.nombreScenes??0)>0 ? {disponible:true,motif:null}:{disponible:false,motif:"planche.f14.3.refus.vide"};
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "dossier-scenes") return { disponible: true, motif: null };
  if (id === "renommer-scene" || id === "dupliquer-scene") return s.active ? { disponible: true, motif: null } : { disponible: false, motif: "planche.scene.motif.active" };
  if (id === "scenes-types") return s.typesGabarit > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.scene.motif.gabarit" };
  if (s.plan && (id === "creer-faces-coupe" || id === "actualiser-faces-coupe" || id === "grille-niveaux-faces-coupe")) {
    if (s.dans) return { disponible: false, motif: "planche.scene.f10.racine" };
    const n = s.facesCoupe ?? 0;
    if (n > 1) return { disponible: false, motif: "planche.scene.f10.erreur.topologie" };
    if (id === "creer-faces-coupe" && n > 0) return { disponible: false, motif: "planche.scene.f10.erreur.deja-cree" };
    if ((id === "actualiser-faces-coupe" || id === "grille-niveaux-faces-coupe") && n === 0) return { disponible: false, motif: "planche.scene.f10.erreur.sans-groupe" };
  }
  return s.plan ? { disponible: true, motif: null } : { disponible: false, motif: "planche.scene.motif.plan" };
}

/** Gabarit : le panneau, l'import et la création toujours ; enregistrer avec au moins une balise. */
export function disponibiliteGabarit(id: IdCommandeGabarit, s: { readonly balises: number; readonly choisi: boolean }): Disponibilite {
  if (id === "gabarit" || id === "importer-gabarit") return { disponible: true, motif: null };
  if (id === "enregistrer-gabarit") return s.balises > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.gabarit.motif.balises" };
  // Créer la Planche : depuis le gabarit choisi, ou vide sans gabarit (« Planche vide »).
  return { disponible: true, motif: null };
}

/**
 * IFC structuré (cas 4, lot C4, étape 6) : panneau d'export (contrôler, exporter) et panneau d'import (choisir un fichier,
 * importer) ; règle d'or : icône, barre, raccourci en deux temps.
 */
export type IdCommandeIfc = "ifc-structure" | "exporter-ifc" | "controler-ifc" | "import-ifc" | "importer-ifc" | "classer-objet-ifc";
export interface CommandeIfc {
  readonly id: IdCommandeIfc;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_IFC: readonly CommandeIfc[] = (["ifc-structure", "exporter-ifc", "controler-ifc", "import-ifc", "importer-ifc", "classer-objet-ifc"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.ifc.${id}` as CleMessage, court: `planche.ifc.court.${id}` as CleMessage }));
/** (F16, lot 1) Raccourci de « Classer l'objet », montré dans la rubrique BIM d'Info entité. */
export const COMMANDE_CLASSER_IFC: string = COMMANDES_IFC.find((c) => c.id === "classer-objet-ifc")!.raccourci;

/**
 * Disponibilité : ouvrir et contrôler toujours ; exporter sauf constat bloquant (modèle vide ; l'export ne modifie rien,
 * permis en lecture) ; importer un fichier lu, hors lecture.
 */
export function disponibiliteIfc(id: IdCommandeIfc, s: { readonly bloquant: boolean; readonly lu: boolean; readonly lecture: boolean; readonly objets?: number }): Disponibilite {
  // (F16, lot 1 ; IP-4c) Classer : un ou plusieurs objets de la racine sélectionnés (Info entité s'ouvre aussi en lecture).
  if (id === "classer-objet-ifc") return (s.objets ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.ifc.motif.un-objet" };
  if (id === "ifc-structure" || id === "import-ifc" || id === "controler-ifc") return { disponible: true, motif: null };
  if (id === "exporter-ifc") return s.bloquant ? { disponible: false, motif: "planche.ifc.motif.vide" } : { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.lu ? { disponible: true, motif: null } : { disponible: false, motif: "planche.ifc.motif.fichier" };
}

/**
 * Formats des fabricants et relevé au capteur (cas 4, lot C4, étape 7a) : un panneau, deux poses (objets du dessin ou
 * référence contrôlée) ; règle d'or : icône, barre, raccourci en deux temps.
 */
export type IdCommandeFabricant = "import-fabricant" | "importer-fabricant" | "releve-capteur" | "poser-releve";
export interface CommandeFabricant {
  readonly id: IdCommandeFabricant;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_FABRICANT: readonly CommandeFabricant[] = (["import-fabricant", "importer-fabricant", "releve-capteur", "poser-releve"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.fabricant.${id}` as CleMessage, court: `planche.fabricant.court.${id}` as CleMessage }));

/** Disponibilité : ouvrir toujours ; poser un fichier lu (format accepté), hors lecture. */
export function disponibiliteFabricant(id: IdCommandeFabricant, s: { readonly lu: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "import-fabricant" || id === "releve-capteur") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.lu ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fabricant.motif.fichier" };
}

/**
 * KML / KMZ (cas 4, lot C4, étape 7b) : un panneau ; importer exige un fichier lu et un point de base (la projection en
 * part) ; la définition du système (.prj) est facultative quand Fadi connaît le système.
 */
export type IdCommandeKml = "import-kml" | "importer-kml" | "definition-systeme";
export interface CommandeKml {
  readonly id: IdCommandeKml;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_KML: readonly CommandeKml[] = (["import-kml", "importer-kml", "definition-systeme"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.kml.${id}` as CleMessage, court: `planche.kml.court.${id}` as CleMessage }));

export function disponibiliteKml(id: IdCommandeKml, s: { readonly lu: boolean; readonly pointDeBase: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "import-kml") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "definition-systeme") return s.pointDeBase ? { disponible: true, motif: null } : { disponible: false, motif: "planche.kml.motif.point-de-base" };
  if (!s.lu) return { disponible: false, motif: "planche.kml.motif.fichier" };
  return s.pointDeBase ? { disponible: true, motif: null } : { disponible: false, motif: "planche.kml.motif.point-de-base" };
}

/**
 * Redressement d'une photo sur quatre points (cas 4, lot C4, étape 7c) : un panneau ; poser exige une photo, les quatre
 * coins pointés et les dimensions du rectangle saisies.
 */
export type IdCommandeRedressement = "redresser-photo" | "poser-redressee" | "effacer-points-redressement";
export interface CommandeRedressement {
  readonly id: IdCommandeRedressement;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_REDRESSEMENT: readonly CommandeRedressement[] = (["redresser-photo", "poser-redressee", "effacer-points-redressement"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.redressement.${id}` as CleMessage, court: `planche.redressement.court.${id}` as CleMessage }));

/** Cas 2, lot 5 (n° 110) : course solaire et masques depuis un point (barre du panneau Ombres). */
export type IdCommandeSoleil = "course-solaire" | "etude-solaire" | "exporter-serie-soleil" | "diagramme-solaire-3d" | "poser-diagramme-solaire" | "heures-ensoleillement" | "exporter-ensoleillement-csv" | "capturer-ombre" | "capturer-serie-ombres" | "ombres-cumulees" | "ombre-voisins" | "irradiation" | "lire-fichier-meteo" | "exporter-irradiation-csv";
export interface CommandeSoleil {
  readonly id: IdCommandeSoleil;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_SOLEIL: readonly CommandeSoleil[] = [
  { id: "course-solaire", ...depuisRegistre("course-solaire"), libelle: "planche.l5.course-solaire", court: "planche.l5.court.course-solaire" },
  // Famille F17, lots 1 et 2 (29 novembre 2026, point 34).
  ...(["etude-solaire", "exporter-serie-soleil", "diagramme-solaire-3d", "poser-diagramme-solaire"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.f17.${id}` as CleMessage, court: `planche.f17.court.${id}` as CleMessage })),
  // Famille F17, socle 0 et lot 3 (4 décembre 2026, n° 95) : heures d'ensoleillement par face et leur CSV.
  ...(["heures-ensoleillement", "exporter-ensoleillement-csv"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.f17.${id}` as CleMessage, court: `planche.f17.court.${id}` as CleMessage })),
  // Famille F17, lot 4 (5 décembre 2026, n° 105) : capturer l'ombre, série d'une journée, ombres cumulées.
  ...(["capturer-ombre", "capturer-serie-ombres", "ombres-cumulees"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.f17.${id}` as CleMessage, court: `planche.f17.court.${id}` as CleMessage })),
  // Famille F17, lot 5 (5 décembre 2026, n° 103) : ombre ajoutée sur les voisins, avant et après projet.
  { id: "ombre-voisins", ...depuisRegistre("ombre-voisins"), libelle: "planche.f17.ombre-voisins", court: "planche.f17.court.ombre-voisins" },
  // Famille F17, lot 6 (5 décembre 2026, n° 104) : irradiation depuis un fichier météo EPW sourcé.
  ...(["irradiation", "lire-fichier-meteo", "exporter-irradiation-csv"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.f17.${id}` as CleMessage, court: `planche.f17.court.${id}` as CleMessage })),
];
/**
 * Course solaire et diagramme 3D : toujours disponibles, consultation comprise (rien n'est modifié ; sans position, la
 * latitude du panneau Ombres sert). Créer les scènes et poser le diagramme modifient la Planche : refusés en lecture seule.
 * Exporter la série demande au moins une scène cochée ; poser le diagramme demande l'Emplacement (le diagramme posé en dépend).
 */
export function disponibiliteSoleil(id: IdCommandeSoleil, s: { readonly lecture?: boolean; readonly scenesCochees?: number; readonly emplacement?: boolean; readonly facesAnalyse?: number; readonly calculEnCours?: boolean; readonly serieEnCours?: boolean; readonly resultatEnsoleillement?: boolean; readonly voisins?: number; readonly projet?: number; readonly meteo?: boolean; readonly sourceMeteo?: boolean; readonly calculIrradiationEnCours?: boolean; readonly resultatIrradiation?: boolean } = {}): Disponibilite {
  // Irradiation (F17, lot 6) : affichage seul, permis en consultation ; fichier météo lu et sa source saisie, Emplacement
  // et faces exigés. Lire un fichier météo : toujours (rien n'est modifié dans le modèle).
  if (id === "irradiation") {
    if (s.calculIrradiationEnCours) return { disponible: false, motif: "planche.f17.motif.calcul-en-cours" };
    if (!s.meteo) return { disponible: false, motif: "planche.f17.irradiation.motif.sans-fichier" };
    if (!s.sourceMeteo) return { disponible: false, motif: "planche.f17.irradiation.refus.source" };
    if (!s.emplacement) return { disponible: false, motif: "planche.f17.irradiation.refus.emplacement" };
    if ((s.facesAnalyse ?? 0) === 0) return { disponible: false, motif: "planche.f17.motif.sans-faces" };
    return { disponible: true, motif: null };
  }
  if (id === "lire-fichier-meteo") return s.calculIrradiationEnCours ? { disponible: false, motif: "planche.f17.motif.calcul-en-cours" } : { disponible: true, motif: null };
  if (id === "exporter-irradiation-csv") return s.resultatIrradiation ? { disponible: true, motif: null } : { disponible: false, motif: "planche.f17.motif.sans-resultat" };
  // Capturer l'ombre et la série (F17, lot 4) : elles posent des groupes, donc refusées en lecture seule ; Emplacement et
  // face exigés (refus motivés, rien n'est modifié).
  if (id === "capturer-ombre" || id === "capturer-serie-ombres") {
    if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
    // Une série à la fois : elle est calculée hors du fil principal, puis posée en un pas.
    if (id === "capturer-serie-ombres" && s.serieEnCours) return { disponible: false, motif: "planche.f17.motif.calcul-en-cours" };
    if (!s.emplacement) return { disponible: false, motif: "planche.f17.ombre.refus.emplacement" };
    if ((s.facesAnalyse ?? 0) === 0) return { disponible: false, motif: "planche.f17.ombre.refus.face" };
    return { disponible: true, motif: null };
  }
  // Heures d'ensoleillement (F17, lot 3) et ombres cumulées (lot 4) : affichage seul, permis en consultation ; faces et
  // Emplacement exigés.
  if (id === "heures-ensoleillement" || id === "ombres-cumulees") {
    if (s.calculEnCours) return { disponible: false, motif: "planche.f17.motif.calcul-en-cours" };
    if (!s.emplacement) return { disponible: false, motif: "planche.f17.heures.refus.emplacement" };
    if ((s.facesAnalyse ?? 0) === 0) return { disponible: false, motif: "planche.f17.motif.sans-faces" };
    return { disponible: true, motif: null };
  }
  // Ombre sur les voisins (F17, lot 5) : affichage seul, permis en consultation ; Emplacement, voisins et projet exigés.
  if (id === "ombre-voisins") {
    if (s.calculEnCours) return { disponible: false, motif: "planche.f17.motif.calcul-en-cours" };
    if (!s.emplacement) return { disponible: false, motif: "planche.f17.heures.refus.emplacement" };
    if ((s.voisins ?? 0) === 0) return { disponible: false, motif: "planche.f17.voisins.refus.voisins" };
    if ((s.projet ?? 0) === 0) return { disponible: false, motif: "planche.f17.voisins.refus.projet" };
    return { disponible: true, motif: null };
  }
  // F17, lot R (validation 106, maquette f17-lotR-b) : course solaire refusée sans Emplacement, aucune latitude devinée.
  if (id === "course-solaire" && !s.emplacement) return { disponible: false, motif: "planche.f17.course.refus.emplacement" };
  if (id === "exporter-ensoleillement-csv") return s.resultatEnsoleillement ? { disponible: true, motif: null } : { disponible: false, motif: "planche.f17.motif.sans-resultat" };
  if ((id === "etude-solaire" || id === "poser-diagramme-solaire") && s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "poser-diagramme-solaire" && !s.emplacement) return { disponible: false, motif: "planche.f17.motif.sans-emplacement" };
  if (id === "exporter-serie-soleil" && (s.scenesCochees ?? 0) === 0) return { disponible: false, motif: "planche.f17.motif.aucune-scene" };
  return { disponible: true, motif: null };
}

export function disponibiliteRedressement(id: IdCommandeRedressement, s: { readonly photo: boolean; readonly points: number; readonly dimensions: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "redresser-photo") return { disponible: true, motif: null };
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (!s.photo) return { disponible: false, motif: "planche.redressement.motif.photo" };
  if (id === "effacer-points-redressement") return s.points > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.redressement.motif.aucun-point" };
  if (s.points < 4) return { disponible: false, motif: "planche.redressement.motif.points" };
  return s.dimensions ? { disponible: true, motif: null } : { disponible: false, motif: "planche.redressement.motif.dimensions" };
}

/**
 * Visionneuse hors ligne (cas 4, lot C4, étape 7d : D10-F14-085) : un panneau ; l'export écrit un seul fichier HTML,
 * consultable sans réseau. Il exige une maquette non vide ; il reste permis en lecture seule (rien n'est modifié).
 */
export type IdCommandeVisionneuse = "visionneuse" | "exporter-visionneuse";
export interface CommandeVisionneuse {
  readonly id: IdCommandeVisionneuse;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
/** A12 : Visite virtuelle (extension « Visite virtuelle »), une liste comme les autres familles (registre-interface). */
export const COMMANDES_VISITE = (["visite-virtuelle"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: "commande.visite-virtuelle" as CleMessage }));

export const COMMANDES_VISIONNEUSE: readonly CommandeVisionneuse[] = (["visionneuse", "exporter-visionneuse"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.visionneuse.${id}` as CleMessage, court: `planche.visionneuse.court.${id}` as CleMessage }));

export function disponibiliteVisionneuse(id: IdCommandeVisionneuse, s: { readonly nonVide: boolean }): Disponibilite {
  if (id === "visionneuse") return { disponible: true, motif: null };
  return s.nonVide ? { disponible: true, motif: null } : { disponible: false, motif: "planche.visionneuse.motif.vide" };
}

/**
 * Lot d'échange daté (cas 4, lot C4, étape 7e : D10-F14-082) : un panneau ; émettre exige un nom de jeu et au moins une
 * sortie cochée. L'émission ne modifie pas le dessin : elle reste permise en lecture seule.
 */
export type IdCommandeLot = "lot-echange" | "emettre-lot" | "preparer-jalon" | "partager-jalon" | "publier-jalon";
/** Commandes du jalon (C5 groupe 4) : traitées par le panneau d'émission, qui garde ses propres conditions. */
export type IdCommandeJalon = "preparer-jalon" | "partager-jalon" | "publier-jalon";
export interface CommandeLot {
  readonly id: IdCommandeLot;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_LOT: readonly CommandeLot[] = (["lot-echange", "emettre-lot", "preparer-jalon", "partager-jalon", "publier-jalon"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.lot.${id}` as CleMessage, court: `planche.lot.court.${id}` as CleMessage }));

export function disponibiliteLot(id: IdCommandeLot, s: { readonly jeu: boolean; readonly sorties: number; readonly enCours: boolean; readonly lecture?: boolean }): Disponibilite {
  if (id === "lot-echange") return { disponible: true, motif: null };
  // Le jalon se prépare, se partage et se publie depuis une Planche modifiable ; le panneau vérifie le reste (jalon,
  // repère, droits du projet) et motive chaque refus.
  if (id === "preparer-jalon" || id === "partager-jalon" || id === "publier-jalon") return s.lecture ? { disponible: false, motif: "planche.lot.motif.lecture" } : { disponible: true, motif: null };
  if (s.enCours) return { disponible: false, motif: "planche.lot.motif.en-cours" };
  if (!s.jeu) return { disponible: false, motif: "planche.lot.motif.jeu" };
  return s.sorties > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.lot.motif.sorties" };
}

/**
 * Nuage de points (cas 4, lot C4, étape 7f : D10-F23a-009) : un panneau ; ajuster un plan exige trois points mesurés
 * choisis au moins. Rien n'est écrit dans le dessin : permis en lecture seule.
 */
export type IdCommandeNuage = "nuage" | "ajuster-plan-nuage" | "plan-travail-nuage" | "poser-face-nuage";
export interface CommandeNuage {
  readonly id: IdCommandeNuage;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly court: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_NUAGE: readonly CommandeNuage[] = (["nuage", "ajuster-plan-nuage", "plan-travail-nuage", "poser-face-nuage"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.nuage.${id}` as CleMessage, court: `planche.nuage.court.${id}` as CleMessage }));

/**
 * Télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028) : une commande, toujours disponible ; elle associe l'appareil
 * (fenêtre du navigateur) ou le déconnecte, et ouvre le panneau Télémètre.
 */
export type IdCommandeTelemetre = "telemetre";
export interface CommandeTelemetre {
  readonly id: IdCommandeTelemetre;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_TELEMETRE: readonly CommandeTelemetre[] = [{ id: "telemetre", ...depuisRegistre("telemetre"), libelle: "planche.telemetre.telemetre" }];

/**
 * Bibliothèque d'éléments (écart 8 de l'audit des extensions, 28.11.2026 ; maquettes
 * `analyses/conformite-extensions/bibliotheque/maquette-bib-1-panneau.png` et `-2-poser.png`) : une commande, toujours
 * disponible ; elle ouvre le panneau, qui lit les éléments en base.
 */
export interface CommandeBibliotheque {
  readonly id: "bibliotheque";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_BIBLIOTHEQUE: readonly CommandeBibliotheque[] = [{ id: "bibliotheque", ...depuisRegistre("bibliotheque"), libelle: "planche.bibliotheque.bibliotheque" }];

/**
 * Élévations développées cotées (cas 4, lot C1, étape 8 : D5-F6-032 ; maquettes `cas-4/maquettes/c1-etape-8a-*.png` et
 * `c1-etape-8b-*.png`) : une commande, toujours disponible ; elle ouvre le panneau, où l'on choisit les murs.
 */
export interface CommandeElevations {
  readonly id: "elevations";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_ELEVATIONS: readonly CommandeElevations[] = [{ id: "elevations", ...depuisRegistre("elevations"), libelle: "planche.elevations.titre" }];

/** Types de murs en couches (cas 4, lot C1, suite point 2 : D4-F5-004) : une commande, toujours disponible ; elle ouvre le panneau. */
export interface CommandeTypesMurs {
  readonly id: "types-murs";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_TYPES_MURS: readonly CommandeTypesMurs[] = [{ id: "types-murs", ...depuisRegistre("types-murs"), libelle: "planche.types-murs.titre" }];

/** Scinder et joindre des murs (cas 4, lot C1, suite point 3 : D4-F5-073) : chaque commande ouvre son panneau. */
export type IdCommandeEditionMur = "scinder-mur" | "joindre-murs";
export interface CommandeEditionMur {
  readonly id: IdCommandeEditionMur;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_EDITION_MUR: readonly CommandeEditionMur[] = [
  { id: "scinder-mur", ...depuisRegistre("scinder-mur"), libelle: "planche.scinder-mur.titre" },
  { id: "joindre-murs", ...depuisRegistre("joindre-murs"), libelle: "planche.joindre-murs.titre" },
];

/** Disponibilité : hors lecture ; Scinder sur un mur sélectionné, Joindre sur deux murs sélectionnés. */
export function disponibiliteEditionMur(id: IdCommandeEditionMur, s: { readonly murs: number; readonly autres: number; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  if (id === "scinder-mur") return s.murs === 1 && s.autres === 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.scinder-mur.motif.selection" };
  return s.murs === 2 && s.autres === 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.joindre-murs.motif.selection" };
}

/**
 * Réseaux électriques (famille F21, lot 0 ; maquettes `analyses/familles/F21-Reseaux/maquettes/f21-lot0*.png`, point 42) :
 * « Nomenclature électrique » (Maj+B, Maj+O), toujours disponible, ouvre le panneau Réseaux électriques.
 */
export interface CommandeReseaux {
  /** (Lot 1) « Trame de luminaires » (Maj+B, Maj+G) ouvre le panneau en mode trame. */
  readonly id: "reseaux-electriques" | "trame-luminaires";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}

/**
 * Extension « Fabrication » (F22, lots 0 et 1, point 29 du 29.11.2026 ; maquettes `analyses/familles/F22-Fabrication/
 * maquettes/f22-lot*.png`) : mettre à plat les faces choisies en gabarit de découpe, exporter le gabarit en SVG ou DXF.
 */
export type IdCommandePatron = "reunir-patron" | "separer-patron" | "editer-languette";
export type IdCommandeFabrication = "mettre-a-plat" | "exporter-gabarit" | "deplier" | IdCommandePatron;
export interface CommandeFabrication {
  readonly id: IdCommandeFabrication;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_RESEAUX: readonly CommandeReseaux[] = [
  { id: "reseaux-electriques", ...depuisRegistre("reseaux-electriques"), libelle: "planche.reseaux.commande" },
  { id: "trame-luminaires", ...depuisRegistre("trame-luminaires"), libelle: "planche.reseaux.titre.trame" },
];

export const COMMANDES_PATRON: Readonly<Record<IdCommandePatron, CommandeFabrication>> = {
  "reunir-patron": { id: "reunir-patron", ...depuisRegistre("reunir-patron"), libelle: "planche.patron.reunir" },
  "separer-patron": { id: "separer-patron", ...depuisRegistre("separer-patron"), libelle: "planche.patron.separer" },
  "editer-languette": { id: "editer-languette", ...depuisRegistre("editer-languette"), libelle: "planche.patron.editer-languette" },
};
export const estCommandePatron = (id: string): id is IdCommandePatron => Object.hasOwn(COMMANDES_PATRON, id);

export const COMMANDES_FABRICATION: readonly CommandeFabrication[] = [
  ...(["mettre-a-plat", "exporter-gabarit", "deplier"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.fabrication.${id}` as const })),
  ...Object.values(COMMANDES_PATRON),
];
/** Mettre à plat : des faces ou des objets choisis ; Exporter : un gabarit choisi (ou ouvert). */
export function disponibiliteFabrication(id: IdCommandeFabrication, s: {
  readonly lecture: boolean;
  readonly entites: number;
  readonly gabarit: boolean;
  readonly patron?: { readonly paireReunie: boolean | null };
}): Disponibilite {
  if (estCommandePatron(id)) {
    if (s.lecture) return { disponible: false, motif: "planche.lecture.message" };
    if (!s.patron) return { disponible: false, motif: "planche.patron.motif.selection" };
    if (s.patron.paireReunie !== (id === "separer-patron")) return { disponible: false, motif: "planche.patron.motif.paire" };
    return { disponible: true, motif: null };
  }
  if (id === "deplier") {
    if (s.lecture) return { disponible: false, motif: "planche.lecture.message" };
    return s.entites === 1 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.deplier.err.objet" };
  }
  if (id === "mettre-a-plat") {
    if (s.lecture) return { disponible: false, motif: "planche.lecture.message" };
    return s.entites > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fabrication.motif.rien" };
  }
  return s.gabarit ? { disponible: true, motif: null } : { disponible: false, motif: "planche.fabrication.motif.pas-gabarit" };
}

/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6 : D1-F19-034 ; maquettes `c1-etape-6a-a-plusieurs.png` et
 * `c1-etape-6b-session.png`) : une commande, toujours disponible ; elle ouvre le panneau de la session.
 */
export interface CommandeSessionDessin {
  readonly id: "session-dessin";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
/**
 * Métrés (famille F11, lots 0 et 1, point 41 du 29.11.2026 ; maquettes `analyses/familles/F11-Metres/maquettes/`) : une
 * commande, toujours disponible ; elle ouvre le panneau « Métrés ».
 */
export interface CommandeMetres {
  readonly id: "metres" | "metre-classe";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_METRES: readonly CommandeMetres[] = [
  { id: "metres", ...depuisRegistre("metres"), libelle: "planche.metres.titre" },
  { id: "metre-classe", ...depuisRegistre("metre-classe"), libelle: "planche.metre-classe.titre" },
];

export const COMMANDES_SESSION_DESSIN: readonly CommandeSessionDessin[] = [{ id: "session-dessin", ...depuisRegistre("session-dessin"), libelle: "planche.session.titre" }];

/**
 * Répéter la dernière commande (famille F20, lot 0, point 38 ; maquette `f20-lot0-d-porte-collaboration.png`) : relance
 * la plus récente des récentes du compte (commande, ou outil repris), toujours disponible ; sans récente, la barre
 * d'état le dit.
 */
export interface CommandeRepeter {
  readonly id: "repeter-commande";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_REPETER: readonly CommandeRepeter[] = [{ id: "repeter-commande", ...depuisRegistre("repeter-commande"), libelle: "planche.repeter.titre" }];

/**
 * Agents de la Planche (famille F23, lot 1 ; points 44 et 47 du 29.11.2026) : une commande, toujours disponible, qui
 * ouvre la boîte « Agents » (jetons de l'assistant de la personne, adresse du serveur, journal). Le bouton du coin bas
 * droit de la vue l'appelle ; son raccourci reste offert sans être mis en avant.
 */
export interface CommandeAgents {
  readonly id: "agents" | "propositions" | "blender";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_AGENTS = [
  { id: "agents", ...depuisRegistre("agents"), libelle: "planche.agents.titre" },
  { id: "propositions", ...depuisRegistre("propositions"), libelle: "panneau.propositions" },
  { id: "blender", ...depuisRegistre("blender"), libelle: "planche.blender.titre" },
] as const satisfies readonly CommandeAgents[];

/**
 * Historique d'un objet (famille F19, lot 2 ; point 73 du 30.11.2026) : ouvre Info entité sur la section « Historique de
 * cet objet ». Disponible avec un seul groupe ou composant de la racine choisi.
 */
export interface CommandeHistorique {
  readonly id: "historique-objet";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_HISTORIQUE: readonly CommandeHistorique[] = [{ id: "historique-objet", ...depuisRegistre("historique-objet"), libelle: "planche.historique.commande" }];

/**
 * F19, lot 4 (point 79) : « Réserver » (à nouveau : « Libérer ») le groupe ou composant de la racine choisi, ou la balise
 * courante du panneau Balises, en session de dessin.
 */
export interface CommandeReservation {
  readonly id: "reserver-objet";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_RESERVATION: readonly CommandeReservation[] = [{ id: "reserver-objet", ...depuisRegistre("reserver-objet"), libelle: "planche.reservation.commande" }];

/** Réduire le maillage (cas 4, lot C1, suite point 4 : D3-F15b-001) : la commande ouvre son panneau. */
export interface CommandeReductionMaillage {
  readonly id: "reduire-maillage";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_REDUCTION_MAILLAGE: readonly CommandeReductionMaillage[] = [{ id: "reduire-maillage", ...depuisRegistre("reduire-maillage"), libelle: "planche.reduire-maillage.titre" }];

/** Disponibilité : hors lecture, un seul groupe ou composant sélectionné. */
export function disponibiliteReductionMaillage(s: { readonly objets: number; readonly autres: number; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.objets === 1 && s.autres === 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.reduire-maillage.motif.selection" };
}

/** Volume vers bâtiment (cas 4, lot C1, suite point 5a : D4-F5-023) : la commande ouvre son panneau. */
export interface CommandeVolumeBatiment {
  readonly id: "volume-batiment";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_VOLUME_BATIMENT: readonly CommandeVolumeBatiment[] = [{ id: "volume-batiment", ...depuisRegistre("volume-batiment"), libelle: "planche.volume-batiment.titre" }];

/** Disponibilité : hors lecture, un seul objet de la racine sélectionné. */
/** Murs depuis un plan scanné (cas 4, lot C1, suite point 5b : D4-F23-036) : la commande ouvre son panneau. */
export interface CommandeMursScan {
  readonly id: "murs-scan";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_MURS_SCAN: readonly CommandeMursScan[] = [{ id: "murs-scan", ...depuisRegistre("murs-scan"), libelle: "planche.murs-scan.titre" }];

/** Congé et chanfrein (cas 4, lot C1, suite point 6 : D2-F1-001, D1-F2-035) : la commande ouvre son panneau. */
export interface CommandeConge {
  readonly id: "conge";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_CONGE: readonly CommandeConge[] = [{ id: "conge", ...depuisRegistre("conge"), libelle: "planche.conge.titre" }];

/** Disponibilité : hors lecture, des arêtes ou une face choisies (la nature du choix est dite dans le panneau). */
export function disponibiliteConge(s: { readonly entites: number; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.entites > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.conge.motif.selection" };
}

/** Disponibilité : hors lecture, un fond présent (calé : dit dans le panneau). */
export function disponibiliteMursScan(s: { readonly fond: boolean; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.fond ? { disponible: true, motif: null } : { disponible: false, motif: "planche.murs-scan.motif.fond" };
}

export function disponibiliteVolumeBatiment(s: { readonly objets: number; readonly autres: number; readonly lecture: boolean }): Disponibilite {
  if (s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.objets === 1 && s.autres === 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.volume-batiment.motif.selection" };
}

/** Tableau des menuiseries (famille F07, lot 2 : D4-F5-008) : une commande, toujours disponible ; elle ouvre le panneau. */
export interface CommandeMenuiseries {
  readonly id: "menuiseries";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_MENUISERIES: readonly CommandeMenuiseries[] = [{ id: "menuiseries", ...depuisRegistre("menuiseries"), libelle: "planche.menuiseries.titre" }];

/**
 * Matières du modèle (famille F12, lot 1 ; maquettes `analyses/familles/F12-Matieres/maquettes/f12-lot1*.png`) : porte
 * Maj+M « Matières et rendu ». Matériaux ouvre le panneau ; Remplacer et Sélectionner agissent sur la matière choisie
 * pour la Peinture, sinon le panneau s'ouvre et le dit.
 */
export type IdCommandeMatiere = "materiaux" | "remplacer-materiau" | "selectionner-materiau" | "bibliotheque-materiaux" | "exporter-palette" | "importer-palette" | "nuanciers" | "teintes-du-modele" | "calepiner" | "caler-texture" | "matiere-parametrique" | "decliner-coloris";
export interface CommandeMatiere {
  readonly id: IdCommandeMatiere;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_MATIERES: readonly CommandeMatiere[] = [
  { id: "materiaux", ...depuisRegistre("materiaux"), libelle: "panneau.materiaux" },
  { id: "remplacer-materiau", ...depuisRegistre("remplacer-materiau"), libelle: "planche.matieres.remplacer" },
  { id: "selectionner-materiau", ...depuisRegistre("selectionner-materiau"), libelle: "planche.matieres.selectionner" },
  { id: "bibliotheque-materiaux", ...depuisRegistre("bibliotheque-materiaux"), libelle: "planche.matieres.bibliotheque" },
  { id: "exporter-palette", ...depuisRegistre("exporter-palette"), libelle: "planche.matieres.palette.exporter" },
  { id: "importer-palette", ...depuisRegistre("importer-palette"), libelle: "planche.matieres.palette.importer" },
  { id: "nuanciers", ...depuisRegistre("nuanciers"), libelle: "planche.nuanciers.commande" },
  { id: "teintes-du-modele", ...depuisRegistre("teintes-du-modele"), libelle: "planche.nuanciers.teintes.commande" },
  { id: "calepiner", ...depuisRegistre("calepiner"), libelle: "planche.calepinage.commande" },
  { id: "caler-texture", ...depuisRegistre("caler-texture"), libelle: "planche.caler.commande" },
  { id: "matiere-parametrique", ...depuisRegistre("matiere-parametrique"), libelle: "planche.parametrique.commande" },
  { id: "decliner-coloris", ...depuisRegistre("decliner-coloris"), libelle: "planche.coloris.commande" },
];

/** Lot A13 : Profils de rendu (porte M, Maj+J) ; libellé pour le registre unique des commandes. */
export const COMMANDE_PROFILS_RENDU_REGISTRE = { id: "profils-rendu", ...depuisRegistre("profils-rendu"), libelle: "commande.profils-rendu" } as const;

export function disponibiliteNuage(id: IdCommandeNuage, s: { readonly nuage: boolean; readonly choisis: number; readonly plan?: boolean; readonly lecture?: boolean }): Disponibilite {
  if (id === "nuage") return { disponible: true, motif: null };
  if (!s.nuage) return { disponible: false, motif: "planche.nuage.motif.aucun" };
  // Poser le plan ajusté écrit dans le dessin (plan de travail ou face) : un plan ajusté courant, hors lecture seule.
  if (id === "plan-travail-nuage" || id === "poser-face-nuage") {
    if (s.lecture) return { disponible: false, motif: "planche.nuage.motif.lecture" };
    return s.plan ? { disponible: true, motif: null } : { disponible: false, motif: "planche.nuage.motif.plan" };
  }
  return s.choisis >= 3 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.nuage.motif.choisis" };
}

/**
 * Terrain du site depuis GeoData (cas 4, lot C3, étape 1 : D6-F8-040, D6-S-005, D6-S-009 ; point 50) : chargement du
 * terrain, altitude au point, grille de cotes NGF ; les trois ouvrent le panneau « Terrain du site ».
 */
export type IdCommandeTerrain = "inserer-position" | "limite-coordonnees" | "parcelle-fadi" | "fusionner-leve" | "terrain-site" | "altitude-terrain" | "grille-cotes-terrain" | "contexte-emplacement";
export interface CommandeTerrain {
  readonly id: IdCommandeTerrain;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_TERRAIN: readonly CommandeTerrain[] = (["terrain-site", "altitude-terrain", "fusionner-leve", "parcelle-fadi", "limite-coordonnees", "inserer-position", "grille-cotes-terrain", "contexte-emplacement"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.terrain.commande.${id}` as CleMessage }));

/** Charger : hors lecture. Altitude et grille : un terrain GeoData chargé (la grille, hors lecture). */
export function disponibiliteTerrain(id: IdCommandeTerrain, s: { readonly terrain: boolean; readonly lecture: boolean }): Disponibilite {
  if (id === "fusionner-leve" || id === "parcelle-fadi" || id === "limite-coordonnees" || id === "inserer-position" || id === "terrain-site" || id === "contexte-emplacement") return s.lecture ? { disponible: false, motif: "planche.debit.motif.lecture" } : { disponible: true, motif: null };
  if (id === "grille-cotes-terrain" && s.lecture) return { disponible: false, motif: "planche.debit.motif.lecture" };
  return s.terrain ? { disponible: true, motif: null } : { disponible: false, motif: "planche.terrain.motif.terrain" };
}

/**
 * Plan de vol de la présentation 3D (cas 4, lot C2, volet P, étape 1 ; maquettes `c2-p1a-plan-de-vol.png` et
 * `c2-p1b-apercu.jpg`, accord du 29.11.2026, 22 h 31) : le panneau s'ouvre toujours ; lire, recalculer et accepter
 * exigent un plan (un dessin non vide) ; accepter écrit dans la Planche, donc pas en lecture seule.
 *
 * Designer de présentation (voie A, lot A16a) : ajouter une scène exige une scène de « Mes scènes » ; retirer, monter
 * et descendre exigent un plan choisi dans la liste (et un voisin pour monter ou descendre). Ces gestes changent le
 * brouillon du panneau, jamais la Planche : seul « Accepter » écrit.
 */
/** Commandes de la section « Assistant » (AP-2) : leur état vient de `useAssistantVol`. */
export type IdCommandeAssistantVol = "copier-demande-vol" | "previsualiser-proposition-vol" | "accepter-proposition-vol" | "refuser-proposition-vol";
export const COMMANDES_ASSISTANT_VOL: readonly IdCommandeAssistantVol[] = ["copier-demande-vol", "previsualiser-proposition-vol", "accepter-proposition-vol", "refuser-proposition-vol"];
export const estCommandeAssistantVol = (id: string): id is IdCommandeAssistantVol => (COMMANDES_ASSISTANT_VOL as readonly string[]).includes(id);
export type IdCommandePlanDeVol = IdCommandeAssistantVol | "plan-de-vol" | "lire-plan-de-vol" | "recalculer-plan-de-vol" | "accepter-plan-de-vol" | "ajouter-scene-vol" | "retirer-plan-vol" | "monter-plan-vol" | "descendre-plan-vol";
export interface CommandePlanDeVol {
  readonly id: IdCommandePlanDeVol;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_PLAN_DE_VOL: readonly CommandePlanDeVol[] = (["plan-de-vol", "lire-plan-de-vol", "recalculer-plan-de-vol", "accepter-plan-de-vol", "ajouter-scene-vol", "retirer-plan-vol", "monter-plan-vol", "descendre-plan-vol", ...COMMANDES_ASSISTANT_VOL] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.vol.${id}` as CleMessage }));

export function disponibilitePlanDeVol(id: IdCommandePlanDeVol, s: { readonly plans: number; readonly lecture: boolean; readonly courant?: number | null; readonly scenes?: number }): Disponibilite {
  if (id === "plan-de-vol") return { disponible: true, motif: null };
  if (id === "ajouter-scene-vol") return (s.scenes ?? 0) > 0 ? { disponible: true, motif: null } : { disponible: false, motif: "planche.vol.motif.sans-scene" };
  if (s.plans === 0) return { disponible: false, motif: "planche.vol.motif.vide" };
  if (id === "accepter-plan-de-vol" && s.lecture) return { disponible: false, motif: "planche.vol.motif.lecture" };
  if (id === "retirer-plan-vol" || id === "monter-plan-vol" || id === "descendre-plan-vol") {
    const i = s.courant ?? null;
    if (i === null || i < 0 || i >= s.plans) return { disponible: false, motif: "planche.vol.motif.sans-courant" };
    if (id === "monter-plan-vol" && i === 0) return { disponible: false, motif: "planche.vol.motif.premier" };
    if (id === "descendre-plan-vol" && i === s.plans - 1) return { disponible: false, motif: "planche.vol.motif.dernier" };
  }
  return { disponible: true, motif: null };
}

/**
 * Scène de présentation (cas 4, lot C2, volet P, étape 2 ; maquette `c2-p2-scene-presentation.png`, point 58 validé le
 * 29.11.2026) : préparer exige un dessin non vide ; télécharger exige une scène préparée. Rien n'est écrit dans la
 * Planche : la lecture seule ne bloque ni l'un ni l'autre.
 */
export type IdCommandeScenePresentation = "scene-presentation" | "telecharger-scene";
export interface CommandeScenePresentation {
  readonly id: IdCommandeScenePresentation;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_SCENE_PRESENTATION: readonly CommandeScenePresentation[] = (["scene-presentation", "telecharger-scene"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.presentation.${id}` as CleMessage }));

export function disponibiliteScenePresentation(id: IdCommandeScenePresentation, s: { readonly vide: boolean; readonly preparee: boolean }): Disponibilite {
  if (s.vide) return { disponible: false, motif: "planche.presentation.motif.vide" };
  if (id === "telecharger-scene" && !s.preparee) return { disponible: false, motif: "planche.presentation.motif.preparer" };
  return { disponible: true, motif: null };
}

/**
 * Lecteur de présentation (cas 4, lot C2, volet P, étape 3 ; maquettes `C2-Presentation/maquettes/p3/`, point 59 validé
 * le 29.11.2026) : exige un dessin non vide et un plan de vol accepté ; ne modifie pas la Planche.
 */
export type IdCommandeLecteur = "lire-presentation";
export interface CommandeLecteur {
  readonly id: IdCommandeLecteur;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_LECTEUR: readonly CommandeLecteur[] = [{ id: "lire-presentation", ...depuisRegistre("lire-presentation"), libelle: "planche.lecteur.lire-presentation" }];

export function disponibiliteLecteur(s: { readonly vide: boolean; readonly planAccepte: boolean }): Disponibilite {
  if (s.vide) return { disponible: false, motif: "planche.lecteur.motif.vide" };
  if (!s.planAccepte) return { disponible: false, motif: "planche.lecteur.motif.plan" };
  return { disponible: true, motif: null };
}

/**
 * Publication de la présentation (cas 4, lot C2, volet P, étape 5 ; maquettes `C2-Presentation/maquettes/p5/`, point 61
 * validé le 30.11.2026) : publier exige un dessin non vide et un plan de vol accepté ; copier et révoquer exigent une
 * publication active choisie. Rien n'est écrit dans la Planche. Lot A17 : restreindre ou ouvrir l'audience d'une
 * publication active choisie, seulement vers l'autre audience ; ouvrir exige au moins une organisation active.
 */
export type IdCommandePublication = "publier-presentation" | "envoyer-publication" | "copier-lien-presentation" | "revoquer-presentation" | "restreindre-presentation" | "ouvrir-presentation-organisations";
export interface CommandePublication {
  readonly id: IdCommandePublication;
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_PUBLICATION: readonly CommandePublication[] = (["publier-presentation", "envoyer-publication", "copier-lien-presentation", "revoquer-presentation", "restreindre-presentation", "ouvrir-presentation-organisations"] as const).map((id) => ({ id, ...depuisRegistre(id), libelle: `planche.publication.${id}` as CleMessage }));

export function disponibilitePublication(
  id: IdCommandePublication,
  s: { readonly vide: boolean; readonly planAccepte: boolean; readonly occupe: boolean; readonly choisie: boolean; readonly audience?: "moi" | "organisations" | null; readonly organisations?: number | null },
): Disponibilite {
  if (id === "publier-presentation") return { disponible: true, motif: null };
  if (s.occupe) return { disponible: false, motif: "planche.publication.motif.occupe" };
  if (id === "envoyer-publication") {
    if (s.vide) return { disponible: false, motif: "planche.publication.motif.vide" };
    if (!s.planAccepte) return { disponible: false, motif: "planche.publication.motif.plan" };
    return { disponible: true, motif: null };
  }
  if (!s.choisie) return { disponible: false, motif: "planche.publication.motif.aucune" };
  if (id === "restreindre-presentation" && s.audience !== "organisations") return { disponible: false, motif: "planche.publication.motif.deja-moi" };
  if (id === "ouvrir-presentation-organisations") {
    if (s.audience !== "moi") return { disponible: false, motif: "planche.publication.motif.deja-organisations" };
    if (!s.organisations) return { disponible: false, motif: "planche.publication.motif.sans-organisation" };
  }
  return { disponible: true, motif: null };
}

/** (F08.8) Sorties d'atelier du bois : plan d'atelier coté (Maj+S, J) et liste de commande A4 (Maj+S, Maj+J). */
export interface CommandeAtelierBois {
  readonly id: "plan-atelier-bois" | "liste-commande-bois";
  readonly picto: Pictogramme;
  readonly libelle: CleMessage;
  readonly raccourci: string;
}
export const COMMANDES_ATELIER_BOIS: readonly CommandeAtelierBois[] = [
  { id: "plan-atelier-bois", ...depuisRegistre("plan-atelier-bois"), libelle: "planche.atelier-bois.plan" },
  { id: "liste-commande-bois", ...depuisRegistre("liste-commande-bois"), libelle: "planche.atelier-bois.commande" },
];
