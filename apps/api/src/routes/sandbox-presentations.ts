/**
 * Présentations 3D publiées de la Planche (cas 4, lot C2, volet P, étape 5 « Publier », point 61 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/p5/`).
 *
 * Routes du compte, montées sous `/sandbox/presentations` (compte connecté exigé, 401 sinon) :
 *
 *   GET  /                 → { presentations: [{ jeton, nom, creeLe, echeance, revoqueLe, taille, audience, audienceReprise, dansProjet }], organisations } —
 *                            publications du compte, de la plus récente à la plus ancienne (sans le contenu) : toutes
 *                            les actives, et les 200 dernières révoquées ou échues ; `organisations` = organisations
 *                            actives où le compte est membre actif (0 : le lien ne s'ouvre que pour lui) ; `dansProjet` =
 *                            montrée en ce moment aux membres d'un projet (« Contenus du projet »), quelle que soit l'audience ;
 *   POST /                 { publication, echeance: "AAAA-MM-JJ" | null, audience?: "moi" | "organisations" } → 201
 *                            { presentation } — copie figée, relue par `controlerPublication` (jamais crue sur parole),
 *                            jeton aléatoire ; audience absente = « moi » (lot A17, privé par défaut) ; forme fautive
 *                            → 400 invalid_input (champ nommé) ; plus de 40 Mo → 413 ; 50 actives déjà → 409 limite ;
 *                            « organisations » sans aucune organisation active → 409 sans_organisation ;
 *   POST /:jeton/audience  { audience } → { presentation } — change l'audience d'une publication active du compte (lot
 *                            A17) ; autre compte, inconnue, révoquée ou échue → 404 ; même refus 409 sans_organisation ;
 *   POST /:jeton/revoquer  → { presentation } — révoque (définitif) ; publication d'un autre compte ou inconnue → 404.
 *
 * Lecture, montée sous `/presentation/api` (compte connecté exigé : 401 « connexion » sinon, sans rien dire du lien) :
 *
 *   GET  /:jeton           → { nom, creeLe, publication } pour le propriétaire, ou, si l'audience est « organisations »,
 *                            pour un membre actif d'une organisation active dont le propriétaire est aussi membre
 *                            actif ; audience « moi » : le propriétaire seul ; révoquée, échue (heure suisse),
 *                            inconnue, d'un compte qui n'est pas actif ou hors des organisations du propriétaire →
 *                            404 { error: "indisponible" }, sans dire lequel. Un autre lecteur que le propriétaire reçoit la
 *                            copie sans position (ni emplacement, ni direction du soleil) ; si elle ne peut pas être
 *                            faite → 409 non_montrable (refusé aussi à l'ouverture de l'audience). Jamais de lecture publique (point 57 : aucune page publique).
 *
 * Réponses jamais mises en cache ; aucune écriture n'est possible par le lien.
 */
import { randomBytes } from "node:crypto";
import express, { Router, type Response } from "express";
import { AUDIENCE_PAR_DEFAUT, FORMAT_PUBLICATION, LIMITE_PUBLICATION, PUBLICATIONS_ACTIVES_MAX, audienceValide, controlerPublication, type AudiencePublication, type CreditAbord, decomposerGlb, echeanceValide, sceneSansObjetSitue, taillePublication, type PresentationLue, type PublicationPresentation } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { presentationsMontrees } from "../lib/projet-contenus/depot.js";
import { lireIsole } from "../lib/projet-contenus/lecture-isolee.js";
import { requireAuth } from "../middleware/require-auth.js";

