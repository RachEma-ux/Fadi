/** F20.3 — relais des descripteurs F20.1 dans les scripts personnels, pas dans le SDK. */
import { mettreAEchelleDynamique } from "./echelle-dynamique.js";
import { ajouterRectangle, ajouterSegment, baliserEntites, contexte, copier, deplacer, effacerAretes, effacerEntites, entitesConnectees,
  etirerFace, instancesEditees, peindreFaces, peindreOccurrences, pousserTirer, pousserTirerFaces, tourner, tuberFace,
  type Id, type Modele, type Reseau } from "./geometrie-libre.js";
import { operationRejouable, type AncrageTrace, type OperationRejouable } from "./operations-rejouables.js";
import { centreSelectionRejouable, repereObjet } from "./outils/commun-modif.js";
import { add, v3, type Vec3 } from "./vecteur.js";

const record = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const booleen = (v: unknown): v is boolean => typeof v === "boolean";
const nom = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= 120;
function vecteur(v: unknown): Vec3 | null {
  const p = record(v);
  return p && nombre(p.x) && nombre(p.y) && nombre(p.z) ? v3(p.x, p.y, p.z) : null;
}
function ancrage(v: unknown): AncrageTrace | null {
  const a = record(v);
  if (a?.genre === "depart-fourni") return { genre: "depart-fourni" };
  const decalage = vecteur(a?.decalage);
  return a?.genre === "centre-selection" && decalage ? { genre: "centre-selection", decalage } : null;
}
function reseau(v: unknown, maximum: number): Reseau | null {
  const r = record(v);
  if (!r) return null;
  const valide = (n: unknown): n is number => nombre(n) && Number.isInteger(n) && n >= 1 && n <= maximum;
  if (valide(r.copies) && r.divisions === undefined) return { copies: r.copies };
  if (valide(r.divisions) && r.copies === undefined) return { divisions: r.divisions };
  return null;
}
export function lireGesteScript(v: unknown, maximumCopies: number): OperationRejouable | null {
  const o = record(v);
  if (!o) return null;
  const genre = o.genre;
  switch (genre) {
    case "deplacer": {
      const delta = vecteur(o.delta);
      return delta && operationRejouable({ genre, delta });
    }
    case "copier": {
      const delta = vecteur(o.delta), r = reseau(o.reseau, maximumCopies);
      return delta && r && operationRejouable({ genre, delta, reseau: r });
    }
    case "tourner": {
      const pivotRelatif = vecteur(o.pivotRelatif), axe = vecteur(o.axe);
      const r = o.reseau === undefined ? undefined : reseau(o.reseau, maximumCopies);
      if (!pivotRelatif || !axe || !nombre(o.angle) || !booleen(o.copie) || r === null || (r && (!o.copie || "divisions" in r))) return null;
      return operationRejouable({ genre, pivotRelatif, axe, angle: o.angle, copie: o.copie, ...(r ? { reseau: r } : {}) });
    }
    case "echelle": {
      const ancreRelative = vecteur(o.ancreRelative), facteurs = vecteur(o.facteurs);
      if (!ancreRelative || !facteurs || ![facteurs.x, facteurs.y, facteurs.z].every(f => Math.abs(f) >= 0.001 && Math.abs(f) <= 1000)
          || (o.axes !== "contexte" && o.axes !== "piece" && o.axes !== "objet")) return null;
      return operationRejouable({ genre, ancreRelative, facteurs, axes: o.axes });
    }
    case "pousser-tirer":
      if (!nombre(o.distance) || (o.mode !== "normal" && o.mode !== "sans-fond" && o.mode !== "etirer")
          || !booleen(o.nouvelleFace) || !booleen(o.lier) || (o.faces !== "une" && o.faces !== "selection")
          || (o.faces === "selection" && o.mode !== "normal")) return null;
      return operationRejouable({ genre, distance: o.distance, mode: o.mode, nouvelleFace: o.nouvelleFace, lier: o.lier, faces: o.faces });
    case "peindre":
      return (o.materiau === null || nom(o.materiau)) && (o.cible === "face" || o.cible === "objet" || o.cible === "faces-connectees")
        ? { genre, materiau: o.materiau, cible: o.cible } : null;
    case "baliser": return nom(o.balise) ? { genre, balise: o.balise } : null;
    case "effacer": return o.cible === "trait" || o.cible === "selection" ? { genre, cible: o.cible } : null;
    case "ligne": {
      const a = ancrage(o.ancrage), delta = vecteur(o.delta);
      return a && delta && operationRejouable({ genre, ancrage: a, delta });
    }
    case "rectangle": {
      const a = ancrage(o.ancrage), cote1 = vecteur(o.cote1), cote2 = vecteur(o.cote2);
      return a && cote1 && cote2 && operationRejouable({ genre, ancrage: a, cote1, cote2 });
    }
    default: return null;
  }
}

