/**
 * Bibliothèque d'éléments de la Planche du Sandbox (écart 8 de l'audit des extensions, décision du maître d'ouvrage du
 * 28.11.2026) : lecture. Interface ≠ base de données : la Planche ne code aucun mur, aucune porte, aucune fenêtre ; elle
 * lit ici les éléments rangés en base depuis des fichiers sourcés importés par l'administrateur
 * (`routes/admin/bibliotheque.ts`). Tables livrées vides : sans fichier importé, la liste est vide et la Planche le dit.
 *
 * Route montée sous `/sandbox/bibliotheque` (compte connecté exigé, 401 sinon) :
 *
 *   GET / → 200 { elements: [{ id, genre, nom, version, source, parametres, fichier: { id, nom, importeLe } }] } — la
 *           version la plus haute de chaque élément, relue avec les règles du modèle de la Planche.
 *   GET /matieres → 200 { matieres: [{ id, version, nom, categorie, couleur, opacite?, epaisseur?, source, fichier }] }
 *           (F12, lot 2) bibliothèque de matières, même règle : version la plus haute, relue par le modèle.
 *   GET /nuanciers → 200 { teintes: [{ nuancier, code, version, nom, couleur, source, fichier }] } (F12, lot 3) teintes des
 *           nuanciers chargés par l'administrateur (couleurs = équivalents écran), même règle.
 */
import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { lireBibliotheque } from "../lib/sandbox-bibliotheque.js";
import { lireBibliothequeMatieres } from "../lib/sandbox-bibliotheque-matieres.js";
import { lireNuanciers } from "../lib/sandbox-nuanciers.js";

export const sandboxBibliothequeRouter = Router();
sandboxBibliothequeRouter.use(requireAuth);

sandboxBibliothequeRouter.get("/", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ elements: await lireBibliotheque() });
});

sandboxBibliothequeRouter.get("/matieres", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ matieres: await lireBibliothequeMatieres() });
});

sandboxBibliothequeRouter.get("/nuanciers", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ teintes: await lireNuanciers() });
});
