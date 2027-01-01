/**
 * ASP-L14 (Studio 05) : rattachement d'une étude de site à un projet (L14a, migration 0116).
 *
 * Décision de Roch (21.12.2026), reprise de Studio 06 : une étude de site ne se publie pour un projet et ne se
 * transmet au Parcours qu'une fois rattachée à ce projet. Le rattachement ne change pas le propriétaire de l'étude :
 * seul son auteur la modifie, comme avant (`analyse-sites-etudes.ts`). Il désigne le projet pour lequel ses révisions
 * seront publiées, et les droits de ce projet sont relus à chaque geste de publication ou de remise.
 *
 *   GET /studio05/api/studies/:id/rattachement   → { projet, lecture, ecriture, diffusion }
 *   PUT /studio05/api/studies/:id/rattachement   { projectId } → 200 { projet }
 *   POST /studio05/api/studies/:id/publications  { requestId, revision, conclusion, limites, forme } → 201 { id, empreinte }
 *   GET  /studio05/api/studies/:id/publications  → { publications }
 *   GET  /studio05/api/studies/:id/publications/:pid → publication figée, relue sous les droits courants
 *   DELETE /studio05/api/studies/:id/publications/:pid/forme → 200 { retireeLe } (E90, auteur seul, définitif)
 *   POST /studio05/api/studies/:id/publications/:pid/transmissions { requestId, conclusion } → 201 { id, decision, etat }
 *   GET  /studio05/api/studies/:id/publications/:pid/transmissions → { suspendue, transmissions }
 *   GET  /studio05/api/studies/:id/publications/:pid/transmissions/:did/k5 → { contenu } relu par `lireContenuK5`
 * Administrateur de Fadi (L14c) :
 *   GET  /studio05/api/decisions?etat=…&avant=<id>  → { decisions, suite } ; chaque décision porte `projetNom` (jamais une
 *                                                     position), `projetEtat` (present | supprime | nom-masque) et
 *                                                     `dejaApprouvee` (retrait après approbation ; null : non connu)
 *   GET  /studio05/api/decisions/:did               → références et empreintes ; rapport seulement si l'admin lit le projet
 *   POST /studio05/api/decisions/:did               { etat: approuvee | retiree, motif } (motif exigé pour « retiree »)
 *
 * Le rattachement se pose une fois, par le propriétaire de l'étude, avec le droit d'écriture sur le projet relu dans
 * la transaction ; un rattachement identique est rejoué en 200, un autre projet est refusé (409 attachment_immutable).
 *
 * L14b, publication figée (migration 0117). Publier une révision, c'est l'exporter vers le projet : le propriétaire de
 * l'étude rattachée, avec le droit d'écriture sur le projet, publie une révision que la route d'export servirait
 * telle quelle (déclarations résolues, sources autorisées pour l'export, site et zones relus dans la transaction). Le
 * rapport est composé par le modèle depuis la révision scellée seulement (`composerRapportSite`), puis enregistré avec
 * l'empreinte SHA-256 de son contenu canonique. La même demande est rejouée en 200 ; une demande réutilisée pour autre
 * chose est refusée (409). À chaque lecture, l'empreinte est revérifiée et les droits courants relus (QA-28) : le
 * lecteur doit encore lire le projet, et chaque source doit encore être autorisée à l'export pour le compte de
 * l'auteur ; sinon la publication n'est plus servie (422 source_reference_unavailable), sans être modifiée.
 *
 * E90, forme de la zone d'étude (migration 0199). L'auteur choisit, à chaque publication, de montrer le contour de la
 * zone d'étude : en mètres depuis son propre centre, sans coordonnée. Il est rangé à part du rapport figé, dont
 * l'empreinte ne le contient pas. Il n'est servi qu'avec le droit d'export sur le projet, relu à chaque lecture ;
 * l'auteur peut le retirer, ce qui l'efface de la base.
 *
 * L14b2, récit (ASP-L13a). Le rapport cite les cartes à référence enregistrée de la révision (`recitCitable`), dans
 * l'ordre de l'auteur. Chaque référence est relue avant le gel : relecture complète hors transaction (un diagramme
 * peut demander un calcul), puis confirmation sous verrou partagé dans la transaction qui fige. Une carte qui ne se
 * relit pas refuse la publication (422 recit_reference_unavailable, avec chaque carte et son motif) : l'auteur la
 * retire ou l'actualise dans une nouvelle révision. Rien d'autre n'est cité. L14b3 : une carte « résultat » (ASP-L15)
 * est relue en mode fort (recalcul PostGIS) hors transaction, puis confirmée sous verrou partagé. ASP-L16-7 : ses valeurs,
 * leur unité, la méthode, la date et les limites sont figées avec le rapport.
 *
 * L14c, remise K5 (migration 0118), décision de Roch reprise de Studio 06 à l'identique. Proposer la remise d'une
 * publication au Parcours est une diffusion : droit `publish` du projet, relu dans la transaction ; une seule
 * proposition vivante par publication (verrou de la publication, et index unique en base). L'administrateur de Fadi
 * (rôle de plateforme existant, double authentification exigée par `requirePlatformRole`) approuve ou retire ; il ne
 * tranche jamais sa propre proposition (quatre yeux, aussi contraint en base). Sans accès au projet, il décide sur les
 * références et les empreintes seulement (règle D-2 / UM-4). Les décisions sont exposées au contrat K5 avec un
 * identifiant préfixé (`s05-<id>`), qui ne se confond pas avec celui d'un autre Studio.
 */
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  cleReferenceRecit, composerRapportSite, contenuCanoniqueSite, contenuK5DepuisSite, decisionK5Studio05, lireContenuK5, PREFIXE_STUDIO05,
  publicationSitePourLecteur, publierRapportSite, recitCitable, type CarteRecit, type ContenuK5, type DecisionK5, type DroitsReferencesContrat, type PublicationSite, type ReferenceK5,
  type RevisionEtude, type SelectionContexteStudio05, lireContourForme, type ContourForme, type EtatForme,
} from "@parcours/domain-model";
import { texteSitue } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import * as schemaDb from "../db/schema.js";
import { audit, clientIp } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { contourZoneEtude, estimationRevision05, resoudreContexteStudio05, zoneEtudePubliee } from "../lib/studio05-contexte.js";
import {
  confirmerRecit05, diagrammesCitesLisibles, diagrammesHorsContour, relireRecit05, resultatsCites05, type CarteIndisponible,
} from "../lib/studio05-recit-relecture.js";
import { confirmerDocument, fichierDuDocument, limiteRetenueProjet, limiteServie, projetPermis05 } from "../lib/studio05-limite-emprise.js";
import { identiteDeProjet, identitesDeProjets, NOM_MASQUE, publicationPour, type IdentiteDeProjet } from "../lib/position-projet.js";
import { lireDecisionTransmission } from "../lib/decision-transmission.js";
import { sourcesNonTransmissibles } from "../lib/studio06-sources.js";
import { requirePlatformRole } from "../lib/platform-access.js";
import { requireAuth } from "../middleware/require-auth.js";
import { verifierSources } from "../lib/studio05-reference.js";
import { declarationsResolues, lireConfigurationStockee, selectionDeConfiguration } from "./analyse-sites-etudes.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export { projetPermis05 };

