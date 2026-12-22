/**
 * ECO-L08b-3 (Studio 06) : autorité Portfolio de production pour la famille K5, lue dans `studio06_decisions_k5`.
 * Elle est montée sur la route Portfolio des projets par L08c (maquette visée).
 *
 * Le Parcours ne reçoit qu'une référence acceptée : une proposition approuvée par l'administrateur de Fadi (décision
 * de Roch du 21.12.2026), relue dans la transaction du dossier. Rien n'est recalculé (A19) : la publication figée est
 * relue, son empreinte revérifiée sur son contenu canonique, puis `memePublication` vérifie à la réception que le
 * contenu K5 désigne exactement cette publication. Aucun montant n'est transmis.
 *
 * Droits relus à chaque lecture : le demandeur et le lecteur courant doivent encore lire le projet. Dans une
 * transaction d'écriture, la décision est verrouillée (FOR SHARE) jusqu'à la fin de l'enregistrement Portfolio.
 */
import { sql } from "drizzle-orm";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import {
  lireEtudeEconomique, publierRapport,
  type ContenuK5, type DecisionK5, type DroitsReferencesContrat, type EtudeEconomique, type PublicationEconomique, type RapportEconomique, type ReferenceK5,
  type SourceEconomique,
} from "@parcours/domain-model";
import { empreinteSha256 } from "../routes/analyse-economique-publications.js";
import { USAGES_TRANSMISSION } from "./decision-transmission.js";
import { executeurDeTransaction } from "./executeur-transaction.js";
import { VERSION_CONSULTABLE, type Executeur } from "./geodata/acces.js";
import { refusTransmissionMesures } from "./studio05-mesures-recues.js";
import { accessAllows, loadProjectAccess } from "./owned-project.js";
import type { Tx } from "./step-rows.js";
import type { AutoritePortfolio, ContextePortfolio, IdentitePortfolio } from "./transmission-studio-parcours.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

type LigneDecision = {
  id: string; publication_id: string; projet_id: string; demandeur_id: string;
  etudes: ContenuK5["etudes"]; conclusions: ContenuK5["conclusions"]; etat: DecisionK5["etat"];
};
type LignePublication = { etude_id: string; empreinte: string; rapport: RapportEconomique; document: unknown; projet_id: string | null };

async function lignes<T>(tx: Tx, requete: ReturnType<typeof sql>): Promise<T[]> {
  return (await tx.execute(requete)).rows as T[];
}

async function enEcriture(tx: Tx): Promise<boolean> {
  const [l] = await lignes<{ lecture: string }>(tx, sql`SELECT current_setting('transaction_read_only') AS lecture`);
  return l?.lecture === "off";
}

/** Décision du dossier ; verrouillée en partage dans une transaction d'écriture (retrait concurrent sérialisé). */
async function decisionDuDossier(tx: Tx, c: ContextePortfolio, id: IdentitePortfolio): Promise<LigneDecision | null> {
  if (id.famille !== "k5" || !idValide(id.decision)) return null;
  const verrou = (await enEcriture(tx)) ? sql` FOR SHARE` : sql``;
  const [d] = await lignes<LigneDecision>(tx, sql`
    SELECT id, publication_id, projet_id, demandeur_id, etudes, conclusions, etat
      FROM studio06_decisions_k5 WHERE id = ${id.decision} AND projet_id = ${c.dossier}${verrou}`);
  return d ?? null;
}

/** Publication figée relue et revérifiée (empreinte du contenu canonique), sans recalcul. */
async function publicationFigee(tx: Tx, publication: string): Promise<{ id: string; publication: PublicationEconomique; projet: string | null; etude: EtudeEconomique } | null> {
  const [l] = await lignes<LignePublication>(tx, sql`
    SELECT p.etude_id, p.empreinte, p.rapport, v.document, e.projet_id
      FROM studio06_publications p
      JOIN studio06_etudes e ON e.id = p.etude_id
      JOIN studio06_etudes_versions v ON v.etude_id = p.etude_id AND v.revision = p.revision
     WHERE p.id = ${publication} AND NOT e.archivee`);
  if (!l) return null;
  const lu = lireEtudeEconomique(l.document);
  if (!lu.ok) return null;
  const fige = publierRapport(lu.etude, l.rapport, String(l.etude_id), l.empreinte, empreinteSha256);
  return fige.ok ? { id: publication, publication: fige.publication, projet: l.projet_id, etude: lu.etude } : null;
}

async function peutLire(tx: Tx, projet: string, compte: string): Promise<boolean> {
  const acces = await loadProjectAccess(projet, compte, tx);
  return acces !== null && accessAllows(acces, "read");
}

