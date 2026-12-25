/**
 * Administration des données GeoData (concept § 3, plan GD-03) : préparer (gestionnaire de données), publier ou retirer
 * (responsable de publication), attribuer les rôles (administrateur GeoData). Trois capacités séparées, attribuées dans
 * `geodata_roles` ; aucun rôle de projet ni de plateforme n'en donne. La publication exige des contrôles réussis et des
 * droits de consultation et de tuiles autorisés : un droit inconnu bloque la publication (concept § 7.2).
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import { estRoleGeoData, lireDroits, lireQualification, qualificationAdmise, verifierUsage, type Capacite } from "@parcours/geodata-model";
import { capacites, erreur, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { motifArchivesPublication } from "../../lib/geodata/archives-publication.js";
import { lireDemandePublication, motifEmpriseInvalide } from "../../lib/geodata/emprise-couverte.js";
import { sourcesProvisoiresAdmises } from "../../lib/geodata/provisoires.js";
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

/**
 * Versions du catalogue commun. `?etat=publiee` : versions publiées seulement, celles sans emprise déclarée d'abord ; sinon les
 * préparations les plus récentes. `total` compte celles qui répondent à la demande : au-delà de la limite, la liste est incomplète.
 */
const VERSIONS_LUES = 200, VERSIONS_PUBLIEES_LUES = 1_000;
adminRouter.get("/admin/versions", exiger("preparer-version", "publier-version"), async (req, res) => {
  const etat = req.query["etat"];
  if (etat !== undefined && etat !== "publiee") return erreur(res, 400, "invalid_input", "État demandé inconnu.", { champs: ["etat"] });
  const publiees = etat === "publiee";
  const lignes = await requete(`SELECT ${COLONNES_VERSION}, v.preparee_le, (SELECT count(*) FROM geodata_couches c WHERE c.version_id = v.id) AS couches,
      ST_Area(v.emprise_couverte::geography) AS emprise_aire, count(*) OVER ()::int AS total,
      CASE WHEN v.emprise_couverte IS NOT NULL THEN coalesce(d.le, v.publiee_le) END AS emprise_le,
      (SELECT jsonb_build_array(ST_XMin(e), ST_YMin(e), ST_XMax(e), ST_YMax(e)) FROM (SELECT ST_Extent(c.emprise) AS e FROM geodata_couches c WHERE c.version_id = v.id) x WHERE e IS NOT NULL) AS etendue
    FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
    LEFT JOIN (SELECT ressource, max(le) AS le FROM geodata_journal WHERE action = 'version.emprise_declaree' GROUP BY ressource) d ON d.ressource = v.id WHERE v.espace_id IS NULL
    ${publiees ? "AND v.etat = 'publiee' ORDER BY v.emprise_couverte IS NOT NULL, s.titre, v.id" : "ORDER BY v.preparee_le DESC"} LIMIT $1`, [publiees ? VERSIONS_PUBLIEES_LUES : VERSIONS_LUES]);
  // L'emprise déclarée après la publication porte la date du journal ; déclarée avec elle, la date de publication.
  res.json({ total: lignes.length ? Number(lignes[0]!["total"]) : 0, versions: lignes.map((l) => {
    const v = lireVersion(l);
    return { ...v, prepareeLe: l["preparee_le"], couches: Number(l["couches"]), etendue: l["etendue"], empriseCouverte: v.empriseCouverte && { ...v.empriseCouverte, aireM2: Number(l["emprise_aire"]), declareeLe: l["emprise_le"] } };
  }) });
});

