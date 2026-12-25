/**
 * Textures des matières de la Planche (F12 « Matières, textures », lot 5c, repris de #699 ; maquette F12.4 validée par Roch le 5.12.2026).
 * Interface ≠ base de données : aucune image n'est fournie par Fadi ; la personne dépose l'image qu'elle a le droit
 * d'employer et déclare sa source et sa licence dans la Planche.
 *
 * Routes montées sous `/sandbox/textures` (compte connecté exigé, 401 sinon) :
 *
 *   POST /                                corps brut (image PNG, JPEG ou WebP ; en-tête X-Fadi-Nom : nom du fichier
 *                                         encodé URI) → 201 { texture } (200 si cette image était déjà rangée) ; type
 *                                         non reconnu dans les octets → 415 ; plus de 8 192 px de côté → 422 ; nom
 *                                         illisible → 400 ; plus de 32 Mo → 413.
 *   GET  /taches?format=ktx2&limite=50    → { taches: TacheDerive[] } dérivés en attente (administrateur : Compute Engine).
 *   GET  /:empreinte                      → { texture } : taille, pixels, état des dérivés ; 404 si inconnue.
 *   GET  /:empreinte/original             → les octets reçus, tels quels.
 *   GET  /:empreinte/derives/:niveau.:format → un dérivé prêt ; 404 tant qu'il est à produire.
 *   PUT  /:empreinte/derives/:niveau.:format corps brut (en-tête X-Fadi-Producteur) → { etat: "pret", deja } ; dépôt par
 *                                         le compte de l'original (repli navigateur) ou un administrateur (Compute
 *                                         Engine) ; format ou dimensions différents de la tâche → 422.
 *
 * Les octets d'une empreinte ne changent jamais : les fichiers se gardent en cache (privé) une année.
 */
import { Router, type Response } from "express";
import { BORNES_ORIGINAL_TEXTURE, FORMATS_DERIVES, type FormatDerive } from "@parcours/sandbox-planche-model";
import { requireAuth } from "../middleware/require-auth.js";
import { corpsPlanche } from "../lib/corps-planche.js";
import { jusquAuBout } from "../lib/dessin-a-part.js";
import { envoyerFichier, FichierCorrompu } from "../lib/stockage-objet/index.js";
import { deposerDerive, deposerOriginal, EMPREINTE_TEXTURE, ligneDerive, ligneOriginal, lireTextureRangee, PRODUCTEUR, tachesEnAttente } from "../lib/sandbox-textures.js";

export const sandboxTexturesRouter = Router();
sandboxTexturesRouter.use(requireAuth);

const prive = (res: Response) => res.setHeader("Cache-Control", "private, no-store");
const brut = corpsPlanche(() => BORNES_ORIGINAL_TEXTURE.octets, { contenu: "fichier" });
export const DERIVE_TEXTURE = /^(vignette|1k|2k|4k)\.(webp|ktx2)$/;

sandboxTexturesRouter.post("/", brut, jusquAuBout(async (req, res) => {
  prive(res);
  const octets = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  let nom: string;
  try {
    nom = decodeURIComponent(String(req.headers["x-fadi-nom"] ?? "")).trim();
  } catch {
    nom = "";
  }
  const r = await deposerOriginal(octets, nom, req.user!.id);
  if ("refus" in r) {
    const statut = r.refus === "type" ? 415 : r.refus === "pixels" ? 422 : 400;
    return void res.status(statut).json({ error: r.refus === "nom" ? "invalid_input" : r.refus === "type" ? "unsupported_media_type" : "image_trop_grande", message: r.message });
  }
  res.status(r.nouvelle ? 201 : 200).json({ texture: r.texture });
}));

sandboxTexturesRouter.get("/taches", async (req, res) => {
  prive(res);
  if (req.user!.platformRole !== "admin") return void res.status(403).json({ error: "forbidden", message: "Réservé au Compute Engine (administrateur)." });
  const f = String(req.query["format"] ?? "");
  const format = (FORMATS_DERIVES as readonly string[]).includes(f) ? (f as FormatDerive) : undefined;
  if (f && !format) return void res.status(400).json({ error: "invalid_input", champs: ["format"] });
  res.json({ taches: await tachesEnAttente({ format, limite: Number(req.query["limite"] ?? 50) || 50 }) });
});

sandboxTexturesRouter.get("/:empreinte", async (req, res) => {
  prive(res);
  const t = await lireTextureRangee(String(req.params["empreinte"]));
  if (!t) return void res.status(404).json({ error: "not_found" });
  res.json({ texture: t });
});

/** Sert un original ou un dérivé (contrôle d'empreinte et de taille) ; aussi par les liens de consultation. */
export async function servirFichierTexture(res: Response, ligne: Awaited<ReturnType<typeof ligneOriginal>>): Promise<void> {
  if (!ligne) return void res.status(404).json({ error: "not_found" });
  res.setHeader("Content-Type", ligne.mime);
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.setHeader("X-Fadi-Empreinte", ligne.sha256);
  try {
    await envoyerFichier(res, ligne, { sha256: ligne.sha256, taille: ligne.taille });
  } catch (e) {
    if (!(e instanceof FichierCorrompu)) throw e;
    if (!res.headersSent) res.status(500).setHeader("Cache-Control", "no-store").json({ error: "fichier_corrompu" });
  }
}

sandboxTexturesRouter.get("/:empreinte/original", async (req, res) => {
  await servirFichierTexture(res, await ligneOriginal(String(req.params["empreinte"])));
});

sandboxTexturesRouter.get("/:empreinte/derives/:fichier", async (req, res) => {
  const m = DERIVE_TEXTURE.exec(String(req.params["fichier"]));
  if (!m) return void res.status(404).json({ error: "not_found" });
  await servirFichierTexture(res, await ligneDerive(String(req.params["empreinte"]), m[1]!, m[2]!));
});

sandboxTexturesRouter.put("/:empreinte/derives/:fichier", brut, async (req, res) => {
  prive(res);
  const empreinte = String(req.params["empreinte"]);
  const m = DERIVE_TEXTURE.exec(String(req.params["fichier"]));
  if (!m || !EMPREINTE_TEXTURE.test(empreinte)) return void res.status(404).json({ error: "not_found" });
  const producteur = String(req.headers["x-fadi-producteur"] ?? "").trim();
  if (!PRODUCTEUR.test(producteur)) return void res.status(400).json({ error: "invalid_input", message: "En-tête X-Fadi-Producteur attendu (ex. « compute-engine », « navigateur »).", champs: ["producteur"] });
  const octets = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const r = await deposerDerive(empreinte, m[1]!, m[2]!, octets, producteur, { id: req.user!.id, admin: req.user!.platformRole === "admin" });
  if ("refus" in r) {
    const statut = r.refus === "inconnu" ? 404 : r.refus === "interdit" ? 403 : 422;
    return void res.status(statut).json({ error: r.refus, message: r.message });
  }
  res.json(r);
});
