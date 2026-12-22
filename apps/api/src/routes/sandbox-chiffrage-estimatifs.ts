/** F11.6b — aucun dessin privé n'est retourné aux lecteurs du projet. */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  affectationsMetreClasse, chiffrer, classementMetre, coutVarianteChiffrage, csvChiffragePublication, IDENTIFIANT_PLANCHE, lignesChiffrables, lireModelePlanche,
  modeleDeVariante, PORTEES_CHIFFRAGE, REGLE_SURFACE, surfaceAncienneRegle, variantesDuModele,
  type EstimationChiffrage, type PorteeChiffrage, type PrixChiffrage,
} from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404 } from "../lib/owned-project.js";
import { lignesMetreClasseHorsFil } from "../lib/metre-classe-calcul.js";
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
  affectations: z.array(z.object({ id: z.string().regex(/^classe:[0-9]{1,3}$/) }).strict()).min(1).max(300),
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

async function plancheExacte(q: Execute, acteur: string, c: z.infer<typeof sourceExacte>, verrouiller: boolean) {
  const r = await q.execute<{ version: number; incarnation: string; modele: unknown }>(sql`
    SELECT version, incarnation, modele FROM sandbox_planches WHERE proprietaire_id = ${acteur} AND id = ${c.planche}
    ${verrouiller ? sql`FOR SHARE` : sql``}`);
  const source = r.rows[0];
  if (!source) return { erreur: { status: 404, error: "not_found" } } as const;
  if (source.version !== c.version || source.incarnation !== c.incarnation) {
    return { erreur: { status: 409, error: "planche_changee" } } as const;
  }
  const modele = lireModelePlanche(source.modele);
  if (!modele) return { erreur: { status: 422, error: "portee_indisponible" } } as const;
  return { modele } as const;
}

/**
 * Métré classé : la Planche exacte est lue en texte, sans verrou ni transaction, puis mesurée dans un processus séparé
 * avec la garde de l'écran. Sa publication est fermée (`publication_classee_desactivee`) : rien d'autre ne le demande.
 */
async function mesurerClasse(q: Execute, acteur: string, c: Contexte, signal: AbortSignal | undefined) {
  const r = await q.execute<{ version: number; incarnation: string; modele: string }>(sql`
    SELECT version, incarnation, modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = ${acteur} AND id = ${c.planche}`);
  const source = r.rows[0];
  if (!source) return { erreur: { status: 404, error: "not_found" } } as const;
  if (source.version !== c.version || source.incarnation !== c.incarnation) return { erreur: { status: 409, error: "planche_changee" } } as const;
  const mesure = await lignesMetreClasseHorsFil(acteur, source.modele, signal ? { signal } : {});
  if (!mesure.ok) return { erreur: { status: mesure.motif === "portee_indisponible" ? 422 : 503, error: mesure.motif } } as const;
  return { lignes: mesure.lignes, seuilBaies: mesure.seuilBaies } as const;
}

/** Annulé quand le client ferme sa demande avant la réponse : un calcul que personne n'attend rend sa place. */
function abandon(res: Response): AbortSignal {
  const c = new AbortController();
  res.once("close", () => { if (!res.writableFinished) c.abort(); });
  return c.signal;
}

async function mesurer(q: Execute, acteur: string, c: Contexte, verrouiller: boolean, signal?: AbortSignal) {
  if (c.portee === "metre-classe" && !verrouiller) return mesurerClasse(q, acteur, c, signal);
  const source = await plancheExacte(q, acteur, c, verrouiller);
  if (source.erreur) return { erreur: source.erreur } as const;
  const lignes = lignesChiffrables(source.modele, c.portee);
  if (!lignes) return { erreur: { status: 422, error: "portee_indisponible" } } as const;
  return { lignes, seuilBaies: classementMetre(source.modele).seuilBaies ?? null } as const;
}

async function chargerPrix(q: Execute, projetId: string, bordereau: string) {
  const r = await q.execute<{ devise: string; date: string; sha256: string; prix: PrixChiffrage[] }>(sql`
    SELECT b.devise, to_char(b.date_source, 'YYYY-MM-DD') AS date, b.sha256, (
      SELECT json_agg(json_build_object('code', p.code, 'unite', p.unite, 'source', p.source, 'prixUnitaire', p.prix_unitaire::text)
                      ORDER BY p.ordre) FROM sandbox_chiffrage_prix p WHERE p.revision = b.revision
    ) AS prix FROM sandbox_chiffrage_bordereaux b WHERE b.projet_id = ${projetId} AND b.revision = ${bordereau}::bigint`);
  return r.rows[0];
}

async function calculer(q: Execute, acteur: string, projetId: string, b: Brouillon, verrouiller: boolean, signal?: AbortSignal) {
  const prix = await chargerPrix(q, projetId, b.bordereau);
  if (!prix) return { erreur: { status: 404, error: "not_found" } } as const;
  const mesure = await mesurer(q, acteur, b, verrouiller, signal);
  if (mesure.erreur) return { erreur: mesure.erreur } as const;
  const choix = b.portee === "metre-classe"
    ? affectationsMetreClasse(mesure.lignes, b.affectations.map(a => a.id))
    : b.affectations.map(({ libellePartage, ...a }) => libellePartage === undefined ? a : { ...a, libellePartage });
  if (!choix) return { erreur: { status: 422, error: "affectations_invalides" } } as const;
  const calcul = chiffrer(mesure.lignes, prix.prix, choix, b.coefficient);
  if (!calcul) return { erreur: { status: 422, error: "affectations_invalides" } } as const;
  const vue = { portee: b.portee, bordereau: b.bordereau, devise: prix.devise, date: prix.date, empreinteBordereau: prix.sha256,
    ...(b.portee === "metres" || b.portee === "metre-classe" ? { regleSurface: REGLE_SURFACE, seuilBaies: mesure.seuilBaies } : {}), calcul };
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
  const r = await mesurer(db, req.user!.id, c.data, false, abandon(res));
  if ("erreur" in r && r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json({ lignes: r.lignes.map(({ chemins: _chemins, ...l }) => l) });
});

