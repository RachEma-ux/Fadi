/** Ombres capturées et diagramme solaire : la même règle partout où un dessin est lu. Lieu fictif : aucune donnée de projet. */
import { describe, expect, it } from "vitest";
import { appliquerEtatScene } from "./balises-l4.js";
import { copieSansPosition } from "./copie-sans-position.js";
import { exporterGltf } from "./echanges-gltf.js";
import { exporterIfc } from "./echanges-ifc.js";
import { exporterObj, exporterStl } from "./echanges.js";
import { diagrammeSolaire3D, poserDiagrammeSolaire } from "./etude-solaire.js";
import { ajouterRectangle, baliserOccurrences, grouper, modeleVide, modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { calculerOmbre, maillagesOmbre, NOM_BALISE_OMBRES, OMBRE_ECRITE, poserOmbres } from "./ombres-capturees.js";
import { ombresDuLien } from "./ombres-lien.js";
import { figerDossierConsultation, type RubriqueConsultation } from "./planche-c3-consultation.js";
import { copieDeConsultation } from "./planche-c3-copie-servie.js";
import { presentationSansPosition, type PresentationLue } from "./presentation-sans-position.js";
import { ambiancePubliee } from "./publication-presentation.js";
import { maillagesPlanche } from "./representation.js";
import { decomposerGlb, glbDeScene, preparerScenePresentation } from "./scene-presentation.js";
import { tracesSolairesDe } from "./traces-solaires.js";
import { v3 } from "./vecteur.js";

const LIEU = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 12.5, adresse: "TEMOIN-LIEU", fuseau: "Europe/Zurich" };
const SCENE = { id: "s1", nom: "Vue", position: v3(9, 9, 9), cible: v3(0, 0, 0), champDeVision: 35, projection: "perspective", soleil: { jour: 172, heure: 9.5, annee: 2027, note: "NOTE-TEMOIN" } };

/** Une dalle sur le sol, un mur plat rangé dans un groupe, et l'ombre capturée. */
function dessin(): { m: Modele; ombre: Id; definition: Id; balise: Id; nu: Modele } {
  let nu = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(10, 0, 0), v3(0, 10, 0)).modele;
  nu = ajouterRectangle(nu, v3(4, 4, 2), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const avant = new Set(Object.keys(nu.racine.faces)), mur = ajouterRectangle(nu, v3(20, 0, 0), v3(2, 0, 0), v3(0, 0, 3)).modele;
  nu = grouper(mur, Object.keys(mur.racine.faces).filter((f) => !avant.has(f)), { nom: "Ombrière" }).modele;
  const face = { cle: "sol", objet: null, exterieur: [v3(0, 0, 0), v3(10, 0, 0), v3(10, 10, 0), v3(0, 10, 0)], trous: [], normale: v3(0, 0, 1), aire: 100 } as never;
  const r = calculerOmbre({ face, maillages: maillagesOmbre(nu), lieu: { annee: 2027, latitude: 1.234567, longitude: 2.345678, nord: 12.5 }, date: { mois: 6, jour: 21 }, heure: 14.25 });
  if (!r.ok) throw Error(r.refus);
  const p = poserOmbres(nu, [r.ombre], 2027), ombre = p.occurrences[0]!.occurrence, o = p.modele.racine.occurrences[ombre]!;
  const m = { ...p.modele, annotations: { ...p.modele.annotations, scenes: { s1: SCENE }, reglages: { ...p.modele.annotations?.reglages, emplacement: LIEU } } } as unknown as Modele;
  return { m, ombre, definition: o.definition, balise: o.balise!, nu };
}
const D = dessin();
const baliseNommee = (m: Modele, nom: string): Modele => ({ ...m, annotations: { ...m.annotations!, balises: { ...m.annotations!.balises, [D.balise]: { ...m.annotations!.balises[D.balise]!, nom } } } });
const sansBalise = (m: Modele): Modele => { const { balise: _, ...o } = m.racine.occurrences[D.ombre]!; return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [D.ombre]: o } } }; };
const definie = (m: Modele, plus: object): Modele => ({ ...m, definitions: { ...m.definitions, [D.definition]: { ...m.definitions[D.definition]!, ...plus } } });
const occurrence = (m: Modele, nom: string): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [D.ombre]: { ...m.racine.occurrences[D.ombre]!, nom } } } });

