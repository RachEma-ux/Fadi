import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  EntreesRatioVarianteSchema, entreesVarianteCanoniques, resultatDepuisRatioVariante, REVISIONS_MESURE_VARIANTE, type ResultatEtude,
} from "@parcours/domain-model";
import { erreur, introuvable, requete, transaction } from "../lib/geodata/acces.js";
import { METHODES_ADMISES } from "../lib/studio05-autorite-variantes.js";
import { lecturesVariante, provenanceContour } from "../lib/studio05-variante-conservee.js";
import { requireAuth } from "../middleware/require-auth.js";
import {
  avecNouvelEssai, empreinteEntrees, etudeDuCompte, idValide, perimetresRetenus, revisionChemin,
} from "./analyse-sites-resultats.js";
import { calculerRatioVariante } from "./geodata/ratio-variante.js";

/**
 * Comparer, étape 2 : mesure d'une couche sur une variante, enregistrée parmi les résultats Studio 05. Le client
 * désigne des révisions exactes ; le serveur mesure et écrit une ligne figée. Aucune représentation n'est créée : ce
 * résultat sert à comparer, il ne se cite pas dans un récit.
 */
export const studio05MesuresVariantesRouter = Router();
studio05MesuresVariantesRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05MesuresVariantesRouter.use(requireAuth);

/** Méthodes de comparaison ouvertes au choix : l'écran n'en propose aucune autre. */
export const studio05MethodesComparaisonRouter = Router();
studio05MethodesComparaisonRouter.use(requireAuth);
studio05MethodesComparaisonRouter.get("/", (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ methodes: [...METHODES_ADMISES] });
});

const demandeMesure = z.strictObject({
  requeteId: z.uuid(), entrees: EntreesRatioVarianteSchema,
  /** Révision de la méthode ; sans elle, la première. La 2 sait lire le contour gardé avec l'étude. */
  methode: z.enum(REVISIONS_MESURE_VARIANTE).default("1"),
});

const MOTIFS_INDISPONIBLES: Record<string, string> = {
  geometries: "La couche contient une géométrie invalide sur cette variante.",
};

interface Ligne { revision: number; empreinte_entrees: string; resultat: ResultatEtude }
type Sortie =
  | { statut: 200 | 201; resultat: ResultatEtude }
  | { statut: 404; motif?: string }
  | { statut: 403 | 409 | 422; code: string; motif: string };

