/**
 * Travailleur d'acquisition (lot SU-5) : prend une exécution en attente (file PostgreSQL `FOR UPDATE SKIP LOCKED` + bail,
 * comme les exports du terrain), **réévalue la porte** sur les conditions réelles en base et la fiche relue, applique la
 * garde de confidentialité, puis délègue à l'adaptateur de la fiche :
 *  - `terrain` (adaptateur existant, TER-02 / TER-09) : téléchargement ou fenêtre COG → original archivé par empreinte et
 *    version importée (permanent) ; source distante → version distante lue à la demande par le service distant, cache
 *    borné à durée de vie (hybride) ;
 *  - `fiche-qualifiee` : délégation à la chaîne d'import existante (`geodata-reference --fiche <nom> --preparateur …`), qui
 *    prépare une version commune publiée ensuite par le geste du responsable de publication (permanent).
 * Aucun nouveau fournisseur, aucune adresse reçue : l'adresse est celle de la fiche approuvée relue.
 *
 * Sortie réseau (TER-09) : ce travailleur tourne dans la commande `geodata-terrain --acquisitions` du service autorisé à
 * sortir (terrain-import), jamais dans l'API ni dans le travailleur terrain sans réseau.
 * Reprise idempotente : un bail expiré (processus arrêté) rend l'exécution à la file ; chaque adaptateur reprend sans
 * refaire ce qui est déjà en base (original déjà importé, version déjà préparée : même empreinte).
 */
import { acquerir, type Archive, type Reprise, type Transport } from "./connecteurs.js";
import { sortieRefusee } from "../confidentialite.js";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Pool, PoolClient } from "pg";
import {
  appelExterne, budgetDepasse, stockagePour, transitionPlan, type Stockage, type TypeCible,
} from "@parcours/geodata-model";
import type { StockageTerrain } from "../terrain/stockage.js";
import { empreinteFichier } from "../terrain/stockage.js";
import type { FicheResolue, Resolveur } from "./fiches.js";
import { SQL_PLAN, SQL_PLAN_VERROU, demandeDe, evaluerEnBase, journaliser, provenance, type LignePlan } from "./plans.js";

export interface ResultatAdaptateur {
  readonly stockage: Stockage;
  readonly empreinte: string | null;
  /** Octets reçus ou lus ; null quand l'adaptateur ne peut pas les mesurer (déclaré dans le résultat). */
  readonly octets: number | null;
  readonly requetes: number | null;
  /** Ressource produite (version de terrain, version GeoData préparée), jamais une adresse. */
  readonly ressource: string | null;
  readonly details: Record<string, unknown>;
}

export interface ContexteAdaptateur {
  readonly client: PoolClient;
  readonly plan: LignePlan;
  readonly execution: { readonly id: string; readonly tentative: number; readonly jeton?: string };
  readonly fiche: FicheResolue;
  readonly lanceur: { readonly id: string | null; readonly courriel: string | null };
}

export interface Adaptateur {
  readonly type: TypeCible;
  executer(ctx: ContexteAdaptateur): Promise<ResultatAdaptateur>;
}

export class ExecutionRefusee extends Error {}

/**
 * Garde de sortie : motif du refus d'une requête externe pour ce plan, ou null. Par défaut (SU-5), une portée privée ne fait
 * **jamais** de requête externe (un plan ne porte aucune géométrie ; la porte refuse déjà la portée privée vers le commun).
 * SU-3 (fusionné) : toute requête externe passe aussi par `sortieRefusee` de la garde des sites privés — refusée quand
 * l'exécution a lieu dans le contexte d'une requête d'un compte dont un site privé est actif. Le travailleur de fond n'a
 * pas ce contexte : la règle « portée privée = aucune requête externe » reste alors la garantie.
 */
export type GardeSortie = (plan: LignePlan, fiche: FicheResolue) => string | null;
export const gardePorteePrivee: GardeSortie = (plan, fiche) => {
  if (!appelExterne(fiche.methode)) return null;
  if (plan.portee === "privee") return "Portée privée : aucune requête externe n'est faite pour une demande privée (garde de confidentialité).";
  return sortieRefusee("terrain-distant");
};

