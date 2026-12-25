/**
 * Outils du mode Planche (cahier-planche §3.2, §3.3, §5.10, lot 2) : composition de la barre et de la grille à partir
 * du catalogue déclaratif (`@parcours/sandbox-planche-model`), disponibilité (R20 : un outil sans machine d'états n'est jamais
 * actif, il est grisé avec le lot qui le livre), lecture du clavier (raccourcis, touches modificatrices, frappe au
 * champ Mesures). Pictogrammes, raccourcis et emplacements viennent du registre unique du Sandbox
 * (`REGISTRE_SANDBOX`, lot 2) : rien n'en est recopié ici. Pur : ni DOM, ni React, ni three.js.
 */
import { BARRE_GAUCHE_SANDBOX, OUTILS, RACCOURCI_RECHERCHE, RACCOURCIS_FADI_OUTILS, entreeSandbox, entreesSandbox, machineParId, normaliserRaccourci, outilParId, type EntreeSandbox, type Outil, type Pictogramme, type Touche } from "@parcours/sandbox-planche-model";
import { traduireAffichage } from "../../../lib/i18n";
import { LANGUE_INTERFACE, t, type CleMessage, type Langue } from "../messages";

/** Outils de caméra pris en charge par l'interface (navigation D-157) ; ils n'ont pas de machine d'états. */
export type OutilCamera = "orbite" | "panoramique" | "zoom" | "zoom-etendu" | "zoom-fenetre" | "positionner-camera" | "regarder-autour" | "marcher";
export const OUTILS_CAMERA: ReadonlySet<string> = new Set<OutilCamera>(["orbite", "panoramique", "zoom", "zoom-etendu", "zoom-fenetre", "positionner-camera", "regarder-autour", "marcher"]);
/** Outils de caméra temporaires (§4.34) : après l'action, l'outil précédent revient (Positionner la caméra → Regarder autour). */
export const OUTILS_CAMERA_TEMPORAIRES: ReadonlySet<string> = new Set(["zoom-etendu", "zoom-fenetre", "positionner-camera"]);
export const estOutilCamera = (id: string): id is OutilCamera => OUTILS_CAMERA.has(id);
/** Outils de solides (lot 6) : le moteur booléen (manifold-3d) est chargé à la demande au premier choix de l'un d'eux. */
export const OUTILS_SOLIDES: ReadonlySet<string> = new Set(["enveloppe-exterieure", "union", "soustraction", "ajuster", "intersection", "scinder"]);
/** Outils qui demandent le moteur booléen (chargé à leur premier choix) : solides, Coupe par profil et « couper après pose » (lot L13), Assemblage bois (F08.10). */
export const OUTILS_BOOLEENS: ReadonlySet<string> = new Set([...OUTILS_SOLIDES, "coupe-profil", "profiles-aretes", "assemblage-bois"]);

/** Outils permis à un lecteur (C25) : navigation et sélection seulement. */
const OUTILS_LECTURE: ReadonlySet<string> = new Set(["selection", "lasso", "metre", "orbite", "panoramique", "zoom", "zoom-etendu", "zoom-fenetre", "positionner-camera", "regarder-autour", "marcher"]);

/** Entrée d'un outil au registre du Sandbox (absente pour un outil hors catalogue, dans les tests). */
const entree = (o: Pick<Outil, "id">): EntreeSandbox | undefined => entreeSandbox("outil", o.id);
/** Emplacement par défaut d'un outil : celui du registre (repli : le catalogue fourni). */
const emplacement = (o: Outil): EntreeSandbox["emplacement"] => entree(o)?.emplacement ?? o.emplacement;

/** Barre de gauche, dans l'ordre du registre (`BARRE_GAUCHE_SANDBOX`) ; un outil « barre » absent de l'ordre est ajouté à la fin. */
export function outilsBarre(catalogue: readonly Outil[] = OUTILS): Outil[] {
  const barre = catalogue.filter((o) => emplacement(o) === "barre");
  const rang = (o: Outil) => {
    const i = BARRE_GAUCHE_SANDBOX.indexOf(o.id);
    return i < 0 ? BARRE_GAUCHE_SANDBOX.length + barre.indexOf(o) : i;
  };
  return [...barre].sort((a, b) => rang(a) - rang(b));
}

