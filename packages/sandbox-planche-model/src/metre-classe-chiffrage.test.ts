import { expect, it } from "vitest";
import { affectationsMetreClasse, chiffrer, lignesChiffrables, type PrixChiffrage } from "./chiffrage.js";
import { coutVarianteChiffrage, csvChiffragePublication } from "./chiffrage-sorties.js";
import { ajouterRectangle, collerDepuisInstantane, contexte, copier, deplacer, deplacerVersContexte, echelle, eclater, effacerEntites, grouper, inverserFace, modeleVide, pousserTirer, rendreUnique, renommerOccurrence, transformer, type Modele } from "./geometrie-libre.js";
import { calculerMetreClasse, ecrireClassementMetre, type UniteMetreClasse } from "./metre-classe.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, lireModelePlanche } from "./delta.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";
import { construireImport, poserImport } from "./echanges-import.js";
import { inventorierOccurrencesMetrees, metre } from "./metres.js";

function temoin(unite: UniteMetreClasse = "m³") {
  function avecObjet(m: Modele, x: number, nom: string, hauteur?: number) {
    const face = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const id = Object.keys(face.racine.faces).find(f => !m.racine.faces[f])!;
    const objet = hauteur ? pousserTirer(face, id, hauteur).modele : face;
    return grouper(objet, Object.keys(objet.racine.faces), { nom, genre: "composant" });
  }
  const a = avecObjet(modeleVide(), 0, "Boîte", 2);
  let m = copier(a.modele, [a.occurrence], v3(5, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find(id => id !== a.occurrence)!;
  m = transformer(m, [b], echelle(v3(5, 0, 0), v3(2, 2, 2))).modele;
  const c = avecObjet(m, 10, "Volume inconnu");
  const nc = avecObjet(c.modele, 15, "Non classé");
  const classe = ecrireClassementMetre(nc.modele, { version: 1,
    categories: [{ id: "cat-7", lot: "Structure", codeOuvrage: "STD", libelle: "Coques", unite }],
    regles: [], affectations: [a.occurrence, b, c.occurrence].map(id => ({ chemin: [id], categorieId: "cat-7" })),
  })!;
  return { classe, a: a.occurrence, b, c: c.occurrence };
}
const prix: PrixChiffrage = { code: "STD", unite: "m³", prixUnitaire: "1.15", source: "Prix témoin" };

it("reprend le total exact du tableau sans compter le volume inconnu ni le non-classé", () => {
  const { classe, a, b, c } = temoin();
  const rapport = calculerMetreClasse(classe, { portee: "tout" });
  if (!rapport.ok) throw Error(rapport.motif);
  const ls = lignesChiffrables(classe, "metre-classe")!;
  expect(ls.map(l => l.grandeurs[0]?.quantite)).toEqual([rapport.lots[0]!.sousTotaux[0]!.quantite, null]);
  expect(ls[0]?.chemins).toEqual([[a], [b]]);
  expect(ls[1]?.chemins).toEqual([[c]]);
  expect(rapport.nonClasses.chemins).toHaveLength(1);
  expect(affectationsMetreClasse(ls, [ls[0]!.id])).toBeNull();
  expect(affectationsMetreClasse(ls, ["classe:99"])).toBeNull();
  const aff = affectationsMetreClasse(ls, ls.map(v => v.id))!;
  expect(aff).toEqual(ls.map(l => ({ id: l.id, code: "STD", lot: "Structure", unite: "m³", libellePartage: "Coques" })));
  const devis = chiffrer(ls, [prix], aff, null)!;
  expect(devis).toMatchObject({ evalues: 1, nombre: 2, total: "20.7" });
  expect(devis.postes[1]?.motif).toBe("quantite");
  expect(chiffrer(ls, [{ ...prix, unite: "m²" }], aff, null)?.postes[0]?.motif).toBe("unite");
  expect(chiffrer(ls, [{ ...prix, code: "AUTRE" }], aff, null)?.postes[0]?.motif).toBe("prix");
});

it("n'accepte l'alias u/pièce que pour le métré classé et conserve le code natif en comparaison", () => {
  const { classe } = temoin("u");
  const ls = lignesChiffrables(classe, "metre-classe")!;
  const aff = affectationsMetreClasse(ls, ls.map(v => v.id))!;
  const p = { ...prix, unite: "u" };
  expect(chiffrer(ls, [p], aff, null)?.total).toBe("3.45");
  expect(chiffrer(ls.map(l => ({ ...l, origine: "metres" })), [p], aff, null)?.postes[0]?.motif).toBe("unite");
  expect(coutVarianteChiffrage(ls, ls, [p], aff, null).montant).toBe("3.45");
  const cible = ls.map(l => ({ ...l, classement: { ...l.classement!, code: "AUTRE" } }));
  expect(coutVarianteChiffrage(ls, cible, [p], aff, null)).toEqual({ montant: null, motif: "couverture" });
});

function classerPourChiffrage(m: Modele, chemin: string[], unite: UniteMetreClasse) {
  return ecrireClassementMetre(m, {
    version: 1, categories: [{ id: "temoin", lot: "Bois", codeOuvrage: "Mur", libelle: "Dalle", unite }],
    regles: [], affectations: [{ chemin, categorieId: "temoin" }],
  })!;
}
function devisDuTemoin(modele: Modele, unite: UniteMetreClasse) {
  const lignes = lignesChiffrables(modele, "metre-classe")!;
  return chiffrer(lignes, [{ code: "Mur", unite, prixUnitaire: "10", source: "Témoin" }],
    affectationsMetreClasse(lignes, lignes.map(l => l.id))!, null)!;
}

it("exclut la surface sans preuve du mur 4 × 2,5 × 0,20 m, y compris les couches et les agrégats", () => {
  for (const couches of [undefined, [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }]]) {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]],
      { epaisseur: 0.2, hauteur: 2.5, reference: "axe", ...(couches ? { couches } : {}) });
    if (!r.ok) throw Error(r.erreur);
    const mur = r.modele.annotations!.murs![r.ids[0]!]!;
    const contexte = r.modele.definitions[r.modele.racine.occurrences[mur.occurrence]!.definition]!.contenu;
    const volume = devisDuTemoin(classerPourChiffrage(r.modele, [mur.occurrence], "m³"), "m³");
    expect(volume.evalues).toBe(1);
    expect(Number(volume.postes[0]?.quantite)).toBeCloseTo(2, 9);
    const parent = grouper(r.modele, [mur.occurrence], { nom: "Ouvrage" });
    const copie = copier(r.modele, [mur.occurrence], v3(8, 0, 0)).modele;
    const alias = Object.keys(copie.racine.occurrences).find(id => id !== mur.occurrence)!;
    const cas: [Modele, string[]][] = [
      [parent.modele, [parent.occurrence]],
      ...Object.keys(contexte.occurrences).map((id): [Modele, string[]] => [r.modele, [mur.occurrence, id]]),
    ];
    // Le mur entier et sa copie : une face, 4 × 2,5 m. Un groupe qui le contient ou une couche seule : toujours rien.
    for (const [m, id] of [[r.modele, mur.occurrence], [copie, alias]] as const)
      expect(Number(devisDuTemoin(classerPourChiffrage(m, [id], "m²"), "m²").postes[0]?.quantite)).toBeCloseTo(10, 9);
    for (const [m, chemin] of cas) {
      const classe = classerPourChiffrage(m, chemin, "m²");
      const rapport = calculerMetreClasse(classe, { portee: "tout" });
      if (!rapport.ok) throw Error(rapport.motif);
      expect(rapport.lots[0]?.lignes[0]?.objets[0]).toMatchObject({ quantite: null, motif: "surface-mur-non-qualifiee" });
      const calcul = devisDuTemoin(classe, "m²");
      expect(calcul).toMatchObject({ total: null, evalues: 0, nombre: 1 });
      expect(calcul.postes[0]).toMatchObject({ quantite: null, montant: null, motifsQuantite: ["surface-mur-non-qualifiee"] });
      expect(csvChiffragePublication({ id: "preuve", portee: "metre-classe", bordereau: "1",
        empreinteBordereau: "preuve", date: "2026-12-20", devise: "CHF", calcul })).toContain('"surface-mur-non-qualifiee"');
    }
  }
});

