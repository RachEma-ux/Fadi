/** C2 D6 : l'indice est préparé dans la Planche mais seul le POST explicite produit un PDF figé. */
import { createHash, randomBytes } from "node:crypto";
import { Router, type Response } from "express";
import QRCode from "qrcode";
import { cadrerNuagesRevision, comparerInstantanesRevision, composerFeuille, etatsGabaritDocumentaire, hachuresTropDenses, IDENTIFIANT_PLANCHE, lireModelePlanche, pagesProcesVerbal, pdfFeuilles, relirePdf, type LibellesFeuille, type InstantaneRevision, type PrimitiveFeuille } from "@parcours/sandbox-planche-model";
import { ServiceRefuse, exigerUsage, sourcePubliee, terrainActive } from "../lib/geodata/terrain/services.js";
import { geodataActive } from "../lib/geodata/acces.js";
import { pool } from "../db/client.js";

const JETON = /^[A-Za-z0-9_-]{32}$/;
const nouveauJeton = () => randomBytes(24).toString("base64url");
const maxPdf = 5 * 1024 * 1024;
const editionsMaxParPlanche = 100;
const courants = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice",
  echelles: "Échelles", vueDessus: "Dessus", echelle: "ÉCHELLE {e}", mire: "Mire" } satisfies LibellesFeuille;

type Entree = { tentative: string; indice: string; version: number; organisation: string | null };
export function lireDemandeEdition(body: unknown): Entree | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const tentative = b["tentative"];
  const indice = typeof b["indice"] === "string" ? b["indice"].trim().normalize("NFC") : "";
  const version = b["version"];
  const organisation = b["organisation"] ?? null;
  if (typeof tentative !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(tentative) ||
      !indice || indice.length > 10 || /[\p{Cc}\p{Cf}]/u.test(indice) ||
      typeof version !== "number" || !Number.isSafeInteger(version) || version <= 0 || version > 2147483647 ||
      (organisation !== null && (typeof organisation !== "string" || !IDENTIFIANT_PLANCHE.test(organisation)))) return null;
  return { tentative, indice, version, organisation };
}

interface Edition {
  jeton: string; jeton_courant: string; nom: string; indice: string; sha256: string; version_planche: number;
  organisation_id: string | null; cree_le: Date; revoque_le: Date | null;
}
const fiche = (e: Edition) => ({ jeton: e.jeton, courant: e.jeton_courant, nom: e.nom, indice: e.indice,
  sha256: e.sha256, version: e.version_planche, creeLe: e.cree_le.toISOString(), revoqueLe: e.revoque_le?.toISOString() ?? null });
const ABSENT = { error: "edition_indisponible" };
const absent = (res: Response) => void res.status(404).json(ABSENT);
function tracerNuages(a: InstantaneRevision, b: InstantaneRevision, indice: string): PrimitiveFeuille[] {
  const ecarts = comparerInstantanesRevision(a, b);
  if (ecarts.genre !== "compare") return [];
  const traits: PrimitiveFeuille[] = [];
  for (const n of cadrerNuagesRevision(ecarts.ecarts, indice, b.largeur, b.hauteur)) {
    const [x0, y0, x1, y1] = n.cadre;
    const sommets = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    for (let k = 0; k < 4; k++) {
      const p = sommets[k]!, q = sommets[(k + 1) % 4]!;
      const dx = q.x - p.x, dy = q.y - p.y;
      const longueur = Math.hypot(dx, dy);
      const lobes = Math.max(1, Math.ceil(longueur / 5));
      let avant = p;
      for (let i = 1; i <= lobes * 4; i++) {
        const t = i / (lobes * 4);
        const bosse = Math.min(0.8, longueur / lobes / 3) * Math.abs(Math.sin(t * lobes * Math.PI));
        const apres = {
          x: Math.max(0, Math.min(b.largeur, p.x + t * dx + bosse * dy / longueur)),
          y: Math.max(0, Math.min(b.hauteur, p.y + t * dy - bosse * dx / longueur)),
        };
        traits.push({ genre: "trait", a: avant, b: apres, epaisseur: 0.35, calque: "habillage" });
        avant = apres;
      }
    }
    traits.push({ genre: "texte", x: x0, y: y0 > 3 ? y0 - 0.5 : y0 + 3, taille: 2.5, texte: indice, gras: true, calque: "habillage" });
  }
  return traits;
}
export const sandboxEditionsFeuillesRouter = Router();

sandboxEditionsFeuillesRouter.get("/editions-organisations", async (req, res) => {
  const r = await pool.query<{ id: string; nom: string }>(`SELECT DISTINCT o.id, o.name AS nom
    FROM organization_memberships m JOIN people p ON p.id = m.person_id JOIN organizations o ON o.id = m.organization_id
    WHERE p.user_id = $1 AND m.status = 'active' AND o.status = 'active' ORDER BY nom, id`, [req.user!.id]);
  res.json({ organisations: r.rows });
});

