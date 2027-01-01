/**
 * Cœur transactionnel des commandes de l'Atelier (cahier §5.4), partagé par la route `POST /commands` et par les
 * écritures internes au serveur (transmission de la parcelle) : idempotence par `requestId`, contrôle de la
 * révision de base, mêmes réducteurs que le navigateur, différentiel + journal + boîte de sortie +
 * `projects.model_revision + 1`, dans la transaction de l'appelant (verrou de ligne déjà pris).
 */
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { etapesLot, clesReservation, CONTRAT_COMMANDES, ErreurCommande, identifiantsCibles, type Commande, type Effets, type Enveloppe, type ModeleAtelier, type ResultatLot } from "@parcours/atelier-model";
import type { db } from "../db/client.js";
import { atelierCommands, atelierLocks, projects, users, type JournalKind } from "../db/schema.js";
import { EVENEMENT_COMMANDE_VALIDEE, enregistrerEvenement } from "./atelier-events.js";
import { chargerModele, creerModeleVide, persisterDifferentiel } from "./atelier-modele.js";
import { controlerRattachements } from "./atelier-refexterne.js";
import { emballerCommande, EntreeTropLourde } from "./journal-lourd.js";
import { parEtapes } from "./rendre-la-main.js";
import { revaliderSolidesExacts, TYPE_CREER_EXACT } from "./atelier-exact.js";
import { garderCommandes } from "./position-valeurs.js";
import { lockProject } from "./step-rows.js";
import { controlerCheminEcriture } from "./studio-journal.js";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Les moteurs restent distincts ; la séquence transactionnelle de validation est commune. */
export type CommandExecutionScope =
  | { kind: "atelier"; projectId: string }
  | { kind: "studio"; projectId: string; studyId: string; variantId: string };

export interface ScopedCommandHandler<Result> {
  /** Droits actuels et verrous avant toute réponse de rejeu ou écriture. */
  prepare(tx: Tx, scope: CommandExecutionScope): Promise<void>;
  replay(tx: Tx, scope: CommandExecutionScope): Promise<Result | undefined>;
  /**
   * Chemin d'écriture unique (MIG-COEX-06) : refuse, après la recherche de rejeu et avant toute écriture, un lot de la
   * chaîne qui n'a pas l'autorité d'écriture du projet (`studio-journal.ts`, `controlerCheminEcriture`). Un rejeu d'une
   * demande déjà confirmée reste rendu (aucune écriture).
   */
  cheminEcriture?(tx: Tx, scope: CommandExecutionScope): Promise<void>;
  /** Base/version, réducteur natif, journal et avance du head dans la même transaction. */
  execute(tx: Tx, scope: CommandExecutionScope): Promise<Result>;
}

/** R9 : point d'orchestration partagé ; aucun validateur Studio parallèle. */
export async function orchestrerCommandesDansTransaction<Result>(tx: Tx, scope: CommandExecutionScope, handler: ScopedCommandHandler<Result>): Promise<Result> {
  const capturedScope = Object.freeze({ ...scope });
  await handler.prepare(tx, capturedScope);
  const replayed = await handler.replay(tx, capturedScope);
  if (replayed !== undefined) return replayed;
  await handler.cheminEcriture?.(tx, capturedScope);
  return handler.execute(tx, capturedScope);
}

/** Objets touchés par les entrées du journal postérieures à `baseRevision` qui recoupent les cibles du lot. */
export async function conflitsDepuis(tx: Tx, projectId: string, baseRevision: number, cibles: string[], etat: ModeleAtelier) {
  const entrees = await tx.select({ effets: atelierCommands.effets, label: atelierCommands.label, resultRevision: atelierCommands.resultRevision, authorId: atelierCommands.authorId }).from(atelierCommands).where(and(eq(atelierCommands.projectId, projectId), gt(atelierCommands.resultRevision, baseRevision)));
  const conflits: { objetId: string; motif: string; revision: number; etatServeur: unknown }[] = [];
  for (const e of entrees) {
    const ef = e.effets as Partial<Effets>;
    const touches = new Set([...(ef.crees ?? []), ...(ef.modifies ?? []), ...(ef.supprimes ?? [])]);
    for (const id of cibles) if (touches.has(id)) conflits.push({ objetId: id, motif: `modifié par « ${e.label || "lot"} » (révision ${e.resultRevision})`, revision: e.resultRevision, etatServeur: etat.objets[id] ?? null });
  }
  return conflits;
}

