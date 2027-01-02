/**
 * Services du terrain haute résolution (plan v1.0, lot TER-04, Issue #381), sous `/geodata/api/terrain/…` : catalogue par
 * emprise, altitude au point, profil, statistiques dans un polygone, tuiles d'altitude / pente / orientation / ombrage, courbes en tuiles
 * vectorielles, exports (tâche de fond), publication et retour arrière (responsable de publication).
 *
 * Droits par usage de chaque version : consultation (catalogue), calcul (point, profil, statistiques), tuiles (tuiles,
 * courbes), export et téléchargement (exports) ; un droit inconnu bloque. Une version non publiée n'est jamais révélée
 * (404). Réponses privées (`private`), jamais un cache public. `GEODATA_TERRAIN_ENABLED=false` ferme tout (404).
 * Chaque résultat numérique porte sa source : version, pas, référence verticale, état de qualité, étiquette, attribution.
 */
import { existsSync } from "node:fs";
import { Router, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { LIMITES_FOND_MONDIAL, lireDemandeSurface, motifEchecExport, PRODUITS_TERRAIN, zoomMinimalTuiles, type EnveloppeSiteGeoData, type ProduitTerrain, lireBandes } from "@parcours/geodata-model";
import { lireVisibilite } from "../../lib/geodata/visibilite.js";
import { pool } from "../../db/client.js";
import { capacites, erreur, espacePersonnel, journal, porteEncore, rolesDe } from "../../lib/geodata/acces.js";
import { lectureAPosition, parametresLecture } from "../../lib/geodata/nombre-demande.js";
import { capacitesPrixDe } from "../../lib/geodata/prix/droits.js";
import { autoriserReliefsSite, resoudreK1 } from "../../lib/geodata/terrain/raccord-k1.js";
import { resoudreContoursK1 } from "../../lib/geodata/terrain/contours-k1.js";
import { OBJETS_MAX_EMPRISE } from "./objets-emprise.js";
import { etatsDeVersions } from "./cartes.js";
import { utilisationsDesVersions } from "../../lib/geodata/utilisation-versions.js";
import { comparerPoint, comparerZone, paireTerrain, tuileHauteur } from "../../lib/geodata/terrain/comparaison.js";
import { StockageTerrain } from "../../lib/geodata/terrain/stockage.js";
import {
  altitudePoint, empreinteAltitude, exigerUsage, metadonnees, plageEmprise, plageVersion, profilTerrain, publierVersion, reliefsAdministres, retirerVersion, ServiceRefuse, sourcePubliee, sourceRestituable, sourcesPubliees, statistiquesTerrain, terrainActive,
  tuileCourbesDistante, tuileTerrain, type SourceTerrain, type StyleTuile,
  type Autorisation,
} from "../../lib/geodata/terrain/services.js";
import { surfaceTerrain } from "../../lib/geodata/terrain/surface.js";
import { contexteRelief } from "../../lib/geodata/contexte-relief.js";
import { equidistanceDistante, equidistancesDistantes } from "../../lib/geodata/terrain/fond-mondial.js";
import { demanderExport, equidistanceAdmise, baseCourbes, exportDuDemandeur, exportsDuDemandeur } from "../../lib/geodata/terrain/exports.js";
import { cleObjetTerrain, lireConfigDerives, lireEtatCopie, OUVERTURE_COPIE_MAX_MS } from "../../lib/geodata/terrain/stockage-derives.js";
import { envoyerFichier } from "../../lib/stockage-objet/index.js";
import { equidistanceExigeeVersion } from "../../lib/geodata/terrain/traitement.js";

export const terrainRouter = Router();

const stockage = (): StockageTerrain => {
  const s = StockageTerrain.depuisEnvironnement();
  if (!s) throw new ServiceRefuse(503, "terrain_indisponible", "Aucun volume terrain configuré sur ce serveur.");
  return s;
};
/** Volume terrain s'il est configuré : une version distante (fond mondial, TER-09) se lit sans lui. */
const stockageSiConfigure = (): StockageTerrain | null => StockageTerrain.depuisEnvironnement();

terrainRouter.use("/terrain", (_req, res, next) => (terrainActive() ? next() : void res.status(404).json({ error: "not_found", message: "Le terrain haute résolution n'est pas activé sur ce serveur." })));

/** Exécute un service ; une `ServiceRefuse` devient une réponse motivée, toute autre erreur une 500 sans détail. */
const service = (f: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    await f(req, res);
  } catch (e) {
    if (e instanceof ServiceRefuse) return erreur(res, e.statut, e.code, e.message, e.details);
    next(e);
  }
};

