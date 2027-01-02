/**
 * Administration des données GeoData (concept § 3, plan GD-03) : préparer (gestionnaire de données), publier ou retirer
 * (responsable de publication), attribuer les rôles (administrateur GeoData). Trois capacités séparées, attribuées dans
 * `geodata_roles` ; aucun rôle de projet ni de plateforme n'en donne. La publication exige des contrôles réussis et des
 * droits de consultation et de tuiles autorisés : un droit inconnu bloque la publication (concept § 7.2).
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import type { PoolClient } from "pg";
import { estRoleGeoData, motifEcrit, type Capacite } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { capacites, erreur, introuvable, journal, porteEncore, requete, transaction } from "../../lib/geodata/acces.js";
import { corpsContour } from "../../lib/geodata/corps-contour.js";
import { lireDemandePublication, motifEmpriseInvalide } from "../../lib/geodata/emprise-couverte.js";
import { donnerRole, retirerRole } from "../../lib/geodata/roles-geodata.js";
import { utilisationsDesVersions } from "../../lib/geodata/utilisation-versions.js";
import { blocagesPublication } from "../../lib/geodata/verdict-publication.js";
import { ServiceRefuse } from "../../lib/geodata/terrain/services.js";
import { delierRelief, liensReliefs, relierRelief } from "../../lib/geodata/versions-reliefs.js";
import { COLONNES_VERSION, lireVersion } from "./consultation.js";

export const adminRouter = Router();

const sansRole = (res: Response) => erreur(res, 403, "forbidden", "Rôle GeoData requis pour cette action.");
const exiger = (...c: Capacite[]) => async (req: Request, res: Response, next: NextFunction) => {
  const caps = await capacites(req.user!.id);
  if (!c.some((x) => caps.has(x))) {
    await journal(req.user!.id, "admin.refuse", req.path, "refus", { capacites: c });
    return sansRole(res);
  }
  next();
};

/**
 * Versions du catalogue commun. `?etat=publiee` : versions publiées seulement, celles sans emprise déclarée d'abord ; sinon celles qui
 * attendent leur publication d'abord, puis la plus récente. `total` compte celles qui répondent à la demande : au-delà de la limite,
 * la liste est incomplète.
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
    ${publiees ? "AND v.etat = 'publiee' ORDER BY v.emprise_couverte IS NOT NULL, s.titre, v.id" : "ORDER BY (v.etat = 'preparation') DESC, v.preparee_le DESC"} LIMIT $1`, [publiees ? VERSIONS_PUBLIEES_LUES : VERSIONS_LUES]);
  const utilisations = await utilisationsDesVersions(lignes.map((l) => String(l["version_id"])));
  const reliefs = await liensReliefs(lignes.map((l) => String(l["version_id"])), null);
  // L'emprise déclarée après la publication porte la date du journal ; déclarée avec elle, la date de publication.
  res.json({ total: lignes.length ? Number(lignes[0]!["total"]) : 0, versions: lignes.map((l) => {
    const v = lireVersion(l);
    return { ...v, relief: reliefs.get(String(l["version_id"])) ?? null, prepareeLe: l["preparee_le"], couches: Number(l["couches"]), etendue: l["etendue"], utilisation: utilisations.get(String(l["version_id"])), empriseCouverte: v.empriseCouverte && { ...v.empriseCouverte, aireM2: Number(l["emprise_aire"]), declareeLe: l["emprise_le"] } };
  }) });
});

/** Ce qui empêche la publication, à montrer avant le geste ; la publication refait le même contrôle sous verrou. */
adminRouter.get("/admin/versions/:id/verdict", exiger("preparer-version", "publier-version"), async (req, res) => {
  const [v] = await requete(`SELECT etat, droits, controles, qualification, qualification_motif, qualification_decision
    FROM geodata_versions WHERE id = $1 AND espace_id IS NULL`, [String(req.params["id"])]);
  if (!v) return introuvable(res);
  // Étendue des objets : l'écran avertit quand l'emprise déclarée ne la touche pas. Nulle : inconnue, rien n'est dit.
  const [e] = await requete(`SELECT ST_XMin(g) AS ouest, ST_YMin(g) AS sud, ST_XMax(g) AS est, ST_YMax(g) AS nord
    FROM (SELECT ST_Extent(emprise) AS g FROM geodata_couches WHERE version_id = $1) x WHERE g IS NOT NULL`, [String(req.params["id"])]);
  res.json({
    etat: v["etat"], blocages: v["etat"] === "preparation" ? await blocagesPublication(pool, v) : [],
    etendue: e ? [e["ouest"], e["sud"], e["est"], e["nord"]].map(Number) : null,
  });
});

/**
 * Emprise couverte telle que figée à la publication (X-272) : l'administrateur relit ce qu'il a déclaré. La consultation
 * n'en donne que la base : le contour peut venir d'une zone privée.
 */