/** Dessins où le groupe garde le nom écrit par Fadi. */
const NOMMEES: readonly (readonly [string, Modele])[] = [
  ["telle que posée", D.m],
  ["balise renommée", baliseNommee(D.m, "Étude")],
  ["sans balise", sansBalise(D.m)],
  ["balise et objet renommés", occurrence(baliseNommee(D.m, "Étude"), "Tache au sol")],
  ["rangée dans un groupe", grouper(D.m, [D.ombre], { nom: "Groupe" }).modele],
  ["rangée sans balise dans un composant", grouper(sansBalise(D.m), [D.ombre], { nom: "Composant", genre: "composant" }).modele],
];
const TOUTES: readonly (readonly [string, Modele])[] = [
  ...NOMMEES,
  ["sans balise, sans nom", definie(sansBalise(D.m), { nom: "Tache" })],
  ["tout renommé, sous sa balise", definie(baliseNommee(D.m, "Étude"), { nom: "Tache", description: undefined })],
];

/** Triangles du dessin : ceux du dessin sans ombre, quand elle n'y est plus. */
const triangles = (m: Modele) => maillagesPlanche(m).reduce((n, x) => n + x.triangles.length / 3, 0);
const SANS_OMBRE = triangles(D.nu);
const DIT = ["Ombre 21", "Ombre portée", "14 h 15", NOM_BALISE_OMBRES, "NOTE-TEMOIN", "soleil"];
const vus = (x: unknown) => { const t = JSON.stringify(x); return DIT.filter((d) => t.includes(d)); };
const consultee = (m: Modele, rubriques: RubriqueConsultation[], position: boolean, accordee: boolean, depot = false): Modele => {
  const fige = figerDossierConsultation(m, { revision: "r", rubriques, ...(position ? { position: true as const, planche: "p1" } : {}) })!;
  const r = copieDeConsultation(fige, "Maison", { accordee, depot });
  if (!r.ok) throw Error(r.motif);
  return r.modele;
};
const montree = (m: Modele): Modele => { const r = copieSansPosition(m, "Maison"); if (!r.ok) throw Error(r.motif); return r.modele; };
const publiee = (m: Modele): PresentationLue => {
  const s = preparerScenePresentation(m, { nom: "Villa" });
  return { nom: "Villa", scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) }, ambiance: ambiancePubliee(undefined), sons: {} };
};
type Scene = { nodes: { name?: string; mesh?: number; extras?: { situe?: boolean } }[]; meshes: unknown[] };
const maillagesDe = (o: Uint8Array) => (decomposerGlb(o).json as unknown as Scene).meshes.length;

it("le dessin d'essai porte bien une ombre de plus", () => {
  expect(triangles(D.m)).toBeGreaterThan(SANS_OMBRE);
  expect(tracesSolairesDe(D.m).ombre(D.m.racine.occurrences[D.ombre]!)).toBe(true);
});

describe.each(TOUTES)("ombre capturée %s", (_, m) => {
  it("copie des membres d'un projet", () => {
    expect(triangles(montree(m))).toBe(SANS_OMBRE);
    expect(vus(montree(m))).toEqual([]);
  });

  it("lien de consultation : suit l'étude d'ombres et l'emplacement, ensemble", () => {
    for (const [rubriques, position, accordee] of [[["ombres"], false, true], [["ombres"], true, false], [["surfaces"], true, true], [[], false, false]] as const) {
      const c = consultee(m, [...rubriques], position, accordee);
      expect(triangles(c)).toBe(SANS_OMBRE);
      expect(vus(c)).toEqual([]);
    }
    expect(triangles(consultee(m, ["ombres"], true, true))).toBe(triangles(m));
  });

  it("lien de consultation : la copie rangée se relit selon l'accord du moment", () => {
    const rangee = JSON.parse(JSON.stringify(consultee(m, ["ombres"], true, true, true))) as Modele;
    expect(triangles(rangee)).toBe(triangles(m));
    const r = copieDeConsultation(rangee, "Maison", { accordee: false });
    expect(r.ok && triangles(r.modele)).toBe(SANS_OMBRE);
    expect(r.ok && vus(r.modele)).toEqual([]);
  });

  it("présentation publiée, complète et allégée", () => {
    const r = presentationSansPosition(publiee(m));
    if (!r.ok) throw Error(r.motif);
    for (const o of [r.scenes.complete, r.scenes.allegee]) expect(maillagesDe(o)).toBe(maillagesDe(publiee(D.nu).scenes.complete));
  });

  it("fichiers exportés depuis une copie : OBJ, STL, glTF, IFC", () => {
    for (const copie of [montree(m), consultee(m, ["surfaces"], true, true)]) {
      expect(exporterGltf(copie).triangles).toBe(SANS_OMBRE);
      const textes = [exporterObj(copie), exporterStl(copie), exporterIfc(copie)].map((x) => x.contenu);
      for (const t of textes) expect(DIT.filter((d) => t.includes(d))).toEqual([]);
      expect(textes[1]!.split("endfacet").length - 1).toBe(exporterStl(montree(D.nu)).contenu.split("endfacet").length - 1);
    }
  });

  it("vignettes et images des vues d'une copie", () => {
    const copie = montree(m), vue = copie.annotations!.scenes!["s1"]!;
    expect(vue.soleil).toBeUndefined();
    expect(triangles(vue.etat ? appliquerEtatScene(copie, vue.etat) : copie)).toBe(SANS_OMBRE);
  });
});