export interface OptionsTravailleur {
  readonly adaptateurs: readonly Adaptateur[];
  readonly resoudre: Resolveur;
  readonly garde?: GardeSortie;
  /** Durée du bail d'une exécution prise (ms) ; à son expiration, une autre instance la reprend. */
  readonly bailMs?: number;
  /**
   * Connexion distincte qui renouvelle le bail pendant le travail de l'adaptateur (tous les tiers de bail) : un adaptateur
   * plus long que le bail n'est pas repris par une autre instance. Absente : le bail n'est pas renouvelé (tests).
   */
  readonly renouvellement?: Pick<Pool, "query">;
  /** Exécution prise, puis `null` quand elle est finie : le lanceur sait quel bail rendre s'il reçoit un arrêt. */
  readonly surPrise?: (prise: PriseEnCours | null) => void;
}

export interface PriseEnCours { readonly id: string; readonly jeton: string }

/** « supplantee » : le bail a été repris par une autre instance ; cette instance ne modifie ni l'exécution ni le plan. */
export type IssueExecution = "aucune" | "terminee" | "echouee" | "annulee" | "supplantee";

const BAIL_DEFAUT_MS = 30 * 60 * 1000;

export const SQL_PRENDRE_EXECUTION = `SELECT e.id, e.plan_id, e.tentative, e.lance_par
  FROM geodata_acquisitions_executions e
  WHERE e.etat = 'en-attente' OR (e.etat = 'en-cours' AND e.bail_expire_le < now())
  ORDER BY e.cree_le, e.id LIMIT 1 FOR UPDATE SKIP LOCKED`;

/**
 * Arrêt demandé (`docker stop`, nouveau déploiement) : le bail est rendu, une autre instance reprend l'exécution à son
 * premier tour au lieu d'attendre l'expiration. Seule l'instance qui le détient peut le rendre.
 */
export async function rendreBail(c: Pick<Pool, "query">, prise: PriseEnCours): Promise<void> {
  await c.query("UPDATE geodata_acquisitions_executions SET bail_expire_le = now() WHERE id = $1 AND etat = 'en-cours' AND bail_jeton = $2", [prise.id, prise.jeton]);
}

async function enTransaction<T>(c: PoolClient, f: () => Promise<T>): Promise<T> {
  await c.query("BEGIN");
  try {
    const r = await f();
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  }
}

// Jeton de bail : chaque prise en pose un ; seule l'instance qui le détient (`id = $1 AND etat = 'en-cours' AND
// bail_jeton = $2`, écrit en toutes lettres dans chaque requête : aucune interpolation SQL) écrit l'issue de l'exécution.

/** Échec consigné : exécution « échouée », plan « échoué » s'il est encore en cours, provenance et journal. */
async function echouer(c: PoolClient, executionId: string, jeton: string, planId: string, acteur: string | null, message: string, motifs: readonly string[] = []): Promise<IssueExecution> {
  return enTransaction(c, async () => {
    const [p] = (await c.query<LignePlan>(SQL_PLAN_VERROU, [planId])).rows;
    const maj = await c.query(`UPDATE geodata_acquisitions_executions SET etat = 'echouee', termine_le = now(), bail_expire_le = NULL, erreur = $3 WHERE id = $1 AND etat = 'en-cours' AND bail_jeton = $2`, [executionId, jeton, message.slice(0, 2000)]);
    if (!maj.rowCount) return "supplantee" as const;
    if (p && transitionPlan(p.etat, "echouer", false).ok) {
      await c.query("UPDATE geodata_acquisitions_plans SET etat = 'echoue', motifs = CASE WHEN cardinality($2::text[]) > 0 THEN $2::text[] ELSE motifs END, maj_le = now() WHERE id = $1", [planId, motifs]);
    }
    await provenance(c, planId, "execution.echouee", acteur, { executionId, details: { erreur: message.slice(0, 500), ...(motifs.length ? { motifs } : {}) } });
    await journaliser(c, acteur, "acquisition.execution", executionId, "echec", { plan: planId, ...(motifs.length ? { motifs } : {}) });
    return "echouee" as const;
  });
}

