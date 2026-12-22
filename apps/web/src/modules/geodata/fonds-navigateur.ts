/**
 * Fonds des fournisseurs réglés dans Paramètres (D-GD-15), lus dans le stockage de ce navigateur : MapTiler (clé de
 * « Connexion MapTiler ») et fournisseurs XYZ saisis. Les clés restent dans le navigateur : la composition enregistrée
 * ne garde que l'identifiant du fond, jamais une adresse ni une clé.
 */
import { CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER, CLE_STOCKAGE_FOURNISSEURS, fondParDefaut, fondParDefautAvecServeur, fondsDesFournisseurs, fournisseursServis, lireReglagesFournisseurs, type FondFournisseur, type FournisseurSansCle } from "@parcours/geodata-model";

export interface FondsNavigateur {
  readonly fonds: readonly FondFournisseur[];
  readonly sansCle: readonly FournisseurSansCle[];
  readonly defaut: string | null;
  /** Fournisseur par défaut des Paramètres (null : fond neutre), pour préférer son fond servi par Fadi (T11-4). */
  readonly fournisseurDefaut: string | null;
}

export function lireFondsNavigateur(): FondsNavigateur {
  let brut: string | null = null;
  let cle = "";
  try {
    brut = window.localStorage.getItem(CLE_STOCKAGE_FOURNISSEURS);
    cle = window.sessionStorage.getItem(CLE_SESSION_MAPTILER) || window.localStorage.getItem(CLE_LOCALE_MAPTILER) || "";
  } catch { /* stockage indisponible : aucun fond de fournisseur */ }
  const reglages = lireReglagesFournisseurs(brut);
  const { fonds, sansCle } = fondsDesFournisseurs(reglages, cle);
  return { fonds, sansCle, defaut: fondParDefaut(reglages, fonds), fournisseurDefaut: reglages.defaut };
}

/**
 * Fonds fournis par la plateforme (T11-4, `serveur:*`) : une adresse de relais de Fadi (`/geodata/api/…`) devient absolue
 * sur l'origine de la page (les jetons `{z}/{x}/{y}` restent intacts) ; une adresse externe est gardée telle quelle.
 */
export function fondsServeurAbsolus<F extends { readonly tuiles: readonly string[] | null }>(fonds: readonly F[], origine: string): F[] {
  return fonds.map((f) => (f.tuiles ? { ...f, tuiles: f.tuiles.map((t) => (t.startsWith("/") && !t.startsWith("//") ? `${origine}${t}` : t)) } : f));
}

/** Un fournisseur servi par Fadi n'est pas signalé « clé absente » : la clé personnelle n'est qu'un repli (#887). */
export function sansCleNonServis(nav: FondsNavigateur, fondsServeur: readonly { readonly id: string }[]): readonly FournisseurSansCle[] {
  const servis = fournisseursServis(fondsServeur);
  return nav.sansCle.filter((f) => !servis.has(f.fournisseurId));
}

/** Fond d'une nouvelle carte : le fournisseur par défaut servi par Fadi s'il l'est, sinon celui du navigateur. */
export const fondNeuf = (nav: FondsNavigateur, fondsServeur: readonly { readonly id: string }[]): string | null =>
  fondParDefautAvecServeur(nav.fournisseurDefaut, fondsServeur, nav.defaut);
