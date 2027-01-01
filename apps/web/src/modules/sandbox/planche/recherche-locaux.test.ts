import { beforeAll, describe, expect, it } from "vitest";
import { activerVariante, ajouterNiveau, comparerVariantes, creerLocauxTrouves, creerVariante, entitesCachees, guidIfc, importerIfcAvecLocaux, lireModelePlanche, locauxTries, mesurerLocal, modeleVide, mursDuModele, poserMurs, rattacherAuNiveau, rattacherOccurrencesNiveau, rechercherLocaux, retenirVariante, suivreVariante, supprimerVariante, type AdaptateurPlans, type Modele } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { annuler, enregistrer, historiqueInitial } from "./historique";

let plans: AdaptateurPlans;
beforeAll(async () => {
  const a = await chargerBooleens();
  if (!a.plans) throw new Error("Calcul plan indisponible");
  plans = a.plans;
});
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const trace = (z: number, ...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y, z }));
function poser(m: Modele, niveau: string, traces: ReturnType<typeof trace>[]): Modele {
  const r = ok(poserMurs(m, traces, { epaisseur: 0.1, hauteur: 2.8, reference: "axe" }));
  const relie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), niveau);
  if ("erreur" in relie) throw new Error(relie.erreur);
  return relie.modele;
}
function temoin(ilot = false) {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
  let m = poser(b.modele, a.id, [
    trace(0, [0, 0], [8, 0], [8, 4], [0, 4], [0, 0]),
    trace(0, [4, 0], [4, 4]),
    trace(0, [11.08, 0], [15, 0], [15, 4], [11, 4], [11, 0]),
  ]);
  m = poser(m, b.id, [trace(3, [11, 0], [15, 0], [15, 4], [11, 4], [11, 0])]);
  if (ilot) m = poser(m, a.id, [trace(0, [1, 1], [2, 1])]);
  return { m, rdc: a.id, haut: b.id };
}
/** Un local « R12 » de 8 m² au niveau +3,00. */
const ifcLocal = `ISO-10303-21;
HEADER; FILE_SCHEMA(('IFC4')); ENDSEC;
DATA;
#1=IFCPROJECT('${guidIfc("p")}',$,'P',$,$,$,$,(#40),#2);
#2=IFCUNITASSIGNMENT((#3,#4));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#5=IFCBUILDINGSTOREY('${guidIfc("e")}',$,'N',$,$,#6,$,$,.ELEMENT.,3.);
#28=IFCSITE('${guidIfc("site-test")}',$,'Site',$,$,#29,$,$,.ELEMENT.,$,$,$,$,$);
#29=IFCLOCALPLACEMENT($,#10);
#30=IFCBUILDING('${guidIfc("bat-test")}',$,'B',$,$,#31,$,$,.ELEMENT.,$,$,$);
#31=IFCLOCALPLACEMENT(#29,#10);
#32=IFCRELAGGREGATES('${guidIfc("ps")}',$,$,$,#1,(#28));
#33=IFCRELAGGREGATES('${guidIfc("sb")}',$,$,$,#28,(#30));
#34=IFCRELAGGREGATES('${guidIfc("be")}',$,$,$,#30,(#5));
#6=IFCLOCALPLACEMENT(#31,#7);
#7=IFCAXIS2PLACEMENT3D(#8,$,$);
#8=IFCCARTESIANPOINT((0.,0.,3.));
#9=IFCLOCALPLACEMENT(#6,#10);
#10=IFCAXIS2PLACEMENT3D(#11,$,$);
#11=IFCCARTESIANPOINT((0.,0.,0.));
#12=IFCSPACE('${guidIfc("espace")}',$,'A',$,$,#9,#13,'Salle',.ELEMENT.,.SPACE.,$);
#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#14));
#14=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#15));
#15=IFCPOLYLINE((#16,#17,#18,#19,#16));
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCCARTESIANPOINT((2.,0.));
#18=IFCCARTESIANPOINT((2.,4.));
#19=IFCCARTESIANPOINT((0.,4.));
#20=IFCRELAGGREGATES('${guidIfc("a")}',$,$,$,#5,(#12));
#21=IFCPROPERTYSET('${guidIfc("ref")}',$,'Pset_SpaceCommon',$,(#22));
#22=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('R12'),$);
#23=IFCRELDEFINESBYPROPERTIES('${guidIfc("num")}',$,$,$,(#12),#21);
#24=IFCELEMENTQUANTITY('${guidIfc("q")}',$,'Qto_SpaceBaseQuantities',$,$,(#25,#26));
#25=IFCQUANTITYLENGTH('Height',$,$,2.75,$);
#26=IFCQUANTITYAREA('NetFloorArea',$,$,7.9,$);
#27=IFCRELDEFINESBYPROPERTIES('${guidIfc("mes")}',$,$,$,(#12),#24);
#40=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#10,$);
ENDSEC;
END-ISO-10303-21;`;