/**
 * Traite une exécution de la file ; renvoie « aucune » s'il n'y en a plus. La prise est une transaction courte (bail) ;
 * l'adaptateur travaille hors transaction ; la fin est consignée dans une transaction qui relit le plan sous verrou (un
 * plan annulé pendant l'exécution n'est pas marqué terminé).
 */
export async function traiterUneExecution(c: PoolClient, o: OptionsTravailleur): Promise<IssueExecution> {
  const bailMs = o.bailMs ?? BAIL_DEFAUT_MS;
  const jeton = randomUUID();
  const prise = await enTransaction(c, async () => {
    const [e] = (await c.query<{ id: string; plan_id: string; tentative: number; lance_par: string | null }>(SQL_PRENDRE_EXECUTION)).rows;
    if (!e) return null;
    await c.query(
      "UPDATE geodata_acquisitions_executions SET etat = 'en-cours', demarre_le = coalesce(demarre_le, now()), bail_expire_le = now() + make_interval(secs => $2::float8 / 1000), bail_jeton = $3 WHERE id = $1",
      [e.id, bailMs, jeton],
    );
    return e;
  });
  if (!prise) return "aucune";
  o.surPrise?.({ id: prise.id, jeton });
  // Bail renouvelé tant que cette instance travaille, sur une connexion distincte (hors des transactions de l'adaptateur).
  const renouveler = o.renouvellement;
  const minuterie = renouveler ? setInterval(() => {
    void renouveler.query(
      `UPDATE geodata_acquisitions_executions SET bail_expire_le = now() + make_interval(secs => $3::float8 / 1000) WHERE id = $1 AND etat = 'en-cours' AND bail_jeton = $2`,
      [prise.id, jeton, bailMs],
    ).catch(() => undefined);
  }, Math.max(1000, Math.floor(bailMs / 3))) : null;
  try {
    return await traiterPrise(c, o, prise, jeton);
  } finally {
    if (minuterie) clearInterval(minuterie);
    o.surPrise?.(null);
  }
}

