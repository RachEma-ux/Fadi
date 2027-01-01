/**
 * B03 : garde-corps et rampes avec leur classe et leur type prédéfini (FAA-279), appareils et câbles électriques écrits sans
 * corps supposé (FAB-466), dans les trois schémas.
 */
import { describe, expect, it } from "vitest";
import { cibleAppareilMur, poserAppareilMur } from "./appareils-electriques.js";
import { poserGardeCorps } from "./garde-corps.js";
import { effacerEntites, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, type Modele } from "./geometrie-libre.js";
import { lireStep, listeDe, nombreDe, refDe, refsDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import { SCHEMAS_IFC, classeModifiable, classerObjetIfc, classesAExporter, classeurIfc, controlerAvantEmissionIfc, exporterIfcStructure, relireIfcStructure, type SchemaIfc } from "./ifc-structure.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserRampe, rangerPoint } from "./rampes.js";
import { creerCircuit } from "./reseaux-electriques.js";
import { poserCable } from "./trace-cables.js";
import { v3, type Vec3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const OPTIONS = { georef: false, nom: "Essai", maintenant: new Date("2026-12-25T17:00:00Z"), reference: null };
const lire = (m: Modele, schema: SchemaIfc) => {
  const x = exporterIfcStructure(m, { ...OPTIONS, schema });
  const relu = relireIfcStructure(x, schema, x.contenu);
  expect(relu.ecarts).toEqual([]);
  const E = lireStep(x.contenu).entites;
  const tous = [...E.values()];
  return { x, E, type: (t: string) => tous.filter((e) => e.type === t) };
};
const fin = (e: EntiteIfcStep | undefined) => (e ? /,([^,]*)$/.exec(e.args.map((a) => JSON.stringify(a)).join(","))![1]! : "");

/** Rez à 0 et entrée à +0,60, sols finis nuls. */
function site() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Entrée", altitude: 0.6, hauteur: 2.8 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  return { m, rez: a.id, entree: b.id };
}
/** Points cliqués, rangés comme le fait l'outil : dans l'axe du palier ou à angle droit. */
const rampe = (clics: readonly Vec3[]) => {
  const s = site();
  const points = clics.slice(2).reduce<Vec3[]>((p, c) => [...p, rangerPoint(p, { largeur: 1.2, palier: 1.4 }, c)!], [...clics.slice(0, 2)]);
  const r = ok(poserRampe(s.m, points, { depart: s.rez, arrivee: s.entree, largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 }));
  return { m: r.modele, occurrence: r.modele.annotations!.rampes![r.id]!.occurrence };
};
const GC = { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 };
const gardeCorps = () => {
  const s = site();
  const r = ok(poserGardeCorps(s.m, { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0), v3(3, 4, 0)] }, GC, s.rez));
  return { m: r.modele, occurrence: r.modele.annotations!.gardeCorps![r.id]!.occurrence };
};

