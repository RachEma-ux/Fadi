import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "../commandes/index.js";
import { modeleVide } from "../modele.js";
import { exporterIfc } from "./ifc.js";

const m = (value: number) => ({ value, unit: "m" as const });
const deg = (value: number) => ({ value, unit: "deg" as const });
const pt = (x: number, y: number) => ({ x, y, frame: "local" as const, unit: "m" as const });
const carre = (x: number, y: number, l: number) => [pt(x, y), pt(x + l, y), pt(x + l, y + l), pt(x, y + l)];

function exporter(...commandes: Commande[]) {
  const { etat } = appliquerLot(modeleVide(), {
    requestId: "ifc-classes-atelier", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Témoins IFC",
    commands: [
      { type: "niveau.creer", params: { id: "rez", nom: "RDC", elevation: 0, hauteur: 3 } },
      { type: "niveau.creer", params: { id: "etage", nom: "Etage", elevation: 3, hauteur: 3 } },
      ...commandes,
    ],
  });
  return exporterIfc(etat, {
    projet: { id: "ifc-classes-atelier", nom: "Atelier témoin", code: "IFC" },
    revision: 1, horodatage: "2026-12-07T00:00:00Z",
  });
}

interface Entite {
  id: string;
  type: string;
  args: string[];
}

/** Attributs du premier niveau des entités du témoin STEP, listes et chaînes préservées. */
function argumentsStep(brut: string): string[] {
  let debut = 0, profondeur = 0, texte = false;
  const args: string[] = [];
  for (let i = 0; i < brut.length; i++) {
    const c = brut[i];
    if (c === "'") {
      if (texte && brut[i + 1] === "'") i++;
      else texte = !texte;
    } else if (!texte) {
      if (c === "(") profondeur++;
      else if (c === ")") profondeur--;
      else if (c === "," && profondeur === 0) {
        args.push(brut.slice(debut, i).trim());
        debut = i + 1;
      }
    }
  }
  args.push(brut.slice(debut).trim());
  return args;
}

function unique<T>(valeurs: readonly T[], motif: string): T {
  expect(valeurs, motif).toHaveLength(1);
  return valeurs[0]!;
}

