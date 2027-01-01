/** F11.6b — aucun dessin privé n'est retourné aux lecteurs du projet. */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  affectationsMetreClasse, chiffrer, csvChiffragePublication, IDENTIFIANT_PLANCHE, lireModelePlanche, mesurerChiffrage, PORTEES_CHIFFRAGE, REGLE_SURFACE,
  type EstimationChiffrage, type PorteeChiffrage, type PrixChiffrage,
} from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404 } from "../lib/owned-project.js";
import { partageClasseOuvert } from "../lib/partage-classe.js";
import { comparerEstimatifAPart, lignesChiffrablesAPart, type RefusChiffrageAPart } from "../lib/quantites-a-part.js";
import { lockProject } from "../lib/step-rows.js";

const revision = z.string().refine(v => /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n);
const sourceExacte = z.object({
  planche: z.string().regex(IDENTIFIANT_PLANCHE),
  incarnation: z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
  version: z.number().int().min(1).max(2147483647),
}).strict();
const contexte = sourceExacte.extend({ portee: z.enum(PORTEES_CHIFFRAGE) });
const demandeComparaison = sourceExacte.extend({ estimatif: revision });
const texte = (n: number) => z.string().trim().min(1).max(n).regex(/^[^\u0000-\u001f\u007f]+$/u);
const brouillonHistorique = contexte.extend({
  portee: z.enum(["debit", "locaux", "metres"]),
  bordereau: revision,
  coefficient: z.object({ valeur: z.string().max(25), motif: texte(240) }).strict().nullable(),
  affectations: z.array(z.object({
    id: z.string().regex(/^(bois|panneaux|locaux|metres):[0-9]{1,3}$/),
    unite: z.string().min(1).max(40), lot: texte(120), code: z.string().min(1).max(120).nullable(),
    libellePartage: texte(200).optional(),
  }).strict()).min(1).max(300),
}).strict();
const brouillonClasse = contexte.extend({
  portee: z.literal("metre-classe"),
  bordereau: revision,
  coefficient: z.object({ valeur: z.string().max(25), motif: texte(240) }).strict().nullable(),
  affectations: z.array(z.object({ id: z.string().regex(/^classe:[0-9]{1,3}$/), libellePartage: texte(200).optional() }).strict()).min(1).max(300),
}).strict();
const brouillon = z.discriminatedUnion("portee", [brouillonHistorique, brouillonClasse]);
const partage = z.object({ brouillon, confirmation: z.literal(true), empreinteApercu: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

type Contexte = z.infer<typeof contexte>;
type Brouillon = z.infer<typeof brouillon>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Execute = Pick<Tx, "execute">;
const invalide = (res: Response, error = "invalid_input") => void res.status(422).json({ error });
const manque = (res: Response) => void res.status(404).json({ error: "not_found" });
const identifiantProjet = (req: Request) => String(req.params["projectId"] ?? "");

const PLANCHE_CHANGEE = { status: 409, error: "planche_changee" } as const;

/** Relit sous verrou que la Planche mesurée est toujours celle-ci, à la même version ; son dessin n'est pas relu. */
async function refusPlancheChangee(tx: Execute, acteur: string, c: z.infer<typeof sourceExacte>) {
  const r = await tx.execute<{ version: number; incarnation: string }>(sql`
    SELECT version, incarnation FROM sandbox_planches WHERE proprietaire_id = ${acteur} AND id = ${c.planche} FOR SHARE`);
  const source = r.rows[0];
  if (!source) return { status: 404, error: "not_found" } as const;
  return source.version !== c.version || source.incarnation !== c.incarnation ? PLANCHE_CHANGEE : null;
}

/** Texte de la Planche exacte, lu sans verrou ni transaction : il se mesure ensuite, parfois pendant plusieurs secondes. */
async function lirePlanche(acteur: string, c: z.infer<typeof sourceExacte>) {
  const r = await pool.query<{ version: number; incarnation: string; modele: string }>(
    "SELECT version, incarnation, modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [acteur, c.planche]);
  const source = r.rows[0];
  if (!source) return { erreur: { status: 404, error: "not_found" } } as const;
  if (source.version !== c.version || source.incarnation !== c.incarnation) return { erreur: PLANCHE_CHANGEE } as const;
  return { modele: source.modele } as const;
}

type Erreur = { readonly status: number; readonly error: string; readonly nombre?: number; readonly limite?: number };
const refuser = (res: Response, { status, ...corps }: Erreur) => void res.status(status).json(corps);
function refusAPart(r: RefusChiffrageAPart): Erreur {
  if (r.motif === "trop_de_lignes") return { status: 422, error: r.motif, nombre: r.nombre, limite: r.limite };
  return { status: r.motif === "portee_indisponible" ? 422 : 503, error: r.motif };
}

/** Au-delà, même la lecture du dessin quitte l'API. */
const DESSIN_COURT = 1_000_000;

/**
 * Lignes de la Planche exacte. Un petit dessin des portées historiques se mesure ici, sous la garde des agents ; un
 * grand, et tout métré classé, se mesurent dans un processus séparé avec la garde de l'écran.
 */
async function mesurer(acteur: string, c: Contexte, signal: AbortSignal) {
  const source = await lirePlanche(acteur, c);
  if (source.erreur) return { erreur: source.erreur } as const;
  if (c.portee !== "metre-classe" && source.modele.length <= DESSIN_COURT) {
    const modele = lireModelePlanche(JSON.parse(source.modele));
    if (!modele) return { erreur: { status: 422, error: "portee_indisponible" } } as const;
    const court = mesurerChiffrage(modele, c.portee);
    if (court.ok) return { lignes: court.lignes } as const;
    if (court.motif === "lignes") return { erreur: refusAPart({ ...court, motif: "trop_de_lignes" }) } as const;
  }
  const mesure = await lignesChiffrablesAPart(acteur, source.modele, c.portee, { signal });
  return mesure.ok ? { lignes: mesure.lignes } as const : { erreur: refusAPart(mesure) } as const;
}

/** Annulé quand le client ferme sa demande avant la réponse : un calcul que personne n'attend rend sa place. */
function abandon(res: Response): AbortSignal {
  const c = new AbortController();
  res.once("close", () => { if (!res.writableFinished) c.abort(); });
  return c.signal;
}

async function chargerPrix(q: Execute, projetId: string, bordereau: string) {
  const r = await q.execute<{ devise: string; date: string; sha256: string; prix: PrixChiffrage[] }>(sql`
    SELECT b.devise, to_char(b.date_source, 'YYYY-MM-DD') AS date, b.sha256, (
      SELECT json_agg(json_build_object('code', p.code, 'unite', p.unite, 'source', p.source, 'prixUnitaire', p.prix_unitaire::text)
                      ORDER BY p.ordre) FROM sandbox_chiffrage_prix p WHERE p.revision = b.revision
    ) AS prix FROM sandbox_chiffrage_bordereaux b WHERE b.projet_id = ${projetId} AND b.revision = ${bordereau}::bigint`);
  return r.rows[0];
}

async function calculer(acteur: string, projetId: string, b: Brouillon, signal: AbortSignal) {
  const prix = await chargerPrix(db, projetId, b.bordereau);
  if (!prix) return { erreur: { status: 404, error: "not_found" } } as const;
  const mesure = await mesurer(acteur, b, signal);
  if (mesure.erreur) return { erreur: mesure.erreur } as const;
  const choix = b.portee === "metre-classe"
    ? affectationsMetreClasse(mesure.lignes, b.affectations.map(({ id, libellePartage }) => libellePartage === undefined ? { id } : { id, libellePartage }))
    : b.affectations.map(({ libellePartage, ...a }) => libellePartage === undefined ? a : { ...a, libellePartage });
  if (!choix) return { erreur: { status: 422, error: "affectations_invalides" } } as const;
  const calcul = chiffrer(mesure.lignes, prix.prix, choix, b.coefficient);
  if (!calcul) return { erreur: { status: 422, error: "affectations_invalides" } } as const;
  const vue = { portee: b.portee, bordereau: b.bordereau, devise: prix.devise, date: prix.date, empreinteBordereau: prix.sha256,
    ...(b.portee === "metres" || b.portee === "metre-classe" ? { regleSurface: REGLE_SURFACE } : {}), calcul };
  // Lie l'autorisation explicite à ce résultat et à ce dessin/compte/projet exacts, pas à une propriété d'accès.
  const empreinteApercu = createHash("sha256").update(JSON.stringify([projetId, acteur, b.planche, b.incarnation, b.version, b.affectations, vue])).digest("hex");
  // Lot et code d'un métré classé sont ceux du classement de l'auteur ; seuls les codes du bordereau sont déjà connus des lecteurs.
  const horsBordereau = b.portee === "metre-classe" ? [...new Set(choix.map(a => a.code).filter(c => c !== null && c !== "" && !prix.prix?.some(p => p.code === c)))] : [];
  return { vue, empreinteApercu, horsBordereau } as const;
}

/** Qui peut lire ce projet aujourd'hui, hors l'auteur : nom et rôle, jamais une adresse ; `nom` nul quand la personne n'en a pas saisi. */
async function lecteursDuProjet(projetId: string, auteur: string) {
  const { rows } = await pool.query<{ nom: string | null; role: string }>(`
    SELECT nullif(btrim(u.display_name), '') AS nom, a.role FROM project_effective_access a JOIN users u ON u.id = a.user_id
     WHERE a.project_id = $1 AND a.user_id <> $2 AND a.role IS NOT NULL
    UNION ALL
    SELECT NULL, 'support' WHERE EXISTS (SELECT 1 FROM project_support_grants g WHERE g.project_id = $1 AND g.revoked_at IS NULL AND g.expires_at > now())`, [projetId, auteur]);
  const rang = ["proprietaire", "editeur", "lecteur", "support"];
  // Un nom fait de caractères invisibles se lirait comme une ligne vide.
  for (const l of rows) if (l.nom !== null && !/[^\s\p{Cf}]/u.test(l.nom)) l.nom = null;
  return rows.sort((x, y) => rang.indexOf(x.role) - rang.indexOf(y.role) || (x.nom ?? "\uffff").localeCompare(y.nom ?? "\uffff", "fr"));
}

/**
 * L'auteur d'un estimatif peut toujours le retirer, même devenu lecteur : c'est son classement et ses libellés qui sont
 * lus. Projet réservé par une autre personne ou référence protégée : mêmes refus que pour qui peut modifier.
 */
const refusRetraitAuteur = (access: Awaited<ReturnType<typeof loadProjectAccess>>, acteur: string) =>
  projectAccessRefusal(access?.role === "lecteur" ? { ...access, role: "editeur" } : access, acteur, "modify");

export const sandboxChiffrageEstimatifsRouter = Router({ mergeParams: true });
sandboxChiffrageEstimatifsRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

sandboxChiffrageEstimatifsRouter.post("/lignes", async (req, res) => {
  if (!(await projectOr404(req, res, "read"))) return;
  const c = contexte.safeParse(req.body);
  if (!c.success) return invalide(res);
  const r = await mesurer(req.user!.id, c.data, abandon(res));
  if ("erreur" in r && r.erreur) return refuser(res, r.erreur);
  return void res.json({ lignes: r.lignes.map(({ chemins: _chemins, ...l }) => l) });
});

sandboxChiffrageEstimatifsRouter.post("/apercu", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const b = brouillon.safeParse(req.body);
  if (!b.success) return invalide(res);
  const r = await calculer(req.user!.id, access.id, b.data, abandon(res));
  if (r.erreur) return refuser(res, r.erreur);
  if (b.data.portee !== "metre-classe") return void res.json({ vue: r.vue, empreinteApercu: r.empreinteApercu });
  // L'auteur voit avant de partager ce qui part, et qui pourra le lire.
  return void res.json({ ...r, partageOuvert: partageClasseOuvert(), lecteurs: await lecteursDuProjet(access.id, req.user!.id) });
});

sandboxChiffrageEstimatifsRouter.post("/", async (req, res) => {
  if (!(await projectOr404(req, res, "modify"))) return;
  const form = partage.safeParse(req.body);
  if (!form.success) return invalide(res);
  if (form.data.brouillon.portee === "metre-classe" && !partageClasseOuvert()) return void res.status(409).json({ error: "publication_classee_desactivee" });
  const auteur = req.user!.id;
  const p = identifiantProjet(req);
  const b = form.data.brouillon;
  // La mesure se fait sans verrou ; droits, Planche et bordereau sont relus sous verrou avant d'écrire.
  const f = await calculer(auteur, p, b, abandon(res));
  if (f.erreur) return refuser(res, f.erreur);
  if (f.empreinteApercu !== form.data.empreinteApercu) return refuser(res, { status: 409, error: "apercu_change" });
  const r = await db.transaction(async tx => {
    await lockProject(tx, p);
    const refus = projectAccessRefusal(await loadProjectAccess(p, auteur, tx), auteur, "modify");
    if (refus) return { refus } as const;
    const erreur = await refusPlancheChangee(tx, auteur, b);
    if (erreur) return { erreur } as const;
    const prix = await chargerPrix(tx, p, b.bordereau);
    if (prix?.sha256 !== f.vue.empreinteBordereau) return { erreur: { status: 409, error: "apercu_change" } } as const;
    const { postes, ...calcul } = f.vue.calcul;
    const meta = { ...f.vue, calcul };
    const i = await tx.execute<{ id: string; partageLe: Date }>(sql`
      INSERT INTO sandbox_chiffrage_estimatifs (projet_id, bordereau_revision, auteur_id, planche_id, planche_incarnation, planche_version, portee, calcule)
      VALUES (${p}, ${b.bordereau}::bigint, ${auteur}, ${b.planche}, ${b.incarnation}, ${b.version}, ${b.portee}, ${JSON.stringify(meta)}::jsonb)
      RETURNING id::text, partage_le AS "partageLe"`);
    const e = i.rows[0]!;
    const numerotes = postes.map((poste, ix) => ({ poste, source: b.affectations[ix]!.id }));
    await tx.execute(sql`
      INSERT INTO sandbox_chiffrage_affectations (estimatif_id, ordre, ligne_source, poste)
      SELECT ${e.id}::bigint, a.ordre::integer, a.objet->>'source', a.objet->'poste'
      FROM jsonb_array_elements(${JSON.stringify(numerotes)}::jsonb) WITH ORDINALITY AS a(objet, ordre)`);
    return { estimation: { ...e, ...f.vue, peutRetirer: true } } as const;
  });
  if ("refus" in r && r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if ("erreur" in r && r.erreur) return refuser(res, r.erreur);
  res.status(201).json(r);
});

sandboxChiffrageEstimatifsRouter.get("/", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const a = req.user!.id;
  const auteurRetire = refusRetraitAuteur(access, a) === null;
  const toutRetirer = access.role === "proprietaire" && auteurRetire;
  const { rows } = await pool.query<{
    id: string; partageLe: Date; calcule: { calcul: Omit<EstimationChiffrage, "postes"> };
    postes: EstimationChiffrage["postes"]; peutRetirer: boolean;
  }>(`
    SELECT e.id::text, e.partage_le AS "partageLe", e.calcule, (($2 AND e.auteur_id = $3) OR $4) AS "peutRetirer",
      (SELECT json_agg(a.poste ORDER BY a.ordre) FROM sandbox_chiffrage_affectations a WHERE a.estimatif_id = e.id) AS postes
    FROM sandbox_chiffrage_estimatifs e WHERE e.projet_id = $1 ORDER BY e.id DESC LIMIT 30`,
  [access.id, auteurRetire, a, toutRetirer]);
  res.json({ estimatifs: rows.map(({ calcule, postes, ...e }) => ({ ...e, ...calcule, calcul: { ...calcule.calcul, postes } })) });
});

type Instantane = {
  portee: PorteeChiffrage; bordereau: string; devise: string; date: string; empreinteBordereau: string;
  /** Absente d'une publication d'avant les surfaces par définition : ses chiffres restent, le lecteur le signale. */
  regleSurface?: number;
  calcul: Omit<EstimationChiffrage, "postes">;
};
type Publication = { id: string; calcule: Instantane; postes: { ligne: string; poste: EstimationChiffrage["postes"][number] }[] };
async function publication(q: Execute, projet: string, id: string, priv?: z.infer<typeof sourceExacte> & { auteur: string }) {
  const { rows } = await q.execute<Publication>(sql`
    SELECT e.id::text, e.calcule,
      (SELECT json_agg(json_build_object('ligne', a.ligne_source, 'poste', a.poste) ORDER BY a.ordre)
       FROM sandbox_chiffrage_affectations a WHERE a.estimatif_id = e.id) AS postes
    FROM sandbox_chiffrage_estimatifs e WHERE e.projet_id = ${projet} AND e.id = ${id}::bigint
    ${priv ? sql`AND e.auteur_id = ${priv.auteur} AND e.planche_id = ${priv.planche}
      AND e.planche_incarnation = ${priv.incarnation}::uuid AND e.planche_version = ${priv.version}` : sql``}
    FOR SHARE OF e`);
  return rows[0];
}

sandboxChiffrageEstimatifsRouter.get("/:id/csv", async (req, res) => {
  if (!(await projectOr404(req, res, "export"))) return;
  const id = revision.safeParse(req.params["id"]);
  if (!id.success) return manque(res);
  const projet = identifiantProjet(req), acteur = req.user!.id;
  const r = await db.transaction(async tx => {
    await lockProject(tx, projet);
    const refus = projectAccessRefusal(await loadProjectAccess(projet, acteur, tx), acteur, "export");
    if (refus) return { refus } as const;
    const p = await publication(tx, projet, id.data);
    if (!p?.postes?.length) return { absent: true } as const;
    return { csv: csvChiffragePublication({ id: p.id, ...p.calcule, calcul: { ...p.calcule.calcul, postes: p.postes.map(l => l.poste) } }) } as const;
  });
  if (r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (r.absent) return manque(res);
  res.setHeader("Content-Disposition", `attachment; filename="chiffrage-${id.data}.csv"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  return void res.type("text/csv").send(Buffer.from(r.csv, "utf8"));
});

sandboxChiffrageEstimatifsRouter.post("/comparaison-sources", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const c = sourceExacte.safeParse(req.body);
  if (!c.success) return invalide(res);
  const acteur = req.user!.id;
  const { planche, incarnation, version } = c.data;
  const r = await db.transaction(async tx => {
    await lockProject(tx, access.id);
    const refus = projectAccessRefusal(await loadProjectAccess(access.id, acteur, tx), acteur, "read");
    if (refus) return { refus } as const;
    const erreur = await refusPlancheChangee(tx, acteur, c.data);
    if (erreur) return { erreur } as const;
    const { rows } = await tx.execute<{ id: string; portee: PorteeChiffrage; bordereau: string }>(sql`
      SELECT id::text, portee, bordereau_revision::text AS bordereau
      FROM sandbox_chiffrage_estimatifs WHERE projet_id = ${access.id} AND auteur_id = ${acteur} AND planche_id = ${planche}
        AND planche_incarnation = ${incarnation}::uuid AND planche_version = ${version} ORDER BY id DESC LIMIT 30`);
    return { sources: rows } as const;
  });
  if (r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (r.erreur) return refuser(res, r.erreur);
  return void res.json({ sources: r.sources });
});

sandboxChiffrageEstimatifsRouter.post("/comparer", async (req, res) => {
  if (!(await projectOr404(req, res, "read"))) return;
  const c = demandeComparaison.safeParse(req.body);
  if (!c.success) return invalide(res);
  const projet = identifiantProjet(req), auteur = req.user!.id;
  // Ne divulgue que les résultats d'une Planche privée effectivement possédée par l'appelant.
  const source = await lirePlanche(auteur, c.data);
  if (source.erreur) return refuser(res, source.erreur);
  const p = await db.transaction(tx => publication(tx, projet, c.data.estimatif, { ...c.data, auteur }));
  if (!p?.postes?.length) return manque(res);
  const m = p.calcule;
  const prix = await chargerPrix(db, projet, m.bordereau);
  // Un bordereau qui n'est plus celui de l'estimatif : aucun coût calculé.
  const calcul = !prix || prix.sha256 !== m.empreinteBordereau || prix.devise !== m.devise || prix.date !== m.date ? { ok: true, colonnes: [] } as const
    : await comparerEstimatifAPart(auteur, source.modele, { portee: m.portee, calcul: m.calcul, postes: p.postes, prix: prix.prix }, { signal: abandon(res) });
  if (!calcul.ok) return refuser(res, refusAPart(calcul));
  // Pendant la mesure, le droit, la version ou l'estimatif ont pu changer : la réponse n'est rendue que s'ils tiennent encore.
  const r = await db.transaction(async tx => {
    await lockProject(tx, projet);
    const refus = projectAccessRefusal(await loadProjectAccess(projet, auteur, tx), auteur, "read");
    if (refus) return { refus } as const;
    const erreur = await refusPlancheChangee(tx, auteur, c.data);
    if (erreur) return { erreur } as const;
    if (!(await publication(tx, projet, c.data.estimatif, { ...c.data, auteur }))) return { erreur: { status: 404, error: "not_found" } } as const;
    return { comparaison: { devise: m.devise, colonnes: calcul.colonnes } } as const;
  });
  if (r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (r.erreur) return refuser(res, r.erreur);
  return void res.json(r.comparaison);
});

sandboxChiffrageEstimatifsRouter.delete("/:id", async (req, res) => {
  if (!(await projectOr404(req, res, "read"))) return;
  const id = revision.safeParse(req.params["id"]);
  if (!id.success) return manque(res);
  const p = identifiantProjet(req), auteur = req.user!.id;
  const r = await db.transaction(async tx => {
    await lockProject(tx, p);
    const access = await loadProjectAccess(p, auteur, tx);
    const refus = refusRetraitAuteur(access, auteur);
    if (refus) return { refus } as const;
    const del = await tx.execute(sql`
      DELETE FROM sandbox_chiffrage_estimatifs WHERE projet_id = ${p} AND id = ${id.data}::bigint
        AND (auteur_id = ${auteur} OR ${access?.role === "proprietaire"})`);
    // Pas le sien : un lecteur est refusé comme avant, qu'il existe ou non.
    if (del.rowCount !== 1) return { refus: projectAccessRefusal(access, auteur, "modify"), retire: false } as const;
    return { retire: true } as const;
  });
  if ("refus" in r && r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (!r.retire) return manque(res);
  res.status(204).end();
});