adminRouter.post("/admin/versions/:id/publier", exiger("publier-version"), async (req, res) => {
  const demande = lireDemandePublication(req.body);
  if (!demande.ok) return erreur(res, 400, "invalid_input", demande.message, { champs: demande.champs });
  const { emprise } = demande;
  const id = String(req.params["id"]);
  const acteur = req.user!.id;
  const resultat = await transaction(async (c) => {
    const [v] = await requete(`SELECT etat, droits, controles, qualification, qualification_motif, qualification_decision
      FROM geodata_versions WHERE id = $1 AND espace_id IS NULL FOR UPDATE`, [id], c);
    if (!v) return { genre: "absente" } as const;
    if (v["etat"] !== "preparation") return { genre: "hors_preparation", etat: v["etat"] } as const;

    const motifs: string[] = [];
    const droits = lireDroits(v["droits"]);
    for (const u of ["consultation", "tuiles"] as const) {
      const d = verifierUsage(droits, u);
      if (!d.ok) motifs.push(d.motif);
    }
    if ((v["controles"] as Record<string, unknown>)?.["ok"] !== true) motifs.push("Contrôles de qualité non réussis.");
    // Source provisoire (D-GD-54) : publiée seulement sur un environnement qui admet les sources provisoires.
    const q = qualificationAdmise(lireQualification(v["qualification"], v["qualification_motif"], v["qualification_decision"]), sourcesProvisoiresAdmises());
    if (!q.ok) motifs.push(q.motif);
    if (!motifs.length) {
      const motif = await motifArchivesPublication(c, v["controles"]);
      if (motif) motifs.push(motif);
    }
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
  if (resultat.genre === "refusee") return erreur(res, 409, "publication_bloquee", "Publication bloquée.", { motifs: resultat.motifs });
  if (resultat.genre === "emprise_invalide") return erreur(res, 400, "invalid_input", resultat.motif, { champs: ["empriseCouverte.geometrie"] });
  res.json({ id, etat: "publiee" });
});

/**
 * Emprise couverte d'une version déjà publiée sans elle (LIV-004) : déclarée une seule fois, puis figée par le déclencheur
 * `geodata_version_immuable`. Mêmes contrôles qu'à la publication ; la base de la déclaration est tracée au journal.
 */
adminRouter.post("/admin/versions/:id/emprise-couverte", exiger("publier-version"), async (req, res) => {
  const demande = lireDemandePublication(req.body);
  if (!demande.ok) return erreur(res, 400, "invalid_input", demande.message, { champs: demande.champs });
  const { emprise } = demande;
  if (!emprise) return erreur(res, 400, "invalid_input", "Emprise couverte obligatoire.", { champs: ["empriseCouverte"] });
  const id = String(req.params["id"]);
  const acteur = req.user!.id;
  const resultat = await transaction(async (c) => {
    const [v] = await requete("SELECT etat, emprise_couverte_base FROM geodata_versions WHERE id = $1 AND espace_id IS NULL FOR UPDATE", [id], c);
    if (!v) return { genre: "absente" } as const;
    if (v["etat"] !== "publiee") return { genre: "non_publiee", etat: v["etat"] } as const;
    if (v["emprise_couverte_base"] !== null) return { genre: "deja_declaree", base: v["emprise_couverte_base"] } as const;
    const invalide = await motifEmpriseInvalide(emprise, c);
    if (invalide) return { genre: "emprise_invalide", motif: invalide } as const;
    await requete(`UPDATE geodata_versions SET emprise_couverte = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($2::text), 4326)), emprise_couverte_base = $3
      WHERE id = $1`, [id, emprise.geojson, emprise.base], c);
    await journal(acteur, "version.emprise_declaree", id, "succes", { empriseCouverte: emprise.base }, c);
    return { genre: "declaree" } as const;
  });
  if (resultat.genre === "absente") return introuvable(res);
  if (resultat.genre === "non_publiee") return erreur(res, 409, "non_publiee", "L’emprise se déclare ici pour une version publiée seulement.", { etat: resultat.etat });
  if (resultat.genre === "deja_declaree") return erreur(res, 409, "emprise_deja_declaree", "L’emprise couverte de cette version est déjà déclarée ; elle ne change plus.", { empriseCouverte: { base: resultat.base } });
  if (resultat.genre === "emprise_invalide") return erreur(res, 400, "invalid_input", resultat.motif, { champs: ["empriseCouverte.geometrie"] });
  res.json({ id, empriseCouverte: { base: emprise.base } });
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