const produitDe = (x: unknown): ProduitTerrain => {
  const p = x === undefined ? "MNT" : x;
  if (!(PRODUITS_TERRAIN as readonly unknown[]).includes(p)) throw new ServiceRefuse(400, "invalid_input", "Produit MNT ou MNS attendu (jamais l'un pour l'autre).");
  return p as ProduitTerrain;
};
const nombre = (x: unknown, nom: string, min: number, max: number): number => {
  const n = Number(x);
  if (x === undefined || x === "" || !Number.isFinite(n) || n < min || n > max) throw new ServiceRefuse(400, "invalid_input", `${nom} invalide.`);
  return n;
};
const tuile = (req: Request) => {
  const z = Number(req.params["z"]), x = Number(req.params["x"]), y = Number(String(req.params["y"]).replace(/\.(png|pbf)$/, ""));
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 22 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) throw new ServiceRefuse(400, "invalid_input", "Tuile hors limites.");
  return { z, x, y };
};

/** Catalogue : versions publiées consultables qui recoupent l'emprise, avec couverture exacte, qualité, pas, datum. */
lectureAPosition(terrainRouter, "/terrain/jeux", service(async (req, res) => {
  const p = parametresLecture(req);
  const produit = p["produit"] === undefined ? undefined : produitDe(p["produit"]);
  const e = ["ouest", "sud", "est", "nord"].map((k) => (p[k] === undefined ? null : nombre(p[k], k, -180, 180)));
  const sources = await sourcesPubliees(pool, produit);
  const filtrees = e.every((v) => v !== null) ? sources.filter((s) => s.emprise[0] <= e[2]! && s.emprise[2] >= e[0]! && s.emprise[1] <= e[3]! && s.emprise[3] >= e[1]!) : sources;
  const couvertures = new Map((await pool.query<{ id: string; g: string }>("SELECT terrain_version_id AS id, ST_AsGeoJSON(geom, 7) AS g FROM geodata_terrain_couvertures WHERE terrain_version_id = ANY($1)", [filtrees.map((s) => s.id)])).rows.map((r) => [r.id, JSON.parse(r.g)]));
  const calculees = new Map<string, number[]>();
  for (const r of (await pool.query<{ id: string; e: number }>("SELECT DISTINCT terrain_version_id AS id, equidistance AS e FROM geodata_terrain_courbes WHERE terrain_version_id = ANY($1) ORDER BY 2", [filtrees.map((s) => s.id)])).rows) {
    calculees.set(r.id, [...(calculees.get(r.id) ?? []), Number(r.e)]);
  }
  // Interface (TER-05) : légende verrouillée sur la plage de la version (celle des tuiles sans portée), équidistance
  // minimale exigée par la précision (TER-D17) et équidistances calculées ; une plage illisible reste « non évaluée » (null).
  const plage = async (s: SourceTerrain): Promise<[number, number] | null> => {
    try { return await plageVersion(stockageSiConfigure(), s, pool); } catch { return null; }
  };
  const jeux = [];
  for (const s of filtrees) {
    const minimale = await equidistanceExigeeVersion(pool as unknown as import("pg").PoolClient, s.id);
    jeux.push({
      ...metadonnees(s), empreinte: await empreinteAltitude(pool, s), couverture: couvertures.get(s.id) ?? null, droits: s.droits, plageAltitude: await plage(s),
      courbes: { equidistanceMinimale: minimale, calculees: s.distant ? equidistancesDistantes(minimale) : (calculees.get(s.id) ?? []) },
      // Fond mondial lu à la demande (TER-09) : zooms minimaux d'affichage, couverture déclarée (lacunes possibles).
      fondMondial: s.distant ? { zoomMinimal: zoomMinimalTuiles(s.distant), zoomMinimalCourbes: LIMITES_FOND_MONDIAL.zoomMinCourbes, couverture: "declaree" as const } : null,
    });
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ jeux });
}));

