/**
 * ECO-L08b-2 (Studio 06) : transmission d'une publication figée au Parcours par le contrat K5 (migration 0114).
 *
 * Décisions de Roch (21.12.2026) : chaque projet a sa propre étude économique ; l'autorité de décision K5 est, pour le
 * moment, l'administrateur de Fadi (rôle de plateforme « admin » existant, double authentification exigée par
 * `requirePlatformRole`). Aucun rôle nouveau n'est créé.
 *
 * Compte propriétaire de l'étude (droits du projet relus à chaque geste) :
 *   POST /studio06/api/etudes/:id/publications/:pid/transmissions          { requestId, conclusion } → 201 { id, etat }
 *   GET  /studio06/api/etudes/:id/publications/:pid/transmissions          → { transmissions }
 *   GET  /studio06/api/etudes/:id/publications/:pid/transmissions/:did/k5  → { contenu } relu par `lireContenuK5`
 * Administrateur :
 *   GET  /studio06/api/decisions?etat=non-validee&avant=<id>               → { decisions, suite }
 *   GET  /studio06/api/decisions/:did                                      → décision et publication à examiner
 *   POST /studio06/api/decisions/:did                                      { etat: approuvee | retiree, motif } (motif exigé pour « retiree »)
 *
 * ECO-L08b-4 (relecture serveur) :
 * - proposer une transmission demande le droit de diffusion du projet (`publish`), relu dans la transaction ; une seule
 *   proposition vivante (non validée ou approuvée) par publication ;
 * - règle des quatre yeux : l'administrateur qui a lui-même proposé la transmission ne la tranche pas (422) ;
 * - le détail administrateur ne montre que les références et les empreintes ; le rapport (montants compris) n'est
 *   servi qu'à un administrateur qui a lui-même accès au projet (règle D-2 / UM-4 : le rôle plateforme seul ne donne
 *   jamais accès à un projet) ;
 * - la liste administrateur est paginée (`avant`), et une étude archivée est signalée comme telle.
 *
 * Le contenu K5 (références et empreintes de l'étude et de sa conclusion, aucun montant) est composé par le modèle
 * (`contenuK5Depuis`) : une étude autonome est refusée. Il n'est servi comme contenu K5 que relu par `lireContenuK5`
 * sous une décision approuvée ; une proposition non validée ou retirée est refusée avec le code du contrat. Le
 * raccordement au Portfolio du Parcours est fait par `lib/autorite-portfolio-studio06.ts` (ECO-L08b-3, montée par L08c).
 */
import { Router } from "express";
import { z } from "zod";
import {
  contenuK5Depuis, lireContenuK5, publierRapport,
  type ContenuK5, type DecisionK5, type DroitsReferencesContrat, type EtudeEconomique, type RapportEconomique, type ReferenceK5,
  lireEtudeEconomique,
} from "@parcours/domain-model";
import { sanitizeAuditMetadata } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { lireDecisionTransmission } from "../lib/decision-transmission.js";
import { requirePlatformRole } from "../lib/platform-access.js";
import { refusTransmissionMesures } from "../lib/studio05-mesures-recues.js";
import { sourcesNonTransmissibles, type SourceEtudeLue } from "../lib/studio06-sources.js";
import { identiteDeProjet, identitesDeProjets, publicationPour } from "../lib/position-projet.js";
import { requireAuth } from "../middleware/require-auth.js";
import { projetPermis } from "./analyse-economique-etudes.js";
import { empreinteSha256, etudeDuCompte } from "./analyse-economique-publications.js";

