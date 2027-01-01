/**
 * Synthèse d'une zone (migration 0182) : versions figées, privées à leur auteur.
 *
 *   GET  /syntheses?zoneId&revision[&version]  → version demandée (la dernière sinon), liste des versions, valeurs du catalogue lues maintenant
 *   POST /syntheses                            → nouvelle version sur la dernière lue (409 si une autre a été enregistrée)
 *
 * Le serveur ne garde aucune valeur du catalogue : il rend celles que le compte peut lire maintenant, et l'écran comme la
 * fiche refont le calcul du modèle. Une source retirée ou remplacée laisse le critère « à relire ».
 */
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { canonique, estFamilleSynthese, lireSynthese, rubriquesPlusieursSources, valeursDuCatalogue } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur, espacePersonnel, introuvable, requete, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { stockagePg } from "../../lib/geodata/osm-emprise-pg.js";
import { analysesBornees } from "../../lib/geodata/producteurs/bornees.js";
import { PRODUCTEURS } from "../../lib/geodata/producteurs/index.js";
import { lireZoneAnalyse } from "../../lib/geodata/producteurs/zone.js";
import { StockageTerrain } from "../../lib/geodata/terrain/stockage.js";
import { newUuidV7 } from "../../lib/ids.js";

/** Versions gardées au plus par zone ; la liste rendue s'arrête aux cinquante dernières. */
export const VERSIONS_MAX = 500;
const LISTE = 50;
const entier = z.coerce.number().int().min(1).max(2_147_483_647);
const zoneId = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const demande = z.strictObject({ zoneId, revision: entier, version: entier.optional() });
const saisie = z.strictObject({ zoneId, revision: z.int().min(1).max(2_147_483_647), base: z.int().min(1).max(2_147_483_647).nullable(), contenu: z.unknown() });

interface Ligne { version: number; zone_revision: number; contenu: unknown; empreinte: string; cree_le: Date }
const COLONNES = "version, zone_revision, contenu, empreinte, cree_le";
const rendre = (l: Ligne) => ({ version: l.version, revisionZone: l.zone_revision, creeLe: l.cree_le, contenu: l.contenu });

async function zoneCourante(ex: Executeur, espace: string, id: string, revision: number) {
  const [zone] = await requete<{ revision: number }>(`SELECT revision FROM geodata_zones
    WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active' FOR SHARE`, [id, espace], ex);
  return !zone ? "absente" as const : zone.revision === revision ? "exacte" as const : "changee" as const;
}