/** Émission et réouverture suivent la même vérification. Le contexte ne confère aucun accès. */
/** Relecture K1 bornée par compte : chaque appel relit le contrat, les droits et le terrain en base. */
const relecturesK1 = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `terrain-k1:${req.user?.id ?? ""}`,
  message: { error: "too_many_requests", message: "Trop de relectures du document K1 : réessayez dans une minute." },
});

/** Le compte peut-il encore transmettre chaque version du site ? Même garde pour le relief et pour les contours. */
const autoriserK1 = (compte: string) => async (site: EnveloppeSiteGeoData) => {
  await autoriserReliefsSite(pool, site.sources);
  const couches = site.sources.filter(s => s.rubrique !== "terrain");
  if (!couches.length) return;
  const ids = [...new Set(couches.map(s => s.versionId))];
  const etats = await etatsDeVersions((await espacePersonnel(compte)).id,ids);
  const caps = capacitesPrixDe(await rolesDe(compte));
  const { rows } = await pool.query<{ id: string; source_id: string; empreinte: string; prix: boolean }>(
    `SELECT v.id, v.source_id, v.empreinte,
      EXISTS (SELECT 1 FROM geodata_prix_sources p WHERE p.fiche_geodata=s.cle) AS prix
     FROM geodata_versions v JOIN geodata_sources s ON s.id=v.source_id
     WHERE v.id=ANY($1::text[]) AND v.espace_id IS NULL AND v.etat='publiee'
       AND v.droits->>'consultation'='autorise' AND v.droits->>'partage'='autorise'
       AND v.droits->>'export'='autorise'`,[ids]);
  if (!couches.every(s => etats.get(s.versionId)?.etat === "publiee" &&
    rows.some(v => v.id === s.versionId && v.empreinte === s.empreinteVersion &&
      (s.sourceId === null || s.sourceId === v.source_id) &&
      ((!v.prix && s.rubrique !== "prix") || caps.has("prix-exporter"))))) {
    throw new ServiceRefuse(403,"k1_indisponible","Une version du site n’est plus transmissible.");
  }
};

terrainRouter.post("/terrain/k1", relecturesK1, service(async (req,res) => {
  res.setHeader("Cache-Control","private, no-store");
  const sortie = await resoudreK1(pool,stockageSiConfigure(),req.body,autoriserK1(req.user!.id));
  res.json(sortie);
}));

/** G21-b : contours d'une couche du contexte K1, à l'emprise du site, pour la découpe laser (six usages relus). */
terrainRouter.post("/terrain/k1/contours", relecturesK1, service(async (req,res) => {
  res.setHeader("Cache-Control","private, no-store");
  res.json(await resoudreContoursK1(pool, req.body, autoriserK1(req.user!.id), OBJETS_MAX_EMPRISE));
}));

/**
 * Plage d'altitude de la vue (légende adaptée à la vue par défaut, TER-09) : couleur seulement, lue sur un aperçu, portée
 * « vue courante » ; jamais une statistique de la zone (pour cela : POST /terrain/statistiques).
 */
terrainRouter.get("/terrain/plage", service(async (req, res) => {
  const s = await sourcePubliee(pool, String(req.query["versionId"] ?? ""));
  exigerUsage(s, "tuiles");
  const e = empriseDe(req);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ versionId: s.id, plage: await plageEmprise(pool, s.distant ? stockageSiConfigure() : stockage(), s, e), portee: "vue", lecture: "aperçu de la grille numérique, couleur seulement" });
}));

lectureAPosition(terrainRouter, "/terrain/point", service(async (req, res) => {
  const p = parametresLecture(req), lon = nombre(p["lon"], "lon", -180, 180), lat = nombre(p["lat"], "lat", -90, 90);
  res.setHeader("Cache-Control", "private, no-store");
  res.json(await altitudePoint(pool, stockageSiConfigure(), lon, lat, produitDe(p["produit"])));
}));

