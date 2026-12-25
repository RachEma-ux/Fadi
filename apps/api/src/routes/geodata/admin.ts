/**
 * Administration des données GeoData (concept § 3, plan GD-03) : préparer (gestionnaire de données), publier ou retirer
 * (responsable de publication), attribuer les rôles (administrateur GeoData). Trois capacités séparées, attribuées dans
 * `geodata_roles` ; aucun rôle de projet ni de plateforme n'en donne. La publication exige des contrôles réussis et des
 * droits de consultation et de tuiles autorisés : un droit inconnu bloque la publication (concept § 7.2).
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import { estRoleGeoData, type Capacite } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { capacites, erreur, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { lireDemandePublication, motifEmpriseInvalide } from "../../lib/geodata/emprise-couverte.js";
import { blocagesPublication } from "../../lib/geodata/verdict-publication.js";
import { COLONNES_VERSION, lireVersion } from "./consultation.js";

export const adminRouter = Router();

const exiger = (...c: Capacite[]) => async (req: Request, res: Response, next: NextFunction) => {
  const caps = await capacites(req.user!.id);
  if (!c.some((x) => caps.has(x))) {
    await journal(req.user!.id, "admin.refuse", req.path, "refus", { capacites: c });
    return erreur(res, 403, "forbidden", "Rôle GeoData requis pour cette action.");
  }
  next();
};

/** Versions communes, la plus récente d'abord ; `?etat=preparation` : celles qui attendent leur publication. */
adminRouter.get("/admin/versions", exiger("preparer-version", "publier-version"), async (req, res) => {
  const enPreparation = req.query["etat"] === "preparation";
  if (req.query["etat"] !== undefined && !enPreparation) return erreur(res, 400, "invalid_input", "État inconnu.", { champs: ["etat"] });
  const lignes = await requete(`SELECT ${COLONNES_VERSION}, v.preparee_le, (SELECT count(*) FROM geodata_couches c WHERE c.version_id = v.id) AS couches
    FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id WHERE v.espace_id IS NULL AND (NOT $1::boolean OR v.etat = 'preparation') ORDER BY v.preparee_le DESC LIMIT 200`, [enPreparation]);
  res.json({ versions: lignes.map((l) => ({ ...lireVersion(l), prepareeLe: l["preparee_le"], couches: Number(l["couches"]) })) });
});

/** Ce qui empêche la publication, à montrer avant le geste ; la publication refait le même contrôle sous verrou. */
adminRouter.get("/admin/versions/:id/verdict", exiger("preparer-version", "publier-version"), async (req, res) => {
  const [v] = await requete(`SELECT etat, droits, controles, qualification, qualification_motif, qualification_decision
    FROM geodata_versions WHERE id = $1 AND espace_id IS NULL`, [String(req.params["id"])]);
  if (!v) return introuvable(res);
  res.json({ etat: v["etat"], blocages: v["etat"] === "preparation" ? await blocagesPublication(pool, v) : [] });
});

