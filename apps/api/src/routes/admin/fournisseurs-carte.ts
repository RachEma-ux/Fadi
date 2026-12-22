/**
 * Fournisseurs de fonds de carte de la plateforme (T11-2). Monté dans `adminRouter`, donc derrière
 * `requirePlatformRole("admin")` : 404 pour tout non-administrateur et tant que `FADI_ADMIN_ENABLED` n'est pas `true`,
 * 403 sans double authentification prouvée dans la session.
 *
 *   GET    /admin/fournisseurs-carte                       { fournisseurs: [fiche] } — jamais une valeur de secret.
 *   POST   /admin/fournisseurs-carte                       saisie complète → 201 { fournisseur } ; 409 si l'identifiant
 *                                                          existe ; 400 { error: "invalid_input", erreurs }.
 *   PUT    /admin/fournisseurs-carte/:id                   saisie complète + `revision` attendue → { fournisseur } ;
 *                                                          404 ; 409 `revision_conflict`.
 *   DELETE /admin/fournisseurs-carte/:id                   → 204 (ses secrets avec lui) ; 404.
 *   PUT    /admin/fournisseurs-carte/:id/secrets/:nature   { valeur [, origineRestreinte] } → 204 ; nature `cle-api` (clé
 *                                                          serveur, relais) ou `jeton-navigateur` (clé dérivée, la
 *                                                          seule remise au navigateur : `origineRestreinte: true`
 *                                                          exigé, sinon 400). Écriture seule : la valeur n'est jamais
 *                                                          relue par l'API. 409 `encryption_unavailable` sans clé de
 *                                                          chiffrement (rien n'est écrit en clair) : pas 503, que le
 *                                                          client lit comme un serveur injoignable (`GATEWAY_STATUSES`).
 *   DELETE /admin/fournisseurs-carte/:id/secrets/:nature   → 204 ; 404 si absent.
 *   POST   /admin/fournisseurs-carte/:id/essai             lit une tuile (0/0/0) du premier style → { resultat:
 *                                                          "valide" | "absente" | "refusee" | "interdite" | "invalide" |
 *                                                          "indisponible" | "cle-absente" }, sans détail amont.
 *
 * Seuls MapTiler (clé dérivée) et les fournisseurs du catalogue GeoData sont admis (arbitrage du 21.12.2026). Chaque
 * écriture est journalisée dans `audit_log` avec la transaction de l'action, sans valeur ni adresse portant une clé.
 */
import { Router, type Request } from "express";
import { db, pool } from "../../db/client.js";
import { audit, clientIp } from "../../lib/audit.js";
import { fondsConfigures } from "../../lib/geodata/acces.js";
import { lireFournisseurs } from "../../lib/geodata/fournisseurs.js";
import { EncryptionUnavailable } from "../../lib/security/secret-box.js";
import { adresseTuile, lireTuileAmont } from "../../lib/fournisseurs-carte/amont.js";
import { creerFournisseurCarte, lireFournisseurCarte, lireFournisseursCarte, ouvrirSecret, poserSecret, remplacerFournisseurCarte, retirerSecret, supprimerFournisseurCarte } from "../../lib/fournisseurs-carte/depot.js";
import { cleRequise, estNatureSecret, ficheFournisseur, hotesApprouves, ID_MAPTILER, jugerFournisseur, jugerValeurSecret, modeleAutorise, natureDuMode, type ContexteJugement } from "../../lib/fournisseurs-carte/modele.js";

export const adminFournisseursCarteRouter = Router();
const BASE = "/fournisseurs-carte";

/** Fournisseurs admis : ceux du catalogue GeoData en base, et les identifiants déjà pris par `GEODATA_FONDS`. */
async function contexte(): Promise<ContexteJugement> {
  const catalogue = await lireFournisseurs(pool);
  return {
    catalogue: new Set(catalogue.flatMap((c) => c.fournisseurs.map((f) => f.id)).filter((id) => id !== ID_MAPTILER)),
    reserves: new Set(fondsConfigures().map((f) => f.id)),
  };
}

const cible = (id: string) => ({ type: "fournisseur_carte" as const, id });
const trace = (req: Request) => ({ actorId: req.user!.id, ip: clientIp(req) });

adminFournisseursCarteRouter.get(BASE, async (_req, res) => {
  const lignes = await lireFournisseursCarte(db);
  res.json({ fournisseurs: lignes.map((l) => ficheFournisseur(l.ligne, l.secrets)) });
});

adminFournisseursCarteRouter.post(BASE, async (req, res) => {
  const j = jugerFournisseur(req.body, await contexte());
  if (!j.ok) return void res.status(400).json({ error: "invalid_input", erreurs: j.erreurs });
  const cree = await db.transaction(async (tx) => {
    if (!(await creerFournisseurCarte(tx, j.valeur, req.user!.id))) return false;
    await audit(tx, { ...trace(req), action: "admin.fournisseur_carte.created", target: cible(j.valeur.id), metadata: { type: j.valeur.type, mode: j.valeur.mode, actif: j.valeur.actif } });
    return true;
  });
  if (!cree) return void res.status(409).json({ error: "already_exists", message: "Ce fournisseur existe déjà." });
  const l = await lireFournisseurCarte(db, j.valeur.id);
  res.status(201).json({ fournisseur: ficheFournisseur(l!.ligne, l!.secrets) });
});

