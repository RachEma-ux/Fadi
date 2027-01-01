/**
 * BD-1.7 (chantier base-donnees, constat A1) : clés du stockage local qui portent des données d'un compte ou d'un
 * projet, effacées par `forgetDevice` (déconnexion, 401 du serveur, connexion d'un autre compte).
 *
 * Restent volontairement : les réglages de l'appareil (langue, précision d'affichage, position des barres, module
 * OCCT en cache), qui ne disent rien du compte, et l'état de la page GeoData (`geodata.*` : dernière carte ouverte,
 * pays, panneaux) — GeoData est autonome des projets ; un identifiant de carte n'ouvre rien sans droit (l'API répond 404
 * et la page l'oublie), et la reconnexion du même compte rouvre sa dernière carte (recette GEO 05). Les suggestions Studio sont déjà rangées par compte.
 *
 * Toute nouvelle clé qui porte des données de compte ou de projet doit être ajoutée ici (test associé).
 */
import { CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER, CLE_VUES_SESSION } from "@parcours/geodata-model";

/**
 * Clé MapTiler que l'utilisateur a demandé de conserver, mise de côté pour son compte pendant qu'il n'est pas connecté
 * (`<préfixe><identifiant du compte>`). Hors de `PREFIXES_DONNEES_COMPTE` : elle attend le retour de ce compte, et
 * l'application ne la lit que pour lui.
 */
export const PREFIXE_CLE_MAPTILER_CONSERVEE = "fadi.maptiler.conservee.";

/** Préfixes (une clé exacte est un préfixe d'elle-même). */
export const PREFIXES_DONNEES_COMPTE: readonly string[] = Object.freeze([
  // Presse-papiers de l'Atelier : objets, définitions et calques d'un projet, collables par un autre compte.
  "fadi-atelier-presse-papiers",
  // Préférences de l'Atelier (dont les ensembles d'affichage personnels, synchronisés avec le compte) et base de synchronisation.
  "fadi.atelier.prefs",
  "fadi.atelier.ensembles-sync",
  // Bac à sable : contexte de travail par planche.
  "fadi.sandbox.contexte-travail.",
  // Tables d'heure légale gardées pour le calcul hors ligne : la clé dit le fuseau et l'année d'un projet.
  "fadi-fuseau-solaire:",
  // Empreintes des dessins de la Planche écrits par cet onglet et pas encore acceptés par le serveur.
  "sandbox-planche-ecrits/",
  // Conflits d'écriture affichés (déjà vidés par `conflictsStore.clearAll`, repris ici par sûreté).
  "fadi.conflicts.",
  // Clé d'API MapTiler active : un secret, retiré avec la session. Si l'utilisateur a demandé de la conserver, elle est
  // d'abord mise de côté pour son compte (`oublierStockageCompte`), puis rendue à son retour (`rendreCleMaptiler`).
  CLE_LOCALE_MAPTILER,
  CLE_SESSION_MAPTILER,
  // GeoData : dernières vues de l'onglet, donc des positions (D-GD-61).
  CLE_VUES_SESSION,
]);

/** Événement émis après la purge : les modules déjà chargés (Atelier) vident leur état en mémoire. */
export const EVENEMENT_OUBLI_COMPTE = "fadi-oubli-compte";

/** Émis par un outil embarqué (Parcelle) qui constate que la session n'est plus celle du compte affiché. */
export const EVENEMENT_IDENTITE_CHANGEE = "fadi-identite-changee";

/** Efface les clés du compte dans un stockage ; renvoie les clés effacées. Un stockage indisponible n'est pas une erreur. */
export function purgerStockageCompte(stockage: Pick<Storage, "length" | "key" | "removeItem"> | null | undefined): string[] {
  if (!stockage) return [];
  const effacees: string[] = [];
  try {
    const cles: string[] = [];
    for (let i = 0; i < stockage.length; i++) {
      const k = stockage.key(i);
      if (k !== null) cles.push(k);
    }
    for (const k of cles) {
      if (PREFIXES_DONNEES_COMPTE.some((p) => k.startsWith(p))) {
        stockage.removeItem(k);
        effacees.push(k);
      }
    }
  } catch {
    /* stockage indisponible : rien à effacer */
  }
  return effacees;
}

type StockageCle = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Départ d'un compte : sa clé conservée est mise de côté ; sans clé (« Oublier la clé »), rien n'est gardé pour lui. */
function mettreDeCoteCleMaptiler(compte: string, stockage: StockageCle): void {
  try {
    const cle = stockage.getItem(CLE_LOCALE_MAPTILER);
    if (cle) stockage.setItem(PREFIXE_CLE_MAPTILER_CONSERVEE + compte, cle);
    else stockage.removeItem(PREFIXE_CLE_MAPTILER_CONSERVEE + compte);
  } catch {
    /* stockage indisponible ou plein : la clé sera ressaisie */
  }
}

/** Connexion d'un compte : sa clé mise de côté redevient active. Celles des autres comptes ne sont pas touchées. */
export function rendreCleMaptiler(compte: string, stockage: StockageCle | null = lireStockage("localStorage")): void {
  if (!stockage) return;
  try {
    const cle = stockage.getItem(PREFIXE_CLE_MAPTILER_CONSERVEE + compte);
    if (!cle) return;
    stockage.setItem(CLE_LOCALE_MAPTILER, cle);
    stockage.removeItem(PREFIXE_CLE_MAPTILER_CONSERVEE + compte);
  } catch {
    /* stockage indisponible : aucune clé à rendre */
  }
}

function lireStockage(nom: "localStorage" | "sessionStorage"): Storage | null {
  try { return typeof window === "undefined" ? null : window[nom]; } catch { return null; }
}

/**
 * Purge du `localStorage` et du `sessionStorage`, puis signal aux modules chargés. `compte` : le compte qui quitte
 * l'appareil (déconnexion, session expirée, arrivée d'un autre compte), ou `null` s'il est inconnu ; dans ce cas la clé
 * MapTiler active est effacée sans être mise de côté.
 */
export function oublierStockageCompte(compte: string | null): void {
  const local = lireStockage("localStorage");
  if (local && compte) mettreDeCoteCleMaptiler(compte, local);
  purgerStockageCompte(local);
  oublierStockageOnglet();
}

/**
 * Part propre à cet onglet seulement (`sessionStorage`, modules chargés), quand le compte a changé dans un autre onglet :
 * le `localStorage` est partagé et l'autre onglet l'a déjà purgé ; il peut porter les données du nouveau compte.
 */
export function oublierStockageOnglet(): void {
  purgerStockageCompte(lireStockage("sessionStorage"));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENEMENT_OUBLI_COMPTE));
}
