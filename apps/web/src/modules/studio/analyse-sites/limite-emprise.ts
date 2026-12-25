/**
 * X-229 · limite d'emprise au sol, logique pure de la section : lecture défensive de la réponse du serveur, saisie telle
 * qu'écrite, contrôle avant l'envoi. Aucune valeur n'est proposée : un champ vide reste vide.
 */
import { LIMITE_EMPRISE_MAX_M2, SaisieLimiteEmpriseSchema, type EtatLimiteEtude, type SaisieLimiteEmprise } from "@parcours/domain-model";
import { dateAffichee, dateIso, type LangueDate } from "../etudes/economie/cadre-etude";
import { lireNombre } from "./saisie-criteres";

export interface LimiteLue {
  readonly valeurM2: number;
  /** Fichier du projet qui a le contenu cité ; `null` : le document a été remplacé ou retiré. */
  readonly fichier: string | null;
  readonly documentNom: string;
  readonly reference: string;
  readonly dateDocument: string | null;
}
export interface LectureLimite {
  readonly rattachee: boolean;
  /** Ce compte peut ouvrir les fichiers du projet. */
  readonly lisible: boolean;
  readonly fichiers: readonly { readonly id: string; readonly nom: string }[];
  readonly limite: LimiteLue | null;
  readonly etat: EtatLimiteEtude["etat"];
  readonly motif: "document" | "limite" | "approbation" | null;
}

export interface ChampsLimite { readonly valeur: string; readonly fichier: string; readonly reference: string; readonly date: string }
/** Saisie pas encore enregistrée, rattachée à son étude ; `retirer` : l'enregistrement enlève la limite. */
export interface SaisieLimite { readonly etude: string; readonly champs: ChampsLimite; readonly retirer: boolean }
export type ErreurLimite = "valeur" | "fichier" | "reference" | "date";

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ETATS = ["vide", "declaree", "attestee", "tombee"] as const, MOTIFS = ["document", "limite", "approbation"] as const;

export function lireLimite(v: unknown): LectureLimite | null {
  if (!objet(v) || typeof v.rattachee !== "boolean" || typeof v.lisible !== "boolean" || !Array.isArray(v.fichiers)) return null;
  const etat = ETATS.find((e) => e === v.etat);
  const l = v.limite;
  if (!etat || (l !== null && (!objet(l) || typeof l.valeurM2 !== "number" || !(l.valeurM2 > 0) || typeof l.documentNom !== "string" || typeof l.reference !== "string"))) return null;
  if ((etat === "vide") !== (l === null)) return null;
  return {
    rattachee: v.rattachee, lisible: v.lisible, etat, motif: MOTIFS.find((m) => m === v.motif) ?? null,
    fichiers: v.fichiers.flatMap((f: unknown) => objet(f) && typeof f.id === "string" && typeof f.nom === "string" ? [{ id: f.id, nom: f.nom }] : []),
    limite: l === null ? null : {
      valeurM2: l.valeurM2 as number, documentNom: l.documentNom as string, reference: l.reference as string,
      fichier: typeof l.fichier === "string" ? l.fichier : null, dateDocument: typeof l.dateDocument === "string" ? l.dateDocument : null,
    },
  };
}

export function champsDe(limite: LimiteLue | null, langue: LangueDate): ChampsLimite {
  return limite ? {
    valeur: langue === "fr" ? String(limite.valeurM2).replace(".", ",") : String(limite.valeurM2), fichier: limite.fichier ?? "",
    reference: limite.reference, date: limite.dateDocument ? dateAffichee(limite.dateDocument, langue) : "",
  } : { valeur: "", fichier: "", reference: "", date: "" };
}
export const memesChamps = (a: ChampsLimite, b: ChampsLimite): boolean =>
  a.valeur === b.valeur && a.fichier === b.fichier && a.reference === b.reference && a.date === b.date;

/** Surface écrite avec ou sans séparateur de milliers ; « 1,200 » se lit mille deux cents en anglais. */
export function lireSurface(texte: string, langue: LangueDate): number | undefined {
  const saisi = texte.trim().replace(/[\s'’]/g, "");
  const nombre = lireNombre(langue === "en" && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(saisi) ? saisi.replace(/,/g, "") : saisi);
  return nombre !== undefined && nombre > 0 && nombre <= LIMITE_EMPRISE_MAX_M2 ? nombre : undefined;
}

export function erreursLimite(champs: ChampsLimite, langue: LangueDate): Partial<Record<ErreurLimite, true>> {
  return {
    ...(lireSurface(champs.valeur, langue) === undefined ? { valeur: true } : {}),
    ...(champs.fichier ? {} : { fichier: true }),
    ...(SaisieLimiteEmpriseSchema.shape.reference.safeParse(champs.reference).success ? {} : { reference: true }),
    ...(dateIso(champs.date, langue) === undefined ? { date: true } : {}),
  };
}

/** Ce qui s'enregistre : `null` retire la limite, `undefined` dit qu'un champ est à corriger. */
export function limiteAEnregistrer(s: SaisieLimite, langue: LangueDate): SaisieLimiteEmprise | null | undefined {
  if (s.retirer) return null;
  const lue = SaisieLimiteEmpriseSchema.safeParse({
    valeurM2: lireSurface(s.champs.valeur, langue), fichier: s.champs.fichier, reference: s.champs.reference, dateDocument: dateIso(s.champs.date, langue),
  });
  return lue.success ? lue.data : undefined;
}