/** Corps JSON : 40 Mo décodés, soit environ 54 Mo en base64, plus la marge des champs. */
export const LIMITE_CORPS_PRESENTATION = "60mb";
const INACTIVES_LISTEES = 200;
const ACTIVE = "revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)";
const JETON = /^[A-Za-z0-9_-]{32}$/;

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LignePresentation {
  jeton: string;
  nom: string;
  cree_le: Date;
  echeance: string | null;
  revoque_le: Date | null;
  taille: number;
  audience: AudiencePublication;
  audience_reprise: boolean;
  /** X-360 : accord de montrer les abords ; `null` sans abords rangés (aucun contenu situé, ou publication d'avant). */
  abords_accord: boolean | null;
}
const presentation = (l: LignePresentation, montrees: ReadonlySet<string> = new Set()) => ({ jeton: l.jeton, nom: l.nom, creeLe: l.cree_le.toISOString(), echeance: l.echeance, revoqueLe: l.revoque_le ? l.revoque_le.toISOString() : null, taille: l.taille, audience: l.audience, audienceReprise: l.audience_reprise, dansProjet: montrees.has(l.jeton), abords: l.abords_accord === null ? null : { accord: l.abords_accord } });
const COLONNES = "jeton, nom, cree_le, to_char(echeance, 'YYYY-MM-DD') AS echeance, revoque_le, taille, audience, audience_choisie_le IS NULL AS audience_reprise, CASE WHEN scene_complete_sans_abords IS NULL THEN NULL ELSE COALESCE((abords ->> 'accord')::boolean, false) END AS abords_accord";

/** X-360 : abords rangés avec la publication (crédits servis seulement avec la version « avec abords »). */
interface AbordsRanges { readonly aucunSitue: boolean; readonly credits: readonly CreditAbord[]; readonly accord: boolean }

/**
 * La scène ne porte aucune racine d'abords (`extras.fadi.abords`). Une scène illisible n'en porte pas de lisible : son
 * propriétaire la garde pour lui, et le filtre sans position la refuse à tout autre compte (409 non_montrable).
 */
function sansRacineAbords(base64: string): boolean {
  try {
    const noeuds = (decomposerGlb(Buffer.from(base64, "base64")).json["nodes"] ?? []) as { extras?: { fadi?: { abords?: unknown } } }[];
    return !noeuds.some((n) => n.extras?.fadi?.abords === true);
  } catch {
    return true;
  }
}

/** Seconde sûreté : la scène reçue ne porte aucun objet situé ni racine d'abords (octets illisibles : non). */
function sansSitue(base64: string): boolean {
  try {
    return sceneSansObjetSitue(decomposerGlb(Buffer.from(base64, "base64")));
  } catch {
    return false;
  }
}

/**
 * L'accord du propriétaire suffit-il à montrer les abords à un autre compte ? Le droit sur la position est relu à chaque
 * ouverture par le contrôle unique des copies qui sortent du compte (`positionAccordee`) ; tant qu'aucun droit n'est
 * relevé à la publication, jamais.
 */
async function abordsAccordes(_proprietaire: string, abords: AbordsRanges | null): Promise<boolean> {
  if (!abords?.accord) return false;
  return false;
}

/** Organisations actives où le compte est membre actif. */
const MEMBRE_ACTIF = `SELECT m.organization_id FROM organization_memberships m
  JOIN people p ON p.id = m.person_id
  JOIN organizations o ON o.id = m.organization_id
  WHERE p.user_id = $1 AND m.status = 'active' AND o.status = 'active'`;

/** Nombre d'organisations actives où le compte est membre actif. */
async function organisationsDe(id: string): Promise<number> {
  const o = await pool.query<{ n: number }>(`SELECT count(DISTINCT organization_id)::int AS n FROM (${MEMBRE_ACTIF}) x`, [id]);
  return o.rows[0]?.n ?? 0;
}
const SANS_ORGANISATION = { error: "sans_organisation", message: "Aucune organisation active : le lien ne peut s'ouvrir qu'à vous." };

export const sandboxPresentationsRouter = Router();
sandboxPresentationsRouter.use(requireAuth);
sandboxPresentationsRouter.use(prive);
sandboxPresentationsRouter.use(express.json({ limit: LIMITE_CORPS_PRESENTATION }));