const MESSAGE_SOURCE_INDISPONIBLE = "Une source de la publication n’est plus disponible.";
/** Refus à l'auteur seul : une couche hors de sa portée n'a pas de titre lu, la phrase générale suffit alors. */
const messageSourcesRefusees = (sources: readonly { titre: string | null; usage: string | null }[]) => {
  const titres = sources.flatMap((s) => (s.usage === "export" && s.titre ? [`« ${s.titre} »`] : []));
  return titres.length ? `Export non autorisé pour ${titres.join(", ")} : le rapport ne peut pas être transmis.` : MESSAGE_SOURCE_INDISPONIBLE;
};

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);
const sansCache = (_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

async function tracer(ex: Executeur, acteur: string, action: string, cible: string, metadata: Record<string, unknown>): Promise<void> {
  await ex.query(
    "INSERT INTO admin.audit_log (actor_id, action, target_type, target_id, metadata) VALUES ($1, $2, 'studio06_etude', $3, $4::jsonb)",
    [acteur, action, cible, JSON.stringify(sanitizeAuditMetadata(metadata))],
  );
}

type LignePublication = { etude_id: string; revision: number; empreinte: string; rapport: RapportEconomique; document: unknown; projet_id: string | null };

/**
 * Publication figée, relue et revérifiée (empreinte) ; `null` si absente ou invalide, « archivee » si son étude est
 * archivée (ECO-L08b-4 : signalée comme telle, jamais confondue avec une publication invalide).
 */
async function lirePublicationFigee(etude: string, publication: string, ex?: Executeur) {
  const [l] = await requete<LignePublication & { archivee: boolean }>(`
    SELECT p.etude_id, p.revision, p.empreinte, p.rapport, v.document, e.projet_id, e.archivee
      FROM studio06_publications p
      JOIN studio06_etudes e ON e.id = p.etude_id
      JOIN studio06_etudes_versions v ON v.etude_id = p.etude_id AND v.revision = p.revision
     WHERE p.id = $1 AND p.etude_id = $2`, [publication, etude], ex);
  if (!l) return null;
  if (l.archivee) return "archivee" as const;
  const lu = lireEtudeEconomique(l.document);
  if (!lu.ok) return null;
  const fige = publierRapport(lu.etude, l.rapport, String(l.etude_id), l.empreinte, empreinteSha256);
  return fige.ok ? { publication: fige.publication, projet: l.projet_id, etude: lu.etude } : null;
}

/**
 * Ce qui interdit de transmettre la publication, relu pour son demandeur : ses sources, et les mesures de Studio 05 que
 * citent les scénarios publiés (QA-29). Une mesure retirée compte comme une source, sans rien dire de la couche.
 */
async function refusTransmission(ex: Executeur, demandeur: string, p: { publication: { rapport: RapportEconomique }; etude: EtudeEconomique }):
  Promise<(Pick<SourceEtudeLue, "id" | "titre" | "usage"> & { motif: SourceEtudeLue["motif"] | "etude_archivee" })[]> {
  const { rapport } = p.publication;
  const refusees = await sourcesNonTransmissibles(ex, demandeur, rapport.sources);
  const mesures = await refusTransmissionMesures(ex, demandeur, p.etude, rapport.scenarios.map((s) => s.id));
  if (mesures === null) return refusees;
  return [...refusees, mesures === "archivee" ? { id: "studio05", titre: null, motif: "etude_archivee", usage: null }
    : { id: "studio05", titre: null, motif: "usage_refuse", usage: "export" }];
}

async function publicationFigee(etude: string, publication: string, ex?: Executeur) {
  const p = await lirePublicationFigee(etude, publication, ex);
  return p === "archivee" ? null : p;
}

type LigneDecision = {
  id: string; publication_id: string; projet_id: string; demandeur_id: string; etudes: ContenuK5["etudes"];
  conclusions: ContenuK5["conclusions"]; etat: DecisionK5["etat"]; decide_par: string | null; decide_le: string | null;
  motif: string | null; cree_le: string;
};

const decisionK5 = (d: LigneDecision): DecisionK5 =>
  ({ id: String(d.id), dossier: d.projet_id, projetStudio: d.projet_id, etat: d.etat, etudes: d.etudes, conclusions: d.conclusions });

/**
 * Relectures K5 sous les deux droits : le demandeur et le lecteur courant doivent encore lire le projet, et chaque
 * référence doit désigner la publication figée elle-même (étude, publication, révision, empreinte ; conclusion de
 * l'auteur et son empreinte). `lireContenuK5` relit de façon synchrone : les relectures sont résolues d'avance.
 */
async function droitsK5(d: LigneDecision, lecteur: string): Promise<DroitsReferencesContrat<ReferenceK5>> {
  // Revue D #881 (concept §9) : une source du rapport devenue indisponible pour le demandeur requalifie la remise.
  const sourcesLues = new Map<string, Promise<boolean>>();
  const sourcesUtilisables = (p: NonNullable<Awaited<ReturnType<typeof publicationFigee>>>) => {
    const cle = String(p.publication.etude);
    if (!sourcesLues.has(cle)) sourcesLues.set(cle, transaction((ex) => refusTransmission(ex, d.demandeur_id, p))
      .then((refusees) => refusees.length === 0));
    return sourcesLues.get(cle)!;
  };
  const relire = async (compte: string, r: ReferenceK5): Promise<ReferenceK5 | null> => {
    const ref = "ref" in r ? r.ref : r.source;
    if (ref.projet !== d.projet_id || ref.variante !== String(d.publication_id) || !(await projetPermis(d.projet_id, compte, "read"))) return null;
    const p = await publicationFigee(ref.etude, ref.variante);
    if (!p || p.projet !== d.projet_id || String(p.publication.etudeRevision) !== ref.revision) return null;
    if (!(await sourcesUtilisables(p))) return null;
    if ("ref" in r) return r.empreinte === p.publication.empreinte ? structuredClone(r) : null;
    return p.publication.rapport.conclusion === r.texte && empreinteSha256(r.texte) === r.empreinte ? structuredClone(r) : null;
  };
  const cle = (r: Readonly<ReferenceK5>) => JSON.stringify(r);
  const auteur = new Map<string, ReferenceK5 | null>();
  const destinataire = new Map<string, ReferenceK5 | null>();
  for (const r of [...d.etudes, ...d.conclusions] as ReferenceK5[]) {
    auteur.set(cle(r), await relire(d.demandeur_id, r));
    destinataire.set(cle(r), await relire(lecteur, r));
  }
  return { auteur: (r) => auteur.get(cle(r)) ?? null, destinataire: (r) => destinataire.get(cle(r)) ?? null };
}

// Compte propriétaire de l'étude.
export const studio06TransmissionsRouter = Router();
studio06TransmissionsRouter.use(sansCache);
studio06TransmissionsRouter.use(requireAuth);

const proposition = z.strictObject({ requestId: z.uuid(), conclusion: z.boolean() });

/** Proposition vivante (non validée ou approuvée) sur la publication : une seule à la fois (ECO-L08b-4). */
async function propositionVivante(ex: Executeur, publication: string): Promise<{ id: string; etat: string } | null> {
  const [l] = await requete<{ id: string; etat: string }>(
    "SELECT id, etat FROM studio06_decisions_k5 WHERE publication_id = $1 AND etat IN ('non-validee', 'approuvee') ORDER BY id DESC LIMIT 1",
    [publication], ex);
  return l ? { id: String(l.id), etat: l.etat } : null;
}

studio06TransmissionsRouter.post("/:id/publications/:pid/transmissions", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(id) || !idValide(pid)) return introuvable(res);
  const entree = proposition.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de transmission invalide.");
  const utilisateur = req.user!.id;
  // Pousser une étude vers le Parcours est une diffusion : droit `publish` du projet (propriétaire, ou diffuseur).
  const etude = await etudeDuCompte(id, utilisateur, "read");
  if (!etude) return introuvable(res);
  if (!(await projetPermis(etude.projet, utilisateur, "publish"))) return erreur(res, 403, "publish_not_allowed", "Ce compte ne peut pas diffuser les études de ce projet.");
  const r = await transaction(async (ex) => {
    // Verrou de la publication : les propositions concurrentes sur la même publication sont sérialisées.
    const [verrou] = await requete("SELECT 1 FROM studio06_publications WHERE id = $1 AND etude_id = $2 FOR UPDATE", [pid, id], ex);
    if (!verrou) return { statut: 404 as const };
    const p = await publicationFigee(id, pid, ex);
    if (!p) return { statut: 404 as const };
    if (!(await projetPermis(p.projet, utilisateur, "publish", ex))) return { statut: 403 as const };
    const [rejeu] = await requete<{ id: string; etat: string; conclusions: unknown[] }>(
      "SELECT id, etat, conclusions FROM studio06_decisions_k5 WHERE publication_id = $1 AND requete_id = $2", [pid, entree.data.requestId], ex);
    if (rejeu) return (rejeu.conclusions.length > 0) === entree.data.conclusion
      ? { statut: 200 as const, id: String(rejeu.id), etat: rejeu.etat } : { statut: 409 as const };
    const vivante = await propositionVivante(ex, pid);
    if (vivante) return { statut: "vivante" as const, ...vivante };
    // Revue D #881 (concept §9) : une publication dont une source n'est plus disponible ne se transmet plus ; une source
    // sans droit d'export non plus, et le refus la nomme à l'auteur.
    const retirees = (await refusTransmission(ex, utilisateur, p))
      .map((x) => ({ id: x.id, titre: x.titre, motif: x.motif, usage: x.usage }));
    if (retirees.length) return { statut: "sources" as const, sources: retirees };
    const portee = { dossier: p.projet ?? "", projetStudio: p.projet ?? "" };
    const texte = p.publication.rapport.conclusion;
    const c = contenuK5Depuis([{
      id: pid, publication: p.publication,
      conclusion: entree.data.conclusion ? { id: `conclusion-${pid}`, empreinte: empreinteSha256(texte ?? "") } : null,
    }], portee, "a-decider");
    if (!c.ok) return { statut: 422 as const, code: c.refus };
    const [n] = await requete<{ id: string; etat: string }>(`
      INSERT INTO studio06_decisions_k5 (publication_id, projet_id, requete_id, demandeur_id, etudes, conclusions)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb) ON CONFLICT (publication_id, requete_id) DO NOTHING RETURNING id, etat`,
    [pid, p.projet, entree.data.requestId, utilisateur, JSON.stringify(c.contenu.etudes), JSON.stringify(c.contenu.conclusions)], ex);
    // Impossible sous le verrou de la publication ; gardé par prudence.
    if (!n) return { statut: 409 as const };
    await tracer(ex, utilisateur, "studio06.transmission.proposed", id, { publication: pid, decision: String(n.id), projet: p.projet });
    return { statut: 201 as const, id: String(n.id), etat: n.etat };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 403) return erreur(res, 403, "publish_not_allowed", "Ce compte ne peut pas diffuser les études de ce projet.");
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de transmission a déjà été utilisée.");
  if (r.statut === "vivante") {
    return erreur(res, 409, "transmission_pending", "Une transmission de cette publication est déjà proposée ou approuvée.", { decision: r.id, etat: r.etat });
  }
  if (r.statut === "sources") {
    return erreur(res, 422, "source_reference_unavailable", messageSourcesRefusees(r.sources), { sources: r.sources });
  }
  if (r.statut === 422) return erreur(res, 422, r.code, "Transmission refusée.");
  res.status(r.statut).json({ id: r.id, etat: r.etat });
});