/** Outils d'une barre gauche donnée par leurs identifiants (profil du lot 5), dans cet ordre ; un identifiant inconnu est ignoré. */
export function outilsDeBarre(ids: readonly string[], catalogue: readonly Outil[] = OUTILS): Outil[] {
  return ids.map((id) => catalogue.find((o) => o.id === id)).filter((o): o is Outil => o !== undefined);
}

/**
 * Sections de la grille « ⋯ » (lot 4) : une par famille du registre, dans l'ordre de SketchUp — Sélection, Dessin,
 * Modification, Solides, Matière, Mesure, Annotation, Caméra —, libellé sous chaque icône.
 */
const FAMILLES_GRILLE: readonly Outil["famille"][] = ["selection", "dessin", "modification", "solide", "materiau", "mesure", "annotation", "camera"];

/**
 * Un outil du menu contextuel (Diviser) n'est atteignable que par ce menu, livré au lot 5 (§5.8) : tant qu'il n'existe
 * pas, un outil de menu contextuel dont la machine est livrée est AUSSI offert dans la grille (choix Fadi, lot 3).
 */
export function sectionsGrille(
  catalogue: readonly Outil[] = OUTILS,
  aMachine: (id: string) => boolean = (id) => machineParId(id) !== undefined,
  /** Barre gauche affichée (lot 5 : profil choisi) ; sans elle, la barre par défaut du registre. */
  barre?: readonly string[],
): { famille: Outil["famille"]; libelle: string; outils: Outil[] }[] {
  // Grille = les outils hors de la barre affichée ; un outil du clic droit n'y entre que si sa machine existe.
  const dansGrille = (o: Outil) => (barre ? !barre.includes(o.id) && emplacement(o) !== "menu-contextuel" : emplacement(o) === "grille");
  const grille = catalogue.filter((o) => dansGrille(o) || (emplacement(o) === "menu-contextuel" && aMachine(o.id)));
  return FAMILLES_GRILLE.map((f) => ({ famille: f, libelle: t(`outils.famille.${f}` as CleMessage), outils: grille.filter((o) => o.famille === f) })).filter((s) => s.outils.length > 0);
}

/** Lot qui livre chaque outil (cahier-planche §4 et §8). */
const LOT_PAR_ID: Readonly<Record<string, string>> = {
  "texte-3d": "2 ou 5 (décision P-7)",
  diviser: "3",
  "zoom-etendu": "4",
  "zoom-fenetre": "4",
  "positionner-camera": "4",
  "regarder-autour": "4",
  marcher: "4",
  balise: "5",
};
const LOT_PAR_FAMILLE: Readonly<Record<Outil["famille"], string>> = {
  selection: "2",
  dessin: "2",
  modification: "3",
  mesure: "4",
  annotation: "4",
  camera: "4",
  materiau: "5",
  solide: "6",
};

export function lotPrevu(o: Outil): string {
  // La Gomme est rangée dans la famille « modification » du catalogue mais livrée au lot 2 (§4.3).
  if (o.id === "gomme") return "2";
  return LOT_PAR_ID[o.id] ?? LOT_PAR_FAMILLE[o.famille];
}

export interface OptionsDisponibilite {
  lecture: boolean;
  /** Présence d'une machine d'états (par défaut : le registre `MACHINES`). */
  aMachine?: (id: string) => boolean;
}

/** Motif d'indisponibilité d'un outil (`null` = disponible). */
export function disponibilite(o: Outil, { lecture, aMachine = (id) => machineParId(id) !== undefined }: OptionsDisponibilite): string | null {
  if (!estOutilCamera(o.id) && !aMachine(o.id)) return t("planche.prevu", { outil: o.libelle, lot: lotPrevu(o) });
  if (lecture && !OUTILS_LECTURE.has(o.id)) return t("planche.lecture", { outil: o.libelle });
  return null;
}

/**
 * Couche de raccourcis Fadi (D-198 : « chaque élément doit avoir un raccourci ») : les outils dont le raccourci relevé
 * vaut `null`. La table vit au registre du Sandbox (`RACCOURCIS_FADI_OUTILS`) ; elle est réexportée ici sous son nom.
 */