async function traiterPrise(c: PoolClient, o: OptionsTravailleur, prise: { id: string; plan_id: string; tentative: number; lance_par: string | null }, jeton: string): Promise<IssueExecution> {
  const acteur = prise.lance_par;
  const [plan] = (await c.query<LignePlan>(SQL_PLAN, [prise.plan_id])).rows;
  if (!plan || plan.etat !== "en-cours") {
    const maj = await c.query(`UPDATE geodata_acquisitions_executions SET etat = 'annulee', termine_le = now(), bail_expire_le = NULL, erreur = 'Plan qui n''est plus en cours : rien n''est exécuté.' WHERE id = $1 AND etat = 'en-cours' AND bail_jeton = $2`, [prise.id, jeton]);
    return maj.rowCount ? "annulee" : "supplantee";
  }
  // Porte réévaluée côté serveur : une activation révoquée, une fiche modifiée ou un droit retiré arrête tout.
  const verdict = await evaluerEnBase(c, demandeDe(plan), o.resoudre, plan.espace_fournisseur_id ? { id: plan.espace_fournisseur_id, exige: true } : undefined);
  if (!verdict.admissible) return echouer(c, prise.id, jeton, plan.id, acteur, `Conditions qui ne tiennent plus : ${verdict.motifs.join(", ")}.`, verdict.motifs);
  const fiche = o.resoudre({ type: plan.cible_type, fiche: plan.cible_fiche });
  const refus = (o.garde ?? gardePorteePrivee)(plan, fiche);
  if (refus) return echouer(c, prise.id, jeton, plan.id, acteur, refus, ["confidentialite"]);
  const adaptateur = o.adaptateurs.find((a) => a.type === plan.cible_type);
  if (!adaptateur) return echouer(c, prise.id, jeton, plan.id, acteur, `Aucun adaptateur « ${plan.cible_type} » dans ce travailleur.`, ["adaptateur"]);
  const [l] = acteur ? (await c.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [acteur])).rows : [];
  await provenance(c, plan.id, "execution.demarree", acteur, { executionId: prise.id, fiche: plan.cible_fiche, adresse: fiche.adresse, details: { tentative: prise.tentative, modalite: plan.modalite, versionRef: fiche.versionRef } });

  let r: ResultatAdaptateur;
  try {
    r = await adaptateur.executer({ client: c, plan, execution: { id: prise.id, tentative: prise.tentative, jeton }, fiche, lanceur: { id: acteur, courriel: l?.email ?? null } });
  } catch (e) {
    return echouer(c, prise.id, jeton, plan.id, acteur, (e as Error).message || String(e));
  }
  const depasse = budgetDepasse({ octets: Number(plan.budget_octets), requetes: plan.budget_requetes }, { octets: r.octets ?? 0, requetes: r.requetes ?? 0 });
  if (depasse) return echouer(c, prise.id, jeton, plan.id, acteur, depasse, ["budget"]);
  if (r.stockage !== stockagePour(plan.modalite)) return echouer(c, prise.id, jeton, plan.id, acteur, `Stockage « ${r.stockage} » différent de celui de la modalité : rien n'est consigné comme terminé.`);

  return enTransaction(c, async () => {
    const [p] = (await c.query<LignePlan>(SQL_PLAN_VERROU, [plan.id])).rows;
    const annule = p?.etat !== "en-cours";
    const maj = await c.query(
      `UPDATE geodata_acquisitions_executions SET etat = $3, termine_le = now(), bail_expire_le = NULL, stockage = $4, octets = $5, requetes = $6, empreinte = $7,
         ressource = $8, resultat = $9, erreur = CASE WHEN $3 = 'annulee' THEN 'Plan annulé pendant l''exécution : le résultat reste dans sa chaîne de revue.' ELSE NULL END
       WHERE id = $1 AND etat = 'en-cours' AND bail_jeton = $2`,
      [prise.id, jeton, annule ? "annulee" : "terminee", r.stockage, r.octets, r.requetes, r.empreinte, r.ressource, JSON.stringify(r.details)],
    );
    // Bail repris par une autre instance (processus jugé arrêté) : elle seule consigne l'issue.
    if (!maj.rowCount) return "supplantee" as const;
    if (!annule) await c.query("UPDATE geodata_acquisitions_plans SET etat = 'termine', maj_le = now() WHERE id = $1", [plan.id]);
    await provenance(c, plan.id, annule ? "execution.annulee" : "execution.terminee", acteur, {
      executionId: prise.id, fiche: plan.cible_fiche, adresse: fiche.adresse, empreinte: r.empreinte,
      details: { stockage: r.stockage, octets: r.octets, requetes: r.requetes, ressource: r.ressource, ...r.details },
    });
    await journaliser(c, acteur, "acquisition.execution", prise.id, "succes", { plan: plan.id, etat: annule ? "annulee" : "terminee", ressource: r.ressource, empreinte: r.empreinte });
    return annule ? "annulee" as const : "terminee" as const;
  });
}

// ——— Adaptateur terrain (TER-02 téléchargement / fenêtre, TER-09 distant) ———

export interface DependancesTerrain {
  readonly stockage: StockageTerrain;
  readonly quotaOctets: number;
  /** Durée de vie configurée du cache du service distant (s) ; null : aucune (un plan hybride échoue alors). */
  readonly ttlServiceSecondes: number | null;
  /** Le service distant en marche lit-il cette fiche sans rien copier ? Demandé au service lui-même ; injoignable : erreur. */
  readonly litSansCopie: (cle: string) => Promise<boolean>;
  readonly acquerir: (s: StockageTerrain, d: NonNullable<FicheResolue["declarationTerrain"]>, o: { maxOctets: number }) => Promise<{ empreinte: string; taille: number }>;
  readonly importer: (c: PoolClient, s: StockageTerrain, d: NonNullable<FicheResolue["declarationTerrain"]>, o: { deposePar: string | null; quotaOctets: number }) => Promise<{ versionId: string; etat: string; empreinte: string; deja: boolean }>;
  readonly dejaImporte: (c: PoolClient, d: NonNullable<FicheResolue["declarationTerrain"]>) => Promise<{ versionId: string; etat: string; empreinte: string } | null>;
  readonly importerDistant: (c: PoolClient, d: NonNullable<FicheResolue["declarationTerrain"]>, o: { deposePar: string | null }) => Promise<{ versionId: string; etat: string; empreinte: string; deja: boolean }>;
}

