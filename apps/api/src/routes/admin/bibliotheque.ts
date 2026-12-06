/**
 * Bibliothèque d'éléments de la Planche — import par l'administrateur (écart 8 de l'audit des extensions, décision du
 * maître d'ouvrage du 28.11.2026). Monté dans `adminRouter`, donc derrière `requirePlatformRole("admin")` : 404 pour tout
 * non-administrateur.
 *
 *   POST /admin/addons/bibliotheque?essai=1  { nom, contenu (octets du fichier CSV en base 64) } → 200 { nouveaux, deja,
 *                                            refus, versions } : jugement seul, rien n'est écrit ni journalisé.
 *   POST /admin/addons/bibliotheque          même corps → 201 { fichier, ajoutes, deja, refus, versions } : le fichier est
 *                                            archivé tel quel (une fois par empreinte), les éléments nouveaux rangés, les
 *                                            lignes refusées rendues avec leur numéro et leur motif ; journalisé
 *                                            (`admin.bibliotheque.imported`).
 *                                            Fichier illisible ou sans élément valable → 400 { error: "invalid_file",
 *                                            motif: vide | en-tete | trop-de-lignes | aucun-element, detail }.
 *   GET  /admin/addons/bibliotheque/fichiers       { fichiers: [{ id, nom, taille, empreinte, importeLe, elements }] }
 *   GET  /admin/addons/bibliotheque/fichiers/:id   le fichier archivé, octets en base 64 ; inconnu → 404.
 *
 * Une version rangée ne change jamais : la même version d'un élément avec d'autres valeurs est refusée
 * (`version-existante`) ; une nouvelle valeur passe par une version plus haute.
 */
import express, { Router } from "express";
import { BORNES_ARCHIVE, estNomArchive, lireOctetsArchive } from "../../lib/sandbox-fichiers.js";
import { importerFichierBibliotheque, jugerFichierBibliotheque, lireFichierArchive, listerFichiersBibliotheque } from "../../lib/sandbox-bibliotheque.js";
import { clientIp } from "../../lib/audit.js";
import { traiterFichierBois } from "../../lib/sandbox-catalogue-bois.js";

export const adminBibliothequeRouter = Router();
const corps = express.json({ limit: BORNES_ARCHIVE.corps });

adminBibliothequeRouter.post("/addons/bibliotheque", corps, async (req, res) => {
  const { essai } = req.query as Record<string, unknown>;
  if (essai !== undefined && essai !== "1") return void res.status(400).json({ error: "invalid_input", detail: "essai : 1" });
  const b = req.body as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Object.keys(b).some((k) => !["nom", "contenu"].includes(k)) || !estNomArchive(b["nom"])) {
    return void res.status(400).json({ error: "invalid_input", detail: `{ nom (${BORNES_ARCHIVE.nom} caractères au plus, sans chemin), contenu (base 64) }` });
  }
  const octets = lireOctetsArchive(b["contenu"]);
  if (!octets.ok) return void res.status(octets.statut).json({ error: octets.statut === 413 ? "too_large" : "invalid_input", detail: octets.detail });
  if (essai === "1") {
    const j = await jugerFichierBibliotheque(new TextDecoder("utf-8").decode(octets.octets));
    if (!j.ok) return void res.status(400).json({ error: "invalid_file", motif: j.erreur, detail: j.detail });
    return void res.json({ nouveaux: j.nouveaux, deja: j.deja, refus: j.refus, versions: j.versions });
  }
  const r = await importerFichierBibliotheque(req.user!.id, b["nom"], octets.octets, clientIp(req));
  if (!r.ok) return void res.status(400).json({ error: "invalid_file", motif: r.erreur, detail: r.detail });
  res.status(201).json({ fichier: r.fichier, ajoutes: r.ajoutes, deja: r.deja, refus: r.refus, versions: r.versions });
});

adminBibliothequeRouter.get("/addons/bibliotheque/fichiers", async (_req, res) => {
  res.json({ fichiers: await listerFichiersBibliotheque() });
});

adminBibliothequeRouter.get("/addons/bibliotheque/fichiers/:id", async (req, res) => {
  const f = await lireFichierArchive(String(req.params["id"]));
  if (!f) return void res.status(404).json({ error: "not_found" });
  res.json(f);
});

adminBibliothequeRouter.post("/addons/bibliotheque/bois/:genre", corps, async (req, res) => {
  const { genre } = req.params;
  const { essai } = req.query as Record<string, unknown>;
  const b = req.body as Record<string, unknown> | null;
  if ((genre !== "catalogue" && genre !== "variantes") || (essai !== undefined && essai !== "1")
    || !b || typeof b !== "object" || Object.keys(b).some(k => !["nom", "contenu"].includes(k)) || !estNomArchive(b.nom)) {
    return void res.status(400).json({ error:"invalid_input" });
  }
  const octets = lireOctetsArchive(b.contenu);
  if (!octets.ok) return void res.status(octets.statut).json({ error:octets.statut === 413 ? "too_large" : "invalid_input", detail:octets.detail });
  const r = await traiterFichierBois({ kind:genre, octets:octets.octets, nom:b.nom, compte:req.user!.id, ip:clientIp(req), apercu:essai === "1" });
  return void res.status(r.ok ? (essai === "1" ? 200 : 201) : (r.motif === "versions" ? 409 : 400)).json(r);
});
