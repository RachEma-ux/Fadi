import { describe, expect, it } from "vitest";
import { ANNOTATIONS_VIDES } from "./annotations.js";
import { guidIfc } from "./echanges-ifc.js";
import { lireStep } from "./ifc-step.js";
import type { Modele } from "./geometrie-libre.js";
import { baiesAReemettre, qualifierBaiesIfc, releverBaiesIfc, scellerBaies } from "./qualification-baies-ifc.js";

const g = (id: number) => "'" + guidIfc(String(id)) + "'";
const temoin = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT(${g(1)},$,$,$,$,$,$,$,#2);
#2=IFCUNITASSIGNMENT((#3));
#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#4=IFCBUILDINGSTOREY(${g(4)},$,$,$,$,$,$,$,.ELEMENT.,0.);
#5=IFCWALL(${g(5)},$,$,$,$,$,$,$,$);
#6=IFCOPENINGELEMENT(${g(6)},$,$,$,$,$,$,$,$);
#7=IFCDOOR(${g(7)},$,$,$,$,$,$,$,2100.,900.,$,$,$);
#8=IFCRELFILLSELEMENT(${g(8)},$,$,$,#6,#7);
#9=IFCRELVOIDSELEMENT(${g(9)},$,$,$,#5,#6);
#10=IFCRELCONTAINEDINSPATIALSTRUCTURE(${g(10)},$,$,$,(#5,#7,#11),#4);
#11=IFCWALL(${g(11)},$,$,$,$,$,$,$,$);
ENDSEC;
END-ISO-10303-21;`;
const source = [...releverBaiesIfc(lireStep(temoin)).values()];
const retour = (texte: string) => qualifierBaiesIfc(texte, source).lignes[0];

it("atteste le zéro de l'étage et contrôle les deux cotes indépendamment", () => {
  expect(source[0]).toMatchObject({ motif: null, altitude: 0, hauteur: 2.1, largeur: 0.9 });
  expect(retour(temoin.replace("2100.", "$"))).toMatchObject({ motif: null, hauteur: null, largeur: 0.9 });
  expect(retour(temoin.replace("900.", "0."))).toMatchObject({ hauteur: 2.1, largeur: null });
  expect(retour(temoin.replace(".MILLI.", ".INCONNU."))).toMatchObject({ hauteur: null, largeur: null, motif: "niveau-non-concordant" });
});

it("refuse les liens absents, concurrents ou permutés à niveau égal", () => {
  expect(retour(temoin.replace("#5,#6", "#99,#6"))?.motif).toBe("mur-non-atteste");
  expect(retour(temoin.replace("#6,#7", "#99,#7"))?.motif).toBe("ouverture-non-attestee");
  expect(retour(temoin.replace("#5,#6", "#11,#6"))?.motif).toBe("hote-discordant");
  expect(retour(temoin.replace("#10=", `#12=IFCRELVOIDSELEMENT(${g(12)},$,$,$,#11,#6);#10=`))?.motif).toBe("lien-ambigu");
  expect(retour(temoin.replace("#10=", `#12=IFCRELFILLSELEMENT(${g(12)},$,$,$,#6,#7);#10=`))?.motif).toBe("lien-ambigu");
  expect(retour(temoin.replace("#5,#7,#11", "#5,#11"))?.motif).toBe("niveau-non-concordant");
  expect(retour(temoin.replace("IFCDOOR", "IFCWINDOW"))?.motif).toBe("classe-discordante");
  expect(retour(temoin.replace("IFCDOOR", "IFCBEAM"))?.motif).toBe("baie-absente");
});

it("isole les doublons et les objets en surplus sans qualifier deux fois la même source", () => {
  const copie = temoin.replace("#10=", `#12=IFCDOOR(${g(7)},$,$,$,$,$,$,$,2100.,900.,$,$,$);#10=`);
  const bilan = qualifierBaiesIfc(copie, source);
  expect(bilan.lignes).toMatchObject([{ motif: "baie-dupliquee", largeur: null, hauteur: null }]);
  expect(bilan.surplus).toHaveLength(1);
  expect(qualifierBaiesIfc(temoin, []).surplus).toEqual(source);
  expect(qualifierBaiesIfc(temoin, [...source, ...source]).lignes.every(b => b.motif === "baie-dupliquee")).toBe(true);
});