/** Visibilité bornée par compte : chaque appel relit les pièces du relief et refait le calcul. */
const calculsVisibilite = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `terrain-visibilite:${req.user?.id ?? ""}`,
  message: { error: "too_many_requests", message: "Trop de calculs de visibilité : réessayez dans une minute." },
});

terrainRouter.post("/terrain/visibilite", calculsVisibilite, service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const controle = new AbortController();
  res.once("close", () => controle.abort());
  const lecture = await lireVisibilite(pool, stockageSiConfigure(), req.body, controle.signal);
  if (!controle.signal.aborted) res.json(lecture);
}));

/** Lecture de surface bornée par compte : chaque appel relit le fichier d'altitude et les droits. */
const lecturesSurface = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `terrain-surface:${req.user?.id ?? ""}`,
  message: { error: "too_many_requests", message: "Trop de lectures de relief : réessayez dans une minute." },
});

/** SRC-4e : surface de la version imposée, cellules natives, reçu attesté (contrat `geodata-model/terrain/surface.ts`). */
terrainRouter.post("/terrain/surface", lecturesSurface, service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const demande = lireDemandeSurface(req.body);
  if (!demande.ok) throw new ServiceRefuse(400, "invalid_input", demande.motif);
  res.json(await surfaceTerrain(pool, stockageSiConfigure(), demande.valeur));
}));

const lecturesContexte = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `terrain-contexte:${req.user?.id ?? ""}`,
  message: { error: "too_many_requests", message: "Trop de lectures de contexte : réessayez dans une minute." },
});

/** PLA-110 : objets dont un relevé archivé atteste la place sur ce MNT ; aucune preuve ne vient de la demande. */
terrainRouter.post("/terrain/contexte", lecturesContexte, service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const demande = lireDemandeSurface({ ...(req.body as object), produit: "MNT", facteur: 1 });
  if (!demande.ok) throw new ServiceRefuse(400, "invalid_input", demande.motif);
  const { versionId, empreinte, emprise } = demande.valeur;
  const controle = new AbortController();
  res.once("close", () => controle.abort());
  const recu = await contexteRelief(pool, stockageSiConfigure(), { versionId, empreinte, emprise }, controle.signal);
  if (!controle.signal.aborted) res.json(recu);
}));

terrainRouter.post("/terrain/profil", service(async (req, res) => {
  const b = (req.body ?? {}) as { ligne?: unknown; pas?: unknown; produit?: unknown; versionId?: unknown; empreinte?: unknown };
  if (!Array.isArray(b.ligne) || !b.ligne.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) {
    throw new ServiceRefuse(400, "invalid_input", "Ligne [[lon, lat], …] en WGS 84 attendue.");
  }
  let demande;
  if (b.versionId !== undefined || b.empreinte !== undefined) {
    if (typeof b.versionId !== "string" || !b.versionId.trim() || typeof b.empreinte !== "string" || !/^[a-f0-9]{64}$/.test(b.empreinte)) {
      throw new ServiceRefuse(400, "invalid_input", "Version et empreinte SHA-256 du dérivé altitude requises ensemble.");
    }
    demande = { versionId: b.versionId, empreinte: b.empreinte };
  }
  const r = await profilTerrain(pool, stockageSiConfigure(), b.ligne as [number, number][], nombre(b.pas ?? 10, "pas", 0.05, 10_000), produitDe(b.produit), demande);
  const points = r.profil.points.map((p, i) => ({ chainage: p.chainage, lon: r.lonLat[i]![0], lat: r.lonLat[i]![1], altitude: p.altitude, source: p.source, interpolee: p.interpolee, ...(r.absences.has(i) && { absence: r.absences.get(i)! }) }));
  res.json({
    points,
    ...(r.recu && { recu: { ...r.recu, echantillons: points.filter(p => p.altitude !== null) } }),
    transitions: r.profil.transitions, lacunes: r.profil.lacunes, sources: r.sources, referencesEcartees: r.referencesEcartees,
    chainage: "mètres, projection transverse de Mercator locale (WGS 84) centrée sur le premier sommet",
  });
}));

