/**
 * Jeux de population (PLA-130) : lecture seule des jeux qualifiés, publiés avec leur source, ou refusés avec leur motif.
 *   GET /demographie                      jeux (HCP/RGPH par niveau, WorldPop, GHSL) et comparaison des niveaux du recensement
 *   GET /demographie/unites?q=            population légale des unités dont le nom contient le texte (2 à 80 caractères)
 *   GET /demographie/point?lon=&lat=      unités du recensement contenant le point, et estimation de la cellule WorldPop
 * Chaque réponse lit la base dans un seul instantané ; rien n'est écrit.
 */
import { Router } from "express";
import { erreur, transaction } from "../../lib/geodata/acces.js";
import { chercherPopulation, jeuxPopulation, populationAuPoint, rapprochementPopulation } from "../../lib/geodata/demographie-publication.js";
import { lectureAPosition, nombreDemande, parametresLecture } from "../../lib/geodata/nombre-demande.js";

export const demographieRouter = Router();

demographieRouter.get("/demographie", async (_req, res) => {
  res.json(await transaction(async (ex) => {
    const jeux = await jeuxPopulation(ex);
    return { jeux, rapprochement: await rapprochementPopulation(ex, jeux) };
  }, "lecture-coherente"));
});

demographieRouter.get("/demographie/unites", async (req, res) => {
  const texte = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
  if (texte.length < 2 || texte.length > 80) return erreur(res, 400, "invalid_input", "Recherche de 2 à 80 caractères attendue.");
  res.json(await transaction(async (ex) => {
    const jeux = await jeuxPopulation(ex);
    return { jeux, ...(await chercherPopulation(ex, jeux, texte)) };
  }, "lecture-coherente"));
});

lectureAPosition(demographieRouter, "/demographie/point", async (req, res) => {
  const lu = parametresLecture(req);
  const lon = nombreDemande(lu["lon"]), lat = nombreDemande(lu["lat"]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    return erreur(res, 400, "invalid_input", "Coordonnées lon / lat attendues (WGS 84).");
  }
  res.json(await transaction(async (ex) => {
    const jeux = await jeuxPopulation(ex);
    return { jeux, ...(await populationAuPoint(ex, jeux, lon, lat)) };
  }, "lecture-coherente"));
});