sandboxEditionsFeuillesRouter.get("/:id/feuilles/:feuille/editions", async (req, res) => {
  const { id, feuille } = req.params;
  if (!IDENTIFIANT_PLANCHE.test(id) || !IDENTIFIANT_PLANCHE.test(feuille)) return absent(res);
  const r = await pool.query<Edition>(`SELECT e.jeton, e.jeton_courant, e.nom, e.indice, e.sha256, e.version_planche,
      e.organisation_id, e.cree_le, e.revoque_le FROM sandbox_feuille_editions e
    WHERE e.proprietaire_id = $1 AND e.planche_id = $2 AND e.feuille_id = $3 ORDER BY e.ordre DESC`,
    [req.user!.id, id, feuille]);
  res.json({ editions: r.rows.map(fiche) });
});

sandboxEditionsFeuillesRouter.get("/:id/feuilles/:feuille/comparaison", async (req, res) => {
  const { id, feuille } = req.params;
  const { a, b } = req.query;
  if (!IDENTIFIANT_PLANCHE.test(id) || !IDENTIFIANT_PLANCHE.test(feuille) ||
      typeof a !== "string" || typeof b !== "string" || a === b || !JETON.test(a) || !JETON.test(b)) return absent(res);
  const r = await pool.query<{ jeton: string; indice: string; instantane: InstantaneRevision }>(
    `SELECT jeton, indice, instantane FROM sandbox_feuille_editions WHERE proprietaire_id = $1 AND planche_id = $2
      AND feuille_id = $3 AND jeton IN ($4, $5) AND revoque_le IS NULL`, [req.user!.id, id, feuille, a, b]);
  const avant = r.rows.find((e) => e.jeton === a);
  const apres = r.rows.find((e) => e.jeton === b);
  if (!avant || !apres) return absent(res);
  const c = comparerInstantanesRevision(avant.instantane, apres.instantane);
  res.json({ comparaison: c, indiceAvant: avant.indice, indiceApres: apres.indice,
    largeur: apres.instantane.largeur, hauteur: apres.instantane.hauteur,
    nuages: c.genre === "compare" ? cadrerNuagesRevision(c.ecarts, apres.indice, apres.instantane.largeur, apres.instantane.hauteur) : [] });
});

