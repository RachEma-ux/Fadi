import { beforeAll, describe, expect, it } from "vitest";
import { ajouterNiveau, creerLocauxTrouves, guidIfc, importerIfcAvecLocaux, lireModelePlanche, locauxTries, mesurerLocal, modeleVide, mursDuModele, poserMurs, rattacherAuNiveau, rechercherLocaux, type AdaptateurPlans, type Modele } from "@parcours/sandbox-planche-model";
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
