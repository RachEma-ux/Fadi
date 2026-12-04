import { Router } from "express";
import { erreur, requete } from "../../lib/geodata/acces.js";
import { lireRegistreDocumentaire } from "../../lib/geodata/registre-documentaire.js";
/** Lecture de l'archive existante D-GD-29. Aucun appel fournisseur ou publication. */
export const registreSourcesRouter = Router();
registreSourcesRouter.get("/registre-sources", async (_req, res) => {
  const [ligne] = await requete<{ contenu: Buffer }>(
    "SELECT contenu FROM geodata_fichiers WHERE chemin = $1 AND retire_le IS NULL AND taille <= $2",
    ["registre/registre-universel-v2.json", 2_000_000],
  );
  if (!ligne) { res.json({ registre: null }); return; }
  try { res.json({ registre: lireRegistreDocumentaire(JSON.parse(ligne.contenu.toString("utf8"))) }); }
  catch { erreur(res, 500, "registre_invalide", "Impossible de lire le registre."); }
});