/** Journal d'administration dans la transaction de l'appelant. */
export async function tracer05(client: PoolClient, entree: Parameters<typeof audit>[1]): Promise<void> {
  await audit(drizzle(client, { schema: schemaDb }), entree);
}

export const studio05PublicationsRouter = Router();
studio05PublicationsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05PublicationsRouter.use(requireAuth);

const rattachement = z.strictObject({ projectId: z.string().trim().min(1).max(200) });

studio05PublicationsRouter.get("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const utilisateur = req.user!.id;
  const [e] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e) return introuvable(res);
  // Même forme pour les trois cas (autonome, projet lisible, projet masqué) : rien à deviner côté client.
  if (e.projet_id === null) {
    return res.json({ projet: null, projetCode: null, projetNom: null, rattachee: false, lecture: false, ecriture: false, diffusion: false });
  }
  // Le projet n'est nommé qu'à un compte qui le lit encore : sinon, l'étude reste rattachée mais le projet est masqué.
  const lecture = await projetPermis05(e.projet_id, utilisateur, "read");
  // Code et nom du projet lisible : Livrer les affiche sans lire la liste des projets (invariant « aucune requête de
  // projet » de Studio 05 ; la liste n'est lue que sur le geste « Rattacher à un projet »).
  const [nomme] = lecture
    ? await requete<{ projet_code: string; projet_nom: string }>("SELECT p.code AS projet_code, p.name AS projet_nom FROM projects p WHERE p.id = $1", [e.projet_id])
    : [];
  const identite = nomme ? await identiteDeProjet(utilisateur, { id: e.projet_id, code: nomme.projet_code, nom: nomme.projet_nom }) : null;
  res.json({
    projet: lecture ? e.projet_id : null, projetCode: identite?.code ?? null, projetNom: identite?.nom ?? null, rattachee: true, lecture,
    ecriture: lecture && await projetPermis05(e.projet_id, utilisateur, "write"),
    diffusion: lecture && await projetPermis05(e.projet_id, utilisateur, "publish"),
  });
});

studio05PublicationsRouter.put("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = rattachement.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Projet de rattachement invalide.");
  const utilisateur = req.user!.id;
  const projet = entree.data.projectId;
  const r = await transaction(async (ex) => {
    const [e] = await requete<{ projet_id: string | null; revision: number }>(
      "SELECT projet_id, revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex);
    if (!e) return { statut: 404 as const };
    if (e.projet_id !== null) return e.projet_id === projet ? { statut: 200 as const } : { statut: 409 as const };
    if (!await projetPermis05(projet, utilisateur, "write", ex)) return { statut: 422 as const };
    await ex.query("UPDATE studio05_etudes SET projet_id = $2 WHERE id = $1", [id, projet]);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.study.attached", target: { type: "project", id: projet },
      metadata: { etude: id, revision: e.revision }, ip: clientIp(req),
    });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "attachment_immutable", "Une étude rattachée à un projet le reste.");
  if (r.statut === 422) return erreur(res, 422, "project_not_accessible", "Le projet de rattachement n’est pas modifiable par ce compte.");
  res.json({ projet });
});

// L14b : publication figée.

export const empreinteSha256 = (contenu: string) => createHash("sha256").update(contenu).digest("hex");

type LignePublication = {
  id: string; etude_id: string; revision: number; projet_id: string; empreinte: string; rapport: unknown;
  publie_le: string; auteur_id: string;
};

/** Publication relue et revérifiée sur son empreinte ; `null` si absente ou altérée. */
export async function lirePublication05(publication: string, ex?: Executeur):
  Promise<{ ligne: LignePublication; publication: PublicationSite } | null> {
  const [l] = await requete<LignePublication>(`
    SELECT p.id, p.etude_id, p.revision, p.projet_id, p.empreinte, p.rapport, p.publie_le, e.utilisateur_id AS auteur_id
      FROM studio05_publications p JOIN studio05_etudes e ON e.id = p.etude_id
     WHERE p.id = $1`, [publication], ex);
  if (!l) return null;
  const fige = publierRapportSite(l.rapport, l.empreinte, empreinteSha256);
  if (!fige.ok || fige.publication.etude !== String(l.etude_id) || fige.publication.projet !== l.projet_id
    || fige.publication.etudeRevision !== l.revision) return null;
  return { ligne: l, publication: fige.publication };
}

/** Couches citées par une publication : celles du rapport, puis celles de chaque mesure dont les valeurs sont figées. */
const sourcesPubliees = (p: PublicationSite): RevisionEtude[] => [
  ...p.rapport.sources.map((s) => ({ id: s.id, revision: s.empreinte })),
  ...(p.rapport.resultats ?? []).flatMap((r) => r.sources),
];

export type GestePublication = "relire" | "transmettre";

/**
 * Droits courants d'une publication (QA-28), pour le compte de l'auteur : chaque source encore autorisée à l'export pour
 * qu'il relise sa publication, y compris la couche de chaque mesure dont les valeurs sont figées (ASP-L16-7) ; pour la
 * transmettre à d'autres, même contrôle que Studio 06 (consultation et export).
 * Le contexte du site est figé dans le rapport : il n'est pas relu (le site peut avoir évolué depuis).
 */
export async function sourcesEncoreAutorisees(ex: Executeur, auteur: string, p: PublicationSite, geste: GestePublication): Promise<boolean> {
  const sources = sourcesPubliees(p);
  return geste === "transmettre" ? (await sourcesNonTransmissibles(ex, auteur, sources)).length === 0
    : verifierSources(ex, auteur, sources, "export");
}

/**
 * Droits courants d'une publication figée (QA-28, GDE-L12c-r1) : ses sources encore autorisées, puis chaque diagramme
 * GeoData cité par son récit encore relisible, pour son auteur. Pour la remise K5 (« transmettre »), même contrôle à la proposition, à l'approbation et à chaque lecture de la décision.
 */
export async function droitsCourantsPublication05(ex: Executeur, auteur: string, p: PublicationSite, geste: GestePublication):
  Promise<"source_reference_unavailable" | "recit_reference_unavailable" | null> {
  if (!await sourcesEncoreAutorisees(ex, auteur, p, geste)) return "source_reference_unavailable";
  // G7-020 : même règle qu'au gel.
  if ((await diagrammesHorsContour(ex, auteur, p.rapport.recit, p.rapport.contexteSite)).length > 0) return "recit_reference_unavailable";
  if (!await diagrammesCitesLisibles(ex, auteur, p.rapport.recit)) return "recit_reference_unavailable";
  return null;
}