it("rétablit le volume après une inversion de face : 3 m³ au métré ordinaire, au métré classé et à l'estimatif, jamais 1", () => {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const p = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 3).modele;
  const g = grouper(p, Object.keys(p.racine.faces), { nom: "Boîte contrôlée" });
  const definition = g.modele.racine.occurrences[g.occurrence]!.definition;
  const avant = g.modele.definitions[definition]!.contenu;
  expect(devisDuTemoin(classerPourChiffrage(g.modele, [g.occurrence], "m³"), "m³").total).toBe("30");
  for (const id of Object.keys(avant.faces)) {
    const inv = inverserFace(g.modele, id, { dans: g.occurrence }).modele;
    expect(inv.definitions[definition]?.contenu.sommets).toEqual(avant.sommets);
    const classe = classerPourChiffrage(inv, [g.occurrence], "m³");
    const rapport = calculerMetreClasse(classe, { portee: "tout" });
    if (!rapport.ok) throw Error(rapport.motif);
    expect(rapport.lots[0]?.lignes[0]?.objets[0]?.quantite).toBeCloseTo(3, 9);
    expect(Number(devisDuTemoin(classe, "m³").total)).toBeCloseTo(30, 9);
    expect(metre(inv, { portee: "tout" }).total).toMatchObject({ volumesEvalues: 1, nombre: 1 });
    expect(metre(inv, { portee: "tout" }).total.volume).toBeCloseTo(3, 9);
    const l = lignesChiffrables(inv, "metres")![0]!;
    expect(Number(l.grandeurs.find(x => x.unite === "m³")!.quantite)).toBeCloseTo(3, 9);
  }
  // Toutes les paires de faces à l'envers, voisines ou opposées.
  const ids = Object.keys(avant.faces);
  for (const a of ids) for (const b of ids) if (a < b) {
    const deux = inverserFace(inverserFace(g.modele, a, { dans: g.occurrence }).modele, b, { dans: g.occurrence }).modele;
    expect(metre(deux, { portee: "tout" }).total.volume).toBeCloseTo(3, 9);
  }
});

