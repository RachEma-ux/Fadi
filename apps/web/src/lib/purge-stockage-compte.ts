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
import { CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER } from "@parcours/geodata-model";

/**
 * Compte auquel appartient la clé MapTiler conservée pendant que la session est expirée. Présent seulement entre
 * l'expiration et la connexion suivante : au même compte la clé est rendue, à un autre elle est effacée.
 */
export const CLE_PROPRIETAIRE_MAPTILER = "fadi.maptiler.proprietaire";

/** Préfixes (une clé exacte est un préfixe d'elle-même). */
export const PREFIXES_DONNEES_COMPTE: readonly string[] = Object.freeze([
  // Presse-papiers de l'Atelier : objets, définitions et calques d'un projet, collables par un autre compte.
  "fadi-atelier-presse-papiers",
  // Préférences de l'Atelier (dont les ensembles d'affichage personnels, synchronisés avec le compte) et base de synchronisation.
  "fadi.atelier.prefs",
  "fadi.atelier.ensembles-sync",
  // Bac à sable : contexte de travail par planche.
  "fadi.sandbox.contexte-travail.",
  // Conflits d'écriture affichés (déjà vidés par `conflictsStore.clearAll`, repris ici par sûreté).
  "fadi.conflicts.",
  // Clé d'API MapTiler saisie par l'utilisateur : un secret, oublié avec la session. Exception : une clé que
  // l'utilisateur a demandé de conserver survit à l'expiration (`oublierStockageCompte`), jamais à une déconnexion.
  CLE_LOCALE_MAPTILER,
  CLE_SESSION_MAPTILER,
  CLE_PROPRIETAIRE_MAPTILER,
]);

/** Événement émis après la purge : les modules déjà chargés (Atelier) vident leur état en mémoire. */
export const EVENEMENT_OUBLI_COMPTE = "fadi-oubli-compte";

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

/**
 * Session expirée : la clé MapTiler conservée à la demande de l'utilisateur, avec son compte ; `null` s'il n'y a pas de
 * clé ou si son compte est inconnu (elle est alors effacée). Un marqueur déjà posé l'emporte : la page de connexion
 * rechargée sans session repasse par ici alors que l'appareil ne connaît plus de compte.
 */
function cleAConserver(stockage: StockageCle, compte: string | null): { cle: string; proprietaire: string } | null {
  const cle = stockage.getItem(CLE_LOCALE_MAPTILER);
  const proprietaire = stockage.getItem(CLE_PROPRIETAIRE_MAPTILER) ?? compte;
  return cle && proprietaire ? { cle, proprietaire } : null;
}

/** Connexion d'un compte : la clé conservée pendant l'expiration lui est rendue si elle est à lui, effacée sinon. */
export function rendreCleMaptiler(compte: string, stockage: StockageCle | null = lireStockage("localStorage")): void {
  if (!stockage) return;
  try {
    const proprietaire = stockage.getItem(CLE_PROPRIETAIRE_MAPTILER);
    if (proprietaire === null) return;
    if (proprietaire !== compte) stockage.removeItem(CLE_LOCALE_MAPTILER);
    stockage.removeItem(CLE_PROPRIETAIRE_MAPTILER);
  } catch {
    /* stockage indisponible : aucune clé à rendre */
  }
}

function lireStockage(nom: "localStorage" | "sessionStorage"): Storage | null {
  try { return typeof window === "undefined" ? null : window[nom]; } catch { return null; }
}

/**
 * Purge du `localStorage` et du `sessionStorage`, puis signal aux modules chargés. `sessionExpiree` : compte dont la
 * session vient d'expirer (ou `null` s'il est inconnu) ; absent pour une déconnexion ou un changement de compte, où
 * rien n'est conservé.
 */
export function oublierStockageCompte(o: { sessionExpiree?: string | null } = {}): void {
  const local = lireStockage("localStorage");
  let conservee: ReturnType<typeof cleAConserver> = null;
  try { if (local && o.sessionExpiree !== undefined) conservee = cleAConserver(local, o.sessionExpiree); } catch { /* stockage indisponible */ }
  purgerStockageCompte(local);
  purgerStockageCompte(lireStockage("sessionStorage"));
  if (local && conservee) {
    try {
      // Le propriétaire d'abord : une clé n'est jamais laissée sans son compte.
      local.setItem(CLE_PROPRIETAIRE_MAPTILER, conservee.proprietaire);
      local.setItem(CLE_LOCALE_MAPTILER, conservee.cle);
    } catch { /* stockage indisponible : la clé sera ressaisie */ }
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENEMENT_OUBLI_COMPTE));
}