const publication = z.strictObject({
  requestId: z.uuid(),
  revision: z.int().positive().max(2147483647),
  conclusion: z.string().max(2000).nullable(),
  limites: z.array(z.string().max(2000)).max(20).default([]),
  // E90 : montrer la forme de la zone d'étude ; jamais repris d'une publication à l'autre.
  forme: z.boolean().default(false),
});

type LigneRevision = { configuration: unknown; sources: RevisionEtude[] };

const MESSAGES_PUBLICATION = {
  study_not_attached: "L’étude doit être rattachée à un projet pour être publiée.",
  project_not_accessible: "Le projet de rattachement n’est pas modifiable par ce compte.",
  source_reference_unavailable: "Une référence de source n’est pas qualifiée pour cet usage.",
  invalid_stored_configuration: "Configuration d’étude enregistrée invalide.",
  recit_reference_unavailable: "Une carte du récit cite une référence qui ne se relit plus : retirez-la ou actualisez-la dans une nouvelle révision.",
  "reference-site-illisible": "La référence du site enregistrée ne se relit plus : reprenez-la dans une nouvelle révision.",
  forme_indisponible: "La forme de la zone d’étude ne peut pas être montrée : décochez-la pour publier.",
  zone_non_publiable: "Publication impossible pour l’instant : une zone de contexte ou de comparaison ne se publie pas encore.",
} as const;

/**
 * Ce que la publication d'une révision donnerait, lu avant l'envoi (aucune écriture) : publiable ou non, et pourquoi.
 * Une zone d'étude se publie par son nom et sa surface ; une zone de contexte ou de comparaison n'est pas encore
 * publiable : le motif le dit, au lieu d'un refus de source.
 */
export function motifZonesNonPubliables(selection: SelectionContexteStudio05 | null): "zone_non_publiable" | null {
  return selection && selection.zones.some(({ role }) => role !== "zone-etude") ? "zone_non_publiable" : null;
}

studio05PublicationsRouter.get("/:id/apercu-publication/:revision", async (req, res) => {
  const { id } = req.params;
  const revision = Number(req.params.revision);
  if (!idValide(id) || !/^[1-9]\d{0,9}$/.test(req.params.revision) || revision > 2147483647) return introuvable(res);
  const [v] = await requete<{ configuration: unknown }>(`
    SELECT v.configuration FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id = e.id
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee AND v.revision = $3`, [id, req.user!.id, revision]);
  if (!v) return introuvable(res);
  let selection: SelectionContexteStudio05 | null;
  try {
    selection = selectionDeConfiguration(lireConfigurationStockee(v.configuration).configuration);
  } catch {
    return erreur(res, 422, "invalid_stored_configuration", MESSAGES_PUBLICATION.invalid_stored_configuration);
  }
  const motif = motifZonesNonPubliables(selection);
  if (motif) return res.json({ publiable: false, motif, message: MESSAGES_PUBLICATION[motif] });
  // Ce que les membres du projet liront de la zone d'étude : exactement ce que la publication figera.
  const zoneEtude = await zoneEtudePubliee(undefined, req.user!.id, selection, false);
  if (zoneEtude === null) {
    return res.json({ publiable: false, motif: "source_reference_unavailable", message: MESSAGES_PUBLICATION.source_reference_unavailable });
  }
  // E90 : le contour qui serait montré, pour que l'auteur le voie avant de choisir.
  const forme = zoneEtude ? await contourZoneEtude(undefined, req.user!.id, selection) : null;
  res.json(zoneEtude ? { publiable: true, zoneEtude, forme } : { publiable: true });
});

/**
 * STU-674 : ce que le dossier imprimé dit de ses références, relues à l'instant de l'impression par la même lecture que
 * la publication. Une carte qui ne se relit plus reste au dossier, avec son motif. Aucune écriture, aucune étude à rattacher.
 */
studio05PublicationsRouter.post("/:id/relecture-impression/:revision", async (req, res) => {
  const { id } = req.params;
  const revision = Number(req.params.revision);
  if (!idValide(id) || !/^[1-9]\d{0,9}$/.test(req.params.revision) || revision > 2147483647) return introuvable(res);
  const utilisateur = req.user!.id;
  const [v] = await requete<{ configuration: unknown }>(`
    SELECT v.configuration FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id = e.id
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee AND v.revision = $3`, [id, utilisateur, revision]);
  if (!v) return introuvable(res);
  let cartes: CarteRecit[];
  try {
    cartes = recitCitable(lireConfigurationStockee(v.configuration).configuration);
  } catch {
    return erreur(res, 422, "invalid_stored_configuration", MESSAGES_PUBLICATION.invalid_stored_configuration);
  }
  const perimees = await relireRecit05(utilisateur, id, cartes);
  const estimation = await transaction((ex) => estimationRevision05(ex, utilisateur, id, revision));
  res.json({
    relueLe: new Date().toISOString(), cartes: cartes.length,
    perimees: perimees.map(({ carte, genre, motif }) => ({ carte, genre, motif })),
    ...(estimation?.etat === "retiree" ? { estimation } : {}),
  });
});

