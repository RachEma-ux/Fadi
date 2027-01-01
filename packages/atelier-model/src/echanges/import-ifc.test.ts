import { describe, expect, it } from "vitest";
import { modeleVide } from "../modele.js";
import { compacterMaillage, enveloppeConvexe, etapesImportIfc } from "./import-ifc.js";
import type { LectureIfc } from "./import-ifc.js";

/** Bande de triangles dont tous les sommets sont distincts, en plan sur un cercle ou sur une grille. */
function maillage(sommets: number, forme: "cercle" | "grille") {
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i < sommets; i++) {
    const a = (2 * Math.PI * i) / sommets;
    if (forme === "cercle") positions.push(50 * Math.cos(a), 50 * Math.sin(a), i % 7);
    else positions.push((i % 200) * 0.05, Math.floor(i / 200) * 0.05, i % 7);
    if (i > 1) indices.push(i - 2, i - 1, i);
  }
  return { positions, indices };
}

function importer(m: { positions: number[]; indices: number[] }) {
  const lecture = {
    schema: "IFC4", application: null, etages: [], conversion: null, ignores: [], annotations: [],
    produits: [{ globalId: "g1", classe: "IfcWall", nom: "M", type: null, etageGlobalId: null, maillage: m, proprietes: [] }],
  } as unknown as LectureIfc;
  const etapes = etapesImportIfc(modeleVide(), lecture, { source: "essai.ifc" });
  let nombre = 0;
  for (;;) {
    const e = etapes.next();
    if (!e.done) { nombre++; continue; }
    const cmd = e.value.lots.flatMap((l) => l.commands).find((c) => c.type === "objetImporte.creer")!;
    return { nombre, params: cmd.params as { empreinte: { x: number; y: number }[]; maillage: { indices: number[]; positions: number[] } } };
  }
}

/** Tout l'import d'une lecture partielle : commandes, objets d'annotation créés, lignes du rapport. */
function terminer(lu: Record<string, unknown>) {
  const etapes = etapesImportIfc(modeleVide(), { schema: "IFC4", application: null, etages: [], conversion: null, ignores: [], annotations: [], produits: [], ...lu } as unknown as LectureIfc, { source: "essai.ifc" });
  let e = etapes.next();
  while (!e.done) e = etapes.next();
  const { lots, rapport } = e.value;
  const commandes = lots.flatMap((l) => l.commands) as { type: string; params: Record<string, unknown> }[];
  return {
    commandes,
    crees: commandes.filter((c) => c.type === "texte.creer" || c.type.startsWith("esquisse.")).map((c) => c.params as { id: string; texte?: string }),
    ligne: (classe: string) => rapport.classes.find((l) => l.classe === classe),
  };
}

describe("import IFC par étapes", () => {
  it.each(["cercle", "grille"] as const)("donne la même empreinte par paquets que d'un seul tenant (%s)", (forme) => {
    const m = maillage(23_000, forme);
    const { params, nombre } = importer(m);
    const plan = Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[i * 3]!, y: m.positions[i * 3 + 1]! }));
    expect(params.empreinte.map((p) => ({ x: p.x, y: p.y }))).toEqual(enveloppeConvexe(plan));
    // Un grand maillage laisse la main plusieurs fois, pour les sommets, les triangles et l'empreinte.
    expect(nombre).toBeGreaterThan(15);
  });

  it("garde chaque triangle d'un maillage lu en plusieurs tranches", () => {
    const m = maillage(23_000, "grille");
    const r = compacterMaillage(m.positions, m.indices);
    expect(r.positions).toHaveLength(m.positions.length);
    expect(r.indices).toEqual(m.indices);
  });

  it("deux annotations de même GlobalId : la première est reprise, la seconde est annoncée, aucun identifiant ne revient deux fois", () => {
    const annotation = (globalId: string, texte: string) => ({ globalId, nom: null, etageGlobalId: null, textes: [{ texte, x: 0, y: 0, z: 0 }], polylignes: [[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]] });
    const r = terminer({ annotations: [annotation("a1", "Première"), annotation("a1", "Seconde"), annotation("a2", "Autre")] });
    expect(r.crees).toHaveLength(4);
    expect(new Set(r.crees.map((c) => c.id)).size).toBe(4);
    expect(r.crees.flatMap((c) => c.texte ?? [])).toEqual(["Première", "Autre"]);
    expect(r.ligne("IfcAnnotation")).toMatchObject({ source: 3, cible: 2 });
    expect(r.ligne("IfcAnnotation")!.remarques).toContain("GlobalId en double dans le fichier : seconde occurrence ignorée");
  });

  it("un IfcSpace, même écrit par Fadi pour une pièce ou un espace, revient en objet importé, avec sa classe et sans reclassement", () => {
    const m = maillage(30, "cercle");
    const produit = (globalId: string, ensemble?: string) => ({ globalId, classe: "IfcSpace", nom: "Salle", type: null, etageGlobalId: null, maillage: m,
      proprietes: ensemble ? [{ ensemble, nom: "AireDeclaree", valeur: 12, mesure: "m²" }] : [] });
    const r = terminer({ produits: [produit("p1", "Fadi_Piece"), produit("e1")] });
    expect(r.commandes.map((c) => c.type)).not.toEqual(expect.arrayContaining(["piece.creer"]));
    expect(r.commandes.map((c) => c.type)).not.toEqual(expect.arrayContaining(["espace.creer"]));
    const objets = r.commandes.filter((c) => c.type === "objetImporte.creer");
    expect(objets.map((c) => [c.params["globalId"], c.params["ifcClasse"]])).toEqual([["e1", "IfcSpace"], ["p1", "IfcSpace"]]);
    expect(r.ligne("IfcSpace")!.remarques).toEqual(["gardé comme objet importé : ni pièce ni espace n'est déduit du fichier"]);
  });
});