studio05MesuresVariantesRouter.post("/:id/versions/:revision/mesures-variantes", async (req, res) => {
  const { id } = req.params;
  const revision = revisionChemin.safeParse(req.params.revision);
  if (!idValide(id) || !revision.success) return introuvable(res);
  const entree = demandeMesure.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Périmètre, variante, couche et révisions obligatoires.");
  const { requeteId, entrees, methode: revisionMethode } = entree.data;
  const { perimetre, variante, couche } = entrees;
  const utilisateur = req.user!.id;
  const empreinte = empreinteEntrees(entreesVarianteCanoniques(entrees, revisionMethode));
  const { methode, definition, mesure: lecture } = lecturesVariante(revisionMethode, id);
  const limites = [definition.usage, definition.exclusions, definition.territoire, definition.periode, ...definition.limites];

  const enregistrer = () => transaction<Sortie>(async ex => {
    const etude = await etudeDuCompte(ex, id, utilisateur, revision.data);
    if (!etude) return { statut: 404 };
    const [rejeu] = await requete<Ligne>(
      "SELECT revision, empreinte_entrees, resultat FROM studio05_resultats WHERE etude_id = $1 AND requete_id = $2", [id, requeteId], ex);
    if (rejeu) {
      return rejeu.revision === revision.data && rejeu.empreinte_entrees === empreinte
        ? { statut: 200, resultat: rejeu.resultat }
        : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
    }
    if (etude.tete !== revision.data) {
      return { statut: 409, code: "revision_conflict", motif: "Seule la révision courante de l’étude reçoit une mesure." };
    }
    // Le périmètre commun aux variantes est la zone d'étude, jamais le contexte ni une zone de comparaison.
    if (!perimetresRetenus(etude.configuration).some(p => p.role === "zone-etude"
      && p.geometrie?.id === perimetre.id && p.geometrie.revision === String(perimetre.revision))) {
      return { statut: 409, code: "zone_outside_study", motif: "Ce périmètre n’est pas la zone d’étude de cette révision." };
    }

    const calcul = await calculerRatioVariante(ex, utilisateur, {
      perimetre, variante, couche: { id: couche.id, versionId: couche.version, empreinte: couche.empreinte },
    }, lecture);
    // Zone supprimée, archivée ou d'un autre compte : même réponse, pour ne rien révéler.
    const surVariante = "zoneId" in calcul && calcul.zoneId === variante.id;
    if (calcul.statut === 404) return surVariante ? { statut: 404, motif: "Cette variante n’est plus disponible." } : { statut: 404 };
    if (calcul.statut === 403) return { statut: 403, code: "usage_refuse", motif: calcul.motif };
    if (calcul.statut === 409 && "nonConservee" in calcul) return { statut: 409, code: "contour_non_conserve", motif: calcul.motif };
    if (calcul.statut === 409) return { statut: 409, code: "revision_conflict", motif: surVariante ? "La variante a changé depuis sa sélection." : calcul.motif };
    if (calcul.statut === 422) return { statut: 422, code: "source_incompatible", motif: calcul.motif };
    const { mesure } = calcul;
    if (mesure.etat !== "mesure") {
      if (mesure.motif === "hors_perimetre") {
        return { statut: 409, code: "variant_outside_study", motif: "La variante sort de la zone d’étude." };
      }
      return { statut: 409, code: "result_unavailable", motif: MOTIFS_INDISPONIBLES[mesure.motif] ?? "La mesure n’est pas disponible pour ces entrées." };
    }

    const resultat = resultatDepuisRatioVariante({
      resultatId: randomUUID(), etude: { id, revision: String(revision.data) }, executionId: requeteId,
      empreinteEntrees: empreinte, entrees, mesure, revisionMethode,
      limites: "contourConserve" in calcul ? [...limites, provenanceContour(variante.revision, calcul.contourConserve === true)] : limites,
    });
    const [ecrit] = await requete<{ id: string }>(`
      INSERT INTO studio05_resultats (id, etude_id, revision, requete_id, methode, zone_id, zone_revision,
        variante_id, variante_revision, couche_id, version_id, empreinte, empreinte_entrees, resultat)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
      ON CONFLICT DO NOTHING RETURNING id`,
    [resultat.resultat.id, id, revision.data, requeteId, methode, perimetre.id, perimetre.revision, variante.id, variante.revision,
      couche.id, couche.version, couche.empreinte, empreinte, JSON.stringify(resultat)], ex);
    if (ecrit) return { statut: 201, resultat };
    // Mêmes entrées déjà mesurées dans cette révision d'étude : c'est le même résultat.
    const [existant] = await requete<Ligne>(
      "SELECT revision, empreinte_entrees, resultat FROM studio05_resultats WHERE etude_id = $1 AND revision = $2 AND empreinte_entrees = $3",
      [id, revision.data, empreinte], ex);
    return existant
      ? { statut: 200, resultat: existant.resultat }
      : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
  }, "ecriture-repetable");

  const sortie = await avecNouvelEssai(enregistrer, id, requeteId);
  if (sortie.statut === 404) return sortie.motif ? erreur(res, 404, "variante_indisponible", sortie.motif) : introuvable(res);
  if ("resultat" in sortie) return void res.status(sortie.statut).json({ resultat: sortie.resultat });
  erreur(res, sortie.statut, sortie.code, sortie.motif);
});
