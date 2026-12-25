/** Étalons de fabrication (X-109) : débit, plan de coupe, impression, relevé, loin de l'origine. */
import { describe, expect, it } from "vitest";
import {
  PLACEMENT_DEFAUT, ajusterPlan, csvDebit, diagnostiquerSolide, donneesPourImpression, epaisseursImpression, exporterStlImpression, importerMaillages, lireObj, lireStl, lireXyz, listeDebit, maillagesPourImpression,
  modeleVide, placerSurFormats, poserPiece, relireDxf, v3, volumePourImpression, type Modele, type PieceDecoupe, type SectionProfil,
} from "@parcours/sandbox-planche-model";
import { lire, tableau } from "./lecture-etalons";

const importer = (chemin: string): Modele => importerMaillages(modeleVide(), lireObj(lire(chemin)), 1).modele;
const diagnostic = (cas: string) => {
  const m = importer(`fabrication/E-FAB-10-${cas}.obj`);
  return diagnostiquerSolide(m, Object.keys(m.racine.occurrences)[0]!);
};

describe("E-FAB-05, E-FAB-08, E-FAB-20 : débit et panneaux", () => {
  it("E-FAB-05 : aucun chevauchement, trait de scie respecté, aucune pièce à fil bloqué tournée", () => {
    const pieces = tableau("fabrication/E-FAB-05-cuisine.csv").map((l, ligne): PieceDecoupe => ({ repere: l["repere"]!, designation: l["repere"]!, alongFil: Number(l["longueur_mm"]) / 1000, traversFil: Number(l["largeur_mm"]) / 1000, rotation: l["fil"] === "libre", ligne }));
    // Valeurs d'essai de l'étalon : panneau de 2800 × 2070 mm, délignage de 10 mm par bord, trait de 3,2 mm.
    const [longueur, largeur, trait] = [2.78, 2.05, 0.0032];
    const r = placerSurFormats(pieces, { longueur, largeur }, trait);
    expect(r.tropGrandes).toHaveLength(0);
    expect(r.formats.flatMap((f) => f.pieces.map((p) => p.piece.repere)).sort()).toEqual(pieces.map((p) => p.repere).sort());
    for (const f of r.formats)
      f.pieces.forEach((p, i) => {
        expect(p.x).toBeGreaterThanOrEqual(-1e-9);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
        expect(p.x + p.dx).toBeLessThanOrEqual(longueur + 1e-9);
        expect(p.y + p.dy).toBeLessThanOrEqual(largeur + 1e-9);
        if (!p.piece.rotation) expect([p.tournee, p.dx, p.dy]).toEqual([false, p.piece.alongFil, p.piece.traversFil]);
        for (const q of f.pieces.slice(i + 1)) {
          const ecart = Math.max(q.x - p.x - p.dx, p.x - q.x - q.dx, q.y - p.y - p.dy, p.y - q.y - q.dy);
          expect(ecart, `${p.piece.repere} et ${q.piece.repere}`).toBeGreaterThanOrEqual(trait - 1e-9);
        }
      });
  });

  it("E-FAB-08 : le DXF du panneau est relu avec ses calques, ses deux contours et ses quatre perçages", () => {
    expect(relireDxf(lire("fabrication/E-FAB-08-panneau.dxf"))).toMatchObject({ calques: ["DECOUPE_EXTERIEURE", "PERCAGE_12MM", "RAINURE_8MM"], entites: { LWPOLYLINE: 2, CIRCLE: 4 } });
  });

  const carre: SectionProfil = { exterieur: [{ y: -0.03, z: -0.03 }, { y: 0.03, z: -0.03 }, { y: 0.03, z: 0.03 }, { y: -0.03, z: 0.03 }], trous: [] };
  const debit = () => {
    let m = modeleVide();
    tableau("fabrication/E-FAB-20-traverses.csv").forEach((l, i) => {
      m = poserPiece(m, { a: v3(0, i, 0), b: v3(Number(l["longueur_mm"]) / 1000, i, 0) }, carre, PLACEMENT_DEFAUT, { designation: "Traverse", source: { genre: "saisie" } }).modele;
    });
    return listeDebit(m);
  };

  it("E-FAB-20 : les deux traverses restent deux lignes de débit, à leur longueur exacte", () => {
    expect(debit().map((l) => Math.round(l.longueurUnitaire * 1e7) / 1e4).sort()).toEqual([599.6, 600.4]);
  });

  // Écart déclaré : le CSV arrondit au millimètre, les deux lignes s'y lisent « 0.6 ».
  it.fails("E-FAB-20 (écart) : le CSV de débit distingue 600,4 et 599,6 mm", () => {
    const longueurs = csvDebit(debit()).split("\r\n").slice(1, 3).map((l) => l.split(";")[3]);
    expect(longueurs[0]).not.toBe(longueurs[1]);
  });
});