terrainRouter.post("/terrain/statistiques", service(async (req, res) => {
  const b = (req.body ?? {}) as { zone?: { type?: unknown; coordinates?: unknown }; produit?: unknown; versionId?: unknown };
  const anneaux = b.zone?.type === "Polygon" ? b.zone.coordinates : null;
  if (!Array.isArray(anneaux) || !anneaux.length || anneaux.length > 100 || !anneaux.every((a) => Array.isArray(a) && a.length >= 4 && a.length <= 10_000 && a.every((p) => Array.isArray(p) && p.length >= 2 && p.every((v) => typeof v === "number" && Number.isFinite(v))))) {
    throw new ServiceRefuse(400, "invalid_input", "Zone GeoJSON Polygon (WGS 84, anneau extérieur puis trous) attendue.");
  }
  res.json(await statistiquesTerrain(pool, stockageSiConfigure(), anneaux as [number, number][][], produitDe(b.produit), typeof b.versionId === "string" ? b.versionId : null));
}));

const STYLES: readonly StyleTuile[] = ["altitude", "pente", "orientation", "ombrage"];
terrainRouter.get("/terrain/tuiles/:versionId/:style/:z/:x/:y", service(async (req, res) => {
  const style = req.params["style"] as StyleTuile;
  if (!STYLES.includes(style)) throw new ServiceRefuse(400, "invalid_input", "Style altitude, pente, orientation ou ombrage attendu.");
  const { z, x, y } = tuile(req);
  const s = await sourcePubliee(pool, String(req.params["versionId"]));
  exigerUsage(s, "tuiles");
  // Légende adaptative : plage explicite (portée déclarée par le client) ; sinon légende verrouillée sur la version.
  const plage = req.query["min"] !== undefined && req.query["max"] !== undefined ? [nombre(req.query["min"], "min", -12_000, 10_000), nombre(req.query["max"], "max", -12_000, 10_000)] as [number, number] : null;
  // Orientation : seuil de pente choisi par la personne ; absent, seules les pentes nulles sont sans orientation.
  const penteMin = style === "orientation" && req.query["pente-min"] !== undefined ? nombre(req.query["pente-min"], "pente minimale", 0, 90) : null;
  // Bandes d'altitude (GEO-055) : limites et couleurs choisies par la personne, portées par l'adresse.
  const bandes = style === "altitude" && req.query["bandes"] !== undefined ? lireBandes(req.query["bandes"]) : null;
  if (style === "altitude" && req.query["bandes"] !== undefined && !bandes) throw new ServiceRefuse(400, "invalid_input", "Bandes d'altitude : 1 à 9 limites croissantes et une couleur par bande attendues.");
  const png = await tuileTerrain(pool, s.distant ? stockageSiConfigure() : stockage(), s, style, z, x, y, plage, penteMin, bandes).catch((e: unknown) => {
    // Fond mondial : « chargement » (délai dépassé, le cache se remplit) ou « indisponible » : la carte réessaie plus tard.
    if (e instanceof ServiceRefuse && e.statut === 503) { res.setHeader("Retry-After", "3"); res.setHeader("X-Terrain-Etat", e.code === "chargement" ? "chargement" : "indisponible"); res.setHeader("Cache-Control", "private, no-store"); }
    throw e;
  });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Vary", "Cookie");
  res.send(png);
}));

/**
 * Image du relief (GEO-055) : le relief n'appartient pas à la carte enregistrée, son droit d'export se juge donc ici, sur la
 * version affichée. Seulement après cet accord le navigateur compose l'image, avec l'attribution rendue.
 */
terrainRouter.post("/terrain/versions/:versionId/image", service(async (req, res) => {
  const s = await sourcePubliee(pool, String(req.params["versionId"]));
  exigerUsage(s, "tuiles");
  exigerUsage(s, "export");
  await journal(req.user!.id, "terrain.image", s.id, "succes");
  res.json({ versionId: s.id, titre: s.titre, attribution: s.etiquette ? `${s.attribution} — ${s.etiquette}` : s.attribution });
}));