export interface ResultatValidation {
  reponse: Record<string, unknown>;
  status: number;
  revision: number;
  journalId?: string;
}

/**
 * Cœur transactionnel : rejoue une requête déjà validée (idempotence), vérifie la révision de base, applique
 * les commandes, persiste le différentiel, journalise, enregistre l'événement, avance la révision.
 */
export class EchecLot extends Error {
  constructor(public readonly resultat: ResultatValidation) {
    super("lot refusé");
  }
}

/** Lot appliqué en mémoire avant de prendre le verrou, sur la révision de son enveloppe (`preparerLots`). */
export interface LotPret {
  readonly enveloppe: Enveloppe;
  readonly avant: ModeleAtelier;
  readonly resultat: ResultatLot;
}

/** Le projet a changé depuis la préparation des lots : ils sont à refaire sur sa révision courante. */
export class RevisionDepassee extends EchecLot {}

/** Valide un lot dans la transaction de l'appelant, qui a déjà verrouillé la ligne du projet. */
export async function validerDansTransaction(tx: Tx, projectId: string, auteurId: string, enveloppe: Enveloppe, kind: JournalKind, inverseOf: string | null, label: string, pret?: LotPret): Promise<ResultatValidation> {
  return orchestrerCommandesDansTransaction<ResultatValidation>(tx, { kind: "atelier", projectId }, {
    prepare: async (transaction) => { await lockProject(transaction, projectId); },
    replay: async (transaction) => {
      const deja = (await transaction.select({ id: atelierCommands.id, reponse: atelierCommands.reponse, resultRevision: atelierCommands.resultRevision }).from(atelierCommands).where(and(eq(atelierCommands.projectId, projectId), eq(atelierCommands.requestId, enveloppe.requestId))).limit(1))[0];
      return deja ? { reponse: { ...deja.reponse, rejouee: true }, status: 200, revision: deja.resultRevision, journalId: deja.id } : undefined;
    },
    cheminEcriture: async (transaction, scope) => {
      const refus = await controlerCheminEcriture(transaction, scope);
      if (refus) throw new EchecLot({ status: 409, revision: -1, reponse: { erreur: "chemin_ecriture", ...refus } });
    },
    execute: (transaction) => appliquerAtelierDansTransaction(transaction, projectId, auteurId, enveloppe, kind, inverseOf, label, pret),
  });
}

/** Commandes et inverse tels qu'ils se rangent au journal. */
async function entreeJournal(commandes: readonly Commande[], inverse: Commande, revision: number): Promise<{ commandes: Commande[]; inverse: Commande }> {
  try {
    const rangees: Commande[] = [];
    for (const c of commandes) rangees.push(await emballerCommande(c));
    return { commandes: rangees, inverse: await emballerCommande(inverse) };
  } catch (err) {
    if (!(err instanceof EntreeTropLourde)) throw err;
    throw new EchecLot({ status: 400, revision, reponse: { erreur: "trop-lourd", message: err.message, details: [{ chemin: "commands", message: err.message }] } });
  }
}

/** Refus d'une commande par son réducteur, dans la forme de la réponse. */
const echecCommande = (err: ErreurCommande, baseRevision: number, revisionCourante: number) => new EchecLot({
  status: err.code === "precondition" ? 409 : 400,
  revision: revisionCourante,
  reponse: err.code === "precondition" ? { erreur: "conflit", motif: "precondition", baseRevision, revisionCourante, conflits: [{ chemin: err.chemin, motif: err.message }] } : { erreur: "invalide", details: [{ chemin: err.chemin, message: err.message }] },
});

/** Seul un compte qui modifie le projet écrit dans l'Atelier : il a toujours l'export au moment de l'écriture. */
const AVEC_EXPORT = { role: "editeur", canExport: true } as const;