export function synthesesRouter() {
  const router = Router();

  router.get("/syntheses", async (req, res) => {
    const d = demande.safeParse(req.query);
    if (!d.success) return erreur(res, 400, "invalid_input", "Zone et révision attendues.");
    const auteur = req.user!.id, { id: espace } = await espacePersonnel(auteur);
    res.setHeader("Cache-Control", "private, no-store");
    const lignes = await requete<Omit<Ligne, "contenu" | "empreinte">>(`SELECT s.version, s.zone_revision, s.cree_le FROM geodata_zones z
      JOIN geodata_syntheses s ON s.zone_id = z.id AND s.espace_id = z.espace_id AND s.auteur_id = $3
      WHERE z.id = $1 AND z.espace_id = $2 AND z.etat = 'active' ORDER BY s.version DESC LIMIT ${LISTE}`, [d.data.zoneId, espace, auteur]);
    const zone = await lireZoneAnalyse(pool, espace, d.data.zoneId, d.data.revision);
    if (!zone && (await requete("SELECT 1 FROM geodata_zones WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active' AND revision = $3",
      [d.data.zoneId, espace, d.data.revision])).length === 0) return introuvable(res);
    const numero = d.data.version ?? lignes[0]?.version;
    const [courante] = numero === undefined ? [] : await requete<Ligne>(`SELECT ${COLONNES} FROM geodata_syntheses
      WHERE zone_id = $1 AND espace_id = $2 AND auteur_id = $3 AND version = $4`, [d.data.zoneId, espace, auteur, numero]);
    if (d.data.version !== undefined && !courante) return introuvable(res);
    const analyses = zone ? await analysesBornees(auteur, res, { stockage: StockageTerrain.depuisEnvironnement(), zone, osm: stockagePg(espace) },
      PRODUCTEURS.filter((p) => !estFamilleSynthese(p.analyse))) : [];
    if (res.destroyed) return;
    res.json({ courante: courante ? rendre(courante) : null, versions: lignes.map((l) => ({ version: l.version, revisionZone: l.zone_revision, creeLe: l.cree_le })),
      catalogue: valeursDuCatalogue(analyses, d.data.revision), plusieursSources: rubriquesPlusieursSources(analyses) });
  });

  router.post("/syntheses", async (req, res) => {
    const s = saisie.safeParse(req.body), contenu = s.success ? lireSynthese(s.data.contenu) : null;
    if (!s.success || !contenu) return erreur(res, 400, "invalid_input", "Synthèse invalide.");
    const entete = req.get("idempotency-key"), cle = entete && /^[A-Za-z0-9_-]{8,100}$/.test(entete) ? entete : null;
    const auteur = req.user!.id, { id: espace } = await espacePersonnel(auteur);
    const { zoneId: zone, revision, base } = s.data;
    const empreinte = createHash("sha256").update(canonique(contenu)).digest("hex");
    const r = await transaction(async (db) => {
      const etat = await zoneCourante(db, espace, zone, revision);
      if (etat === "absente") return { refus: "absente" } as const;
      const dejaServie = async () => {
        const [deja] = cle ? await requete<Ligne & { zone_id: string }>(`SELECT zone_id, ${COLONNES} FROM geodata_syntheses WHERE auteur_id = $1 AND cle = $2`, [auteur, cle], db) : [];
        if (!deja) return null;
        return deja.zone_id === zone && deja.zone_revision === revision && deja.empreinte === empreinte && deja.version === (base ?? 0) + 1
          ? { ligne: deja, neuve: false } as const : { refus: "cle" } as const;
      };
      const avant = await dejaServie();
      if (avant) return avant;
      if (etat === "changee") return { refus: "zone" } as const;
      const [derniere] = await requete<{ version: number }>("SELECT version FROM geodata_syntheses WHERE zone_id = $1 AND auteur_id = $2 ORDER BY version DESC LIMIT 1", [zone, auteur], db);
      // La même demande, enregistrée par un envoi simultané entre les deux lectures, n'est pas un conflit.
      if ((derniere?.version ?? null) !== base) return await dejaServie() ?? { refus: "conflit" } as const;
      if ((base ?? 0) >= VERSIONS_MAX) return { refus: "quota" } as const;
      const [ligne] = await requete<Ligne>(`INSERT INTO geodata_syntheses (id, espace_id, auteur_id, zone_id, zone_revision, version, contenu, empreinte, cle)
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9) ON CONFLICT DO NOTHING RETURNING ${COLONNES}`,
        [newUuidV7(), espace, auteur, zone, revision, (base ?? 0) + 1, JSON.stringify(contenu), empreinte, cle], db);
      // Deux envois simultanés de la même demande : le second rend la version que le premier vient d'écrire.
      return ligne ? { ligne, neuve: true } as const : await dejaServie() ?? { refus: "conflit" } as const;
    });
    if ("ligne" in r) return res.status(r.neuve ? 201 : 200).json(rendre(r.ligne));
    switch (r.refus) {
      case "absente": return introuvable(res);
      case "zone": return erreur(res, 409, "zone_changee", "La zone a changé : rouvrez-la avant d’enregistrer.");
      case "cle": return erreur(res, 409, "cle_reutilisee", "Cette demande a déjà servi à un autre enregistrement.");
      case "quota": return erreur(res, 409, "quota", "Nombre maximal de versions atteint pour cette zone.");
      default: return erreur(res, 409, "conflit", "Une autre version a été enregistrée : rouvrez la synthèse.");
    }
  });
  return router;
}