adminRouter.get("/admin/versions/:id/emprise", exiger("preparer-version", "publier-version"), async (req, res) => {
  const [e] = await requete(`SELECT emprise_couverte_base AS base, ST_AsGeoJSON(emprise_couverte, 15) AS geometrie, ST_NPoints(emprise_couverte) AS sommets
    FROM geodata_versions WHERE id = $1 AND espace_id IS NULL AND emprise_couverte IS NOT NULL`, [String(req.params["id"])]);
  if (!e) return introuvable(res);
  res.json({ base: e["base"], geometrie: JSON.parse(e["geometrie"] as string) as unknown, sommets: Number(e["sommets"]) });
});

adminRouter.post("/admin/versions/:id/publier", exiger("publier-version"), corpsContour, async (req, res) => {
  // Le motif est une trace du geste, distincte de la déclaration d'emprise : lu à part, obligatoire, puis journalisé.
  const { motif: motifLu, ...declaration } = (req.body ?? {}) as Record<string, unknown>;
  const motifPublication = motifEcrit(motifLu);
  if (!motifPublication) return erreur(res, 400, "invalid_input", "Motif de publication obligatoire (10 à 500 caractères).", { champs: ["motif"] });
  const demande = lireDemandePublication(declaration);
  if (!demande.ok) return erreur(res, 400, "invalid_input", demande.message, { champs: demande.champs });
  const { emprise, empreinte, avertissements } = demande;
  const id = String(req.params["id"]);
  const acteur = req.user!.id;
  const resultat = await transaction(async (c) => {
    if (!await porteEncore(c, acteur, "publier-version")) return { genre: "sans_role" } as const;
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
    await journal(acteur, "version.publiee", id, "succes", { ...(emprise ? { empriseCouverte: emprise.base } : {}), ...(avertissements ? { avertissements } : {}), motif: motifPublication }, c);
    return { genre: "publiee" } as const;
  });
  if (resultat.genre === "sans_role") return sansRole(res);
  if (resultat.genre === "absente") return introuvable(res);
  if (resultat.genre === "hors_preparation" && resultat.etat === "retiree") return erreur(res, 409, "version_retiree", "Une version retirée ne se publie plus.", { etat: resultat.etat });
  if (resultat.genre === "hors_preparation") return erreur(res, 409, "deja_publiee", "Seule une version en préparation se publie.", { etat: resultat.etat });
  if (resultat.genre === "modifiee") return erreur(res, 409, "version_modifiee", "La version a changé depuis son affichage.");
  if (resultat.genre === "refusee") return erreur(res, 409, "publication_bloquee", "Publication bloquée.", { motifs: resultat.motifs });
  if (resultat.genre === "emprise_invalide") return erreur(res, 400, "invalid_input", resultat.motif, { champs: ["empriseCouverte.geometrie"] });
  res.json({ id, etat: "publiee", ...(avertissements ? { avertissements } : {}) });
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
  const motif = motifEcrit((req.body as { motif?: unknown } | undefined)?.motif);
  if (!motif) return erreur(res, 400, "invalid_input", "Motif de retrait obligatoire (10 à 500 caractères).", { champs: ["motif"] });
  // Le retrait et sa trace vont ensemble : jamais l'un sans l'autre.
  const retiree = await transaction(async (c) => {
    if (!await porteEncore(c, req.user!.id, "publier-version")) return null;
    const lignes = await requete(`UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = $2 WHERE id = $1 AND espace_id IS NULL AND etat = 'publiee' RETURNING id`, [String(req.params["id"]), motif], c);
    if (lignes.length) await journal(req.user!.id, "version.retiree", String(req.params["id"]), "succes", { motif }, c);
    return lignes.length > 0;
  });
  if (retiree === null) return sansRole(res);
  if (!retiree) return introuvable(res);
  res.json({ id: String(req.params["id"]), etat: "retiree" });
});

/**
 * SRC-173 : relier une version publiée à un relief publié (la 3D et le profil s'ouvrent alors depuis la donnée retenue), ou
 * retirer ce lien. Rôle relu sous verrou, motif obligatoire, geste journalisé dans la même transaction.
 */
