/**
 * T12-2 · Jeux de contexte et gabarits (migration 0127). Un jeu est préparé dans l'onglet Cartes et importé par Studio 05 ;
 * un gabarit de l'administrateur GeoData le préremplit. Logique et validation dans le modèle (`jeu-contexte.ts`).
 *
 *   GET    /couches/:id/objets-emprise/compte?version&bbox[&propriete&valeurs]  → compte arrêté à la limite plus un
 *   GET    /contexte/gabarits                      → gabarits actifs (tous, archivés compris, pour l'administrateur)
 *   POST   /contexte/gabarits                      → créer (capacité gerer-gabarits-contexte)
 *   PUT    /contexte/gabarits/:id                  → enregistrer à révision attendue (409), archiver ou réactiver
 *   GET    /contexte/jeux                          → jeux de l'espace personnel
 *   GET    /contexte/jeux/:id                      → détail
 *   GET    /contexte/jeux/:id/etat                 → état de chaque couche, recompté maintenant (jamais stocké)
 *   POST   /contexte/jeux                          → créer
 *   PUT    /contexte/jeux/:id                      → enregistrer à révision attendue (409)
 *   DELETE /contexte/jeux/:id                      → supprimer
 *
 * Tenu côté serveur : une couche est lisible seulement si ses objets peuvent sortir de GeoData (`coucheLisibleEmprise`,
 * même 404 que la lecture par emprise) ; un compte ne lit jamais plus que la limite plus un ; une couche OpenStreetMap
 * est comptée depuis le cache des mailles, sans appel au fournisseur (une maille non lue donne « non évalué ») ; le site
 * privé n'est jamais désactivé : un jeu posé sous site privé le note, et son centre n'est rendu qu'au propriétaire.
 * Aucune coordonnée n'est écrite au journal.
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import {
  COUCHES_OSM_EMPRISE, LIMITES_LECTURE_EMPRISE, bornageCarre, centreRendu, coucheOsmDeId, etatCoucheJeu, maillesDeEmprise,
  reponseObjetsEmpriseOsm, resumeJeu, validerGabarit, validerJeu,
  type CompteObjets, type CoucheJeu, type EmpriseContexte, type GabaritContexte, type JeuContexte,
} from "@parcours/geodata-model";
import { capacites, erreur, espacePersonnel, introuvable, journal, requete, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { sitePriveActifCourant } from "../../lib/geodata/confidentialite.js";
import { stockagePg } from "../../lib/geodata/osm-emprise-pg.js";
import type { StockageOsm } from "../../lib/geodata/osm-emprise.js";
import { newUuidV7, RE_UUID } from "../../lib/ids.js";
import { coucheLisibleEmprise, lireEmprise } from "./objets-emprise.js";

export const jeuxContexteRouter = Router();

const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const revisionAttendue = z.number().int().min(1);
/** Gabarits et jeux : UUIDv7 ; tout autre identifiant est refusé avant la requête (404 ou motif de saisie). */
const identifiantJeu = z.string().regex(RE_UUID);

// ——— Comptes ———

