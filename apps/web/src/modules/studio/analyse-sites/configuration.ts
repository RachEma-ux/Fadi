import { familles, modes, vues } from "./choix";

export interface Reference {
  id: string;
  titre: string;
  empreinte: string;
}
export interface Configuration {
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
  recit: { titre: string; mode: string; vue: string }[];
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
    !raw.recit.every(
      (r) =>
        objet(r) &&
        contient(familles, r.titre) &&
        contient(modes, r.mode) &&
        contient(vues, r.vue),
    )
  )
    throw Error("Récit invalide.");
  return raw as unknown as Configuration;
}
