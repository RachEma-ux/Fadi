import type { Composition, DefinitionDiagramme, VueDiagramme } from "@parcours/geodata-model";

export type Recit = NonNullable<DefinitionDiagramme["presentation"]["timeline"]>;
/** Chapitres touchés, nommés comme dans le lecteur : retirés, ou gardés sans l'un de leurs calques. */
export interface PerteRecit { readonly retires: readonly string[]; readonly reduits: readonly string[] }

/**
 * Récit du diagramme : celui de sa preuve, ou celui mis de côté quand la preuve est tombée. Une révision reçue n'est pas
 * revalidée par l'écran : une présentation absente veut dire « aucun récit », jamais une page en erreur.
 */
export const recitDe = (etat: { definition?: DefinitionDiagramme; recit?: Recit }): Recit | undefined =>
  (etat.definition?.presentation as DefinitionDiagramme["presentation"] | undefined)?.timeline ?? etat.recit;

/**
 * Récit adapté à une composition. Le filtre, la version et le gabarit ne touchent aucun chapitre ; un calque disparu
 * quitte ses chapitres, et seul un chapitre resté sans calque est retiré.
 */
export function adapterRecit(recit: Recit | undefined, carte: Composition): { recit?: Recit; perte?: PerteRecit } {
  if (!recit?.length) return {};
  const presents = new Set(carte.couches.map(k => k.coucheId));
  const retires: string[] = [], reduits: string[] = [];
  const suite = recit.flatMap(chapitre => {
    const couches = chapitre.couches.filter(id => presents.has(id));
    if (couches.length === chapitre.couches.length) return [chapitre];
    (couches.length ? reduits : retires).push(chapitre.titre ?? chapitre.id);
    return couches.length ? [{ ...chapitre, couches }] : [];
  });
  return { ...(suite.length ? { recit: suite } : {}), ...(retires.length || reduits.length ? { perte: { retires, reduits } } : {}) };
}

/** Point de vue 3D du diagramme (GEO-100), gardé comme le récit quand la preuve est à refaire. */
export const vueDe = (etat: { definition?: DefinitionDiagramme; vue?: VueDiagramme }): VueDiagramme | undefined =>
  (etat.definition?.presentation as DefinitionDiagramme["presentation"] | undefined)?.vue ?? etat.vue;

export function avecVue(definition: DefinitionDiagramme, vue: VueDiagramme | undefined): DefinitionDiagramme {
  const { vue: _ancienne, ...presentation } = definition.presentation;
  return { ...definition, presentation: { ...presentation, ...(vue ? { vue } : {}) } };
}

/** Preuve nouvelle posée sur un état : le récit mis de côté y retourne, il n'entre dans aucun calcul. */
export function avecRecit(definition: DefinitionDiagramme, recit: Recit | undefined, carte: Composition): DefinitionDiagramme {
  const adapte = adapterRecit(recit, carte).recit;
  const { timeline: _absente, ...presentation } = definition.presentation;
  return { ...definition, presentation: { ...presentation, ...(adapte ? { timeline: adapte } : {}) } };
}