/** Filtre lu de la requête de compte : `propriete` et `valeurs` (liste séparée par des virgules), ensemble ou pas du tout. */
export function lireFiltreRequete(propriete: string | undefined, valeurs: string | undefined): CoucheJeu["filtre"] | undefined {
  if (propriete === undefined && valeurs === undefined) return null;
  const liste = (valeurs ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const p = (propriete ?? "").trim();
  if (!p || p.length > 64 || liste.length < 1 || liste.length > 20 || liste.some((v) => v.length > 64)) return undefined;
  return { propriete: p, valeurs: liste };
}

type Filtre = CoucheJeu["filtre"];
const garde = (p: Record<string, unknown>, f: NonNullable<Filtre>) => f.valeurs.includes(String(p[f.propriete] ?? ""));

/**
 * Compte des objets d'une couche lisible dans l'emprise, arrêté à la limite plus un. `null` = couche non lisible (404).
 * Une propriété de filtre que la couche n'expose pas est refusée (`"filtre-refuse"`). Une couche OpenStreetMap est lue
 * dans le cache, sans appel au fournisseur : une maille non lue ou non évaluée donne « non évalué ».
 */
export async function compterObjets(userId: string, coucheId: string, version: string, emprise: EmpriseContexte, filtre: Filtre,
  stockage: StockageOsm = stockagePg, maintenant = new Date()): Promise<CompteObjets | null | "filtre-refuse"> {
  const max = LIMITES_LECTURE_EMPRISE.objetsMax;
  const osm = coucheOsmDeId(coucheId);
  if (osm) {
    if (filtre && !COUCHES_OSM_EMPRISE[osm].proprietesExposees.includes(filtre.propriete)) return "filtre-refuse";
    const mailles = maillesDeEmprise(emprise, 16) ?? [];
    // Le cache des mailles est déjà en mémoire (16 mailles au plus) : le compte se fait après filtre, sans borne de lecture.
    const r = reponseObjetsEmpriseOsm(osm, version, emprise, await stockage.lire(osm, mailles), Number.MAX_SAFE_INTEGER, maintenant);
    if (r.statut === 404) return null;
    if (r.statut === 409) return { etat: "non-evalue", motif: "maille-non-lue" };
    if (r.statut !== 200) return { etat: "non-evalue", motif: "emprise-refusee" };
    const objets = ((r.corps as { objets?: { proprietes?: Record<string, unknown> }[] }).objets ?? []);
    const n = filtre ? objets.filter((o) => garde(o.proprietes ?? {}, filtre)).length : objets.length;
    return { etat: "compte", nombre: Math.min(n, max), auDela: n > max };
  }
  const c = await coucheLisibleEmprise(userId, coucheId, version);
  if (!c) return null;
  if (c["raster"] !== null && c["raster"] !== undefined) return { etat: "non-evalue", motif: "couche-matricielle" };
  const exposees = Array.isArray(c["proprietes_exposees"]) ? (c["proprietes_exposees"] as unknown[]) : [];
  if (filtre && !exposees.includes(filtre.propriete)) return "filtre-refuse";
  const [ouest, sud, est, nord] = emprise;
  const [r] = await requete<{ n: string }>(
    `SELECT count(*) AS n FROM (SELECT 1 FROM geodata_objets
      WHERE couche_id = $1 AND geom && ST_MakeEnvelope($2, $3, $4, $5, 4326)
        AND ST_Intersects(geom, ST_MakeEnvelope($2, $3, $4, $5, 4326)) AND NOT ST_IsEmpty(geom)
        AND ($7::text IS NULL OR proprietes->>$7 = ANY($8::text[]))
      LIMIT $6) AS t`,
    [coucheId, ouest, sud, est, nord, max + 1, filtre?.propriete ?? null, filtre?.valeurs ?? []]);
  const n = Number(r?.n ?? 0);
  return { etat: "compte", nombre: Math.min(n, max), auDela: n > max };
}

const demandeCompte = z.strictObject({
  version: identifiant,
  bbox: z.string().max(120).transform((s) => s.split(",").map((v) => (v.trim() === "" ? Number.NaN : Number(v)))).pipe(
    z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()])),
  propriete: z.string().max(64).optional(),
  valeurs: z.string().max(1400).optional(),
});

jeuxContexteRouter.get("/couches/:id/objets-emprise/compte", async (req, res) => {
  const coucheId = identifiant.safeParse(req.params["id"]);
  const d = demandeCompte.safeParse(req.query);
  const emprise = d.success ? lireEmprise(d.data.bbox) : null;
  const filtre = d.success ? lireFiltreRequete(d.data.propriete, d.data.valeurs) : undefined;
  if (!coucheId.success || !d.success || !emprise || filtre === undefined) {
    return erreur(res, 400, "invalid_input", "Version, emprise (ouest,sud,est,nord en WGS 84, bornée) et filtre éventuel attendus.", { champs: ["version", "bbox", "propriete", "valeurs"] });
  }
  const r = await compterObjets(req.user!.id, coucheId.data, d.data.version, emprise, filtre);
  if (r === null) return introuvable(res);
  if (r === "filtre-refuse") return erreur(res, 400, "invalid_input", "Propriété de filtre non exposée par la couche.", { champs: ["propriete"] });
  res.setHeader("Cache-Control", "private, no-store");
  res.json(r);
});

// ——— Gabarits ———

const exiger = async (req: Request, res: Response, next: NextFunction) => {
  if (!(await capacites(req.user!.id)).has("gerer-gabarits-contexte")) {
    await journal(req.user!.id, "contexte.gabarit.refuse", req.path, "refus");
    return erreur(res, 403, "forbidden", "Rôle d'administrateur GeoData requis pour les gabarits de contexte.");
  }
  next();
};

