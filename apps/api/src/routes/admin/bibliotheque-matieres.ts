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
 *   GET  /admin/addons/bibliotheque-matieres/fichiers { fichiers: [{ id, nom, taille, empreinte, importeLe, matieres }] }
 *
 * Le fichier archivé se télécharge par la route commune `GET /admin/addons/bibliotheque/fichiers/:id`.
 * Une version rangée ne change jamais : la même version d'une matière avec d'autres valeurs est refusée
 * (`version-existante`) ; une nouvelle valeur passe par une version plus haute.
 */
import express, { Router } from "express";
import { BORNES_ARCHIVE, estNomArchive, lireOctetsArchive } from "../../lib/sandbox-fichiers.js";
import { importerFichierMatieres, jugerFichierMatieres, listerFichiersMatieres } from "../../lib/sandbox-bibliotheque-matieres.js";
import { clientIp } from "../../lib/audit.js";

export const adminBibliothequeMatieresRouter = Router();
const corps = express.json({ limit: BORNES_ARCHIVE.corps });

adminBibliothequeMatieresRouter.post("/addons/bibliotheque-matieres", corps, async (req, res) => {
  const { essai } = req.query as Record<string, unknown>;
  if (essai !== undefined && essai !== "1") return void res.status(400).json({ error: "invalid_input", detail: "essai : 1" });
  const b = req.body as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Object.keys(b).some((k) => !["nom", "contenu"].includes(k)) || !estNomArchive(b["nom"])) {
    return void res.status(400).json({ error: "invalid_input", detail: `{ nom (${BORNES_ARCHIVE.nom} caractères au plus, sans chemin), contenu (base 64) }` });
  }
  const octets = lireOctetsArchive(b["contenu"]);
  if (!octets.ok) return void res.status(octets.statut).json({ error: octets.statut === 413 ? "too_large" : "invalid_input", detail: octets.detail });
  if (essai === "1") {
    const j = await jugerFichierMatieres(new TextDecoder("utf-8").decode(octets.octets));
    if (!j.ok) return void res.status(400).json({ error: "invalid_file", motif: j.erreur, detail: j.detail });
    return void res.json({ nouvelles: j.nouvelles, deja: j.deja, refus: j.refus, versions: j.versions });
  }
  const r = await importerFichierMatieres(req.user!.id, b["nom"], octets.octets, clientIp(req));
  if (!r.ok) return void res.status(400).json({ error: "invalid_file", motif: r.erreur, detail: r.detail });
  res.status(201).json({ fichier: r.fichier, ajoutees: r.ajoutees, deja: r.deja, refus: r.refus, versions: r.versions });
});

adminBibliothequeMatieresRouter.get("/addons/bibliotheque-matieres/fichiers", async (_req, res) => {
  res.json({ fichiers: await listerFichiersMatieres() });
});