it("aucune orientation possible (ruban fermé sur lui-même) : volume non évalué, avec son motif, dans l'estimatif aussi", () => {
  // Plan projectif à six sommets : chaque arête borde deux faces, et aucun côté ne se distingue de l'autre.
  const p = [v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), v3(1, 1, 2), v3(2, 1, 1)];
  const triangles = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 1], [1, 2, 4], [2, 3, 5], [3, 4, 1], [4, 5, 2], [5, 1, 3]];
  const contenu = construireImport([{ nom: "Ruban", positions: p.flatMap(q => [q.x, q.y, q.z]), triangles: triangles.flat() }], 1, "x").contenus;
  const m = poserImport(modeleVide(), contenu, 0, 1).modele, l = metre(m, { portee: "tout" }).lignes[0]!;
  expect(l).toMatchObject({ nombreFaces: 10, volume: null, motifVolume: "orientation-incoherente" });
  const [x] = lignesChiffrables(m, "metres")!, estimer = (unite: string) => chiffrer([x!], [], [{ id: x!.id, unite, code: null, lot: "GO" }], null)!.postes[0];
  expect(estimer("m³")).toMatchObject({ quantite: null, motif: "quantite", motifsQuantite: ["orientation-incoherente"] });
});

it.each([false, true])("F11.4-R2 : la provenance du mur survit à suppression, unicité et relecture (couches=%s)", couches => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    ...(couches ? { couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }] } : {}),
  });
  if (!r.ok) throw Error(r.erreur);
  const original = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const auMoins = copier(r.modele, [original], v3(8, 0, 0)).modele;
  const alias = Object.keys(auMoins.racine.occurrences).find(x => x !== original)!;
  const sansMarque = lireModelePlanche(JSON.parse(JSON.stringify({ ...auMoins,
    definitions: Object.fromEntries(Object.entries(auMoins.definitions).map(([id, { provenanceMetre: _ancien, ...d }]) => [id, d])),
  })))!;
  // Courant et ancien, avec un alias déjà posé avant mise à jour : ni le chemin ni le prix ne changent.
  for (const depart of [auMoins, sansMarque]) {
    const classe = classerPourChiffrage(depart, [alias], "m²");
    for (const operation of [
      (m: Modele) => effacerEntites(m, [original]).modele,
      (m: Modele) => rendreUnique(m, alias).modele,
      (m: Modele) => rendreUnique(m, original).modele,
      (m: Modele) => effacerEntites(rendreUnique(m, alias).modele, [original]).modele,
    ]) {
      const modifie = operation(classe);
      const revision = lireModelePlanche(JSON.parse(JSON.stringify(modifie)))!;
      expect(revision).not.toBeNull();
      const def = revision.definitions[revision.racine.occurrences[alias]!.definition]!;
      expect(def.provenanceMetre).toBe("mur");
      const delta = differencePlanche(classe, revision)!;
      const rejoue = appliquerDeltaPlanche(classe, JSON.parse(JSON.stringify(delta)));
      // Le contrat JSON ne distingue pas 0 et -0 ; relire aussi le modèle obtenu par le delta.
      expect(lireModelePlanche(JSON.parse(JSON.stringify(rejoue)))).toEqual(revision);
      const chiffrage = devisDuTemoin(revision, "m²");
      expect(chiffrage).toMatchObject({ evalues: 0, total: null, postes: [
        { quantite: null, montant: null, motifsQuantite: ["surface-mur-non-qualifiee"] },
      ] });
    }
  }
});

