/**
 * T12-2 · Jeux de contexte et gabarits (migration 0127). Un jeu est préparé dans l'onglet Cartes et importé par Studio 05 ;
 * un gabarit de l'administrateur GeoData le préremplit. Logique et validation dans le modèle (`jeu-contexte.ts`).
 *
 *   GET    /couches/:id/objets-emprise/compte?version&bbox[&propriete&valeurs]  → compte arrêté à la limite plus un
 *   GET    /contexte/gabarits                      → gabarits actifs ; à l'administrateur seul, archivés compris et nombre de jeux par gabarit
 *   POST   /contexte/gabarits                      → créer (capacité gerer-gabarits-contexte)
 *   PUT    /contexte/gabarits/:id                  → enregistrer à révision attendue (409), archiver ou réactiver
 *   GET    /contexte/jeux                          → jeux de l'espace personnel
 *   GET    /contexte/jeux/:id                      → détail
 *   GET    /contexte/jeux/:id/etat                 → état de chaque couche, recompté maintenant (jamais stocké)
 *   POST   /contexte/jeux                          → créer
 *   PUT    /contexte/jeux/:id                      → enregistrer à révision attendue (409)
 *   DELETE /contexte/jeux/:id                      → supprimer
 *   POST   /contexte/jeux/:id/import               → Studio 05 : objets des couches prêtes, recomptées (409, jamais partiel)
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
  COUCHES_OSM_EMPRISE, JEUX_CONTEXTE_MAX_PAR_ESPACE, LIMITES_LECTURE_EMPRISE, centreSite, MAILLES_MAX_EMPRISE_OSM, bornageCarre, centreRendu, coucheOsmDeId, etatCoucheJeu, lireFiltreClasse, roleCoucheContexte, type RoleCoucheContexte, maillesDeEmprise,
  couchesImportables, reponseObjetsEmpriseOsm, resumeJeu, selectionObjetsOsm, validerGabarit, validerJeu,
  type CompteObjets, type CoucheJeu, type EtatCoucheJeu, type EmpriseContexte, type FiltreClasse, type GabaritContexte, type GeometrieSite, type JeuContexte, type LectureFicheConnecteur,
} from "@parcours/geodata-model";
import { capacites, erreur, espacePersonnel, introuvable, journal, requete, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { sitePriveActifCourant } from "../../lib/geodata/confidentialite.js";
import { stockagePg } from "../../lib/geodata/osm-emprise-pg.js";
import { ficheOsm, type StockageOsm } from "../../lib/geodata/osm-emprise.js";
import { newUuidV7, RE_UUID } from "../../lib/ids.js";
import { coucheLisibleEmprise, demandeEmprise, filtreExpose, lireEmprise, objetsPublies, selectionEmprise } from "./objets-emprise.js";

export const jeuxContexteRouter = Router();

const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const revisionAttendue = z.number().int().min(1);
/** Gabarits et jeux : UUIDv7 ; tout autre identifiant est refusé avant la requête (404 ou motif de saisie). */
const identifiantJeu = z.string().regex(RE_UUID);

// ——— Comptes ———

type Filtre = FiltreClasse | null;

/**
 * Compte des objets d'une couche lisible dans l'emprise, arrêté à la limite plus un, par la même sélection que la
 * lecture des objets (`selectionEmprise`, `selectionObjetsOsm`) : même filtre, même limite. `null` = couche non lisible
 * (404). Une propriété de filtre que la couche n'expose pas est refusée (`"filtre-refuse"`). Une couche OpenStreetMap est
 * comptée dans le cache, sans appel au fournisseur : une maille non lue ou non évaluée donne « non évalué ». Le cache lu
 * est celui de l'espace du compte (GEO-OSM, cache par espace) : une maille lue par un autre espace est ici « non lue »,
 * exactement comme une maille jamais lue. Fiche de source non valide : couche non lisible (`null`).
 */