studio05PublicationsRouter.post("/:id/publications", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = publication.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de publication invalide.");
  const utilisateur = req.user!.id;
  const saisie = entree.data;
  // ASP-L14b2 : relecture complète des références du récit, hors transaction. Une étude non rattachée est refusée
  // plus bas sans relecture ; une révision introuvable aussi.
  const [pre] = await requete<{ projet_id: string | null; configuration: unknown }>(`
    SELECT e.projet_id, v.configuration FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id = e.id
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee AND v.revision = $3`, [id, utilisateur, saisie.revision]);
  if (pre && pre.projet_id !== null) {
    let cartes: CarteRecit[] | null = null;
    let horsZone: CarteIndisponible[] = [];
    try {
      const { configuration } = lireConfigurationStockee(pre.configuration);
      cartes = recitCitable(configuration);
      horsZone = await diagrammesHorsContour(undefined, utilisateur, cartes, configuration.contexteSite);
    } catch {
      // Configuration illisible : refusée dans la transaction, avec son propre code.
    }
    // Un diagramme d'une autre zone est refusé avant toute relecture, qui peut demander un calcul.
    const indisponibles = horsZone.length > 0 ? horsZone : cartes ? await relireRecit05(utilisateur, id, cartes) : [];
    if (indisponibles.length > 0) {
      return erreur(res, 422, "recit_reference_unavailable", MESSAGES_PUBLICATION.recit_reference_unavailable, { cartes: indisponibles });
    }
  }
  const r = await transaction(async (ex): Promise<
    | { statut: 404 } | { statut: 409 } | { statut: 422; code: string; cartes?: CarteIndisponible[] }
    | { statut: 200 | 201; id: string; empreinte: string }> => {
    // Verrou partagé de l'étude : un archivage concurrent attend la fin de la publication.
    const [e] = await requete<{ projet_id: string | null }>(
      "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR SHARE", [id, utilisateur], ex);
    if (!e) return { statut: 404 as const };
    if (e.projet_id === null) return { statut: 422 as const, code: "study_not_attached" as const };
    if (!await projetPermis05(e.projet_id, utilisateur, "write", ex)) return { statut: 422 as const, code: "project_not_accessible" as const };
    const [v] = await requete<LigneRevision>(`
      SELECT v.configuration, COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.version_id, 'revision', s.empreinte) ORDER BY s.position)
          FROM studio05_etudes_sources s WHERE s.etude_id = v.etude_id AND s.revision = v.revision
      ), '[]'::jsonb) AS sources
        FROM studio05_etudes_versions v WHERE v.etude_id = $1 AND v.revision = $2`, [id, saisie.revision], ex);
    if (!v) return { statut: 404 as const };
    let configuration;
    try {
      configuration = lireConfigurationStockee(v.configuration).configuration;
    } catch {
      return { statut: 422 as const, code: "invalid_stored_configuration" as const };
    }
    const selection = selectionDeConfiguration(configuration);
    const cartes = recitCitable(configuration);
    // Valeurs des mesures citées : droit d'export de leur couche, source et zone d'étude encore retenues par la révision.
    // Avant le contrôle des sources, pour que le refus nomme la carte et la couche.
    const cites = await resultatsCites05(ex, utilisateur, id, cartes,
      { sources: v.sources, zoneEtude: selection?.zones.find(({ role }) => role === "zone-etude")?.zone.id ?? null },
      (source) => verifierSources(ex, utilisateur, [source], "export"));
    if (cites.refus.length > 0) return { statut: 422 as const, code: "recit_reference_unavailable", cartes: cites.refus };
    // Mêmes contrôles que l'export de la révision : déclarations résolues, sources et contexte autorisés à l'export.
    if (!declarationsResolues({ configuration, sources: v.sources }) || !await verifierSources(ex, utilisateur, v.sources, "export")) {
      return { statut: 422 as const, code: "source_reference_unavailable" as const };
    }
    const zones = motifZonesNonPubliables(selection);
    if (zones) return { statut: 422 as const, code: zones };
    if (selection && !await resoudreContexteStudio05(ex, utilisateur, selection, "export")) {
      return { statut: 422 as const, code: "source_reference_unavailable" as const };
    }
    // Zone d'étude : nom et surface lus sous verrou partagé, figés dans le rapport (jamais sa forme ni sa position).
    const zoneEtude = await zoneEtudePubliee(ex, utilisateur, selection, true);
    if (zoneEtude === null) return { statut: 422 as const, code: "source_reference_unavailable" as const };
    // E90 : la forme lue sous le même verrou que le nom et la surface.
    const forme = saisie.forme ? await contourZoneEtude(ex, utilisateur, selection) : null;
    if (saisie.forme && !forme) return { statut: 422 as const, code: "forme_indisponible" };
    // Récit : ce que la relecture complète a lu n'a pas changé (verrou partagé, sans calcul).
    const horsZone = await diagrammesHorsContour(ex, utilisateur, cartes, configuration.contexteSite);
    const changees = horsZone.length > 0 ? horsZone : await confirmerRecit05(ex, utilisateur, id, cartes);
    if (changees.length > 0) return { statut: 422 as const, code: "recit_reference_unavailable", cartes: changees };
    const compose = composerRapportSite(
      { etude: id, etudeRevision: saisie.revision, projet: e.projet_id, configuration, sources: v.sources, ...(zoneEtude ? { zoneEtude } : {}) },
      { conclusion: saisie.conclusion, limites: saisie.limites },
      new Set(cartes.map((c) => cleReferenceRecit(c.reference))),
      cites.resultats,
    );
    if (!compose.ok) return { statut: 422 as const, code: compose.refus };
    const empreinte = empreinteSha256(contenuCanoniqueSite(compose.rapport));
    const [n] = await requete<{ id: string }>(`
      INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT (etude_id, requete_id) DO NOTHING RETURNING id`,
    [id, saisie.revision, e.projet_id, saisie.requestId, empreinte, JSON.stringify(compose.rapport)], ex);
    if (!n) {
      const [rejeu] = await requete<{ id: string; revision: number; empreinte: string; forme: boolean }>(`
        SELECT p.id, p.revision, p.empreinte, f.publication_id IS NOT NULL AS forme
          FROM studio05_publications p LEFT JOIN studio05_publications_formes f ON f.publication_id = p.id
         WHERE p.etude_id = $1 AND p.requete_id = $2`, [id, saisie.requestId], ex);
      return rejeu && rejeu.revision === saisie.revision && rejeu.empreinte === empreinte && rejeu.forme === saisie.forme
        ? { statut: 200 as const, id: String(rejeu.id), empreinte } : { statut: 409 as const };
    }
    if (forme) await ex.query("INSERT INTO studio05_publications_formes (publication_id, contour) VALUES ($1, $2::jsonb)", [n.id, JSON.stringify(forme)]);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.publication.created", target: { type: "project", id: e.projet_id },
      metadata: { etude: id, revision: saisie.revision, publication: String(n.id), empreinte, forme: saisie.forme }, ip: clientIp(req),
    });
    return { statut: 201 as const, id: String(n.id), empreinte };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de publication a déjà été utilisée.");
  if (r.statut === 422) {
    const message = r.code in MESSAGES_PUBLICATION ? MESSAGES_PUBLICATION[r.code as keyof typeof MESSAGES_PUBLICATION] : "Publication refusée.";
    return r.cartes ? erreur(res, 422, r.code, message, { cartes: r.cartes }) : erreur(res, 422, r.code, message);
  }
  res.status(r.statut).json({ id: r.id, empreinte: r.empreinte });
});