studio06TransmissionsRouter.get("/:id/publications/:pid/transmissions", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(id) || !idValide(pid) || !(await etudeDuCompte(id, req.user!.id, "read"))) return introuvable(res);
  const lignes = await requete<LigneDecision>(`
    SELECT d.* FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id
     WHERE d.publication_id = $1 AND p.etude_id = $2 ORDER BY d.id DESC`, [pid, id]);
  // L08c : projet de rattachement de l'étude (code et nom), lu sous le droit de lecture déjà vérifié.
  const [projet] = await requete<{ id: string; projet_code: string; projet_nom: string }>(`
    SELECT pr.id, pr.code AS projet_code, pr.name AS projet_nom FROM studio06_etudes e JOIN projects pr ON pr.id = e.projet_id WHERE e.id = $1`, [id]);
  // Sources qui ne permettent pas la remise, proposée ou à proposer : l'auteur en lit la raison avant le geste.
  const p = await publicationFigee(id, pid);
  const refusees = p ? await transaction((ex) => refusTransmission(ex, req.user!.id, p)) : [];
  res.json({
    projet: projet ? await identiteDeProjet(req.user!.id, { id: projet.id, code: projet.projet_code, nom: projet.projet_nom }) : null,
    sources: refusees.map((x) => ({ id: x.id, titre: x.titre, motif: x.motif, usage: x.usage })),
    transmissions: lignes.map((d) => ({ id: String(d.id), etat: d.etat, creeLe: d.cree_le, decideLe: d.decide_le, motif: d.motif })),
  });
});

