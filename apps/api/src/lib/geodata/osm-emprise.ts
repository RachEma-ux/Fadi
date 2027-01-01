/**
 * GEO-OSM · Lecture de la voirie et du bâti OpenStreetMap par mailles fixes, auprès du fournisseur Overpass réglé.
 *
 * Fournisseur : adresse lue dans `OSM_OVERPASS_URL` (https, hôte de la liste fermée de la fiche de connecteur, aucune
 * redirection suivie), **sans valeur par défaut** ; le serveur public
 * overpass-api.de est refusé (sa règle d'usage exclut les applications qui ne font qu'afficher les données OSM, et
 * l'usage commercial : wiki OSM « Overpass API » et conditions FOSSGIS, relues le 22.12.2026). Budget de requêtes par jour
 * dans `OSM_OVERPASS_BUDGET_JOUR`, sans valeur par défaut : il se règle selon la règle du fournisseur choisi. Sans l'un
 * des deux, chaque maille est « non évaluée » (aucun fournisseur configuré). Deux connexions au plus ; un 429, une
 * erreur 5xx ou une absence de réponse (`DELAI_MS`) suspend les requêtes pendant `RECUL_MS`. User-Agent : le nom de l'application, et l'adresse publique du
 * service si elle est réglée (`OSM_OVERPASS_CONTACT`) ; aucune donnée personnelle.
 *
 * Fiche de connecteur (règle du 22.12.2026) : sans fiche valide qui autorise consultation et stockage, aucune requête
 * ne part et chaque maille non lue est « non évaluée » avec le motif ; l'empreinte de la fiche est journalisée à chaque
 * requête et gardée sur chaque maille lue.
 *
 * Cache : une maille lue sert 30 jours sans nouvelle requête ; une maille servie depuis le cache ne sort pas. Une relecture
 * qui échoue garde la maille lue (et le dit) ; une maille jamais lue devient « non évaluée » avec le motif.
 *
 * Le stockage et le transport sont injectés (tests sans base ni réseau) ; `stockagePg` (`osm-emprise-pg.ts`) est celui de l'API.
 */
import {
  decisionLectureOsm, estAdresseIp, OCTETS_MAX_MAILLE_OSM, hoteAutorise, hoteNormalise, lireReponseOverpass, mailleValide, motifFicheConnecteur, MOTIFS_OSM,
  requeteOverpass, USAGES_OSM_LECTURE,
  type CoucheOsm, type LectureFicheConnecteur, type LectureMaille, type ObjetOsm,
} from "@parcours/geodata-model";
import { lireFicheConnecteur } from "./fiche-connecteur.js";

/** Clé de la fiche de connecteur qui qualifie la source (`docs/geodata/sources/connecteurs/osm-contexte-emprise.json`). */
export const CLE_FICHE_OSM = "osm-contexte-emprise";
/** Fiche de connecteur OSM, relue à chaque appel (une fiche modifiée vaut dès l'appel suivant). */
export const ficheOsm = (dossier?: string | null): LectureFicheConnecteur => (dossier === undefined ? lireFicheConnecteur(CLE_FICHE_OSM) : lireFicheConnecteur(CLE_FICHE_OSM, dossier));

export const AGENT_OSM = "Fadi-GeoData/1.0 (contexte OpenStreetMap a l'emprise)";
export const CONNEXIONS_MAX_OSM = 2;
export const RECUL_MS = 60_000;
export const DELAI_MS = 90_000;

export interface FournisseurOsm { readonly url: string; readonly budgetJour: number; readonly agent?: string }

/**
 * User-Agent : le nom de l'application, suivi, si l'exploitant l'a réglé, de l'adresse publique du service
 * (`OSM_OVERPASS_CONTACT`, https ; une adresse électronique est refusée : aucune donnée personnelle).
 */
export function agentOsm(contact: string | undefined): string {
  const c = contact?.trim();
  if (!c) return AGENT_OSM;
  let u: URL;
  try { u = new URL(c); } catch { throw new Error("OSM_OVERPASS_CONTACT invalide : adresse https publique de l'application attendue."); }
  if (u.protocol !== "https:" || /@/.test(c)) throw new Error("OSM_OVERPASS_CONTACT invalide : adresse https publique de l'application attendue, sans adresse électronique.");
  return `${AGENT_OSM.replace(/\)$/, "")}; ${u.origin})`;
}

/** Réglage du fournisseur : absent (aucune lecture), refusé (motif rendu à l'interface) ou configuré. */
export type ReglageFournisseurOsm =
  | { readonly etat: "absent" }
  | { readonly etat: "refuse"; readonly motif: string }
  | { readonly etat: "configure"; readonly fournisseur: FournisseurOsm };