/**
 * Revue D #881 (concept §9) : les sources du rapport sont-elles encore utilisables par le demandeur (version publiée,
 * même empreinte, dans sa portée, consultable, usages de transmission permis : consultation et export) ? Lecture sans verrou propre, quel que
 * soit l'appelant : les GET Portfolio lisent en transaction READ ONLY (FOR SHARE y est interdit) ; POST /versions
 * l'appelle dans sa transaction d'écriture, après ses propres verrous (projet, accès, décision). Une source retirée ou refusée requalifie la remise : la référence n'est plus
 * servie et le Portfolio la signale « source indisponible ». Fragment SQL constant (`VERSION_CONSULTABLE`), le compte et
 * la version restent des paramètres liés.
 */
async function sourcesUtilisables(tx: Tx, compte: string, sources: readonly SourceEconomique[]): Promise<boolean> {
  for (const source of sources) {
    const [v] = await lignes<{ empreinte: string; droits: unknown; dans_portee: boolean; consultable: boolean }>(tx, sql`
      SELECT v.empreinte, v.droits, (v.espace_id IS NULL OR v.espace_id = e.id) AS dans_portee,
             ${sql.raw(VERSION_CONSULTABLE("v", "e.id"))} AS consultable
        FROM geodata_versions v
        LEFT JOIN geodata_espaces e ON e.proprietaire_id = ${compte} AND e.type = 'personnel'
       WHERE v.id = ${source.id}`);
    if (!v || !v.dans_portee || v.empreinte !== source.revision || !v.consultable) return false;
    const droits = lireDroits(v.droits);
    if (!USAGES_TRANSMISSION.every((usage) => verifierUsage(droits, usage).ok)) return false;
  }
  return true;
}

/**
 * Relectures K5 résolues d'avance (lireContenuK5 relit de façon synchrone) : chaque référence doit désigner la
 * publication figée de la décision, et son compte doit encore lire le projet.
 */
async function droitsDecision(tx: Tx, d: LigneDecision, lecteur: string): Promise<DroitsReferencesContrat<ReferenceK5>> {
  const p = await publicationFigee(tx, String(d.publication_id));
  const relire = (permis: boolean) => (r: ReferenceK5): ReferenceK5 | null => {
    const ref = "ref" in r ? r.ref : r.source;
    if (!permis || !p || p.projet !== d.projet_id || ref.projet !== d.projet_id || ref.etude !== p.publication.etude
      || ref.variante !== p.id || ref.revision !== String(p.publication.etudeRevision)) return null;
    if ("ref" in r) return r.empreinte === p.publication.empreinte ? structuredClone(r) : null;
    return p.publication.rapport.conclusion === r.texte && empreinteSha256(r.texte) === r.empreinte ? structuredClone(r) : null;
  };
  const sources = p !== null && (await sourcesUtilisables(tx, d.demandeur_id, p.publication.rapport.sources))
    // QA-29 : les mesures de Studio 05 citées par les scénarios publiés suivent la même règle.
    && await refusTransmissionMesures(executeurDeTransaction(tx) as Executeur, d.demandeur_id, p.etude, p.publication.rapport.scenarios.map((s) => s.id)) === null;
  const auteur = relire(sources && (await peutLire(tx, d.projet_id, d.demandeur_id)));
  const destinataire = relire(sources && (await peutLire(tx, d.projet_id, lecteur)));
  return { auteur, destinataire };
}

export const autoritePortfolioStudio06: AutoritePortfolio = {
  familles: ["k5"],
  async identifiants(tx, c) {
    // Toutes les décisions approuvées du dossier, sans plafond silencieux (ECO-L08b-4) : la dernière par publication. Le
    // serveur n'admet qu'une proposition vivante par publication ; le nombre est donc borné par celui des publications.
    const ids = await lignes<{ id: string }>(tx, sql`
      SELECT id FROM (
        SELECT DISTINCT ON (publication_id) id FROM studio06_decisions_k5
         WHERE projet_id = ${c.dossier} AND etat = 'approuvee' ORDER BY publication_id, id DESC
      ) d ORDER BY id DESC`);
    return ids.map((l) => ({ famille: "k5" as const, decision: String(l.id) }));
  },
  async decision(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    const decision: DecisionK5 = {
      id: String(d.id), etat: d.etat, dossier: d.projet_id, projetStudio: d.projet_id, etudes: d.etudes, conclusions: d.conclusions,
    };
    return { famille: "k5", origine: "studio06", decision };
  },
  async droits(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    return {
      famille: "k5", origine: "studio06", lecteur: c.utilisateur,
      contexte: { dossier: d.projet_id, projetStudio: d.projet_id }, droitsK5: await droitsDecision(tx, d, c.utilisateur),
    };
  },
  async source(tx, c, id) {
    const d = await decisionDuDossier(tx, c, id);
    if (!d) return null;
    const p = await publicationFigee(tx, String(d.publication_id));
    if (!p) return null;
    // Contenu tel qu'enregistré à la proposition : il est relu, jamais recomposé.
    const contenu = { decision: String(d.id), dossier: d.projet_id, projetStudio: d.projet_id, etudes: d.etudes, conclusions: d.conclusions };
    return { famille: "k5", origine: "studio06", publicationId: p.id, publication: p.publication, contenu };
  },
};
