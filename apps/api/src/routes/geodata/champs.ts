/**
 * Source universelle, lot SU-6b (#687) : lecture des champs environnementaux et des récits analytiques, sous
 * `/geodata/api`. Lecture seule : les données sont chargées par la chaîne d'import (lib/geodata/champs.ts).
 *
 * Le niveau scientifique décide de ce qui est servi (`capacitesRendu`) : une couche E0 (illustrative) est décrite sans
 * aucune valeur ; l'échantillonnage n'invente jamais une valeur (hors grille, hors période, lacune → `null`, jamais 0).
 * Un récit est évalué contre les révisions courantes : une référence inconnue ou périmée est signalée, jamais corrigée.
 */
import { Router } from "express";
import {
  capacitesRendu, echantillonnerCoucheScalaire, echantillonnerCoucheVectorielle, evaluerRecit,
  type CoucheChamp, type NiveauScientifique, type RecitAnalytique,
} from "@parcours/geodata-model";
import { erreur, introuvable, requete } from "../../lib/geodata/acces.js";
import { ID_CHAMP } from "../../lib/geodata/champs.js";

export const champsRouter = Router();

interface LigneChamp { id: string; revision: string; sorte: string; unite: string; crs: string; niveau: NiveauScientifique; instants: string[]; charge_le: string; retire_le: string | null }

const resume = (l: LigneChamp) => ({
  id: l.id, revision: l.revision, sorte: l.sorte, unite: l.unite, crs: l.crs, niveau: l.niveau,
  capacites: capacitesRendu(l.niveau), instants: l.instants, chargeLe: l.charge_le, courante: l.retire_le === null,
});

/** Couche telle que servie : sans valeurs quand le niveau ne les permet pas (E0), preuve toujours jointe. */
function servie(c: CoucheChamp, niveau: NiveauScientifique) {
  const valeurs = capacitesRendu(niveau).valeurs;
  const sansValeurs = (g: { values: readonly (number | null)[] }) => ({ ...g, values: null });
  return {
    ...c,
    pas: c.pas.map((p) => ("grille" in p
      ? { instant: p.instant, grille: valeurs ? p.grille : sansValeurs(p.grille) }
      : { instant: p.instant, u: valeurs ? p.u : sansValeurs(p.u), v: valeurs ? p.v : sansValeurs(p.v) })),
  };
}

async function lireCouche(id: string, revision: string | undefined) {
  const r = await requete<LigneChamp & { couche: CoucheChamp }>(
    revision === undefined
      ? "SELECT id, revision, sorte, unite, crs, niveau, instants, charge_le, retire_le, couche FROM geodata_champs WHERE id = $1 AND retire_le IS NULL"
      : "SELECT id, revision, sorte, unite, crs, niveau, instants, charge_le, retire_le, couche FROM geodata_champs WHERE id = $1 AND revision = $2",
    revision === undefined ? [id] : [id, revision]);
  return r[0] ?? null;
}

const revisionDe = (q: unknown): string | undefined | null => (q === undefined ? undefined : typeof q === "string" && ID_CHAMP.test(q) ? q : null);

/** Couches courantes (résumé, sans grilles). */
champsRouter.get("/champs", async (_req, res) => {
  const lignes = await requete<LigneChamp>("SELECT id, revision, sorte, unite, crs, niveau, instants, charge_le, retire_le FROM geodata_champs WHERE retire_le IS NULL ORDER BY id");
  res.json({ champs: lignes.map(resume) });
});

/** Une couche, révision courante ou `?revision=` (révisions remplacées lisibles). */
champsRouter.get("/champs/:id", async (req, res) => {
  const revision = revisionDe(req.query["revision"]);
  if (!ID_CHAMP.test(req.params.id) || revision === null) return erreur(res, 400, "demande_invalide", "Identifiant ou révision invalide.");
  const l = await lireCouche(req.params.id, revision);
  if (!l) return introuvable(res);
  res.json({ ...resume(l), couche: servie(l.couche, l.niveau) });
});

/** Valeur en un point (repère de la couche) et un instant ; `valeur: null` = non évaluée (jamais zéro). */
champsRouter.get("/champs/:id/echantillon", async (req, res) => {
  const revision = revisionDe(req.query["revision"]);
  const x = Number(req.query["x"]);
  const y = Number(req.query["y"]);
  const instant = req.query["instant"];
  if (!ID_CHAMP.test(req.params.id) || revision === null || req.query["x"] === undefined || req.query["y"] === undefined
    || !Number.isFinite(x) || !Number.isFinite(y) || typeof instant !== "string" || instant.length > 40) {
    return erreur(res, 400, "demande_invalide", "x, y (nombres, repère de la couche) et instant ISO 8601 attendus.");
  }
  const l = await lireCouche(req.params.id, revision);
  if (!l) return introuvable(res);
  const base = { id: l.id, revision: l.revision, niveau: l.niveau, mention: capacitesRendu(l.niveau).mention, crs: l.crs, unite: l.unite, x, y, instant };
  // Niveau illustratif : aucune valeur n'est servie, quelle que soit la grille.
  if (!capacitesRendu(l.niveau).valeurs) return res.json({ ...base, valeur: null, motif: "niveau-illustratif" });
  const c = l.couche;
  const valeur = c.sorte === "scalaire" ? echantillonnerCoucheScalaire(c, x, y, instant) : echantillonnerCoucheVectorielle(c, x, y, instant);
  res.json({ ...base, valeur, ...(valeur === null ? { motif: "non-evaluee" } : {}) });
});

/** Récits courants (titre, révision, niveau évalué). */
champsRouter.get("/recits", async (_req, res) => {
  const recits = await requete<{ id: string; revision: string; titre: string; recit: RecitAnalytique }>("SELECT id, revision, titre, recit FROM geodata_recits WHERE retire_le IS NULL ORDER BY id");
  const champs = await couchesCourantes();
  res.json({ recits: recits.map((r) => ({ id: r.id, revision: r.revision, titre: r.titre, niveau: evaluerRecit(r.recit, { champs, resultats: [] }).niveau })) });
});

/** Un récit et son évaluation étape par étape contre les révisions courantes. */
champsRouter.get("/recits/:id", async (req, res) => {
  const revision = revisionDe(req.query["revision"]);
  if (!ID_CHAMP.test(req.params.id) || revision === null) return erreur(res, 400, "demande_invalide", "Identifiant ou révision invalide.");
  const r = (await requete<{ recit: RecitAnalytique; retire_le: string | null }>(
    revision === undefined ? "SELECT recit, retire_le FROM geodata_recits WHERE id = $1 AND retire_le IS NULL" : "SELECT recit, retire_le FROM geodata_recits WHERE id = $1 AND revision = $2",
    revision === undefined ? [req.params.id] : [req.params.id, revision]))[0];
  if (!r) return introuvable(res);
  // Aucun résultat analytique isolé n'est encore publié en base : une référence « resultat » est dite inconnue.
  const evaluation = evaluerRecit(r.recit, { champs: await couchesCourantes(), resultats: [] });
  res.json({ recit: r.recit, courant: r.retire_le === null, evaluation });
});

async function couchesCourantes(): Promise<CoucheChamp[]> {
  return (await requete<{ couche: CoucheChamp }>("SELECT couche FROM geodata_champs WHERE retire_le IS NULL")).map((l) => l.couche);
}
