/**
 * GEO-OSM · Lecture de la voirie et du bâti OpenStreetMap par mailles fixes, auprès du fournisseur Overpass réglé.
 *
 * Fournisseur : adresse lue dans `OSM_OVERPASS_URL` (https), **sans valeur par défaut** ; le serveur public
 * overpass-api.de est refusé (sa règle d'usage exclut les applications qui ne font qu'afficher les données OSM, et
 * l'usage commercial : wiki OSM « Overpass API » et conditions FOSSGIS, relues le 22.12.2026). Budget de requêtes par jour
 * dans `OSM_OVERPASS_BUDGET_JOUR`, sans valeur par défaut : il se règle selon la règle du fournisseur choisi. Sans l'un
 * des deux, chaque maille est « non évaluée » (aucun fournisseur configuré). Deux connexions au plus ; un 429 ou une
 * erreur 5xx suspend les requêtes pendant `RECUL_MS`. User-Agent : le nom de l'application, et l'adresse publique du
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
  decisionLectureOsm, lireReponseOverpass, mailleValide, motifFicheConnecteur, MOTIFS_OSM, requeteOverpass, USAGES_OSM_LECTURE,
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

/** Fournisseur réglé, sinon `null`. Une adresse non https ou celle du serveur public FOSSGIS est refusée. */
export function fournisseurOsm(env: NodeJS.ProcessEnv = process.env): FournisseurOsm | null {
  const url = env["OSM_OVERPASS_URL"]?.trim();
  const budget = Number(env["OSM_OVERPASS_BUDGET_JOUR"]);
  if (!url || !Number.isSafeInteger(budget) || budget <= 0) return null;
  let u: URL;
  try { u = new URL(url); } catch { throw new Error("OSM_OVERPASS_URL invalide : adresse https attendue."); }
  if (u.protocol !== "https:") throw new Error("OSM_OVERPASS_URL invalide : adresse https attendue.");
  if (/(^|\.)overpass-api\.de$/i.test(u.hostname)) throw new Error("OSM_OVERPASS_URL : le serveur public overpass-api.de est exclu par sa règle d'usage.");
  return { url, budgetJour: budget, agent: agentOsm(env["OSM_OVERPASS_CONTACT"]) };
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

export interface StockageOsm {
  lire(couche: CoucheOsm, mailles: readonly string[]): Promise<MailleStockee[]>;
  ecrireLue(couche: CoucheOsm, maille: string, l: Extract<LectureMaille, { etat: "lue" }>, maintenant: Date, ficheEmpreinte: string): Promise<void>;
  /** Maille non évaluée : n'écrase jamais une maille déjà lue (seule sa date de tentative change). */
  ecrireNonEvaluee(couche: CoucheOsm, maille: string, motif: string, maintenant: Date): Promise<void>;
  requetesDepuis(depuis: Date): Promise<number>;
  noterRequete(couche: CoucheOsm, statut: number | null, maintenant: Date, ficheEmpreinte: string): Promise<void>;
}

export type TransportOsm = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<Response>;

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

// ——— État du processus : recul et connexions ———
let reculJusqua = 0;
let enCours = 0;
const attente: (() => void)[] = [];
const prendre = async (): Promise<void> => {
  if (enCours < CONNEXIONS_MAX_OSM) { enCours++; return; }
  await new Promise<void>((r) => attente.push(r));
  enCours++;
};
const rendre = (): void => { enCours--; attente.shift()?.(); };
/** Remise à zéro de l'état du processus (tests). */
export const reinitialiserOsm = (): void => { reculJusqua = 0; enCours = 0; attente.length = 0; };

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
  readonly transport?: TransportOsm;
  readonly maintenant?: () => Date;
}): Promise<{ readonly etats: EtatMaille[]; readonly lues: MailleStockee[] }> {
  const maintenant = o.maintenant ?? (() => new Date());
  const t0 = maintenant();
  const stock = new Map((await o.stockage.lire(couche, mailles)).map((m) => [m.maille, m]));
  const aLire = mailles.filter((m) => { const s = stock.get(m); return !(s?.etat === "lue" && mailleValide(s.lueLe, t0)); });
  const motifs = new Map<string, string>();
  if (aLire.length > 0) {
    // La décision porte sur l'appel entier (le bloc demandé), pas sur les seules mailles manquantes.
    const d = decisionLectureOsm(o.sitePriveActif, o.mode, mailles);
    const motifFiche = motifFicheConnecteur(o.fiche, USAGES_OSM_LECTURE);
    const empreinte = o.fiche.etat === "valide" && motifFiche === null ? o.fiche.empreinte : null;
    if (empreinte === null) for (const m of aLire) motifs.set(m, motifFiche ?? MOTIFS_OSM.nonLue);
    else if (!d.autorisee) for (const m of aLire) motifs.set(m, d.motif);
    else if (!o.fournisseur) for (const m of aLire) motifs.set(m, MOTIFS_OSM.fournisseurAbsent);
    else {
      const transport = o.transport ?? ((url, init) => fetch(url, init));
      for (const m of aLire) {
        const t = maintenant();
        if (t.getTime() < reculJusqua) { motifs.set(m, MOTIFS_OSM.recul); continue; }
        if ((await o.stockage.requetesDepuis(debutDuJour(t))) >= o.fournisseur.budgetJour) { motifs.set(m, MOTIFS_OSM.budget); continue; }
        await prendre();
        let statut: number | null = null;
        let lecture: LectureMaille;
        try {
          const r = await transport(o.fournisseur.url, {
            method: "POST", headers: { "User-Agent": o.fournisseur.agent ?? AGENT_OSM, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
            body: `data=${encodeURIComponent(requeteOverpass(couche, m))}`, signal: AbortSignal.timeout(DELAI_MS),
          });
          statut = r.status;
          if (r.status === 429 || r.status >= 500) { reculJusqua = maintenant().getTime() + RECUL_MS; lecture = { etat: "non-evaluee", motif: r.status === 429 ? MOTIFS_OSM.recul : MOTIFS_OSM.indisponible }; }
          else if (!r.ok) lecture = { etat: "non-evaluee", motif: MOTIFS_OSM.indisponible };
          else lecture = lireReponseOverpass(couche, await r.text());
        } catch {
          lecture = { etat: "non-evaluee", motif: MOTIFS_OSM.indisponible };
        } finally { rendre(); }
        await o.stockage.noterRequete(couche, statut, maintenant(), empreinte);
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