it.each(NOMMEES)("présentation publiée, ombre %s : lue sur les noms seuls", (_, m) => {
  const avant = publiee(m);
  const demarquer = (o: Uint8Array) => { const s = decomposerGlb(o); for (const n of (s.json as unknown as Scene).nodes) if (n.extras) delete n.extras.situe; return glbDeScene(s); };
  const scenes = { complete: demarquer(avant.scenes.complete), allegee: demarquer(avant.scenes.allegee) };
  const r = presentationSansPosition({ ...avant, scenes });
  if (!r.ok) throw Error(r.motif);
  for (const o of [r.scenes.complete, r.scenes.allegee]) expect(maillagesDe(o)).toBe(maillagesDe(publiee(D.nu).scenes.complete));
});

it("étude d'ombres accordée : le texte de Fadi et l'heure figée suivent l'ombre ; de la scène, le jour, l'heure et l'année seuls", () => {
  for (const [, m] of NOMMEES.slice(0, 4)) {
    const c = consultee(m, ["ombres"], true, true), lu = ombresDuLien(c);
    expect(Object.values(c.definitions).filter((d) => d.description && OMBRE_ECRITE.test(d.description))).toHaveLength(1);
    expect(lu?.etat === "pret" && lu.heures).toEqual([{ annee: 2027, jour: 172, heure: 9.5 }, { annee: 2027, jour: 172, heure: 14.25 }]);
    expect(c.annotations!.scenes!["s1"]!.soleil).toEqual({ jour: 172, heure: 9.5, annee: 2027 });
  }
});

it("diagramme solaire, avec son nom ou sans", () => {
  const p = poserDiagrammeSolaire(D.nu, diagrammeSolaire3D({ annee: 2026, latitude: 46, longitude: 6, nord: 0, centre: v3(0, 0, 0), rayon: 10, decalage: () => 60 } as never));
  const o = p.modele.racine.occurrences[p.occurrence]!, a = p.modele.annotations!, aretes = (m: Modele) => Object.values(m.definitions).reduce((n, d) => n + Object.keys(d.contenu.aretes).length, 0);
  const balise = { ...a.balises[o.balise!]!, nom: "Étude" };
  const renomme = { ...p.modele, annotations: { ...a, balises: { ...a.balises, [balise.id]: balise } }, definitions: { ...p.modele.definitions, [o.definition]: { ...p.modele.definitions[o.definition]!, nom: "Traits" } } };
  for (const m of [p.modele, renomme]) expect(aretes(montree(m))).toBe(aretes(D.nu));
});

it("un groupe plat rangé sous la balise des panneaux solaires reste", () => {
  const avant = new Set(Object.keys(D.nu.racine.faces)), m = ajouterRectangle(D.nu, v3(30, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, Object.keys(m.racine.faces).filter((f) => !avant.has(f)), { nom: "Champ" });
  for (const nom of ["Solaire", "solaire"]) {
    const b = modifierAnnotations(g.modele, (a, id) => { const k = id("b"); a.balises[k] = { id: k, nom, couleur: "#d97706", visible: true }; return k; });
    const range = baliserOccurrences(b.modele, [g.occurrence], b.extra).modele;
    expect(triangles(montree(range))).toBe(triangles(range));
  }
});

it("un objet du projet sous une balise de la même couleur reste : volume, composant, nom voisin", () => {
  const avant = new Set(Object.keys(D.nu.racine.faces));
  let m = ajouterRectangle(D.nu, v3(30, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  m = ajouterRectangle(m, v3(30, 0, 0), v3(2, 0, 0), v3(0, 0, 2)).modele;
  const g = grouper(m, Object.keys(m.racine.faces).filter((f) => !avant.has(f)), { nom: "Ombre de la treille" });
  const plat = ajouterRectangle(g.modele, v3(40, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const c = grouper(plat, Object.keys(plat.racine.faces).filter((f) => !avant.has(f)), { nom: "Panneau", genre: "composant" });
  const b = modifierAnnotations(c.modele, (a, id) => { const k = id("b"); a.balises[k] = { id: k, nom: "Toiture", couleur: "#d97706", visible: true }; return k; });
  const range = baliserOccurrences(b.modele, [g.occurrence, c.occurrence], b.extra).modele;
  expect(triangles(montree(range))).toBe(triangles(range));
});
