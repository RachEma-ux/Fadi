/** Un local venu d'un IFC a son sol dans un objet : chaque outil doit le lire comme un local dessiné ici. */
import { beforeAll, expect, it } from "vitest";
import { localSous } from "./appareils-electriques.js";
import { analyserEtages } from "./etages-eclates.js";
import { ajouterRectangle, modeleVide, type Id, type Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { importerIfcAvecLocaux } from "./import-locaux-ifc.js";
import { creerLocal, locauxTries, mesurerLocal } from "./locaux.js";
import { proposerPlanDeVol } from "./plan-de-vol.js";
import { releverSurfaces, saisirSurface } from "./planche-c3-surfaces.js";
import { chiffresDuModele } from "./proposition-presentation.js";
import { revetementsDocumentaires } from "./revetements-documentaires.js";
import { calculSolPlinthes, localSousRayon, poserSolPlinthes } from "./sols-plinthes.js";
import { v3 } from "./vecteur.js";
import { DONNEES_ZONES_VIDES, creerZone, paroisDesLocaux } from "./zones-thermiques.js";
import { guidIfc } from "./echanges-ifc.js";

const g = guidIfc;
const FICHIER = `ISO-10303-21;
HEADER; FILE_SCHEMA(('IFC4')); ENDSEC;
DATA;
#1=IFCPROJECT('${g("p")}',$,'P',$,$,$,$,(#40),#2);
#2=IFCUNITASSIGNMENT((#3,#4));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#5=IFCBUILDINGSTOREY('${g("e")}',$,'N',$,$,#6,$,$,.ELEMENT.,3.);
#6=IFCLOCALPLACEMENT(#31,#7);
#7=IFCAXIS2PLACEMENT3D(#8,$,$);
#8=IFCCARTESIANPOINT((0.,0.,3.));
#9=IFCLOCALPLACEMENT(#6,#10);
#10=IFCAXIS2PLACEMENT3D(#11,$,$);
#11=IFCCARTESIANPOINT((0.,0.,0.));
#12=IFCSPACE('${g("espace")}',$,'A',$,$,#9,#13,'Salle',.ELEMENT.,.SPACE.,$);
#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#14));
#14=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#15));
#15=IFCPOLYLINE((#16,#17,#18,#19,#16));
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCCARTESIANPOINT((2.,0.));
#18=IFCCARTESIANPOINT((2.,4.));
#19=IFCCARTESIANPOINT((0.,4.));
#20=IFCRELAGGREGATES('${g("a")}',$,$,$,#5,(#12));
#24=IFCELEMENTQUANTITY('${g("q")}',$,'Qto_SpaceBaseQuantities',$,$,(#25));
#25=IFCQUANTITYLENGTH('Height',$,$,2.75,$);
#27=IFCRELDEFINESBYPROPERTIES('${g("mes")}',$,$,$,(#12),#24);
#28=IFCSITE('${g("s")}',$,'Site',$,$,#29,$,$,.ELEMENT.,$,$,$,$,$);
#29=IFCLOCALPLACEMENT($,#10);
#30=IFCBUILDING('${g("b")}',$,'B',$,$,#31,$,$,.ELEMENT.,$,$,$);
#31=IFCLOCALPLACEMENT(#29,#10);
#32=IFCRELAGGREGATES('${g("ps")}',$,$,$,#1,(#28));
#33=IFCRELAGGREGATES('${g("sb")}',$,$,$,#28,(#30));
#34=IFCRELAGGREGATES('${g("be")}',$,$,$,#30,(#5));
#40=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#10,$);
ENDSEC;
END-ISO-10303-21;`;

let importe: Modele, i: Id, dessine: Modele, d: Id;
beforeAll(() => {
  importe = importerIfcAvecLocaux(modeleVide(), new TextEncoder().encode(FICHIER), { niveaux: true, trame: false, georef: false }, "essai.ifc").modele;
  i = locauxTries(importe)[0]!.id;
  // Le même local, dessiné : même étage, même contour, même hauteur.
  const sansLocal = { ...importe, annotations: { ...importe.annotations!, locaux: {} }, racine: { ...importe.racine, occurrences: {} } };
  const r = ajouterRectangle(sansLocal, v3(0, 0, 3), v3(2, 0, 0), v3(0, 4, 0)).modele;
  const l = creerLocal(r, Object.keys(r.racine.faces)[0]!, { numero: "01", nom: "Salle", hauteur: 2.75 } as never);
  if (!l.ok) throw new Error(l.erreur);
  dessine = l.modele;
  d = l.id;
  expect(mesurerLocal(importe, importe.annotations!.locaux![i]!)).toMatchObject({ surface: 8, hauteur: 2.75 });
});

it("sols et plinthes : mêmes boucles, surface et longueur ; le local se vise et sa plinthe se pose", () => {
  const p = { sol: 0.02, hauteur: 0.1, epaisseur: 0.01 };
  const [a, b] = [calculSolPlinthes(importe, i, p), calculSolPlinthes(dessine, d, p)];
  if (!a.ok || !b.ok) throw new Error("calcul refusé");
  expect(a.calcul.lecture.surface).toBe(b.calcul.lecture.surface);
  expect(a.calcul.morceaux.reduce((s, x) => s + x.longueur, 0)).toBeCloseTo(12, 9);
  expect(poserSolPlinthes(importe, i, p).ok).toBe(true);
  expect(localSousRayon(importe, { origine: v3(1, 2, 10), direction: v3(0, 0, -1) }, null)).toBe(i);
});
it("revêtements : le local paraît sur le plan de son étage, sauf si son sol est masqué", () => {
  const w = { id: "v1", nature: "plan-etage" as const, etage: { niveau: Object.keys(importe.annotations!.niveaux!)[0]! } } as never;
  const cadre = { min: { x: -1, y: -1 }, max: { x: 9, y: 9 } };
  expect(revetementsDocumentaires(importe, w, cadre)).toMatchObject([{ repere: expect.stringContaining("Salle"), sol: { genre: "non-renseigne" } }]);
  const occurrence = importe.annotations!.locaux![i]!.ifc!.support!.occurrence;
  const masque = { ...importe, racine: { ...importe.racine, occurrences: { ...importe.racine.occurrences, [occurrence]: { ...importe.racine.occurrences[occurrence]!, masquee: true } } } };
  expect(revetementsDocumentaires(masque, w, cadre)).toEqual([]);
});
it("zones thermiques : mêmes parois", () => {
  const parois = (m: Modele, l: Id) => {
    const z = creerZone(m, DONNEES_ZONES_VIDES, "Z", [l]);
    if (!z.ok) throw new Error(z.erreur);
    return paroisDesLocaux(m, z.donnees).map((p) => [p.position, p.aire]);
  };
  expect(parois(dessine, d).length).toBeGreaterThan(0);
  expect(parois(importe, i)).toEqual(parois(dessine, d));
});
it("appareils électriques : le point appartient au local", () => {
  expect(localSous(importe, v3(1, 2, 4))?.id).toBe(i);
});
it("présentation : dimensions du local", () => {
  expect(chiffresDuModele(importe).locaux[0]!.dimensions).toEqual(chiffresDuModele(dessine).locaux[0]!.dimensions);
  expect(chiffresDuModele(importe).locaux[0]!.dimensions).not.toBeNull();
});
it("visite et plan de vol : le local a son sol et sa vue", () => {
  expect(construireGrapheVisite(importe).locaux).toMatchObject([{ id: i, hauteur: 2.75 }]);
  expect(proposerPlanDeVol(importe).plan?.plans.filter((x) => x.nature === "local").map((x) => x.position)).toEqual(proposerPlanDeVol(dessine).plan?.plans.filter((x) => x.nature === "local").map((x) => x.position));
});
it("métrés par catégorie et étages éclatés : contour et étage du local", () => {
  const part = saisirSurface(importe, "part", { genre: "part", categorie: "Essai", source: "Fiche", local: i, pourcentage: 100 } as never)!;
  expect(JSON.stringify(releverSurfaces(part))).toContain('"exterieur"');
  expect(analyserEtages(importe).locaux.get(i)).toBe(Object.keys(importe.annotations!.niveaux!)[0]);
});
