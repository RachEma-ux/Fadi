/**
 * Clé MapTiler fournie par la plateforme (T11-5), montée dans l'API GeoData (compte connecté, `GEODATA_ENABLED`) :
 *
 *   GET /geodata/api/cle-maptiler → { cle } — la clé restreinte posée par l'admin pour MapTiler (mode `cle-derivee`,
 *                                   arbitrage du 21.12.2026 : aucun accord de relais), pour l'altimétrie, le fond
 *                                   satellite des Parcours et l'outil Parcelle ; 404 `non_fournie` si MapTiler n'est
 *                                   pas actif, pas en clé dérivée, sans clé, ou si la clé est illisible ici.
 *
 *   GET /geodata/api/fonds-fournis → { fournisseurs } — (T11, plan §9) fournisseurs dont la plateforme fournit des fonds
 *                                   (nom, styles, mode, attribution ; ni adresse ni clé), pour Paramètres ; contrairement
 *                                   à `/espace`, ne crée pas d'espace GeoData. Relais absents tant qu'un site privé est actif.
 *
 * C'est la même clé que porte déjà l'adresse des fonds `serveur:maptiler:*` (`/espace`) : restreinte à l'adresse de
 * Fadi, jamais la clé principale ni l'identifiant du compte MapTiler. Réponse jamais mise en cache. Le navigateur la
 * garde en mémoire seulement ; la clé personnelle (Paramètres) reste le repli.
 */
import { Router } from "express";
import { db } from "../../db/client.js";
import { erreur } from "../../lib/geodata/acces.js";
import { lireFournisseurCarte, ouvrirSecret, type Ex } from "../../lib/fournisseurs-carte/depot.js";
import { fournisseursFournis } from "../../lib/fournisseurs-carte/fonds.js";
import { sortieRefusee } from "../../lib/geodata/confidentialite.js";
import { ID_MAPTILER } from "../../lib/fournisseurs-carte/modele.js";

/** Clé MapTiler utilisable par le navigateur, ou null (jamais une erreur qui dirait pourquoi). */
export async function cleMaptilerFournie(ex: Ex): Promise<string | null> {
  const f = await lireFournisseurCarte(ex, ID_MAPTILER);
  if (!f || !f.ligne.actif || f.ligne.mode !== "cle-derivee" || f.ligne.type !== "maptiler") return null;
  try {
    return (await ouvrirSecret(ex, ID_MAPTILER, "cle-api")) || null;
  } catch {
    return null;
  }
}

export const cleMaptilerRouter = Router();

cleMaptilerRouter.get("/cle-maptiler", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const cle = await cleMaptilerFournie(db);
  if (!cle) return erreur(res, 404, "non_fournie", "Aucune clé MapTiler n'est fournie par la plateforme.");
  res.json({ cle });
});

cleMaptilerRouter.get("/fonds-fournis", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ fournisseurs: await fournisseursFournis(db, { relaisPermis: sortieRefusee("fond-relais") === null }) });
});
