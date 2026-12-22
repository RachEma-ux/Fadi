/** Lectures de l'Atelier à part : un fichier ordinaire de chaque format se lit ; une lecture trop lourde se refuse sans gêner l'API. */
import { describe, expect, it } from "vitest";
import { MoteurExact } from "@parcours/geometry-exact";
import { retenirSolideCalcule, revaliderSolidesExacts, TYPE_CREER_EXACT } from "./atelier-exact.js";
import { lireAPart } from "./atelier-lectures.js";
import { avecPlaceDeLecture, LECTURES_EN_ATTENTE, LECTURES_SIMULTANEES } from "./lecture-a-part.js";

const octets = (t: string) => new TextEncoder().encode(t);
const IFC = octets(`ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCDIRECTION((0.,0.,1.));
#11=IFCAXIS2PLACEMENT2D(#12,$);
#12=IFCCARTESIANPOINT((0.,0.));
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1.,1.);
#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,1.);
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#21));
#30=IFCWALL('0V00000000000000000001',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);
ENDSEC;
END-ISO-10303-21;
`);
/** Deux cubes disjoints, écrits par le noyau du serveur. */
const deuxCubes = async () => {
  const M = await MoteurExact.charger();
  const cube = (x: number) => M.executer({ type: "extrusion", extrusion: { profil: [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }], z0: 0, hauteur: 1 } } as never);
  return M.exporterStep(M.executer({ type: "booleen", op: "union", a: { brep: cube(0).brep }, b: { brep: cube(5).brep } } as never).brep);
};

describe("lectures de l'Atelier à part", () => {
  it("un fichier ordinaire de chaque format se lit", async () => {
    const ifc = await lireAPart<"ifc">({ genre: "ifc", octets: IFC });
    expect(ifc.statut === 200 && ifc.lecture.produits.map((p) => p.nom)).toEqual(["Mur A"]);
    const nuage = await lireAPart<"nuage">({ genre: "nuage", octets: octets("1 2 3\n4 5 6\n"), nom: "a.xyz", plafond: 100 });
    expect(nuage.statut === 200 && nuage.lecture.points).toEqual([{ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }]);
    const step = await lireAPart<"step">({ genre: "step", octets: octets(await deuxCubes()) });
    expect(step.statut === 200 && step.lecture.map((s) => Number(s.volume.toFixed(6)))).toEqual([1, 1]);
  }, 30_000);

  it("un fichier illisible se refuse avec sa phrase", async () => {
    expect(await lireAPart<"nuage">({ genre: "nuage", octets: octets("rien"), nom: "a.e57", plafond: 100 })).toMatchObject({ statut: 400, message: expect.stringContaining("E57") });
    expect(await lireAPart<"step">({ genre: "step", octets: octets("ISO-10303-21;\nrien") })).toMatchObject({ statut: 400, message: expect.stringMatching(/STEP/) });
    expect(await lireAPart<"ifc">({ genre: "ifc", octets: octets("ISO-10303-21;\nrien") })).toMatchObject({ statut: 400, message: expect.stringMatching(/^Fichier IFC illisible/) });
  }, 30_000);

  it("une lecture trop longue est arrêtée ; l'API répond pendant ce temps et la suivante aboutit", async () => {
    let tours = 0;
    const horloge = setInterval(() => { tours += 1; }, 5);
    const lourd = octets("1 2 3\n".repeat(3_000_000));
    expect(await lireAPart<"nuage">({ genre: "nuage", octets: lourd, nom: "a.xyz", plafond: 100 }, 400)).toMatchObject({ statut: 413, message: expect.stringMatching(/trop de temps ou de mémoire/) });
    expect(tours).toBeGreaterThan(20);
    clearInterval(horloge);
    expect(await lireAPart<"nuage">({ genre: "nuage", octets: octets("1 2 3"), nom: "a.xyz", plafond: 100 })).toMatchObject({ statut: 200 });
  }, 30_000);

  it("une lecture à la fois, les suivantes à leur tour ; un compte n'en a qu'une, et la file est bornée", async () => {
    let ensemble = 0, plus = 0;
    const lire = (compte: string) => avecPlaceDeLecture(compte, (tour) => tour(async () => {
      plus = Math.max(plus, (ensemble += 1));
      await new Promise((r) => setTimeout(r, 10));
      ensemble -= 1;
      return compte;
    }));
    const places = LECTURES_SIMULTANEES + LECTURES_EN_ATTENTE;
    const demandes = Array.from({ length: places }, (_, i) => lire(`c${i}`));
    expect(await lire("c0")).toBeNull();
    expect(await lire("un-de-trop")).toBeNull();
    expect(await Promise.all(demandes)).toEqual(Array.from({ length: places }, (_, i) => `c${i}`));
    expect(plus).toBe(LECTURES_SIMULTANEES);
    await expect(avecPlaceDeLecture("c0", (tour) => tour(() => Promise.reject(new Error("échec"))))).rejects.toThrow("échec");
    expect(await lire("c0")).toBe("c0");
  });

  it("solides STEP d'une commande : lus à part, ou repris du calcul du serveur, jamais d'un contenu annoncé", async () => {
    const step = await deuxCubes();
    const commande = (entrees: object) => ({ type: TYPE_CREER_EXACT, params: { niveauId: "rdc", operation: { type: "import-step", sources: [], libelle: "x", entrees } } }) as never;
    const recue = commande({ type: "import-step", step, solide: 1 });
    expect(await revaliderSolidesExacts([recue])).toBeNull();
    expect((recue as { params: { volume: number } }).params.volume).toBeCloseTo(1, 6);
    expect(await revaliderSolidesExacts([commande({ type: "import-step", step })])).toMatchObject({ status: 400 });
    expect(await revaliderSolidesExacts([commande({ type: "import-step", step, solide: 9 })])).toMatchObject({ status: 400 });
    const entrees = { type: "import-step", step: "ISO-10303-21;", solide: 0 };
    retenirSolideCalcule(entrees, { brep: "b", maillage: { positions: [], indices: [] }, volume: 7, aire: 1, faces: 1, solides: 1, moteur: "m", versionMoteur: "v", empreinte: "e" } as never);
    const calculee = commande(entrees);
    expect(await revaliderSolidesExacts([calculee])).toBeNull();
    expect((calculee as { params: { volume: number } }).params.volume).toBe(7);
    // La même opération, reçue en JSON, n'a pas de calcul retenu : elle est relue, et refusée.
    expect(await revaliderSolidesExacts([commande(JSON.parse(JSON.stringify(entrees)) as object)])).toMatchObject({ status: 400 });
  }, 30_000);
});