export function adaptateurTerrain(dep: DependancesTerrain): Adaptateur {
  return {
    type: "terrain",
    async executer({ client, plan, fiche, lanceur }) {
      const d = fiche.declarationTerrain;
      if (!d) throw new ExecutionRefusee("Fiche de terrain introuvable ou invalide : rien n'est acquis.");
      const a = d.acquisition;
      if (plan.modalite === "hybride") {
        if (a.methode !== "distant") throw new ExecutionRefusee("Modalité hybride : fiche distante attendue.");
        const ttlPlan = plan.duree_cache_s ?? 0;
        if (dep.ttlServiceSecondes === null) throw new ExecutionRefusee("Le service distant n'applique aucune durée de vie de cache (GEODATA_TERRAIN_DISTANT_TTL_S) : plan hybride non exécuté.");
        if (dep.ttlServiceSecondes > ttlPlan) throw new ExecutionRefusee(`Durée de vie du cache du service (${dep.ttlServiceSecondes} s) supérieure à celle du plan (${ttlPlan} s) : plan hybride non exécuté.`);
        // En-tête lu à la source (budget du service distant) ; aucune grille téléchargée : la lecture se fait à la demande.
        const v = await dep.importerDistant(client, d, { deposePar: lanceur.id });
        return {
          stockage: "cache-borne", empreinte: v.empreinte, octets: null, requetes: null, ressource: v.versionId,
          details: { versionTerrain: v.versionId, etatVersion: v.etat, deja: v.deja, dureeCachePlanSecondes: ttlPlan, dureeCacheServiceSecondes: dep.ttlServiceSecondes, mesure: "en-tête seulement, compté par le budget du service distant" },
        };
      }
      if (plan.modalite === "distant") {
        if (a.methode !== "distant") throw new ExecutionRefusee("Modalité distante : fiche distante attendue.");
        // Un réglage supposé ne suffit pas : le service dit lui-même ce qu'il applique, sinon rien n'est exécuté.
        if (!(await dep.litSansCopie(d.cle))) throw new ExecutionRefusee(`Le service distant ne lit pas « ${d.cle} » sans copie : plan distant non exécuté.`);
        const v = await dep.importerDistant(client, d, { deposePar: lanceur.id });
        return {
          stockage: "aucune-copie", empreinte: v.empreinte, octets: null, requetes: null, ressource: v.versionId,
          details: { versionTerrain: v.versionId, etatVersion: v.etat, deja: v.deja, mesure: "en-tête seulement, compté par le budget du service distant" },
        };
      }
      if (plan.modalite !== "permanent" || (a.methode !== "telechargement" && a.methode !== "fenetre")) throw new ExecutionRefusee("Modalité permanente : fiche de téléchargement ou de fenêtre attendue.");
      // Reprise : un original déjà importé (même empreinte que la fiche) n'est ni retéléchargé ni réimporté.
      const deja = await dep.dejaImporte(client, d);
      if (deja) return { stockage: "versions-publiees", empreinte: deja.empreinte, octets: 0, requetes: 0, ressource: deja.versionId, details: { versionTerrain: deja.versionId, etatVersion: deja.etat, deja: true } };
      if (plan.budget_requetes < 1) throw new ExecutionRefusee("Budget de requêtes nul : rien n'est téléchargé.");
      const cible = dep.stockage.cheminDepot(d.fichier.nom);
      await rm(`${cible}.part`, { force: true });
      let recu: { empreinte: string; taille: number } | null = null;
      if (existsSync(cible)) {
        // Fichier déjà déposé par une tentative interrompue : gardé seulement s'il porte l'empreinte de la fiche.
        const f = await empreinteFichier(cible);
        if (a.empreinte && f.empreinte === a.empreinte) recu = f;
        else await rm(cible, { force: true });
      }
      const telecharge = recu === null;
      if (!recu) recu = await dep.acquerir(dep.stockage, d, { maxOctets: Number(plan.budget_octets) });
      const v = await dep.importer(client, dep.stockage, d, { deposePar: lanceur.id, quotaOctets: dep.quotaOctets });
      return {
        stockage: "versions-publiees", empreinte: recu.empreinte, octets: telecharge ? recu.taille : 0,
        // Téléchargement : une requête ; fenêtre COG : plages lues par geotiff, non comptées (déclaré).
        requetes: !telecharge ? 0 : a.methode === "telechargement" ? 1 : null,
        ressource: v.versionId,
        details: { versionTerrain: v.versionId, etatVersion: v.etat, deja: v.deja, methode: a.methode, ...(a.methode === "fenetre" && telecharge ? { mesure: "plages de la fenêtre non comptées" } : {}) },
      };
    },
  };
}

