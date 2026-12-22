/**
 * Fiche de connecteur à la demande (règle du 22.12.2026, coordinateur sous délégation de Roch ; documentée dans
 * `docs/geodata/CONNECTEURS-A-LA-DEMANDE.md`). Une source lue à la demande (sans fichier ni version importée, ex. les
 * mailles OpenStreetMap de GEO-OSM) est qualifiée par sa **fiche relue en PR** : producteur, licence, attribution, droits
 * par usage, conditions du fournisseur lues à une date, hôtes autorisés. La fiche ne qualifie ni l'exactitude ni
 * l'exhaustivité des objets (mention obligatoire). Sans fiche valide, ou si un usage demandé n'y est pas « autorise »,
 * la couche est inactive. Un usage incertain y est « inconnu », jamais autorisé. Logique pure, sans réseau ni fichier.
 */
import { USAGES, type DroitsVersion, type EtatDroit, type Usage } from "./droits.js";

export const SCHEMA_FICHE_CONNECTEUR = "fadi-geodata/fiche-connecteur/1";

export interface ConditionsFournisseur {
  readonly fournisseur: string;
  readonly url: string;
  /** Date de lecture des conditions (AAAA-MM-JJ). */
  readonly luesLe: string;
  readonly resume: string;
}

export interface FicheConnecteur {
  readonly schema: typeof SCHEMA_FICHE_CONNECTEUR;
  readonly cle: string;
  readonly titre: string;
  readonly producteur: string;
  readonly licence: string;
  readonly attribution: string;
  readonly liens: { readonly copyright: string; readonly correction: string };
  readonly droits: DroitsVersion;
  /** Raison de chaque droit (texte), pour la relecture. */
  readonly motifsDroits: Readonly<Record<Usage, string>>;
  readonly conditions: readonly ConditionsFournisseur[];
  /** Hôtes autorisés (noms DNS en minuscules, sans point final ; jamais une adresse IP). */
  readonly hotes: readonly string[];
  /** Portée de la qualification : ce que la fiche ne garantit pas. */
  readonly portee: string;
  /** Mention affichée avec les objets (« contenu …, non vérifié »). */
  readonly mention: string;
}

export type LectureFicheConnecteur =
  | { readonly etat: "valide"; readonly fiche: FicheConnecteur; readonly empreinte: string }
  | { readonly etat: "absente" | "invalide"; readonly motif: string };

const ETATS = new Set<EtatDroit>(["autorise", "refuse", "inconnu"]);
const texte = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const https = (x: unknown): x is string => {
  if (typeof x !== "string") return false;
  try { const u = new URL(x); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Nom d'hôte DNS en minuscules, au moins un point, sans point final, sans chiffres seuls (adresse IP refusée). */
export const HOTE_DNS = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
export const estAdresseIp = (h: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || /^\[/.test(h);

/** Valide une fiche de connecteur relue ; tout écart la rend invalide (motif), jamais complétée par défaut. */
export function validerFicheConnecteur(brut: unknown): { readonly ok: true; readonly fiche: FicheConnecteur } | { readonly ok: false; readonly motif: string } {
  const f = (brut && typeof brut === "object" && !Array.isArray(brut) ? brut : {}) as Record<string, unknown>;
  const non = (motif: string) => ({ ok: false as const, motif });
  if (f["schema"] !== SCHEMA_FICHE_CONNECTEUR) return non(`schéma attendu : ${SCHEMA_FICHE_CONNECTEUR}`);
  if (typeof f["cle"] !== "string" || !/^[a-z0-9][a-z0-9-]{1,79}$/.test(f["cle"])) return non("clé invalide");
  for (const k of ["titre", "producteur", "licence", "attribution", "portee", "mention"] as const) if (!texte(f[k])) return non(`${k} manquant`);
  const liens = (f["liens"] ?? {}) as Record<string, unknown>;
  if (!https(liens["copyright"]) || !https(liens["correction"])) return non("liens copyright et correction https attendus");
  const d = (f["droits"] ?? {}) as Record<string, unknown>;
  const m = (f["motifsDroits"] ?? {}) as Record<string, unknown>;
  if (Object.keys(d).some((k) => !(USAGES as readonly string[]).includes(k))) return non("usage inconnu dans les droits");
  for (const u of USAGES) {
    if (!ETATS.has(d[u] as EtatDroit)) return non(`droit « ${u} » absent ou illisible`);
    if (!texte(m[u])) return non(`motif du droit « ${u} » manquant`);
  }
  const conditions = f["conditions"];
  if (!Array.isArray(conditions) || conditions.length === 0) return non("conditions du fournisseur manquantes");
  for (const c of conditions as Record<string, unknown>[]) {
    if (!c || !texte(c["fournisseur"]) || !https(c["url"]) || typeof c["luesLe"] !== "string" || !DATE.test(c["luesLe"]) || !texte(c["resume"])) {
      return non("conditions : fournisseur, url https, date de lecture et résumé attendus");
    }
  }
  const hotes = f["hotes"];
  if (!Array.isArray(hotes) || hotes.length === 0) return non("hôtes autorisés manquants");
  for (const h of hotes) if (typeof h !== "string" || !HOTE_DNS.test(h) || estAdresseIp(h)) return non(`hôte refusé : ${String(h)}`);
  return {
    ok: true,
    fiche: {
      schema: SCHEMA_FICHE_CONNECTEUR, cle: f["cle"], titre: f["titre"] as string, producteur: f["producteur"] as string,
      licence: f["licence"] as string, attribution: f["attribution"] as string,
      liens: { copyright: liens["copyright"] as string, correction: liens["correction"] as string },
      droits: Object.fromEntries(USAGES.map((u) => [u, d[u]])) as DroitsVersion,
      motifsDroits: Object.fromEntries(USAGES.map((u) => [u, m[u]])) as Record<Usage, string>,
      conditions: (conditions as Record<string, string>[]).map((c) => ({ fournisseur: c["fournisseur"]!, url: c["url"]!, luesLe: c["luesLe"]!, resume: c["resume"]! })),
      hotes: [...(hotes as string[])], portee: f["portee"] as string, mention: f["mention"] as string,
    },
  };
}

/** Motif d'inactivité d'une couche pour un usage, ou `null` si la fiche est valide et couvre l'usage. */
export function motifFicheConnecteur(l: LectureFicheConnecteur, usages: readonly Usage[]): string | null {
  if (l.etat !== "valide") return `Fiche de source ${l.etat} : ${l.motif}`;
  const manque = usages.filter((u) => l.fiche.droits[u] !== "autorise");
  return manque.length ? `Usage non couvert par la fiche de source : ${manque.join(", ")}` : null;
}

/**
 * Hôte normalisé d'une adresse : minuscules, point final retiré. Rend `null` si l'adresse n'est pas https, porte des
 * identifiants, un port explicite, ou désigne une adresse IP.
 */
export function hoteNormalise(adresse: string): string | null {
  let u: URL;
  try { u = new URL(adresse); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (estAdresseIp(h) || !HOTE_DNS.test(h)) return null;
  return h;
}

/** L'adresse est-elle sur un hôte autorisé par la fiche (égalité exacte de l'hôte normalisé) ? */
export function hoteAutorise(adresse: string, fiche: FicheConnecteur): boolean {
  const h = hoteNormalise(adresse);
  return h !== null && fiche.hotes.includes(h);
}