type Cible = "quelconque" | "face" | "objet" | "trait";
export const MOTIFS_GESTE_SCRIPT = {
  "geste-invalide": "Description du geste invalide ou hors des limites de l’éditeur.",
  "geste-selection": "Sélection absente, incompatible ou verrouillée pour ce geste.",
  "geste-depart": "Précisez un départ [x, y, z] après la description du geste.",
  "geste-contexte": "Ce geste ne peut pas être rejoué dans ce contexte d’édition.",
  "geste-ressource": "La matière ou la balise du geste est introuvable ou verrouillée.",
  "geste-sans-effet": "Ce geste ne change rien dans la sélection actuelle.",
} as const;
export type EchecGesteScript = Exclude<keyof typeof MOTIFS_GESTE_SCRIPT, "geste-invalide">;
type Rejeu = { readonly ok: false; readonly motif: EchecGesteScript } |
  { readonly ok: true; readonly resultat: ReturnType<typeof deplacer>; readonly selection: readonly Id[] };

export function rejouerGesteScript(m: Modele, g: OperationRejouable, selection: readonly Id[], dans: Id | undefined, depart: unknown): Rejeu {
  const refus = (motif: EchecGesteScript): Rejeu => ({ ok: false, motif });
  if (dans !== undefined && instancesEditees(m, dans) > 1) return refus("geste-contexte");
  const o = dans !== undefined ? { dans } : {};
  const c = contexte(m, dans);
  const ids = [...new Set(selection)];
  const verrou = (id: Id): boolean => {
    const x = c.faces[id] ?? c.aretes[id] ?? c.occurrences[id];
    return !x || !!c.occurrences[id]?.verrouille || !!(x.balise && m.annotations?.balises?.[x.balise]?.verrouillee);
  };
  const accepte = (cible: Cible, nombre = 0) => ids.length > 0 && (!nombre || ids.length === nombre) && ids.every(id =>
    !verrou(id) && (cible === "quelconque" || (cible === "face" && c.faces[id]) || (cible === "objet" && c.occurrences[id]) || (cible === "trait" && c.aretes[id])));
  const centre = () => centreSelectionRejouable({ modele: m, selection: ids, separateurDecimal: ".", ...o }, ids);
  const termine = (resultat: ReturnType<typeof deplacer>, suit: "tout" | "copies" | "faces" = "tout"): Rejeu => {
    if (resultat.modele === m) return refus("geste-sans-effet");
    const apres = contexte(resultat.modele, dans);
    const existe = (id: Id) => !!(apres.faces[id] || apres.aretes[id] || apres.occurrences[id]);
    const nouveaux = resultat.rapport.crees.filter(existe);
    const selection = suit === "copies" ? nouveaux : suit === "faces" && !ids.some(existe) ? nouveaux.filter(id => !!apres.faces[id]) : ids.filter(existe);
    return { ok: true, resultat, selection };
  };
  switch (g.genre) {
    case "ligne":
    case "rectangle": {
      const a = g.ancrage, v = a.genre === "centre-selection" ? centre() :
        Array.isArray(depart) && depart.length === 3 && depart.every(nombre) ? v3(depart[0]!, depart[1]!, depart[2]!) : null;
      if (!v) return refus(a.genre === "centre-selection" ? "geste-selection" : "geste-depart");
      const p = a.genre === "centre-selection" ? add(v, a.decalage) : v;
      return termine(g.genre === "ligne" ? ajouterSegment(m, p, add(p, g.delta), o) : ajouterRectangle(m, p, g.cote1, g.cote2, o));
    }
    case "deplacer": return accepte("quelconque") ? termine(deplacer(m, ids, g.delta, o)) : refus("geste-selection");
    case "copier": return accepte("quelconque") ? termine(copier(m, ids, g.delta, g.reseau, o), "copies") : refus("geste-selection");
    case "tourner":
    case "echelle": {
      if (g.genre === "echelle" && g.axes === "objet") {
        const r = accepte("objet", 1) ? repereObjet(m, dans, ids[0]!) : null;
        return r ? termine(mettreAEchelleDynamique(m, ids, r.versContexte(g.ancreRelative), g.facteurs, { ...o, axesObjet: true })) : refus("geste-selection");
      }
      const p = accepte("quelconque") ? centre() : null;
      if (!p) return refus("geste-selection");
      if (g.genre === "echelle") return termine(mettreAEchelleDynamique(m, ids, add(p, g.ancreRelative), g.facteurs, { ...o, axePiece: g.axes === "piece" }));
      const copies = g.reseau && "copies" in g.reseau ? g.reseau.copies : undefined;
      return termine(tourner(m, ids, add(p, g.pivotRelatif), g.axe, g.angle, { ...o, copie: g.copie, ...(copies ? { copies } : {}) }), g.copie ? "copies" : "tout");
    }
    case "pousser-tirer": {
      // F20.1 décrit une distance monde. Sans chemin physique on refuse le contexte plutôt que changer l'échelle.
      if (dans !== undefined) return refus("geste-contexte");
      if (!accepte("face", g.faces === "une" ? 1 : 0)) return refus("geste-selection");
      const f = ids[0]!;
      if (g.mode === "sans-fond") return termine(tuberFace(m, f, g.distance, { ...o, lier: g.lier }), "faces");
      if (g.mode === "etirer") return termine(etirerFace(m, f, g.distance, o), "faces");
      const opts = { ...o, nouvelleFace: g.nouvelleFace };
      return termine(g.faces === "une" ? pousserTirer(m, f, g.distance, opts) : pousserTirerFaces(m, ids, g.distance, opts), "faces");
    }
    case "effacer": {
      if (!accepte(g.cible === "trait" ? "trait" : "quelconque")) return refus("geste-selection");
      return termine(g.cible === "trait" ? effacerAretes(m, ids, o) : effacerEntites(m, ids, o));
    }
    case "baliser": {
      if (!accepte("quelconque")) return refus("geste-selection");
      const b = m.annotations?.balises?.[g.balise];
      return b && !b.verrouillee ? termine(baliserEntites(m, ids, b.id, o)) : refus("geste-ressource");
    }
    case "peindre": {
      if (!accepte(g.cible === "objet" ? "objet" : "face", g.cible === "faces-connectees" ? 1 : 0)) return refus("geste-selection");
      if (g.materiau !== null && !m.annotations?.materiaux?.[g.materiau]) return refus("geste-ressource");
      if (g.cible === "objet") return termine(peindreOccurrences(m, ids, g.materiau, o));
      const faces = g.cible === "faces-connectees" ? [...new Set([ids[0]!, ...entitesConnectees(m, ids[0]!, o)
        .filter(id => c.faces[id] && c.faces[id]!.materiauRecto === c.faces[ids[0]!]!.materiauRecto)])] : ids;
      if (faces.some(verrou)) return refus("geste-selection");
      return termine(peindreFaces(m, faces, g.materiau, o));
    }
  }
}