function deuxCoques(ha: number, hb: number, inverser: "aucune" | "seconde" | "deux", imbriquees = false) {
  function cube(m: Modele, origine: ReturnType<typeof v3>, cote: number, haut: number) {
    const r = ajouterRectangle(m, origine, v3(cote, 0, 0), v3(0, cote, 0)).modele;
    const id = Object.keys(r.racine.faces).find(f => !m.racine.faces[f])!;
    const resultat = pousserTirer(r, id, haut).modele;
    return { modele: resultat, faces: Object.keys(resultat.racine.faces).filter(f => !m.racine.faces[f]) };
  }
  const a = cube(modeleVide(), v3(0, 0, 0), 1, ha);
  const b = cube(a.modele, imbriquees ? v3(.25, .25, .25) : v3(4, 0, 0), imbriquees ? .5 : 1, hb);
  expect(a.faces).toHaveLength(6);
  expect(b.faces).toHaveLength(6);
  let modele = b.modele;
  for (const f of inverser === "deux" ? [...a.faces, ...b.faces] : inverser === "seconde" ? b.faces : []) {
    modele = inverserFace(modele, f).modele;
  }
  const groupe = grouper(modele, [...a.faces, ...b.faces], { nom: "Deux coques d'un même contexte" });
  return classerPourChiffrage(groupe.modele, [groupe.occurrence], "m³");
}

it("F11.4-R2 : aucune annulation de coques, même avec volumes inégaux et une coque à l'envers", () => {
  for (const [a, b] of [[3, 3], [1, 2]] as const) {
    for (const positif of ["aucune", "seconde", "deux"] as const) {
      const r = devisDuTemoin(deuxCoques(a, b, positif), "m³");
      expect(r.evalues).toBe(1);
      expect(Number(r.total)).toBeCloseTo(10 * (a + b), 9);
    }
    const opposees = lireModelePlanche(JSON.parse(JSON.stringify(deuxCoques(a, b, "seconde"))))!;
    expect(metre(opposees, { portee: "tout" }).total.volume).toBeCloseTo(a + b, 9);
  }
});

it("F11.4-R2 : ne tranche pas entre inclusion, cavité ou superposition non attestée", () => {
  for (const sens of ["seconde", "deux"] as const)
    expect(metre(deuxCoques(3, .5, sens, true), { portee: "tout" }).lignes[0]).toMatchObject({ volume: null, motifVolume: "relation-coques-non-qualifiee" });
  const contexte = deuxCoques(3, .5, "aucune", true);
  expect(devisDuTemoin(contexte, "m³")).toMatchObject({ evalues: 0, total: null, postes: [
    { quantite: null, montant: null, motifsQuantite: ["relation-coques-non-qualifiee"] },
  ] });
});

function murDeuxCouchesR3() {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], {
    epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }],
  });
  if (!r.ok) throw Error(r.erreur);
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const couche = Object.values(contexte(r.modele, mur).occurrences)[0]!;
  return { modele: r.modele, mur, couche };
}

function ancienR3(m: Modele): Modele {
  const lu = lireModelePlanche(JSON.parse(JSON.stringify({ ...m, definitions: Object.fromEntries(
    Object.entries(m.definitions).map(([id, { provenanceMetre: _marque, ...d }]) => [id, d]),
  ) })));
  if (!lu) throw Error("Dessin historique illisible");
  return lu;
}

