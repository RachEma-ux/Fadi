/** (PL2-014) Rampe du sous-sol et mains courantes de P.118 : altitudes de chaque sommet lues, rampe écrite en IfcRamp. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { altitudesSommets, penteSommets, suivreAltitudes } from "./altitudes-sommets.js";
import { verifierModele } from "./archive.js";
import { effetsVides } from "./commandes/base.js";
import { appliquerLot, CONTRAT_COMMANDES, transformerOccurrence } from "./commandes/index.js";
import { exporterIfc } from "./echanges/ifc.js";
import { corpsDe } from "./interferences.js";
import { objetsDeClasse, type ModeleAtelier, type Occurrence } from "./modele.js";
import { maillageObjet } from "./projection/maillage.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";

const JEU = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const { modele } = importerModeleNatif(JEU);
type Pt = { x: number; y: number };
type Solide = Occurrence<"solide">;
const solide = (id: string, m: ModeleAtelier = modele) => m.objets[id] as Solide;
const altitudes = (o: Solide, m = modele) => {
  const z = maillageObjet(m, o)!.positions.filter((_, i) => i % 3 === 2);
  return [Math.min(...z), Math.max(...z)].map((v) => Math.round(v * 1e4) / 1e4);
};
const ifc = (m: ModeleAtelier) => exporterIfc(m, { projet: { id: "p118", code: "P118", nom: "P118" }, revision: 1, horodatage: "2026-12-25T00:00:00.000Z" });
const avec = (o: Solide): ModeleAtelier => ({ ...modele, objets: { ...modele.objets, [o.id]: o } });

describe("altitudes par sommet", () => {
  it("la rampe monte de −3,20 à ±0,00, comme l'écrivent les textes du plan, et sa descente fait 14,55 %", () => {
    expect(altitudes(solide("EX118-RAMP-P20"))).toEqual([-3.4, -3.2]);
    expect(altitudes(solide("EX118-RAMP-P00"))).toEqual([-0.2, 0]);
    expect(altitudes(solide("EX118-RAMP-P10"))).toEqual([-3.2545, -0.1455]);
    const p10 = solide("EX118-RAMP-P10");
    expect(penteSommets(p10.params.contour, altitudesSommets(p10) as never)).toBeCloseTo(14.545, 2);
  });
  it("rives et garde-corps suivent la face haute déclarée", () => {
    expect(altitudes(solide("EX118-RAMP-P11"))).toEqual([-3.4045, 0.15]);
    expect(altitudes(solide("EX118-RAMP-P12"))).toEqual([0.15, 1.1]);
  });
  it("les 76 mains courantes sont en pente, aucune à plat", () => {
    const mains = objetsDeClasse(modele, "solide").filter((o) => o.params.nom?.endsWith("main courante") && altitudesSommets(o));
    expect(mains).toHaveLength(76);
    for (const o of mains) { const [bas, haut] = altitudes(o); expect(haut! - bas!).toBeGreaterThan(0.8); }
  });
  it("un solide incliné n'est pas jugé comme un corps droit dans les interférences", () => {
    expect(corpsDe(modele, solide("EX118-RAMP-P10"))).toEqual([]);
  });
});

describe("suivi des altitudes", () => {
  const p10 = solide("EX118-RAMP-P10");
  const suivre = (o: Solide) => solide(o.id, suivreAltitudes(modele, avec(o), { ...effetsVides(), modifies: [o.id] }).etat);
  it("déplacée ou retournée, la rampe garde ses altitudes", () => {
    for (const t of [{ type: "translation", dx: 5, dy: 2 }, { type: "miroir", a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }] as const)
      expect(altitudes(suivre(transformerOccurrence(p10, t as never) as Solide))).toEqual([-3.2545, -0.1455]);
  });
  it("étirée par une commande du dessin, ses altitudes sont relues sur la même pente", () => {
    const [a, b, c, d] = p10.params.contour as unknown as [Pt, Pt, Pt, Pt], v = { x: (d.x - a.x) / 2, y: (d.y - a.y) / 2 };
    const { etat } = appliquerLot(modele, { contract: CONTRAT_COMMANDES, requestId: "e", baseRevision: 1, label: "e", commands: [{ type: "transformer.etirerFenetre", params: { niveauId: "ss", ids: [p10.id], fenetre: [{ x: d.x - 0.3, y: d.y - 0.3 }, { x: c.x + 0.3, y: d.y - 0.3 }, { x: c.x + 0.3, y: c.y + 0.3 }, { x: d.x - 0.3, y: c.y + 0.3 }], dx: -v.x, dy: -v.y } }] });
    expect(solide(p10.id, etat).params.contour).not.toEqual([a, b, c, d]);
    expect(altitudes(solide(p10.id, etat), etat)).toEqual([-1.8, -0.1455]);
  });
  it("coupée à mi-longueur, elle garde sa pente et s'arrête à l'altitude du point de coupe", () => {
    const [a, b, c, d] = p10.params.contour as unknown as [Pt, Pt, Pt, Pt];
    const milieu = (p: Pt, q: Pt) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const o = suivre({ ...p10, params: { ...p10.params, contour: [a, b, milieu(b, c), milieu(a, d)] } } as Solide);
    expect(altitudes(o)).toEqual([-1.8, -0.1455]);
    expect(penteSommets(o.params.contour, altitudesSommets(o) as never)).toBeCloseTo(14.545, 2);
  });
  const jouer = (m: ModeleAtelier, type: string, params: Record<string, unknown>, id: string) =>
    appliquerLot(m, { contract: CONTRAT_COMMANDES, requestId: type, baseRevision: 1, label: type, commands: [{ type, params, cibles: [id] }] });
  it("une copie décalée relit sa propre rampe, jamais l'original resté ailleurs", () => {
    const copie = jouer(modele, "transformer.copier", { dx: 40, dy: 0 }, p10.id), idCopie = copie.effets.crees[0]!;
    const decaler = (m: ModeleAtelier, id: string) => {
      const r = jouer(m, "transformer.decaler", { distance: { value: 0.2, unit: "m" }, cote: "exterieur" }, id);
      return altitudes(solide(r.effets.crees[0]!, r.etat), r.etat);
    };
    expect(decaler(modele, p10.id)).toEqual([-3.2836, -0.1164]);
    expect(decaler(copie.etat, idCopie)).toEqual([-3.2836, -0.1164]);
    // Copie et original décalés ensemble : chacun relit le sien.
    const deux = appliquerLot(copie.etat, { contract: CONTRAT_COMMANDES, requestId: "d2", baseRevision: 1, label: "d2", commands: [{ type: "transformer.decaler", params: { distance: { value: 0.2, unit: "m" }, cote: "exterieur" }, cibles: [p10.id, idCopie] }] });
    for (const id of deux.effets.crees) expect(altitudes(solide(id, deux.etat), deux.etat)).toEqual([-3.2836, -0.1164]);
  });
  it("une échelle ne change que le plan, quel que soit le point fixe : chaque sommet garde son altitude", () => {
    for (const [x, facteur, facteurY] of [[0, 1, 2], [0, 2, 1], [1000, 1, 1.1], [1000, 2, 2]] as const) {
      const r = jouer(modele, "transformer.echelle", { centre: { x, y: 0, frame: "local", unit: "m" }, facteur, facteurY }, p10.id);
      expect(altitudes(solide(p10.id, r.etat), r.etat)).toEqual([-3.2545, -0.1455]);
    }
  });
  it("refusée dans un bloc, où elle deviendrait plate ; refusée aussi, une hauteur que la face haute déclarée ne suit pas", () => {
    expect(() => jouer(modele, "bloc.definir", { nom: "Rampe", pointDeBase: { x: 0, y: 0, frame: "local", unit: "m" }, cibles: [p10.id] }, p10.id)).toThrow(/solide en pente refusé dans un bloc/);
    const hauteur = (id: string) => jouer(modele, "objet.modifier", { id, params: { hauteur: { value: 5, unit: "m" } } }, id);
    expect(() => hauteur("EX118-RAMP-P11")).toThrow(/la hauteur ne la change pas/);
    expect(altitudes(solide(p10.id, hauteur(p10.id).etat), hauteur(p10.id).etat)).toEqual([-3.2545, 4.6545]);
  });
  it("altitudes qui ne décrivent plus le contour : non évaluées, aucun corps à plat, dit au rapport", () => {
    const o = { ...p10, proprietes: { ...p10.proprietes, "natif:vertexOffsets": { ...p10.proprietes["natif:vertexOffsets"]!, valeur: [1, 2] } } } as Solide;
    expect(altitudesSommets(o)).toBe("non-evaluees");
    expect(maillageObjet(avec(o), o)).toBeNull();
    const r = ifc(avec(o));
    expect(r.contenu).not.toContain("IFCRAMP(");
    expect(JSON.stringify(r.rapport)).toContain("altitudes des sommets non évaluées");
  });
});

it("un projet déjà enregistré s'ouvre sans changer d'un octet : seul le corps calculé change", () => {
  const lu = verifierModele(JSON.parse(JSON.stringify(modele)));
  if (!lu.ok) throw new Error("modèle refusé");
  const enregistre = JSON.stringify(lu.modele);
  for (const o of Object.values(lu.modele.objets)) maillageObjet(lu.modele, o);
  ifc(lu.modele);
  expect(JSON.stringify(lu.modele) === enregistre).toBe(true);
  // Aucune commande n'est produite ; une commande étrangère à la rampe ne la touche pas.
  const mur = objetsDeClasse(modele, "mur")[0]!;
  const { etat, effets } = appliquerLot(modele, { contract: CONTRAT_COMMANDES, requestId: "m", baseRevision: 1, label: "m", commands: [{ type: "propriete.definir", params: { id: mur.id, nom: "note", valeur: "x" } }] });
  expect(effets.modifies).toEqual([mur.id]);
  expect(etat.objets["EX118-RAMP-P10"]).toBe(modele.objets["EX118-RAMP-P10"]);
});

it("l'IFC réunit volées et paliers de la rampe sous un IfcRamp ; ses garde-corps sont des IfcRailing", () => {
  const { contenu } = ifc(modele);
  const nb = (t: string) => contenu.split(`=${t}(`).length - 1;
  expect([nb("IFCRAMP"), nb("IFCRAMPFLIGHT"), contenu.match(/\.LANDING\./g)?.length, nb("IFCRAILING")]).toEqual([1, 3, 3, 9]);
  const rampe = contenu.match(/#(\d+)=IFCRAMP\([^\n]*'Rampe sous-sol'/)![1]!;
  const lien = contenu.split("\n").find((l) => l.includes("=IFCRELAGGREGATES(") && l.includes(`#${rampe},(`))!;
  expect(lien.split(`#${rampe},(`)[1]!.split(",")).toHaveLength(6);
});

it("une seconde rampe du même calque, posée ailleurs, est un second IfcRamp", () => {
  const ids = objetsDeClasse(modele, "solide").filter((o) => o.params.role === "basement-ramp").map((o) => o.id);
  const { etat } = appliquerLot(modele, { contract: CONTRAT_COMMANDES, requestId: "r2", baseRevision: 1, label: "r2", commands: [{ type: "transformer.copier", params: { dx: 60, dy: 0 }, cibles: ids }] });
  const { contenu } = ifc(etat);
  expect(contenu.split("=IFCRAMP(").length - 1).toBe(2);
  expect(new Set([...contenu.matchAll(/=IFCRAMP\('([^']+)'/g)].map((x) => x[1])).size).toBe(2);
});
