/** Lectures de l'Atelier à part : un fichier ordinaire de chaque format se lit ; une lecture trop lourde se refuse sans gêner l'API. */
import { describe, expect, it } from "vitest";
import { MoteurExact } from "@parcours/geometry-exact";
import { retenirSolideCalcule, revaliderSolidesExacts, TYPE_CREER_EXACT } from "./atelier-exact.js";
import { lireAPart } from "./atelier-lectures.js";
import { avecPlaceDeLecture, DEMANDES_MAX, LECTURES_SIMULTANEES, OCTETS_RECUS_MAX, verifierMemoires } from "./lecture-a-part.js";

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
    const ifc = await lireAPart<"ifc">(IFC, { genre: "ifc" });
    expect(ifc.statut === 200 && ifc.lecture.produits.map((p) => p.nom)).toEqual(["Mur A"]);
    const nuage = await lireAPart<"nuage">(octets("1 2 3\n4 5 6\n"), { genre: "nuage", nom: "a.xyz", plafond: 100 });
    expect(nuage.statut === 200 && nuage.lecture.points).toEqual([{ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }]);
    const step = await lireAPart<"step">(octets(await deuxCubes()), { genre: "step" });
    expect(step.statut === 200 && step.lecture.solides.map((s) => Number(s.volume.toFixed(6)))).toEqual([1, 1]);
    expect(step.statut === 200 && step.lecture.solides.map((s) => s.unite)).toEqual(["mm", "mm"]);
  }, 30_000);

  it("un fichier illisible se refuse avec sa phrase", async () => {
    expect(await lireAPart<"nuage">(octets("rien"), { genre: "nuage", nom: "a.e57", plafond: 100 })).toMatchObject({ statut: 400, message: expect.stringContaining("E57") });
    expect(await lireAPart<"step">(octets("ISO-10303-21;\nrien"), { genre: "step" })).toMatchObject({ statut: 400, message: expect.stringMatching(/STEP/) });
    const sansUnite = (await deuxCubes()).replace("GLOBAL_UNIT_ASSIGNED_CONTEXT", "GLOBAL_UNIT_RETIRE");
    expect(await lireAPart<"step">(octets(sansUnite), { genre: "step" })).toEqual({ statut: 400, message: "Fichier STEP illisible : unité de longueur du STEP absente, ambiguë ou non reconnue" });
    expect(await lireAPart<"ifc">(octets("ISO-10303-21;\nrien"), { genre: "ifc" })).toMatchObject({ statut: 400, message: "Fichier IFC illisible : sa fin manque. Exportez-le ou téléchargez-le de nouveau." });
    const n = 501, vides = Array.from({ length: n }, (_, i) => `#${100 + 2 * i}=IFCOPENINGELEMENT('0X${String(i).padStart(20, "0")}',$,'O',$,$,$,$,$,.OPENING.);\n#${101 + 2 * i}=IFCRELVOIDSELEMENT('0Y${String(i).padStart(20, "0")}',$,$,$,#30,#${100 + 2 * i});`).join("\n");
    const borne = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#30=IFCWALL('0V00000000000000000001',$,'Mur A',$,$,$,$,$,.NOTDEFINED.);\n${vides}\nENDSEC;\nEND-ISO-10303-21;\n`;
    expect(await lireAPart<"ifc">(octets(borne), { genre: "ifc" })).toMatchObject({ statut: 413, message: expect.stringMatching(/^Fichier IFC refusé : un même élément porte plus de 500 ouvertures/) });
  }, 30_000);

  it("une lecture trop longue est arrêtée ; l'API répond pendant ce temps et la suivante aboutit", async () => {
    let tours = 0;
    const horloge = setInterval(() => { tours += 1; }, 5);
    const lourd = octets("1 2 3\n".repeat(3_000_000));
    expect(await lireAPart<"nuage">(lourd, { genre: "nuage", nom: "a.xyz", plafond: 100 }, { delai: 400 })).toMatchObject({ statut: 413, message: expect.stringMatching(/trop de temps ou de mémoire/) });
    expect(tours).toBeGreaterThan(20);
    clearInterval(horloge);
    expect(await lireAPart<"nuage">(octets("1 2 3"), { genre: "nuage", nom: "a.xyz", plafond: 100 })).toMatchObject({ statut: 200 });
  }, 30_000);

  it("une lecture à la fois, les suivantes à leur tour ; un compte n'en a qu'une, et la file est bornée", async () => {
    let ensemble = 0, plus = 0;
    const lire = (compte: string) => avecPlaceDeLecture(compte, (tour) => tour(async () => {
      plus = Math.max(plus, (ensemble += 1));
      await new Promise((r) => setTimeout(r, 10));
      ensemble -= 1;
      return compte;
    }));
    const places = DEMANDES_MAX;
    const demandes = Array.from({ length: places }, (_, i) => lire(`c${i}`));
    expect(await lire("c0")).toBeNull();
    expect(await lire("un-de-trop")).toBeNull();
    expect(await Promise.all(demandes)).toEqual(Array.from({ length: places }, (_, i) => `c${i}`));
    expect(plus).toBe(LECTURES_SIMULTANEES);
    await expect(avecPlaceDeLecture("c0", (tour) => tour(() => Promise.reject(new Error("échec"))))).rejects.toThrow("échec");
    expect(await lire("c0")).toBe("c0");
  });

  it("la pose qui suit une lecture ne retient pas les lectures suivantes", async () => {
    let poser!: () => void;
    const pose = new Promise<void>((r) => { poser = r; });
    const premiere = avecPlaceDeLecture("a", async (tour) => { await tour(async () => undefined); await pose; });
    expect(await avecPlaceDeLecture("b", (tour) => tour(async () => "lue"))).toBe("lue");
    poser();
    await premiere;
  });

  it("des envois en cours, même nombreux, ne prennent pas la place des lectures ; leur mémoire est comptée puis rendue", async () => {
    let finir!: () => void;
    const envoi = new Promise<void>((r) => { finir = r; });
    const lents = Array.from({ length: DEMANDES_MAX * 2 }, (_, i) => avecPlaceDeLecture(`l${i}`, async (_tour, compter) => { compter(10); await envoi; return "reçu"; }));
    expect(await avecPlaceDeLecture("v", (tour) => tour(async () => "lue"))).toBe("lue");
    expect(await avecPlaceDeLecture("w", async (_t, compter) => [compter(OCTETS_RECUS_MAX), compter(OCTETS_RECUS_MAX - DEMANDES_MAX * 20)])).toEqual([false, true]);
    finir();
    await Promise.all(lents);
    expect(await avecPlaceDeLecture("w", async (_t, compter) => compter(OCTETS_RECUS_MAX))).toBe(true);
    // Un octet qui arrive après la fin d'une demande ne se compte plus.
    let tardif = (_n: number): boolean => true;
    await avecPlaceDeLecture("w", async (_t, compter) => { tardif = compter; });
    expect(tardif(OCTETS_RECUS_MAX)).toBe(false);
    expect(await avecPlaceDeLecture("w", async (_t, compter) => compter(OCTETS_RECUS_MAX))).toBe(true);
  });

  it("lecteurs trop lourds ensemble : le plus lourd s'arrête, les autres continuent", () => {
    const juger = (...mo: number[]) => {
      const arretes: number[] = [];
      verifierMemoires(mo.map((x) => ({ mo: x, borneMo: 100, trop: () => arretes.push(x) })), 150);
      return arretes;
    };
    const seuls: boolean[] = [];
    verifierMemoires([120, 60].map((mo) => ({ mo, borneMo: 100, trop: (seul) => seuls.push(seul) })), 50);
    // Le premier passe sa propre borne ; le second est arrêté pour faire de la place, son fichier n'y est pour rien.
    expect(seuls).toEqual([true, false]);
    expect([juger(100, 50), juger(90, 80, 20), juger(90, 80, 75), juger(120), juger(120, 40)]).toEqual([[], [90], [90, 80], [120], [120]]);
  });

  it("une lecture lourde garde son tour jusqu'à la fin de sa pose, puis la suivante passe", async () => {
    let poser!: () => void;
    const pose = new Promise<void>((r) => { poser = r; }), ordre: string[] = [];
    const premiere = avecPlaceDeLecture("a", async (tour) => { await tour(async () => 9, (n) => n > 5); await pose; ordre.push("a posée"); });
    const seconde = avecPlaceDeLecture("b", (tour) => tour(async () => { ordre.push("b lue"); }, () => true));
    await new Promise((r) => setTimeout(r, 20));
    expect(ordre).toEqual([]);
    poser();
    await Promise.all([premiere, seconde]);
    expect(ordre).toEqual(["a posée", "b lue"]);
    await expect(avecPlaceDeLecture("a", async (tour) => { await tour(async () => 1, () => true); throw new Error("pose"); })).rejects.toThrow("pose");
    expect(await avecPlaceDeLecture("c", (tour) => tour(async () => "lue"))).toBe("lue");
  });

  it("mémoire épuisée : seul le lecteur s'arrête, avec un refus lisible, et la lecture suivante aboutit", async () => {
    // Beaucoup de triangles sous la borne, dans un lecteur à qui l'on donne peu de mémoire.
    const n = 1000, bande = `#40=IFCCARTESIANPOINTLIST3D((${Array.from({ length: n + 2 }, (_, i) => `(${i}.,${i % 2}.,${i % 3}.)`).join(",")}));\n#41=IFCTRIANGULATEDFACESET(#40,$,.F.,(${Array.from({ length: n }, (_, i) => `(${i + 1},${i + 2},${i + 3})`).join(",")}),$);\n`;
    const lourd = octets(new TextDecoder().decode(IFC).replace("(#21));", `(${Array(900).fill("#41").join(",")}));`).replace("#30=", `${bande}#30=`));
    for (const memoireMo of [{ objets: 80, processus: 4096 }, { objets: 512, processus: 40 }]) {
      expect(await lireAPart<"ifc">(lourd, { genre: "ifc" }, { memoireMo })).toMatchObject({ statut: 413, message: expect.stringMatching(/trop de temps ou de mémoire/) });
    }
    expect(await lireAPart<"ifc">(lourd, { genre: "ifc" })).toMatchObject({ statut: 200 });
  }, 60_000);

  it("demande abandonnée : la lecture s'arrête aussitôt", async () => {
    const depart = new AbortController(), debut = performance.now();
    const lecture = lireAPart<"nuage">(octets("1 2 3\n".repeat(3_000_000)), { genre: "nuage", nom: "a.xyz", plafond: 100 }, { signal: depart.signal });
    setTimeout(() => depart.abort(), 100);
    expect(await lecture).toMatchObject({ statut: 503 });
    expect(performance.now() - debut).toBeLessThan(2_000);
  }, 30_000);

  it("solides STEP : repris du calcul du serveur, jamais lus depuis une commande", async () => {
    const commande = (entrees: object) => ({ type: TYPE_CREER_EXACT, params: { niveauId: "rdc", operation: { type: "import-step", sources: [], libelle: "x", entrees } } }) as never;
    const entrees = { type: "import-step", step: "ISO-10303-21;", solide: 0 };
    retenirSolideCalcule(entrees, { brep: "b", maillage: { positions: [], indices: [] }, volume: 7, aire: 1, faces: 1, solides: 1, moteur: "m", versionMoteur: "v", empreinte: "e" } as never);
    const calculee = commande(entrees);
    expect(await revaliderSolidesExacts([calculee])).toBeNull();
    expect((calculee as { params: { volume: number } }).params.volume).toBe(7);
    // La même opération, reçue en JSON, n'a pas de calcul retenu ; un fichier valide n'y change rien.
    for (const recue of [JSON.parse(JSON.stringify(entrees)) as object, { type: "import-step", step: await deuxCubes(), solide: 1 }]) {
      expect(await revaliderSolidesExacts([commande(recue)])).toMatchObject({ status: 400, reponse: { message: expect.stringMatching(/importez-le depuis le menu Fichier/) } });
    }
  }, 30_000);
});
