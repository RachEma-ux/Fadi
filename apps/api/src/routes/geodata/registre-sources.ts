import { Router } from "express";
import { erreur, requete } from "../../lib/geodata/acces.js";
import { evaluerAcquisition } from "../../lib/geodata/politique-acquisition.js";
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

// Diagnostic de préparation uniquement : aucune géométrie ni URL de fournisseur acceptée,
// aucun plan signé ni job créé à partir d'une source documentaire.
registreSourcesRouter.get("/registre-sources/:id/plan", async (req, res) => {
  const [ligne] = await requete<{ contenu: Buffer }>(
    "SELECT contenu FROM geodata_fichiers WHERE chemin = $1 AND retire_le IS NULL AND taille <= $2",
    ["registre/registre-universel-v2.json", 2_000_000],
  );
  if (!ligne) { erreur(res, 404, "registre_absent", "Le registre documentaire n’est pas encore archivé en base."); return; }
  try {
    const r = lireRegistreDocumentaire(JSON.parse(ligne.contenu.toString("utf8")));
    const sources = r.sources as {id:string}[];
    if (!sources.some(s => s.id === req.params.id)) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
    const diagnostic = evaluerAcquisition({sourceActive:false,versionId:null,connectorVerified:false,coverageVerified:false,qualityVerified:false,rights:{},usage:"consultation",strategie:"remote",conservation:"none",scope:"common",divulgationAutorisee:false,usageCommercial:false,maxBytes:1,maxRequests:1});
    res.json({ diagnostic, execution: false });
  } catch { erreur(res, 500, "registre_invalide", "Impossible de lire le registre."); }
});