/**
 * Fournisseur réglé (`OSM_OVERPASS_URL`, `OSM_OVERPASS_BUDGET_JOUR`), contrôlé contre la fiche de connecteur : adresse
 * https sans port ni identifiants, hôte comparé **normalisé** (minuscules, point final retiré) à la liste fermée des hôtes
 * de la fiche, adresse IP refusée. Le serveur public overpass-api.de reste exclu par sa règle d'usage. Un refus n'est
 * jamais confondu avec l'absence de réglage : son motif est rendu.
 */
export function fournisseurOsm(env: NodeJS.ProcessEnv, fiche: LectureFicheConnecteur): ReglageFournisseurOsm {
  const url = env["OSM_OVERPASS_URL"]?.trim();
  const budget = Number(env["OSM_OVERPASS_BUDGET_JOUR"]);
  if (!url || !Number.isSafeInteger(budget) || budget <= 0) return { etat: "absent" };
  const refus = (motif: string): ReglageFournisseurOsm => ({ etat: "refuse", motif });
  let u: URL;
  try { u = new URL(url); } catch { return refus("adresse illisible"); }
  if (u.protocol !== "https:") return refus("adresse https attendue");
  const hote = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (/(^|\.)overpass-api\.de$/.test(hote)) return refus("le serveur public overpass-api.de est exclu par sa règle d'usage");
  if (estAdresseIp(hote)) return refus("adresse IP refusée, nom d'hôte attendu");
  if (u.port || u.username || u.password) return refus("port explicite ou identifiants refusés");
  if (fiche.etat !== "valide") return refus("aucune fiche de source valide ne liste d'hôte autorisé");
  if (hoteNormalise(url) === null || !hoteAutorise(url, fiche.fiche)) return refus(`hôte ${hote} absent de la fiche de source`);
  let agent: string;
  try { agent = agentOsm(env["OSM_OVERPASS_CONTACT"]); } catch (e) { return refus((e as Error).message); }
  return { etat: "configure", fournisseur: { url, budgetJour: budget, agent } };
}

export interface MailleStockee {
  readonly maille: string;
  readonly etat: "lue" | "non-evaluee";
  readonly motif: string | null;
  readonly baseOsm: string | null;
  readonly lueLe: string | null;
  readonly tenteeLe: string;
  /** Empreinte de la fiche de connecteur en vigueur à la lecture (maille lue), sinon `null`. */
  readonly ficheEmpreinte: string | null;
  readonly nbObjets: number;
  readonly ecartes: number;
  readonly objets: readonly ObjetOsm[];
}

/**
 * Stockage du cache et du journal **pour un espace** (cache par espace, décision du 22.12.2026) : `lire`, les écritures
 * et `requetesEspaceDepuis` ne voient que l'espace ; seul `requetesDepuis` compte toutes les requêtes du jour (budget du
 * fournisseur, jamais affiché tel quel).
 */
export interface StockageOsm {
  lire(couche: CoucheOsm, mailles: readonly string[]): Promise<MailleStockee[]>;
  ecrireLue(couche: CoucheOsm, maille: string, l: Extract<LectureMaille, { etat: "lue" }>, maintenant: Date, ficheEmpreinte: string): Promise<void>;
  /** Maille non évaluée : n'écrase jamais une maille déjà lue (seule sa date de tentative change). */
  ecrireNonEvaluee(couche: CoucheOsm, maille: string, motif: string, maintenant: Date): Promise<void>;
  /** Requêtes de tous les espaces depuis `depuis` (budget du fournisseur). */
  requetesDepuis(depuis: Date): Promise<number>;
  /** Requêtes de l'espace seul depuis `depuis` (affichage). */
  requetesEspaceDepuis(depuis: Date): Promise<number>;
  noterRequete(couche: CoucheOsm, statut: number | null, maintenant: Date, ficheEmpreinte: string): Promise<void>;
}

export type TransportOsm = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: "manual" }) => Promise<Response>;

/** État d'une maille rendu à l'interface et à la Planche. */
export interface EtatMaille {
  readonly maille: string;
  readonly etat: "lue" | "non-evaluee";
  readonly motif: string | null;
  /** Lue depuis le cache (aucune requête faite pour cet appel). */
  readonly cache: boolean;
  readonly baseOsm: string | null;
  readonly lueLe: string | null;
  readonly nbObjets: number;
  readonly ecartes: number;
  /** Maille lue mais périmée, servie parce que sa relecture a échoué (motif de l'échec dans `motif`). */
  readonly perimee: boolean;
}

/**
 * Corps d'une réponse lu en flux, compté en **octets** : arrêt immédiat (lecture annulée, connexion libérée) dès que la
 * borne est dépassée, ou avant toute lecture si `Content-Length` l'annonce déjà. Rien n'est gardé d'un corps refusé.
 */
