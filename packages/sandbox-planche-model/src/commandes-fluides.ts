/** F21.5 · chaque commande validée produit un unique pas du modèle. */
import { modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { estFluides, numeroterFluides, piquerConduit, retirerNoeud, type ConduitFluide, type EquipementFluide, type Fluides, type ReseauFluide } from "./fluides.js";

export function fluidesDuModele(m: Modele): Fluides {
  return m.annotations?.fluides ?? { reseaux: [], equipements: [], conduits: [], piquages: [] };
}

export type CommandeFluide =
  | { readonly action: "supprimer-reseau" | "supprimer-conduit" | "supprimer-equipement" | "supprimer-raccord"; readonly id: string }
  | { readonly action: "vers-te"; readonly cible: string; readonly segment: number; readonly fraction: number;
      readonly valeur: Omit<ConduitFluide, "id" | "arrivee"> }
  | { readonly action: "reseau"; readonly valeur: Omit<ReseauFluide, "id"> }
  | { readonly action: "equipement"; readonly valeur: Omit<EquipementFluide, "id"> }
  | { readonly action: "conduit"; readonly valeur: Omit<ConduitFluide, "id"> }
  | { readonly action: "piquage"; readonly cible: string; readonly segment: number; readonly fraction: number;
      readonly valeur: Omit<ConduitFluide, "id" | "depart" | "reseau"> };

export function appliquerCommandeFluide(m: Modele, commande: CommandeFluide) {
  // Les numéros sont écrits avant la commande : une suppression ne renomme aucun élément restant.
  const f = numeroterFluides(fluidesDuModele(m));
  const resultat = modifierAnnotations(m, (annotations, nouvel) => {
    const id = nouvel("fluide");
    let suite: Fluides;
    switch (commande.action) {
      case "supprimer-reseau":
        if (f.conduits.some(c => c.reseau === commande.id) || !f.reseaux.some(r => r.id === commande.id)) return null;
        suite = { ...f, reseaux: f.reseaux.filter(r => r.id !== commande.id) };
        break;
      case "supprimer-conduit":
        if (!f.conduits.some(c => c.id === commande.id)) return null;
        suite = { ...f, conduits: f.conduits.filter(c => c.id !== commande.id) };
        break;
      case "supprimer-equipement":
      case "supprimer-raccord": {
        const elements: readonly { readonly id: string }[] = commande.action === "supprimer-equipement" ? f.equipements : f.piquages;
        const reste = elements.some(e => e.id === commande.id) ? retirerNoeud(f, commande.id) : null;
        if (!reste) return null;
        suite = reste;
        break;
      }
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
      case "vers-te": {
        const { depart, reseau, ...branche } = commande.valeur;
        if (!("port" in depart) || !f.conduits.some(c => c.id === commande.cible && c.reseau === reseau)) return null;
        try {
          // Deux identifiants neufs : le piquage (té) puis le tronçon aval du conduit coupé ; la branche garde `id`.
          suite = piquerConduit(f, commande.cible, commande.segment, commande.fraction,
            nouvel("fluide"), nouvel("fluide"), { ...branche, id, arrivee: depart }, true);
        } catch {
          return null;
        }
        break;
      }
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
    annotations.fluides = numeroterFluides(suite);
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
