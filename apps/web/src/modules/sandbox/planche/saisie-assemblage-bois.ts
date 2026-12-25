/** F08.10 : saisie d'un assemblage bois. Champs vides au départ ; millimètres, degrés ou nombre. Sans React. */
import { CHAMPS_ASSEMBLAGE_BOIS, type AssemblageBois, type ChampAssemblageBois, type ParametresOutilAssemblageBois, type TypeAssemblageBois } from "@parcours/sandbox-planche-model";
import { LANGUE, NOMBRES } from "../../../lib/i18n";

export interface SaisieAssemblageBois {
  readonly type: TypeAssemblageBois;
  readonly valeurs: Readonly<Partial<Record<TypeAssemblageBois, Readonly<Record<string, string>>>>>;
  /** Assemblage enregistré en cours de modification. */
  readonly edition?: string;
}
export const saisieAssemblageVide = (): SaisieAssemblageBois => ({ type: "tenon", valeurs: {} });

/** La valeur d'un champ n'est pas traduite par l'affichage : elle s'écrit selon la langue (0,2 ou 0.2) ; les deux se lisent. */
export const ecrireDecimales = (texte: string, langue: "fr" | "en" = LANGUE): string => (langue === "en" ? texte.replace(",", ".") : texte.replace(".", ","));

export function lireChampAssemblage(c: ChampAssemblageBois, texte: string): number | null {
  const a = /^([+\-−]?)(\d+(?:[.,]\d*)?|[.,]\d+)\s*(mm|cm|m|°)?$/i.exec(texte.trim());
  if (!a) return null;
  const v = Number(a[2]!.replace(",", ".")) * (a[1] === "-" || a[1] === "−" ? -1 : 1);
  const unite = a[3]?.toLowerCase();
  if (!Number.isFinite(v)) return null;
  if (c.unite === "longueur") return unite === "°" ? null : v / (unite === "m" ? 1 : unite === "cm" ? 100 : 1000);
  return unite && !(c.unite === "angle" && unite === "°") ? null : v;
}

export function lireSaisieAssemblage(s: SaisieAssemblageBois): ParametresOutilAssemblageBois {
  const v = s.valeurs[s.type] ?? {};
  return { type: s.type, cotes: Object.fromEntries(CHAMPS_ASSEMBLAGE_BOIS[s.type].map((c) => [c.cle, lireChampAssemblage(c, v[c.cle] ?? "")])), ...(s.edition ? { edition: s.edition } : {}) };
}

export function saisieDepuisAssemblage(x: AssemblageBois, langue: "fr" | "en" = LANGUE): SaisieAssemblageBois {
  const texte = (c: ChampAssemblageBois): string => {
    const v = x.parametres[c.cle];
    return v === undefined ? "" : ecrireDecimales(String(Math.round(v * (c.unite === "longueur" ? 1e6 : 1e3)) / 1e3), langue);
  };
  return { type: x.type, valeurs: { [x.type]: Object.fromEntries(CHAMPS_ASSEMBLAGE_BOIS[x.type].map((c) => [c.cle, texte(c)])) }, edition: x.id };
}

/** Millimètres d'un texte d'interface : écrits en français, convertis par la traduction de l'affichage. */
export const texteMm = (x: number): string => (x * 1000).toLocaleString(NOMBRES, { maximumFractionDigits: 2 });
export const texteNombre = (x: number): string => x.toLocaleString(NOMBRES, { maximumFractionDigits: 2 });
