/**
 * F11.6a, monté sous /projects/:projectId/sandbox/chiffrage/bordereaux.
 * POST ?date=AAAA-MM-JJ&devise=CHF : corps text/csv UTF-8 (pas de valeurs présumées).
 * GET / : dernières révisions et curseur ?avant=<revision> ; GET /:revision : prix qualifiés ;
 * GET /:revision/original : octets importés et droit d'export du projet.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import express, { Router, type ErrorRequestHandler, type NextFunction, type Request, type Response } from "express";
import { db, pool } from "../db/client.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404 } from "../lib/owned-project.js";
import {
  dateBordereauValide, deviseBordereauValide, ErreurBordereau, LIMITE_BORDEREAU_OCTETS, qualifierBordereauCsv,
  type PrixBordereau,
} from "../lib/sandbox-chiffrage-csv.js";
import { lockProject } from "../lib/step-rows.js";

interface Bordereau {
  revision: string;
  date: string;
  devise: string;
  sha256: string;
  nombreLignes: number;
  importeLe: Date;
}
const COLONNES = `b.revision::text, to_char(b.date_source, 'YYYY-MM-DD') AS date,
  b.devise, b.sha256, b.nombre_lignes AS "nombreLignes", b.importe_le AS "importeLe"`;
const LIMITE_PAGE = 50;

const revisionValide = (v: unknown): v is string =>
  typeof v === "string" && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;
const introuvable = (res: Response) => void res.status(404).json({ error: "not_found" });
const projet = (req: Request) => String(req.params["projectId"] ?? "");

export const sandboxChiffrageBordereauxRouter = Router({ mergeParams: true });
sandboxChiffrageBordereauxRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

sandboxChiffrageBordereauxRouter.get("/", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const avant = req.query["avant"];
  if (avant !== undefined && !revisionValide(avant)) return void res.status(400).json({ error: "invalid_input", champ: "avant" });
  const { rows } = await pool.query<Bordereau>(
    `SELECT ${COLONNES} FROM sandbox_chiffrage_bordereaux b
     WHERE b.projet_id = $1 AND ($2::bigint IS NULL OR b.revision < $2)
     ORDER BY b.revision DESC LIMIT $3`,
    [access.id, avant ?? null, LIMITE_PAGE + 1],
  );
  const bordereaux = rows.slice(0, LIMITE_PAGE);
  res.json({ bordereaux, avant: rows.length > LIMITE_PAGE ? bordereaux.at(-1)!.revision : null });
});

sandboxChiffrageBordereauxRouter.get("/:revision/original", async (req, res) => {
  const access = await projectOr404(req, res, "export");
  if (!access) return;
  const revision = req.params["revision"];
  if (!revisionValide(revision)) return introuvable(res);
  const { rows } = await pool.query<{ csv_original: Buffer }>(
    "SELECT csv_original FROM sandbox_chiffrage_bordereaux WHERE projet_id = $1 AND revision = $2",
    [access.id, revision],
  );
  const bordereau = rows[0];
  if (!bordereau) return introuvable(res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.attachment(`bordereau-${revision}.csv`).send(bordereau.csv_original);
});

sandboxChiffrageBordereauxRouter.get("/:revision", async (req, res) => {
  const access = await projectOr404(req, res, "read");
  if (!access) return;
  const revision = req.params["revision"];
  if (!revisionValide(revision)) return introuvable(res);
  const { rows } = await pool.query<Bordereau & { prix: PrixBordereau[] }>(
    `SELECT ${COLONNES}, (
        SELECT json_agg(json_build_object('code', p.code, 'libelle', p.libelle, 'unite', p.unite,
          'prixUnitaire', p.prix_unitaire::text, 'source', p.source) ORDER BY p.ordre)
        FROM sandbox_chiffrage_prix p WHERE p.revision = b.revision
      ) AS prix FROM sandbox_chiffrage_bordereaux b WHERE b.projet_id = $1 AND b.revision = $2`,
    [access.id, revision],
  );
  if (!rows[0]) return introuvable(res);
  res.json({ bordereau: rows[0] });
});

const erreurImport: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  const type = (error as { type?: string } | null)?.type;
  if (type === "entity.too.large") return void res.status(413).json({ error: "bordereau_invalide", motif: "taille" });
  if (type === "encoding.unsupported" || type === "charset.unsupported") return void res.status(415).json({ error: "format_csv_requis" });
  next(error);
};

sandboxChiffrageBordereauxRouter.post("/",
  async (req: Request, res: Response, next: NextFunction) => {
    if (!(await projectOr404(req, res, "modify"))) return;
    if (!req.is("text/csv")) return void res.status(415).json({ error: "format_csv_requis" });
    const date = req.query["date"], devise = req.query["devise"];
    if (!dateBordereauValide(date)) return void res.status(400).json({ error: "invalid_input", champ: "date" });
    if (!deviseBordereauValide(devise)) return void res.status(400).json({ error: "invalid_input", champ: "devise" });
    res.locals["metadataBordereau"] = { date, devise };
    next();
  },
  express.raw({ type: "text/csv", limit: LIMITE_BORDEREAU_OCTETS, inflate: false }),
  erreurImport,
  async (req: Request, res: Response) => {
    const octets = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    let prix: PrixBordereau[];
    try {
      prix = qualifierBordereauCsv(octets);
    } catch (erreur) {
      if (!(erreur instanceof ErreurBordereau)) throw erreur;
      return void res.status(erreur.motif === "taille" ? 413 : 422).json({
        error: "bordereau_invalide", motif: erreur.motif, ligne: erreur.ligne, champ: erreur.champ,
      });
    }

    const { date, devise } = res.locals["metadataBordereau"] as { date: string; devise: string };
    const empreinte = createHash("sha256").update(octets).digest("hex");
    const resultat = await db.transaction(async tx => {
      const projectId = projet(req);
      // Sérialise les imports du même projet, puis recharge les droits avant écriture.
      await lockProject(tx, projectId);
      const refus = projectAccessRefusal(await loadProjectAccess(projectId, req.user!.id, tx), req.user!.id, "modify");
      if (refus) return { refus };
      const r = await tx.execute<Bordereau & Record<string, unknown>>(sql`
        INSERT INTO sandbox_chiffrage_bordereaux AS b (projet_id, date_source, devise, csv_original, sha256, nombre_lignes)
        VALUES (${projectId}, ${date}::date, ${devise}, ${octets}, ${empreinte}, ${prix.length})
        RETURNING ${sql.raw(COLONNES)}`);
      const bordereau = r.rows[0]!;
      await tx.execute(sql`
        INSERT INTO sandbox_chiffrage_prix (revision, nombre_lignes, ordre, code, libelle, unite, prix_unitaire, source)
        SELECT ${bordereau.revision}::bigint, ${prix.length}, (p.ordinalite)::integer,
          p.objet->>'code', p.objet->>'libelle', p.objet->>'unite',
          (p.objet->>'prixUnitaire')::numeric, p.objet->>'source'
        FROM jsonb_array_elements(${JSON.stringify(prix)}::jsonb) WITH ORDINALITY AS p(objet, ordinalite)`);
      return { bordereau };
    });
    if (resultat.refus) return void res.status(resultat.refus.status).json(resultat.refus.body);
    res.status(201).json({ bordereau: resultat.bordereau });
  },
);