describe("FAA-279 : garde-corps et rampes à l'export IFC", () => {
  it.each(SCHEMAS_IFC)("%s : un garde-corps part en IfcRailing, avec son type et sa longueur, sans rien choisir à la main", (schema) => {
    const { m, occurrence } = gardeCorps();
    expect(classeurIfc(m)(occurrence)).toEqual({ classe: "IfcRailing", origine: "garde-corps", ramenee: false, forme: "GUARDRAIL" });
    const { x, type } = lire(m, schema);
    expect(type("IFCRAILING")).toHaveLength(1);
    expect(fin(type("IFCRAILING")[0])).toContain("GUARDRAIL");
    expect(x.classes).toEqual({ IfcRailing: 1 });
    expect(x.generiques).toBe(0);
    const q = type("IFCELEMENTQUANTITY");
    expect(q.map((e) => texteDe(e.args[2]))).toEqual([schema === "IFC2X3" ? "BaseQuantities" : "Qto_RailingBaseQuantities"]);
    expect(nombreDe(type("IFCQUANTITYLENGTH")[0]!.args[3])).toBeCloseTo(7, 9);
    expect(controlerAvantEmissionIfc(m, { schema, georef: false, reference: null }).some((c) => c.cle === "generiques")).toBe(false);
  });

  it("la classe choisie à la main l'emporte, « générique » compris ; un nom de type rend le type d'utilisateur", () => {
    const { m, occurrence } = gardeCorps();
    expect(classeModifiable(m, occurrence)).toBe(true);
    const autre = ok(classerObjetIfc(m, occurrence, "IfcMember", "")).modele;
    expect(lire(autre, "IFC4").x.classes).toEqual({ IfcMember: 1 });
    const generique = ok(classerObjetIfc(m, occurrence, "IfcBuildingElementProxy", "")).modele;
    expect(lire(generique, "IFC4").x.classes).toEqual({ IfcBuildingElementProxy: 1 });
    const nomme = lire(ok(classerObjetIfc(m, occurrence, "IfcRailing", "GC inox")).modele, "IFC4").type("IFCRAILING")[0]!;
    expect(texteDe(nomme.args[4])).toBe("GC inox");
    expect(fin(nomme)).toContain("USERDEFINED");
    // La même classe choisie sans nom de type garde ce que la fiche établit.
    expect(fin(lire(ok(classerObjetIfc(m, occurrence, "IfcRailing", "")).modele, "IFC4").type("IFCRAILING")[0])).toContain("GUARDRAIL");
  });

  it.each(SCHEMAS_IFC)("%s : la forme en plan d'une rampe donne son type ; une forme que la norme ne nomme pas reste sans type", (schema) => {
    const formes: readonly (readonly [string, readonly Vec3[]])[] = [
      ["STRAIGHT_RUN_RAMP", [v3(0, 0, 0), v3(5, 0, 0)]],
      ["TWO_STRAIGHT_RUN_RAMP", [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]],
      ["QUARTER_TURN_RAMP", [v3(0, 0, 0), v3(5, 0, 0), v3(5.7, 5, 0)]],
      ["TWO_QUARTER_TURN_RAMP", [v3(0, 0, 0), v3(3, 0, 0), v3(3.7, 4, 0), v3(0, 4.7, 0)]],
      ["NOTDEFINED", [v3(0, 0, 0), v3(3, 0, 0), v3(3.7, 4, 0), v3(9, 4.7, 0)]],
    ];
    for (const [forme, points] of formes) {
      const { m, occurrence } = rampe(points);
      const { x, type } = lire(m, schema);
      expect(x.classes).toEqual({ IfcRamp: 1 });
      expect(fin(type("IFCRAMP")[0]), forme).toContain(forme);
      expect(classeurIfc(m)(occurrence)).toMatchObject({ classe: "IfcRamp", origine: "rampe" });
    }
  });
});

