/**
 * ASP-L14d (Studio 05) : autorité Portfolio de production pour les remises K5 de Studio 05, lues dans
 * `studio05_decisions_k5`. Elle est montée sur la route Portfolio composée avec l'autorité de Studio 06
 * (`composerAutoritesPortfolio`, ASP-L14e), depuis l'intégration des deux piles.
 *
 * Le Parcours ne reçoit qu'une référence acceptée : une proposition approuvée par l'administrateur de Fadi (décision
 * de Roch du 21.12.2026), relue dans la transaction du dossier. Rien n'est recalculé : la publication figée est relue,
 * son empreinte revérifiée sur son contenu canonique, puis `memePublicationSite` vérifie à la réception que le contenu
 * K5 désigne exactement cette publication. Les identifiants de décision sont préfixés (`s05-<id>`).
 *
 * Droits relus à chaque lecture : le demandeur et le lecteur courant doivent encore lire le projet, et les sources de
 * la publication doivent encore être autorisées à l'export pour son auteur (QA-28). Dans une transaction d'écriture,
 * la décision est verrouillée (FOR SHARE) jusqu'à la fin de l'enregistrement Portfolio.
 */
import { sql } from "drizzle-orm";
import { decisionK5Studio05, idDecisionK5Studio05, type DecisionK5 } from "@parcours/domain-model";
import { executeurDeTransaction } from "./executeur-transaction.js";
import { accessAllows, loadProjectAccess } from "./owned-project.js";
import type { Tx } from "./step-rows.js";
import type { AutoritePortfolio, ContextePortfolio, IdentitePortfolio } from "./transmission-studio-parcours.js";
import {
  contenuK5De, decisionK5De, droitsK5Studio05, formeMontree05, lirePublication05, type LigneDecision05,
} from "../routes/analyse-sites-publications.js";

async function enEcriture(tx: Tx): Promise<boolean> {
  const r = await tx.execute(sql`SELECT current_setting('transaction_read_only') AS lecture`);
  return (r.rows[0] as { lecture?: string } | undefined)?.lecture === "off";
}

/** Décision du dossier ; verrouillée en partage dans une transaction d'écriture (retrait concurrent sérialisé). */
async function decisionDuDossier(tx: Tx, c: ContextePortfolio, id: IdentitePortfolio): Promise<LigneDecision05 | null> {
  const numero = id.famille === "k5" ? idDecisionK5Studio05(id.decision) : null;
  if (numero === null) return null;
  const verrou = (await enEcriture(tx)) ? sql` FOR SHARE` : sql``;
  const r = await tx.execute(sql`
    SELECT id, publication_id, projet_id, demandeur_id, etudes, conclusions, etat, decide_par, decide_le, motif, cree_le
      FROM studio05_decisions_k5 WHERE id = ${numero} AND projet_id = ${c.dossier}${verrou}`);
  return (r.rows[0] as LigneDecision05 | undefined) ?? null;
}

async function peutLire(tx: Tx, projet: string, compte: string): Promise<boolean> {
  const acces = await loadProjectAccess(projet, compte, tx);
  return acces !== null && accessAllows(acces, "read");
}

export const autoritePortfolioStudio05: AutoritePortfolio = {
  familles: ["k5"],
  async identifiants(tx, c) {
    // Toutes les décisions approuvées du dossier, sans plafond : la base n'admet qu'une proposition vivante par
    // publication, le nombre est donc borné par celui des publications.
    const r = await tx.execute(sql`
      SELECT id FROM studio05_decisions_k5 WHERE projet_id = ${c.dossier} AND etat = 'approuvee' ORDER BY id DESC`);
    return (r.rows as { id: string }[]).map((l) => ({ famille: "k5" as const, decision: decisionK5Studio05(String(l.id)) }));
  },
  async decision(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    const decision: DecisionK5 = decisionK5De(d);
    return { famille: "k5", origine: "studio05", decision };
  },
  async droits(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    return {
      famille: "k5", origine: "studio05", lecteur: c.utilisateur,
      contexte: { dossier: d.projet_id, projetStudio: d.projet_id },
      droitsK5: await droitsK5Studio05(d, c.utilisateur, executeurDeTransaction(tx), (compte) => peutLire(tx, d.projet_id, compte)),
    };
  },
  async source(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    const lu = await lirePublication05(String(d.publication_id), executeurDeTransaction(tx));
    if (!lu || lu.publication.projet !== d.projet_id) return null;
    // Nom et surface de la zone d'étude, et sa forme (E90) : lus seulement par un compte qui peut exporter ce projet.
    const acces = await loadProjectAccess(d.projet_id, c.utilisateur, tx);
    const exporte = acces !== null && accessAllows(acces, "export");
    const forme = exporte && lu.publication.rapport.zoneEtude ? await formeMontree05(String(d.publication_id), executeurDeTransaction(tx)) : null;
    // Contenu tel qu'enregistré à la proposition : il est relu, jamais recomposé.
    return { famille: "k5", origine: "studio05", publicationId: String(d.publication_id), publication: lu.publication, contenu: contenuK5De(d),
      auteur: String(lu.ligne.auteur_id), exporte, ...(forme ? { forme } : {}) };
  },
};