sandboxChiffrageEstimatifsRouter.post("/apercu", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const b = brouillon.safeParse(req.body);
  if (!b.success) return invalide(res);
  const r = await calculer(db, req.user!.id, access.id, b.data, false, abandon(res));
  if ("erreur" in r && r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json(r);
});

sandboxChiffrageEstimatifsRouter.post("/", async (req, res) => {
  if (!(await projectOr404(req, res, "modify"))) return;
  const form = partage.safeParse(req.body);
  if (!form.success) return invalide(res);
  // F11.4 : le chiffrage classé se calcule et s'aperçoit, mais sa publication reste fermée jusqu'à la décision
  // d'activation (revue Codex C #835) ; refus avec motif, rien n'est écrit.
  if (form.data.brouillon.portee === "metre-classe") return void res.status(409).json({ error: "publication_classee_desactivee" });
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

type Instantane = {
  portee: PorteeChiffrage; bordereau: string; devise: string; date: string; empreinteBordereau: string;
  /** Absente d'une publication d'avant les surfaces par définition : ses chiffres restent, le lecteur le signale. */
  regleSurface?: number;
  /** Seuil des baies (m²) du calcul ; `null` = toutes déduites. Le changer dans la Planche ne modifie pas la publication. */
  seuilBaies?: number | null;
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
    const p = await plancheExacte(tx, acteur, c.data, true);
    if (p.erreur) return { erreur: p.erreur } as const;
    const { rows } = await tx.execute<{ id: string; portee: PorteeChiffrage; bordereau: string }>(sql`
      SELECT id::text, portee, bordereau_revision::text AS bordereau
      FROM sandbox_chiffrage_estimatifs WHERE projet_id = ${access.id} AND auteur_id = ${acteur} AND planche_id = ${planche}
        AND planche_incarnation = ${incarnation}::uuid AND planche_version = ${version} ORDER BY id DESC LIMIT 30`);
    return { sources: rows } as const;
  });
  if (r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json({ sources: r.sources });
});

sandboxChiffrageEstimatifsRouter.post("/comparer", async (req, res) => {
  if (!(await projectOr404(req, res, "read"))) return;
  const c = demandeComparaison.safeParse(req.body);
  if (!c.success) return invalide(res);
  const projet = identifiantProjet(req), auteur = req.user!.id;
  const r = await db.transaction(async tx => {
    await lockProject(tx, projet);
    const refus = projectAccessRefusal(await loadProjectAccess(projet, auteur, tx), auteur, "read");
    if (refus) return { refus } as const;
    const source = await plancheExacte(tx, auteur, c.data, true);
    if (source.erreur) return { erreur: source.erreur } as const;
    const p = await publication(tx, projet, c.data.estimatif, { ...c.data, auteur });
    if (!p?.postes?.length) return { erreur: { status: 404, error: "not_found" } } as const;
    const m = p.calcule;
    const prix = await chargerPrix(tx, projet, m.bordereau);
    const variantes = [null, ...variantesDuModele(source.modele).map(v => v.id)];
    // Ne divulgue que les résultats d'une Planche privée effectivement possédée par l'appelant.
    // Au-delà du budget, pas de coût calculé ni de colonne tronquée.
    if (variantes.length > 24 || !prix || prix.sha256 !== m.empreinteBordereau || prix.devise !== m.devise || prix.date !== m.date) {
      return { comparaison: { devise: m.devise, colonnes: [] } } as const;
    }
    const reference = lignesChiffrables(source.modele, m.portee);
    const affectations = p.postes.map(({ ligne, poste }) => ({
      id: ligne, unite: poste.unite, code: poste.code, lot: poste.lot, libellePartage: poste.libelle,
    }));
    const facteur = m.calcul.coefficient;
    const recalcule = reference && chiffrer(reference, prix.prix, affectations, facteur);
    const valide = recalcule && recalcule.total !== null && recalcule.nombre === recalcule.evalues &&
      recalcule.nombre === reference!.length &&
      isDeepStrictEqual(recalcule, { ...m.calcul, postes: p.postes.map(l => l.poste) });
    // Un estimatif d'avant la règle ne se recalcule plus à l'identique : le dire, plutôt que d'accuser sa couverture.
    const ancienneRegle = surfaceAncienneRegle(m.portee, m.regleSurface, p.postes.map(l => l.poste));
    const colonnes = variantes.map(variante => ({
      variante, ...(valide ? coutVarianteChiffrage(reference!, lignesChiffrables(modeleDeVariante(source.modele, variante), m.portee), prix.prix, affectations, facteur)
        : { montant: null, motif: ancienneRegle ? "regle-surface" : "couverture" }),
    }));
    return { comparaison: { devise: m.devise, colonnes } } as const;
  });
  if (r.refus) return void res.status(r.refus.status).json(r.refus.body);
  if (r.erreur) return void res.status(r.erreur.status).json({ error: r.erreur.error });
  return void res.json(r.comparaison);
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
