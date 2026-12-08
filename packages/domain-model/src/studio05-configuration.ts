import { z } from "zod";
import { RevisionEtudeSchema } from "./studio-etude.js";
import { ComparaisonEtudeSchema, type ComparaisonEtude } from "./studio05-comparaison.js";
import { familles, modes, vues } from "./studio05-choix.js";

export interface Reference {
  id: string;
  titre: string;
  empreinte: string;
}
export const globeInitial = { camera: { lon: -55, lat: 22, zoom: 1 }, code: "", marqueur: "",
  categorie: "bld" as "bld" | "geo" | "env", pays: "", notice: "", catalogue: null as { id: string; revision: string } | null };
export type EtatGlobe = typeof globeInitial;
const sceneRecit = z.strictObject({
  camera: z.strictObject({ lon:z.number().min(-180).max(180), lat:z.number().min(-85).max(85), zoom:z.number().min(.72).max(5) }),
  couleurs:z.record(z.enum(["Bâti","Végétation","Eau","Voirie"]), z.string().regex(/^#[0-9a-f]{6}$/i)),
  revisionCadre:z.number().int().nonnegative(),
  analyse:z.strictObject({ resultat:RevisionEtudeSchema, representation:RevisionEtudeSchema }).optional(),
});
const carteRecit = z.strictObject({
  titre:z.string().trim().min(1).max(180), mode:z.enum(modes), vue:z.enum(vues),
  id:z.string().min(1).max(120).optional(), famille:z.enum(familles).optional(),
  legende:z.string().max(1200).optional(), scene:sceneRecit.optional(),
}).refine(c => c.id ? !!c.famille : familles.some(f => f === c.titre));
export type CarteRecit = z.infer<typeof carteRecit>;
export interface Configuration {
  comparaison?: ComparaisonEtude;
  globe?: EtatGlobe;
  famille?: number;
  formulaire?: Configuration["cadre"];
  onglet?: string;
  schema: "studio05-brouillon/1";
  cadre: {
    nom: string;
    question: string;
    territoire: string;
    phase: string;
    scenario: string;
  };
  revision: number;
  references: Reference[];
  poids: number[];
  contraintes: boolean;
  mode: string;
  vue: string;
  couleurs: Record<"Bâti" | "Végétation" | "Eau" | "Voirie", string>;
  recit: CarteRecit[];
}
const objet = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max;
const contient = (liste: readonly string[], v: unknown) =>
  typeof v === "string" && liste.includes(v);
export function lireConfiguration(raw: unknown): Configuration {
  if (!objet(raw) || raw.schema !== "studio05-brouillon/1")
    throw Error("Format de configuration inconnu.");
  const c = raw.cadre;
  if (
    !objet(c) ||
    !texte(c.nom, 150) ||
    !texte(c.territoire, 150) ||
    !texte(c.question, 1500) ||
    !contient(
      ["Opportunité", "Faisabilité", "Conception", "Évaluation"],
      c.phase,
    ) ||
    !contient(["A", "B", "C"], c.scenario) ||
    !Number.isSafeInteger(raw.revision) ||
    Number(raw.revision) < 0
  )
    throw Error("Cadrage invalide.");
  if (
    !Array.isArray(raw.references) ||
    raw.references.length > 10000 ||
    !raw.references.every(
      (r) =>
        objet(r) &&
        texte(r.id, 120) &&
        r.id &&
        texte(r.titre, 2000) &&
        texte(r.empreinte, 256),
    ) ||
    new Set(raw.references.map((r) => r.id)).size !== raw.references.length
  )
    throw Error("Références invalides.");
  if (
    !Array.isArray(raw.poids) ||
    raw.poids.length !== 4 ||
    !raw.poids.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) ||
    typeof raw.contraintes !== "boolean"
  )
    throw Error("Critères invalides.");
  if (raw.comparaison !== undefined) {
    const comparaison = ComparaisonEtudeSchema.parse(raw.comparaison);
    if (comparaison.lecture?.poids.some((n,i) => n !== (raw.poids as number[])[i]))
      throw Error("Le classement et les poids du brouillon diffèrent.");
  }
  const couleurs = raw.couleurs;
  if (
    !objet(couleurs) ||
    Object.keys(couleurs).length !== 4 ||
    !["Bâti", "Végétation", "Eau", "Voirie"].every(
      (k) =>
        typeof couleurs[k] === "string" &&
        /^#[0-9a-f]{6}$/i.test(couleurs[k] as string),
    ) ||
    !contient(modes, raw.mode) ||
    !contient(vues, raw.vue)
  )
    throw Error("Présentation invalide.");
  if (
    !Array.isArray(raw.recit) ||
    raw.recit.length > 24 ||
    !raw.recit.every(r => carteRecit.safeParse(r).success) ||
    new Set(raw.recit.flatMap(r => r.id ? [r.id] : [])).size !== raw.recit.filter(r => r.id).length
  )
    throw Error("Récit invalide.");
  if (raw.globe !== undefined) {
    const g = raw.globe;
    const borne = (n: unknown, min: number, max: number) => typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
    if (!objet(g) || !objet(g.camera) || !borne(g.camera.lon,-180,180) || !borne(g.camera.lat,-85,85) || !borne(g.camera.zoom,.72,5)
      || ![g.pays,g.notice,g.code,g.marqueur].every(v => texte(v,200)) || !contient(["bld","geo","env"],g.categorie)
      || !(g.catalogue === null || (objet(g.catalogue) && texte(g.catalogue.id,200) && texte(g.catalogue.revision,200)
        && g.catalogue.id && g.catalogue.revision))) throw Error("Globe invalide.");
  }
  if (raw.famille !== undefined && (!Number.isInteger(raw.famille) || Number(raw.famille) < 0 || Number(raw.famille) >= familles.length))
    throw Error("Famille invalide.");
  if (raw.formulaire !== undefined) {
    const f = raw.formulaire;
    if (!objet(f) || !texte(f.nom,150) || !texte(f.territoire,150) || !texte(f.question,1500)
       || !contient(["Opportunité","Faisabilité","Conception","Évaluation"],f.phase) || !contient(["A","B","C"],f.scenario))
      throw Error("Formulaire invalide.");
  }
  if (raw.onglet !== undefined && !contient(["globe-map","cadrer","donnees","analyser","comparer","presenter","livrer"],raw.onglet))
    throw Error("Onglet invalide.");
  return raw as unknown as Configuration;
}
