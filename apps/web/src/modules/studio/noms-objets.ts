/**
 * Nom montré d'un objet de l'étude, à la place de son identifiant : celui que le projet lui donne (local de la Planche,
 * ouvrage, composant), suivi de son rang si ce nom revient (« Chaise (3) »), sinon sa nature et son rang dans le dessin (« Mur 3 », « Porte 2 »), comme dans le panneau
 * Architecture. Le rang n'est jamais enregistré. Pur : ni React, ni DOM.
 */
import { studioLocalImporte, studioNomLocalImporte, type StudioDocument } from "@parcours/atelier-model";
import { LIBELLES_STRUCTURE, LIBELLES_TYPE_OUVERTURE } from "./planche2d/architecture/architecture-ui";

/** `donnee` : nom saisi dans le projet, jamais traduit. */
export interface NomObjet { texte: string; donnee: boolean }
export type NomsObjets = ReadonlyMap<string, NomObjet>;

const FORMES = { line: "Ligne", rectangle: "Rectangle", circle: "Cercle", arc: "Arc", polyline: "Polyligne" } as const;

const GRAPHISMES = { spline: "Spline", hachure: "Hachure", symbole: "Symbole" } as const;

/** Un document n'est jamais modifié sur place : ses noms ne se calculent qu'une fois, quel que soit le nombre de panneaux. */
const DEJA_LUS = new WeakMap<StudioDocument, NomsObjets>();

export function nomsObjets(doc: StudioDocument): NomsObjets {
  let noms = DEJA_LUS.get(doc);
  if (!noms) DEJA_LUS.set(doc, noms = calculer(doc));
  return noms;
}

function calculer(doc: StudioDocument): NomsObjets {
  const noms = new Map<string, NomObjet>(), rangs = new Map<string, number>();
  const ranger = (id: string, nature: string, nom?: string | null) => {
    const rang = (rangs.get(nature) ?? 0) + 1, propre = nom?.trim();
    rangs.set(nature, rang);
    noms.set(id, propre ? { texte: propre, donnee: true } : { texte: `${nature} ${rang}`, donnee: false });
  };
  for (const a of doc.architecture ?? []) {
    ranger(a.id, a.type === "wall" ? "Mur" : a.type === "ladder" ? "Échelle d’accès" : a.type === "opening" ? (a.kind ? LIBELLES_TYPE_OUVERTURE[a.kind] : "Ouverture") : LIBELLES_STRUCTURE[a.type]);
  }
  for (const o of doc.objects) {
    if (studioLocalImporte(o)) ranger(o.id, "Local", studioNomLocalImporte(doc, o.id));
    else ranger(o.id, FORMES[o.type] ?? "Objet");
  }
  for (const d of doc.dimensions ?? []) ranger(d.id, "Cote");
  for (const a of doc.annotations ?? []) ranger(a.id, a.type === "text" ? "Texte" : "Cote angulaire");
  for (const s of doc.solides ?? []) ranger(s.id, "Volume");
  for (const s of doc.subdivisions ?? []) ranger(s.id, "Volume", s.ouvrage?.nom);
  for (const g of doc.graphismes ?? []) ranger(g.id, GRAPHISMES[g.type]);
  for (const i of doc.insertions ?? []) ranger(i.id, "Insertion");
  const composants = new Map((doc.composants ?? []).map((c) => [c.id, c.nom]));
  for (const o of doc.occurrences ?? []) ranger(o.id, "Composant", composants.get(o.composantId));
  // Un nom saisi qui revient (deux locaux « 01 Bureau », les occurrences d'un composant) reçoit son rang : dans une liste,
  // deux objets ne se lisent jamais pareil.
  const compte = new Map<string, number>(), pris = new Set<string>();
  for (const { texte } of noms.values()) { compte.set(texte, (compte.get(texte) ?? 0) + 1); pris.add(texte); }
  const donnes = new Map<string, number>();
  for (const [id, n] of noms) {
    if (!n.donnee || compte.get(n.texte)! < 2) continue;
    let rang = donnes.get(n.texte) ?? 0, texte: string;
    do texte = `${n.texte} (${++rang})`; while (pris.has(texte));
    donnes.set(n.texte, rang);
    pris.add(texte);
    noms.set(id, { texte, donnee: true });
  }
  return noms;
}

/** Nom d'un objet ; un objet absent de cette révision garde son identifiant, seule trace qui reste de lui. */
export const nomObjet = (noms: NomsObjets, id: string): NomObjet => noms.get(id) ?? { texte: id, donnee: true };

/** Nom d'un objet dessiné, pour un lecteur d'écran ; un nom saisi dans le projet n'est jamais traduit. */
export const proprietesNom = (noms: NomsObjets, id: string): { "aria-label": string; translate?: "no" } => {
  const n = nomObjet(noms, id);
  return n.donnee ? { "aria-label": n.texte, translate: "no" } : { "aria-label": n.texte };
};
