/** G03. Le travailleur reçoit un transport borné. Aucune sortie réseau dans ce module.
 * Les liens ne permettent que de sélectionner une ressource déjà épinglée par la fiche. */
import { createHash } from "node:crypto";
import type { BudgetPlan } from "@parcours/geodata-model";

interface Ressource {
  readonly url: string;
  readonly empreinte: string;
  readonly taille: number;
}
export interface Connecteur {
  readonly protocole: "ogc" | "stac" | "rest" | "fichier";
  readonly ressources: readonly Ressource[];
  readonly actif?: string;
  readonly dureeMs: number;
}
export interface Reponse {
  readonly statut: number;
  readonly contenu: Buffer;
  readonly retryAfter?: string;
  readonly redirection?: boolean;
}
/** Une seule lecture, sans suivi de redirection. Le transport doit arrêter le flux au plafond. */
export type Transport = (url: string, plafond: number, signal: AbortSignal) => Promise<Reponse>;
export interface Reprise {
  readonly version: string;
  readonly attente: readonly number[];
  readonly archives: readonly number[];
  readonly requetes: number;
  readonly octets: number;
  readonly fin: number;
  readonly pasAvant: number;
  readonly reserve: number;
  readonly refuse?: boolean;
}
export interface Archive {
  readonly chemin: string;
  readonly empreinte: string;
  readonly contenu: Buffer;
}
export interface Dependances {
  readonly lire: Transport;
  readonly maintenant: () => number;
  /** La même transaction conserve le curseur, les compteurs et les octets éventuels. */
  readonly sauver: (etat: Reprise, archive?: Archive) => Promise<void>;
  readonly verifier: () => Promise<void>;
}

function objet(x: unknown): Record<string, unknown> {
  if (typeof x !== "object" || !x || Array.isArray(x)) throw new Error("Objet attendu dans le connecteur.");
  return x as Record<string, unknown>;
}

export function lireConnecteur(x: unknown): Connecteur {
  const c = objet(x);
  const { protocole, ressources, actif, dureeMs } = c;
  if (protocole !== "ogc" && protocole !== "stac" && protocole !== "rest" && protocole !== "fichier")
    throw new Error("Protocole non qualifié.");
  if (typeof dureeMs !== "number" || !Number.isSafeInteger(dureeMs) || dureeMs < 1 || dureeMs > 2_147_483_647)
    throw new Error("Durée de lecture invalide.");
  if (!Array.isArray(ressources) || !ressources.length || (protocole === "fichier" && ressources.length !== 1))
    throw new Error("Inventaire des ressources invalide.");
  const vues = new Set<string>();
  const liste = ressources.map((r: unknown) => {
    const { url, empreinte, taille } = objet(r);
    if (typeof url !== "string" || typeof empreinte !== "string" || !/^[0-9a-f]{64}$/.test(empreinte)
      || typeof taille !== "number" || !Number.isSafeInteger(taille) || taille <= 0) throw new Error("Ressource sans preuve de taille ou d'empreinte.");
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.hash || vues.has(u.href))
      throw new Error("Adresse de ressource non admissible.");
    vues.add(u.href);
    return { url: u.href, empreinte, taille };
  });
  if (protocole === "stac" && (typeof actif !== "string" || !actif.trim())) throw new Error("Actif STAC non précisé.");
  return { protocole, ressources: liste, dureeMs, ...(typeof actif === "string" ? { actif } : {}) };
}