sandboxEditionsFeuillesRouter.post("/:id/feuilles/:feuille/editions", async (req, res) => {
  const { id, feuille } = req.params;
  if (!IDENTIFIANT_PLANCHE.test(id) || !IDENTIFIANT_PLANCHE.test(feuille)) return absent(res);
  const entree = lireDemandeEdition(req.body);
  if (!entree) return void res.status(400).json({ error: "invalid_input" });
  const auteur = req.user!.id;
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    // Verrou de ligne : même Planche, édition et modification/suppression concurrentes.
    const p = (await db.query<{ version: number; modele: unknown }>(`SELECT version, modele
      FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2 FOR UPDATE`, [auteur, id])).rows[0];
    if (!p) { await db.query("ROLLBACK"); return absent(res); }
    if (entree.organisation && !(await db.query(`SELECT 1 FROM organization_memberships m JOIN people p ON p.id = m.person_id
      JOIN organizations o ON o.id = m.organization_id
      WHERE p.user_id = $1 AND m.organization_id = $2 AND m.status = 'active' AND o.status = 'active'`,
    [auteur, entree.organisation])).rowCount) { await db.query("ROLLBACK"); return absent(res); }
    const precedente = (await db.query<Edition>(`SELECT jeton, jeton_courant, nom, indice, sha256, version_planche,
      organisation_id, cree_le, revoque_le FROM sandbox_feuille_editions
      WHERE proprietaire_id = $1 AND planche_id = $2 AND feuille_id = $3 AND tentative = $4`, [auteur, id, feuille, entree.tentative])).rows[0];
    if (precedente) {
      await db.query("COMMIT");
      if (precedente.revoque_le) return absent(res);
      if (precedente.indice !== entree.indice || precedente.version_planche !== entree.version || precedente.organisation_id !== entree.organisation)
        return void res.status(409).json({ error: "tentative_differente" });
      return void res.json(fiche(precedente));
    }
    const modele = p.version === entree.version ? lireModelePlanche(p.modele) : null;
    const f = modele?.annotations?.feuilles?.[feuille];
    if (!modele || !f || f.indice.trim().normalize("NFC") !== entree.indice) {
      await db.query("ROLLBACK");
      return void res.status(409).json({ error: "brouillon_non_enregistre" });
    }
    const compte = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM sandbox_feuille_editions
      WHERE proprietaire_id = $1 AND planche_id = $2`, [auteur, id])).rows[0]?.n ?? 0;
    if (compte >= editionsMaxParPlanche) {
      await db.query("ROLLBACK");
      return void res.status(409).json({ error: "limite_editions" });
    }
    const modificatif = f.gabaritDocumentaire?.type === "modificatif";
    const courant = await db.query<{ jeton_courant: string; instantane: InstantaneRevision }>(`SELECT jeton_courant, instantane FROM sandbox_feuille_editions
      WHERE proprietaire_id = $1 AND planche_id = $2 AND feuille_id = $3 AND organisation_id IS NOT DISTINCT FROM $4
        AND (NOT $5::boolean OR revoque_le IS NULL)
      ORDER BY ordre DESC LIMIT 1`, [auteur, id, feuille, entree.organisation, modificatif]);
    const nom = [f.numero, f.nom].filter(Boolean).join(" ");
    const attestationsTerrain = new Map<string, string>();
    if (f.gabaritDocumentaire?.type === "site" && geodataActive() && terrainActive()) {
      try {
        for (const version of f.gabaritDocumentaire.versionsSite ?? []) {
          const s = await sourcePubliee(db, version);
          exigerUsage(s, "export");
          if (entree.organisation) exigerUsage(s, "partage");
          // Ne remplace jamais une version retirée. Aucune donnée de la source refusée ne quitte ce service.
          attestationsTerrain.set(version, [s.titre, s.attribution].filter(Boolean).join(" · "));
        }
      } catch (err) {
        if (!(err instanceof ServiceRefuse)) throw err;
        await db.query("ROLLBACK");
        return void res.status(422).json({ error: "gabarit_incomplet" });
      }
    }
    const page = composerFeuille(modele, { ...f, indice: entree.indice }, { ...courants, attestationsTerrain }, true);
    const reference = courant.rows[0]?.instantane;
    const comparatifVerifie = modificatif && !!reference && !!page.revision &&
      comparerInstantanesRevision(reference, page.revision).genre === "compare";
    if (etatsGabaritDocumentaire(f, page.fenetres, comparatifVerifie ? new Set(["comparatif"]) : undefined).some(x => x.etat !== "prete")) {
      await db.query("ROLLBACK"); return void res.status(422).json({ error: "gabarit_incomplet" });
    }
    if (hachuresTropDenses([page])) { await db.query("ROLLBACK"); return void res.status(422).json({ error: "sortie_non_imprimable" }); }
    const ancien = courant.rows[0]?.instantane;
    const instantane = page.revision!;
    const nuages = ancien ? tracerNuages(ancien, instantane, entree.indice) : [];
    const pv = pagesProcesVerbal(modele,f,page);
    if (!pv.ok) { await db.query("ROLLBACK"); return void res.status(422).json({ error: "pv_source_indisponible" }); }
    const pdf = Buffer.from(pdfFeuilles([{ ...page, primitives: [...page.primitives, ...nuages] }, ...pv.pages], nom));
    const lu = relirePdf(pdf);
    if (!lu || lu.pages.length !== 1 + pv.pages.length || !lu.sansAjustement) {
      await db.query("ROLLBACK"); return void res.status(422).json({ error: "sortie_non_imprimable" });
    }
    if (pdf.byteLength > maxPdf) { await db.query("ROLLBACK"); return void res.status(413).json({ error: "pdf_trop_volumineux" }); }
    const sha = createHash("sha256").update(pdf).digest("hex");
    const r = await db.query<Edition>(`INSERT INTO sandbox_feuille_editions
      (proprietaire_id, planche_id, feuille_id, indice, tentative, version_planche, organisation_id, jeton, jeton_courant, nom, sha256, pdf, instantane)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
      ON CONFLICT (proprietaire_id, planche_id, feuille_id, indice) DO NOTHING RETURNING jeton, jeton_courant,
      nom, indice, sha256, version_planche, organisation_id, cree_le, revoque_le`, [
      auteur, id, feuille, entree.indice, entree.tentative, entree.version, entree.organisation, nouveauJeton(),
      courant.rows[0]?.jeton_courant ?? nouveauJeton(), nom, sha, pdf, JSON.stringify(instantane),
    ]);
    await db.query("COMMIT");
    if (!r.rows[0]) return void res.status(409).json({ error: "indice_deja_emis" });
    res.status(201).json(fiche(r.rows[0]));
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  } finally {
    db.release();
  }
});

sandboxEditionsFeuillesRouter.post("/editions/:jeton/revoquer", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query(`UPDATE sandbox_feuille_editions SET revoque_le = COALESCE(revoque_le, now())
    WHERE jeton = $1 AND proprietaire_id = $2`, [jeton, req.user!.id]);
  if (!r.rowCount) return absent(res);
  res.status(204).end();
});
sandboxEditionsFeuillesRouter.get("/editions/:jeton/fiche", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query<Edition>(`SELECT e.jeton, e.jeton_courant, e.nom, e.indice, e.sha256, e.version_planche,
      e.organisation_id, e.cree_le, e.revoque_le FROM sandbox_feuille_editions e
    WHERE e.jeton = $1 AND e.revoque_le IS NULL AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2)`, [jeton, req.user!.id]);
  if (!r.rows[0]) return absent(res);
  res.json(fiche(r.rows[0]));
});
sandboxEditionsFeuillesRouter.get("/editions/:jeton/pdf", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query<{ pdf: Buffer }>(`SELECT e.pdf FROM sandbox_feuille_editions e
    WHERE e.jeton = $1 AND e.revoque_le IS NULL AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2)`, [jeton, req.user!.id]);
  if (!r.rows[0]) return absent(res);
  // Ne sert ni HTML d'un tiers, ni miniature ou nom avant le contrôle.
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
  res.setHeader("Content-Disposition", 'inline; filename="feuille.pdf"');
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.type("application/pdf").send(r.rows[0].pdf);
});
sandboxEditionsFeuillesRouter.get("/editions-courantes/:jeton", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query<{ jeton: string; revoque_le: Date | null }>(`SELECT e.jeton, e.revoque_le
    FROM sandbox_feuille_editions e WHERE e.jeton_courant = $1 AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2) ORDER BY e.ordre DESC LIMIT 1`,
    [jeton, req.user!.id]);
  if (!r.rows[0] || r.rows[0].revoque_le) return absent(res);
  res.json({ jeton: r.rows[0].jeton });
});
sandboxEditionsFeuillesRouter.get("/editions-courantes/:jeton/qr", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query(`SELECT e.ordre FROM sandbox_feuille_editions e WHERE e.jeton_courant = $1 AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2) LIMIT 1`,
    [jeton, req.user!.id]);
  if (!r.rowCount) return absent(res);
  // L'URL est relative au déploiement : l'hôte configuré doit venir de la config de l'application, pas de Host.
  const base = process.env["APP_PUBLIC_URL"] ?? process.env["WEB_ORIGIN"]?.split(",")[0]?.trim() ?? "";
  let destination: URL;
  try { destination = new URL("/feuille-en-vigueur/" + jeton, base); } catch {
    return void res.status(503).json({ error: "adresse_publique_absente" });
  }
  if (destination.protocol !== "https:" && destination.hostname !== "localhost") return void res.status(503).json({ error: "adresse_publique_absente" });
  const png = await QRCode.toBuffer(destination.href, { type: "png", errorCorrectionLevel: "M" });
  res.type("image/png").send(png);
});
sandboxEditionsFeuillesRouter.get("/editions/:jeton/visas", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const r = await pool.query<{ visas: unknown }>(`SELECT (SELECT COALESCE(json_agg(
    json_build_object('auteur', v.auteur_id, 'decision', v.decision, 'note', v.note, 'date', v.cree_le)
    ORDER BY v.cree_le), '[]'::json) FROM sandbox_feuille_visas v WHERE v.edition_ordre = e.ordre) AS visas
    FROM sandbox_feuille_editions e WHERE e.jeton = $1 AND e.revoque_le IS NULL AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2)`,
    [jeton, req.user!.id]);
  if (!r.rows[0]) return absent(res);
  res.json(r.rows[0]);
});
sandboxEditionsFeuillesRouter.post("/editions/:jeton/visas", async (req, res) => {
  const { jeton } = req.params;
  if (!JETON.test(jeton)) return absent(res);
  const b = (req.body ?? {}) as Record<string, unknown>;
  const decision = b["decision"];
  const note = b["note"] ?? "";
  if ((decision !== "vise" && decision !== "a-revoir") || typeof note !== "string" || note.length > 1000)
    return void res.status(400).json({ error: "invalid_input" });
  const r = await pool.query<{ ecrit: boolean }>(`WITH visible AS (
      SELECT e.ordre FROM sandbox_feuille_editions e WHERE e.jeton = $1 AND e.revoque_le IS NULL AND EXISTS (SELECT 1 FROM sandbox_feuille_editions_lecteurs l WHERE l.ordre = e.ordre AND l.lecteur = $2)
    ), insertion AS (
      INSERT INTO sandbox_feuille_visas (edition_ordre, auteur_id, decision, note)
      SELECT ordre, $2, $3, $4 FROM visible ON CONFLICT (edition_ordre, auteur_id) DO NOTHING RETURNING edition_ordre
    ) SELECT EXISTS (SELECT 1 FROM insertion) AS ecrit FROM visible`, [jeton, req.user!.id, decision, note.trim()]);
  if (!r.rows[0]) return absent(res);
  if (!r.rows[0].ecrit) return void res.status(409).json({ error: "visa_deja_rendu" });
  res.status(201).end();
});
