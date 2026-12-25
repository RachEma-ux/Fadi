/** F14.2 — aperçu et opérations atomiques sur les scènes (même modèle, mêmes identifiants). */
import type { Scene } from "./annotations.js";
import { ajouterScenes } from "./balises-l4.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { scenesOrdonnees } from "./scenes-liste.js";

export type DefScene = Omit<Scene, "id">;
export const OPTIONS_PROPAGATION_SCENES = ["camera", "balises", "masques", "style", "soleil", "coupes", "repere", "echelle"] as const;
export type OptionPropagationScene = (typeof OPTIONS_PROPAGATION_SCENES)[number];
export type ErreurScenesLot = "motif" | "nombre" | "nom" | "doublon" | "absente" | "cibles" | "options";

export type DemandeNomsScenes =
  | { readonly genre: "creer"; readonly scenes: readonly DefScene[]; readonly motif: string; readonly debut: number }
  | { readonly genre: "renommer"; readonly cibles: readonly Id[]; readonly motif: string; readonly debut: number };
export interface NomSceneLot { readonly id?: Id; readonly avant: string; readonly apres: string; readonly doublon: boolean }
type ApercuNomsScenes = { readonly ok: true; readonly lignes: readonly NomSceneLot[] } |
  { readonly ok: false; readonly erreur: ErreurScenesLot; readonly lignes?: readonly NomSceneLot[] };
type Refus = { readonly ok: false; readonly erreur: ErreurScenesLot };
type ResultatScenesLot = Refus | { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[] };
const er = (erreur: ErreurScenesLot): Refus => ({ ok: false, erreur });
const cleNom = (n: string): string => n.normalize("NFC").trim().toLowerCase();

export function apercuNomsScenes(m: Modele, d: DemandeNomsScenes): ApercuNomsScenes {
  if (typeof d.motif !== "string" || d.motif.split("{n}").length !== 2 || /[{}]/.test(d.motif.replace("{n}", ""))) return er("motif");
  const existantes = scenesOrdonnees(m);
  const cibles = d.genre === "renommer" ? new Set(d.cibles) : new Set<Id>();
  if (d.genre === "renommer" && (cibles.size !== d.cibles.length || d.cibles.some((id) => !m.annotations?.scenes?.[id]))) return er("absente");
  const selection = d.genre === "creer" ? d.scenes.map((s) => ({ avant: s.nom })) :
    existantes.filter((s) => cibles.has(s.id)).map((s) => ({ id: s.id, avant: s.nom }));
  if (!selection.length || selection.length > 200 || !Number.isSafeInteger(d.debut) || d.debut < 1 ||
      !Number.isSafeInteger(d.debut + selection.length - 1)) return er("nombre");
  const gardes = new Set(existantes.filter((s) => !cibles.has(s.id)).map((s) => cleNom(s.nom)));
  const noms = selection.map((s, i) => ({ ...s, apres: d.motif.replace("{n}", String(d.debut + i)).trim() }));
  if (noms.some((s) => !s.apres || s.apres.length > 120 || /[\u0000-\u001f\u007f]/.test(s.apres))) return er("nom");
  const comptes = new Map<string, number>();
  for (const s of noms) {
    const k = cleNom(s.apres);
    comptes.set(k, (comptes.get(k) ?? 0) + 1);
  }
  const lignes = noms.map((s) => ({ ...s, doublon: gardes.has(cleNom(s.apres)) || comptes.get(cleNom(s.apres))! > 1 }));
  return lignes.some((s) => s.doublon) ? { ok: false, erreur: "doublon", lignes } : { ok: true, lignes };
}

export function appliquerNomsScenes(m: Modele, d: DemandeNomsScenes): ResultatScenesLot {
  const a = apercuNomsScenes(m, d);
  if (!a.ok) return er(a.erreur);
  if (d.genre === "creer") {
    const r = ajouterScenes(m, d.scenes.map((s, i) => ({ ...s, nom: a.lignes[i]!.apres })));
    return { ok: true, modele: r.modele, ids: r.extra };
  }
  const modifications = a.lignes.filter((s) => s.apres !== s.avant);
  if (!modifications.length) return { ok: true, modele: m, ids: [] };
  const r = modifierAnnotations(m, (x) => {
    for (const s of modifications) x.scenes[s.id!] = { ...x.scenes[s.id!]!, nom: s.apres };
  });
  return { ok: true, modele: r.modele, ids: modifications.map((s) => s.id!) };
}

