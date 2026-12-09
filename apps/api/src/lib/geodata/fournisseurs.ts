import { TYPES_CIBLE, etatPublication, type DemandePlan, type MatriceDisponibilite } from "@parcours/geodata-model";
import { z } from "zod";
import { lireDisponibilite } from "./disponibilite.js";
import type { Executeur } from "./archive-fichiers.js";

const fichier = "registre/fournisseurs.json";
export const idFournisseur = z.string().regex(/^[a-z][a-z0-9-]{0,79}$/);
const libelle = z.string().trim().min(1).max(160);
const typeOffre = z.object({ id: idFournisseur, libelle });
const idReference = z.string().regex(/^[A-Za-z0-9._-]{1,120}$/);
const jeu = z.object({
  source: idReference,
  type: z.enum(TYPES_CIBLE),
  fiche: z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),
});
const offre = typeOffre.extend({
  references: z.array(idReference).max(100).optional(),
  jeux: z.array(jeu).max(100).optional(),
});
const fournisseur = typeOffre.extend({ types: z.array(offre).max(100) });
const catalogue = z.array(typeOffre.extend({ fournisseurs: z.array(fournisseur).max(100) })).max(50);
type Catalogue = z.infer<typeof catalogue>;

export async function chargerFournisseurs(ex: Executeur) {
  const [archive] = (await ex.query<{ contenu: Buffer; empreinte: string }>(
    "SELECT contenu, empreinte FROM geodata_fichiers WHERE chemin = $1 AND retire_le IS NULL", [fichier])).rows;
  if (!archive) return;
  const categories = catalogue.parse(JSON.parse(archive.contenu.toString("utf8")));
  const fournisseurs = categories.flatMap((c) => c.fournisseurs);
  if (new Set(categories.map((c) => c.id)).size !== categories.length ||
      new Set(fournisseurs.map((f) => f.id)).size !== fournisseurs.length ||
      fournisseurs.some((f) => new Set(f.types.map((t) => t.id)).size !== f.types.length)) {
    throw new Error("Identifiant de fournisseur, de catégorie ou de type en double.");
  }
  for (const f of fournisseurs) for (const t of f.types) {
    const refs = t.references ?? [];
    const jeux = (t.jeux ?? []).map((j) => JSON.stringify([j.source, j.type, j.fiche]));
    if (new Set(refs).size !== refs.length || new Set(jeux).size !== jeux.length) {
      throw new Error(`Rattachement en double pour l’offre ${f.id} / ${t.id}.`);
    }
  }
  await ex.query(
    "INSERT INTO geodata_fournisseurs_catalogue (empreinte, fichier, categories) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    [archive.empreinte, fichier, JSON.stringify(categories)],
  );
}

export async function lireFournisseurs(ex: Executeur): Promise<Catalogue> {
  const [ligne] = (await ex.query<{ categories: Catalogue }>(
    `SELECT c.categories FROM geodata_fournisseurs_catalogue c JOIN geodata_fichiers f
      ON f.chemin = c.fichier AND f.empreinte = c.empreinte WHERE f.chemin = $1 AND f.retire_le IS NULL`, [fichier])).rows;
  return ligne?.categories ?? [];
}

/** Conserve la provenance du registre, y compris pour une offre sans fiche opérationnelle. */
export function referencesOffre(typePropose: z.infer<typeof offre>): string[] {
  return [...new Set([...(typePropose.references ?? []), ...(typePropose.jeux ?? []).map((j) => j.source)])];
}

export async function lireReferencesFournisseurs(ex: Executeur, categories: Catalogue) {
  const ids = [...new Set(categories.flatMap((c) => c.fournisseurs.flatMap((f) => f.types.flatMap(referencesOffre))))];
  type Reference = { id: string; producteur: string; titre: string };
  const references = new Map<string, Reference>();
  if (ids.length) {
    const { rows } = await ex.query<Reference>(
      `SELECT id, producteur, jeu_ou_service AS titre FROM geodata_registre_sources
        WHERE id = ANY($1::text[]) AND retire_le IS NULL`, [ids]);
    for (const ref of rows) references.set(ref.id, ref);
  }
  return references;
}

/** Lien explicite de l’import. Les noms et les catégories n’établissent aucune correspondance. */
export async function lireEligibiliteFournisseur(ex: Executeur, demande: DemandePlan, espace: string) {
  const catalogue = await lireFournisseurs(ex);
  const offres = catalogue.flatMap((c) => c.fournisseurs.flatMap((f) => f.types
    .filter((t) => t.jeux?.some((j) => j.source === demande.sourceId && j.type === demande.cible.type && j.fiche === demande.cible.fiche))
    .map((t) => ({ fournisseur: f.id, type: t.id }))));
  if (!offres.length) return { liee: false, autorisee: false };
  const preferences = (await ex.query<{ fournisseur: string; types: string[] }>(
    "SELECT fournisseur, types FROM geodata_fournisseurs_preferences WHERE espace_id = $1 AND actif AND fournisseur = ANY($2::text[])",
    [espace, [...new Set(offres.map((o) => o.fournisseur))]])).rows;
  const autorisee = offres.some((o) => preferences.some((p) => p.fournisseur === o.fournisseur && p.types.includes(o.type)));
  return { liee: true, autorisee };
}


export function couvertureFournisseurVerifiee(fiche: string, matrice: MatriceDisponibilite | null): boolean {
  return Object.values(matrice?.publications ?? {}).some((p) => p.fiche === fiche && etatPublication(p).etat === "publie");
}

export async function verifierCouvertureFournisseur(ex: Executeur, demande: DemandePlan): Promise<boolean> {
  if (!demande.pays) return false;
  const r = await lireDisponibilite(ex, { pays: demande.pays, code: demande.unite?.code ?? null, rang: demande.unite?.rang ?? null }, false);
  return r.etat === "pret" && couvertureFournisseurVerifiee(demande.cible.fiche, r.matrice);
}
