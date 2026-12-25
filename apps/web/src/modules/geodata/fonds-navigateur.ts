/**
 * Fonds des fournisseurs réglés dans Paramètres (D-GD-15) : MapTiler et fournisseurs XYZ saisis. LIV-018 : la clé MapTiler
 * n'est plus lue directement dans le stockage ; elle passe par le même accès contrôlé que Parcelle (`accesMaptiler`) :
 * clé de la plateforme d'abord, clé personnelle en repli, remise seulement si l'onglet et la session concordent. La
 * composition enregistrée ne garde que l'identifiant du fond, jamais une adresse ni une clé.
 */
import { CLE_STOCKAGE_FOURNISSEURS, fondParDefaut, fondParDefautAvecServeur, fondsDesFournisseurs, fournisseursServis, lireReglagesFournisseurs, type FondFournisseur, type FournisseurSansCle } from "@parcours/geodata-model";
import { accesMaptiler } from "../../lib/maptiler";

export interface FondsNavigateur {
  readonly fonds: readonly FondFournisseur[];
  readonly sansCle: readonly FournisseurSansCle[];
  readonly defaut: string | null;
  /** Fournisseur par défaut des Paramètres (null : fond neutre), pour préférer son fond servi par Fadi (T11-4). */
  readonly fournisseurDefaut: string | null;
}

/** Fonds composés avec la clé remise par l'accès contrôlé ("" : aucune clé, MapTiler signalé « clé absente »). */
export function lireFondsNavigateur(cle = ""): FondsNavigateur {
  let brut: string | null = null;
  try {
    brut = window.localStorage.getItem(CLE_STOCKAGE_FOURNISSEURS);
  } catch { /* stockage indisponible : aucun fond de fournisseur */ }
  const reglages = lireReglagesFournisseurs(brut);
  const { fonds, sansCle } = fondsDesFournisseurs(reglages, cle);
  return { fonds, sansCle, defaut: fondParDefaut(reglages, fonds), fournisseurDefaut: reglages.defaut };
}

/**
 * Clé du fond par l'accès contrôlé (usage « fond »). « identite-non-verifiee » (serveur muet un instant, téléphone qui
 * sort de veille) garde la clé déjà remise à cette page ; « session-changee » et « sans-cle » : aucune clé.
 */
export async function cleFondControlee(precedente = "", acces: typeof accesMaptiler = accesMaptiler): Promise<string> {
  const r = await acces("fond");
  return r.statut === "prete" ? r.cle : r.statut === "identite-non-verifiee" ? precedente : "";
}

/** Fonds des fournisseurs avec la clé remise par l'accès contrôlé, et cette clé (gardée en mémoire de la page seulement). */
export async function chargerFondsNavigateur(precedente = "", acces: typeof accesMaptiler = accesMaptiler): Promise<{ fonds: FondsNavigateur; cle: string }> {
  const cle = await cleFondControlee(precedente, acces);
  return { fonds: lireFondsNavigateur(cle), cle };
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
