/**
 * Raccourcis clavier de la page GeoData (feuille de route équipe A, PR P3 : extraction, aucun changement visible).
 *
 * Une table unique remplace la cascade de conditions de `PageGeoData.tsx` ; les tables des barres (`RACCOURCIS_BARRE`,
 * `RACCOURCIS_TERRAIN`, `RACCOURCIS_BARRE_BAS`) en sont dérivées. `commandeDeTouche` est pure : elle rend la commande
 * d'une touche dans un contexte donné, exactement comme l'ancien gestionnaire (même ordre, mêmes conditions).
 */

import { LIBELLE_EMPLACEMENTS } from "./panneaux/Emplacements";
import { LIBELLE_SITE_PRIVE, RACCOURCI_SITE_PRIVE } from "./panneaux/SitePrive";
import { LIBELLE_CHAMPS, RACCOURCI_CHAMPS } from "./panneaux/Champs";
import { LIBELLE_EXPORT_DIAGRAMME, RACCOURCI_EXPORT_DIAGRAMME } from "./panneaux/ExportDiagramme";
import { LIBELLE_DECOUPAGE, RACCOURCI_DECOUPAGE } from "./etat/decoupage-zone";
import fichier3D from "@tabler/icons/outline/file-3d.svg";
import { MESSAGES_EXPORT_GLB as texteGlb } from "./panneaux/diagramme/messages";

export type CommandeClavier =
  | "imprimer-fiche" | "mini-carte" | "imprimer" | "recherche" | "libelles" | "synthese" | "regrouper" | "lien"
  | "carte-seule" | "couches" | "enregistrer" | "pastilles" | "plan-satellite" | "zone" | "emplacements" | "terrain"
  | "altitude" | "profil" | "remonter" | "descendre"
  /** P5 : aide des raccourcis (les groupes Alt+N / Alt+A de la colonne sont retirés le 28 novembre 2026). */
  | "aide-raccourcis"
  /** P13 (UX-6) : analyse de site, « Que sait-on d'ici ? ». */
  | "site"
  /** SU-3 : site de l'étude (KML / KMZ privé, dessin, zone ou emplacement) et périmètres déclarés. */
  | "site-prive"
  /** Colorgram (#692) : palettes des rôles natifs de la carte. */
  | "colorgram"
  /** E34 : vue 3D du bâti lu, aux couleurs de la carte. */
  | "vue-3d"
  /** SU-6c : champs environnementaux et récits analytiques. */
  | "champs"
  /** STU-012 : découpage analytique des couches dans la zone d'étude. */
  | "decouper"
  /** GDE-L05 : export de la révision enregistrée du diagramme ouvert (Alt+N, seulement diagramme ouvert). */
  | "exporter-diagramme";

/**
 * Quand une commande répond : `toujours` (même dans un champ de saisie), `hors-saisie`, `hors-saisie-sauf-recherche`
 * (aussi depuis le champ de la recherche flottante) ; `carte` : seulement si la carte est disponible. Altitude et profil
 * (Alt+O, Alt+U) répondent aussi sans carte depuis P7 : ils ouvrent leur saisie de coordonnées.
 */
export interface Raccourci {
  readonly commande: CommandeClavier;
  /** Touche déclarée (`aria-keyshortcuts`). */
  readonly touche: string;
  readonly saisie: "toujours" | "hors-saisie" | "hors-saisie-sauf-recherche";
  readonly carte: boolean;
  /** Libellé de l'aide « Raccourcis clavier » (français source, traduit par le dictionnaire). */
  readonly libelle: string;
}

const r = (commande: CommandeClavier, touche: string, libelle: string, saisie: Raccourci["saisie"] = "hors-saisie", carte = false): Raccourci => ({ commande, touche, saisie, carte, libelle });

/** Ordre = ordre d'examen de l'ancien gestionnaire (`P:841-874`). */
export const RACCOURCIS: readonly Raccourci[] = [
  r("imprimer-fiche", "Alt+P", "Imprimer la fiche ou le dossier ouvert", "toujours"),
  r("mini-carte", "Alt+M", "Mini-carte de situation", "hors-saisie", true),
  r("imprimer", "Alt+I", "Imprimer la carte", "hors-saisie", true),
  r("recherche", "Alt+R", "Rechercher", "hors-saisie-sauf-recherche"),
  r("libelles", "Alt+L", "Libellés"),
  r("synthese", "Alt+V", "Synthèse de la vue", "hors-saisie", true),
  r("regrouper", "Alt+G", "Regrouper les points", "hors-saisie", true),
  r("lien", "Alt+K", "Copier l'adresse de cette vue"),
  r("carte-seule", "Alt+X", "Carte seule"),
  r("couches", "Alt+C", "Couches"),
  r("enregistrer", "Alt+E", "Enregistrer"),
  r("pastilles", "Alt+T", "Thèmes"),
  r("plan-satellite", "Alt+S", "Vue plan ou satellite", "hors-saisie", true),
  r("zone", "Alt+Z", "Retirer ou rétablir le filtre de zone"),
  r("emplacements", "Alt+J", LIBELLE_EMPLACEMENTS),
  r("terrain", "Alt+H", "Terrain"),
  r("altitude", "Alt+O", "Altitude au point"),
  r("profil", "Alt+U", "Profil du terrain"),
  r("remonter", "Alt+ArrowUp", "Remonter d'un niveau"),
  r("descendre", "Alt+ArrowDown", "Descendre d'un niveau"),
  r("aide-raccourcis", "?", "Raccourcis clavier"),
  r("site", "Alt+Q", "Que sait-on d'ici ?"),
  r("site-prive", RACCOURCI_SITE_PRIVE, LIBELLE_SITE_PRIVE),
  r("colorgram", "Alt+W", "Colorgram", "hors-saisie", true),
  // Alt+Y est réservé au découpage de la zone (STU-012).
  r("vue-3d", "Alt+A", "Vue 3D", "hors-saisie", true),
  r("champs", RACCOURCI_CHAMPS, LIBELLE_CHAMPS),
  r("decouper", RACCOURCI_DECOUPAGE, LIBELLE_DECOUPAGE),
  r("exporter-diagramme", RACCOURCI_EXPORT_DIAGRAMME, LIBELLE_EXPORT_DIAGRAMME),
];