it.each(["eclatee", "racine"] as const)("F11.4-R3 : la couche historique %s est écartée en lecture et le plateau indépendant est préservé", variante => {
  const { modele, mur, couche } = murDeuxCouchesR3();
  const avecPlateau = ajouterRectangle(modele, v3(15, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const plateau = grouper(avecPlateau, Object.keys(avecPlateau.racine.faces), { nom: "Plateau" });
  // Le plateau est une occurrence partageant sa définition avec un objet placé dans le mur.
  const alias = copier(plateau.modele, [plateau.occurrence], v3(0, 2, 0));
  const copiePlateau = alias.rapport.crees.find(id => alias.modele.racine.occurrences[id])!;
  const dansMur = deplacerVersContexte(alias.modele, [copiePlateau], mur).modele;
  let depart: Modele;
  if (variante === "eclatee") {
    const copie = copier(dansMur, [mur], v3(8, 0, 0));
    const copieMur = copie.rapport.crees.find(id => copie.modele.racine.occurrences[id])!;
    depart = eclater(copie.modele, copieMur).modele;
  } else {
    const copie = copier(dansMur, [couche.id], v3(8, 0, 0), { copies: 1 }, { dans: mur });
    const copieCouche = copie.rapport.crees.find(id => contexte(copie.modele, mur).occurrences[id])!;
    depart = deplacerVersContexte(copie.modele, [copieCouche], undefined, { dans: mur }).modele;
  }
  const natif = depart;
  depart = ancienR3(depart);
  const id = Object.values(depart.racine.occurrences).find(o => o.definition === couche.definition)!.id;
  const classeCouche = classerPourChiffrage(depart, [id], "m²");
  const classePlateau = classerPourChiffrage(depart, [plateau.occurrence], "m²");
  const empreinte = empreintePlanche(classeCouche);
  for (const renommer of [false, true]) {
    const modeleLu = renommer ? renommerOccurrence(classeCouche, mur, "Mur repéré").modele : classeCouche;
    const plateauLu = renommer ? renommerOccurrence(classePlateau, mur, "Mur repéré").modele : classePlateau;
    expect(devisDuTemoin(modeleLu, "m²").postes[0]).toMatchObject({
      quantite: null, montant: null, motifsQuantite: ["surface-mur-non-qualifiee"],
    });
    expect(devisDuTemoin(plateauLu, "m²").postes[0]).toMatchObject({
      quantite: null, montant: null, motifsQuantite: ["provenance-non-prouvee"],
    });
    const inverse = renommer ? renommerOccurrence(natif, mur, "Mur repéré").modele : natif;
    expect(devisDuTemoin(classerPourChiffrage(inverse, [plateau.occurrence], "m²"), "m²").postes[0])
      .toMatchObject({ quantite: "1", montant: "10" });
  }
  expect(empreintePlanche(classeCouche)).toBe(empreinte);
});

it.each([true, false])("F11.4-R3 : couper, pousser/tirer et renommer puis coller sans retour arrière (historique=%s)", historique => {
  const { modele, mur, couche } = murDeuxCouchesR3();
  const avecPlateau = ajouterRectangle(modele, v3(15, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const plateau = grouper(avecPlateau, Object.keys(avecPlateau.racine.faces), { nom: "Plateau" });
  const source = historique ? ancienR3(plateau.modele) : plateau.modele;
  const coupe = effacerEntites(source, [plateau.occurrence]).modele;
  const avant = contexte(coupe, couche.id);
  const toit = Object.values(avant.faces).find(f => f.normale.z > 0.9 && f.exterieur.every(s => avant.sommets[s]!.position.z > 2.49))!;
  const pousse = pousserTirer(coupe, toit.id, 0.20, { dans: couche.id }).modele;
  expect(contexte(pousse, couche.id).sommets).not.toEqual(avant.sommets);
  const courant = renommerOccurrence(pousse, mur, "Mur modifié").modele;
  const r = collerDepuisInstantane(courant, source, [plateau.occurrence], v3(1, 0, 0));
  const ajout = r.rapport.crees.find(id => r.modele.racine.occurrences[id])!;
  expect(ajout).toBeTruthy();
  expect(r.selection).toEqual([ajout]);
  expect(r.modele.racine.occurrences[mur]).toBe(courant.racine.occurrences[mur]);
  expect(contexte(r.modele, couche.id).sommets).toEqual(contexte(courant, couche.id).sommets);
  for (const [id, d] of Object.entries(courant.definitions)) expect(r.modele.definitions[id]).toBe(d);
  expect(contexte(r.modele, ajout).faces).toEqual(contexte(source, plateau.occurrence).faces);
  const delta = differencePlanche(courant, r.modele)!;
  expect(Object.keys(delta.definitions ?? {}).some(d => courant.definitions[d])).toBe(false);
  expect(empreintePlanche(appliquerDeltaPlanche(courant, delta))).toEqual(empreintePlanche(r.modele));
});

it("F11.4-R3 : collage de faces dans un groupe édité, conflit sans mutation", () => {
  const depart = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const g = grouper(depart, Object.keys(depart.racine.faces));
  const original = ajouterRectangle(g.modele, v3(5, 0, 0), v3(1, 0, 0), v3(0, 1, 0), { dans: g.occurrence }).modele;
  const options = { dans: g.occurrence };
  const liste = Object.values(contexte(original, g.occurrence).faces);
  expect(liste).toHaveLength(2);
  const coupe = effacerEntites(original, [liste[0]!.id], options).modele;
  const courant = pousserTirer(coupe, liste[1]!.id, 0.20, options).modele;
  const avant = contexte(courant, g.occurrence);
  const collage = collerDepuisInstantane(courant, original, [liste[0]!.id], v3(2, 0, 0), options);
  expect(collage.selection.length).toBeGreaterThan(0);
  for (const [id, sommet] of Object.entries(avant.sommets)) expect(contexte(collage.modele, g.occurrence).sommets[id]).toEqual(sommet);
  const conflit = collerDepuisInstantane(courant, original, [liste[0]!.id], v3(5.5, 0, 0), options);
  expect(conflit.modele).toBe(courant);
  expect(conflit.selection).toEqual([]);
});

it.each([1, 2, 4, 8, 12, 16, 24])("F11.4-R4 : la couche éclatée garde sa provenance si le mur historique est imbriqué (profondeur %s)", profondeur => {
  const { modele, mur, couche } = murDeuxCouchesR3();
  const avecPlateau = ajouterRectangle(modele, v3(15, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const plateau = grouper(avecPlateau, Object.keys(avecPlateau.racine.faces), { nom: "Plateau indépendant" });
  const copiePlateau = copier(plateau.modele, [plateau.occurrence], v3(0, 2, 0));
  const idPlateauDansMur = copiePlateau.rapport.crees.find(id => copiePlateau.modele.racine.occurrences[id])!;
  const nom = modele.definitions[couche.definition]!.nom;
  let courant = renommerOccurrence(copiePlateau.modele, idPlateauDansMur, nom).modele;
  let enfant = idPlateauDansMur;
  const niveaux = profondeur === 2 ? 1 : profondeur >= 8 ? 3 : 0;
  for (let i = 0; i < niveaux; i++) {
    const g = grouper(courant, [enfant], { nom });
    courant = g.modele;
    enfant = g.occurrence;
  }
  const avecTemoinInverse = deplacerVersContexte(courant, [enfant], mur).modele;
  const copieMur = copier(avecTemoinInverse, [mur], v3(8, 0, 0));
  const idCopieMur = copieMur.rapport.crees.find(id => copieMur.modele.racine.occurrences[id])!;
  const eclate = eclater(copieMur.modele, idCopieMur).modele;
  const alias = Object.values(eclate.racine.occurrences).find(o => o.definition === couche.definition)!.id;
  let groupe = grouper(eclate, [mur], { nom: "Sous-groupe" });
  const parentMur = groupe.occurrence;
  for (let i = 1; i < profondeur; i++) groupe = grouper(groupe.modele, [groupe.occurrence], { nom: "Emboîtement " + i });
  const ancien = ancienR3(groupe.modele);
  expect(ancien.racine.occurrences[mur]).toBeUndefined();
  const occurrence = contexte(ancien, parentMur).occurrences[mur]!;
  const provenance = ancien.definitions[occurrence.definition]!;
  expect(Object.values(ancien.annotations?.murs ?? {}).some(a => a.occurrence === mur)).toBe(true);
  expect(Object.values(provenance.contenu.occurrences).some(o => o.definition === couche.definition)).toBe(true);
  expect(ancien.definitions[couche.definition]?.provenanceMetre).toBeUndefined();

  const classe = classerPourChiffrage(ancien, [alias], "m²");
  const empreinte = empreintePlanche(classe);
  const renomme = renommerOccurrence(ancien, mur, "Mur historique", { dans: parentMur }).modele;
  const delta = differencePlanche(ancien, renomme)!;
  const reprise = lireModelePlanche(JSON.parse(JSON.stringify(appliquerDeltaPlanche(ancien, delta))))!;
  expect(empreintePlanche(reprise)).toBe(empreintePlanche(renomme));
  const retire = effacerEntites(reprise, [groupe.occurrence]).modele;
  for (const m of [ancien, renomme, reprise, retire]) {
    const coucheClassee = classerPourChiffrage(m, [alias], "m²");
    const avantCalcul = empreintePlanche(coucheClassee);
    const calcul = devisDuTemoin(coucheClassee, "m²");
    expect(empreintePlanche(coucheClassee)).toBe(avantCalcul);
    expect(calcul.postes[0]).toMatchObject({
      quantite: null, montant: null, motifsQuantite: ["surface-mur-non-qualifiee"],
    });
    expect(csvChiffragePublication({ id: "preuve", portee: "metre-classe", bordereau: "1",
      empreinteBordereau: "preuve", date: "2026-12-20", devise: "CHF", calcul })).toContain('"surface-mur-non-qualifiee"');
    expect(devisDuTemoin(classerPourChiffrage(m, [plateau.occurrence], "m²"), "m²").postes[0])
      .toMatchObject({ quantite: null, montant: null, motifsQuantite: ["provenance-non-prouvee"] });
    expect(devisDuTemoin(classerPourChiffrage(groupe.modele, [plateau.occurrence], "m²"), "m²").postes[0])
      .toMatchObject({ quantite: "1", montant: "10" });
  }
  expect(empreintePlanche(classe)).toBe(empreinte);
});

// Le genre « mur » d'une copie suppose un mur posé encore présent qui partage sa définition (parent entier attesté) ;
// après effacement de l'original, la copie reste sans genre déduit (« non évalué », revues Codex C #835).
it.each([false, true])("F11.4 : une copie d'un mur natif garde le genre « mur » tant que l'original existe (couches=%s)", couches => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    ...(couches ? { couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }] } : {}),
  });
  if (!r.ok) throw Error(r.erreur);
  const original = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const avecCopie = copier(r.modele, [original], v3(8, 0, 0)).modele;
  const copie = Object.keys(avecCopie.racine.occurrences).find(x => x !== original)!;
  const murs = (m: Modele) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
    if (!inv.ok) throw Error("inventaire");
    return inv.objets.filter(o => o.genreMetier === "mur").map(o => o.chemin.join("/")).sort();
  };
  expect(murs(avecCopie)).toEqual([original, copie].sort());
  expect(murs(effacerEntites(avecCopie, [original]).modele)).toEqual([]);
});