function suite(c: Connecteur, index: number, contenu: Buffer): number[] {
  if (c.protocole === "fichier" || index < 0) return [];
  let page: Record<string, unknown>;
  try { page = objet(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(contenu))); }
  catch { throw new Error("Page JSON illisible."); }
  const base = c.ressources[index]!.url;
  const indice = (lien: unknown) => {
    if (typeof lien !== "string" || !lien.trim()) throw new Error("Lien vide.");
    const url = new URL(lien, base).href;
    const i = c.ressources.findIndex(r => r.url === url);
    if (i < 0) throw new Error("Lien hors de la fiche approuvée.");
    return i;
  };
  if (c.protocole === "rest") {
    if (!Array.isArray(page.items)) throw new Error("Page REST sans liste items.");
    return page.next == null ? [] : [indice(page.next)];
  }
  if (page.type !== "FeatureCollection" || !Array.isArray(page.features) || !Array.isArray(page.links))
    throw new Error("Collection OGC/STAC invalide.");
  const liens = page.links.map(objet).filter(l => l.rel === "next");
  if (liens.length > 1 || liens.some(l => l.method !== undefined && l.method !== "GET"))
    throw new Error("Pagination ambiguë ou méthode non prise en charge.");
  const suite: number[] = [];
  for (const f of page.features.map(objet)) {
    if (f.type !== "Feature") throw new Error("Entité invalide.");
    if (c.protocole === "stac") {
      const actif = objet(objet(f.assets)[c.actif!]);
      // Indices négatifs réservés aux actifs binaires, indexés à partir de -1.
      suite.push(-indice(actif.href) - 1);
    }
  }
  if (liens[0]) suite.push(indice(liens[0].href));
  return suite;
}

const position = (i: number) => i < 0 ? -i - 1 : i;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

export async function acquerir(c: Connecteur, version: string, budget: BudgetPlan, dep: Dependances, reprise?: Reprise): Promise<Reprise> {
  if (![budget.octets, budget.requetes].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("Budget invalide.");
  let e: Reprise = reprise ?? { version, attente: [0], archives: [], requetes: 0, octets: 0, reserve: 0,
    fin: dep.maintenant() + c.dureeMs, pasAvant: 0 };
  if (e.refuse) throw new Error("Reprise interdite après refus définitif.");
  if (e.version !== version) throw new Error("Version modifiée depuis la dernière acquisition.");
  // Une coupure pendant une lecture laisse le plafond réservé. Aucun octet non mesuré ne rétablit le quota.
  const perdu = e.reserve;
  while (e.attente.length) {
    await dep.verifier();
    const maintenant = dep.maintenant();
    if (maintenant < e.pasAvant) throw new Error("Reprise prématurée (Retry-After).");
    if (maintenant >= e.fin) throw new Error("Durée d'acquisition dépassée.");
    const i = e.attente[0]!;
    const r = c.ressources[position(i)]!;
    if (e.requetes >= budget.requetes || r.taille > budget.octets - e.octets - perdu)
      throw new Error("Quota de requêtes ou d'octets épuisé.");
    e = { ...e, requetes: e.requetes + 1, reserve: perdu + r.taille };
    await dep.sauver(e);
    const restant = e.fin - dep.maintenant();
    if (restant <= 0) throw new Error("Durée d'acquisition dépassée.");
    const rep = await dep.lire(r.url, r.taille, AbortSignal.timeout(restant));
    if (rep.contenu.length > r.taille || rep.redirection) throw new Error("Lecture hors limites ou redirection.");
    e = { ...e, octets: e.octets + rep.contenu.length, reserve: perdu };
    if (rep.statut === 429 || rep.statut === 503) {
      const h = rep.retryAfter?.trim() ?? "1";
      const pasAvant = /^\d+$/.test(h) ? dep.maintenant() + Number(h) * 1000 : Date.parse(h);
      if (!Number.isSafeInteger(pasAvant)) throw new Error("Retry-After invalide.");
      await dep.sauver({ ...e, pasAvant });
      throw new Error("Fournisseur indisponible, reprise différée.");
    }
    if (rep.statut !== 200) {
      await dep.sauver({ ...e, refuse: true });
      throw new Error("Réponse refusée par le connecteur.");
    }
    if (rep.contenu.length !== r.taille || sha(rep.contenu) !== r.empreinte) {
      await dep.sauver({ ...e, refuse: true });
      throw new Error("Fichier tronqué ou empreinte différente.");
    }
    const suivants = suite(c, i, rep.contenu);
    const attente = [...e.attente.slice(1), ...suivants];
    const archives = [...e.archives, i];
    if (new Set([...attente, ...archives].map(position)).size !== attente.length + archives.length)
      throw new Error("Cycle ou doublon dans les liens.");
    if (dep.maintenant() >= e.fin) throw new Error("Durée d'acquisition dépassée.");
    await dep.verifier();
    e = { ...e, attente, archives, pasAvant: 0 };
    await dep.sauver(e, { chemin: "acquisitions/" + r.empreinte, empreinte: r.empreinte, contenu: rep.contenu });
  }
  return e;
}