const touche = (c: CommandeClavier) => RACCOURCIS.find((x) => x.commande === c)!.touche;

/** Barre d'outils de la carte (D-GD-40, lot G). */
export const RACCOURCIS_BARRE = { etiquettes: touche("libelles"), "mini-carte": touche("mini-carte"), imprimer: touche("imprimer"), synthese: touche("synthese"), regrouper: touche("regrouper"), lien: touche("lien"), site: touche("site"), colorgram: touche("colorgram"), "vue-3d": touche("vue-3d") } as const;
/** Terrain haute résolution (TER-05). */
export const RACCOURCIS_TERRAIN = { terrain: touche("terrain"), altitude: touche("altitude"), profil: touche("profil") } as const;
/** Barre du bas au téléphone (D-GD-52). */
export const RACCOURCIS_BARRE_BAS = { carte: touche("carte-seule"), chercher: touche("recherche"), couches: touche("couches"), enregistrer: touche("enregistrer") } as const;

export interface ContexteClavier {
  /** Focus dans un champ de saisie (input, select, textarea, contenteditable). */
  readonly saisie: boolean;
  /** Focus dans la barre de recherche flottante. */
  readonly dansRecherche: boolean;
  readonly carteDisponible: boolean;
  /** Une fiche est ouverte dans son volet (Alt+P). */
  readonly ficheOuverte: boolean;
  /** Le dossier d'une collection est prêt dans son volet (Alt+P). */
  readonly dossierPret: boolean;
  /** Un niveau est choisi dans le fil (Alt+↑). */
  readonly niveauChoisi: boolean;
  /** La fiche ouverte a un niveau inférieur (Alt+↓). */
  readonly descentePossible: boolean;
  /** Le diagramme multicouche est ouvert (Alt+N, GDE-L05). */
  readonly diagrammeOuvert: boolean;
}

/** Touche (lettre ou flèche) d'un événement : `key` d'abord, `code` ensuite (dispositions non latines). */
function cle(e: { key: string; code: string }): string | null {
  if (e.key === "ArrowUp" || e.key === "ArrowDown") return e.key;
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
  const m = /^Key([A-Z])$/.exec(e.code);
  return m ? m[1]! : null;
}

/** Commande d'une touche dans un contexte, ou null (la touche est laissée au navigateur). */
export function commandeDeTouche(e: { altKey: boolean; key: string; code: string }, c: ContexteClavier): CommandeClavier | null {
  // « ? » (sans Alt) : aide des raccourcis, hors saisie.
  if (!e.altKey) return e.key === "?" && !c.saisie ? "aide-raccourcis" : null;
  const k = cle(e);
  if (!k) return null;
  const x = RACCOURCIS.find((y) => y.touche === `Alt+${k}`);
  if (!x) return null;
  if (x.commande === "imprimer-fiche") return c.ficheOuverte || c.dossierPret ? x.commande : null;
  if (x.saisie === "hors-saisie" && c.saisie) return null;
  if (x.saisie === "hors-saisie-sauf-recherche" && c.saisie && !c.dansRecherche) return null;
  if (x.carte && !c.carteDisponible) return null;
  if (x.commande === "remonter") return c.niveauChoisi ? x.commande : null;
  if (x.commande === "descendre") return c.descentePossible ? x.commande : null;
  if (x.commande === "exporter-diagramme") return c.diagrammeOuvert ? x.commande : null;
  return x.commande;
}

/** Menu du diagramme. Les touches successives sont actives uniquement dans ce dialogue et hors saisie. */
export const MENU_DIAGRAMME = {
  ouverture: { raccourci: "Control+Shift+Space", libelle: texteGlb.menu },
  echanges: { touche: "I", raccourci: "Shift+I", libelle: texteGlb.echanges },
  glb: { touche: "G", libelle: texteGlb.commande, pictogramme: fichier3D },
} as const;

export type EtapeMenuDiagramme = "ferme" | "familles" | "echanges";
type ToucheMenu = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "repeat" | "isComposing">;

export function actionMenuDiagramme(e: ToucheMenu, etape: EtapeMenuDiagramme, saisie: boolean) {
  if (e.repeat || e.isComposing || e.altKey || e.metaKey) return null;
  if (e.key === "Escape" && etape !== "ferme") return "ferme";
  if (saisie) return null;
  if ((e.code === "Space" || e.key === " ") && e.ctrlKey && e.shiftKey) return "familles";
  if (e.ctrlKey) return null;
  const k = cle(e);
  if (etape !== "ferme" && e.shiftKey && k === MENU_DIAGRAMME.echanges.touche) return "echanges";
  if (etape === "echanges" && !e.shiftKey && k === MENU_DIAGRAMME.glb.touche) return "exporter-glb";
  return null;
}