it("F11.4 : les couches d'un mur éclaté ne deviennent pas des murs, copie éclatée comprise (revue Codex C #835)", () => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }],
  });
  if (!r.ok) throw Error(r.erreur);
  const original = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const murs = (m: Modele) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
    if (!inv.ok) throw Error("inventaire");
    return inv.objets.filter(o => o.genreMetier === "mur").map(o => o.chemin.join("/")).sort();
  };
  expect(murs(eclater(r.modele, original).modele)).toEqual([]);
  const avecCopie = copier(r.modele, [original], v3(8, 0, 0)).modele;
  const copie = Object.keys(avecCopie.racine.occurrences).find(x => x !== original)!;
  expect(murs(eclater(avecCopie, copie).modele)).toEqual([original]);
});

it("F11.4 : une couche détachée rangée dans une autre couche n'est pas un mur entier (revue Codex C #835, cas 3)", () => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }],
  });
  if (!r.ok) throw Error(r.erreur);
  const original = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const avecCopie = copier(r.modele, [original], v3(8, 0, 0)).modele;
  const copie = Object.keys(avecCopie.racine.occurrences).find(x => x !== original)!;
  const e1 = eclater(avecCopie, copie).modele;
  const couchesCopie = Object.keys(e1.racine.occurrences).filter(x => x !== original);
  const e2 = eclater(e1, original).modele;
  const couchesOriginal = Object.keys(e2.racine.occurrences).filter(x => !couchesCopie.includes(x));
  const gardee = couchesCopie[0]!, rangee = couchesOriginal[1]!;
  const reste = effacerEntites(e2, Object.keys(e2.racine.occurrences).filter(x => x !== gardee && x !== rangee)).modele;
  const murs = (m: Modele) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
    if (!inv.ok) throw Error("inventaire");
    return inv.objets.filter(o => o.genreMetier === "mur").map(o => o.chemin.join("/"));
  };
  expect(murs(reste)).toEqual([]);
  expect(murs(deplacerVersContexte(reste, [rangee], gardee).modele)).toEqual([]);
});