/** Étude du compte, rattachée à un projet qu'il lit encore ; sinon introuvable. */
async function etudeLisible(id: string, utilisateur: string): Promise<{ projet: string; revision: number } | null> {
  if (!idValide(id)) return null;
  const [e] = await requete<{ projet_id: string | null; revision: number }>(
    "SELECT projet_id, revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e || e.projet_id === null || !await projetPermis05(e.projet_id, utilisateur, "read")) return null;
  return { projet: e.projet_id, revision: e.revision };
}

type LigneForme = { montree_le: string | null; retiree_le: string | null };
const etatForme = (l: LigneForme): EtatForme | null => l.montree_le === null ? null
  : l.retiree_le === null ? { etat: "montree" } : { etat: "retiree", retireeLe: l.retiree_le };

/**
 * E90 : contour montré avec une publication ; `null` s'il ne l'est pas, ou s'il a été retiré. L'appelant a déjà relu le
 * droit d'export du lecteur sur le projet de la publication.
 */
export async function formeMontree05(publication: string, ex?: Executeur): Promise<ContourForme | null> {
  const [l] = await requete<{ contour: unknown }>(
    "SELECT contour FROM studio05_publications_formes WHERE publication_id = $1 AND retiree_le IS NULL", [publication], ex);
  return l ? lireContourForme(l.contour) : null;
}

studio05PublicationsRouter.get("/:id/publications", async (req, res) => {
  const etude = await etudeLisible(req.params.id, req.user!.id);
  if (!etude) return introuvable(res);
  const lignes = await requete<{ id: string; revision: number; empreinte: string; publie_le: string } & LigneForme>(`
    SELECT p.id, p.revision, p.empreinte, p.publie_le, f.montree_le, f.retiree_le
      FROM studio05_publications p LEFT JOIN studio05_publications_formes f ON f.publication_id = p.id
     WHERE p.etude_id = $1 ORDER BY p.id DESC`, [req.params.id]);
  res.json({
    revisionCourante: etude.revision,
    publications: lignes.map((l) => ({ id: String(l.id), revision: l.revision, empreinte: l.empreinte, publieLe: l.publie_le, forme: etatForme(l) })),
  });
});

studio05PublicationsRouter.get("/:id/publications/:pid", async (req, res) => {
  const { id, pid } = req.params;
  const utilisateur = req.user!.id;
  const etude = await etudeLisible(id, utilisateur);
  if (!etude || !idValide(pid)) return introuvable(res);
  const lu = await lirePublication05(pid);
  if (!lu || String(lu.ligne.etude_id) !== id) {
    const [existe] = await requete("SELECT 1 FROM studio05_publications WHERE id = $1 AND etude_id = $2", [pid, id]);
    return existe ? erreur(res, 422, "invalid_stored_publication", "Publication enregistrée invalide.") : introuvable(res);
  }
  // Relecture E-27 de L12c-r1 (P2) : comme à la proposition, à l'approbation et pour K5, une source refusée ou un
  // diagramme cité qui ne se relit plus (zone changée, version retirée) rend la publication illisible (422).
  const droits = await droitsCourantsPublication05(pool, lu.ligne.auteur_id, lu.publication, "relire");
  if (droits) return erreur(res, 422, droits, MESSAGES_PUBLICATION[droits]);
  const forme = await projetPermis05(etude.projet, utilisateur, "export") ? await formeMontree05(pid) : null;
  res.json({
    id: pid, publieLe: lu.ligne.publie_le, forme,
    publication: { ...lu.publication, rapport: await limiteServie(lu.publication.rapport, etude.projet, utilisateur) },
    situation: etude.revision === lu.publication.etudeRevision ? "a-jour" : "revision-posterieure",
  });
});

/**
 * E90 : retrait de la forme par l'auteur de l'étude. Il ne dépend pas des droits du moment sur le projet : l'auteur
 * retire ce qu'il a montré. Un second retrait rend la date du premier.
 */
studio05PublicationsRouter.delete("/:id/publications/:pid/forme", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(id) || !idValide(pid)) return introuvable(res);
  const utilisateur = req.user!.id;
  const retireeLe = await transaction(async (ex) => {
    const [f] = await requete<{ retiree_le: string | null; projet_id: string }>(`
      SELECT f.retiree_le, p.projet_id FROM studio05_publications_formes f
        JOIN studio05_publications p ON p.id = f.publication_id JOIN studio05_etudes e ON e.id = p.etude_id
       WHERE f.publication_id = $1 AND e.id = $2 AND e.utilisateur_id = $3 FOR UPDATE OF f`, [pid, id, utilisateur], ex);
    if (!f) return null;
    if (f.retiree_le !== null) return f.retiree_le;
    const [r] = await requete<{ retiree_le: string }>(
      "UPDATE studio05_publications_formes SET contour = NULL, retiree_le = now() WHERE publication_id = $1 RETURNING retiree_le", [pid], ex);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.publication.shape_withdrawn", target: { type: "project", id: f.projet_id },
      metadata: { etude: id, publication: pid }, ip: clientIp(req),
    });
    return r!.retiree_le;
  });
  if (retireeLe === null) return introuvable(res);
  res.json({ retireeLe });
});

// L14c : remise K5 au Parcours.

export type LigneDecision05 = {
  id: string; publication_id: string; projet_id: string; demandeur_id: string; etudes: ContenuK5["etudes"];
  conclusions: ContenuK5["conclusions"]; etat: DecisionK5["etat"]; decide_par: string | null; decide_le: string | null;
  motif: string | null; cree_le: string;
  /** X-229 : empreinte du document que l'approbateur pouvait lire ; `null` : aucune limite attestée. */
  limite_document_lue: string | null;
};

const decisionK5Id = decisionK5Studio05;

export const decisionK5De = (d: LigneDecision05): DecisionK5 =>
  ({ id: decisionK5Id(String(d.id)), dossier: d.projet_id, projetStudio: d.projet_id, etat: d.etat, etudes: d.etudes, conclusions: d.conclusions });

export const contenuK5De = (d: LigneDecision05): ContenuK5 =>
  ({ decision: decisionK5Id(String(d.id)), dossier: d.projet_id, projetStudio: d.projet_id, etudes: d.etudes, conclusions: d.conclusions });

/**
 * Relectures K5 sous les droits courants : le demandeur et le lecteur doivent encore lire le projet ; chaque référence
 * doit désigner la publication figée elle-même (étude préfixée, publication, révision, empreinte ; conclusion de
 * l'auteur et son empreinte) ; et les sources de la publication doivent encore être autorisées à la consultation et à l'export pour son
 * auteur (QA-28), et chaque diagramme GeoData cité par son récit doit encore se relire pour lui (GDE-L12c).
 * `lireContenuK5` relit de façon synchrone : les relectures sont résolues d'avance.
 */
export async function droitsK5Studio05(
  d: LigneDecision05, lecteur: string, ex: Executeur, lit: (compte: string) => Promise<boolean>,
): Promise<DroitsReferencesContrat<ReferenceK5>> {
  const lu = await lirePublication05(String(d.publication_id), ex);
  // GDE-L12c : les diagrammes cités par le récit figé doivent encore se relire pour l'auteur (QA-28).
  const valide = lu !== null && lu.publication.projet === d.projet_id
    && await droitsCourantsPublication05(ex, lu.ligne.auteur_id, lu.publication, "transmettre") === null;
  const lisent = new Map<string, boolean>();
  for (const compte of new Set([d.demandeur_id, lecteur])) lisent.set(compte, valide && await lit(compte));
  const relire = (compte: string) => (r: Readonly<ReferenceK5>): ReferenceK5 | null => {
    if (!lu || !lisent.get(compte)) return null;
    const p = lu.publication;
    const ref = "ref" in r ? r.ref : r.source;
    if (ref.projet !== d.projet_id || ref.etude !== PREFIXE_STUDIO05 + p.etude || ref.variante !== String(d.publication_id)
      || ref.revision !== String(p.etudeRevision)) return null;
    if ("ref" in r) return r.empreinte === p.empreinte ? structuredClone(r) as ReferenceK5 : null;
    return p.rapport.conclusion === r.texte && empreinteSha256(r.texte) === r.empreinte ? structuredClone(r) as ReferenceK5 : null;
  };
  return { auteur: relire(d.demandeur_id), destinataire: relire(lecteur) };
}