studio06TransmissionsRouter.get("/:id/publications/:pid/transmissions/:did/k5", async (req, res) => {
  const { id, pid, did } = req.params;
  const utilisateur = req.user!.id;
  if (![id, pid, did].every(idValide) || !(await etudeDuCompte(id, utilisateur, "read"))) return introuvable(res);
  const [d] = await requete<LigneDecision>(`
    SELECT d.* FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id
     WHERE d.id = $1 AND d.publication_id = $2 AND p.etude_id = $3`, [did, pid, id]);
  if (!d) return introuvable(res);
  const portee = { dossier: d.projet_id, projetStudio: d.projet_id };
  const contenu = { decision: String(d.id), ...portee, etudes: d.etudes, conclusions: d.conclusions };
  const lu = lireContenuK5(contenu, portee, decisionK5(d), await droitsK5(d, utilisateur));
  if (!lu.ok) return erreur(res, 409, lu.erreur, "Contenu K5 non transmissible.", { etat: d.etat });
  res.json({ contenu: lu.contenu, etat: d.etat });
});

// Administrateur de Fadi : autorité de décision K5 (décision de Roch du 21.12.2026).
export const studio06DecisionsRouter = Router();
studio06DecisionsRouter.use(sansCache);
studio06DecisionsRouter.use(requirePlatformRole("admin"));