it("F11.4 : la copie d'un mur dont l'original est rangé dans un groupe garde le genre « mur » (revue Codex C #835, cas 4)", () => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw Error(r.erreur);
  const original = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const avecCopie = copier(r.modele, [original], v3(8, 0, 0)).modele;
  const copie = Object.keys(avecCopie.racine.occurrences).find(x => x !== original)!;
  const groupe = grouper(avecCopie, [original], { nom: "Ouvrage" }).modele;
  const inv = inventorierOccurrencesMetrees(groupe, { portee: "tout" });
  if (!inv.ok) throw Error("inventaire");
  const murs = inv.objets.filter(o => o.genreMetier === "mur");
  expect(murs).toHaveLength(2);
  expect(murs.map(o => o.chemin.at(-1)).sort()).toEqual([original, copie].sort());
});

it.each([false, true])("F11.4 : une copie entière rangée sous une couche détachée garde le genre « mur » (revue Codex C #835, témoin combiné, couches=%s)", couches => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    ...(couches ? { couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }] } : {}),
  });
  if (!r.ok) throw Error(r.erreur);
  const a = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const avecB = copier(r.modele, [a], v3(8, 0, 0)).modele;
  const b = Object.keys(avecB.racine.occurrences).find(x => x !== a)!;
  const autre = poserMurs(avecB, [[v3(0, 8, 0), v3(4, 8, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe",
    couches: [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }],
  });
  if (!autre.ok) throw Error(autre.erreur);
  const occAutre = autre.modele.annotations!.murs![autre.ids[0]!]!.occurrence;
  const avant = new Set(Object.keys(autre.modele.racine.occurrences));
  const e = eclater(autre.modele, occAutre).modele;
  const [g, d] = Object.keys(e.racine.occurrences).filter(x => !avant.has(x));
  const base = effacerEntites(e, [d!]).modele;
  const murs = (m: Modele) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
    if (!inv.ok) throw Error("inventaire");
    return inv.objets.filter(o => o.genreMetier === "mur").map(o => o.chemin.at(-1)).sort();
  };
  expect(murs(base)).toEqual([a, b].sort());
  expect(murs(deplacerVersContexte(base, [b], g!).modele)).toEqual([a, b].sort());
});