export interface DemandePropagationScenes {
  readonly source: Id;
  readonly cibles: readonly Id[];
  readonly options: readonly OptionPropagationScene[];
}
export interface ModificationsScene {
  readonly id: Id; readonly nom: string; readonly changees: readonly OptionPropagationScene[];
  readonly nonMemorisees: readonly OptionPropagationScene[]; readonly echelleNonApplicable: boolean;
}
type EpreuvePropagation = { readonly ok: true; readonly lignes: readonly ModificationsScene[]; readonly scenes: readonly Scene[] } | Refus;
const egales = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const listesEgales = (a: readonly Id[] | undefined, b: readonly Id[]): boolean => a !== undefined && egales([...a].sort(), [...b].sort());

export function apercuPropagationScenes(m: Modele, d: DemandePropagationScenes): EpreuvePropagation {
  const source = m.annotations?.scenes?.[d.source];
  const ids = new Set(d.cibles);
  if (!source || d.cibles.some((id) => !m.annotations?.scenes?.[id])) return er("absente");
  if (!ids.size || ids.size > 200 || ids.size !== d.cibles.length || ids.has(source.id)) return er("cibles");
  if (!d.options.length || d.options.some((o) => !OPTIONS_PROPAGATION_SCENES.includes(o))) return er("options");
  const options = new Set(d.options);
  const lignes: ModificationsScene[] = [];
  const scenes: Scene[] = [];
  for (const cible of scenesOrdonnees(m).filter((s) => ids.has(s.id))) {
    let s = cible;
    const changees: OptionPropagationScene[] = [], nonMemorisees: OptionPropagationScene[] = [];
    let echelleNonApplicable = false;
    const prendre = <K extends keyof Scene>(o: OptionPropagationScene, k: K): void => {
      const v = source[k];
      if (v === undefined) { if (!nonMemorisees.includes(o)) nonMemorisees.push(o); return; }
      if (egales(s[k], v)) return;
      s = { ...s, [k]: v };
      if (!changees.includes(o)) changees.push(o);
    };
    if (options.has("camera")) for (const k of ["position", "cible", "projection", "champDeVision"] as const) prendre("camera", k);
    // Verticales droites : absentes de la source, elles se retirent aussi (l'absence dit « perspective ordinaire »).
    if (options.has("camera") && s.verticales !== source.verticales) {
      const { verticales: _retirees, ...reste } = s;
      s = { ...reste, ...(source.verticales ? { verticales: true as const } : {}) };
      if (!changees.includes("camera")) changees.push("camera");
    }
    for (const [o,k] of [["balises","balisesVisibles"],["masques","masques"],["coupes","plansActifs"],["style","style"]] as const) {
      if (!options.has(o)) continue;
      const v = source.etat?.[k];
      if (v === undefined) { nonMemorisees.push(o); continue; }
      const avant = s.etat?.[k];
      if (Array.isArray(v) ? listesEgales(avant as readonly Id[] | undefined, v) : egales(avant, v)) continue;
      s = { ...s, etat: { ...s.etat, [k]: v } };
      changees.push(o);
    }
    if (options.has("soleil")) for (const k of ["ombres", "soleil"] as const) prendre("soleil", k);
    if (options.has("repere")) prendre("repere", "repere");
    if (options.has("echelle")) {
      if (source.projection !== "parallele" || s.projection !== "parallele") echelleNonApplicable = true;
      else prendre("echelle", "echelle");
    }
    lignes.push({ id: s.id, nom: s.nom, changees, nonMemorisees, echelleNonApplicable });
    if (s !== cible) scenes.push(s);
  }
  return { ok: true, lignes, scenes };
}

export function appliquerPropagationScenes(m: Modele, d: DemandePropagationScenes): ResultatScenesLot {
  const a = apercuPropagationScenes(m, d);
  if (!a.ok) return a;
  if (!a.scenes.length) return { ok: true, modele: m, ids: [] };
  const r = modifierAnnotations(m, (x) => {
    for (const s of a.scenes) x.scenes[s.id] = s;
  });
  return { ok: true, modele: r.modele, ids: a.scenes.map((s) => s.id) };
}
