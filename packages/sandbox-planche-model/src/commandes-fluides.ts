/** F21.5 · chaque commande validée produit un unique pas du modèle. */
import { modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { estFluides, piquerConduit, type ConduitFluide, type EquipementFluide, type Fluides, type ReseauFluide } from "./fluides.js";

export function fluidesDuModele(m: Modele): Fluides {
  return m.annotations?.fluides ?? { reseaux: [], equipements: [], conduits: [], piquages: [] };
}

export type CommandeFluide =
  | { readonly action: "reseau"; readonly valeur: Omit<ReseauFluide, "id"> }
  | { readonly action: "equipement"; readonly valeur: Omit<EquipementFluide, "id"> }
  | { readonly action: "conduit"; readonly valeur: Omit<ConduitFluide, "id"> }
  | { readonly action: "piquage"; readonly cible: string; readonly segment: number; readonly fraction: number;
      readonly valeur: Omit<ConduitFluide, "id" | "depart" | "reseau"> };

export function appliquerCommandeFluide(m: Modele, commande: CommandeFluide) {
  const f = fluidesDuModele(m);
  const resultat = modifierAnnotations(m, (annotations, nouvel) => {
    const id = nouvel("fluide");
    let suite: Fluides;
    switch (commande.action) {
      case "reseau":
        suite = { ...f, reseaux: [...f.reseaux, { ...commande.valeur, id }] };
        break;
      case "equipement": {
        const origine = commande.valeur.origine;
        if (origine.genre === "composant") {
          const occurrence = m.racine.occurrences[origine.instance];
          if (!occurrence || m.definitions[occurrence.definition]?.genre !== "composant") return null;
          if (f.equipements.some(e => e.origine.genre === "composant" && e.origine.instance === origine.instance)) return null;
        }
        suite = { ...f, equipements: [...f.equipements, { ...commande.valeur, id }] };
        break;
      }
      case "conduit":
        suite = { ...f, conduits: [...f.conduits, { ...commande.valeur, id }] };
        break;
      case "piquage":
        try {
          suite = piquerConduit(f, commande.cible, commande.segment, commande.fraction,
            nouvel("fluide"), nouvel("fluide"), { ...commande.valeur, id });
        } catch {
          return null;
        }
        break;
    }
    if (!estFluides(suite)) return null;
    annotations.fluides = suite;
    return id;
  });
  return resultat.extra === null
    ? { ok: false as const, modele: m }
    : { ok: true as const, modele: resultat.modele, id: resultat.extra };
}

/** Transforme les coordonnées locales des ports sans déduire de cote du plan de pose. */
export function preparerEquipementFluide(
  element: Extract<import("./bibliotheque-elements.js").ElementBibliotheque, { genre: "equipement" }>,
  origine: { x: number; y: number; z: number | null },
  angleRadians: number,
): Omit<EquipementFluide, "id"> {
  const cos = Math.cos(angleRadians), sin = Math.sin(angleRadians);
  return {
    origine: { genre: "equipement", element: element.id, version: element.version, source: element.source },
    ports: element.parametres.ports.map(p => ({
      id: p.id,
      x: origine.x + cos * p.x - sin * p.y,
      y: origine.y + sin * p.x + cos * p.y,
      z: origine.z === null ? null : origine.z + p.z,
      section: null,
    })),
  };
}