/** Handler Atelier historique : réducteurs, journal, outbox et réponses conservés. */
async function appliquerAtelierDansTransaction(tx: Tx, projectId: string, auteurId: string, enveloppe: Enveloppe, kind: JournalKind, inverseOf: string | null, label: string, pret?: LotPret): Promise<ResultatValidation> {
  const courant = (await tx.select({ modelRevision: projects.modelRevision }).from(projects).where(eq(projects.id, projectId)).limit(1))[0]!;
  // Un lot préparé vaut pour sa révision seulement : une écriture survenue depuis le rend caduc.
  if (pret && enveloppe.baseRevision !== courant.modelRevision) throw new RevisionDepassee({ reponse: { erreur: "conflit", motif: "revision", baseRevision: enveloppe.baseRevision, revisionCourante: courant.modelRevision, conflits: [], message: "Ce projet est modifié en ce moment par une autre écriture. Rien n'a été posé : relancez l'import dans un instant." }, status: 409, revision: courant.modelRevision });
  const charge = pret ? { etat: pret.avant } : (await chargerModele(tx, projectId)) ?? (await creerModeleVide(tx, projectId, `fadi-${projectId}`));
  if (enveloppe.baseRevision !== courant.modelRevision) {
    const conflits = await conflitsDepuis(tx, projectId, enveloppe.baseRevision, identifiantsCibles(enveloppe), charge.etat);
    throw new EchecLot({ reponse: { erreur: "conflit", motif: "revision", baseRevision: enveloppe.baseRevision, revisionCourante: courant.modelRevision, conflits }, status: 409, revision: courant.modelRevision });
  }
  // Références externes (DA-05-11) : droits sur la source, publication épinglée, absence de cycle.
  if (enveloppe.commands.some((c) => c.type === "refexterne.rattacher")) {
    const refus = await controlerRattachements(tx, projectId, auteurId, enveloppe.commands);
    if (refus) throw new EchecLot({ ...refus, revision: courant.modelRevision });
  }
  // Solides exacts (P2-1) : le serveur recalcule chaque opération avec le même noyau et écrit ses propres résultats.
  if (enveloppe.commands.some((c) => c.type === TYPE_CREER_EXACT)) {
    const refus = await revaliderSolidesExacts(enveloppe.commands);
    if (refus) throw new EchecLot({ status: refus.status, revision: courant.modelRevision, reponse: { ...refus.reponse, baseRevision: enveloppe.baseRevision, revisionCourante: courant.modelRevision } });
  }
  // Écran resté ouvert depuis que le droit d'export a été rendu : un texte encore masqué ne remplace pas la valeur rangée.
  // Un lot préparé vient du serveur, jamais d'un écran : ses commandes restent celles que son résultat applique.
  if (kind === "commande" && !pret) enveloppe = { ...enveloppe, commands: await garderCommandes(projectId, auteurId, AVEC_EXPORT, enveloppe.commands, charge.etat, "atelier-commands.ts", "modele") };
  let resultat = pret?.resultat;
  try {
    resultat ??= await parEtapes(etapesLot(charge.etat, enveloppe));
  } catch (err) {
    if (err instanceof ErreurCommande) throw echecCommande(err, enveloppe.baseRevision, courant.modelRevision);
    throw err;
  }
  // Verrous logiques fins (lot 7) : un objet ou un niveau réservé par un autre compte refuse le lot entier (423).
  const touches = [...resultat.effets.crees, ...resultat.effets.modifies, ...resultat.effets.supprimes];
  if (touches.length) {
    // Objet, niveau et zones qui le contiennent, avant et après (D-143).
    const cles = new Set(clesReservation(charge.etat, resultat.etat, touches));
    const tenus = await tx
      .select({ cle: atelierLocks.cle, motif: atelierLocks.motif, expiresAt: atelierLocks.expiresAt, authorId: atelierLocks.authorId, email: users.email })
      .from(atelierLocks)
      .innerJoin(users, eq(users.id, atelierLocks.authorId))
      .where(and(eq(atelierLocks.projectId, projectId), gt(atelierLocks.expiresAt, new Date()), ne(atelierLocks.authorId, auteurId), inArray(atelierLocks.cle, [...cles])));
    if (tenus.length) {
      throw new EchecLot({
        status: 423,
        revision: courant.modelRevision,
        reponse: { erreur: "verrou", message: `Verrouillé par ${tenus[0]!.email} jusqu'à ${tenus[0]!.expiresAt.toISOString()}${tenus[0]!.motif ? ` (${tenus[0]!.motif})` : ""}.`, verrous: tenus.map((t) => ({ cle: t.cle, motif: t.motif, auteur: t.email, expiresAt: t.expiresAt.toISOString() })) },
      });
    }
  }
  const revision = courant.modelRevision + 1;
  // L'entrée du journal d'abord : trop lourde, elle se refuse avant d'écrire quoi que ce soit.
  const { commandes, inverse } = await entreeJournal(enveloppe.commands, resultat.inverse, courant.modelRevision);
  await persisterDifferentiel(tx, projectId, charge.etat, resultat.etat, revision);
  await tx.update(projects).set({ modelRevision: revision, updatedAt: new Date() }).where(eq(projects.id, projectId));
  const journalId = randomUUID();
  const reponse = {
    revision,
    journalId,
    applique: enveloppe.commands.map((c, i) => ({ type: c.type, objetIds: [...(resultat.parCommande[i]?.crees ?? []), ...(resultat.parCommande[i]?.modifies ?? []), ...(resultat.parCommande[i]?.supprimes ?? [])] })),
    effets: resultat.effets,
    problemes: resultat.effets.problemes,
    referencesAReparer: resultat.effets.referencesAReparer,
  };
  await tx.insert(atelierCommands).values({
    id: journalId,
    projectId: projectId,
    requestId: enveloppe.requestId,
    kind,
    contract: enveloppe.contract,
    label: label || enveloppe.label,
    baseRevision: enveloppe.baseRevision,
    resultRevision: revision,
    commands: commandes,
    inverse: inverse as unknown as Record<string, unknown>,
    effets: resultat.effets as unknown as Record<string, unknown>,
    reponse,
    inverseOf,
    authorId: auteurId,
    createdAt: new Date(),
  });
  await enregistrerEvenement(tx, projectId, EVENEMENT_COMMANDE_VALIDEE, {
    projectId: projectId,
    revision,
    journalId,
    kind,
    objetIds: [...resultat.effets.crees, ...resultat.effets.modifies, ...resultat.effets.supprimes],
    types: enveloppe.commands.map((c) => c.type),
    auteurId,
  });
  return { reponse, status: 200, revision, journalId };
}

