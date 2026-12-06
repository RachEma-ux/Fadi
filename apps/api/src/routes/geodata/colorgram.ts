/**
 * Colorgram, lot CG-C (#692) : persistance de la présentation, sous `/geodata/api/colorgram`.
 *
 * Trois actions distinctes (décision du 5 décembre 2026) : « Appliquer » reste dans le brouillon de session (style de la
 * carte active, aucune carte enregistrée n'est touchée) ; « Enregistrer la carte » passe par `PUT /cartes/:id` (champ
 * `colorgram`, voir cartes.ts) ; « Enregistrer la palette » crée une palette privée ici.
 *
 * Droits : compte connecté de GeoData (montage sous `geodataRouter`), jamais de rôle de projet ni de nouveau rôle
 * GeoData. Isolation stricte par compte : le propriétaire est toujours `req.user.id`, jamais une valeur du corps ; une
 * ressource d'un autre compte reçoit la même réponse qu'une ressource absente (404). Écritures atomiques sous révision
 * attendue (`WHERE revision = $attendue`) : périmée → 409 avec l'état courant, jamais de dernier écrivain silencieux.
 * Toute entrée est validée par le modèle pur puis reconstruite (lib/geodata/colorgram.ts) : aucun champ inconnu, aucune
 * clé de fournisseur ni fond n'est rangé. Le journal ne garde ni HEX ni contenu de session.
 */