/** Comparaison d'un MNT et d'un MNS (GEO-245) : bornée par compte, chaque appel relit les deux grilles. */
const calculsComparaison = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `terrain-comparaison:${req.user?.id ?? ""}`,
  message: { error: "too_many_requests", message: "Trop de comparaisons : réessayez dans une minute." },
});
const empriseDe = (req: Request) => {
  const e = ["ouest", "sud", "est", "nord"].map((k) => nombre(req.query[k], k, k === "sud" || k === "nord" ? -90 : -180, k === "sud" || k === "nord" ? 90 : 180)) as [number, number, number, number];
  if (!(e[2] > e[0] && e[3] > e[1])) throw new ServiceRefuse(400, "invalid_input", "Emprise ouest < est, sud < nord attendue.");
  return e;
};
terrainRouter.get("/terrain/comparaison/:mnt/:mns", calculsComparaison, service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const p = await paireTerrain(pool, String(req.params["mnt"]), String(req.params["mns"]), "calcul");
  res.json(await comparerZone(pool, stockageSiConfigure(), p, empriseDe(req)));
}));
lectureAPosition(terrainRouter, "/terrain/comparaison/:mnt/:mns/point", calculsComparaison, service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const lue = parametresLecture(req), lon = nombre(lue["lon"], "lon", -180, 180), lat = nombre(lue["lat"], "lat", -90, 90);
  const p = await paireTerrain(pool, String(req.params["mnt"]), String(req.params["mns"]), "calcul");
  res.json(await comparerPoint(pool, stockageSiConfigure(), p, lon, lat));
}));
terrainRouter.get("/terrain/comparaison/:mnt/:mns/tuiles/:z/:x/:y", service(async (req, res) => {
  const { z, x, y } = tuile(req);
  const p = await paireTerrain(pool, String(req.params["mnt"]), String(req.params["mns"]), "tuiles");
  const png = await tuileHauteur(pool, stockageSiConfigure(), p, z, x, y).catch((e: unknown) => {
    if (e instanceof ServiceRefuse && e.statut === 503) { res.setHeader("Retry-After", "3"); res.setHeader("X-Terrain-Etat", e.code === "chargement" ? "chargement" : "indisponible"); res.setHeader("Cache-Control", "private, no-store"); }
    throw e;
  });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Vary", "Cookie");
  res.send(png);
}));

/** Courbes en tuile vectorielle (MVT, couche « courbes ») à l'équidistance demandée, jamais sous le seuil (TER-D17). */
terrainRouter.get("/terrain/courbes/:versionId/:z/:x/:y", service(async (req, res) => {
  const { z, x, y } = tuile(req);
  const s = await sourcePubliee(pool, String(req.params["versionId"]));
  exigerUsage(s, "tuiles");
  const demandee = req.query["equidistance"] === undefined ? null : nombre(req.query["equidistance"], "équidistance", 0.01, 10_000);
  const ref = s.referenceVerticale.statut === "declaree" ? `${s.referenceVerticale.libelle}${s.referenceVerticale.code ? ` (${s.referenceVerticale.code})` : ""}` : "non déclarée";
  if (s.distant) {
    // Fond mondial (TER-09) : courbes calculées à la demande sur la grille native, jamais sous le seuil (TER-D17).
    const eqd = await equidistanceDistante(pool, s, demandee);
    const mvt = await tuileCourbesDistante(pool, s, z, x, y, eqd, ref).catch((e: unknown) => {
      if (e instanceof ServiceRefuse && e.statut === 503) { res.setHeader("Retry-After", "3"); res.setHeader("X-Terrain-Etat", e.code === "chargement" ? "chargement" : "indisponible"); res.setHeader("Cache-Control", "private, no-store"); }
      throw e;
    });
    res.setHeader("Content-Type", "application/vnd.mapbox-vector-tile");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Vary", "Cookie");
    return void res.send(mvt);
  }
  const eq = await equidistanceAdmise(pool as unknown as import("pg").PoolClient, s.id, demandee);
  const base = (await baseCourbes(pool, s.id, eq))!;
  const [r] = (await pool.query<{ mvt: Buffer }>(
    `WITH b AS (SELECT ST_TileEnvelope($2, $3, $4) AS e),
          m AS (SELECT ST_AsMVTGeom(ST_Transform(c.geom, 3857), b.e, 4096, 64, true) AS geom, c.altitude,
                       abs(c.altitude / ($6 * 5) - round(c.altitude / ($6 * 5))) < 1e-6 AS maitresse, $6::float8 AS equidistance, $7::text AS reference
                  FROM geodata_terrain_courbes c, b
                 WHERE c.terrain_version_id = $1 AND c.equidistance = $5 AND abs(c.altitude / $6 - round(c.altitude / $6)) < 1e-6
                   AND ST_Transform(c.geom, 3857) && b.e)
     SELECT ST_AsMVT(m.*, 'courbes', 4096, 'geom') AS mvt FROM m WHERE m.geom IS NOT NULL`,
    [s.id, z, x, y, base, eq, ref])).rows;
  res.setHeader("Content-Type", "application/vnd.mapbox-vector-tile");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Vary", "Cookie");
  res.send(r?.mvt ?? Buffer.alloc(0));
}));