/**
 * Écriture interne au serveur (transmission de la parcelle…) : le lot est appliqué sur la révision courante, dans
 * la transaction de l'appelant. Un refus lève `EchecLot` (la transaction de l'appelant est annulée).
 */
export async function appliquerCommandesInternes(tx: Tx, projectId: string, auteurId: string, commandes: Commande[], label: string): Promise<ResultatValidation> {
  const courant = (await tx.select({ modelRevision: projects.modelRevision }).from(projects).where(eq(projects.id, projectId)).limit(1))[0];
  if (!courant) throw new Error(`projet introuvable : ${projectId}`);
  const enveloppe = enveloppeInterne(courant.modelRevision, commandes, label);
  const r = await validerDansTransaction(tx, projectId, auteurId, enveloppe, "commande", null, label);
  if (r.status !== 200) throw new EchecLot(r);
  return r;
}

const enveloppeInterne = (baseRevision: number, commandes: Commande[], label: string): Enveloppe => ({ requestId: `serveur-${randomUUID()}`, baseRevision, contract: CONTRAT_COMMANDES, label, commands: commandes });

/**
 * Applique des lots en mémoire, l'un après l'autre, **sans verrou ni connexion** : le calcul d'un gros import peut durer
 * sans retenir le projet. `ecrireLotsPrets` les enregistre ensuite, à condition que la révision n'ait pas bougé.
 * `verifier` est appelé quand la main est rendue ; s'il lève, rien n'a été écrit.
 */
export async function preparerLots(etat: ModeleAtelier, revision: number, lots: readonly { readonly commands: Commande[]; readonly label: string }[], verifier?: () => void): Promise<LotPret[]> {
  const prets: LotPret[] = [];
  let avant = etat;
  for (const [i, l] of lots.entries()) {
    const enveloppe = enveloppeInterne(revision + i, l.commands, l.label);
    try {
      const resultat = await parEtapes(etapesLot(avant, enveloppe), undefined, verifier);
      prets.push({ enveloppe, avant, resultat });
      avant = resultat.etat;
    } catch (err) {
      if (err instanceof ErreurCommande) throw echecCommande(err, revision + i, revision + i);
      throw err;
    }
  }
  return prets;
}

/** Enregistre des lots préparés, dans la transaction de l'appelant (verrou du projet pris) : tous, ou aucun. */
export async function ecrireLotsPrets(tx: Tx, projectId: string, auteurId: string, prets: readonly LotPret[]): Promise<ResultatValidation | null> {
  await creerModeleVide(tx, projectId, `fadi-${projectId}`);
  let dernier: ResultatValidation | null = null;
  for (const p of prets) dernier = await validerDansTransaction(tx, projectId, auteurId, p.enveloppe, "commande", null, p.enveloppe.label, p);
  return dernier;
}
