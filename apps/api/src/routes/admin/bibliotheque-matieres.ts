/**
 * Bibliothèque de matières de la Planche — import par l'administrateur (famille F12, lot 2 ; validation #93 du
 * 4.12.2026). Monté dans `adminRouter`, donc derrière `requirePlatformRole("admin")` : 404 pour tout non-administrateur.
 *
 *   POST /admin/addons/bibliotheque-matieres?essai=1  { nom, contenu (octets du fichier CSV en base 64) } → 200
 *                                                     { nouvelles, deja, refus, versions } : jugement seul, rien n'est
 *                                                     écrit ni journalisé.
 *   POST /admin/addons/bibliotheque-matieres          même corps → 201 { fichier, ajoutees, deja, refus, versions } : le
 *                                                     fichier est archivé tel quel (une fois par empreinte), les matières
 *                                                     nouvelles rangées, les lignes refusées rendues avec leur numéro et
 *                                                     leur motif ; journalisé (`admin.bibliotheque_matieres.imported`).
 *                                                     Fichier illisible ou sans matière valable → 400 { error:
 *                                                     "invalid_file", motif: vide | en-tete | trop-de-lignes |
 *                                                     aucune-matiere, detail }.
 *
 *   (F12, lot 5a ; validation 111) Le corps peut porter `images: [{ nom, contenu (octets en base 64) }]` : les images PNG
 *   ou JPEG nommées par la colonne `image` du fichier (au plus 32, 32 Mo chacune depuis le lot 5c, 40 Mo en tout). Une
 *   ligne dont l'image manque, n'est ni PNG ni JPEG ou dépasse 8 192 px est refusée avec son motif (image, image-format, image-bornes) ;
 *   une image sans taille réelle ou sans licence aussi (taille, licence). Seules les images employées sont archivées.
 *   GET  /admin/addons/bibliotheque-matieres/fichiers { fichiers: [{ id, nom, taille, empreinte, importeLe, matieres }] }
 *
 * Le fichier archivé se télécharge par la route commune `GET /admin/addons/bibliotheque/fichiers/:id`.
 * Une version rangée ne change jamais : la même version d'une matière avec d'autres valeurs est refusée
 * (`version-existante`) ; une nouvelle valeur passe par une version plus haute.
 */
import { createHash } from "node:crypto";
import { Router } from "express";
import { OCTETS_ORIGINAL_MAX, type ImageRecue } from "@parcours/sandbox-planche-model";
import { BORNES_ARCHIVE, estNomArchive, lireOctetsArchive } from "../../lib/sandbox-fichiers.js";
import { importerFichierMatieres, jugerFichierMatieres, listerFichiersMatieres } from "../../lib/sandbox-bibliotheque-matieres.js";
import { corpsPlanche } from "../../lib/corps-planche.js";
import { jusquAuBout } from "../../lib/dessin-a-part.js";
import { clientIp } from "../../lib/audit.js";
import { deposerOriginal } from "../../lib/sandbox-textures.js";

export const adminBibliothequeMatieresRouter = Router();
/** (F12, lot 5a) Bornes des images jointes au fichier. */
export const BORNES_IMAGES_MATIERES = { nombre: 32, total: 40 * 1024 * 1024, corps: 56 * 1024 * 1024 } as const;
const corps = corpsPlanche(() => BORNES_IMAGES_MATIERES.corps, { contenu: "objet" });

/** Images reçues : base 64 stricte, nom de fichier simple, noms distincts (sans casse), bornes ; empreinte SHA-256. */
function lireImages(v: unknown): { ok: true; images: ImageRecue[] } | { ok: false; statut: 400 | 413; detail: string } {
  if (v === undefined) return { ok: true, images: [] };
  if (!Array.isArray(v) || v.length > BORNES_IMAGES_MATIERES.nombre) return { ok: false, statut: 400, detail: `images : ${BORNES_IMAGES_MATIERES.nombre} au plus` };
  const images: ImageRecue[] = [];
  const noms = new Set<string>();
  let total = 0;
  for (const x of v as unknown[]) {
    const i = x as Record<string, unknown> | null;
    if (!i || typeof i !== "object" || Object.keys(i).some((k) => !["nom", "contenu"].includes(k)) || !estNomArchive(i["nom"]) || typeof i["contenu"] !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(i["contenu"]) || i["contenu"].length % 4 !== 0) {
      return { ok: false, statut: 400, detail: "images : [{ nom, contenu (base 64) }]" };
    }
    const cle = i["nom"].trim().toLowerCase();
    if (noms.has(cle)) return { ok: false, statut: 400, detail: `image en double : ${i["nom"]}` };
    noms.add(cle);
    const octets = Buffer.from(i["contenu"], "base64");
    if (octets.length > OCTETS_ORIGINAL_MAX) return { ok: false, statut: 413, detail: `${i["nom"]} : ${OCTETS_ORIGINAL_MAX / (1024 * 1024)} Mo au plus` };
    total += octets.length;
    if (total > BORNES_IMAGES_MATIERES.total) return { ok: false, statut: 413, detail: "images : 40 Mo en tout au plus" };
    images.push({ nom: i["nom"], octets: new Uint8Array(octets), empreinte: createHash("sha256").update(octets).digest("hex") });
  }
  return { ok: true, images };
}

adminBibliothequeMatieresRouter.post("/addons/bibliotheque-matieres", corps, jusquAuBout(async (req, res) => {
  const { essai } = req.query as Record<string, unknown>;
  if (essai !== undefined && essai !== "1") return void res.status(400).json({ error: "invalid_input", detail: "essai : 1" });
  const b = req.body as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Object.keys(b).some((k) => !["nom", "contenu", "images"].includes(k)) || !estNomArchive(b["nom"])) {
    return void res.status(400).json({ error: "invalid_input", detail: `{ nom (${BORNES_ARCHIVE.nom} caractères au plus, sans chemin), contenu (base 64) }` });
  }
  const octets = lireOctetsArchive(b["contenu"]);
  if (!octets.ok) return void res.status(octets.statut).json({ error: octets.statut === 413 ? "too_large" : "invalid_input", detail: octets.detail });
  const images = lireImages(b["images"]);
  if (!images.ok) return void res.status(images.statut).json({ error: images.statut === 413 ? "too_large" : "invalid_input", detail: images.detail });
  if (essai === "1") {
    const j = await jugerFichierMatieres(new TextDecoder("utf-8").decode(octets.octets), images.images);
    if (!j.ok) return void res.status(400).json({ error: "invalid_file", motif: j.erreur, detail: j.detail });
    return void res.json({ nouvelles: j.nouvelles, deja: j.deja, refus: j.refus, versions: j.versions });
  }
  const r = await importerFichierMatieres(req.user!.id, b["nom"], octets.octets, clientIp(req), images.images);
  if (!r.ok) return void res.status(400).json({ error: "invalid_file", motif: r.erreur, detail: r.detail });
  // (F12, lot 5c) Les images des textures sont aussi rangées par `/sandbox/textures` (une fois par empreinte, base ou
  // stockage objet), avec leurs tâches de dérivés : la Planche les lit de là, en dérivés choisis par le moteur 3D.
  for (const img of r.servies) await deposerOriginal(Buffer.from(img.octets), img.nom, req.user!.id);
  res.status(201).json({ fichier: r.fichier, ajoutees: r.ajoutees, deja: r.deja, refus: r.refus, versions: r.versions });
}));

adminBibliothequeMatieresRouter.get("/addons/bibliotheque-matieres/fichiers", async (_req, res) => {
  res.json({ fichiers: await listerFichiersMatieres() });
});