const proposition = z.strictObject({ requestId: z.uuid(), conclusion: z.boolean() });

studio05PublicationsRouter.post("/:id/publications/:pid/transmissions", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(id) || !idValide(pid)) return introuvable(res);
  const entree = proposition.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de transmission invalide.");
  const utilisateur = req.user!.id;
  if (!await etudeLisible(id, utilisateur)) return introuvable(res);
  const r = await transaction(async (ex) => {
    // Verrou de la publication : les propositions concurrentes sur la même publication sont sérialisées.
    const [verrou] = await requete<{ projet_id: string }>(
      "SELECT p.projet_id FROM studio05_publications p JOIN studio05_etudes e ON e.id = p.etude_id WHERE p.id = $1 AND p.etude_id = $2 AND e.utilisateur_id = $3 AND NOT e.archivee FOR UPDATE OF p",
      [pid, id, utilisateur], ex);
    if (!verrou) return { statut: 404 as const };
    if (!await projetPermis05(verrou.projet_id, utilisateur, "publish", ex)) return { statut: 403 as const };
    const lu = await lirePublication05(pid, ex);
    if (!lu) return { statut: 422 as const, code: "invalid_stored_publication" };
    const refus = await droitsCourantsPublication05(ex, utilisateur, lu.publication, "transmettre");
    if (refus) return { statut: 422 as const, code: refus };
    const [rejeu] = await requete<{ id: string; etat: string; conclusions: unknown[] }>(
      "SELECT id, etat, conclusions FROM studio05_decisions_k5 WHERE publication_id = $1 AND requete_id = $2", [pid, entree.data.requestId], ex);
    if (rejeu) return (rejeu.conclusions.length > 0) === entree.data.conclusion
      ? { statut: 200 as const, id: String(rejeu.id), etat: rejeu.etat } : { statut: 409 as const };
    const [vivante] = await requete<{ id: string; etat: string }>(
      "SELECT id, etat FROM studio05_decisions_k5 WHERE publication_id = $1 AND etat IN ('non-validee', 'approuvee')", [pid], ex);
    if (vivante) return { statut: "vivante" as const, id: String(vivante.id), etat: vivante.etat };
    const portee = { dossier: verrou.projet_id, projetStudio: verrou.projet_id };
    const texte = lu.publication.rapport.conclusion;
    const c = contenuK5DepuisSite(lu.publication, pid,
      entree.data.conclusion ? { id: `conclusion-${pid}`, empreinte: empreinteSha256(texte ?? "") } : null, portee, "a-decider");
    if (!c.ok) return { statut: 422 as const, code: c.refus };
    const [n] = await requete<{ id: string; etat: string }>(`
      INSERT INTO studio05_decisions_k5 (publication_id, projet_id, requete_id, demandeur_id, etudes, conclusions)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb) RETURNING id, etat`,
    [pid, verrou.projet_id, entree.data.requestId, utilisateur, JSON.stringify(c.contenu.etudes), JSON.stringify(c.contenu.conclusions)], ex);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.transmission.proposed", target: { type: "project", id: verrou.projet_id },
      metadata: { etude: id, publication: pid, decision: String(n!.id) }, ip: clientIp(req),
    });
    return { statut: 201 as const, id: String(n!.id), etat: n!.etat };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 403) return erreur(res, 403, "publish_not_allowed", "Ce compte ne peut pas diffuser les études de ce projet.");
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de transmission a déjà été utilisée.");
  if (r.statut === "vivante") {
    return erreur(res, 409, "transmission_pending", "Une transmission de cette publication est déjà proposée ou approuvée.", { decision: r.id, etat: r.etat });
  }
  if (r.statut === 422) return erreur(res, 422, r.code, "Transmission refusée.");
  res.status(r.statut).json({ id: r.id, decision: decisionK5Id(r.id), etat: r.etat });
});

studio05PublicationsRouter.get("/:id/publications/:pid/transmissions", async (req, res) => {
  const { id, pid } = req.params;
  if (!idValide(pid) || !await etudeLisible(id, req.user!.id)) return introuvable(res);
  const lignes = await requete<LigneDecision05>(`
    SELECT d.* FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id
     WHERE d.publication_id = $1 AND p.etude_id = $2 ORDER BY d.id DESC`, [pid, id]);
  // Remise proposée ou approuvée que ses références ne permettent plus de servir : l'état ne change pas, l'auteur en lit la raison.
  const vivante = lignes.some((d) => d.etat !== "retiree");
  const lu = vivante ? await lirePublication05(pid) : null;
  const suspendue = lu ? await droitsCourantsPublication05(pool, lu.ligne.auteur_id, lu.publication, "transmettre") : null;
  res.json({ suspendue, transmissions: lignes.map((d) => ({
    id: String(d.id), decision: decisionK5Id(String(d.id)), etat: d.etat, creeLe: d.cree_le, decideLe: d.decide_le, motif: d.motif,
  })) });
});

studio05PublicationsRouter.get("/:id/publications/:pid/transmissions/:did/k5", async (req, res) => {
  const { id, pid, did } = req.params;
  const utilisateur = req.user!.id;
  if (!idValide(pid) || !idValide(did) || !await etudeLisible(id, utilisateur)) return introuvable(res);
  const [d] = await requete<LigneDecision05>(`
    SELECT d.* FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id
     WHERE d.id = $1 AND d.publication_id = $2 AND p.etude_id = $3`, [did, pid, id]);
  if (!d) return introuvable(res);
  const portee = { dossier: d.projet_id, projetStudio: d.projet_id };
  const lu = lireContenuK5(contenuK5De(d), portee, decisionK5De(d), await droitsK5Studio05(d, utilisateur, pool, (compte) => projetPermis05(d.projet_id, compte, "read")));
  if (!lu.ok) return erreur(res, 409, lu.erreur, "Contenu K5 non transmissible.", { etat: d.etat });
  res.json({ contenu: lu.contenu, etat: d.etat });
});

// Administrateur de Fadi : autorité de décision K5 (décision de Roch du 21.12.2026).
export const studio05DecisionsRouter = Router();
studio05DecisionsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05DecisionsRouter.use(requirePlatformRole("admin"));

const PAGE_DECISIONS = 200;
type LigneDecisionAdmin = LigneDecision05 & {
  etude_id: string; revision: number; empreinte: string; archivee: boolean; projet_code: string | null; projet_nom: string | null; etat_avant_retrait: string | null;
};
/**
 * `projet_nom` : `null` quand le projet n'existe plus (la décision garde son identifiant, sans clé étrangère).
 * `etat_avant_retrait` : lu dans le journal de la décision, seul à dire si une demande « retirée » avait été approuvée ;
 * `null` quand le journal ne le dit pas (métadonnées anonymisées par la rétention).
 */