describe("empreinte de forme des baies et de leurs murs : le découpage compte, pas seulement les points", () => {
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  type Faces = readonly { exterieur: readonly string[]; trous?: readonly (readonly string[])[] }[];
  const POINTS: Record<string, [number, number]> = { a: [0, 0], b: [4, 0], c: [4, 3], d: [0, 3], e: [1, 1], f: [2, 1], g: [2, 2], h: [1, 2] };
  const contenu = (faces: Faces, aretes: readonly string[] = []) => ({
    sommets: Object.fromEntries(Object.entries(POINTS).map(([id, [x, y]]) => [id, { id, position: { x, y, z: 0 } }])),
    aretes: Object.fromEntries(aretes.map((k) => [k, { id: k, a: k[0]!, b: k[1]! }])),
    faces: Object.fromEntries(faces.map((x, i) => ["f" + i, { id: "f" + i, exterieur: x.exterieur, trous: x.trous ?? [], normale: { x: 0, y: 0, z: 1 } }])),
    courbes: {}, occurrences: {},
  });
  const DIAGONALE: Faces = [{ exterieur: ["a", "b", "c"] }, { exterieur: ["a", "c", "d"] }];
  const AUTRE_DIAGONALE: Faces = [{ exterieur: ["a", "b", "d"] }, { exterieur: ["b", "c", "d"] }];
  const PLEINE: Faces = [{ exterieur: ["a", "b", "c", "d"] }];
  const PERCEE: Faces = [{ exterieur: ["a", "b", "c", "d"], trous: [["e", "f", "g", "h"]] }];
  const id = (n: number) => guidIfc(String(n));
  const baie = { globalId: id(1), classe: "IfcDoor" as const, niveau: id(9), altitude: 0, largeur: 1, hauteur: 2, motif: null,
    lien: { ouverture: id(2), remplissage: id(3), percement: id(4), mur: id(5) } };
  const modele = (mur: object, porte: object) => ({
    definitions: { dm: { id: "dm", nom: "mur", genre: "groupe", contenu: mur }, dp: { id: "dp", nom: "porte", genre: "groupe", contenu: porte } },
    racine: { ...contenu([]), sommets: {}, occurrences: {
      m: { id: "m", definition: "dm", transformation: I, niveau: "n", ifc: { classe: "IfcWall", globalId: id(5) } },
      p: { id: "p", definition: "dp", transformation: I, niveau: "n", ifc: { classe: "IfcDoor", globalId: id(1), baie } } } },
    annotations: { ...ANNOTATIONS_VIDES, niveaux: { n: { id: "n", altitude: 0 } } },
  }) as unknown as Modele;
  const pertes = (avant: Modele, apres: (m: Modele) => Modele) =>
    baiesAReemettre(apres(scellerBaies(avant, ["m", "p"])), (o) => ({ classe: o === "m" ? "IfcWall" : "IfcDoor" })).pertes.map((x) => x.motif);
  const avec = (definition: "dm" | "dp", c: object) => (m: Modele): Modele => ({ ...m, definitions: { ...m.definitions, [definition]: { ...m.definitions[definition]!, contenu: c } } }) as Modele;

  it.each([
    ["autre diagonale", contenu(DIAGONALE), contenu(AUTRE_DIAGONALE)],
    ["trou bouché", contenu(PERCEE), contenu(PLEINE)],
    ["arête ajoutée", contenu(PLEINE, ["ab"]), contenu(PLEINE, ["ab", "ac"])],
  ])("mêmes points, même nombre de faces, corps différent (%s) : la baie et le mur sont dits modifiés", (_nom, avant, apres) => {
    expect(pertes(modele(avant, contenu(PLEINE)), avec("dm", apres))).toEqual(["mur-modifie"]);
    expect(pertes(modele(contenu(PLEINE), avant), avec("dp", apres))).toEqual(["dimensions-modifiees", "position-modifiee"]);
  });

  it("même corps, autres identifiants, autre point de départ : rien n'est perdu", () => {
    const m = contenu(PERCEE, ["ab", "bc"]);
    const memeCorps = { ...contenu([{ exterieur: ["c", "d", "a", "b"], trous: [["g", "h", "e", "f"]] }], ["cb", "ba"]) };
    expect(pertes(modele(m, m), (x) => avec("dp", memeCorps)(avec("dm", memeCorps)(x)))).toEqual([]);
  });
});