type LigneGabarit = { id: string; nom: string; description: string; couches: unknown; cote_defaut_m: number; cote_max_m: number; etat: string; revision: number };
const COLONNES_GABARIT = "id, nom, description, couches, cote_defaut_m, cote_max_m, etat, revision";
const versGabarit = (l: LigneGabarit): GabaritContexte => ({
  id: l.id, nom: l.nom, description: l.description, couches: l.couches as GabaritContexte["couches"],
  coteDefautM: Number(l.cote_defaut_m), coteMaxM: Number(l.cote_max_m), etat: l.etat === "archive" ? "archive" : "actif", revision: Number(l.revision),
});
export async function lireGabarit(id: string, ex?: Executeur): Promise<GabaritContexte | null> {
  const [l] = await requete<LigneGabarit>(`SELECT ${COLONNES_GABARIT} FROM geodata_gabarits_contexte WHERE id = $1`, [id], ex);
  return l ? versGabarit(l) : null;
}

jeuxContexteRouter.get("/contexte/gabarits", async (req, res) => {
  const admin = (await capacites(req.user!.id)).has("gerer-gabarits-contexte");
  const lignes = await requete<LigneGabarit>(
    `SELECT ${COLONNES_GABARIT} FROM geodata_gabarits_contexte WHERE ($1 OR etat = 'actif') ORDER BY etat, lower(nom), id`, [admin]);
  res.json({ gabarits: lignes.map(versGabarit), administrateur: admin });
});

jeuxContexteRouter.post("/contexte/gabarits", exiger, async (req, res) => {
  const v = validerGabarit(req.body ?? {});
  if (!v.ok) return erreur(res, 400, "invalid_input", "Gabarit invalide.", { motifs: v.motifs });
  const id = newUuidV7();
  const g = v.gabarit;
  await requete(`INSERT INTO geodata_gabarits_contexte (id, nom, description, couches, cote_defaut_m, cote_max_m, cree_par)
    VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)`, [id, g.nom, g.description, JSON.stringify(g.couches), g.coteDefautM, g.coteMaxM, req.user!.id]);
  await journal(req.user!.id, "contexte.gabarit.cree", id, "succes");
  res.status(201).json(await lireGabarit(id));
});

jeuxContexteRouter.put("/contexte/gabarits/:id", exiger, async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  const { revisionAttendue: rev, etat, ...saisie } = (req.body ?? {}) as Record<string, unknown>;
  const r = revisionAttendue.safeParse(rev);
  if (!id.success) return introuvable(res);
  if (!r.success) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  if (etat !== undefined && etat !== "actif" && etat !== "archive") return erreur(res, 400, "invalid_input", "État : actif ou archive.", { champs: ["etat"] });
  const v = validerGabarit(saisie);
  if (!v.ok) return erreur(res, 400, "invalid_input", "Gabarit invalide.", { motifs: v.motifs });
  const g = v.gabarit;
  const lignes = await requete(`UPDATE geodata_gabarits_contexte SET nom = $3, description = $4, couches = $5::jsonb, cote_defaut_m = $6, cote_max_m = $7,
      etat = coalesce($8, etat), revision = revision + 1, modifie_le = now() WHERE id = $1 AND revision = $2 RETURNING id`,
    [id.data, r.data, g.nom, g.description, JSON.stringify(g.couches), g.coteDefautM, g.coteMaxM, etat ?? null]);
  if (!lignes.length) {
    const actuel = await lireGabarit(id.data);
    if (!actuel) return introuvable(res);
    await journal(req.user!.id, "contexte.gabarit.conflit", id.data, "refus", { attendue: r.data, courante: actuel.revision });
    return erreur(res, 409, "revision_conflict", "Le gabarit a été modifié depuis son ouverture : rechargez-le avant d'enregistrer.", { revisionCourante: actuel.revision, gabarit: actuel });
  }
  await journal(req.user!.id, "contexte.gabarit.enregistre", id.data, "succes");
  res.json(await lireGabarit(id.data));
});

// ——— Jeux ———

type LigneJeu = { id: string; nom: string; gabarit_id: string | null; lon: number; lat: number; origine_centre: string; cote_m: number;
  site_prive: boolean; revision: number; proprietaire_id: string; modifie_le: string };
const COLONNES_JEU = "id, nom, gabarit_id, ST_X(centre) AS lon, ST_Y(centre) AS lat, origine_centre, cote_m, site_prive, revision, proprietaire_id, modifie_le";