adminRouter.post("/admin/versions/:id/publier", exiger("publier-version"), async (req, res) => {
  const demande = lireDemandePublication(req.body);
  if (!demande.ok) return erreur(res, 400, "invalid_input", demande.message, { champs: demande.champs });
  const { emprise, empreinte } = demande;
  const id = String(req.params["id"]);
  const acteur = req.user!.id;
  const resultat = await transaction(async (c) => {
    const [v] = await requete(`SELECT etat, empreinte, droits, controles, qualification, qualification_motif, qualification_decision
      FROM geodata_versions WHERE id = $1 AND espace_id IS NULL FOR UPDATE`, [id], c);
    if (!v) return { genre: "absente" } as const;
    if (v["etat"] !== "preparation") return { genre: "hors_preparation", etat: v["etat"] } as const;
    if (empreinte !== undefined && v["empreinte"] !== empreinte) return { genre: "modifiee" } as const;

    const motifs = [...new Set((await blocagesPublication(c, v)).map((x) => x.message))];
    if (motifs.length) {
      await journal(acteur, "version.publication_refusee", id, "refus", { motifs }, c);
      return { genre: "refusee", motifs } as const;
    }

    const invalide = emprise && await motifEmpriseInvalide(emprise, c);
    if (invalide) return { genre: "emprise_invalide", motif: invalide } as const;

    // Le contrôle et la publication relisent la version préparée sous le même verrou.
    await requete(`UPDATE geodata_versions SET etat = 'publiee', publiee_par = $2, publiee_le = now(),
        emprise_couverte = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3::text), 4326)), emprise_couverte_base = $4
      WHERE id = $1 AND etat = 'preparation'`, [id, acteur, emprise?.geojson ?? null, emprise?.base ?? null], c);
    await journal(acteur, "version.publiee", id, "succes", emprise ? { empriseCouverte: emprise.base } : {}, c);
    return { genre: "publiee" } as const;
  });
  if (resultat.genre === "absente") return introuvable(res);
  if (resultat.genre === "hors_preparation") return erreur(res, 409, "deja_publiee", "Seule une version en préparation se publie.", { etat: resultat.etat });
  if (resultat.genre === "modifiee") return erreur(res, 409, "version_modifiee", "La version a changé depuis son affichage.");
  if (resultat.genre === "refusee") return erreur(res, 409, "publication_bloquee", "Publication bloquée.", { motifs: resultat.motifs });
  if (resultat.genre === "emprise_invalide") return erreur(res, 400, "invalid_input", resultat.motif, { champs: ["empriseCouverte.geometrie"] });
  res.json({ id, etat: "publiee" });
});

adminRouter.post("/admin/versions/:id/retirer", exiger("publier-version"), async (req, res) => {
  const { motif } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof motif !== "string" || motif.trim().length < 3 || motif.length > 500) return erreur(res, 400, "invalid_input", "Motif de retrait obligatoire (3 à 500 caractères).", { champs: ["motif"] });
  const lignes = await requete(`UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = $2 WHERE id = $1 AND espace_id IS NULL AND etat = 'publiee' RETURNING id`, [String(req.params["id"]), motif.trim()]);
  if (!lignes.length) return introuvable(res);
  await journal(req.user!.id, "version.retiree", String(req.params["id"]), "succes");
  res.json({ id: String(req.params["id"]), etat: "retiree" });
});

adminRouter.get("/admin/roles", exiger("gerer-roles"), async (_req, res) => {
  const lignes = await requete(`SELECT r.user_id, r.role, r.attribue_le, u.email FROM geodata_roles r JOIN users u ON u.id = r.user_id ORDER BY u.email, r.role`);
  res.json({ roles: lignes.map((l) => ({ userId: l["user_id"], email: l["email"], role: l["role"], attribueLe: l["attribue_le"] })) });
});

adminRouter.put("/admin/roles/:userId/:role", exiger("gerer-roles"), async (req, res) => {
  if (!estRoleGeoData(String(req.params["role"]))) return erreur(res, 400, "invalid_input", "Rôle GeoData inconnu.", { champs: ["role"] });
  const [u] = await requete(`SELECT id FROM users WHERE id = $1`, [String(req.params["userId"])]);
  if (!u) return introuvable(res);
  await requete(`INSERT INTO geodata_roles (user_id, role, attribue_par) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [String(req.params["userId"]), String(req.params["role"]), req.user!.id]);
  await journal(req.user!.id, "role.attribue", String(req.params["userId"]), "succes", { role: String(req.params["role"]) });
  res.json({ userId: String(req.params["userId"]), role: String(req.params["role"]) });
});

adminRouter.delete("/admin/roles/:userId/:role", exiger("gerer-roles"), async (req, res) => {
  const lignes = await requete(`DELETE FROM geodata_roles WHERE user_id = $1 AND role = $2 RETURNING user_id`, [String(req.params["userId"]), String(req.params["role"])]);
  if (!lignes.length) return introuvable(res);
  await journal(req.user!.id, "role.retire", String(req.params["userId"]), "succes", { role: String(req.params["role"]) });
  res.status(204).end();
});