const PAGE_DECISIONS = 200;

studio06DecisionsRouter.get("/", async (req, res) => {
  const etat = req.query["etat"];
  const avant = req.query["avant"];
  if (etat !== undefined && etat !== "non-validee" && etat !== "approuvee" && etat !== "retiree") return erreur(res, 400, "invalid_input", "État inconnu.");
  if (avant !== undefined && (typeof avant !== "string" || !idValide(avant))) return erreur(res, 400, "invalid_input", "Curseur invalide.");
  // Page de 200, de la plus récente à la plus ancienne ; `suite` est le curseur de la page suivante (ECO-L08b-4).
  // L08c : code et nom du projet (références, jamais le contenu) pour la page d'administration.
  const page = await requete<LigneDecision & { etude_id: string; revision: number; empreinte: string; projet_code: string | null; projet_nom: string | null }>(`
    SELECT d.*, p.etude_id, p.revision, p.empreinte, pr.code AS projet_code, pr.name AS projet_nom
      FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id
      LEFT JOIN projects pr ON pr.id = d.projet_id
     WHERE ($1::text IS NULL OR d.etat = $1) AND ($2::bigint IS NULL OR d.id < $2::bigint) ORDER BY d.id DESC LIMIT $3`,
  [etat ?? null, avant ?? null, PAGE_DECISIONS + 1]);
  const lignes = page.slice(0, PAGE_DECISIONS);
  const suite = page.length > PAGE_DECISIONS ? String(lignes[lignes.length - 1]!.id) : null;
  const identites = await identitesDeProjets(req.user!.id, lignes.map((d) => ({ id: d.projet_id, code: d.projet_code, nom: d.projet_nom })));
  res.json({ suite, decisions: lignes.map((d) => ({
    id: String(d.id), etat: d.etat, projet: d.projet_id, projetCode: identites.get(d.projet_id)?.code ?? null, projetNom: identites.get(d.projet_id)?.nom ?? null, etude: String(d.etude_id), publication: String(d.publication_id),
    revision: d.revision, empreinte: d.empreinte, creeLe: d.cree_le, decideLe: d.decide_le, motif: d.motif,
    propre: d.demandeur_id === req.user!.id,
  })) });
});

studio06DecisionsRouter.get("/:did", async (req, res) => {
  const { did } = req.params;
  if (!idValide(did)) return introuvable(res);
  const [d] = await requete<LigneDecision & { etude_id: string; revision: number; empreinte: string; projet_code: string | null; projet_nom: string | null }>(`
    SELECT d.*, p.etude_id, p.revision, p.empreinte, pr.code AS projet_code, pr.name AS projet_nom
      FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id
      LEFT JOIN projects pr ON pr.id = d.projet_id WHERE d.id = $1`, [did]);
  if (!d) return introuvable(res);
  const p = await lirePublicationFigee(String(d.etude_id), String(d.publication_id));
  if (!p) return erreur(res, 422, "invalid_stored_publication", "Publication enregistrée invalide.");
  // Règle D-2 / UM-4 : le rôle plateforme seul ne donne jamais accès au contenu d'un projet. Sans accès au projet,
  // l'administrateur décide sur les références et les empreintes (aucun montant) ; le rapport ne lui est servi que s'il
  // lit lui-même le projet (rôle de projet ou accès support actif).
  const archivee = p === "archivee";
  const litProjet = await projetPermis(d.projet_id, req.user!.id, "read");
  // Revue D #881 (2e lecture) : les sources du rapport sont relues dans GeoData pour le demandeur, comme pour K5 et le
  // Portfolio. Une source indisponible suspend le contenu (rapport et texte), même pour qui lit le projet. Un compte
  // demandeur supprimé ou désactivé ne lit plus aucune source : le contenu est alors suspendu (sens sûr). Revues B et D
  // (3e lecture) : une étude archivée ne se requalifie plus (rapport non relu), son contenu n'est donc plus servi, texte
  // de conclusion compris ; la suspension n'est signalée que par un état, sans identifiant de version GeoData.
  const sourceIndisponible = archivee ? false
    : (await transaction((ex) => refusTransmission(ex, d.demandeur_id, p))).length > 0;
  const contenu = litProjet && !archivee && !sourceIndisponible;
  const lisible = contenu && !archivee ? await publicationPour(d.projet_id, req.user!.id, p.publication, d.conclusions) : null;
  // Le texte d'une conclusion est un contenu du projet (il peut citer un montant) : sans lecture du projet, seules
  // ses références sont servies ; l'empreinte de la publication couvre la conclusion.
  const conclusions = lisible ? lisible.conclusions : d.conclusions.map(({ id, source }) => ({ id, source }));
  const identite = await identiteDeProjet(req.user!.id, { id: d.projet_id, code: d.projet_code, nom: d.projet_nom });
  res.json({
    sourceIndisponible,
    id: String(d.id), etat: d.etat, projet: d.projet_id, projetCode: identite.code, projetNom: identite.nom, creeLe: d.cree_le, decideLe: d.decide_le, motif: d.motif,
    etude: String(d.etude_id), publicationId: String(d.publication_id), revision: d.revision, empreinte: d.empreinte,
    etudes: d.etudes, conclusions, etudeArchivee: archivee, propre: d.demandeur_id === req.user!.id,
    publication: lisible?.publication ?? null,
  });
});

