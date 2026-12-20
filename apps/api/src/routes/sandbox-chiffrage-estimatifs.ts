/** F11.6b — aucun dessin privé n'est retourné aux lecteurs du projet. */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  chiffrer, IDENTIFIANT_PLANCHE, lignesChiffrables, lireModelePlanche, PORTEES_CHIFFRAGE,
  type EstimationChiffrage, type PrixChiffrage,
} from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404 } from "../lib/owned-project.js";
import { lockProject } from "../lib/step-rows.js";

const revision = z.string().refine(v => /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n);
const contexte = z.object({
  planche: z.string().regex(IDENTIFIANT_PLANCHE),
  incarnation: z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
  version: z.number().int().min(1).max(2147483647),
  portee: z.enum(PORTEES_CHIFFRAGE),
}).strict();
const texte = (n: number) => z.string().trim().min(1).max(n).regex(/^[^\u0000-\u001f\u007f]+$/u);
const brouillon = contexte.extend({
  bordereau: revision,
  coefficient: z.object({ valeur: z.string().max(25), motif: texte(240) }).strict().nullable(),
  affectations: z.array(z.object({
    id: z.string().regex(/^(bois|panneaux|locaux|metres):[0-9]{1,3}$/),
    unite: z.string().min(1).max(40), lot: texte(120), code: z.string().min(1).max(120).nullable(),
    libellePartage: texte(200).optional(),
  }).strict()).min(1).max(300),
}).strict();
const partage = z.object({ brouillon, confirmation: z.literal(true), empreinteApercu: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

type Contexte = z.infer<typeof contexte>;
type Brouillon = z.infer<typeof brouillon>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Execute = Pick<Tx, "execute">;
const invalide = (res: Response, error = "invalid_input") => void res.status(422).json({ error });
const manque = (res: Response) => void res.status(404).json({ error: "not_found" });
const identifiantProjet = (req: Request) => String(req.params["projectId"] ?? "");

async function mesurer(q: Execute, acteur: string, c: Contexte, verrouiller: boolean) {
  const r = await q.execute<{ version: number; incarnation: string; modele: unknown }>(sql`
    SELECT version, incarnation, modele FROM sandbox_planches WHERE proprietaire_id = ${acteur} AND id = ${c.planche}
    ${verrouiller ? sql`FOR SHARE` : sql``}`);
  const source = r.rows[0];
  if (!source) return { erreur: { status: 404, error: "not_found" } } as const;
  if (source.version !== c.version || source.incarnation !== c.incarnation) {
    return { erreur: { status: 409, error: "planche_changee" } } as const;
  }
  const modele = lireModelePlanche(source.modele);
  const lignes = modele ? lignesChiffrables(modele, c.portee) : null;
  if (!lignes) return { erreur: { status: 422, error: "portee_indisponible" } } as const;
  return { lignes } as const;
}

async function calculer(q: Execute, acteur: string, projetId: string, b: Brouillon, verrouiller: boolean) {
  const r = await q.execute<{ devise: string; date: string; sha256: string; prix: PrixChiffrage[] }>(sql`
    SELECT b.devise, to_char(b.date_source, 'YYYY-MM-DD') AS date, b.sha256, (
      SELECT json_agg(json_build_object('code', p.code, 'unite', p.unite, 'source', p.source, 'prixUnitaire', p.prix_unitaire::text)
                      ORDER BY p.ordre) FROM sandbox_chiffrage_prix p WHERE p.revision = b.revision
    ) AS prix FROM sandbox_chiffrage_bordereaux b WHERE b.projet_id = ${projetId} AND b.revision = ${b.bordereau}::bigint`);
  const prix = r.rows[0];
  if (!prix) return { erreur: { status: 404, error: "not_found" } } as const;
  const mesure = await mesurer(q, acteur, b, verrouiller);
  if (mesure.erreur) return mesure;
  const choix = b.affectations.map(({ libellePartage, ...a }) => libellePartage === undefined ? a : { ...a, libellePartage });
  const calcul = chiffrer(mesure.lignes, prix.prix, choix, b.coefficient);
  if (!calcul) return { erreur: { status: 422, error: "affectations_invalides" } } as const;
  const vue = { portee: b.portee, bordereau: b.bordereau, devise: prix.devise, date: prix.date, empreinteBordereau: prix.sha256, calcul };
  // Lie l'autorisation explicite à ce résultat et à ce dessin/compte/projet exacts, pas à une propriété d'accès.
  const empreinteApercu = createHash("sha256").update(JSON.stringify([projetId, acteur, b.planche, b.incarnation, b.version, b.affectations, vue])).digest("hex");
  return { vue, empreinteApercu } as const;
}

export const sandboxChiffrageEstimatifsRouter = Router({ mergeParams: true });
sandboxChiffrageEstimatifsRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

sandboxChiffrageEstimatifsRouter.post("/lignes", async (req, res) => {
  if (!(await projectOr404(req, res, "read"))) return;
  const c = contexte.safeParse(req.body);
  if (!c.success) return invalide(res);
  const r = await mesurer(db, req.user!.id, c.data, false);
  if ("erreur" in r && r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json({ lignes: r.lignes.map(({ chemins: _chemins, ...l }) => l) });
});

sandboxChiffrageEstimatifsRouter.post("/apercu", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const b = brouillon.safeParse(req.body);
  if (!b.success) return invalide(res);
  const r = await calculer(db, req.user!.id, access.id, b.data, false);
  if ("erreur" in r && r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json(r);
});

sandboxChiffrageEstimatifsRouter.post("/", async (req, res) => {
  if (!(await projectOr404(req, res, "modify"))) return;
  const form = partage.safeParse(req.body);
  if (!form.success) return invalide(res);
  const auteur = req.user!.id;
  const p = identifiantProjet(req);
  const b = form.data.brouillon;
  const r = await db.transaction(async tx => {
    await lockProject(tx, p);
    const refus = projectAccessRefusal(await loadProjectAccess(p, auteur, tx), auteur, "modify");
    if (refus) return { refus } as const;
    const f = await calculer(tx, auteur, p, b, true);
    if (f.erreur) return f;
    if (f.empreinteApercu !== form.data.empreinteApercu) return { erreur: { status: 409, error: "apercu_change" } } as const;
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
  if ("erreur" in r && r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  res.status(201).json(r);
});

sandboxChiffrageEstimatifsRouter.get("/", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const a = req.user!.id;
  const peutModifier = projectAccessRefusal(access, a, "modify") === null;
  const { rows } = await pool.query<{
    id: string; partageLe: Date; calcule: { calcul: Omit<EstimationChiffrage, "postes"> };
    postes: EstimationChiffrage["postes"]; peutRetirer: boolean;
  }>(`
    SELECT e.id::text, e.partage_le AS "partageLe", e.calcule, ($2 AND (e.auteur_id = $3 OR $4)) AS "peutRetirer",
      (SELECT json_agg(a.poste ORDER BY a.ordre) FROM sandbox_chiffrage_affectations a WHERE a.estimatif_id = e.id) AS postes
    FROM sandbox_chiffrage_estimatifs e WHERE e.projet_id = $1 ORDER BY e.id DESC LIMIT 30`,
  [access.id, peutModifier, a, access.role === "proprietaire"]);
  res.json({ estimatifs: rows.map(({ calcule, postes, ...e }) => ({ ...e, ...calcule, calcul: { ...calcule.calcul, postes } })) });
});

sandboxChiffrageEstimatifsRouter.delete("/:id", async (req, res) => {
  if (!(await projectOr404(req, res, "modify"))) return;
  const id = revision.safeParse(req.params["id"]);
  if (!id.success) return manque(res);
  const p = identifiantProjet(req), auteur = req.user!.id;
  const r = await db.transaction(async tx => {
    await lockProject(tx, p);
    const access = await loadProjectAccess(p, auteur, tx);
    const refus = projectAccessRefusal(access, auteur, "modify");
    if (refus) return { refus } as const;
    const del = await tx.execute(sql`
      DELETE FROM sandbox_chiffrage_estimatifs WHERE projet_id = ${p} AND id = ${id.data}::bigint
        AND (auteur_id = ${auteur} OR ${access?.role === "proprietaire"})`);
    return { retire: del.rowCount === 1 } as const;
  });
  if ("refus" in r && r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (!r.retire) return manque(res);
  res.status(204).end();
});