import { Router } from "express";
import { erreur, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import {
  CLE_CARTE, COLORGRAM_BROUILLONS_MAX, COLORGRAM_FAVORIS_MAX, COLORGRAM_PALETTES_MAX, controlerNom, controlerPalette,
  controlerSession, estUuid, ID_PALETTE,
} from "../../lib/geodata/colorgram.js";

export const colorgramRouter = Router();

const revisionValide = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1;

// ---------------------------------------------------------------------------------------------------------------------
// Catalogue (lecture seule, données chargées par la chaîne d'import)
// ---------------------------------------------------------------------------------------------------------------------

colorgramRouter.get("/colorgram/catalogue", async (_req, res) => {
  const ambiances = await requete<{ id: string; teinte: number; saturation: number; luminosite: number }>(
    "SELECT id, teinte, saturation, luminosite FROM geodata_colorgram_ambiances WHERE retire_le IS NULL ORDER BY ordre, id");
  const palettes = await requete<{ id: string; nom: string; palette: unknown; publiee_le: string | null }>(
    "SELECT id, nom, palette, to_char(publiee_le, 'YYYY-MM-DD') AS publiee_le FROM geodata_colorgram_palettes_demo WHERE retire_le IS NULL ORDER BY ordre, id");
  const fichiers = await requete<{ chemin: string; empreinte: string; archive_le: string }>(
    "SELECT chemin, empreinte, archive_le FROM geodata_fichiers WHERE role = 'colorgram' AND retire_le IS NULL ORDER BY chemin");
  res.json({
    ambiances: ambiances.map((a) => ({ id: a.id, hue: a.teinte, saturation: a.saturation, lightness: a.luminosite })),
    palettes: palettes.map((p) => ({ id: p.id, nom: p.nom, publieeLe: p.publiee_le, palette: p.palette })),
    // États lisibles par l'interface (« aucune palette de démonstration en base ») : jamais de repli sur des données embarquées.
    etats: { ambiances: ambiances.length ? "chargees" : "vide", palettes: palettes.length ? "chargees" : "vide" },
    fichiers: fichiers.map((f) => ({ chemin: f.chemin, empreinte: f.empreinte, archiveLe: f.archive_le })),
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Brouillon de session, par compte × carte
// ---------------------------------------------------------------------------------------------------------------------

const vueBrouillon = (l: Record<string, unknown>) => ({ carte: l["carte_cle"], revision: l["revision"], session: l["session"], creeLe: l["cree_le"], modifieLe: l["modifie_le"] });

async function lireBrouillon(compteId: string, carte: string) {
  const [l] = await requete("SELECT carte_cle, revision, session, cree_le, modifie_le FROM geodata_colorgram_brouillons WHERE compte_id = $1 AND carte_cle = $2", [compteId, carte]);
  return l ?? null;
}

colorgramRouter.get("/colorgram/brouillons", async (req, res) => {
  const lignes = await requete("SELECT carte_cle, revision, modifie_le FROM geodata_colorgram_brouillons WHERE compte_id = $1 ORDER BY modifie_le DESC LIMIT 500", [req.user!.id]);
  res.json({ brouillons: lignes.map((l) => ({ carte: l["carte_cle"], revision: l["revision"], modifieLe: l["modifie_le"] })), limite: COLORGRAM_BROUILLONS_MAX });
});

colorgramRouter.get("/colorgram/brouillons/:carte", async (req, res) => {
  if (!CLE_CARTE.test(req.params.carte)) return erreur(res, 400, "invalid_input", "Identifiant de carte invalide.", { champs: ["carte"] });
  const l = await lireBrouillon(req.user!.id, req.params.carte);
  if (!l) return introuvable(res);
  res.json(vueBrouillon(l));
});

/**
 * Écriture du brouillon (à chaque transaction de l'éditeur). `revisionAttendue: null` crée le brouillon (409 s'il existe
 * déjà, par exemple ouvert dans un autre onglet) ; un entier le remplace si et seulement si la révision est inchangée.
 */
colorgramRouter.put("/colorgram/brouillons/:carte", async (req, res) => {
  const compteId = req.user!.id;
  const carte = req.params.carte;
  const { revisionAttendue, session } = (req.body ?? {}) as Record<string, unknown>;
  if (revisionAttendue !== null && !revisionValide(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire (null pour créer le brouillon).", { champs: ["revisionAttendue"] });
  const v = controlerSession(carte, session);
  if (!v.ok) return erreur(res, 400, "session_invalide", "Session Colorgram invalide.", { champs: [v.champ], details: v.detail });
  const json = JSON.stringify(v.valeur);
  const ecrit = await transaction(async (c) => {
    if (revisionAttendue === null) {
      // Plafond par compte, compté sous verrou consultatif du compte (deux créations simultanées ne le dépassent pas).
      await requete("SELECT pg_advisory_xact_lock(hashtext($1))", [`colorgram-brouillons:${compteId}`], c);
      const [n] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_colorgram_brouillons WHERE compte_id = $1", [compteId], c);
      if (Number(n?.n) >= COLORGRAM_BROUILLONS_MAX) return "limite" as const;
      const l = await requete(`INSERT INTO geodata_colorgram_brouillons (compte_id, carte_cle, session) VALUES ($1, $2, $3)
        ON CONFLICT (compte_id, carte_cle) DO NOTHING RETURNING carte_cle, revision, session, cree_le, modifie_le`, [compteId, carte, json], c);
      return l[0] ?? null;
    }
    const l = await requete(`UPDATE geodata_colorgram_brouillons SET session = $3, revision = revision + 1, modifie_le = now()
      WHERE compte_id = $1 AND carte_cle = $2 AND revision = $4 RETURNING carte_cle, revision, session, cree_le, modifie_le`, [compteId, carte, json, revisionAttendue], c);
    return l[0] ?? null;
  });
  if (ecrit === "limite") return erreur(res, 409, "limite_brouillons", `Plafond de ${COLORGRAM_BROUILLONS_MAX} brouillons atteint : supprimez un brouillon ou exportez la session en JSON.`, { limite: COLORGRAM_BROUILLONS_MAX });
  if (!ecrit) {
    const actuel = await lireBrouillon(compteId, carte);
    if (!actuel) return introuvable(res);
    await journal(compteId, "colorgram.brouillon.conflit", carte, "refus", { attendue: revisionAttendue, courante: actuel["revision"] });
    return erreur(res, 409, "revision_conflict", "Le brouillon a été modifié dans un autre onglet : rechargez-le, ou exportez votre session en JSON avant de recharger.", {
      revisionCourante: actuel["revision"], brouillon: vueBrouillon(actuel),
    });
  }
  res.status(revisionAttendue === null ? 201 : 200).json(vueBrouillon(ecrit));
});

colorgramRouter.delete("/colorgram/brouillons/:carte", async (req, res) => {
  if (!CLE_CARTE.test(req.params.carte)) return erreur(res, 400, "invalid_input", "Identifiant de carte invalide.", { champs: ["carte"] });
  const l = await requete("DELETE FROM geodata_colorgram_brouillons WHERE compte_id = $1 AND carte_cle = $2 RETURNING carte_cle", [req.user!.id, req.params.carte]);
  if (!l.length) return introuvable(res);
  res.status(204).end();
});

// ---------------------------------------------------------------------------------------------------------------------
// Palettes privées (« Enregistrer la palette »)
// ---------------------------------------------------------------------------------------------------------------------

const vuePalette = (l: Record<string, unknown>) => ({ id: l["id"], nom: l["nom"], revision: l["revision"], palette: l["palette"], creeLe: l["cree_le"], modifieLe: l["modifie_le"] });

colorgramRouter.get("/colorgram/palettes", async (req, res) => {
  const lignes = await requete(`SELECT id, nom, revision, palette, cree_le, modifie_le FROM geodata_colorgram_palettes WHERE compte_id = $1 ORDER BY modifie_le DESC, id LIMIT $2`, [req.user!.id, COLORGRAM_PALETTES_MAX]);
  res.json({ palettes: lignes.map(vuePalette), limite: COLORGRAM_PALETTES_MAX });
});

colorgramRouter.post("/colorgram/palettes", async (req, res) => {
  const compteId = req.user!.id;
  const { nom, palette } = (req.body ?? {}) as Record<string, unknown>;
  const n = controlerNom(nom);
  if (!n.ok) return erreur(res, 400, "invalid_input", "Nom de palette de 1 à 80 caractères.", { champs: ["nom"] });
  const p = controlerPalette(palette);
  if (!p.ok) return erreur(res, 400, "palette_invalide", "Palette Colorgram invalide.", { champs: [p.champ], details: p.detail });
  const cree = await transaction(async (c) => {
    await requete("SELECT pg_advisory_xact_lock(hashtext($1))", [`colorgram-palettes:${compteId}`], c);
    const [k] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_colorgram_palettes WHERE compte_id = $1", [compteId], c);
    if (Number(k?.n) >= COLORGRAM_PALETTES_MAX) return null;
    const [l] = await requete(`INSERT INTO geodata_colorgram_palettes (compte_id, nom, palette) VALUES ($1, $2, $3) RETURNING id, nom, revision, palette, cree_le, modifie_le`, [compteId, n.valeur, JSON.stringify(p.valeur)], c);
    return l!;
  });
  if (!cree) return erreur(res, 409, "limite_palettes", `Plafond de ${COLORGRAM_PALETTES_MAX} palettes privées atteint.`, { limite: COLORGRAM_PALETTES_MAX });
  await journal(compteId, "colorgram.palette.creee", String(cree["id"]), "succes");
  res.status(201).json(vuePalette(cree));
});

/** Renommer et/ou remplacer la palette : révision attendue obligatoire, 409 si elle a changé ailleurs. */
colorgramRouter.patch("/colorgram/palettes/:id", async (req, res) => {
  const compteId = req.user!.id;
  if (!estUuid(req.params.id)) return introuvable(res);
  const { revisionAttendue, nom, palette } = (req.body ?? {}) as Record<string, unknown>;
  if (!revisionValide(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const n = nom === undefined ? null : controlerNom(nom);
  if (n && !n.ok) return erreur(res, 400, "invalid_input", "Nom de palette de 1 à 80 caractères.", { champs: ["nom"] });
  const p = palette === undefined ? null : controlerPalette(palette);
  if (p && !p.ok) return erreur(res, 400, "palette_invalide", "Palette Colorgram invalide.", { champs: [p.champ], details: p.detail });
  if (!n && !p) return erreur(res, 400, "invalid_input", "Aucune modification demandée.");
  const [l] = await requete(`UPDATE geodata_colorgram_palettes SET nom = coalesce($3, nom), palette = coalesce($4::jsonb, palette), revision = revision + 1, modifie_le = now()
    WHERE id = $1 AND compte_id = $2 AND revision = $5 RETURNING id, nom, revision, palette, cree_le, modifie_le`,
  [req.params.id, compteId, n?.ok ? n.valeur : null, p?.ok ? JSON.stringify(p.valeur) : null, revisionAttendue]);
  if (!l) {
    const [actuelle] = await requete(`SELECT id, nom, revision, palette, cree_le, modifie_le FROM geodata_colorgram_palettes WHERE id = $1 AND compte_id = $2`, [req.params.id, compteId]);
    if (!actuelle) return introuvable(res);
    return erreur(res, 409, "revision_conflict", "La palette a été modifiée ailleurs : rechargez-la ou enregistrez une copie.", { revisionCourante: actuelle["revision"], palette: vuePalette(actuelle) });
  }
  res.json(vuePalette(l));
});

/** Suppression : la palette et son éventuel favori disparaissent ensemble. */
colorgramRouter.delete("/colorgram/palettes/:id", async (req, res) => {
  const compteId = req.user!.id;
  if (!estUuid(req.params.id)) return introuvable(res);
  const supprimee = await transaction(async (c) => {
    const l = await requete("DELETE FROM geodata_colorgram_palettes WHERE id = $1 AND compte_id = $2 RETURNING id", [req.params.id, compteId], c);
    if (!l.length) return false;
    await requete("DELETE FROM geodata_colorgram_favoris WHERE compte_id = $1 AND genre = 'personnelle' AND palette_id = $2", [compteId, req.params.id], c);
    return true;
  });
  if (!supprimee) return introuvable(res);
  await journal(compteId, "colorgram.palette.supprimee", req.params.id, "succes");
  res.status(204).end();
});

// ---------------------------------------------------------------------------------------------------------------------
// Favoris privés (aucun vote, aucun compteur public)
// ---------------------------------------------------------------------------------------------------------------------

const GENRES = new Set(["demonstration", "personnelle"]);

colorgramRouter.get("/colorgram/favoris", async (req, res) => {
  const lignes = await requete("SELECT genre, palette_id, cree_le FROM geodata_colorgram_favoris WHERE compte_id = $1 ORDER BY cree_le DESC, palette_id", [req.user!.id]);
  res.json({ favoris: lignes.map((l) => ({ genre: l["genre"], paletteId: l["palette_id"], creeLe: l["cree_le"] })), limite: COLORGRAM_FAVORIS_MAX });
});

/** Ajout idempotent : la palette doit exister (catalogue courant, ou palette privée du même compte). */
colorgramRouter.put("/colorgram/favoris/:genre/:id", async (req, res) => {
  const compteId = req.user!.id;
  const { genre, id } = req.params;
  if (!GENRES.has(genre) || !ID_PALETTE.test(id)) return erreur(res, 400, "invalid_input", "Favori : genre « demonstration » ou « personnelle » et identifiant de palette.", { champs: ["genre", "id"] });
  const existe = genre === "demonstration"
    ? (await requete("SELECT 1 FROM geodata_colorgram_palettes_demo WHERE id = $1 AND retire_le IS NULL", [id])).length > 0
    : estUuid(id) && (await requete("SELECT 1 FROM geodata_colorgram_palettes WHERE id = $1 AND compte_id = $2", [id, compteId])).length > 0;
  if (!existe) return introuvable(res);
  const ok = await transaction(async (c) => {
    await requete("SELECT pg_advisory_xact_lock(hashtext($1))", [`colorgram-favoris:${compteId}`], c);
    const [k] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_colorgram_favoris WHERE compte_id = $1", [compteId], c);
    const deja = (await requete("SELECT 1 FROM geodata_colorgram_favoris WHERE compte_id = $1 AND genre = $2 AND palette_id = $3", [compteId, genre, id], c)).length > 0;
    if (!deja && Number(k?.n) >= COLORGRAM_FAVORIS_MAX) return false;
    await requete("INSERT INTO geodata_colorgram_favoris (compte_id, genre, palette_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [compteId, genre, id], c);
    return true;
  });
  if (!ok) return erreur(res, 409, "limite_favoris", `Plafond de ${COLORGRAM_FAVORIS_MAX} favoris atteint.`, { limite: COLORGRAM_FAVORIS_MAX });
  res.status(204).end();
});

colorgramRouter.delete("/colorgram/favoris/:genre/:id", async (req, res) => {
  const { genre, id } = req.params;
  if (!GENRES.has(genre) || !ID_PALETTE.test(id)) return erreur(res, 400, "invalid_input", "Favori : genre « demonstration » ou « personnelle » et identifiant de palette.", { champs: ["genre", "id"] });
  const l = await requete("DELETE FROM geodata_colorgram_favoris WHERE compte_id = $1 AND genre = $2 AND palette_id = $3 RETURNING palette_id", [req.user!.id, genre, id]);
  if (!l.length) return introuvable(res);
  res.status(204).end();
});