async function lireJeu(espaceId: string, id: string, userId: string, ex?: Executeur) {
  const [l] = await requete<LigneJeu>(`SELECT ${COLONNES_JEU} FROM geodata_jeux_contexte WHERE id = $1 AND espace_id = $2`, [id, espaceId], ex);
  if (!l) return null;
  const couches = await requete<{ couche_id: string; version_id: string; plafond: number; filtre: unknown }>(
    "SELECT couche_id, version_id, plafond, filtre FROM geodata_jeux_contexte_couches WHERE jeu_id = $1 ORDER BY rang", [id], ex);
  const jeu: JeuContexte = {
    nom: l.nom, gabaritId: l.gabarit_id, origineCentre: l.origine_centre === "site" ? "site" : "vue", coteM: Number(l.cote_m),
    centre: { repere: "geographic", longitude: Number(l.lon), latitude: Number(l.lat) },
    couches: couches.map((c) => ({ coucheId: c.couche_id, versionId: c.version_id, plafond: Number(c.plafond), filtre: (c.filtre ?? null) as Filtre })),
  };
  return { id: l.id, revision: Number(l.revision), sitePrive: l.site_prive, modifieLe: l.modifie_le, jeu,
    centre: centreRendu(jeu, l.site_prive, l.proprietaire_id === userId) };
}

/** Rendu public d'un jeu : le centre n'apparaît que s'il est rendu au compte (site privé). */
const rendu = (j: NonNullable<Awaited<ReturnType<typeof lireJeu>>>) => ({
  id: j.id, revision: j.revision, sitePrive: j.sitePrive, modifieLe: j.modifieLe,
  ...j.jeu, centre: j.centre,
});

/**
 * Contrôle serveur d'un jeu saisi : modèle (`validerJeu`, avec le gabarit désigné), puis chaque couche lisible à sa
 * version (même 404 qu'objets-emprise), et filtre sur une propriété exposée. `nouveau` : un gabarit archivé ne prépare
 * plus de nouveau jeu, mais un jeu existant qui le désigne déjà reste enregistrable.
 */
async function controlerJeu(userId: string, corps: unknown, gabaritAvant: string | null | undefined):
  Promise<{ ok: true; jeu: JeuContexte } | { ok: false; statut: 400 | 404; motifs?: readonly string[] }> {
  const brut = (corps ?? {}) as Record<string, unknown>;
  const gid = typeof brut["gabaritId"] === "string" ? brut["gabaritId"] : null;
  const gabarit = gid && RE_UUID.test(gid) ? await lireGabarit(gid) : null;
  const v = validerJeu(corps, gabarit, gabaritAvant === undefined || gabaritAvant !== gid);
  if (!v.ok) return { ok: false, statut: 400, motifs: v.motifs };
  for (const c of v.jeu.couches) {
    const r = await compterObjets(userId, c.coucheId, c.versionId, v.emprise, c.filtre);
    if (r === null) return { ok: false, statut: 404 };
    if (r === "filtre-refuse") return { ok: false, statut: 400, motifs: ["filtre-refuse"] };
  }
  return { ok: true, jeu: v.jeu };
}

async function ecrireCouches(ex: Executeur, jeuId: string, espaceId: string, couches: readonly CoucheJeu[]) {
  await ex.query("DELETE FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [jeuId]);
  for (const [i, c] of couches.entries()) {
    await ex.query(`INSERT INTO geodata_jeux_contexte_couches (jeu_id, espace_id, couche_id, version_id, plafond, filtre, rang)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`, [jeuId, espaceId, c.coucheId, c.versionId, c.plafond, c.filtre ? JSON.stringify(c.filtre) : null, i + 1]);
  }
}

const refus = (res: Response, r: { statut: 400 | 404; motifs?: readonly string[] }) =>
  r.statut === 404 ? introuvable(res) : erreur(res, 400, "invalid_input", "Jeu de contexte invalide.", { motifs: r.motifs ?? [] });

jeuxContexteRouter.get("/contexte/jeux", async (req, res) => {
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const lignes = await requete<{ id: string; nom: string; gabarit_id: string | null; origine_centre: string; cote_m: number; revision: number; modifie_le: string; couches: string }>(
    `SELECT j.id, j.nom, j.gabarit_id, j.origine_centre, j.cote_m, j.revision, j.modifie_le,
            (SELECT count(*) FROM geodata_jeux_contexte_couches k WHERE k.jeu_id = j.id) AS couches
       FROM geodata_jeux_contexte j WHERE j.espace_id = $1 ORDER BY j.modifie_le DESC, j.id`, [espaceId]);
  res.json({ jeux: lignes.map((l) => ({ id: l.id, nom: l.nom, gabaritId: l.gabarit_id, origineCentre: l.origine_centre, coteM: Number(l.cote_m),
    revision: Number(l.revision), modifieLe: l.modifie_le, couches: Number(l.couches) })) });
});

jeuxContexteRouter.get("/contexte/jeux/:id", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const j = await lireJeu((await espacePersonnel(req.user!.id)).id, id.data, req.user!.id);
  if (!j) return introuvable(res);
  res.json(rendu(j));
});

