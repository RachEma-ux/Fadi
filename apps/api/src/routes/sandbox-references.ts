/**
 * Fichiers des références verrouillées de la Planche du Sandbox (cas 4 du catalogue, lot C4, étape 3 : D10-F14-024,
 * D10-F23a-011). Une référence (maquette reçue OBJ, STL ou IFC) n'est jamais fusionnée au dessin : le fichier reçu est
 * rangé ici tel quel, avec son empreinte SHA-256, au nom du compte ; la Planche le relit à l'ouverture.
 *
 * Routes montées sous `/sandbox/references` (compte connecté exigé, 401 sinon) :
 *
 *   POST /      corps brut (en-têtes X-Fadi-Nom : nom du fichier encodé URI ; X-Fadi-Format : format de l'archive)
 *               → 201 { fichier: { id, nom, format, taille, empreinte, ajouteLe } } (200 si ce même fichier était déjà
 *               rangé pour ce compte) ; contenu qui ne ressemble pas au format annoncé → 415 ; nom illisible → 400 ;
 *               plus de 60 Mo → 413.
 *   GET  /:id   → les octets tels qu'ils ont été rangés ; 404 s'ils ne sont pas au compte.
 *   POST /lire-step → scène issue du fichier reçu, sans écriture dans l'archive.
 *   GET /:id/scene-step → scène issue d'un STEP archivé par le compte.
 *
 * Jamais effacé par l'application ; jamais mis en cache.
 */
import { createHash } from "node:crypto";
import { verifierEnteteLaz } from "@parcours/sandbox-planche-model";
import express, { Router, type Request, type RequestHandler, type Response } from "express";
import { pool } from "../db/client.js";
import { newId } from "../lib/ids.js";
import { formatEnteteStep, LIMITE_CORPS_STEP_OCTETS, lireStepSandbox } from "../lib/sandbox-step.js";
import { requireAuth } from "../middleware/require-auth.js";

/** Taille maximale d'un fichier de référence (choix Fadi : maquette d'un bâtiment courant, relevé décimé). */
export const LIMITE_FICHIER_REFERENCE = 60 * 1024 * 1024;
const FORMATS = ["obj", "stl", "ifc", "pdf", "ifczip", "gltf", "glb", "ply", "3mf", "dae", "3ds", "fbx", "kml", "kmz", "prj", "las", "laz", "xyz", "pts", "svg", "step"] as const;
type FormatReference = (typeof FORMATS)[number];

/**
 * F15.3 (revue Codex C) : un STEP tronqué avant END-ISO-10303-21 garde sa signature mais la prélecture le refuse
 * (`step_fichier`) ; l'archivage direct le refuse aussi, avec le même code.
 */
export function stepTermine(o: Buffer): boolean {
  return /END-ISO-10303-21\s*;(?:\s|\/\*[\s\S]*?\*\/)*$/.test(o.subarray(Math.max(0, o.length - 4096)).toString("latin1"));
}