/** Un mur sur le rez, un circuit, trois appareils et un câble. */
function reseau() {
  const n = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const r = ok(poserMurs(n.modele, [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
  const mur = r.modele.annotations!.murs![r.ids[0]!]!;
  let m = ok(modifierSolFini(rattacherOccurrencesNiveau(r.modele, [mur.occurrence], n.id).modele, n.id, 0.05)).modele;
  const c = ok(creerCircuit(m, { nom: "C1 Prises", tableau: "TD rez", cable: "3G2,5" }));
  m = c.modele;
  const poser = (genre: "prise" | "interrupteur" | "tableau" | "boite" | "luminaire", x: number, element: boolean) => {
    const p = cibleAppareilMur(m, v3(x, 0.1, 0.35))!;
    const a = ok(poserAppareilMur(m, { genre, element: element ? { id: "p1", version: 2, nom: "Prise 2P+T", largeur: 0.08, hauteur: 0.09 } : null, circuit: genre === "boite" ? null : c.id, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 }, "#e0a100"));
    m = a.modele;
    return a.id;
  };
  const ids = [poser("prise", 1, true), poser("interrupteur", 2, false), poser("tableau", 3, false), poser("boite", 4, false), poser("luminaire", 5, false)];
  const k = ok(poserCable(m, { circuit: c.id, depart: ids[0]!, arrivee: ids[1]!, passage: 0.15, reserve: null, coins: null }, "#e0a100"));
  return { m: k.modele, mur, ids, cable: k.id, niveau: n.id };
}
const ATTENDUES: Readonly<Record<SchemaIfc, readonly string[]>> = {
  IFC2X3: ["IFCFLOWTERMINAL", "IFCFLOWCONTROLLER", "IFCELECTRICDISTRIBUTIONPOINT", "IFCFLOWFITTING", "IFCFLOWTERMINAL", "IFCFLOWSEGMENT"],
  IFC4: ["IFCOUTLET", "IFCSWITCHINGDEVICE", "IFCELECTRICDISTRIBUTIONBOARD", "IFCJUNCTIONBOX", "IFCLIGHTFIXTURE", "IFCCABLESEGMENT"],
  IFC4X3_ADD2: ["IFCOUTLET", "IFCSWITCHINGDEVICE", "IFCDISTRIBUTIONBOARD", "IFCJUNCTIONBOX", "IFCLIGHTFIXTURE", "IFCCABLESEGMENT"],
};

describe("FAB-466 : appareils et câbles électriques à l'export IFC", () => {
  it.each(SCHEMAS_IFC)("%s : chaque genre a sa classe, sa place et son étage ; aucun corps n'est supposé", (schema) => {
    const { m } = reseau();
    const { x, E, type } = lire(m, schema);
    expect(x.electricite).toEqual({ appareils: 5, cables: 1, ecartes: 0 });
    expect(classesAExporter(m).electricite).toEqual(x.electricite);
    // Comptés à part : les objets et les classes de l'export n'en changent pas.
    expect(x.objets).toBe(1);
    expect(x.classes).toEqual({ IfcWall: 1 });
    const parNom = new Map([...E.values()].filter((e) => ATTENDUES[schema].includes(e.type)).map((e) => [texteDe(e.args[4]), e]));
    const ordre = ["Prise", "Interrupteur", "Tableau", "Boîte", "Luminaire", "Câble"];
    expect(ordre.map((n) => parNom.get(n)?.type)).toEqual(ATTENDUES[schema]);
    for (const n of ordre.slice(0, 5)) expect(refDe(parNom.get(n)!.args[6]), n).toBeNull();
    // Place de la prise : sur la face du mur, 0,30 au-dessus du sol fini.
    const axe = E.get(refDe(E.get(refDe(parNom.get("Prise")!.args[5])!)!.args[1])!)!;
    expect(listeDe(E.get(refDe(axe.args[0])!)!.args[0]).map(nombreDe)).toEqual([1, 0.1, 0.35]);
    expect(listeDe(E.get(refDe(axe.args[1])!)!.args[0]).map(nombreDe)).toEqual([0, 1, 0]);
    // Câble : un axe, et rien d'autre.
    const formes = refsDe(E.get(refDe(parNom.get("Câble")!.args[6])!)!.args[2]).map((r) => texteDe(E.get(r)!.args[1]));
    expect(formes).toEqual(["Axis"]);
    // Tous dans l'étage du mur.
    const contenances = type("IFCRELCONTAINEDINSPATIALSTRUCTURE");
    expect(contenances).toHaveLength(1);
    expect(refsDe(contenances[0]!.args[4])).toHaveLength(7);
    expect(E.get(refDe(contenances[0]!.args[5])!)!.type).toBe("IFCBUILDINGSTOREY");
    // Circuit : quatre appareils et le câble ; la boîte n'a pas de circuit.
    expect(type(schema === "IFC2X3" ? "IFCELECTRICALCIRCUIT" : "IFCDISTRIBUTIONCIRCUIT").map((e) => texteDe(e.args[2]))).toEqual(["C1 Prises"]);
    expect(refsDe(type("IFCRELASSIGNSTOGROUP")[0]!.args[4])).toHaveLength(5);
    if (schema === "IFC2X3") expect(type("IFCRELDEFINESBYTYPE")).toHaveLength(5);
  });

  it("propriétés : ce qui est saisi seulement ; longueur du câble mesurée sur son axe, réserve non saisie absente", () => {
    const { m, cable } = reseau();
    const { E, type } = lire(m, "IFC4");
    const jeux = type("IFCPROPERTYSET").map((j) => Object.fromEntries(refsDe(j.args[4]).map((r) => [texteDe(E.get(r)!.args[0]), JSON.stringify(E.get(r)!.args[2])])));
    const prise = jeux.find((j) => j["Repere"]?.includes("P1"))!;
    expect(Object.keys(prise)).toEqual(["Repere", "Circuit", "HauteurPose", "HauteurDepuis", "Element", "ElementVersion", "LargeurPlaque", "HauteurPlaque"]);
    const boite = jeux.find((j) => j["Repere"]?.includes("B1"))!;
    expect(Object.keys(boite)).toEqual(["Repere", "HauteurPose", "HauteurDepuis"]);
    const duCable = jeux.find((j) => "Depart" in j)!;
    expect(Object.keys(duCable)).toEqual(["Circuit", "DesignationCable", "Depart", "Arrivee", "RetombeePassage"]);
    const chemin = m.annotations!.cables![cable]!.chemin;
    const longueur = chemin.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - chemin[i]!.x, p.y - chemin[i]!.y, p.z - chemin[i]!.z), 0);
    expect(type("IFCQUANTITYLENGTH").map((q) => nombreDe(q.args[3]))).toEqual(expect.arrayContaining([expect.closeTo(longueur, 6)]));
  });

  it("mur effacé : les appareils sans place et leur câble ne sont pas écrits, et sont comptés", () => {
    const s = reseau();
    const autre = ok(poserMurs(s.m, [[v3(0, 9, 0), v3(6, 9, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
    const m = effacerEntites(autre, [s.mur.occurrence]).modele;
    const { x, type } = lire(m, "IFC4");
    expect(x.electricite).toEqual({ appareils: 0, cables: 0, ecartes: 6 });
    expect(type("IFCOUTLET")).toEqual([]);
    expect(type("IFCDISTRIBUTIONCIRCUIT")).toEqual([]);
  });

  it("hauteur non évaluée : l'appareil est écrit sans place, jamais au sol, et son câble sans axe ni longueur", () => {
    const s = reseau();
    const m = modifierAnnotations(s.m, (a) => { a.appareils[s.ids[0]!] = { ...a.appareils[s.ids[0]!]!, hauteur: null }; }).modele;
    const { type } = lire(m, "IFC4");
    expect(refDe(type("IFCOUTLET")[0]!.args[5])).toBeNull();
    expect(refDe(type("IFCCABLESEGMENT")[0]!.args[6])).toBeNull();
    expect(type("IFCELEMENTQUANTITY").map((q) => texteDe(q.args[2]))).not.toContain("Qto_CableSegmentBaseQuantities");
  });

  it("la relecture voit un appareil manquant ; une Planche sans réseau n'écrit rien de plus", () => {
    const { m } = reseau();
    const x = exporterIfcStructure(m, { ...OPTIONS, schema: "IFC4" });
    const ampute = x.contenu.split("\n").filter((l) => !/=IFCJUNCTIONBOX\(/.test(l)).join("\n");
    expect(relireIfcStructure(x, "IFC4", ampute).ecarts.map((e) => e.cle)).toContain("electricite");
    const sans = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
    expect(lire(sans, "IFC4").x.electricite).toBeUndefined();
  });
});