/** État de chaque couche, recompté maintenant ; une couche devenue illisible est « non évaluée », jamais révélée. */
jeuxContexteRouter.get("/contexte/jeux/:id/etat", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const j = await lireJeu((await espacePersonnel(req.user!.id)).id, id.data, req.user!.id);
  if (!j) return introuvable(res);
  const b = bornageCarre(j.jeu.centre, j.jeu.coteM);
  const couches = [];
  for (const c of j.jeu.couches) {
    const r = b.ok ? await compterObjets(req.user!.id, c.coucheId, c.versionId, b.emprise, c.filtre) : null;
    const compte: CompteObjets = r === null ? { etat: "non-evalue", motif: b.ok ? "couche-non-lisible" : b.motif }
      : r === "filtre-refuse" ? { etat: "non-evalue", motif: "filtre-refuse" } : r;
    couches.push({ coucheId: c.coucheId, versionId: c.versionId, etat: etatCoucheJeu(c, compte) });
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ id: j.id, revision: j.revision, emprise: j.centre && b.ok ? b.emprise : null, couches, resume: resumeJeu(couches.map((c) => c.etat)) });
});

jeuxContexteRouter.post("/contexte/jeux", async (req, res) => {
  const v = await controlerJeu(req.user!.id, req.body, undefined);
  if (!v.ok) return refus(res, v);
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const id = newUuidV7();
  const j = v.jeu;
  await transaction(async (client) => {
    await client.query(`INSERT INTO geodata_jeux_contexte (id, espace_id, proprietaire_id, nom, gabarit_id, centre, origine_centre, cote_m, site_prive)
      VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326), $8, $9, $10)`,
      [id, espaceId, req.user!.id, j.nom.trim(), j.gabaritId, j.centre.longitude, j.centre.latitude, j.origineCentre, j.coteM, sitePriveActifCourant()]);
    await ecrireCouches(client, id, espaceId, j.couches);
  });
  await journal(req.user!.id, "contexte.jeu.cree", id, "succes", { couches: j.couches.length });
  res.status(201).json(rendu((await lireJeu(espaceId, id, req.user!.id))!));
});

jeuxContexteRouter.put("/contexte/jeux/:id", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  const { revisionAttendue: rev, ...corps } = (req.body ?? {}) as Record<string, unknown>;
  const r = revisionAttendue.safeParse(rev);
  if (!id.success) return introuvable(res);
  if (!r.success) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const avant = await lireJeu(espaceId, id.data, req.user!.id);
  if (!avant) return introuvable(res);
  const v = await controlerJeu(req.user!.id, corps, avant.jeu.gabaritId);
  if (!v.ok) return refus(res, v);
  const j = v.jeu;
  const ecrit = await transaction(async (client) => {
    const lignes = await client.query(`UPDATE geodata_jeux_contexte SET nom = $4, gabarit_id = $5, centre = ST_SetSRID(ST_MakePoint($6, $7), 4326),
        origine_centre = $8, cote_m = $9, site_prive = site_prive OR $10, revision = revision + 1, modifie_le = now()
      WHERE id = $1 AND espace_id = $2 AND revision = $3 RETURNING id`,
      [id.data, espaceId, r.data, j.nom.trim(), j.gabaritId, j.centre.longitude, j.centre.latitude, j.origineCentre, j.coteM, sitePriveActifCourant()]);
    if (!lignes.rowCount) return false;
    await ecrireCouches(client, id.data, espaceId, j.couches);
    return true;
  });
  if (!ecrit) {
    const actuel = await lireJeu(espaceId, id.data, req.user!.id);
    if (!actuel) return introuvable(res);
    await journal(req.user!.id, "contexte.jeu.conflit", id.data, "refus", { attendue: r.data, courante: actuel.revision });
    return erreur(res, 409, "revision_conflict", "Le jeu de contexte a été modifié depuis son ouverture : rechargez-le avant d'enregistrer.", { revisionCourante: actuel.revision, jeu: rendu(actuel) });
  }
  await journal(req.user!.id, "contexte.jeu.enregistre", id.data, "succes", { couches: j.couches.length });
  res.json(rendu((await lireJeu(espaceId, id.data, req.user!.id))!));
});

jeuxContexteRouter.delete("/contexte/jeux/:id", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const lignes = await requete("DELETE FROM geodata_jeux_contexte WHERE id = $1 AND espace_id = $2 RETURNING id", [id.data, espaceId]);
  if (!lignes.length) return introuvable(res);
  await journal(req.user!.id, "contexte.jeu.supprime", id.data, "succes");
  res.status(204).end();
});
