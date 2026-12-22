/**
 * Clé MapTiler fournie par la plateforme (T11-5), montée dans l'API GeoData (compte connecté, `GEODATA_ENABLED`) :
 *
 *   GET /geodata/api/cle-maptiler?usage=fond|altimetrie|parcelle → { cle } — le **jeton navigateur** posé par l'admin
 *        pour MapTiler (mode `cle-derivee`, arbitrage du 21.12.2026 : aucun accord de relais), avec la confirmation, à la
 *        pose, de sa restriction à l'adresse de Fadi. Jamais la clé serveur (`cle-api`). Usages validés : `fond`
 *        (satellite des Parcours, revue de conception), `altimetrie`, `parcelle` (outil Parcelle : satellite, voirie et
 *        géocodage inverse). Revue de A (P1) :
 *        - 400 `usage_invalide` sans usage déclaré de cette liste ;
 *        - 403 `compte_non_eligible` si le compte n'est pas un compte GeoData actif (aucun espace personnel ni rôle
 *          GeoData : lecture seule, rien n'est créé) ;
 *        - 404 `non_fournie` si MapTiler n'est pas actif, pas en clé dérivée, sans jeton confirmé, ou illisible ici ;
 *        - chaque remise et chaque refus sont inscrits au journal GeoData (compte, usage, issue), jamais la valeur.
 *
 *   GET /geodata/api/fonds-fournis → { fournisseurs } — (T11, plan §9) fournisseurs dont la plateforme fournit des fonds
 *                                   (nom, styles, mode, attribution ; ni adresse ni clé), pour Paramètres ; contrairement
 *                                   à `/espace`, ne crée pas d'espace GeoData. Relais absents tant qu'un site privé est actif.
 *
 * Le même jeton est placé dans l'adresse des fonds `serveur:maptiler:*` de `/espace` (remise journalisée là aussi). Il
 * est restreint à l'adresse de Fadi chez MapTiler, jamais la clé principale ni l'identifiant du compte MapTiler. Réponse
 * jamais mise en cache. Le navigateur le garde en mémoire seulement ; la clé personnelle (Paramètres) reste le repli.
 */
import { Router } from "express";
import { db } from "../../db/client.js";
import { erreur, journal, requete } from "../../lib/geodata/acces.js";
import { lireFournisseurCarte, ouvrirJetonNavigateur, type Ex } from "../../lib/fournisseurs-carte/depot.js";
import { fournisseursFournis } from "../../lib/fournisseurs-carte/fonds.js";
import { ID_MAPTILER } from "../../lib/fournisseurs-carte/modele.js";
import { sortieRefusee } from "../../lib/geodata/confidentialite.js";

export const USAGES_CLE_MAPTILER = ["fond", "altimetrie", "parcelle"] as const;
export type UsageCleMaptiler = (typeof USAGES_CLE_MAPTILER)[number];
const estUsage = (x: unknown): x is UsageCleMaptiler => (USAGES_CLE_MAPTILER as readonly unknown[]).includes(x);
export const ACTION_REMISE = "fournisseur_carte.jeton_remis";

/** Jeton navigateur MapTiler utilisable, ou null (jamais une erreur qui dirait pourquoi). */
export async function cleMaptilerFournie(ex: Ex): Promise<string | null> {
  const f = await lireFournisseurCarte(ex, ID_MAPTILER);
  if (!f || !f.ligne.actif || f.ligne.mode !== "cle-derivee" || f.ligne.type !== "maptiler") return null;
  try {
    return (await ouvrirJetonNavigateur(ex, ID_MAPTILER)) || null;
  } catch {
    return null;
  }
}

/** Compte GeoData actif : un espace personnel déjà ouvert, ou un rôle GeoData. Lecture seule. */
export async function compteGeoDataActif(userId: string): Promise<boolean> {
  const r = await requete<{ un: number }>(
    "SELECT 1 AS un FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' UNION ALL SELECT 1 FROM geodata_roles WHERE user_id = $1 LIMIT 1",
    [userId]);
  return r.length > 0;
}

/**
 * Revue de A (P1), arbitrage du coordinateur : `/espace` ne place un jeton navigateur dans une adresse de tuiles qu'aux
 * conditions de `/cle-maptiler` — usage `fond` déclaré et compte GeoData actif AVANT la requête. À appeler avant
 * `espacePersonnel`, qui crée l'espace au premier accès : cet espace-là ne rend pas le compte éligible.
 */
export async function jetonPermisPourEspace(userId: string, usage: unknown): Promise<boolean> {
  if (usage !== "fond") return false;
  return compteGeoDataActif(userId);
}

export const cleMaptilerRouter = Router();

cleMaptilerRouter.get("/cle-maptiler", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const usage = req.query["usage"];
  const compte = req.user!.id;
  if (!estUsage(usage)) {
    await journal(compte, ACTION_REMISE, ID_MAPTILER, "refus", { motif: "usage_invalide" });
    return erreur(res, 400, "usage_invalide", `Usage à déclarer : ${USAGES_CLE_MAPTILER.join(", ")}.`);
  }
  if (!(await compteGeoDataActif(compte))) {
    await journal(compte, ACTION_REMISE, ID_MAPTILER, "refus", { usage, motif: "compte_non_eligible" });
    return erreur(res, 403, "compte_non_eligible", "La clé MapTiler de la plateforme est réservée aux comptes GeoData actifs.");
  }
  const cle = await cleMaptilerFournie(db);
  if (!cle) return erreur(res, 404, "non_fournie", "Aucune clé MapTiler n'est fournie par la plateforme.");
  await journal(compte, ACTION_REMISE, ID_MAPTILER, "succes", { usage });
  res.json({ cle });
});

cleMaptilerRouter.get("/fonds-fournis", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const fournis = await fournisseursFournis(db, { relaisPermis: sortieRefusee("fond-relais") === null });
  // Revue de A (P1) : une clé dérivée n'est fournie qu'à un compte GeoData actif ; Paramètres ne l'annonce qu'à lui.
  const eligible = fournis.some((f) => f.mode === "cle-derivee") && (await compteGeoDataActif(req.user!.id));
  res.json({ fournisseurs: fournis.filter((f) => f.mode !== "cle-derivee" || eligible) });
});