// ——— Adaptateur « fiche qualifiée » : délégation à la chaîne d'import existante ———

export type LancerChaine = (fiche: string, preparateur: string) => Promise<{ code: number | null; sortie: string; erreurs: string }>;

/** Chaîne d'import livrée à côté du bundle (`dist/geodata-reference.js`), lancée comme l'import automatique. */
export const lancerChaineImport = (script = fileURLToPath(new URL("./geodata-reference.js", import.meta.url))): LancerChaine => (fiche, preparateur) =>
  new Promise((resoudre, rejeter) => {
    if (!existsSync(script)) { rejeter(new ExecutionRefusee("Chaîne d'import absente de cette construction (geodata-reference.js).")); return; }
    let sortie = "", erreurs = "";
    const enfant = spawn(process.execPath, [script, "--fiche", fiche, "--preparateur", preparateur], { stdio: ["ignore", "pipe", "pipe"] });
    enfant.stdout.on("data", (b: Buffer) => { sortie = (sortie + b.toString()).slice(-200_000); });
    enfant.stderr.on("data", (b: Buffer) => { erreurs = (erreurs + b.toString()).slice(-4000); });
    enfant.on("error", rejeter);
    enfant.on("close", (code) => resoudre({ code, sortie, erreurs }));
  });

/** Version préparée (ou déjà présente) lue dans la sortie de la chaîne d'import. */
export function versionDeLaSortie(sortie: string): { versionId: string; deja: boolean } | null {
  const p = sortie.match(/^Version préparée : (\S+) \(/m);
  if (p) return { versionId: p[1]!, deja: false };
  const d = sortie.match(/^Version déjà présente \(même source, empreinte identique\) : (\S+) \(/m);
  return d ? { versionId: d[1]!, deja: true } : null;
}

export interface ServiceConnecteurs {
  readonly transport: Transport;
  readonly resoudre: Resolveur;
  /** Prépare la version depuis les seules archives, de façon idempotente. */
  readonly preparer: (ctx: ContexteAdaptateur, chemins: readonly string[]) => Promise<string>;
}

async function executerConnecteur(ctx: ContexteAdaptateur, service: ServiceConnecteurs): Promise<ResultatAdaptateur> {
  const { client, fiche, execution, plan, lanceur } = ctx;
  const version = fiche.versionRef;
  const connecteur = fiche.connecteur;
  if (!version || !connecteur || !execution.jeton || plan.portee !== "commune" || !lanceur.courriel)
    throw new ExecutionRefusee("Connecteur sans mandat complet.");
  const verifier = async () => {
    const d = demandeDe(plan);
    const v = await evaluerEnBase(client, d, service.resoudre,
      plan.espace_fournisseur_id ? { id: plan.espace_fournisseur_id, exige: true } : undefined);
    const actuelle = service.resoudre(d.cible);
    if (!v.admissible || actuelle.versionRef !== version || gardePorteePrivee(plan, actuelle))
      throw new ExecutionRefusee("Conditions du connecteur modifiées.");
  };
  const [dernier] = (await client.query<{ details: Reprise }>(
    "SELECT details FROM geodata_acquisitions_provenance WHERE plan_id = $1 AND action = 'connecteur.reprise' ORDER BY id DESC LIMIT 1",
    [plan.id])).rows;
  const sauver = (etat: Reprise, archive?: Archive) => enTransaction(client, async () => {
    const [p] = (await client.query<LignePlan>(SQL_PLAN_VERROU, [plan.id])).rows;
    const bail = await client.query(
      "SELECT id FROM geodata_acquisitions_executions WHERE id = $1 AND plan_id = $2 AND bail_jeton = $3 AND etat = 'en-cours' AND bail_expire_le > now() FOR UPDATE",
      [execution.id, plan.id, execution.jeton]);
    if (p?.etat !== "en-cours" || !bail.rowCount) throw new ExecutionRefusee("Bail perdu ou plan annulé.");
    if (archive) {
      await client.query(
        `INSERT INTO geodata_fichiers (chemin, role, type_media, taille, empreinte, contenu)
         VALUES ($1, 'donnees', 'application/octet-stream', $2, $3, $4) ON CONFLICT (chemin) DO NOTHING`,
        [archive.chemin, archive.contenu.length, archive.empreinte, archive.contenu]);
      const present = await client.query(
        "SELECT chemin FROM geodata_fichiers WHERE chemin = $1 AND empreinte = $2 AND encode(sha256(contenu), 'hex') = $2 AND retire_le IS NULL",
        [archive.chemin, archive.empreinte]);
      if (!present.rowCount) throw new ExecutionRefusee("Archive indisponible ou altérée.");
    }
    await provenance(client, plan.id, "connecteur.reprise", lanceur.id, {
      executionId: execution.id, fiche: plan.cible_fiche, empreinte: archive?.empreinte ?? null, details: { ...etat },
    });
  });
  const etat = await acquerir(connecteur, version, demandeDe(plan).budget,
    { verifier, sauver, maintenant: Date.now, lire: service.transport }, dernier?.details);
  await verifier();
  await sauver(etat);
  const chemins = etat.archives.map(i => "acquisitions/" + connecteur.ressources[i < 0 ? -i - 1 : i]!.empreinte);
  const ressource = await service.preparer(ctx, chemins);
  return { stockage: "versions-publiees", empreinte: fiche.empreinteFiche, ressource,
    requetes: etat.requetes, octets: etat.reserve ? null : etat.octets,
    details: { protocole: connecteur.protocole, chemins, octetsMesures: etat.octets, reserve: etat.reserve } };
}

export function adaptateurFicheQualifiee(dep: { readonly lancer: LancerChaine; readonly service?: ServiceConnecteurs }): Adaptateur {
  return {
    type: "fiche-qualifiee",
    async executer(ctx) {
      const { plan, fiche, lanceur } = ctx;
      if (plan.modalite !== "permanent") throw new ExecutionRefusee("Fiche qualifiée : modalité permanente seulement.");
      if (fiche.methode === "connecteur") {
        if (!dep.service) throw new ExecutionRefusee("Aucun transport qualifié pour ce connecteur.");
        return executerConnecteur(ctx, dep.service);
      }
      if (fiche.methode !== "livree" || !fiche.fichiersLivres.length) throw new ExecutionRefusee("Fiche qualifiée sans fichier de données livré : la chaîne téléchargerait sans borne d'octets, rien n'est lancé.");
      if (!lanceur.courriel) throw new ExecutionRefusee("Compte du lanceur introuvable : la chaîne d'import exige un préparateur.");
      let octets = 0;
      for (const f of fiche.fichiersLivres) octets += (await stat(f)).size;
      if (octets > Number(plan.budget_octets)) throw new ExecutionRefusee(`Budget d'octets dépassé : ${octets} octets livrés pour ${plan.budget_octets} autorisés ; rien n'est lancé.`);
      const r = await dep.lancer(plan.cible_fiche, lanceur.courriel);
      const v = versionDeLaSortie(r.sortie);
      if (r.code !== 0 || !v) throw new ExecutionRefusee(`Chaîne d'import en échec (code ${r.code}) : ${r.erreurs.trim().split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 600) || "aucune version préparée"}.`);
      return {
        stockage: "versions-publiees", empreinte: null, octets, requetes: 0, ressource: v.versionId,
        details: { versionGeoData: v.versionId, deja: v.deja, publication: "geste du responsable de publication", fichiersLivres: fiche.fichiersLivres.length },
      };
    },
  };
}