const SELECTION_ADMIN = `
  SELECT d.*, p.etude_id, p.revision, p.empreinte, e.archivee, pr.code AS projet_code, pr.name AS projet_nom,
         CASE WHEN d.etat = 'retiree' THEN (
           SELECT a.metadata->>'avant' FROM admin.audit_log a
            WHERE a.target_type = 'project' AND a.target_id = d.projet_id AND a.action = 'studio05.transmission.decided'
              AND a.metadata->>'decision' = d.id::text AND a.metadata->>'apres' = 'retiree'
            ORDER BY a.id DESC LIMIT 1) END AS etat_avant_retrait
    FROM studio05_decisions_k5 d
    JOIN studio05_publications p ON p.id = d.publication_id
    JOIN studio05_etudes e ON e.id = p.etude_id
    LEFT JOIN projects pr ON pr.id = d.projet_id`;

/**
 * Nom du projet pour l'administrateur (visa du 22.12.2026) : le nom seul, jamais une position. Un nom qui porte des
 * coordonnées ou un lien de carte n'est pas servi, et le même contrôle que `/projects` relit le code et le nom.
 */
function projetAdmin({ code, nom }: IdentiteDeProjet) {
  if (nom === null) return { projetCode: null, projetNom: null, projetEtat: "supprime" as const };
  return nom.includes(NOM_MASQUE) || texteSitue(nom) ? { projetCode: code, projetNom: null, projetEtat: "nom-masque" as const }
    : { projetCode: code, projetNom: nom, projetEtat: "present" as const };
}

/** Ligne lue sans le code ni le nom du projet : ces fonctions choisissent leurs champs un à un et ne peuvent pas les servir. */
type DecisionSansNom = Omit<LigneDecisionAdmin, "projet_code" | "projet_nom">;
function vueAdmin(d: DecisionSansNom, admin: string, identite: IdentiteDeProjet) {
  return {
    id: String(d.id), decision: decisionK5Id(String(d.id)), etat: d.etat, projet: d.projet_id, etude: String(d.etude_id),
    publication: String(d.publication_id), revision: d.revision, empreinte: d.empreinte, creeLe: d.cree_le,
    decideLe: d.decide_le, motif: d.motif, etudeArchivee: d.archivee, propre: d.demandeur_id === admin,
    ...projetAdmin(identite),
    dejaApprouvee: d.etat_avant_retrait === "approuvee" ? true : d.etat_avant_retrait === "non-validee" ? false : null,
  };
}

studio05DecisionsRouter.get("/", async (req, res) => {
  const etat = req.query["etat"];
  const avant = req.query["avant"];
  if (etat !== undefined && etat !== "non-validee" && etat !== "approuvee" && etat !== "retiree") return erreur(res, 400, "invalid_input", "État inconnu.");
  if (avant !== undefined && (typeof avant !== "string" || !idValide(avant))) return erreur(res, 400, "invalid_input", "Curseur invalide.");
  // Page de 200, de la plus récente à la plus ancienne ; `suite` est le curseur de la page suivante.
  const page = await requete<LigneDecisionAdmin>(`${SELECTION_ADMIN}
     WHERE ($1::text IS NULL OR d.etat = $1) AND ($2::bigint IS NULL OR d.id < $2::bigint) ORDER BY d.id DESC LIMIT ${PAGE_DECISIONS + 1}`,
  [etat ?? null, avant ?? null]);
  const lignes = page.slice(0, PAGE_DECISIONS);
  const suite = page.length > PAGE_DECISIONS ? String(lignes[lignes.length - 1]!.id) : null;
  const identites = await identitesDeProjets(req.user!.id, lignes.map((d) => ({ id: d.projet_id, code: d.projet_code, nom: d.projet_nom })));
  const vues: readonly DecisionSansNom[] = lignes;
  res.json({ suite, decisions: vues.map((d) => vueAdmin(d, req.user!.id, identites.get(d.projet_id)!)) });
});

/**
 * X-229 : la limite et son document se lisent dans la demande même. Sans pouvoir ouvrir le document (droit d'export du
 * projet), l'administrateur n'en reçoit rien : son approbation n'atteste pas la limite.
 */
async function limiteDeLaDemande(d: DecisionSansNom, p: PublicationSite, lisible: boolean) {
  const limite = p.rapport.limiteEmprise;
  if (!limite) return null;
  const attestee = d.etat === "approuvee" && d.limite_document_lue === limite.document.empreinte;
  if (!lisible) return { etat: "masquee" as const, attestee, reprenable: false, detail: null };
  const projet = attestee ? await limiteRetenueProjet(d.projet_id) : null;
  const fichier = await fichierDuDocument(d.projet_id, limite.document.empreinte);
  const { valeurM2, document, reference, dateDocument } = limite;
  return {
    etat: fichier ? "document-present" as const : "document-change" as const, attestee,
    reprenable: projet !== null && projet.reprenable && projet.precedente?.decision === String(d.id),
    detail: { valeurM2, documentNom: document.nom, reference, dateDocument, fichier: fichier && { id: fichier.id, etape: fichier.etape } },
  };
}

studio05DecisionsRouter.get("/:did", async (req, res) => {
  const { did } = req.params;
  if (!idValide(did)) return introuvable(res);
  const [ligne] = await requete<LigneDecisionAdmin>(`${SELECTION_ADMIN} WHERE d.id = $1`, [did]);
  if (!ligne) return introuvable(res);
  const d: DecisionSansNom = ligne;
  const lu = await lirePublication05(String(d.publication_id));
  if (!lu) return erreur(res, 422, "invalid_stored_publication", "Publication enregistrée invalide.");
  // GDE-L12c-r1 : l'administrateur voit, avant de trancher, si les références de la publication se relisent encore
  // (sources et diagrammes cités) ; le même contrôle refuse l'approbation.
  const refus = await droitsCourantsPublication05(pool, lu.ligne.auteur_id, lu.publication, "transmettre");
  // Règle D-2 / UM-4 : le rôle plateforme seul ne donne jamais accès au contenu d'un projet. Sans accès au projet,
  // l'administrateur décide sur les références et les empreintes ; le rapport ne lui est servi que s'il lit le projet,
  // et tant que ces références se relisent, comme à l'auteur.
  const lisible = refus === null && !d.archivee && await projetPermis05(d.projet_id, req.user!.id, "read")
    // La zone d'étude suit le droit d'export du lecteur ; ses identifiants ne vont qu'à l'auteur.
    ? await publicationPour(d.projet_id, req.user!.id, publicationSitePourLecteur(lu.publication, {
      auteur: String(lu.ligne.auteur_id) === req.user!.id, exporte: await projetPermis05(d.projet_id, req.user!.id, "export"),
    }), d.conclusions) : null;
  // Revue P1 (7920224172) : le texte des conclusions est celui du rapport de l'auteur ; sans lecture du projet,
  // l'administrateur n'en reçoit que la référence (comme Studio 06) ; l'empreinte de la publication la couvre.
  const conclusions = lisible ? lisible.conclusions : d.conclusions.map(({ id, source }) => ({ id, source }));
  const identite = await identiteDeProjet(req.user!.id, { id: ligne.projet_id, code: ligne.projet_code, nom: ligne.projet_nom });
  const limite = await limiteDeLaDemande(d, lu.publication, lisible !== null && await projetPermis05(d.projet_id, req.user!.id, "export"));
  res.json({ ...vueAdmin(d, req.user!.id, identite), etudes: d.etudes, conclusions, publicationFigee: lisible?.publication ?? null, limite, referencesCourantes: refus ?? "lisibles" });
});