/** Le contenu ressemble-t-il au format annoncé ? (signature, jamais d'après le seul nom). */
export function contenuConforme(format: FormatReference, o: Buffer): boolean {
  if (o.length === 0) return false;
  if (format === "step") return formatEnteteStep(o) === "step" && stepTermine(o);
  const tete = o.subarray(0, 65536).toString("latin1");
  if (format === "ifc") return /^\s*ISO-10303-21\s*;/.test(tete) && formatEnteteStep(o) !== "step";
  // PDF reçu (lot C4, étape 4) : signature « %PDF- » dans le premier kilo-octet.
  if (format === "pdf") return tete.slice(0, 1024).includes("%PDF-");
  // IFC structuré (lot C4, étape 6) : archive ZIP (signature « PK\x03\x04 »).
  if (format === "ifczip") return o.length >= 4 && o.readUInt32LE(0) === 0x04034b50;
  // Formats des fabricants (lot C4, étape 7a) : signature de chaque format.
  if (format === "glb") return o.length >= 12 && o.readUInt32LE(0) === 0x46546c67;
  // glTF : JSON entier relu (la propriété « asset » peut suivre de gros tampons intégrés).
  if (format === "gltf") {
    if (!/^\s*\{/.test(tete)) return false;
    try {
      const j = JSON.parse(o.toString("utf8")) as { asset?: unknown };
      return typeof j.asset === "object" && j.asset !== null && !Array.isArray(j.asset);
    } catch {
      return false;
    }
  }
  if (format === "ply") return /^ply\r?\n/.test(tete);
  if (format === "3mf") return o.length >= 4 && o.readUInt32LE(0) === 0x04034b50;
  if (format === "dae") return /<COLLADA[\s>]/.test(tete);
  if (format === "3ds") return o.length >= 6 && o.readUInt16LE(0) === 0x4d4d && o.readUInt32LE(2) <= o.length;
  // FBX : filtre de l’archive seulement ; lecture réelle et plafonds dans le Worker Fabricants.
  if (format === "fbx") {
    if (o.length > 32 * 1024 * 1024) return false;
    if (tete.startsWith("Kaydara FBX Binary  \x00\x1a\x00")) {
      if (o.length < 27) return false;
      const version = o.readUInt32LE(23);
      return version >= 3000 && version <= 8000;
    }
    return !tete.includes("\x00") &&
      /(?:^|\n)\s*FBXHeaderExtension[ \t]*:[ \t]*\{/.test(tete) &&
      /(?:^|\n)\s*FBXVersion[ \t]*:[ \t]*[3-8]\d{3}\b/.test(tete);
  }
  // KML / KMZ et .prj du système (lot C4, étape 7b).
  if (format === "kml") return /<kml[\s>]/.test(tete);
  if (format === "kmz") return o.length >= 4 && o.readUInt32LE(0) === 0x04034b50;
  if (format === "prj") return /^\s*(PROJCS|PROJCRS|GEOGCS|GEOGCRS|GEODCRS|COMPD_CS|COMPOUNDCRS)\s*\[/.test(tete);
  // Nuages de points (lot C4, étape 7f) : LAS (signature « LASF »), XYZ et PTS en texte (trois nombres sur une ligne).
  // Fichier SVG ouvert dans la Planche (F15, lot 1) : élément racine <svg>. Relu en application/octet-stream.
  if (format === "svg") return /<svg[\s>]/.test(tete);
  if (format === "las") return o.length >= 227 && tete.startsWith("LASF");
  if (format === "laz") {
    try { verifierEnteteLaz(o); return true; }
    catch { return false; }
  }
  if (format === "xyz" || format === "pts") return !tete.includes("\u0000") && /^\s*[-+0-9.eE]+[\s;,]+[-+0-9.eE]+[\s;,]+[-+0-9.eE]+/m.test(tete);
  if (format === "stl") {
    if (/^\s*solid\b/.test(tete) && /facet\s+normal/.test(tete)) return true;
    return o.length >= 84 && o.length === 84 + 50 * o.readUInt32LE(80);
  }
  return !tete.includes("\u0000") && /^\s*v\s+[-+0-9.eE]+\s+[-+0-9.eE]+\s+[-+0-9.eE]+/m.test(tete);
}

interface Ligne {
  id: string;
  nom: string;
  format: FormatReference;
  taille: number;
  empreinte: string;
  ajoute_le: Date;
}
const COLONNES = "id, nom, format, taille, empreinte, ajoute_le";
const fichier = (l: Ligne) => ({ id: l.id, nom: l.nom, format: l.format, taille: l.taille, empreinte: l.empreinte, ajouteLe: l.ajoute_le.toISOString() });

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

export const sandboxReferencesRouter = Router();
sandboxReferencesRouter.use(requireAuth);
sandboxReferencesRouter.use(prive);

// Borner un calcul par processus avant de mettre en mémoire un autre fichier, en prélecture comme en réouverture.
let lectureStepEnCours = false;
/**
 * Crochet des témoins seulement (B8.3b) : appelé, et attendu, quand une lecture STEP vient de prendre le verrou du
 * processus ; le témoin y tient la lecture le temps d'envoyer la suivante. Toujours nul en service.
 */
export const crochetsEssaiLectureStep: { verrouPris: (() => Promise<void>) | null } = { verrouPris: null };
function lectureStep(charger: (req: Request, res: Response) => Promise<Buffer | null>): RequestHandler {
  return async (req, res) => {
    if (lectureStepEnCours) {
      res.setHeader("Retry-After", "1");
      return void res.status(429).json({ error: "step_occupe" });
    }
    lectureStepEnCours = true;
    const annulation = new AbortController();
    const annuler = () => annulation.abort();
    res.once("close", annuler);
    try {
      await crochetsEssaiLectureStep.verrouPris?.();
      const octets = await charger(req, res);
      if (!octets || annulation.signal.aborted) return;
      if (formatEnteteStep(octets) !== "step") return void res.status(415).json({ error: "step_fichier" });
      const resultat = await lireStepSandbox(octets, annulation.signal);
      if (annulation.signal.aborted) return;
      if (resultat.ok) return void res.type("application/json").send(resultat.contenu);
      const statut = { step_fichier: 422, step_unite: 422, step_solides: 422, step_limite: 413, step_trop_long: 422, step_indisponible: 503 }[resultat.code];
      res.status(statut).json({ error: resultat.code });
    } finally {
      res.removeListener("close", annuler);
      lectureStepEnCours = false;
    }
  };
}

// Corps STEP borné à ce qui se lit dans le délai (B8.3b), sous la limite commune des références.
const corpsStep = express.raw({ type: ["application/octet-stream", "application/step"], limit: LIMITE_CORPS_STEP_OCTETS, inflate: false });
sandboxReferencesRouter.post("/lire-step", lectureStep(async (req, res) => {
  const encodage = req.get("Content-Encoding");
  if (encodage && encodage.toLowerCase() !== "identity") {
    res.status(415).json({ error: "step_fichier" });
    return null;
  }
  try {
    await new Promise<void>((resolve, reject) => corpsStep(req, res, (erreur) => erreur ? reject(erreur) : resolve()));
  } catch (erreur) {
    if ((erreur as { type?: string }).type !== "entity.too.large") throw erreur;
    res.status(413).json({ error: "step_limite" });
    return null;
  }
  return Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
}));

sandboxReferencesRouter.get("/:id/scene-step", lectureStep(async (req, res) => {
  const resultat = await pool.query<{ contenu: Buffer }>(
    "SELECT contenu FROM sandbox_references_fichiers WHERE id = $1 AND proprietaire_id = $2 AND format = 'step'",
    [String(req.params["id"]), req.user!.id],
  );
  const ligne = resultat.rows[0];
  if (ligne) return ligne.contenu;
  res.status(404).json({ error: "not_found" });
  return null;
}));

sandboxReferencesRouter.post("/", express.raw({ type: () => true, limit: LIMITE_FICHIER_REFERENCE }), async (req, res) => {
  const format = String(req.headers["x-fadi-format"] ?? "").trim().toLowerCase() as FormatReference;
  const octets = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  // Un STEP archivé doit pouvoir être relu (scène) : même borne que la prélecture (B8.3b).
  if (format === "step" && octets.length > LIMITE_CORPS_STEP_OCTETS) return void res.status(413).json({ error: "step_limite" });
  if (format === "step" && formatEnteteStep(octets) === "step" && !stepTermine(octets)) return void res.status(422).json({ error: "step_fichier", message: "Fichier STEP incomplet : la fin END-ISO-10303-21 est absente." });
  if (!FORMATS.includes(format) || !contenuConforme(format, octets)) return void res.status(415).json({ error: "unsupported_media_type", message: "Fichier OBJ, STL, IFC, IFCZIP, PDF, glTF, GLB, PLY, 3MF, DAE, 3DS, FBX, KML, KMZ, PRJ, LAS, LAZ, XYZ, PTS, SVG ou STEP attendu, conforme au format annoncé." });
  let nom: string;
  try {
    nom = decodeURIComponent(String(req.headers["x-fadi-nom"] ?? "")).trim();
  } catch {
    nom = "";
  }
  if (nom.length < 1 || nom.length > 200 || /[\\/\u0000-\u001f]/.test(nom)) return void res.status(400).json({ error: "invalid_input", message: "Nom de fichier : 1 à 200 caractères, sans chemin.", champs: ["nom"] });
  const empreinte = createHash("sha256").update(octets).digest("hex");
  const insere = await pool.query<Ligne>(
    `INSERT INTO sandbox_references_fichiers (id, proprietaire_id, nom, format, taille, empreinte, contenu) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (proprietaire_id, empreinte) DO NOTHING RETURNING ${COLONNES}`,
    [newId("sbxref"), req.user!.id, nom, format, octets.length, empreinte, octets],
  );
  if (insere.rows[0]) return void res.status(201).json({ fichier: fichier(insere.rows[0]) });
  const deja = await pool.query<Ligne>(`SELECT ${COLONNES} FROM sandbox_references_fichiers WHERE proprietaire_id = $1 AND empreinte = $2`, [req.user!.id, empreinte]);
  // Une archive antérieure a pu recevoir ces mêmes octets sous l'étiquette IFC (signature Part 21 commune).
  if (format === "step" && deja.rows[0]?.format !== "step") return void res.status(409).json({ error: "reference_format_conflict" });
  res.status(200).json({ fichier: fichier(deja.rows[0]!) });
});

sandboxReferencesRouter.get("/:id", async (req, res) => {
  const r = await pool.query<Ligne & { contenu: Buffer }>(`SELECT ${COLONNES}, contenu FROM sandbox_references_fichiers WHERE id = $1 AND proprietaire_id = $2`, [String(req.params["id"]), req.user!.id]);
  const l = r.rows[0];
  if (!l) return void res.status(404).json({ error: "not_found" });
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("X-Fadi-Empreinte", l.empreinte);
  res.setHeader("X-Fadi-Format", l.format);
  res.send(l.contenu);
});