export async function lireCorpsBorne(r: Response, max: number): Promise<{ readonly ok: true; readonly texte: string } | { readonly ok: false; readonly octetsLus: number }> {
  const annonce = Number(r.headers.get("content-length"));
  if (Number.isFinite(annonce) && annonce > max) { await r.body?.cancel().catch(() => undefined); return { ok: false, octetsLus: 0 }; }
  if (!r.body) return { ok: true, texte: "" };
  const lecteur = r.body.getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await lecteur.cancel().catch(() => undefined); return { ok: false, octetsLus: total }; }
    morceaux.push(value);
  }
  const tout = new Uint8Array(total);
  let k = 0;
  for (const m of morceaux) { tout.set(m, k); k += m.byteLength; }
  return { ok: true, texte: new TextDecoder("utf-8").decode(tout) };
}

// ——— État du processus : recul et connexions ———
// Un seul processus d'API sert ces routes : sémaphore et réservations de budget sont tenus en mémoire du processus.
let reculJusqua = 0;
let enCours = 0;
let reservees = 0;
const attente: (() => void)[] = [];
/** Prend une connexion : la place libérée par `rendre` passe directement au premier en attente (jamais 3 à la fois). */
const prendre = async (): Promise<void> => {
  if (enCours < CONNEXIONS_MAX_OSM) { enCours++; return; }
  await new Promise<void>((r) => attente.push(r));
};
const rendre = (): void => { const suivant = attente.shift(); if (suivant) suivant(); else enCours--; };
/** Connexions en cours, et prise / remise directes du sémaphore (tests). */
export const connexionsOsm = (): number => enCours;
export const semaphoreOsm = { prendre, rendre } as const;
/** Remise à zéro de l'état du processus (tests). */
export const reinitialiserOsm = (): void => { reculJusqua = 0; enCours = 0; reservees = 0; attente.length = 0; };

const debutDuJour = (t: Date): Date => new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));

const versEtat = (m: MailleStockee, cache: boolean, perimee = false, motif: string | null = m.motif): EtatMaille => ({
  maille: m.maille, etat: m.etat, motif, cache, baseOsm: m.baseOsm, lueLe: m.lueLe, nbObjets: m.nbObjets, ecartes: m.ecartes, perimee,
});

/**
 * Lit des mailles d'une couche : cache valide d'abord, puis le fournisseur pour les seules mailles manquantes ou
 * périmées, si la confidentialité, le fournisseur, le budget et le recul le permettent. Rend l'état de chaque maille et
 * les mailles stockées lues (pour servir leurs objets).
 */