sandboxPresentationsRouter.get("/", async (req, res) => {
  const id = req.user!.id;
  const r = await pool.query<LignePresentation>(
    `SELECT * FROM (
       (SELECT ${COLONNES} FROM sandbox_presentations WHERE proprietaire_id = $1 AND ${ACTIVE})
       UNION ALL
       (SELECT ${COLONNES} FROM sandbox_presentations WHERE proprietaire_id = $1 AND NOT (${ACTIVE}) ORDER BY cree_le DESC LIMIT ${INACTIVES_LISTEES})
     ) l ORDER BY cree_le DESC`,
    [id],
  );
  const montrees = await presentationsMontrees(id);
  res.json({ presentations: r.rows.map((l) => presentation(l, montrees)), organisations: await organisationsDe(id) });
});

sandboxPresentationsRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const invalide = (champ: string, message: string) => void res.status(400).json({ error: "invalid_input", message, champs: [champ] });
  const echeance = b["echeance"] ?? null;
  if (echeance !== null && (typeof echeance !== "string" || !echeanceValide(echeance))) return invalide("echeance", "Échéance : une date AAAA-MM-JJ, ou aucune.");
  const audience = b["audience"] ?? AUDIENCE_PAR_DEFAUT;
  if (!audienceValide(audience)) return invalide("audience", "Audience : « moi » ou « organisations ».");
  const motif = controlerPublication(b["publication"]);
  if (motif === "taille") return void res.status(413).json({ error: "trop_grand", message: `Publication de plus de ${LIMITE_PUBLICATION / (1024 * 1024)} Mo.` });
  if (motif) return invalide(`publication.${motif}`, "Publication illisible.");
  const p = b["publication"] as PublicationPresentation;
  // X-360 : « aucun contenu situé » se vérifie sur les scènes reçues, la version sans abords aussi ; sinon refus.
  const a = p.abords;
  // Sans champ « abords », la scène n'en porte aucun : elle se lit hors du compte par le seul filtre sans position.
  if (!a && (!sansRacineAbords(p.scenes.complete) || !sansRacineAbords(p.scenes.allegee))) return invalide("publication.abords", "Publication illisible.");
  if (a && (a.aucunSitue ? !sansSitue(p.scenes.complete) || !sansSitue(p.scenes.allegee) : !a.sans || !sansSitue(a.sans.complete) || !sansSitue(a.sans.allegee))) return invalide("publication.abords", "Publication illisible.");
  const actives = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM sandbox_presentations WHERE proprietaire_id = $1 AND ${ACTIVE}`, [req.user!.id]);
  if ((actives.rows[0]?.n ?? 0) >= PUBLICATIONS_ACTIVES_MAX) return void res.status(409).json({ error: "limite", message: `${PUBLICATIONS_ACTIVES_MAX} publications actives au plus : révoquez-en une.` });
  if (audience === "organisations") {
    if ((await organisationsDe(req.user!.id)) === 0) return void res.status(409).json(SANS_ORGANISATION);
    if (!(await montrable(req.user!.id, res, async () => ({ nom: p.nom.trim(), scenes: scenesMontrees(p), ambiance: p.ambiance, sons: p.sons })))) return;
  }
  const jeton = randomBytes(24).toString("base64url");
  const r = await pool.query<LignePresentation>(
    `INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille, echeance, audience, audience_choisie_le, scene_complete_sans_abords, scene_allegee_sans_abords, abords)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $10, $11, $12) RETURNING ${COLONNES}`,
    [jeton, req.user!.id, p.nom.trim(), Buffer.from(p.scenes.complete, "base64"), Buffer.from(p.scenes.allegee, "base64"), JSON.stringify({ ambiance: p.ambiance, sons: p.sons, soleil: p.soleil }), taillePublication(p), echeance, audience,
      a?.sans ? Buffer.from(a.sans.complete, "base64") : null, a?.sans ? Buffer.from(a.sans.allegee, "base64") : null, a ? JSON.stringify({ aucunSitue: a.aucunSitue, credits: a.credits, accord: a.accord } satisfies AbordsRanges) : null],
  );
  res.status(201).json({ presentation: presentation(r.rows[0]!) });
});

sandboxPresentationsRouter.post("/:jeton/audience", async (req, res) => {
  const audience = (req.body as Record<string, unknown> | undefined)?.["audience"];
  if (!audienceValide(audience)) return void res.status(400).json({ error: "invalid_input", message: "Audience : « moi » ou « organisations ».", champs: ["audience"] });
  const jeton = String(req.params["jeton"]);
  // L'organisation est contrôlée d'abord ; la mise à jour est un seul UPDATE … RETURNING, refusé par sa condition
  // quand l'audience « organisations » n'a aucune organisation derrière elle.
  const permise = audience !== "organisations" || (await organisationsDe(req.user!.id)) > 0;
  // Ouvrir : la copie des membres est essayée d'abord, pour ne pas promettre un lien qu'ils ne pourraient pas lire.
  if (audience === "organisations" && permise && !(await montrable(req.user!.id, res, () => lirePublicationActive(req.user!.id, jeton)))) return;
  const u = await pool.query<LignePresentation>(
    `UPDATE sandbox_presentations SET audience = $3, audience_choisie_le = now()
      WHERE jeton = $1 AND proprietaire_id = $2 AND ${ACTIVE} AND $4::boolean RETURNING ${COLONNES}`,
    [jeton, req.user!.id, audience, permise],
  );
  if (!u.rows[0]) {
    // Ordre des refus inchangé : présentation absente (404) avant l'organisation manquante (409). Cette lecture n'a
    // lieu que sur le chemin du refus.
    const r = permise ? null : await pool.query(`SELECT 1 FROM sandbox_presentations WHERE jeton = $1 AND proprietaire_id = $2 AND ${ACTIVE}`, [jeton, req.user!.id]);
    if (r?.rows.length) return void res.status(409).json(SANS_ORGANISATION);
    return void res.status(404).json({ error: "not_found", message: "Présentation introuvable." });
  }
  res.json({ presentation: presentation(u.rows[0], await presentationsMontrees(req.user!.id)) });
});

sandboxPresentationsRouter.post("/:jeton/revoquer", async (req, res) => {
  const r = await pool.query<LignePresentation>(
    `UPDATE sandbox_presentations SET revoque_le = COALESCE(revoque_le, now()) WHERE jeton = $1 AND proprietaire_id = $2 RETURNING ${COLONNES}`,
    [String(req.params["jeton"]), req.user!.id],
  );
  if (!r.rows[0]) return void res.status(404).json({ error: "not_found", message: "Présentation introuvable." });
  res.json({ presentation: presentation(r.rows[0]) });
});

/** X-360 : donner ou retirer l'accord de montrer les abords ; relu à chaque ouverture du lien, même déjà envoyé. */
sandboxPresentationsRouter.post("/:jeton/abords", async (req, res) => {
  const accord = (req.body as Record<string, unknown> | undefined)?.["accord"];
  if (typeof accord !== "boolean") return void res.status(400).json({ error: "invalid_input", message: "Accord : vrai ou faux.", champs: ["accord"] });
  const r = await pool.query<LignePresentation>(
    `UPDATE sandbox_presentations SET abords = jsonb_set(abords, '{accord}', to_jsonb($3::boolean))
      WHERE jeton = $1 AND proprietaire_id = $2 AND ${ACTIVE} AND scene_complete_sans_abords IS NOT NULL AND abords IS NOT NULL RETURNING ${COLONNES}`,
    [String(req.params["jeton"]), req.user!.id, accord],
  );
  if (!r.rows[0]) return void res.status(404).json({ error: "not_found", message: "Présentation introuvable." });
  res.json({ presentation: presentation(r.rows[0], await presentationsMontrees(req.user!.id)) });
});

interface LigneCopie { proprietaire_id: string; nom: string; cree_le: Date; scene_complete: Buffer; scene_allegee: Buffer; scene_complete_sans_abords: Buffer | null; scene_allegee_sans_abords: Buffer | null; abords: AbordsRanges | null; reglages: Omit<PublicationPresentation, "format" | "nom" | "scenes" | "abords"> }
/** Copie du propriétaire : la version avec abords, et leurs crédits. */
const copieLue = (l: LigneCopie): { nom: string; creeLe: string; publication: PublicationPresentation } => ({
  nom: l.nom,
  creeLe: l.cree_le.toISOString(),
  publication: {
    format: FORMAT_PUBLICATION,
    nom: l.nom,
    scenes: { complete: l.scene_complete.toString("base64"), allegee: l.scene_allegee.toString("base64") },
    ambiance: l.reglages.ambiance,
    sons: l.reglages.sons,
    soleil: l.reglages.soleil,
    ...(l.abords && l.abords.credits.length ? { abords: { aucunSitue: l.abords.aucunSitue, sans: null, credits: l.abords.credits, accord: l.abords.accord } } : {}),
  },
});

/** Scènes montrables hors du compte : la version sans abords quand elle est rangée. */
const scenesMontrees = (p: PublicationPresentation): PresentationLue["scenes"] =>
  p.abords?.sans ? { complete: Buffer.from(p.abords.sans.complete, "base64"), allegee: Buffer.from(p.abords.sans.allegee, "base64") } : { complete: Buffer.from(p.scenes.complete, "base64"), allegee: Buffer.from(p.scenes.allegee, "base64") };

/**
 * Copie lue pour un autre compte que le propriétaire (`sansAbords`) : la version sans abords quand elle est rangée ;
 * sinon la scène elle-même. Le filtre de la copie sans position passe toujours ensuite (seconde sûreté).
 */
const publicationLue = (l: Omit<LigneCopie, "proprietaire_id">, sansAbords = true): PresentationLue => ({
  nom: l.nom,
  scenes: sansAbords && l.scene_complete_sans_abords && l.scene_allegee_sans_abords ? { complete: l.scene_complete_sans_abords, allegee: l.scene_allegee_sans_abords } : { complete: l.scene_complete, allegee: l.scene_allegee },
  ambiance: l.reglages.ambiance,
  sons: l.reglages.sons,
});
/**
 * Une publication sans abords (`abords` nul : d'avant X-360, ou publiée sans eux, sans aucune racine d'abords) se lit par
 * le seul filtre sans position, comme avant ; avec des abords, seulement si sa version sans abords est rangée.
 */
const montrableHorsCompte = (l: LigneCopie): boolean => l.abords === null || l.abords.aucunSitue || (l.scene_complete_sans_abords !== null && l.scene_allegee_sans_abords !== null);

const NON_MONTRABLE = { error: "non_montrable", message: "Cette présentation ne peut pas être montrée à d'autres comptes : son auteur doit la publier de nouveau." };
const OCCUPE = { error: "occupe", message: "Lecture en attente : réessayez dans un instant." };
/** Vrai si la copie sans position des membres peut être faite ; sinon le refus est envoyé. Publication disparue : à l'appelant de le dire. */
async function montrable(compte: string, res: Response, charger: () => Promise<PresentationLue | null>): Promise<boolean> {
  const issue = await lireIsole(compte, async () => {
    const publication = await charger();
    return publication && { genre: "presentation", publication };
  }, false);
  if (!issue || (issue.etat === "lu" && issue.reponse.ok)) return true;
  if (issue.etat === "indisponible") res.status(503).json(OCCUPE);
  else res.status(409).json(NON_MONTRABLE);
  return false;
}

/**
 * Copie encore active d'un compte, telle que rangée ; `null` si elle ne l'est plus. Elle porte la position : elle n'est
 * servie aux membres d'un projet qu'après `presentationSansPosition`.
 */
export async function lirePublicationActive(auteur: string, jeton: string): Promise<(PresentationLue & { creeLe: string }) | null> {
  const r = await pool.query<Omit<LigneCopie, "proprietaire_id">>(
    `SELECT nom, cree_le, scene_complete, scene_allegee, scene_complete_sans_abords, scene_allegee_sans_abords, abords, reglages FROM sandbox_presentations
      WHERE jeton = $1 AND proprietaire_id = $2 AND revoque_le IS NULL
        AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)`,
    [jeton, auteur],
  );
  const l = r.rows[0];
  return l ? { ...publicationLue(l), creeLe: l.cree_le.toISOString() } : null;
}

const COLONNES_COPIE = ", s.nom, s.cree_le, s.scene_complete, s.scene_allegee, s.scene_complete_sans_abords, s.scene_allegee_sans_abords, s.abords, s.proprietaire_id, s.reglages";
const LECTURE_PAR_LIEN = `SELECT (s.proprietaire_id = $2) AS mienne${COLONNES_COPIE} FROM sandbox_presentations s
      WHERE s.jeton = $1 AND ${ACTIVE}
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)
        AND (s.proprietaire_id = $2 OR (s.audience = 'organisations' AND EXISTS (
          SELECT 1 FROM (${MEMBRE_ACTIF.replace("$1", () => "s.proprietaire_id")}) proprio
          JOIN (${MEMBRE_ACTIF.replace("$1", () => "$2")}) lecteur ON lecteur.organization_id = proprio.organization_id)))`;
const lireParLien = async (jeton: string, compte: string) => (await pool.query<LigneCopie & { mienne: boolean; proprietaire_id: string }>(LECTURE_PAR_LIEN, [jeton, compte])).rows[0] ?? null;

/**
 * Lecture par le lien : compte connecté, puis propriétaire, ou membre d'une organisation du propriétaire si l'audience
 * l'ouvre. Le propriétaire lit sa copie telle que rangée ; un membre lit la même copie sans position que « Contenus du
 * projet » (`presentationSansPosition`), préparée hors du fil des requêtes.
 */
export const presentationLectureRouter = Router();
presentationLectureRouter.use(prive);
presentationLectureRouter.get("/:jeton", async (req, res) => {
  if (!req.user) return void res.status(401).json({ error: "connexion", message: "Connexion requise." });
  const compte = req.user.id;
  const jeton = String(req.params["jeton"]);
  const indisponible = () => void res.status(404).json({ error: "indisponible", message: "Présentation indisponible." });
  if (!JETON.test(jeton)) return indisponible();
  const acces = (await pool.query<{ mienne: boolean }>(LECTURE_PAR_LIEN.replace(COLONNES_COPIE, ""), [jeton, compte])).rows[0];
  if (!acces) return indisponible();
  res.setHeader("X-Robots-Tag", "noindex");
  if (acces.mienne) {
    const l = await lireParLien(jeton, compte);
    return l ? void res.json(copieLue(l)) : indisponible();
  }
  // Accès relu quand le tour de lecture vient : une révocation ou une restriction entre-temps ferme le lien.
  let creeLe = "";
  let refusee = false;
  let credits: readonly CreditAbord[] = [];
  let avecAbords = false;
  const issue = await lireIsole(compte, async () => {
    const l = await lireParLien(jeton, compte);
    if (!l) return null;
    creeLe = l.cree_le.toISOString();
    // X-360 : des abords sans leur version sans abords ne sortent jamais du compte.
    if (!montrableHorsCompte(l)) {
      refusee = true;
      return null;
    }
    avecAbords = l.abords !== null && !l.abords.aucunSitue && (await abordsAccordes(l.proprietaire_id, l.abords));
    credits = avecAbords ? l.abords!.credits : [];
    return { genre: "presentation", publication: publicationLue(l, !avecAbords) };
  }, true);
  if (refusee) return void res.status(409).json(NON_MONTRABLE);
  if (!issue) return indisponible();
  if (issue.etat === "indisponible") return void res.status(503).json(OCCUPE);
  if (issue.etat !== "lu" || !issue.reponse.ok) return void res.status(409).json(NON_MONTRABLE);
  const publication = JSON.parse(issue.reponse.copie) as PublicationPresentation;
  res.json({ nom: publication.nom, creeLe, publication: credits.length ? { ...publication, abords: { aucunSitue: false, sans: null, credits, accord: true } } : publication });
});
