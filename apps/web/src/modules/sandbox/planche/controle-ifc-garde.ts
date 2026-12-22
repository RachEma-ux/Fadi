import { type ConstatIfc, type Modele, controlerAvantEmissionIfc } from "@parcours/sandbox-planche-model";

export type OptionsControleIfc = Parameters<typeof controlerAvantEmissionIfc>[1];

/**
 * Contrôle avant export IFC, gardé tant que le dessin et toutes ses options restent les mêmes : il grise un bouton, relu à
 * chaque sélection. Les options se comparent par leur contenu entier ; une option ajoutée plus tard compte d'office.
 */
export function creerControleIfcGarde(controler: typeof controlerAvantEmissionIfc = controlerAvantEmissionIfc) {
  let garde: { readonly modele: Modele; readonly options: string; readonly constats: readonly ConstatIfc[] } | null = null;
  return (modele: Modele, options: OptionsControleIfc): readonly ConstatIfc[] => {
    const cle = JSON.stringify(options);
    if (garde?.modele !== modele || garde.options !== cle) garde = { modele, options: cle, constats: controler(modele, options) };
    return garde.constats;
  };
}
