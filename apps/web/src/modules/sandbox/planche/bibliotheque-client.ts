/**
 * Client de la bibliothèque d'éléments (écart 8 de l'audit des extensions, 28.11.2026). Seul appelant de
 * `/sandbox/bibliotheque` : murs, portes et fenêtres sont des données de la base, lues ici et relues avec les règles du
 * modèle de la Planche ; la Planche n'en code aucun.
 */
import { TYPES_CATALOGUE_BOIS, estIdentifiantElement, type EntreeCatalogueBois, type TypeCatalogueBois, type VarianteCatalogueBois } from "@parcours/sandbox-planche-model";
import { elementsAJour, lireElementBibliotheque, type ElementBibliotheque } from "@parcours/sandbox-planche-model";

export const ADRESSE_BIBLIOTHEQUE = "/sandbox/bibliotheque";

/** Fichier d'où vient un élément, tel que le serveur l'a archivé. */
export interface FichierElement {
  readonly id: string;
  readonly nom: string;
  readonly importeLe: string;
}
export type ElementLu = ElementBibliotheque & { readonly fichier: FichierElement | null };

const lireFichier = (v: unknown): FichierElement | null => {
  if (typeof v !== "object" || v === null) return null;
  const { id, nom, importeLe } = v as Record<string, unknown>;
  return typeof id === "string" && typeof nom === "string" && typeof importeLe === "string" ? { id, nom, importeLe } : null;
};

/** Éléments à jour rangés en base ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function lireBibliothequeElements(): Promise<readonly ElementLu[] | null> {
  try {
    const r = await fetch(ADRESSE_BIBLIOTHEQUE, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { elements?: unknown };
    if (!Array.isArray(corps.elements)) return null;
    const lus: ElementLu[] = [];
    for (const brut of corps.elements) {
      const e = lireElementBibliotheque(typeof brut === "object" && brut !== null ? { ...(brut as Record<string, unknown>), fichier: undefined } : brut);
      if (e) lus.push({ ...e, fichier: lireFichier((brut as Record<string, unknown>)["fichier"]) });
    }
    const ajour = new Set(elementsAJour(lus).map((e) => `${e.id}@${e.version}`));
    return lus.filter((e) => ajour.has(`${e.id}@${e.version}`));
  } catch {
    return null;
  }
}

export const API_BOIS = "/sandbox/bibliotheque/bois";
export type CatalogueCaisson = readonly EntreeCatalogueBois[];
const propre = (x: unknown, max: number): x is string => typeof x === "string" && x.trim() === x && x.length > 0 && x.length <= max && !/[\u0000-\u001f\u007f]/.test(x);
const longueur = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const pareil = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(x => b.includes(x));
const COTES: Record<TypeCatalogueBois, readonly string[]> = {
  "format-panneau":["longueur","largeur","epaisseur"],"matiere-panneau":["epaisseur"],chant:["epaisseur"],
  "largeur-caisson":["largeur"],quincaillerie:[],"profil-facade":["largeur","profondeur"],
};

export function lireEntreeBois(v: unknown): EntreeCatalogueBois | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const { id, version, nom, source, genre, reference, dimensions } = v as Record<string, unknown>;
  if (!estIdentifiantElement(id) || typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 1_000_000 ||
      !propre(nom,100) || !propre(source,500) || !propre(reference,64) || typeof genre !== "string" ||
      !TYPES_CATALOGUE_BOIS.includes(genre as TypeCatalogueBois) || dimensions === null || typeof dimensions !== "object" || Array.isArray(dimensions)) return null;
  const type = genre as TypeCatalogueBois;
  if (!pareil(Object.keys(dimensions),COTES[type]) || !Object.values(dimensions).every(longueur)) return null;
  return { id, version, nom, source, genre:type, reference, dimensions };
}
export interface BibliothequeBoisLue {
  readonly catalogue: CatalogueCaisson;
  readonly variantes: readonly VarianteCatalogueBois[];
}

export async function lireBibliothequeBois(signal?: AbortSignal): Promise<BibliothequeBoisLue | null> {
  try {
    const r = await fetch(API_BOIS, { credentials:"include", ...(signal ? { signal } : {}) });
    if (!r.ok) return null;
    const corps = (await r.json()) as { catalogue?: unknown; variantes?: unknown };
    if (!Array.isArray(corps?.catalogue) || !Array.isArray(corps.variantes)) return null;
    const lus = corps.catalogue.map(lireEntreeBois);
    if (lus.some(e=>e === null)) return null;
    const catalogue = lus as CatalogueCaisson;
    const versions = new Map(catalogue.map(e=>[`${e.id}@${e.version}`, e.genre]));
    const variantes: VarianteCatalogueBois[] = [];
    for (const x of corps.variantes) {
      if (x === null || typeof x !== "object" || Array.isArray(x)) return null;
      const { id, version, nom, source, options } = x as Record<string,unknown>;
      if (!estIdentifiantElement(id) || typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 1_000_000 ||
        !propre(nom,100) || !propre(source,500) || options === null || typeof options !== "object" || Array.isArray(options)) return null;
      const o: Partial<Record<TypeCatalogueBois, { id:string; version:number }>> = {};
      for (const [type,v] of Object.entries(options)) {
        if (!TYPES_CATALOGUE_BOIS.includes(type as TypeCatalogueBois) || v === null || typeof v !== "object" || Array.isArray(v)) return null;
        const { id, version } = v as Record<string,unknown>;
        if (!estIdentifiantElement(id) || typeof version !== "number" || !Number.isInteger(version) || versions.get(`${id}@${version}`) !== type) return null;
        o[type as TypeCatalogueBois] = { id, version };
      }
      if (!Object.keys(o).length) return null;
      variantes.push({ id, version, nom, source, options:o });
    }
    return { catalogue, variantes };
  } catch { return null; }
}
export async function lireCatalogueBois(signal?: AbortSignal): Promise<CatalogueCaisson | null> {
  return (await lireBibliothequeBois(signal))?.catalogue ?? null;
}