terrainRouter.post("/terrain/exports", service(async (req, res) => {
  const b = (req.body ?? {}) as { versionId?: unknown; format?: unknown; emprise?: unknown; equidistance?: unknown };
  if (typeof b.versionId !== "string") throw new ServiceRefuse(400, "invalid_input", "versionId attendu.");
  const c = await pool.connect();
  try {
    const r = await demanderExport(c, b.versionId, req.user!.id, b.format, b.emprise, b.equidistance);
    res.status(202).json({ id: r.id, etat: "en_attente", equidistance: r.equidistance, message: "Export préparé en tâche de fond par le travailleur terrain pour vous seul." });
  } finally {
    c.release();
  }
}));

terrainRouter.get("/terrain/exports", service(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ exports: await exportsDuDemandeur(pool, req.user!.id) });
}));

terrainRouter.get("/terrain/exports/:id", service(async (req, res) => {
  const e = await exportDuDemandeur(pool, String(req.params["id"]), req.user!.id);
  res.json({ id: e.id, etat: e.etat, format: e.format, nomFichier: e.nom_fichier, taille: e.taille, empreinte: e.empreinte, motif: motifEchecExport(e.motif_echec), expireLe: e.expire_le, versionId: e.terrain_version_id });
}));

terrainRouter.get("/terrain/exports/:id/fichier", service(async (req, res) => {
  const e = await exportDuDemandeur(pool, String(req.params["id"]), req.user!.id);
  if (e.etat === "expire") throw new ServiceRefuse(410, "expire", "Export expiré : le demander de nouveau.");
  if (e.etat !== "pret" || !e.cle_stockage) throw new ServiceRefuse(409, "pas_pret", `Export en état « ${e.etat} ».`);
  // Droits revalidés à la restitution (fiche B6e, décision du coordinateur 7.12) : un droit « export » ou
  // « telechargement » retiré, ou une source qui n'est plus servie, refuse le téléchargement d'un export déjà prêt.
  try {
    const s = await sourceRestituable(pool, e.terrain_version_id);
    exigerUsage(s, "export");
    exigerUsage(s, "telechargement");
  } catch (err) {
    if (err instanceof ServiceRefuse) await journal(req.user!.id, "terrain.export.telechargement", e.id, "refus", { versionId: e.terrain_version_id, motif: err.code });
    throw err;
  }
  await journal(req.user!.id, "terrain.export.telechargement", e.id, "succes", { versionId: e.terrain_version_id });
  res.setHeader("Cache-Control", "private, no-store");
  const chemin = stockage().chemin(e.cle_stockage);
  // Fichier perdu sur le volume et copie activée (E28) : mêmes contrôles ci-dessus, octets vérifiés contre la base.
  if (e.empreinte && e.taille !== null && !existsSync(chemin) && lireConfigDerives()) {
    res.attachment(e.nom_fichier ?? "export");
    try {
      await envoyerFichier(res, { content: null, objetCle: cleObjetTerrain(e.cle_stockage) }, { sha256: e.empreinte, taille: e.taille }, undefined, OUVERTURE_COPIE_MAX_MS);
    } catch (e2) {
      // La personne lit « momentanément indisponible » ; l'exploitant doit savoir quel fichier, et si la copie est altérée.
      console.error(`Export absent du volume, copie illisible : ${e.cle_stockage} (${(e2 as Error).message}).`);
      res.removeHeader("Content-Disposition");
      throw new ServiceRefuse(503, "fichier_indisponible", "Le fichier de cet export est momentanément indisponible : réessayer plus tard ou le demander de nouveau.");
    }
    return;
  }
  res.download(chemin, e.nom_fichier ?? "export");
}));