export async function lireMaillesOsm(couche: CoucheOsm, mailles: readonly string[], o: {
  readonly mode: "vue" | "bloc";
  readonly sitePriveActif: boolean;
  /** Fiche de connecteur lue pour cet appel. */
  readonly fiche: LectureFicheConnecteur;
  readonly stockage: StockageOsm;
  readonly fournisseur: FournisseurOsm | null;
  /** Motif du refus du réglage (`fournisseurOsm`), rendu à la place de « aucun fournisseur ». */
  readonly refusFournisseur?: string;
  readonly transport?: TransportOsm;
  readonly maintenant?: () => Date;
}): Promise<{ readonly etats: EtatMaille[]; readonly lues: MailleStockee[] }> {
  const maintenant = o.maintenant ?? (() => new Date());
  const t0 = maintenant();
  // Sans fiche valide couvrant la lecture, la couche est inactive : rien n'est lu ni servi, pas même le cache.
  const motifFiche = motifFicheConnecteur(o.fiche, USAGES_OSM_LECTURE);
  const empreinte = o.fiche.etat === "valide" && motifFiche === null ? o.fiche.empreinte : null;
  if (empreinte === null) {
    const motif = motifFiche ?? MOTIFS_OSM.nonLue;
    return { etats: mailles.map((m) => ({ maille: m, etat: "non-evaluee", motif, cache: false, baseOsm: null, lueLe: null, nbObjets: 0, ecartes: 0, perimee: false })), lues: [] };
  }
  const stock = new Map((await o.stockage.lire(couche, mailles)).map((m) => [m.maille, m]));
  const aLire = mailles.filter((m) => { const s = stock.get(m); return !(s?.etat === "lue" && mailleValide(s.lueLe, t0)); });
  const motifs = new Map<string, string>();
  if (aLire.length > 0) {
    // La décision porte sur l'appel entier (le bloc demandé), pas sur les seules mailles manquantes.
    const d = decisionLectureOsm(o.sitePriveActif, o.mode, mailles);
    if (!d.autorisee) for (const m of aLire) motifs.set(m, d.motif);
    else if (!o.fournisseur) for (const m of aLire) motifs.set(m, o.refusFournisseur ? `${MOTIFS_OSM.fournisseurRefuse} ${o.refusFournisseur}.` : MOTIFS_OSM.fournisseurAbsent);
    // Défense en profondeur : l'hôte est recontrôlé contre la fiche de l'appel, même pour un fournisseur injecté.
    else if (o.fiche.etat !== "valide" || !hoteAutorise(o.fournisseur.url, o.fiche.fiche)) for (const m of aLire) motifs.set(m, `${MOTIFS_OSM.fournisseurRefuse} hôte absent de la fiche de source.`);
    else {
      const transport = o.transport ?? ((url, init) => fetch(url, init));
      for (const m of aLire) {
        const t = maintenant();
        if (t.getTime() < reculJusqua) { motifs.set(m, MOTIFS_OSM.recul); continue; }
        // Budget atomique : la place est réservée AVANT la lecture du journal, et comptée jusqu'à l'écriture de la requête ;
        // deux appels simultanés se voient donc l'un l'autre. Les places en vol sont comptées AVANT la lecture du journal
        // (revue P3-3) : une requête qui s'achève pendant cette lecture est comptée au moins une fois, jamais zéro.
        reservees++;
        const enVol = reservees;
        let faites: number;
        try { faites = await o.stockage.requetesDepuis(debutDuJour(t)); } catch (e) { reservees--; throw e; }
        if (faites + enVol > o.fournisseur.budgetJour) {
          reservees--; motifs.set(m, MOTIFS_OSM.budget);
          // Motif gardé (aucune requête n'est partie) : la Planche, qui ne lit que le cache, le donne aussi.
          await o.stockage.ecrireNonEvaluee(couche, m, MOTIFS_OSM.budget, t);
          continue;
        }
        await prendre();
        let statut: number | null = null;
        let lecture: LectureMaille;
        try {
          const r = await transport(o.fournisseur.url, {
            method: "POST", headers: { "User-Agent": o.fournisseur.agent ?? AGENT_OSM, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
            body: `data=${encodeURIComponent(requeteOverpass(couche, m))}`, signal: AbortSignal.timeout(DELAI_MS), redirect: "manual",
          });
          statut = r.status;
          // Corps non lu (redirection, recul, erreur) : annulé, pour rendre la connexion (revue P3-4).
          if (!r.ok) await r.body?.cancel().catch(() => undefined);
          // Aucune redirection suivie : la réponse doit venir de l'hôte autorisé par la fiche.
          if ((r.status >= 300 && r.status < 400) || r.type === "opaqueredirect") lecture = { etat: "non-evaluee", motif: MOTIFS_OSM.redirection };
          else if (r.status === 429 || r.status >= 500) { reculJusqua = maintenant().getTime() + RECUL_MS; lecture = { etat: "non-evaluee", motif: r.status === 429 ? MOTIFS_OSM.recul : MOTIFS_OSM.indisponible }; }
          else if (!r.ok) lecture = { etat: "non-evaluee", motif: MOTIFS_OSM.indisponible };
          else {
            const corps = await lireCorpsBorne(r, OCTETS_MAX_MAILLE_OSM);
            lecture = corps.ok ? lireReponseOverpass(couche, corps.texte) : { etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd };
          }
        } catch {
          // Fournisseur muet ou injoignable : même recul qu'une erreur 5xx. Sans lui, les neuf mailles du bloc attendraient
          // chacune `DELAI_MS`, l'une après l'autre.
          reculJusqua = maintenant().getTime() + RECUL_MS;
          lecture = { etat: "non-evaluee", motif: MOTIFS_OSM.indisponible };
        } finally { rendre(); }
        try { await o.stockage.noterRequete(couche, statut, maintenant(), empreinte); } finally { reservees--; }
        if (lecture.etat === "lue") await o.stockage.ecrireLue(couche, m, lecture, maintenant(), empreinte);
        else { await o.stockage.ecrireNonEvaluee(couche, m, lecture.motif, maintenant()); motifs.set(m, lecture.motif); }
      }
    }
  }
  const relu = new Map((await o.stockage.lire(couche, mailles)).map((m) => [m.maille, m]));
  const etats: EtatMaille[] = [];
  const lues: MailleStockee[] = [];
  for (const m of mailles) {
    const s = relu.get(m);
    const motif = motifs.get(m);
    if (s?.etat === "lue") {
      lues.push(s);
      const fraiche = mailleValide(s.lueLe, t0) && !aLire.includes(m);
      etats.push(versEtat(s, fraiche, !mailleValide(s.lueLe, maintenant()), motif ?? null));
    } else {
      etats.push({ maille: m, etat: "non-evaluee", motif: motif ?? s?.motif ?? MOTIFS_OSM.nonLue, cache: !aLire.includes(m), baseOsm: null, lueLe: null, nbObjets: 0, ecartes: 0, perimee: false });
    }
  }
  return { etats, lues };
}