export async function compterObjets(userId: string, coucheId: string, version: string, emprise: EmpriseContexte, filtre: Filtre,
  stockage?: StockageOsm, maintenant = new Date(), fiche: LectureFicheConnecteur = ficheOsm()): Promise<CompteObjets | null | "filtre-refuse"> {
  const max = LIMITES_LECTURE_EMPRISE.objetsMax;
  const osm = coucheOsmDeId(coucheId);
  if (osm) {
    const mailles = maillesDeEmprise(emprise, MAILLES_MAX_EMPRISE_OSM) ?? [];
    // Filtre sur une propriété que la couche n'expose pas : refusé avant toute lecture du cache.
    if (!filtreExpose(filtre, COUCHES_OSM_EMPRISE[osm].proprietesExposees)) return "filtre-refuse";
    const st = stockage ?? stockagePg((await espacePersonnel(userId)).id);
    const r = selectionObjetsOsm(osm, version, emprise, await st.lire(osm, mailles), max, maintenant, fiche, filtre);
    if (r.statut === 404) return null;
    if (r.statut === 409) {
      // Emprises des mailles à lire (grille publique de 0,03°, dans le bornage que l'écran connaît déjà) : l'écran dit
      // « 2 zones non lues », les hachure sur la carte et propose de les lire.
      const zones = (Array.isArray(r.extra["mailles"]) ? r.extra["mailles"] : []).map((m) => (m as { emprise: EmpriseContexte }).emprise);
      return zones.length ? { etat: "non-evalue", motif: "maille-non-lue", zones } : { etat: "non-evalue", motif: "maille-non-lue" };
    }
    if (r.statut === 400) return r.extra["champs"] && (r.extra["champs"] as string[]).includes("propriete") ? "filtre-refuse" : { etat: "non-evalue", motif: "emprise-refusee" };
    if (r.statut !== 200) return { etat: "non-evalue", motif: "emprise-refusee" };
    return r.auDela ? { etat: "compte", nombre: max, auDela: true } : { etat: "compte", nombre: r.objets.length, auDela: false };
  }
  const c = await coucheLisibleEmprise(userId, coucheId, version);
  if (!c) return null;
  if (c["raster"] !== null && c["raster"] !== undefined) return { etat: "non-evalue", motif: "couche-matricielle" };
  if (!filtreExpose(filtre, c["proprietes_exposees"])) return "filtre-refuse";
  const sel = selectionEmprise(coucheId, emprise, filtre, max);
  const [r] = await requete<{ n: string }>(`SELECT count(*) AS n FROM (SELECT 1 ${sel.depuis} ${sel.limite}) AS t`, sel.valeurs);
  const n = Number(r?.n ?? 0);
  return { etat: "compte", nombre: Math.min(n, max), auDela: n > max };
}

