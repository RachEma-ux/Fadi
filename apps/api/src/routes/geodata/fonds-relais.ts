/**
 * Relais de tuiles des fournisseurs administrés (T11-3), monté dans l'API GeoData (compte connecté, `GEODATA_ENABLED`) :
 *
 *   GET /geodata/api/fonds-relais/:fournisseur/:style/:z/:x/:y   → l'image de la tuile (png, jpeg, webp)
 *
 * Servi seulement pour un fournisseur **actif**, en mode `relais`, dont les conditions déclarées autorisent le relais.
 * MapTiler n'est jamais relayé (aucun accord écrit, arbitrage du 21.12.2026). Le navigateur ne reçoit aucune clé :
 * l'adresse amont est construite ici depuis le modèle de l'admin, seuls `z/x/y` viennent de la requête.
 *
 * - Site privé actif : refusé (sortie `fond-relais` gardée), le fond neutre reste proposé.
 * - Tuile : `Cache-Control: private, max-age=86400` (cache du navigateur seulement), aucun cache au serveur.
 * - Échec amont : 404 `tuile_absente` si le fournisseur n'a pas la tuile, 502 `fournisseur_indisponible` sinon ;
 *   jamais une tuile de remplacement.
 */
import { Router } from "express";
import { db } from "../../db/client.js";
import { erreur, introuvable } from "../../lib/geodata/acces.js";
import { sortieRefusee } from "../../lib/geodata/confidentialite.js";
import { EncryptionUnavailable } from "../../lib/security/secret-box.js";
import { adresseTuile, lireTuileAmont } from "../../lib/fournisseurs-carte/amont.js";
import { lireFournisseurCarte, ouvrirCleServeur } from "../../lib/fournisseurs-carte/depot.js";
import { hotesApprouves, modeleAutorise } from "../../lib/fournisseurs-carte/modele.js";
import { cleRequise } from "../../lib/fournisseurs-carte/modele.js";

export const fondsRelaisRouter = Router();

/** Zoom maximal par défaut quand l'admin n'en déclare pas (bornes du modèle : 1 à 24). */
const ZOOM_MAX_DEFAUT = 22;
const ENTIER = /^(0|[1-9]\d{0,7})$/;

/** Coordonnées d'une tuile, ou null si elles sortent de la grille (`0 ≤ x, y < 2^z`, `z ≤ zoomMax`). */
export function coordonneesTuile(z: string, x: string, y: string, zoomMax: number | null): { z: number; x: number; y: number } | null {
  if (!ENTIER.test(z) || !ENTIER.test(x) || !ENTIER.test(y.replace(/\.(png|jpe?g|webp)$/, ""))) return null;
  const nz = Number(z), nx = Number(x), ny = Number(y.replace(/\.(png|jpe?g|webp)$/, ""));
  if (nz > (zoomMax ?? ZOOM_MAX_DEFAUT)) return null;
  const n = 2 ** nz;
  return nx < n && ny < n ? { z: nz, x: nx, y: ny } : null;
}

fondsRelaisRouter.get("/fonds-relais/:fournisseur/:style/:z/:x/:y", async (req, res) => {
  const { fournisseur, style: styleId, z, x, y } = req.params;
  const f = await lireFournisseurCarte(db, fournisseur);
  // Fournisseur absent, inactif, non relayé ou MapTiler : même réponse (rien n'est révélé de la configuration).
  if (!f || !f.ligne.actif || f.ligne.mode !== "relais" || !f.ligne.conditions.relaisAutorise || f.ligne.type === "maptiler") return introuvable(res);
  const style = f.ligne.styles.find((s) => s.id === styleId);
  // Contre-revue de A (P2) : un modèle hors de la liste fermée n'est jamais résolu (même réponse qu'un style absent).
  if (!style || !modeleAutorise(f.ligne.id, style.modele)) return introuvable(res);
  const c = coordonneesTuile(z, x, y, f.ligne.zoomMax);
  if (!c) return erreur(res, 400, "invalid_input", "Coordonnées de tuile hors de la grille.");
  const refus = sortieRefusee("fond-relais");
  if (refus) return erreur(res, 409, "site_prive_actif", refus);
  let cle: string | null = null;
  if (cleRequise([style])) {
    try {
      cle = await ouvrirCleServeur(db, f.ligne.id);
    } catch (e) {
      if (!(e instanceof EncryptionUnavailable)) throw e;
    }
    if (!cle) return erreur(res, 503, "fournisseur_sans_cle", "Ce fournisseur n'a pas de clé utilisable sur ce serveur.");
  }
  const r = await lireTuileAmont(adresseTuile(style.modele, c.z, c.x, c.y, cle), { hotes: hotesApprouves(f.ligne.id) });
  if (!r.ok) {
    if (r.motif === "absente") return erreur(res, 404, "tuile_absente", "Le fournisseur n'a pas cette tuile.");
    return erreur(res, 502, "fournisseur_indisponible", "Le fournisseur de ce fond ne répond pas correctement.");
  }
  res.setHeader("Content-Type", r.type);
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Length", String(r.octets.length));
  res.end(r.octets);
});