export const RACCOURCIS_FADI: Readonly<Record<string, string>> = RACCOURCIS_FADI_OUTILS;

/** Raccourci effectif d'un outil : celui du registre (relevé, sinon couche Fadi) ; hors registre, le relevé fourni. */
export function raccourciOutil(o: Pick<Outil, "id" | "raccourci">): string | null {
  const e = entree(o);
  return e ? e.raccourci : o.raccourci ?? RACCOURCIS_FADI[o.id] ?? null;
}

/**
 * Nom d'un outil dans la langue de l'interface (D-163) : le libellé français du catalogue, ou en anglais son nom de
 * référence (`libelleSketchUp`). Écrit par le code et non par le traducteur du DOM, qui n'observe que la page : la
 * Planche détachée (autre document) garde ainsi ses noms dans la langue choisie.
 */
export function nomOutil(o: Pick<Outil, "libelle" | "libelleSketchUp">, langue: Langue = LANGUE_INTERFACE): string {
  if (langue !== "en") return o.libelle;
  // Un outil propre à Fadi n'a pas de nom de référence (« — ») : son libellé français se traduit au dictionnaire.
  return o.libelleSketchUp === "—" ? traduireAffichage(o.libelle, langue) : o.libelleSketchUp;
}

/** Noms français des touches (notation canonique) et leur nom anglais. */
const TOUCHES_EN: Readonly<Record<string, string>> = {
  Maj: "Shift",
  Espace: "Space",
  "Flèche haut": "Up arrow",
  "Flèche bas": "Down arrow",
  "Flèche gauche": "Left arrow",
  "Flèche droite": "Right arrow",
};

/** Raccourci affiché dans la langue de l'interface : notation canonique française (`Maj+L`), en anglais `Shift+L`. */
export function afficherRaccourci(r: string, langue: Langue = LANGUE_INTERFACE): string {
  if (langue !== "en") return r;
  return r
    .split(", ")
    .map((t) =>
      t
        .split("+")
        .map((x) => TOUCHES_EN[x] ?? x)
        .join("+"),
    )
    .join(", ");
}

/**
 * Raccourci d'un bouton : montré dans l'infobulle et dit aux aides techniques. `aria-keyshortcuts` ne décrit qu'un accord,
 * ses valeurs séparées par un blanc étant des choix : une suite de touches n'y est pas annoncée, l'infobulle la dit.
 */
export const attributsRaccourci = (raccourci: string | null | undefined) => raccourci ? {
  title: afficherRaccourci(raccourci),
  ...(raccourci.includes(", ") ? {} : { "aria-keyshortcuts": raccourci.replace("Maj", "Shift").replace("Espace", "Space").replace("Ctrl", "Control") }),
} : {};

/** Titre d'un bouton d'outil : « Nom (raccourci) » (relevé, ou couche Fadi), suivi du motif d'indisponibilité. */
export function titreOutil(o: Outil, raison: string | null, langue: Langue = LANGUE_INTERFACE): string {
  // Nom et raccourci dans la langue de l'écran : « Sélectionner (Espace) » ne se lit pas morceau par morceau.
  const r = raccourciOutil(o);
  return `${nomOutil(o, langue)}${r ? ` (${afficherRaccourci(r, langue)})` : ""}${raison ? ` — ${raison}` : ""}`;
}

/** Pictogramme d'un outil (Tabler ou sur mesure), lu au registre du Sandbox ; un identifiant inconnu est une erreur. */
export function pictoOutil(id: string): Pictogramme {
  const e = entreeSandbox("outil", id);
  if (!e) throw new Error(`Registre du Sandbox : outil « ${id} » absent`);
  return e.pictogramme;
}

// -----------------------------------------------------------------------------------------------------------------
// Clavier

/** Événement clavier réduit à ce qui compte (pas de dépendance au DOM). */
export interface Cle {
  key: string;
  code?: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey?: boolean;
}