adminFournisseursCarteRouter.put(`${BASE}/:id`, async (req, res) => {
  const id = String(req.params["id"]);
  const revision = (req.body as { revision?: unknown } | undefined)?.revision;
  if (!(typeof revision === "number" && Number.isInteger(revision) && revision >= 1)) return void res.status(400).json({ error: "invalid_input", erreurs: ["Révision attendue manquante."] });
  const j = jugerFournisseur(req.body, await contexte(), id);
  if (!j.ok) return void res.status(400).json({ error: "invalid_input", erreurs: j.erreurs });
  const r = await db.transaction(async (tx) => {
    const avant = await lireFournisseurCarte(tx, id, true);
    if (!avant) return "absent" as const;
    const nouvelle = await remplacerFournisseurCarte(tx, j.valeur, revision, req.user!.id);
    if (nouvelle === null) return { conflit: avant.ligne.revision };
    await audit(tx, {
      ...trace(req), action: "admin.fournisseur_carte.updated", target: cible(id),
      metadata: { revision: nouvelle, avant: { mode: avant.ligne.mode, actif: avant.ligne.actif }, apres: { mode: j.valeur.mode, actif: j.valeur.actif } },
    });
    return "ok" as const;
  });
  if (r === "absent") return void res.status(404).json({ error: "not_found" });
  if (typeof r === "object") return void res.status(409).json({ error: "revision_conflict", message: "Le fournisseur a été modifié ailleurs : rechargez-le.", revisionCourante: r.conflit });
  const l = await lireFournisseurCarte(db, id);
  res.json({ fournisseur: ficheFournisseur(l!.ligne, l!.secrets) });
});

adminFournisseursCarteRouter.delete(`${BASE}/:id`, async (req, res) => {
  const id = String(req.params["id"]);
  const ok = await db.transaction(async (tx) => {
    if (!(await supprimerFournisseurCarte(tx, id))) return false;
    await audit(tx, { ...trace(req), action: "admin.fournisseur_carte.deleted", target: cible(id) });
    return true;
  });
  res.status(ok ? 204 : 404).end();
});

adminFournisseursCarteRouter.put(`${BASE}/:id/secrets/:nature`, async (req, res) => {
  const id = String(req.params["id"]);
  const nature = req.params["nature"];
  if (!estNatureSecret(nature)) return void res.status(404).json({ error: "not_found" });
  const corps = req.body as { valeur?: unknown; origineRestreinte?: unknown } | undefined;
  const v = jugerValeurSecret(corps?.valeur);
  if (!v.ok) return void res.status(400).json({ error: "invalid_input", erreurs: [v.erreur] });
  // Revue de A (P1) : un jeton navigateur n'est posé qu'avec la confirmation, à la pose, de sa restriction d'origine.
  const origineConfirmee = nature === "jeton-navigateur" && corps?.origineRestreinte === true;
  if (nature === "jeton-navigateur" && !origineConfirmee) {
    return void res.status(400).json({ error: "invalid_input", erreurs: ["Confirmez que cette clé est restreinte à l’adresse de Fadi chez le fournisseur."] });
  }
  try {
    const ok = await db.transaction(async (tx) => {
      if (!(await lireFournisseurCarte(tx, id, true))) return false;
      await poserSecret(tx, id, nature, v.valeur, req.user!.id, origineConfirmee);
      await audit(tx, { ...trace(req), action: "admin.fournisseur_carte.secret_set", target: cible(id), metadata: nature === "jeton-navigateur" ? { nature, origineConfirmee } : { nature } });
      return true;
    });
    res.status(ok ? 204 : 404).end();
  } catch (e) {
    if (e instanceof EncryptionUnavailable) {
      return void res.status(409).json({ error: "encryption_unavailable", message: "Le chiffrement des secrets n'est pas configuré sur ce serveur : aucune clé n'est enregistrée." });
    }
    throw e;
  }
});

adminFournisseursCarteRouter.delete(`${BASE}/:id/secrets/:nature`, async (req, res) => {
  const id = String(req.params["id"]);
  const nature = req.params["nature"];
  if (!estNatureSecret(nature)) return void res.status(404).json({ error: "not_found" });
  const ok = await db.transaction(async (tx) => {
    if (!(await retirerSecret(tx, id, nature))) return false;
    await audit(tx, { ...trace(req), action: "admin.fournisseur_carte.secret_removed", target: cible(id), metadata: { nature } });
    return true;
  });
  res.status(ok ? 204 : 404).end();
});

adminFournisseursCarteRouter.post(`${BASE}/:id/essai`, async (req, res) => {
  const id = String(req.params["id"]);
  const l = await lireFournisseurCarte(db, id);
  if (!l) return void res.status(404).json({ error: "not_found" });
  const style = l.ligne.styles[0]!;
  // Contre-revue de A (P2) : aucun essai sur un modèle hors de la liste fermée ; aucune clé n'est ouverte.
  if (!modeleAutorise(id, style.modele)) {
    await audit(db, { ...trace(req), action: "admin.fournisseur_carte.tested", target: cible(id), metadata: { resultat: "modele-non-admis" } });
    return void res.json({ resultat: "modele-non-admis" });
  }
  let cle: string | null = null;
  if (cleRequise([style])) {
    try {
      // Le secret du mode de la fiche (essai côté serveur : la valeur ne quitte pas le serveur).
      cle = await ouvrirSecret(db, id, natureDuMode(l.ligne.mode));
    } catch (e) {
      if (e instanceof EncryptionUnavailable) return void res.status(409).json({ error: "encryption_unavailable", message: "Le chiffrement des secrets n'est pas configuré sur ce serveur." });
      throw e;
    }
    if (!cle) return void res.json({ resultat: "cle-absente" });
  }
  const r = await lireTuileAmont(adresseTuile(style.modele, 0, 0, 0, cle), { hotes: hotesApprouves(id) });
  const resultat = r.ok ? "valide" : r.motif;
  await audit(db, { ...trace(req), action: "admin.fournisseur_carte.tested", target: cible(id), metadata: { resultat } });
  res.json({ resultat });
});
