import { Router } from "express";
import { erreur, espacePersonnel, introuvable, requete, VERSION_CONSULTABLE } from "../../lib/geodata/acces.js";
import { dateCivile, lireConstat, sqlContraintesSite } from "../../lib/studio05/contraintes.js";

export const contraintesSiteRouter = Router();
contraintesSiteRouter.get("/contraintes-site", async (req, res) => {
  const { zone, revision, couche, famille, date } = req.query;
  if (typeof zone !== "string" || typeof couche !== "string" || typeof revision !== "string" ||
      !/^[1-9]\d{0,8}$/.test(revision) || !dateCivile(date) || (famille !== "regles" && famille !== "eau-risques"))
    return erreur(res, 400, "invalid_input", "Périmètre, révision, couche, famille et date requis.");
  const espace = await espacePersonnel(req.user!.id);
  // Même instantané pour droits, géométrie du périmètre et résultats. Les attributs non exposés restent en base.
  const [r] = await requete<{
    revision: number; version: string; attribution: string; licence: string; source: string;
    objets: { code: string; p: Record<string, unknown> }[];
  }>(sqlContraintesSite(VERSION_CONSULTABLE("v","$1")),
    [espace.id, zone, couche, Number(revision), famille === "regles" ? ["clause"] : ["risque","eau"]]);
  if (!r) return introuvable(res);
  if (r.revision !== Number(revision)) return erreur(res, 409, "revision_modifiee", "La révision du périmètre a changé.");
  if (r.objets.length > 500) return erreur(res, 422, "portee_trop_large", "Réduisez le périmètre pour examiner toutes les références.");
  const constats = r.objets.flatMap(({ code, p }) => {
    const lecture = lireConstat(p, famille, date);
    return lecture ? [{ code, ...lecture }] : [];
  });
  res.json({ zone, revision: r.revision, couche, version: r.version, source: r.source, licence: r.licence,
    attribution: r.attribution, date, constats, ecartes: r.objets.length - constats.length });
});