describe("E-FAB-09 à E-FAB-12 : impression et précision", () => {
  it("E-FAB-09 : le cube et le cylindre reviennent en millimètres, à leur volume exact", () => {
    const passer = (nom: string) => {
      const m = importerMaillages(modeleVide(), lireStl(lire(`fabrication/E-FAB-09-${nom}.stl`)), 0.001).modele;
      const e = exporterStlImpression(donneesPourImpression(m, "tout"), 1);
      if (!e.ok) throw new Error(e.raison);
      const sortie = lireStl(e.export.contenu);
      const relu = importerMaillages(modeleVide(), sortie, 0.001).modele;
      return { cotes: sortie[0]!.positions, volume: volumePourImpression(maillagesPourImpression(relu, "tout")[0]!) * 1e9 };
    };
    const cube = passer("cube-20mm");
    for (const axe of [0, 1, 2]) {
      const v = cube.cotes.filter((_, i) => i % 3 === axe);
      expect(Math.max(...v) - Math.min(...v)).toBeCloseTo(20, 4);
    }
    expect(cube.volume).toBeCloseTo(8000, 2);
    // Prisme à 24 côtés : 24 × ½ × 5² × sin 15° × 20.
    expect(passer("cylindre-24-cotes").volume).toBeCloseTo(12 * 25 * Math.sin(Math.PI / 12) * 20, 1);
  });

  it("E-FAB-10 : la face retournée et le trou sont signalés", () => {
    expect(diagnostic("face-retournee").retournees).toHaveLength(1);
    const ouvert = diagnostic("bord-libre");
    expect([ouvert.solide, ouvert.bords.length, ouvert.trous.length]).toEqual([false, 4, 1]);
  });

  // Écart déclaré : l'import soude la jonction en T et compte un triangle ignoré, le diagnostic ne la nomme pas.
  it.fails("E-FAB-10 (écart) : la jonction en T est signalée", () => {
    const d = diagnostic("jonction-en-t");
    expect(d.bords.length + d.multiples.length + d.bordsProches.length).toBeGreaterThan(0);
  });

  it("E-FAB-11 : au 1:100, le mur de 2 mm passe et le garde-corps de 0,5 mm est en alerte", () => {
    const r = epaisseursImpression(maillagesPourImpression(importer("fabrication/E-FAB-11-maquette.obj"), "tout"), 100, 0.8);
    if (!r.ok) throw new Error(r.raison);
    const minimum = (nom: string) => { const f = r.objets.find((o) => o.nom === nom)!.faces; return [Math.min(...f.map((x) => x.mm ?? Infinity)), f.some((x) => x.fine)] as const; };
    expect(minimum("Mur")[0]).toBeCloseTo(2, 6);
    expect(minimum("Mur")[1]).toBe(false);
    expect(minimum("Garde_corps")[0]).toBeCloseTo(0.5, 6);
    expect(minimum("Garde_corps")[1]).toBe(true);
  });

  it("E-FAB-12 : loin de l'origine, les sommets du caisson gardent leur place à 1 µm", () => {
    const sommets = (cas: string) => { const p = maillagesPourImpression(importer(`fabrication/E-FAB-12-caisson-${cas}.obj`), "tout")[0]!.positions; return Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]); };
    const [proche, loin] = [sommets("origine"), sommets("loin")];
    expect(loin).toHaveLength(proche.length);
    for (const p of proche) expect(Math.min(...loin.map((q) => Math.hypot(q[0]! - 712345.678 - p[0]!, q[1]! - 6612123.456 - p[1]!, q[2]! - p[2]!)))).toBeLessThanOrEqual(1e-6);
  });
});

it("E-FAB-13 : les cent points du semis sont lus, et leur plan a 2 % de pente à 0,1 mm près", () => {
  const n = lireXyz(lire("fabrication/E-FAB-13-semis.xyz"), "xyz");
  expect([n.nombre, n.origine]).toEqual([100, { x: 712000, y: 6612000, z: 100 }]);
  const plan = ajusterPlan(Array.from({ length: n.nombre }, (_, i) => v3(n.points[3 * i]!, n.points[3 * i + 1]!, n.points[3 * i + 2]!)));
  if (!plan.ok) throw new Error(plan.erreur);
  expect(-plan.normale.x / plan.normale.z).toBeCloseTo(0.02, 6);
  expect(plan.ecartMax).toBeLessThanOrEqual(1e-4);
});