function lire(contenu: string) {
  const entites = [...contenu.matchAll(/^(#\d+)=([A-Z0-9]+)\((.*)\);$/gm)].map(([, id, type, args]) => ({
    id: id!, type: type!, args: argumentsStep(args!),
  }));
  const ids = new Map(entites.map(e => [e.id, e]));
  const type = (nom: string) => entites.filter(e => e.type === nom);
  const lireRef = (id: string | undefined, attendu?: string) => {
    const e = id ? ids.get(id) : undefined;
    expect(e, "référence STEP " + (id ?? "absente")).toBeDefined();
    if (attendu) expect(e!.type).toBe(attendu);
    return e!;
  };
  const liste = (s: string | undefined): string[] => (s ?? "").match(/#\d+/g) ?? [];
  return {
    type, lireRef, liste,
    nom: (classe: string, nom: string) => unique(type(classe).filter(e => e.args[2] === "'" + nom + "'"), nom),
    corps: (produit: Entite) => {
      const forme = lireRef(produit.args[6], "IFCPRODUCTDEFINITIONSHAPE");
      return unique(liste(forme.args[2]).map(id => lireRef(id, "IFCSHAPEREPRESENTATION"))
        .filter(e => e.args[1] === "'Body'"), "corps de " + produit.id);
    },
  };
}

const dallePlate: Commande = { type: "dalle.creer", params: {
  id: "dalle-plate", nom: "Dalle plate", niveauId: "etage", contour: carre(0, 0, 4), trous: [carre(1, 1, 1)], epaisseur: m(0.2),
} };
const dalleInclinee: Commande = { type: "dalle.creer", params: {
  id: "dalle-inclinee", nom: "Dalle inclinee", niveauId: "etage", contour: carre(8, 0, 4), epaisseur: m(0.2),
  pente: { angle: deg(10), direction: deg(0) },
} };

function toiture(id: string, type: "plate" | "monopente" | "bipente", avecPente: boolean): Commande {
  return { type: "toiture.creer", params: {
    id, nom: id, niveauId: "etage", contour: carre(0, 8, 4), epaisseur: m(0.2), type,
    ...(avecPente ? { pente: deg(20) } : {}),
  } };
}

function escalier(id: string, nom: string, y: number, avecComptes: boolean): Commande {
  return { type: "escalier.creer", params: {
    id, nom, niveauId: "rez", niveauDepartId: "rez", niveauArriveeId: "etage",
    a: pt(0, y), b: pt(4, y), largeur: m(1), hauteurAFranchir: m(3),
    ...(avecComptes ? { marches: 16, contremarches: 17 } : {}),
  } };
}

describe("LOD-3 : représentations IFC natives d'Atelier", () => {
  it("sépare les panneaux CLT mur et plancher par entité IFC dans le rapport", () => {
    const { contenu, rapport } = exporter(
      { type: "ontologie.activer", params: { nom: "timber" } },
      { type: "panneauClt.creer", params: {
        id: "clt-mur", niveauId: "rez", pose: "mur", a: pt(0, 2), b: pt(5, 2),
        hauteur: m(2.7), epaisseur: m(0.1), couches: 5,
      } },
      { type: "panneauClt.creer", params: {
        id: "clt-plancher", niveauId: "etage", pose: "plancher", contour: carre(0, 0, 4),
        z: 3, epaisseur: m(0.14), couches: 5,
      } },
    );
    const step = lire(contenu);
    expect(step.type("IFCWALL")).toHaveLength(1);
    expect(step.type("IFCSLAB")).toHaveLength(1);
    expect(rapport.classes.filter(l => l.classe === "panneau-clt")).toMatchObject([
      { classe: "panneau-clt", ifc: "IfcWall", source: 1, cible: 1, representation: "Tessellation" },
      { classe: "panneau-clt", ifc: "IfcSlab", source: 1, cible: 1, representation: "Tessellation" },
    ]);
  });

  it("rattache le trou au corps de la dalle plate et la tessellation à la dalle inclinée dans le même export", () => {
    const ifc = lire(exporter(dallePlate, dalleInclinee).contenu);
    expect(ifc.type("IFCSLAB")).toHaveLength(2);
    const plate = ifc.nom("IFCSLAB", "Dalle plate"), inclinee = ifc.nom("IFCSLAB", "Dalle inclinee");
    expect(plate.args.at(-1)).toBe(".FLOOR.");
    expect(inclinee.args.at(-1)).toBe(".FLOOR.");
    const corpsPlat = ifc.corps(plate);
    expect(corpsPlat.args[2]).toBe("'SweptSolid'");
    const extrusion = ifc.lireRef(unique(ifc.liste(corpsPlat.args[3]), "extrusion plate"), "IFCEXTRUDEDAREASOLID");
    const profil = ifc.lireRef(extrusion.args[0], "IFCARBITRARYPROFILEDEFWITHVOIDS");
    const vide = ifc.lireRef(unique(ifc.liste(profil.args[3]), "contour du trou"), "IFCPOLYLINE");
    expect(ifc.liste(vide.args[0])).toHaveLength(5);
    const corpsIncline = ifc.corps(inclinee);
    expect(corpsIncline.args[2]).toBe("'Tessellation'");
    ifc.lireRef(unique(ifc.liste(corpsIncline.args[3]), "corps incliné"), "IFCTRIANGULATEDFACESET");
  });

  it.each([
    ["SweptSolid", dallePlate],
    ["Tessellation", dalleInclinee],
  ] as const)("qualifie le rapport d'une dalle isolée (%s)", (representation, commande) => {
    const { rapport } = exporter(commande);
    expect(rapport.classes.filter(l => l.classe === "dalle")).toEqual([{
      classe: "dalle", ifc: "IfcSlab (FLOOR)", source: 1, cible: 1, representation, remarques: [],
    }]);
  });

  it("rattache les corps extrudé et tessellé à leurs propres toitures dans un export mixte", () => {
    const ifc = lire(exporter(toiture("toit-repli", "bipente", false), toiture("toit-pente", "bipente", true)).contenu);
    expect(ifc.type("IFCROOF")).toHaveLength(2);
    const panDuToit = (nom: string) => {
      const toit = ifc.nom("IFCROOF", nom);
      const relation = unique(ifc.type("IFCRELAGGREGATES").filter(e => e.args[4] === toit.id), "agrégat " + nom);
      return ifc.lireRef(unique(ifc.liste(relation.args[5]), "pan " + nom), "IFCSLAB");
    };
    const repli = panDuToit("toit-repli"), pente = panDuToit("toit-pente");
    expect(repli.id).not.toBe(pente.id);
    expect(repli.args.at(-1)).toBe(".ROOF.");
    expect(pente.args.at(-1)).toBe(".ROOF.");
    const corpsRepli = ifc.corps(repli), corpsPente = ifc.corps(pente);
    expect(corpsRepli.args[2]).toBe("'SweptSolid'");
    expect(corpsPente.args[2]).toBe("'Tessellation'");
    ifc.lireRef(unique(ifc.liste(corpsRepli.args[3]), "forme du repli"), "IFCEXTRUDEDAREASOLID");
    ifc.lireRef(unique(ifc.liste(corpsPente.args[3]), "forme en pente"), "IFCTRIANGULATEDFACESET");
  });

  it.each([
    ["plate", false, ".FLAT_ROOF.", "SweptSolid"],
    ["monopente", true, ".SHED_ROOF.", "Tessellation"],
    ["bipente", true, ".GABLE_ROOF.", "Tessellation"],
    ["bipente", false, ".GABLE_ROOF.", "SweptSolid"],
  ] as const)("agrège le bon pan du toit %s (pente fournie : %s)", (type, avecPente, predefinedType, representation) => {
    const { contenu, rapport } = exporter(toiture("toit-temoin", type, avecPente), dallePlate);
    const ifc = lire(contenu);
    const toit = ifc.nom("IFCROOF", "toit-temoin");
    expect(toit.args.at(-1)).toBe(predefinedType);
    const relation = unique(ifc.type("IFCRELAGGREGATES").filter(e => e.args[4] === toit.id), "agrégat du toit");
    const pan = ifc.lireRef(unique(ifc.liste(relation.args[5]), "pan du toit"), "IFCSLAB");
    expect(pan.args.at(-1)).toBe(".ROOF.");
    expect(pan.id).not.toBe(ifc.nom("IFCSLAB", "Dalle plate").id);
    const corps = ifc.corps(pan);
    expect(corps.args[2]).toBe("'" + representation + "'");
    ifc.lireRef(unique(ifc.liste(corps.args[3]), "forme du pan"),
      representation === "Tessellation" ? "IFCTRIANGULATEDFACESET" : "IFCEXTRUDEDAREASOLID");
    expect(rapport.classes.filter(l => l.classe === "toiture")).toEqual([{
      classe: "toiture", ifc: "IfcRoof + IfcSlab (ROOF)", source: 1, cible: 1, representation,
      remarques: !avecPente && type !== "plate" ? ["pente non renseignée : écrite plate"] : [],
    }]);
  });

  it("émet deux escaliers tessellés sans inventer de propriétés pour les comptes absents", () => {
    const ifc = lire(exporter(escalier("e1", "Escalier renseigne", 0, true), escalier("e2", "Escalier sans comptes", 3, false)).contenu);
    expect(ifc.type("IFCSTAIR")).toHaveLength(2);
    const renseigne = ifc.nom("IFCSTAIR", "Escalier renseigne");
    const sansComptes = ifc.nom("IFCSTAIR", "Escalier sans comptes");
    for (const e of [renseigne, sansComptes]) {
      expect(e.args.at(-1)).toBe(".NOTDEFINED.");
      const corps = ifc.corps(e);
      expect(corps.args[2]).toBe("'Tessellation'");
      ifc.lireRef(unique(ifc.liste(corps.args[3]), e.id), "IFCTRIANGULATEDFACESET");
    }
    const psets = (objet: Entite) => ifc.type("IFCRELDEFINESBYPROPERTIES")
      .filter(e => ifc.liste(e.args[4]).includes(objet.id))
      .map(e => ifc.lireRef(e.args[5]))
      .filter(e => e.type === "IFCPROPERTYSET" && e.args[2] === "'Pset_StairCommon'");
    const pset = unique(psets(renseigne), "Pset de l'escalier renseigné");
    const props = ifc.liste(pset.args[4]).map(id => ifc.lireRef(id, "IFCPROPERTYSINGLEVALUE"));
    expect(props.find(e => e.args[0] === "'NumberOfTreads'")?.args[2]).toBe("IFCCOUNTMEASURE(16)");
    expect(props.find(e => e.args[0] === "'NumberOfRiser'")?.args[2]).toBe("IFCCOUNTMEASURE(17)");
    expect(psets(sansComptes)).toEqual([]);
  });
});

describe("LOD-3b : rapport IFC par représentation", () => {
  it("sépare les deux représentations de dalle et cumule les dalles extrudées", () => {
    if (dallePlate.type !== "dalle.creer") throw new Error("témoin dalle invalide");
    const seconde: Commande = { type: "dalle.creer", params: {
      ...dallePlate.params, id: "dalle-plate-b", nom: "Dalle plate B", contour: carre(16, 0, 4), trous: [],
    } };
    const { rapport } = exporter(dalleInclinee, dallePlate, seconde);
    expect(rapport.classes.filter(l => l.classe === "dalle")).toEqual(expect.arrayContaining([
      { classe: "dalle", ifc: "IfcSlab (FLOOR)", source: 2, cible: 2, representation: "SweptSolid", remarques: [] },
      { classe: "dalle", ifc: "IfcSlab (FLOOR)", source: 1, cible: 1, representation: "Tessellation", remarques: [] },
    ]));
    expect(rapport.classes.filter(l => l.classe === "dalle")).toHaveLength(2);
  });

  it("sépare les deux corps de toiture et impute la remarque à la représentation de repli", () => {
    const { rapport } = exporter(toiture("toit-pente", "bipente", true), toiture("toit-repli", "bipente", false));
    const lignes = rapport.classes.filter(l => l.classe === "toiture");
    expect(lignes).toHaveLength(2);
    expect(lignes).toEqual(expect.arrayContaining([
      { classe: "toiture", ifc: "IfcRoof + IfcSlab (ROOF)", source: 1, cible: 1, representation: "Tessellation", remarques: [] },
      { classe: "toiture", ifc: "IfcRoof + IfcSlab (ROOF)", source: 1, cible: 1, representation: "SweptSolid",
        remarques: ["pente non renseignée : écrite plate"] },
    ]));
  });
});
