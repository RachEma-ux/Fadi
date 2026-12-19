import { LIBELLES_USAGES, diagnostiquerAcquisition, libelleMotif, lireTerritoireDemande, modalitesAdaptateur, type MatriceDisponibilite, type TypeCible } from "@parcours/geodata-model";
import { Router } from "express";
import { z } from "zod";
import { capacites, erreur, espacePersonnel, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { pool } from "../../db/client.js";
import { resoudreFiche } from "../../lib/geodata/acquisitions/fiches.js";
import { conditionsEnBase } from "../../lib/geodata/acquisitions/plans.js";
import { lireDisponibilite } from "../../lib/geodata/disponibilite.js";
import { couvertureFournisseurVerifiee, idFournisseur, lireFournisseurs, lireReferencesFournisseurs, referencesOffre } from "../../lib/geodata/fournisseurs.js";

export const fournisseursRouter = Router();
const capacite = "regler-fournisseurs";
const saisie = z.strictObject({
  actif: z.boolean(),
  types: z.array(idFournisseur).max(100),
  revision: z.number().int().min(0).max(2147483646),
});

type Preference = { fournisseur: string; actif: boolean; types: string[]; revision: number };

async function lireJeu(jeu: { source: string; type: TypeCible; fiche: string }, matrice: MatriceDisponibilite | null) {
  const cible = { type: jeu.type, fiche: jeu.fiche };
  const fiche = resoudreFiche(cible);
  const conditions = await conditionsEnBase(pool, jeu.source);
  const modalite = modalitesAdaptateur(jeu.type, fiche.methode)[0];
  if (!fiche.trouvee || !modalite || !conditions) {
    return { ...jeu, motifs: ["Source ou fiche approuvée introuvable."] };
  }
  const couverture = couvertureFournisseurVerifiee(jeu.fiche, matrice);
  const motifs = diagnostiquerAcquisition(conditions.conditions, {
    modalite, portee: "commune", porteeStockage: "commune", aLaDemande: false, usage: "consultation",
    usageCommercial: true, divulgationAutorisee: false,
  }).map((m) => m === "droit:telechargement" ? "Droit de téléchargement absent" : libelleMotif(m, LIBELLES_USAGES));
  if (!conditions.activation || conditions.activation.versionRef !== fiche.versionRef ||
      conditions.activation.cible.type !== cible.type || conditions.activation.cible.fiche !== cible.fiche) {
    motifs.push("Version de la fiche sans activation correspondante.");
  }
  if (!couverture) motifs.push("Couverture non vérifiée pour le territoire sélectionné");
  return { ...jeu, motifs };
}

fournisseursRouter.get("/fournisseurs", async (req, res) => {
  const acteur = req.user!.id;
  const territoire = Object.keys(req.query).length ? lireTerritoireDemande(req.query) : null;
  if (territoire && !territoire.ok) return erreur(res, 400, "invalid_input", "Territoire invalide.");
  const { id } = await espacePersonnel(acteur);
  const [catalogue, preferences, droits] = await Promise.all([
    lireFournisseurs(pool),
    requete<Preference>("SELECT fournisseur, actif, types, revision FROM geodata_fournisseurs_preferences WHERE espace_id = $1", [id]),
    capacites(acteur),
  ]);
  const jeux = catalogue.flatMap((c) => c.fournisseurs.flatMap((f) => f.types.flatMap((t) => t.jeux ?? [])));
  const [disponibilite, references] = await Promise.all([
    territoire?.ok && jeux.length ? lireDisponibilite(pool, territoire, false) : null,
    lireReferencesFournisseurs(pool, catalogue),
  ]);
  const matrice = disponibilite?.etat === "pret" ? disponibilite.matrice : null;
  const parId = new Map(preferences.map((p) => [p.fournisseur, p]));
  const categories = await Promise.all(catalogue.map(async (c) => ({
    ...c, fournisseurs: await Promise.all(c.fournisseurs.map(async (f) => {
      const preference: Pick<Preference, "actif" | "revision" | "types"> = parId.get(f.id) ?? { actif: false, revision: 0, types: [] };
      const types = await Promise.all(f.types.map(async (t) => ({
        id: t.id, libelle: t.libelle, selectionne: preference.types.includes(t.id),
        references: referencesOffre(t).flatMap((id) => references.get(id) ?? []),
        jeux: await Promise.all((t.jeux ?? []).map((j) => lireJeu(j, matrice))),
      })));
      return { ...f, actif: preference.actif, revision: preference.revision, types };
    })),
  })));
  res.json({ modifiable: droits.has(capacite), categories });
});

fournisseursRouter.put("/fournisseurs/:id/preference", async (req, res) => {
  const acteur = req.user!.id;
  const fournisseur = req.params.id;
  if (!(await capacites(acteur)).has(capacite)) {
    return erreur(res, 403, "forbidden", "Modification des préférences fournisseurs non autorisée.");
  }
  const entree = saisie.safeParse(req.body);
  if (!idFournisseur.safeParse(fournisseur).success || !entree.success) {
    return erreur(res, 400, "invalid_input", "Préférence fournisseur invalide.");
  }
  const { actif, types, revision } = entree.data;
  const espace = await espacePersonnel(acteur);
  const resultat = await transaction(async (ex) => {
    const fiche = (await lireFournisseurs(ex)).flatMap((c) => c.fournisseurs).find((f) => f.id === fournisseur);
    if (!fiche) return { etat: "absent" } as const;
    if (new Set(types).size !== types.length || types.some((t) => !fiche.types.some((x) => x.id === t))) {
      return { etat: "types" } as const;
    }
    const [pref] = await requete<Preference>(
      `INSERT INTO geodata_fournisseurs_preferences (espace_id, fournisseur, actif, types, revision)
       SELECT $1, $2, $3, $4, $5::integer + 1
       WHERE $5 = 0 OR EXISTS (
         SELECT 1 FROM geodata_fournisseurs_preferences WHERE espace_id = $1 AND fournisseur = $2
       )
       ON CONFLICT (espace_id, fournisseur) DO UPDATE SET
         actif = EXCLUDED.actif, types = EXCLUDED.types, revision = EXCLUDED.revision
       WHERE geodata_fournisseurs_preferences.revision = $5
       RETURNING fournisseur, actif, types, revision`, [espace.id, fournisseur, actif, types, revision], ex);
    await journal(acteur, "fournisseur.preference", fournisseur, pref ? "succes" : "refus",
      { espace: espace.id, revision, ...(pref ? { actif, types, nouvelleRevision: pref.revision } : { motif: "revision" }) }, ex);
    return pref ? { etat: "pret", pref } as const : { etat: "conflit" } as const;
  });
  if (resultat.etat === "absent") return introuvable(res);
  if (resultat.etat === "types") return erreur(res, 400, "invalid_input", "Types inconnus pour ce fournisseur.");
  if (resultat.etat === "conflit") return erreur(res, 409, "revision_conflict", "Les préférences ont changé. Rechargez les réglages.");
  res.json({ preference: resultat.pref });
});