const gesteRelief = (agir: (c: PoolClient, req: Request, motif: string) => Promise<object>) => async (req: Request, res: Response) => {
  const motif = motifEcrit((req.body as { motif?: unknown } | undefined)?.motif);
  if (!motif) return sansMotif(res);
  try {
    res.json(await transaction(async (c) => {
      if (!await porteEncore(c, req.user!.id, "publier-version")) throw new ServiceRefuse(403, "forbidden", "Rôle GeoData requis pour cette action.");
      return agir(c, req, motif);
    }));
  } catch (e) {
    if (e instanceof ServiceRefuse) return erreur(res, e.statut, e.code, e.message);
    throw e;
  }
};
adminRouter.put("/admin/versions/:id/relief", exiger("publier-version"), gesteRelief(async (c, req, motif) => {
  const relief = (req.body as { terrainVersionId?: unknown }).terrainVersionId;
  if (typeof relief !== "string" || !relief.trim()) throw new ServiceRefuse(400, "invalid_input", "Version de relief obligatoire.");
  return relierRelief(c, String(req.params["id"]), relief, req.user!.id, motif);
}));
adminRouter.delete("/admin/versions/:id/relief", exiger("publier-version"), gesteRelief(async (c, req, motif) => {
  await delierRelief(c, String(req.params["id"]), req.user!.id, motif);
  return { id: String(req.params["id"]) };
}));

adminRouter.get("/admin/roles", exiger("gerer-roles"), async (req, res) => {
  const lignes = await requete(`SELECT r.user_id, r.role, r.attribue_le, u.email, (u.status = 'active' AND u.deletion_requested_at IS NULL) AS actif FROM geodata_roles r JOIN users u ON u.id = r.user_id ORDER BY u.email, r.role`);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ roles: lignes.map((l) => ({ userId: l["user_id"], email: l["email"], role: l["role"], attribueLe: l["attribue_le"], actif: l["actif"] === true, moi: l["user_id"] === req.user!.id })) });
});

const sansMotif = (res: Response) => erreur(res, 400, "invalid_input", "Motif obligatoire (10 à 500 caractères).", { champs: ["motif"] });
const compteInconnu = (res: Response) => erreur(res, 404, "compte_introuvable", "Aucun compte actif n'a cette adresse.");
const roleInconnu = (res: Response) => erreur(res, 400, "invalid_input", "Rôle GeoData inconnu.", { champs: ["role"] });

/** Compte désigné par son adresse exacte : ni liste des comptes, ni suggestion. L'adresse n'entre pas au journal. */
adminRouter.post("/admin/roles", exiger("gerer-roles"), async (req, res) => {
  const { email, role, motif: motifLu } = (req.body ?? {}) as Record<string, unknown>;
  if (!estRoleGeoData(role)) return roleInconnu(res);
  const motif = motifEcrit(motifLu);
  if (!motif) return sansMotif(res);
  const adresse = typeof email === "string" ? email.trim() : "";
  if (!adresse || adresse.length > 254) return erreur(res, 400, "invalid_input", "Adresse e-mail du compte obligatoire.", { champs: ["email"] });
  const comptes = await requete<{ id: string }>(`SELECT u.id FROM users u WHERE lower(u.email) = lower($1) AND (u.status = 'active' AND u.deletion_requested_at IS NULL)`, [adresse]);
  if (comptes.length !== 1) return compteInconnu(res);
  const resultat = await transaction((c) => donnerRole(c, { acteur: req.user!.id, userId: comptes[0]!.id, role, motif }));
  if (resultat === "auteur-sans-role") return sansRole(res);
  if (resultat === "compte-inactif") return compteInconnu(res);
  res.status(resultat === "donne" ? 201 : 200).json({ role, resultat });
});

adminRouter.put("/admin/roles/:userId/:role", exiger("gerer-roles"), async (req, res) => {
  const userId = String(req.params["userId"]);
  const role = String(req.params["role"]);
  if (!estRoleGeoData(role)) return roleInconnu(res);
  const motif = motifEcrit((req.body as { motif?: unknown } | undefined)?.motif);
  if (!motif) return sansMotif(res);
  const [u] = await requete(`SELECT u.id FROM users u WHERE u.id = $1 AND (u.status = 'active' AND u.deletion_requested_at IS NULL)`, [userId]);
  if (!u) return introuvable(res);
  const resultat = await transaction((c) => donnerRole(c, { acteur: req.user!.id, userId, role, motif }));
  if (resultat === "auteur-sans-role") return sansRole(res);
  if (resultat === "compte-inactif") return introuvable(res);
  res.json({ userId, role });
});

adminRouter.delete("/admin/roles/:userId/:role", exiger("gerer-roles"), async (req, res) => {
  const role = String(req.params["role"]);
  if (!estRoleGeoData(role)) return roleInconnu(res);
  const motif = motifEcrit((req.body as { motif?: unknown } | undefined)?.motif);
  if (!motif) return sansMotif(res);
  const resultat = await transaction((c) => retirerRole(c, { acteur: req.user!.id, userId: String(req.params["userId"]), role, motif }));
  if (resultat === "auteur-sans-role") return sansRole(res);
  if (resultat === "absent") return introuvable(res);
  if (resultat === "dernier-administrateur") return erreur(res, 409, "dernier_administrateur", "Ce compte est le dernier administrateur GeoData : donnez d'abord ce rôle à un autre compte.");
  res.status(204).end();
});