const MESSAGES_DECISION = {
  four_eyes: "Une transmission ne se tranche pas par la personne qui l’a proposée.",
  study_archived: "L’étude est archivée : la transmission ne peut pas être approuvée.",
  invalid_stored_publication: "Publication enregistrée invalide.",
} as const;

studio06DecisionsRouter.post("/:did", async (req, res) => {
  const { did } = req.params;
  if (!idValide(did)) return introuvable(res);
  const entree = lireDecisionTransmission(req.body);
  if (!entree.ok) return erreur(res, entree.refus.statut, entree.refus.code, entree.refus.message);
  const admin = req.user!.id;
  const r = await transaction(async (ex) => {
    const [d] = await requete<LigneDecision & { etude_id: string }>(
      "SELECT d.*, p.etude_id FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id WHERE d.id = $1 FOR UPDATE OF d", [did], ex);
    if (!d) return { statut: 404 as const };
    // Règle des quatre yeux (ECO-L08b-4) : le demandeur ne tranche pas sa propre proposition.
    if (d.demandeur_id === admin) return { statut: 422 as const, code: "four_eyes" as const };
    const permise = (d.etat === "non-validee") || (d.etat === "approuvee" && entree.decision.etat === "retiree");
    if (!permise) return { statut: 409 as const, etat: d.etat };
    if (entree.decision.etat === "approuvee") {
      // Étude verrouillée en partage : un archivage concurrent attend la fin de la décision (et la voit ensuite).
      await requete("SELECT 1 FROM studio06_etudes WHERE id = $1 FOR SHARE", [d.etude_id], ex);
      const p = await lirePublicationFigee(String(d.etude_id), String(d.publication_id), ex);
      if (p === "archivee") return { statut: 422 as const, code: "study_archived" as const };
      // Une publication devenue invalide ne s'approuve pas.
      if (!p) return { statut: 422 as const, code: "invalid_stored_publication" as const };
      // Seconde lecture #881 (concept §9) : une transmission dont une source n'est plus disponible ne s'approuve
      // pas ; sources relues pour le demandeur, comme la remise K5 et le Portfolio. Le retrait reste permis.
      // Revue B #881 : comme le détail admin, le refus ne dit que l'état, sans référence GeoData du demandeur.
      const refusees = await refusTransmission(ex, String(d.demandeur_id), p);
      if (refusees.length) return { statut: "sources" as const };
    }
    await ex.query("UPDATE studio06_decisions_k5 SET etat = $2, decide_par = $3, decide_le = now(), motif = $4 WHERE id = $1",
      [did, entree.decision.etat, admin, entree.decision.motif]);
    await tracer(ex, admin, "studio06.transmission.decided", String(d.etude_id), { decision: did, publication: String(d.publication_id), avant: d.etat, apres: entree.decision.etat });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "decision_transition", "Cette décision ne peut plus passer à cet état.", { etat: r.etat });
  if (r.statut === "sources") return erreur(res, 422, "source_reference_unavailable", MESSAGE_SOURCE_INDISPONIBLE);
  if (r.statut === 422) return erreur(res, 422, r.code, MESSAGES_DECISION[r.code]);
  res.json({ id: did, etat: entree.decision.etat });
});