jeuxContexteRouter.get("/couches/:id/objets-emprise/compte", async (req, res) => {
  const coucheId = identifiant.safeParse(req.params["id"]);
  const d = demandeEmprise.safeParse(req.query);
  const emprise = d.success ? lireEmprise(d.data.bbox) : null;
  const filtre = d.success ? lireFiltreClasse(d.data.propriete, d.data.valeurs) : undefined;
  if (!coucheId.success || !d.success || !emprise || filtre === undefined) {
    return erreur(res, 400, "invalid_input", "Version, emprise (ouest,sud,est,nord en WGS 84, bornée) et filtre éventuel attendus.", { champs: ["version", "bbox", "propriete", "valeurs"] });
  }
  const r = await compterObjets(req.user!.id, coucheId.data, d.data.version, emprise, filtre);
  if (r === null) return introuvable(res);
  if (r === "filtre-refuse") return erreur(res, 400, "invalid_input", "Propriété de filtre non exposée par la couche.", { champs: ["propriete"] });
  res.setHeader("Cache-Control", "private, no-store");
  // Un nombre tiré d'OSM porte l'attribution de la fiche de source (jamais de repli dans le code).
  res.json(coucheOsmDeId(coucheId.data) ? { ...r, attributionOsm: attributionFicheOsm() } : r);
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
  if (!admin) return void res.json({ gabarits: lignes.map(versGabarit), administrateur: false });
  // Écran de l'administrateur (T12-4) : nombre de jeux qui désignent chaque gabarit, tous espaces confondus — un compte,
  // jamais un jeu ni un espace ; un gabarit sans jeu est absent (lu « aucun jeu »).
  const usages = await requete<{ gabarit_id: string; n: string }>(
    "SELECT gabarit_id, count(*) AS n FROM geodata_jeux_contexte WHERE gabarit_id IS NOT NULL GROUP BY gabarit_id");
  res.json({ gabarits: lignes.map(versGabarit), administrateur: true, utilisations: Object.fromEntries(usages.map((u) => [u.gabarit_id, Number(u.n)])) });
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
  // L'écran renvoie le gabarit lu : `id` (s'il est celui de l'adresse) et `revision` sont acceptés et ignorés.
  const { revisionAttendue: rev, etat, id: idCorps, revision: _revision, ...saisie } = (req.body ?? {}) as Record<string, unknown>;
  const r = revisionAttendue.safeParse(rev);
  if (!id.success) return introuvable(res);
  if (idCorps !== undefined && idCorps !== id.data) return erreur(res, 400, "invalid_input", "Identifiant du corps différent de celui de l'adresse.", { champs: ["id"] });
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

type LigneJeu = { id: string; nom: string; gabarit_id: string | null; lon: number | null; lat: number | null; motif_centre: string | null;
  origine_centre: string; cote_m: number; site_prive: boolean; revision: number; proprietaire_id: string; modifie_le: string };
const COLONNES_JEU = "id, nom, gabarit_id, ST_X(centre) AS lon, ST_Y(centre) AS lat, motif_centre, origine_centre, cote_m, site_prive, revision, proprietaire_id, modifie_le";

/** Jeu lu : son centre est absent (`null`, avec `motifCentre`) si le site dont il venait a été supprimé. */
type JeuLu = Omit<JeuContexte, "centre"> & { centre: JeuContexte["centre"] | null };

async function lireJeu(espaceId: string, id: string, userId: string, ex?: Executeur) {
  const [l] = await requete<LigneJeu>(`SELECT ${COLONNES_JEU} FROM geodata_jeux_contexte WHERE id = $1 AND espace_id = $2`, [id, espaceId], ex);
  if (!l) return null;
  const couches = await requete<{ couche_id: string; version_id: string; plafond: number; filtre: unknown; titre_enregistre: string | null }>(
    "SELECT couche_id, version_id, plafond, filtre, titre_enregistre FROM geodata_jeux_contexte_couches WHERE jeu_id = $1 ORDER BY rang", [id], ex);
  const jeu: JeuLu = {
    nom: l.nom, gabaritId: l.gabarit_id, origineCentre: l.origine_centre === "site" ? "site" : "vue", coteM: Number(l.cote_m),
    centre: l.lon === null || l.lat === null ? null : { repere: "geographic", longitude: Number(l.lon), latitude: Number(l.lat) },
    couches: couches.map((c) => ({ coucheId: c.couche_id, versionId: c.version_id, plafond: Number(c.plafond), filtre: (c.filtre ?? null) as CoucheJeu["filtre"] })),
  };
  // T12-7 : nom de chaque couche à l'enregistrement, interne ; rendu seulement pour une couche vraiment retirée.
  const titresEnregistres = new Map(couches.flatMap((c) => c.titre_enregistre ? [[cleCouche(c.couche_id, c.version_id), c.titre_enregistre] as const] : []));
  return { id: l.id, revision: Number(l.revision), sitePrive: l.site_prive, modifieLe: l.modifie_le, jeu, motifCentre: l.motif_centre,
    centre: jeu.centre ? centreRendu({ centre: jeu.centre }, l.site_prive, l.proprietaire_id === userId) : null, titresEnregistres };
}

const cleCouche = (coucheId: string, versionId: string) => `${coucheId}@${versionId}`;

/**
 * T12-7 : couches du jeu vraiment retirées, avec leur nom enregistré. Retirée = plus aucune version publiée de cette
 * couche à cette version (catalogue de GeoData) ; pour une couche OSM, version qui n'est plus celle du connecteur. Une
 * couche qui existe encore mais que le compte ne peut plus lire n'est pas retirée : elle reste anonyme (aucune couche
 * privée d'un autre espace n'est révélée). Sans nom enregistré (jeu d'avant T12-7), rien n'est rendu.
 */
export async function couchesRetirees(couches: readonly { coucheId: string; versionId: string }[], titres: ReadonlyMap<string, string>, ex?: Executeur):
  Promise<Map<string, string>> {
  const avecTitre = couches.filter((c) => titres.has(cleCouche(c.coucheId, c.versionId)));
  const retirees = new Map<string, string>();
  if (!avecTitre.length) return retirees;
  const catalogue = avecTitre.filter((c) => !coucheOsmDeId(c.coucheId));
  const publiees = catalogue.length ? new Set((await requete<{ id: string; version_id: string }>(
    `SELECT c.id, c.version_id FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id
      WHERE c.id = ANY($1::text[]) AND v.etat = 'publiee'`, [catalogue.map((c) => c.coucheId)], ex)).map((l) => cleCouche(l.id, l.version_id))) : new Set<string>();
  for (const c of avecTitre) {
    const osm = coucheOsmDeId(c.coucheId);
    const presente = osm ? COUCHES_OSM_EMPRISE[osm]?.versionId === c.versionId : publiees.has(cleCouche(c.coucheId, c.versionId));
    if (!presente) retirees.set(c.coucheId, titres.get(cleCouche(c.coucheId, c.versionId))!);
  }
  return retirees;
}

/**
 * Rendu public d'un jeu : le centre n'apparaît que s'il est rendu au compte (site privé). T12-7 : `couchesRetirees`
 * (champ de lecture, ignoré au PUT) donne le nom enregistré des seules couches vraiment retirées.
 */
const rendu = async (j: NonNullable<Awaited<ReturnType<typeof lireJeu>>>) => ({
  id: j.id, revision: j.revision, sitePrive: j.sitePrive, modifieLe: j.modifieLe,
  ...j.jeu, centre: j.centre, motifCentre: j.motifCentre,
  couchesRetirees: [...(await couchesRetirees(j.jeu.couches, j.titresEnregistres))].map(([coucheId, titreEnregistre]) => ({ coucheId, titreEnregistre })),
});

/**
 * Contrôle serveur d'un jeu saisi : modèle (`validerJeu`, avec le gabarit désigné), puis chaque couche lisible à sa
 * version (même 404 qu'objets-emprise), et filtre sur une propriété exposée. `nouveau` : un gabarit archivé ne prépare
 * plus de nouveau jeu, mais un jeu existant qui le désigne déjà reste enregistrable.
 */
async function controlerJeu(userId: string, corps: unknown, gabaritAvant: string | null | undefined):
  Promise<{ ok: true; jeu: JeuContexte; titres: Map<string, string> } | { ok: false; statut: 400 | 404; motifs?: readonly string[] }> {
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
  // T12-7 : nom de chaque couche lu maintenant, avec les droits du compte (jamais celui de l'écran).
  const titres = new Map<string, string>();
  for (const c of v.jeu.couches) {
    const t = (await coucheLisible(userId, c.coucheId, c.versionId))?.titre.trim().slice(0, 200);
    if (t) titres.set(cleCouche(c.coucheId, c.versionId), t);
  }
  return { ok: true, jeu: v.jeu, titres };
}

/**
 * Corps d'un PUT : l'écran renvoie le jeu lu ; ses champs de lecture (`id`, `revision`, `sitePrive`, `modifieLe`,
 * `motifCentre`, `couchesRetirees`) sont ignorés. Un nom de couche n'est jamais pris de l'écran (T12-7).
 */
export function saisieDeCorps(corps: Record<string, unknown>, idAdresse: string): { ok: true; saisie: Record<string, unknown> } | { ok: false } {
  const { id, revision: _r, sitePrive: _s, modifieLe: _m, motifCentre: _c, couchesRetirees: _t, ...saisie } = corps;
  return id !== undefined && id !== idAdresse ? { ok: false } : { ok: true, saisie };
}

type Point = { readonly longitude: number; readonly latitude: number };
const TOLERANCE_CENTRE_DEGRES = 1e-7;
const proche = (a: Point, b: Point) => Math.abs(a.longitude - b.longitude) <= TOLERANCE_CENTRE_DEGRES && Math.abs(a.latitude - b.latitude) <= TOLERANCE_CENTRE_DEGRES;

/** Lien au site d'un jeu enregistré : site et centre d'origine pris de ce site (NULL sans lien). */
export interface LienSite { readonly siteId: string | null; readonly centreSite: Point | null }

/**
 * Centre écrit pour un jeu (règle R1 du coordinateur, 22.12.2026), pur :
 * 1. Tant que le centre envoyé reste au centre d'origine du site lié (à 10⁻⁷ degré près, comparé au centre d'origine et
 *    jamais à la dernière valeur), le lien est gardé et le centre d'origine est réécrit tel quel, quelle que soit
 *    l'origine envoyée : passer de « site » à « vue » sans bouger ne coupe pas le lien.
 *    Cas voulu : l'ancien centre renvoyé après un changement de géométrie du site répond 200 sans recentrer ; modifier
 *    un site ne déplace jamais un jeu, seul un recentrage explicite (nouveau centre du site envoyé) le fait.
 * 2. Sinon, origine « site » : le centre est celui du site actif, calculé par le serveur ; un centre envoyé différent est
 *    refusé (`site-change`), sans site actif (`site-introuvable`).
 * 3. Sinon (origine « vue », vrai déplacement) : centre envoyé, aucun lien.
 */
export function centreDuJeu(jeu: JeuContexte, avant: LienSite | null, siteActif: { id: string; centre: Point } | null):
  { ok: true; centre: Point; lien: LienSite } | { ok: false; motif: "site-introuvable" | "site-change" } {
  if (avant?.siteId && avant.centreSite && proche(jeu.centre, avant.centreSite)) return { ok: true, centre: avant.centreSite, lien: avant };
  if (jeu.origineCentre === "site") {
    if (!siteActif) return { ok: false, motif: "site-introuvable" };
    if (!proche(jeu.centre, siteActif.centre)) return { ok: false, motif: "site-change" };
    return { ok: true, centre: siteActif.centre, lien: { siteId: siteActif.id, centreSite: siteActif.centre } };
  }
  return { ok: true, centre: jeu.centre, lien: { siteId: null, centreSite: null } };
}

/**
 * Site actif de l'espace et son centre, calculé par le serveur avec la même fonction que l'écran (`centreSite`, sur la
 * géométrie à neuf décimales que l'écran reçoit) ; verrou FOR SHARE pris avant celui du jeu, dans l'ordre de la
 * suppression d'un site (site puis jeu).
 */
async function siteActifDe(ex: Executeur, espaceId: string): Promise<{ id: string; centre: Point } | null> {
  const [s] = await requete<{ id: string; g: string }>(
    "SELECT id, ST_AsGeoJSON(geom, 9) AS g FROM geodata_sites WHERE espace_id = $1 AND actif FOR SHARE", [espaceId], ex);
  if (!s) return null;
  const c = centreSite({ repere: "geographic", ...(JSON.parse(s.g) as object) } as GeometrieSite);
  return { id: s.id, centre: { longitude: c.lon, latitude: c.lat } };
}

export class RefusJeu extends Error {
  constructor(readonly statut: 400 | 404 | 409, readonly motifs: readonly string[] = []) { super("refus"); }
}

/**
 * Dans la transaction d'écriture : le gabarit désigné est relu en entier et verrouillé (FOR SHARE : son archivage ou sa
 * révision attend), puis le jeu est revalidé contre lui. Un gabarit archivé ne peut plus être rattaché, sauf au jeu qui
 * le désignait déjà (`gabaritAvant`, relu sous verrou) ; un côté maximal abaissé entre-temps est vu.
 */
export async function verifierGabarit(ex: Executeur, jeu: JeuContexte, gabaritAvant: string | null | undefined): Promise<void> {
  if (jeu.gabaritId === null) return;
  const [l] = await requete<LigneGabarit>(`SELECT ${COLONNES_GABARIT} FROM geodata_gabarits_contexte WHERE id = $1 FOR SHARE`, [jeu.gabaritId], ex);
  if (!l) throw new RefusJeu(400, ["gabarit-introuvable"]);
  const v = validerJeu(jeu, versGabarit(l), gabaritAvant !== jeu.gabaritId);
  if (!v.ok) throw new RefusJeu(400, v.motifs);
}

/**
 * Couches d'un jeu réécrites. T12-7 : nom enregistré = celui lu à cet enregistrement ; à défaut (couche non relue), celui
 * déjà gardé pour la même couche à la même version : une modification qui ne touche pas une couche ne l'efface pas.
 */
async function ecrireCouches(ex: Executeur, jeuId: string, espaceId: string, couches: readonly CoucheJeu[], titres: ReadonlyMap<string, string>) {
  const avant = new Map((await requete<{ couche_id: string; version_id: string; titre_enregistre: string | null }>(
    "SELECT couche_id, version_id, titre_enregistre FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [jeuId], ex))
    .map((l) => [cleCouche(l.couche_id, l.version_id), l.titre_enregistre]));
  await ex.query("DELETE FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [jeuId]);
  for (const [i, c] of couches.entries()) {
    const cle = cleCouche(c.coucheId, c.versionId);
    await ex.query(`INSERT INTO geodata_jeux_contexte_couches (jeu_id, espace_id, couche_id, version_id, plafond, filtre, rang, titre_enregistre)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [jeuId, espaceId, c.coucheId, c.versionId, c.plafond, c.filtre ? JSON.stringify(c.filtre) : null, i + 1, titres.get(cle) ?? avant.get(cle) ?? null]);
  }
}

const refus = (res: Response, r: { statut: 400 | 404; motifs?: readonly string[] }) =>
  r.statut === 404 ? introuvable(res) : erreur(res, 400, "invalid_input", "Jeu de contexte invalide.", { motifs: r.motifs ?? [] });

jeuxContexteRouter.get("/contexte/jeux", async (req, res) => {
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const lignes = await requete<{ id: string; nom: string; gabarit_id: string | null; origine_centre: string; cote_m: number; revision: number; modifie_le: string; couches: string }>(
    `SELECT j.id, j.nom, j.gabarit_id, j.origine_centre, j.cote_m, j.revision, j.modifie_le,
            (SELECT count(*) FROM geodata_jeux_contexte_couches k WHERE k.jeu_id = j.id) AS couches
       FROM geodata_jeux_contexte j WHERE j.espace_id = $1 ORDER BY j.modifie_le DESC, j.id LIMIT $2`, [espaceId, JEUX_CONTEXTE_MAX_PAR_ESPACE]);
  res.json({ jeux: lignes.map((l) => ({ id: l.id, nom: l.nom, gabaritId: l.gabarit_id, origineCentre: l.origine_centre, coteM: Number(l.cote_m),
    revision: Number(l.revision), modifieLe: l.modifie_le, couches: Number(l.couches) })) });
});

jeuxContexteRouter.get("/contexte/jeux/:id", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const j = await lireJeu((await espacePersonnel(req.user!.id)).id, id.data, req.user!.id);
  if (!j) return introuvable(res);
  res.json(await rendu(j));
});

/**
 * Titre et rôle d'une couche lisible par ce compte (T12-5, liste de Studio 05 ; T12-6, rôle pour la Planche) ; `null`
 * sinon : une couche illisible reste anonyme et sans rôle.
 */
async function coucheLisible(userId: string, coucheId: string, versionId: string): Promise<{ titre: string; role: RoleCoucheContexte } | null> {
  const osm = coucheOsmDeId(coucheId);
  if (osm) {
    const d = COUCHES_OSM_EMPRISE[osm];
    return d.versionId === versionId ? { titre: d.titre, role: osm === "voirie" || osm === "bati"
      ? roleCoucheContexte({ typeGeometrie: d.typeGeometrie, proprietesExposees: d.proprietesExposees, qualifiee: true })
      // Végétation et eau : ni voirie ni bâti, jamais proposées comme tels à la Planche.
      : { declare: null, compatibles: [] } } : null;
  }
  const c = await coucheLisibleEmprise(userId, coucheId, versionId);
  if (typeof c?.["couche_titre"] !== "string") return null;
  return { titre: c["couche_titre"], role: roleCoucheContexte({ typeGeometrie: c["type_geometrie"],
    proprietesExposees: Array.isArray(c["proprietes_exposees"]) ? c["proprietes_exposees"] : [], qualifiee: c["qualification"] === "qualifiee" }) };
}

/** Bornage et état de chaque couche d'un jeu lu, recomptés maintenant ; une couche devenue illisible est « non évaluée ». */
/** Attribution et liens de la fiche de source OSM, seulement si elle est valide ; sinon `null`. */
function attributionFicheOsm(): { attribution: string; liens: { copyright: string; correction: string } } | null {
  const fiche = ficheOsm();
  return fiche.etat === "valide" ? { attribution: fiche.fiche.attribution, liens: { copyright: fiche.fiche.liens.copyright, correction: fiche.fiche.liens.correction } } : null;
}

async function etatsDuJeu(userId: string, j: NonNullable<Awaited<ReturnType<typeof lireJeu>>>) {
  const b = j.jeu.centre ? bornageCarre(j.jeu.centre, j.jeu.coteM) : { ok: false as const, motif: j.motifCentre ?? "centre-invalide" };
  const couches: { coucheId: string; versionId: string; titre: string | null; titreEnregistre: string | null; role: RoleCoucheContexte | null; etat: EtatCoucheJeu }[] = [];
  const retirees = await couchesRetirees(j.jeu.couches, j.titresEnregistres);
  for (const c of j.jeu.couches) {
    const r = b.ok ? await compterObjets(userId, c.coucheId, c.versionId, b.emprise, c.filtre) : null;
    const compte: CompteObjets = r === null ? { etat: "non-evalue", motif: b.ok ? "couche-non-lisible" : b.motif }
      : r === "filtre-refuse" ? { etat: "non-evalue", motif: "filtre-refuse" } : r;
    const l = await coucheLisible(userId, c.coucheId, c.versionId);
    // T12-7 : nom enregistré seulement pour une couche vraiment retirée et non lue maintenant.
    couches.push({ coucheId: c.coucheId, versionId: c.versionId, titre: l?.titre ?? null, titreEnregistre: l ? null : retirees.get(c.coucheId) ?? null,
      role: l?.role ?? null, etat: etatCoucheJeu(c, compte) });
  }
  // Attribution OpenStreetMap : celle de la fiche de source, dès qu'une couche OSM figure au jeu (un nombre tiré d'OSM
  // est montré, comptage compris) ; aucune valeur de repli dans le code (GEO-OSM P3-1).
  const attributionOsm = j.jeu.couches.some((c) => coucheOsmDeId(c.coucheId)) ? attributionFicheOsm() : null;
  return { emprise: j.centre && b.ok ? b.emprise : null, couches, resume: resumeJeu(couches.map((c) => c.etat)), attributionOsm };
}

/** État de chaque couche, recompté maintenant ; une couche devenue illisible est « non évaluée », jamais révélée. */
jeuxContexteRouter.get("/contexte/jeux/:id/etat", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const j = await lireJeu((await espacePersonnel(req.user!.id)).id, id.data, req.user!.id);
  if (!j) return introuvable(res);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ id: j.id, revision: j.revision, ...(await etatsDuJeu(req.user!.id, j)) });
});

// ——— Import par Studio 05 (T12-5) ———

/**
 * Corps du refus d'import « etat-change » (409) : état recompté et, dès qu'une couche OSM figure au jeu, l'attribution
 * de la fiche de source. L'attribution est une obligation de licence : elle reste dans tous les états, refus compris.
 */
export function corpsRefusEtatChange<C, R, A>(coucheIds: readonly string[], revision: number, etat: { readonly couches: C; readonly resume: R; readonly attributionOsm: A }) {
  return { coucheIds, revision, couches: etat.couches, resume: etat.resume, attributionOsm: etat.attributionOsm };
}

const demandeImport = z.strictObject({
  revisionAttendue,
  couches: z.array(z.strictObject({ coucheId: identifiant, versionId: identifiant })).min(1).max(50),
});

/**
 * Décision d'import, pure : chaque couche demandée doit appartenir au jeu (sinon 400, même couche demandée deux fois
 * aussi) et être prête au recompte fait juste avant (sinon 409 : jamais d'import partiel, l'écran reçoit l'état courant).
 * Rend les couches du jeu à lire, dans l'ordre du jeu.
 */
export function decisionImport<T extends { readonly coucheId: string; readonly versionId: string }>(demandees: readonly { coucheId: string; versionId: string }[],
  couches: readonly T[], etats: ReadonlyMap<string, EtatCoucheJeu>):
  { ok: true; couches: T[] } | { ok: false; statut: 400; motif: "couche-hors-jeu" | "couche-en-double" } | { ok: false; statut: 409; motif: "etat-change"; coucheIds: string[] } {
  const cles = demandees.map((d) => `${d.coucheId}@${d.versionId}`);
  if (new Set(demandees.map((d) => d.coucheId)).size !== demandees.length) return { ok: false, statut: 400, motif: "couche-en-double" };
  const retenues = couches.filter((c) => cles.includes(`${c.coucheId}@${c.versionId}`));
  if (retenues.length !== demandees.length) return { ok: false, statut: 400, motif: "couche-hors-jeu" };
  const { importables } = couchesImportables(retenues, etats);
  if (importables.length !== retenues.length) {
    return { ok: false, statut: 409, motif: "etat-change", coucheIds: retenues.filter((c) => !importables.includes(c)).map((c) => c.coucheId) };
  }
  return { ok: true, couches: retenues };
}

/**
 * Import d'un jeu par Studio 05 : à la révision vue (409 sinon), chaque couche demandée est recomptée maintenant et doit
 * être prête ; ses objets sont lus au plus à son plafond, avec la provenance de la version. Si une seule couche ne tient
 * plus (dépassement, non évaluée, plafond franchi entre le compte et la lecture), 409 avec l'état courant et aucun objet :
 * jamais d'import partiel. Lecture seule ; le journal ne garde ni centre ni emprise.
 */
jeuxContexteRouter.post("/contexte/jeux/:id/import", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  if (!id.success) return introuvable(res);
  const d = demandeImport.safeParse(req.body);
  if (!d.success) return erreur(res, 400, "invalid_input", "Révision attendue et couches à importer attendues.", { champs: ["revisionAttendue", "couches"] });
  const userId = req.user!.id;
  const j = await lireJeu((await espacePersonnel(userId)).id, id.data, userId);
  if (!j) return introuvable(res);
  if (j.revision !== d.data.revisionAttendue) {
    await journal(userId, "contexte.jeu.import.refuse", id.data, "refus", { motif: "revision" });
    return erreur(res, 409, "revision_conflict", "Le jeu a été modifié dans GeoData depuis son ouverture : rechargez-le avant d'importer.", { revisionCourante: j.revision });
  }
  const etat = await etatsDuJeu(userId, j);
  const conflit = async (coucheIds: readonly string[]) => {
    await journal(userId, "contexte.jeu.import.refuse", id.data, "refus", { motif: "etat-change", couches: coucheIds.length });
    return erreur(res, 409, "etat-change", "Une couche n'est plus prête : rien n'est importé. Les états ont été recomptés.",
      corpsRefusEtatChange(coucheIds, j.revision, etat));
  };
  const decision = decisionImport(d.data.couches, j.jeu.couches, new Map(etat.couches.map((c) => [c.coucheId, c.etat])));
  if (!decision.ok && decision.statut === 400) return erreur(res, 400, "invalid_input", "Couche à importer absente du jeu, ou demandée deux fois.", { motifs: [decision.motif] });
  if (!decision.ok) return conflit(decision.coucheIds);
  if (!etat.emprise) return conflit(decision.couches.map((c) => c.coucheId));
  const lues: Record<string, unknown>[] = [];
  let objets = 0;
  // Cache OSM de l'espace du demandeur seulement (GEO-OSM) ; attribution et licence de la fiche de source.
  const stockage = decision.couches.some((c) => coucheOsmDeId(c.coucheId)) ? stockagePg((await espacePersonnel(userId)).id) : null;
  for (const c of decision.couches) {
    const osm = coucheOsmDeId(c.coucheId);
    if (osm) {
      const mailles = maillesDeEmprise(etat.emprise, MAILLES_MAX_EMPRISE_OSM) ?? [];
      const r = reponseObjetsEmpriseOsm(osm, c.versionId, etat.emprise, await stockage!.lire(osm, mailles), c.plafond, new Date(), ficheOsm(), c.filtre);
      if (r.statut !== 200) return conflit([c.coucheId]);
      objets += Array.isArray(r.corps["objets"]) ? r.corps["objets"].length : 0;
      lues.push({ ...r.corps, plafond: c.plafond, filtre: c.filtre });
      continue;
    }
    const lisible = await coucheLisibleEmprise(userId, c.coucheId, c.versionId);
    const corps = lisible ? await objetsPublies(lisible, c.coucheId, c.versionId, etat.emprise, c.filtre, c.plafond) : "au-dela";
    if (corps === "au-dela") return conflit([c.coucheId]);
    objets += corps.objets.length;
    lues.push({ ...corps, plafond: c.plafond, filtre: c.filtre });
  }
  await journal(userId, "contexte.jeu.importe", id.data, "succes", { couches: lues.length, objets });
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ jeu: { id: j.id, revision: j.revision, nom: j.jeu.nom }, lueLe: new Date().toISOString(), couches: lues });
});

jeuxContexteRouter.post("/contexte/jeux", async (req, res) => {
  const v = await controlerJeu(req.user!.id, req.body, undefined);
  if (!v.ok) return refus(res, v);
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const id = newUuidV7();
  const j = v.jeu;
  try {
    await transaction(async (client) => {
      // Plafond par espace, compté sous un verrou consultatif propre aux jeux de l'espace : deux créations simultanées ne le
      // dépassent pas, sans verrouiller la ligne de l'espace (aucun import concurrent bloqué). Une création qui croise la
      // suppression du compte peut encore être interrompue par PostgreSQL (interblocage détecté, l'une des deux échoue et
      // rien n'est écrit à moitié) : rare, sans effet sur les données, la création est simplement à refaire.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('geodata_jeux_contexte:' || $1, 0))", [espaceId]);
      const [n] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_jeux_contexte WHERE espace_id = $1", [espaceId], client);
      if (Number(n?.n ?? 0) >= JEUX_CONTEXTE_MAX_PAR_ESPACE) throw new RefusJeu(409, ["plafond-de-jeux"]);
      const site = j.origineCentre === "site" ? await siteActifDe(client, espaceId) : null;
      await verifierGabarit(client, j, undefined);
      const c = centreDuJeu(j, null, site);
      if (!c.ok) throw new RefusJeu(400, [c.motif]);
      await client.query(`INSERT INTO geodata_jeux_contexte (id, espace_id, proprietaire_id, nom, gabarit_id, centre, origine_centre, cote_m, site_prive, site_id, centre_site)
        VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326), $8, $9, $10, $11,
          CASE WHEN $11::uuid IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($6, $7), 4326) END)`,
        [id, espaceId, req.user!.id, j.nom.trim(), j.gabaritId, c.centre.longitude, c.centre.latitude, j.origineCentre, j.coteM, sitePriveActifCourant(), c.lien.siteId]);
      await ecrireCouches(client, id, espaceId, j.couches, v.titres);
    });
  } catch (e) {
    if (!(e instanceof RefusJeu)) throw e;
    await journal(req.user!.id, "contexte.jeu.refuse", null, "refus", { motifs: e.motifs });
    if (e.statut === 409) return erreur(res, 409, "quota", `${JEUX_CONTEXTE_MAX_PAR_ESPACE} jeux de contexte au plus : supprimez-en un avant d'en créer un autre.`, { motifs: e.motifs });
    return refus(res, { statut: 400, motifs: e.motifs });
  }
  await journal(req.user!.id, "contexte.jeu.cree", id, "succes", { couches: j.couches.length });
  res.status(201).json(await rendu((await lireJeu(espaceId, id, req.user!.id))!));
});

jeuxContexteRouter.put("/contexte/jeux/:id", async (req, res) => {
  const id = identifiantJeu.safeParse(req.params["id"]);
  const { revisionAttendue: rev, ...brut } = (req.body ?? {}) as Record<string, unknown>;
  const r = revisionAttendue.safeParse(rev);
  if (!id.success) return introuvable(res);
  if (!r.success) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const corps = saisieDeCorps(brut, id.data);
  if (!corps.ok) return erreur(res, 400, "invalid_input", "Identifiant du corps différent de celui de l'adresse.", { champs: ["id"] });
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const avant = await lireJeu(espaceId, id.data, req.user!.id);
  if (!avant) return introuvable(res);
  const v = await controlerJeu(req.user!.id, corps.saisie, avant.jeu.gabaritId);
  if (!v.ok) return refus(res, v);
  const j = v.jeu;
  let ecrit: boolean;
  try {
    ecrit = await transaction(async (client) => {
      // Site actif verrouillé d'abord (ordre de la suppression d'un site : site puis jeu), puis « avant » sous verrou : le
      // gabarit qu'il désignait décide seul si un gabarit archivé peut rester rattaché ; son lien au site décide du centre.
      const site = j.origineCentre === "site" ? await siteActifDe(client, espaceId) : null;
      const [ligne] = await requete<{ gabarit_id: string | null; revision: number; site_id: string | null; sx: number | null; sy: number | null }>(
        `SELECT gabarit_id, revision, site_id, ST_X(centre_site) AS sx, ST_Y(centre_site) AS sy
           FROM geodata_jeux_contexte WHERE id = $1 AND espace_id = $2 FOR UPDATE`, [id.data, espaceId], client);
      if (!ligne || Number(ligne.revision) !== r.data) return false;
      await verifierGabarit(client, j, ligne.gabarit_id);
      const c = centreDuJeu(j, {
        siteId: ligne.site_id,
        centreSite: ligne.sx === null || ligne.sy === null ? null : { longitude: Number(ligne.sx), latitude: Number(ligne.sy) },
      }, site);
      if (!c.ok) throw new RefusJeu(400, [c.motif]);
      // Le SQL écrit exactement ce que centreDuJeu a décidé : lien gardé → centre d'origine relu en base (aucune dérive par
      // petits pas) ; recentrage sur le site actif → son centre recalculé, même si c'est le même site dont la géométrie a changé.
      await client.query(`UPDATE geodata_jeux_contexte SET nom = $4, gabarit_id = $5, motif_centre = NULL,
          centre = ST_SetSRID(ST_MakePoint($6, $7), 4326),
          centre_site = CASE WHEN $11::uuid IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($6, $7), 4326) END,
          origine_centre = $8, cote_m = $9, site_prive = site_prive OR $10, site_id = $11, revision = revision + 1, modifie_le = now()
        WHERE id = $1 AND espace_id = $2 AND revision = $3`,
        [id.data, espaceId, r.data, j.nom.trim(), j.gabaritId, c.centre.longitude, c.centre.latitude, j.origineCentre, j.coteM, sitePriveActifCourant(), c.lien.siteId]);
      await ecrireCouches(client, id.data, espaceId, j.couches, v.titres);
      return true;
    });
  } catch (e) {
    if (!(e instanceof RefusJeu)) throw e;
    await journal(req.user!.id, "contexte.jeu.refuse", id.data, "refus", { motifs: e.motifs });
    return refus(res, { statut: 400, motifs: e.motifs });
  }
  if (!ecrit) {
    const actuel = await lireJeu(espaceId, id.data, req.user!.id);
    if (!actuel) return introuvable(res);
    await journal(req.user!.id, "contexte.jeu.conflit", id.data, "refus", { attendue: r.data, courante: actuel.revision });
    return erreur(res, 409, "revision_conflict", "Le jeu de contexte a été modifié depuis son ouverture : rechargez-le avant d'enregistrer.", { revisionCourante: actuel.revision, jeu: await rendu(actuel) });
  }
  await journal(req.user!.id, "contexte.jeu.enregistre", id.data, "succes", { couches: j.couches.length });
  res.json(await rendu((await lireJeu(espaceId, id.data, req.user!.id))!));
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