/** État de la copie des dérivés (E28) : fichiers en défaut nommés, tels que le travailleur les a consignés en dernier. */
terrainRouter.get("/terrain/administration/copie", service(async (req, res) => {
  if (!(await capacites(req.user!.id)).has("publier-version")) {
    await journal(req.user!.id, "admin.refuse", req.path, "refus", { capacites: ["publier-version"] });
    throw new ServiceRefuse(403, "forbidden", "Rôle GeoData « responsable-publication » requis.");
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ active: lireConfigDerives() !== null, etat: await lireEtatCopie(pool) });
}));

/** Publication d'une version acceptée, ou retour arrière vers une version remplacée (responsable de publication). */
const motifLu = (req: Request): string => {
  const m = (req.body as { motif?: unknown } | undefined)?.motif;
  return typeof m === "string" ? m : "";
};
/** Rôle relu sous verrou dans la transaction du geste : retiré entre-temps, rien n'est écrit. */
const relirePublication = (req: Request): Autorisation => async (c) => {
  if (!await porteEncore(c, req.user!.id, "publier-version")) throw new ServiceRefuse(403, "forbidden", "Rôle GeoData « Responsable de publication » requis.");
};

terrainRouter.post("/terrain/versions/:id/publier", service(async (req, res) => {
  const caps = await capacites(req.user!.id);
  if (!caps.has("publier-version")) {
    await journal(req.user!.id, "terrain.publication.refusee", String(req.params["id"]), "refus");
    throw new ServiceRefuse(403, "forbidden", "Rôle GeoData « Responsable de publication » requis.");
  }
  const c = await pool.connect();
  try {
    const r = await publierVersion(c, String(req.params["id"]), req.user!.id, motifLu(req), relirePublication(req));
    res.json({ publiee: req.params["id"], remplacee: r.remplacee });
  } finally {
    c.release();
  }
}));

/** Refus journalisé si le compte ne porte pas la capacité de publication. */
async function exigerPublication(req: Request, action: string): Promise<void> {
  if ((await capacites(req.user!.id)).has("publier-version")) return;
  await journal(req.user!.id, action, req.params["id"] === undefined ? null : String(req.params["id"]), "refus");
  throw new ServiceRefuse(403, "forbidden", "Rôle GeoData « Responsable de publication » requis.");
}

/** Reliefs à publier, publiés, remplacés et retirés (Administration GeoData), avec le nombre de diagrammes qui les lisent. */
terrainRouter.get("/terrain/administration/versions", service(async (req, res) => {
  await exigerPublication(req, "terrain.administration.refusee");
  const { total, reliefs } = await reliefsAdministres(pool);
  const utilisations = await utilisationsDesVersions(reliefs.map((r) => r.id));
  res.setHeader("Cache-Control", "private, no-store");
  // Une carte n'enregistre pas le relief qu'elle lit : seul le nombre de diagrammes est connu, l'autre n'est pas inventé.
  res.json({ total, reliefs: reliefs.map((r) => ({ ...r, utilisation: { cartes: null, diagrammes: utilisations.get(r.id)?.diagrammes ?? 0 } })) });
}));

/** Retrait définitif d'une version publiée ou remplacée, motif obligatoire ; rien n'est effacé. */
terrainRouter.post("/terrain/versions/:id/retirer", service(async (req, res) => {
  await exigerPublication(req, "terrain.retrait.refuse");
  const c = await pool.connect();
  try {
    await retirerVersion(c, String(req.params["id"]), req.user!.id, motifLu(req), relirePublication(req));
    res.json({ id: req.params["id"], etat: "retire" });
  } finally {
    c.release();
  }
}));