describe("F11.5 : recherche et création natives dans les locaux", () => {
  it("détecte deux pièces aux nus, localise la brèche d'un seul tracé et ignore l’étage superposé", () => {
    const { m, rdc, haut } = temoin();
    const avant = JSON.stringify(m);
    const r = ok(rechercherLocaux(m, rdc, plans)).recherche;
    expect(r.candidats.map((p) => Math.round(p.surface * 100))).toEqual([1521, 1521]);
    expect(r.ouvertures).toEqual([[11.08, 0], [11, 0]]);
    expect(ok(rechercherLocaux(m, haut, plans)).recherche.candidats).toHaveLength(1);
    expect(JSON.stringify(m)).toBe(avant);
  });

  it("compte un local importé d'un IFC comme déjà créé, au même titre qu'un local dessiné", () => {
    const r = importerIfcAvecLocaux(modeleVide(), new TextEncoder().encode(ifcLocal), { niveaux: true, trame: false, georef: false }, "a.ifc");
    const niveau = Object.keys(r.modele.annotations!.niveaux!)[0]!;
    const murs = [trace(3, [-0.05, -0.05], [2.05, -0.05], [2.05, 4.05], [-0.05, 4.05], [-0.05, -0.05]), trace(3, [2.05, 0], [6, 0], [6, 4], [2.05, 4])];
    const m = poser(r.modele, niveau, murs);
    expect(locauxTries(m).map((l) => [l.numero, mesurerLocal(m, l).surface])).toEqual([["R12", 8]]);
    // Seule la pièce voisine, sans local, est proposée.
    expect(ok(rechercherLocaux(m, niveau, plans)).recherche.candidats.map((c) => Math.min(...c.exterieur.map((p) => p[0])) > 2)).toEqual([true]);
  });

  it("crée la pièce cochée avec un trou en un pas, sans masquer l'autre ni proposer de doublon", () => {
    const { m, rdc } = temoin(true);
    const r = ok(rechercherLocaux(m, rdc, plans)).recherche;
    expect(r.candidats[0]?.trous).toHaveLength(1);
    const avant = JSON.stringify(m);
    const apres = ok(creerLocauxTrouves(m, r, new Set(["1"]), (n) => `Local ${n}`));
    expect(apres.locaux).toHaveLength(1);
    const local = apres.modele.annotations!.locaux![apres.locaux[0]!]!;
    expect(local).toMatchObject({ numero: "1", nom: "Local 1" });
    expect(local.usage).toBeUndefined();
    expect(apres.modele.racine.faces[local.face]?.trous).toHaveLength(1);
    expect(mesurerLocal(apres.modele, local).surface).toBeCloseTo(15.11, 5);
    expect(lireModelePlanche(apres.modele)).not.toBeNull();
    expect(ok(rechercherLocaux(apres.modele, rdc, plans)).recherche.candidats).toHaveLength(1);
    expect(JSON.stringify(m)).toBe(avant);
    const hist = enregistrer(historiqueInitial(m), apres.modele, "Créer les locaux sélectionnés");
    expect(hist.passe).toHaveLength(1);
    expect(annuler(hist)?.present.modele).toBe(m);
  });

  it("n’unit pas deux murs en L rattachés au même niveau si leur pied est à Z 0 et Z 3", () => {
    const { modele, id: rdc } = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
    const faire = (haut: number) => {
      const r = ok(poserMurs(modele, [
        trace(0, [0, 0], [5, 0], [5, 4]),
        trace(haut, [5, 4], [0, 4], [0, 0]),
      ], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
      return rattacherOccurrencesNiveau(r.modele, mursDuModele(r.modele).map(w => w.occurrence), rdc).modele;
    };
    // Témoin positif : exactement les mêmes emprises coplanaires forment bien la pièce de 18,24 m².
    const coplanaire = ok(rechercherLocaux(faire(0), rdc, plans)).recherche;
    expect(coplanaire.candidats).toHaveLength(1);
    expect(coplanaire.candidats[0]?.surface).toBeCloseTo(18.24, 5);

    const croise = faire(3);
    const avant = JSON.stringify(croise);
    expect(mursDuModele(croise).map(w => w.axe[0]?.z)).toEqual([0, 3]);
    const etat = ok(rechercherLocaux(croise, rdc, plans)).recherche;
    expect(etat.murs).toHaveLength(1);
    expect([coplanaire.autreHauteur, etat.autreHauteur]).toEqual([0, 1]);
    expect(etat.ouvertures).toEqual([[0, 0], [5, 4]]);
    expect(etat.candidats).toEqual([]);
    expect(creerLocauxTrouves(croise, etat, new Set(["1"]), String)).toEqual({ ok: false, motif: "selection" });
    expect(JSON.stringify(croise)).toBe(avant);
  });

  it("ne ferme pas une pièce de la variante vue avec un mur propre à une autre variante", () => {
    const { modele, id: rdc } = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
    const base = poser(modele, rdc, [trace(0, [0, 0], [5, 0], [5, 4], [0, 4])]);
    const a = ok(creerVariante(base, "A")).modele;
    // Le quatrième mur est tracé dans la variante A : il n'existe ni dans la Base, ni dans B.
    const avecA = suivreVariante(a, poser(a, rdc, [trace(0, [0, 4], [0, 0])]));
    const vuA = ok(rechercherLocaux(avecA, rdc, plans)).recherche;
    expect(vuA.candidats).toHaveLength(1);
    expect(vuA.ouvertures).toEqual([]);

    const vueBase = ok(activerVariante(avecA, null)).modele;
    const avant = JSON.stringify(vueBase);
    const r = ok(rechercherLocaux(vueBase, rdc, plans)).recherche;
    expect(r.candidats).toEqual([]);
    expect(r.ouvertures).toEqual([[0, 0], [0, 4]]);
    expect(JSON.stringify(vueBase)).toBe(avant);

    const vueB = ok(creerVariante(vueBase, "B")).modele;
    expect(ok(rechercherLocaux(vueB, rdc, plans)).recherche.candidats).toEqual([]);
  });

  it("ne compte pas un mur de la Base masqué par la variante vue", () => {
    const { m, rdc } = temoin();
    const cloison = mursDuModele(m).find((w) => w.axe[0]!.x === 4)!;
    const a = ok(creerVariante(m, "A")).modele;
    const v = Object.values(a.annotations!.variantes!)[0]!;
    const masque: Modele = { ...a, annotations: { ...a.annotations!, variantes: { [v.id]: { ...v, masques: [...v.masques, cloison.occurrence] } } } };
    // Sans la cloison, une seule grande pièce ; dans la Base, toujours deux.
    const r = ok(rechercherLocaux(masque, rdc, plans)).recherche;
    expect(r.candidats.map((p) => Math.round(p.surface * 100))).toEqual([3081]);
    expect(ok(rechercherLocaux(ok(activerVariante(masque, null)).modele, rdc, plans)).recherche.candidats).toHaveLength(2);
  });

  it("un local d'une autre variante n'empêche pas de trouver la pièce de la variante vue", () => {
    const { m, rdc } = temoin();
    const a = ok(creerVariante(m, "A")).modele;
    const trouve = ok(rechercherLocaux(a, rdc, plans)).recherche;
    const cree = suivreVariante(a, ok(creerLocauxTrouves(a, trouve, new Set(["1", "2"]), String)).modele);
    expect(ok(rechercherLocaux(cree, rdc, plans)).recherche.candidats).toEqual([]);
    const vueBase = ok(activerVariante(cree, null)).modele;
    const r = ok(rechercherLocaux(vueBase, rdc, plans)).recherche;
    expect(r.candidats).toHaveLength(2);
    // Créer la pièce dans la Base : son propre local, celui de la variante A ne change pas.
    const apres = ok(creerLocauxTrouves(vueBase, r, new Set(["1"]), String));
    const local = apres.modele.annotations!.locaux![apres.locaux[0]!]!;
    expect(mesurerLocal(apres.modele, local).surface).toBeCloseTo(15.21, 5);
    for (const l of Object.values(cree.annotations!.locaux!)) {
      expect(apres.modele.racine.faces[l.face]).toEqual(cree.racine.faces[l.face]);
      expect(mesurerLocal(apres.modele, l).surface).toBeCloseTo(15.21, 5);
    }
    expect(entitesCachees(apres.modele).has(local.face)).toBe(false);
  });

  /** Les deux pièces du témoin créées dans la variante A, puis les mêmes dans la Base. */
  function memesPieces() {
    const { m, rdc } = temoin();
    const creer = (x: Modele) => {
      const r = ok(creerLocauxTrouves(x, ok(rechercherLocaux(x, rdc, plans)).recherche, new Set(["1", "2"]), String));
      return { modele: suivreVariante(x, r.modele), locaux: r.locaux };
    };
    const a = creer(ok(creerVariante(m, "A")).modele);
    const id = Object.keys(a.modele.annotations!.variantes!)[0]!;
    const b = creer(ok(activerVariante(a.modele, null)).modele);
    return { m: b.modele, id, base: b.locaux, deA: a.locaux };
  }
  const vus = (m: Modele) => { const c = entitesCachees(m); return Object.values(m.annotations?.locaux ?? {}).filter((l) => !c.has(l.face)).map((l) => l.id).sort(); };

  it("la même pièce dans la Base et dans une variante : chacune voit la sienne, son contour compris", () => {
    const { m, id, base, deA } = memesPieces();
    expect(vus(m)).toEqual([...base].sort());
    expect(vus(ok(activerVariante(m, id)).modele)).toEqual([...deA].sort());
    // Deux pièces de quatre côtés, séparées par la cloison : huit arêtes vues dans la Base.
    const cachees = entitesCachees(m);
    expect(Object.keys(m.racine.aretes).filter((a) => !cachees.has(a))).toHaveLength(8);
    expect(comparerVariantes(m).map((c) => [c.locaux, Math.round(c.surfaceLocaux * 100)])).toEqual([[2, 3042], [2, 3042]]);
    expect(lireModelePlanche(m)).not.toBeNull();
  });

  it("supprimer ou retenir la variante laisse une seule fois chaque pièce, sans contour ouvert", () => {
    const { m, id, base, deA } = memesPieces();
    for (const [apres, attendus] of [[ok(supprimerVariante(m, id)).modele, base], [ok(retenirVariante(m, id)).modele, deA]] as const) {
      expect(Object.keys(apres.annotations!.locaux!).sort()).toEqual([...attendus].sort());
      for (const l of Object.values(apres.annotations!.locaux!)) expect(mesurerLocal(apres, l).surface).toBeCloseTo(15.21, 5);
    }
  });

  it("refuse le modèle périmé, l'altitude ambiguë ou une clé non reconnue", () => {
    const { m, rdc } = temoin();
    const r = ok(rechercherLocaux(m, rdc, plans)).recherche;
    expect(creerLocauxTrouves({ ...m }, r, new Set(["1"]), String)).toEqual({ ok: false, motif: "perime" });
    expect(creerLocauxTrouves(m, r, new Set(["1", "inconnue"]), String)).toEqual({ ok: false, motif: "selection" });
    const m2 = ok(ajouterNiveau(m, { nom: "Autre niveau à la même altitude", altitude: 0, hauteur: 2 }));
    expect(rechercherLocaux(m2.modele, rdc, plans)).toEqual({ ok: false, motif: "altitude" });
    expect(rechercherLocaux(m, "niveau-inconnu", plans)).toEqual({ ok: false, motif: "niveau" });
  });
});