const MESSAGES_DECISION = {
  four_eyes: "Une transmission ne se tranche pas par la personne qui l’a proposée.",
  study_archived: "L’étude est archivée : la transmission ne peut pas être approuvée.",
  invalid_stored_publication: "Publication enregistrée invalide.",
  source_reference_unavailable: "Une référence de source n’est plus autorisée à la consultation ou à l’export : la transmission ne peut pas être approuvée.",
  recit_reference_unavailable: "Un diagramme GeoData cité par le récit ne se relit plus : la transmission ne peut pas être approuvée.",
} as const;

studio05DecisionsRouter.post("/:did", async (req, res) => {
  const { did } = req.params;
  if (!idValide(did)) return introuvable(res);
  const entree = lireDecisionTransmission(req.body);
  if (!entree.ok) return erreur(res, entree.refus.statut, entree.refus.code, entree.refus.message);
  const admin = req.user!.id;
  const r = await transaction(async (ex) => {
    const [d] = await requete<LigneDecision05 & { etude_id: string }>(
      "SELECT d.*, p.etude_id FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id WHERE d.id = $1 FOR UPDATE OF d", [did], ex);
    if (!d) return { statut: 404 as const };
    // Règle des quatre yeux : le demandeur ne tranche pas sa propre proposition.
    if (d.demandeur_id === admin) return { statut: 422 as const, code: "four_eyes" as const };
    const permise = (d.etat === "non-validee") || (d.etat === "approuvee" && entree.decision.etat === "retiree");
    if (!permise) return { statut: 409 as const, etat: d.etat };
    let documentLu = d.limite_document_lue;
    if (entree.decision.etat === "approuvee") {
      // Étude verrouillée en partage : un archivage concurrent attend la fin de la décision (et la voit ensuite).
      const [e] = await requete<{ archivee: boolean }>("SELECT archivee FROM studio05_etudes WHERE id = $1 FOR SHARE", [d.etude_id], ex);
      if (!e || e.archivee) return { statut: 422 as const, code: "study_archived" as const };
      const lu = await lirePublication05(String(d.publication_id), ex);
      if (!lu) return { statut: 422 as const, code: "invalid_stored_publication" as const };
      const refus = await droitsCourantsPublication05(ex, lu.ligne.auteur_id, lu.publication, "transmettre");
      if (refus) return { statut: 422 as const, code: refus };
      // X-229 : l'approbation atteste la limite si ce compte peut lire son document, encore présent dans le projet.
      const cite = lu.publication.rapport.limiteEmprise?.document.empreinte;
      if (cite && await projetPermis05(d.projet_id, admin, "export", ex) && await confirmerDocument(d.projet_id, cite, ex)) documentLu = cite;
    }
    await ex.query("UPDATE studio05_decisions_k5 SET etat = $2, decide_par = $3, decide_le = now(), motif = $4, limite_document_lue = $5, limite_attestee_le = CASE WHEN $6 THEN now() ELSE limite_attestee_le END WHERE id = $1",
      [did, entree.decision.etat, admin, entree.decision.motif, documentLu, documentLu !== d.limite_document_lue]);
    await tracer05(ex, {
      actorId: admin, action: "studio05.transmission.decided", target: { type: "project", id: d.projet_id },
      metadata: { etude: String(d.etude_id), publication: String(d.publication_id), decision: did, avant: d.etat, apres: entree.decision.etat },
      ip: clientIp(req),
    });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "decision_transition", "Cette décision ne peut plus passer à cet état.", { etat: r.etat });
  if (r.statut === 422) return erreur(res, 422, r.code, MESSAGES_DECISION[r.code]);
  res.json({ id: did, decision: decisionK5Id(did), etat: entree.decision.etat });
});

/**
 * X-229 : approuver de nouveau la limite d'une décision encore approuvée, quand celle qui l'avait remplacée ne tient plus.
 * La décision elle-même ne change pas ; les conditions sont celles de l'approbation.
 */
studio05DecisionsRouter.post("/:did/limite", async (req, res) => {
  const { did } = req.params;
  if (!idValide(did)) return introuvable(res);
  if (!z.object({}).strict().safeParse(req.body ?? {}).success) return erreur(res, 400, "invalid_input", "Demande invalide.");
  const admin = req.user!.id;
  const r = await transaction(async (ex) => {
    const [d] = await requete<LigneDecision05 & { etude_id: string }>(
      "SELECT d.*, p.etude_id FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id WHERE d.id = $1 FOR UPDATE OF d", [did], ex);
    if (!d) return { statut: 404 as const };
    if (d.demandeur_id === admin) return { statut: 422 as const, code: "four_eyes" as const };
    if (d.etat !== "approuvee" || d.limite_document_lue === null) return { statut: 409 as const };
    const [e] = await requete<{ archivee: boolean }>("SELECT archivee FROM studio05_etudes WHERE id = $1 FOR SHARE", [d.etude_id], ex);
    if (!e || e.archivee) return { statut: 422 as const, code: "study_archived" as const };
    const lu = await lirePublication05(String(d.publication_id), ex);
    if (!lu) return { statut: 422 as const, code: "invalid_stored_publication" as const };
    const refus = await droitsCourantsPublication05(ex, lu.ligne.auteur_id, lu.publication, "transmettre");
    if (refus) return { statut: 422 as const, code: refus };
    if (!await projetPermis05(d.projet_id, admin, "export", ex) || !await confirmerDocument(d.projet_id, d.limite_document_lue, ex)) return { statut: 409 as const };
    const { precedente, reprenable } = await limiteRetenueProjet(d.projet_id, ex);
    if (!reprenable || precedente?.decision !== did) return { statut: 409 as const };
    await ex.query("UPDATE studio05_decisions_k5 SET limite_attestee_le = now() WHERE id = $1", [did]);
    await tracer05(ex, {
      actorId: admin, action: "studio05.limite.attested", target: { type: "project", id: d.projet_id },
      metadata: { etude: String(d.etude_id), publication: String(d.publication_id), decision: did }, ip: clientIp(req),
    });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "limit_not_renewable", "Cette limite ne peut pas être approuvée de nouveau.");
  if (r.statut === 422) return erreur(res, 422, r.code, MESSAGES_DECISION[r.code]);
  res.json({ id: did, decision: decisionK5Id(did) });
});