const TOUCHES_ETAT: Readonly<Record<string, Touche>> = {
  Shift: "Maj",
  Control: "Ctrl",
  Alt: "Alt",
  ArrowUp: "FlecheHaut",
  ArrowDown: "FlecheBas",
  ArrowLeft: "FlecheGauche",
  ArrowRight: "FlecheDroite",
};

/** Touche d'état suivie par enfoncement / relâchement (SketchUp lit keydown / keyup, cahier-planche §5.5). */
export function toucheEtat(key: string): Touche | null {
  return TOUCHES_ETAT[key] ?? null;
}

/** Raccourci canonique d'un événement (`Maj+Espace`, `L`, `Ctrl+Maj+E`), lu sur le caractère (§5.10, choix Fadi). */
export function raccourciClavier(c: Cle): string {
  const parts: string[] = [];
  if (c.ctrlKey || c.metaKey) parts.push("Ctrl");
  if (c.altKey) parts.push("Alt");
  if (c.shiftKey) parts.push("Maj");
  if (c.key === " " || c.key === "Spacebar") parts.push("Espace");
  // Alt + lettre : sur macOS, Option change le caractère (Alt + Maj + P donne « ∏ ») ; la lettre est alors relue sur la
  // touche physique (`code`). Une lettre lisible dans `key` reste prioritaire (dispositions AZERTY, QWERTZ…).
  else if (c.altKey && !/^[a-z]$/i.test(c.key) && c.code && /^Key[A-Z]$/.test(c.code)) parts.push(c.code.slice(3));
  // Chantier Axes (AX-D6) : Alt + Maj + chiffre, lu sur la touche physique (AZERTY donne « & », QWERTY « ! » sous Maj).
  // Cas 2 du catalogue, lot 4 : Ctrl + Maj + chiffre, lu lui aussi sur la touche physique (Maj change le caractère).
  else if ((c.altKey || (c.shiftKey && (c.ctrlKey || c.metaKey))) && c.code && /^Digit[0-9]$/.test(c.code)) parts.push(c.code.slice(5));
  else if (c.key.length === 1) parts.push(c.key.toUpperCase());
  // Lot 9 : touches de fonction (F2 Renommer) — le registre des commandes les résout comme les autres.
  else if (/^F([1-9]|1[0-2])$/.test(c.key)) parts.push(c.key);
  else return "";
  return normaliserRaccourci(parts.join("+"));
}

/** Outils du registre par raccourci canonique (lot 6 : le clavier lit le registre, raccourcis harmonisés compris). */
const OUTILS_PAR_RACCOURCI: ReadonlyMap<string, Outil> = new Map(
  entreesSandbox("outil").flatMap((e) => {
    const o = outilParId(e.id);
    return e.raccourci && o ? [[normaliserRaccourci(e.raccourci), o] as const] : [];
  }),
);

/** Outil désigné par un raccourci clavier, d'après le registre du Sandbox, ou `null`. */
export function outilDuClavier(c: Cle): Outil | null {
  const r = raccourciClavier(c);
  return r ? (OUTILS_PAR_RACCOURCI.get(r) ?? null) : null;
}

/** Recherche d'outil (lot 6) : Maj+S, comme SketchUp (le relevé notait Maj+-), lue sur la lettre ou la touche physique. */
export function estRecherche(c: Cle): boolean {
  if (!c.shiftKey || c.ctrlKey || c.metaKey || c.altKey) return false;
  const attendu = normaliserRaccourci(RACCOURCI_RECHERCHE);
  return raccourciClavier(c) === attendu || (!/^[a-z]$/i.test(c.key) && c.code === "KeyS");
}

/**
 * Un caractère tapé hors du champ commence une saisie au champ Mesures (§5.3 : on tape sans cliquer dans le champ) :
 * chiffres, séparateurs, signes et préfixes de réseau ou de coordonnées. Une fois la saisie commencée, tout caractère
 * imprimable s'y ajoute (unités, « s », « r », espaces) au lieu de choisir un outil.
 */
export function commenceSaisie(key: string): boolean {
  return /^[0-9.,;:+\-[<*/xX]$/.test(key);
}

/** Libellé d'un outil pour les messages (repli sur l'identifiant). */
export const libelleOutil = (id: string): string => outilParId(id)?.libelle ?? id;
