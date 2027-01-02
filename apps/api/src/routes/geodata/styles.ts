/**
 * Styles gardés (GEO-050) et partagés (GEO-051), sous `/geodata/api/styles`.
 *
 * Un style appartient au compte qui l'a créé (`req.user.id`, jamais une valeur du corps) et naît privé. Seul son auteur le
 * partage ou arrête le partage ; un style partagé est lu par les autres comptes connectés, sans aucune indication de son
 * auteur, et n'est modifié que par lui. Style privé d'un autre compte et style absent rendent la même réponse (404).
 * Le contenu est reconstruit par le modèle : ni couche, ni version, ni donnée n'y entre. Révision périmée : 409.
 * Un administrateur GeoData peut retirer un style partagé, sans apprendre de qui il vient : l'auteur le garde, privé.
 * Le partage cesse dès que son auteur demande la suppression de son compte, et le style part avec le compte.
 */
import { Router } from "express";
import { lireStyleEnregistre } from "@parcours/geodata-model";
import { capacites, erreur, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { controlerNom, estUuid } from "../../lib/geodata/colorgram.js";

export const stylesRouter = Router();

export const STYLES_MAX = 200;
/** Styles qu'un même compte partage à la fois : la liste commune reste à tous. */
export const PARTAGES_MAX = 20;
const COLONNES = "id, compte_id, nom, style, revision, partage_le, retire_le, cree_le, modifie_le";
/** Lisible par le compte `$2` : le sien, ou un style que son auteur partage. */
const PARTAGE = "(partage_le IS NOT NULL AND EXISTS (SELECT 1 FROM users u WHERE u.id = compte_id AND u.deletion_requested_at IS NULL AND u.status <> 'closed'))";
const LISIBLE = `(compte_id = $2 OR ${PARTAGE})`;

/** Nom lu par d'autres comptes : au moins un caractère visible, ni sens d'écriture forcé, ni saut de ligne caché. */
const nomDeStyle = (nom: unknown) => {
  const n = controlerNom(nom);
  return n.ok && /[\p{L}\p{N}\p{P}\p{S}]/u.test(n.valeur) && !/[\u0080-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(n.valeur) ? n.valeur : null;
};

const vue = (l: Record<string, unknown>, compteId: string) => {
  const mien = l["compte_id"] === compteId;
  return { id: l["id"], nom: l["nom"], style: l["style"], revision: l["revision"], modifieLe: l["modifie_le"], mien, partageLe: l["partage_le"], ...(mien && l["retire_le"] ? { retireLe: l["retire_le"] } : {}) };
};

stylesRouter.get("/styles", async (req, res) => {
  const compteId = req.user!.id;
  const q = typeof req.query["q"] === "string" ? req.query["q"].replace(/\0/g, "").trim().slice(0, 80) : "";
  const tri = req.query["tri"] === "nom" ? "lower(nom), id" : "modifie_le DESC, id";
  const lire = (filtre: string) => requete(
    `SELECT ${COLONNES} FROM geodata_styles WHERE ${filtre} AND ($2 = '' OR position(lower($2) in lower(nom)) > 0) ORDER BY ${tri} LIMIT ${STYLES_MAX + 1}`, [compteId, q]);
  const [miens, partages] = [await lire("compte_id = $1"), await lire(`compte_id <> $1 AND ${PARTAGE}`)];
  const moderation = (await capacites(compteId)).has("moderer-styles");
  res.json({ miens: miens.map((l) => vue(l, compteId)), partages: partages.slice(0, STYLES_MAX).map((l) => vue(l, compteId)), limite: STYLES_MAX, partagesCoupes: partages.length > STYLES_MAX, moderation });
});

stylesRouter.get("/styles/:id", async (req, res) => {
  if (!estUuid(req.params.id)) return introuvable(res);
  const [l] = await requete(`SELECT ${COLONNES} FROM geodata_styles WHERE id = $1 AND ${LISIBLE}`, [req.params.id, req.user!.id]);
  if (!l) return introuvable(res);
  res.json(vue(l, req.user!.id));
});

stylesRouter.post("/styles", async (req, res) => {
  const compteId = req.user!.id;
  const { nom, style } = (req.body ?? {}) as Record<string, unknown>;
  const n = nomDeStyle(nom);
  if (!n) return erreur(res, 400, "invalid_input", "Nom de style de 1 à 80 caractères.", { champs: ["nom"] });
  const s = lireStyleEnregistre(style);
  if (!s) return erreur(res, 400, "style_invalide", "Style invalide.", { champs: ["style"] });
  const cree = await transaction(async (c) => {
    await requete("SELECT pg_advisory_xact_lock(hashtext($1))", [`geodata-styles:${compteId}`], c);
    const [k] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_styles WHERE compte_id = $1", [compteId], c);
    if (Number(k?.n) >= STYLES_MAX) return null;
    const [l] = await requete(`INSERT INTO geodata_styles (compte_id, nom, style) VALUES ($1, $2, $3) RETURNING ${COLONNES}`, [compteId, n, JSON.stringify(s)], c);
    return l!;
  });
  if (!cree) return erreur(res, 409, "limite_styles", `Plafond de ${STYLES_MAX} styles atteint : supprimez un style.`, { limite: STYLES_MAX });
  await journal(compteId, "style.cree", String(cree["id"]), "succes");
  res.status(201).json(vue(cree, compteId));
});

/** Renommer, remplacer l'apparence, partager ou arrêter le partage : l'auteur seulement, révision attendue obligatoire. */
stylesRouter.patch("/styles/:id", async (req, res) => {
  const compteId = req.user!.id;
  if (!estUuid(req.params.id)) return introuvable(res);
  const { revisionAttendue, nom, style, partage } = (req.body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(revisionAttendue) || (revisionAttendue as number) < 1) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const n = nom === undefined ? null : nomDeStyle(nom);
  if (nom !== undefined && !n) return erreur(res, 400, "invalid_input", "Nom de style de 1 à 80 caractères.", { champs: ["nom"] });
  const s = style === undefined ? null : lireStyleEnregistre(style);
  if (style !== undefined && !s) return erreur(res, 400, "style_invalide", "Style invalide.", { champs: ["style"] });
  if (partage !== undefined && typeof partage !== "boolean") return erreur(res, 400, "invalid_input", "Partage : vrai ou faux attendu.", { champs: ["partage"] });
  if (!n && !s && partage === undefined) return erreur(res, 400, "invalid_input", "Aucune modification demandée.");
  const l = await transaction(async (c) => {
    if (partage) {
      await requete("SELECT pg_advisory_xact_lock(hashtext($1))", [`geodata-styles:${compteId}`], c);
      const [r] = await requete("SELECT 1 FROM geodata_styles WHERE id = $1 AND compte_id = $2 AND retire_le IS NOT NULL FOR UPDATE", [req.params.id, compteId], c);
      if (r) return "retire";
      const [k] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_styles WHERE compte_id = $1 AND id <> $2 AND partage_le IS NOT NULL", [compteId, req.params.id], c);
      if (Number(k?.n) >= PARTAGES_MAX) return "limite";
    }
    const [ligne] = await requete(
      `UPDATE geodata_styles SET nom = coalesce($3, nom), style = coalesce($4::jsonb, style),
          partage_le = CASE WHEN $5::boolean IS NULL THEN partage_le WHEN $5 THEN coalesce(partage_le, now()) ELSE NULL END,
          revision = revision + 1, modifie_le = now()
        WHERE id = $1 AND compte_id = $2 AND revision = $6 RETURNING ${COLONNES}`,
      [req.params.id, compteId, n, s ? JSON.stringify(s) : null, partage ?? null, revisionAttendue], c);
    return ligne;
  });
  if (l === "retire") return erreur(res, 409, "partage_retire", "Un administrateur a retiré ce partage : ce style ne se partage plus.");
  if (l === "limite") return erreur(res, 409, "limite_partages", `Plafond de ${PARTAGES_MAX} styles partagés atteint : arrêtez un partage.`, { limite: PARTAGES_MAX });
  if (!l) {
    const [actuel] = await requete(`SELECT ${COLONNES} FROM geodata_styles WHERE id = $1 AND compte_id = $2`, [req.params.id, compteId]);
    if (!actuel) return introuvable(res);
    return erreur(res, 409, "revision_conflict", "Le style a été modifié ailleurs : la liste est relue.", { revisionCourante: actuel["revision"], style: vue(actuel, compteId) });
  }
  if (partage !== undefined) await journal(compteId, partage ? "style.partage" : "style.partage.arret", req.params.id, "succes");
  res.json(vue(l, compteId));
});

/** Retrait par un administrateur GeoData : le partage s'arrête et ne reprend pas ; l'auteur garde son style, privé. */
stylesRouter.delete("/styles/:id/partage", async (req, res) => {
  const compteId = req.user!.id;
  if (!(await capacites(compteId)).has("moderer-styles")) {
    await journal(compteId, "style.retrait.refuse", req.params.id, "refus");
    return erreur(res, 403, "forbidden", "Rôle d'administrateur GeoData requis pour retirer un style partagé.");
  }
  if (!estUuid(req.params.id)) return introuvable(res);
  const l = await requete("UPDATE geodata_styles SET partage_le = NULL, retire_le = now(), revision = revision + 1 WHERE id = $1 AND partage_le IS NOT NULL RETURNING id", [req.params.id]);
  if (!l.length) return introuvable(res);
  await journal(compteId, "style.partage.retire", req.params.id, "succes");
  res.status(204).end();
});

stylesRouter.delete("/styles/:id", async (req, res) => {
  if (!estUuid(req.params.id)) return introuvable(res);
  const l = await requete("DELETE FROM geodata_styles WHERE id = $1 AND compte_id = $2 RETURNING id", [req.params.id, req.user!.id]);
  if (!l.length) return introuvable(res);
  await journal(req.user!.id, "style.supprime", req.params.id, "succes");
  res.status(204).end();
});