it.each(["unique", "décalée"] as const)("F11.4-R5 : couche %s et plateau historique homonyme sans preuve", variante => {
  const { modele, mur, couche } = murDeuxCouchesR3();
  const face = ajouterRectangle(modele, v3(15, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const plateau = grouper(face, Object.keys(face.racine.faces), { nom: modele.definitions[couche.definition]!.nom });
  let depart = plateau.modele;
  if (variante === "décalée") {
    const alias = copier(depart, [plateau.occurrence], v3(0, 2, 0));
    const autre = alias.rapport.crees.find(id => alias.modele.racine.occurrences[id])!;
    const lie = deplacerVersContexte(alias.modele, [autre], mur).modele;
    depart = deplacer(lie, [couche.id], v3(1, 0, 0), { dans: mur }).modele;
  }
  const cp = copier(depart, [mur], v3(8, 0, 0));
  const eclate = eclater(cp.modele, cp.rapport.crees.find(id => cp.modele.racine.occurrences[id])!).modele;
  const extraite = Object.values(eclate.racine.occurrences).find(o => o.definition === couche.definition)!.id;
  const natif = variante === "unique" ? rendreUnique(eclate, extraite).modele : eclate;
  expect(devisDuTemoin(classerPourChiffrage(natif, [plateau.occurrence], "m²"), "m²").postes[0])
    .toMatchObject({ quantite: "1", montant: "10" });
  const ancien = ancienR3(natif);
  for (const id of [extraite, plateau.occurrence]) {
    const classe = classerPourChiffrage(ancien, [id], "m²");
    const renomme = renommerOccurrence(classe, id, "Même nom").modele;
    const rejoue = appliquerDeltaPlanche(classe, differencePlanche(classe, renomme)!);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(rejoue)))!;
    for (const m of [classe, relu]) {
      const avant = JSON.stringify(m);
      const calcul = devisDuTemoin(m, "m²");
      expect(calcul).toMatchObject({ evalues: 0, total: null, postes: [
        { quantite: null, montant: null, motifsQuantite: [id === extraite ? "definition-absente" : "provenance-non-prouvee"] },
      ] });
      expect(csvChiffragePublication({ id: "preuve", portee: "metre-classe", bordereau: "1",
        empreinteBordereau: "preuve", date: "2026-12-20", devise: "CHF", calcul })).toContain(id === extraite ? '"definition-absente"' : '"provenance-non-prouvee"');
      expect(JSON.stringify(m)).toBe(avant);
    }
  }
});

it("F11.4-R5 : le bilan ne chiffre que le plateau natif dans une catégorie mixte", () => {
  function plateau(m: Modele, x: number) {
    const face = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    return grouper(face, Object.keys(face.racine.faces), { nom: "Plateau" });
  }
  const historique = plateau(modeleVide(), 0);
  const ancien = ancienR3(historique.modele);
  const natif = plateau(ancien, 3);
  const classe = classerPourChiffrage(natif.modele, [natif.occurrence], "m²");
  const d = classe.annotations!.classementMetre!;
  const mixte = ecrireClassementMetre(classe, { ...d, affectations: [
    ...d.affectations, { chemin: [historique.occurrence], categorieId: "temoin" },
  ] })!;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(mixte)))!;
  const bilan = calculerMetreClasse(relu, { portee: "tout" });
  if (!bilan.ok) throw Error(bilan.motif);
  expect(bilan.lots[0]!.sousTotaux).toEqual([{ unite: "m²", quantite: "1", objets: 2, evalues: 1 }]);
  expect(devisDuTemoin(relu, "m²")).toMatchObject({ total: "10", evalues: 1, postes: [
    { quantite: "1", montant: "10" },
    { quantite: null, montant: null, motifsQuantite: ["provenance-non-prouvee"] },
  ] });
  const enveloppe = grouper(natif.modele, [historique.occurrence]);
  expect(devisDuTemoin(classerPourChiffrage(enveloppe.modele, [enveloppe.occurrence], "m²"), "m²").postes[0])
    .toMatchObject({ quantite: null, montant: null, motifsQuantite: ["provenance-non-prouvee"] });
});
