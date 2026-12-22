import { describe, expect, it } from "vitest";
import {
  applyStudioCommands, exportStudioIfc, newStudioDocument, quantitesStudio, STUDIO_SANS_NIVEAU, studioIfcSummary, studioOuvrageEstime, studioRapportFidelite,
  studioSuperpositions, studioVueNiveau, validateStudioDocument, type StudioCommand, type StudioCorpsFerme, type StudioDocument, type StudioOuvrage, type StudioPoint3,
} from "../index.js";
import { studioEffetsCommande, studioRelations } from "./cmd/effets.js";

/** Boîte fermée, faces vers l'extérieur ; `tour` la fait pivoter autour de son coin. */
function boite(x: number, y: number, z: number, l: number, p: number, h: number, tour = 0): { sommets: StudioPoint3[]; faces: [number, number, number][] } {
  const sommets = [0, h].flatMap((dz) => [[0, 0], [l, 0], [l, p], [0, p]].map(([a, b]) => ({ x: x + a! * Math.cos(tour) - b! * Math.sin(tour), y: y + a! * Math.sin(tour) + b! * Math.cos(tour), z: z + dz })));
  return { sommets, faces: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] };
}
const corps = (id: string, b: ReturnType<typeof boite>, volume: number): StudioCorpsFerme => ({ id, ...b, volume });
const creer = (id: string, ouvrage: StudioOuvrage | null, b = boite(0, 0, 0, 1, 1, 1), plus: object = {}): StudioCommand => ({ toolId: "studio.subdivision.creer", params: { id, type: "surface-subdivision", ...(ouvrage ? { ouvrage } : {}), ...b, niveau: 0, ...plus } });
const oeuvre = (nom: string, classe: string | null = null, type: string | null = null): StudioOuvrage => ({ nom, classe, type });
const doc = (...c: StudioCommand[]): StudioDocument => applyStudioCommands(newStudioDocument("d"), c);
const refus = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return "accepté"; };

describe("IP-4a : ouvrage, volume fermé nommé et classé à la source", () => {
  it("garde le nom, la classe et le type déclarés ; une classe absente reste absente", () => {
    const d = doc(creer("a", oeuvre("Garde-corps B", "IfcRailing", "GC (estimé)")), creer("b", oeuvre("Garde-corps C")));
    expect(d.subdivisions!.map((s) => s.ouvrage)).toEqual([{ nom: "Garde-corps B", classe: "IfcRailing", type: "GC (estimé)" }, { nom: "Garde-corps C", classe: null, type: null }]);
    expect(validateStudioDocument(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it("refuse une forme ouverte, retournée, subdivisée, un nom vide, une classe qui n'en est pas une", () => {
    const b = boite(0, 0, 0, 1, 1, 1);
    expect(refus(() => doc(creer("a", oeuvre("X"), { ...b, faces: b.faces.slice(0, 10) })))).toContain("volume fermé");
    expect(refus(() => doc(creer("a", oeuvre("X"), { ...b, faces: b.faces.map(([i, j, k]) => [i, k, j] as [number, number, number]) })))).toContain("volume positif");
    expect(refus(() => doc(creer("a", oeuvre("X"), b, { niveau: 1 })))).toContain("volume exact");
    expect(refus(() => doc(creer("a", oeuvre(" "))))).toContain("nom non vide");
    expect(refus(() => doc(creer("a", oeuvre("X", "Garde-corps"))))).toContain("classe IFC déclarée");
    expect(refus(() => doc({ toolId: "studio.subdivision.creer", params: { ...(creer("a", null).params as object), ouvrage: { nom: "X", classe: null, type: null, prix: 3 } } } as unknown as StudioCommand))).not.toBe("accepté");
    // La même forme ouverte, sans déclaration d'ouvrage, reste une forme ordinaire.
    expect(doc(creer("a", null, { ...b, faces: b.faces.slice(0, 10) })).subdivisions).toHaveLength(1);
  });
  it("suit son niveau : déplacé avec lui, détaché quand il est retiré, filtré dans la vue par niveau", () => {
    const niveau = (cote: number): StudioCommand => ({ toolId: "studio.niveau.definir", params: { id: "n1", nom: "R+1", cote } });
    expect(refus(() => doc(creer("a", oeuvre("X"), undefined, { niveauId: "n1" })))).toContain("niveau introuvable");
    const d = doc(niveau(3), creer("a", oeuvre("A"), boite(0, 0, 3, 1, 1, 1), { niveauId: "n1" }), creer("b", oeuvre("B")));
    const haut = applyStudioCommands(d, [niveau(4.5)]);
    expect(haut.subdivisions!.map((s) => Math.min(...s.sommets.map((p) => p.z)))).toEqual([4.5, 0]);
    const detache = applyStudioCommands(d, [{ toolId: "studio.dessin.supprimer", params: { ids: ["n1"] } }]);
    expect(detache.subdivisions!.map((s) => s.niveauId)).toEqual([undefined, undefined]);
    expect(detache.subdivisions![0]!.sommets).toEqual(d.subdivisions![0]!.sommets);
    expect(studioRelations(d)).toContainEqual({ de: "a", vers: "n1", nature: "niveau" });
    expect(studioVueNiveau(d, "n1", { libres: "masquer" }).subdivisions!.map((s) => s.id)).toEqual(["a"]);
    expect(studioVueNiveau(d, "n1").subdivisions!.map((s) => s.id)).toEqual(["a", "b"]);
    expect(studioVueNiveau(d, STUDIO_SANS_NIVEAU).subdivisions!.map((s) => s.id)).toEqual(["b"]);
  });
  it("ne se solidifie pas : il sortirait des quantités", () => {
    const d = doc(creer("a", oeuvre("X"))), resultat = { moteur: "occt-wasm" as const, versionMoteur: "1.0.0", empreinte: "0".repeat(16), brep: "x", volume: 1, aire: 6, faces: 6, solides: 1, maillage: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] } };
    expect(refus(() => applyStudioCommands(d, [{ toolId: "studio.subdivision.solidifier", params: { id: "e", subdivision: "a", resultat } }]))).toContain("déjà un volume exact");
  });
});

describe("IP-4a : quantités des ouvrages, à part", () => {
  const d = doc(
    { toolId: "studio.architecture.mur", params: { id: "m", type: "wall", axis: [{ x: 20, y: 0 }, { x: 24, y: 0 }], thickness: 0.2, height: 2.5, base: 0, justification: "center" } },
    creer("g1", oeuvre("GC 1", "IfcRailing"), boite(0, 0, 0, 1, 1, 1)), creer("g2", oeuvre("GC 2 (estimé)", "IfcRailing"), boite(5, 0, 0, 2, 1, 1)),
    creer("p1", oeuvre("Rés. 1", "IfcBuildingElementProxy", "Réservation proposée (estimé)"), boite(0, 5, 0, 1, 1, 1)), creer("p2", oeuvre("Caniveau", "IfcBuildingElementProxy", "Caniveau"), boite(5, 5, 0, 3, 1, 1)),
    creer("s1", oeuvre("Palier"), boite(0, 10, 0, 4, 1, 1)), creer("forme", null, boite(0, 15, 0, 9, 1, 1)),
  );
  it("un total par classe ; aucun pour l'objet générique, détaillé par type déclaré ; « estimé » gardé au total", () => {
    const o = quantitesStudio(d).ouvrages!;
    expect(o.ouvrages.map((x) => [x.objetId, +x.volume.toFixed(9), x.estime])).toEqual([["g1", 1, false], ["g2", 2, true], ["p1", 1, true], ["p2", 3, false], ["s1", 4, false]]);
    expect(o.groupes.map((g) => [g.classe, g.nombre, g.estimes, g.volume === null ? null : +g.volume.toFixed(9)])).toEqual([["IfcRailing", 2, 1, 3], ["IfcBuildingElementProxy", 2, 1, null], [null, 1, 0, 4]]);
    expect(o.groupes[1]!.types.map((t) => [t.type, t.nombre, t.estimes, +t.volume.toFixed(9)])).toEqual([["Réservation proposée (estimé)", 1, 1, 1], ["Caniveau", 1, 0, 3]]);
  });
  it("n'entrent ni dans les objets ni dans un total ; un document sans ouvrage n'en parle pas", () => {
    const q = quantitesStudio(d);
    expect(q.objets.map((x) => x.objetId)).toEqual(["m"]);
    expect(q.totaux.find((t) => t.grandeur === "volume")!.valeur).toBeCloseTo(2, 9);
    expect(quantitesStudio(doc(creer("forme", null)))).not.toHaveProperty("ouvrages");
  });
  it("« estimé » est lu tel qu'écrit, jamais déduit", () => {
    const e = (nom: string, type: string | null = null) => studioOuvrageEstime({ nom, type });
    expect([e("Trappe", "Trappe (estimé)"), e("Hauteur estimée"), e("Volumes ESTIMÉS"), e("Estimation à faire"), e("Trappe", "à dimensionner"), e("Sous-estimément")]).toEqual([true, true, true, false, false, false]);
  });
  it("« non estimé » et « sous-estimé » ne sont pas « estimé »", () => {
    const e = (nom: string, type: string | null = null) => studioOuvrageEstime({ nom, type });
    for (const t of ["Trappe non estimée", "Trappe (non estimé)", "NON ESTIMÉ", "Non-estimé", "pas encore estimé", "volume jamais estimé", "n’est plus estimé", "Sous-estimé", "surestimée", "ni mesuré ni estimé"]) expect([t, e(t), e("Trappe", t)]).toEqual([t, false, false]);
    for (const t of ["Trappe (estimé)", "non porteur, estimé", "Poteau non porteur (estimé)", "Non estimé en plan, estimé en coupe", "estimé"]) expect([t, e(t), e("Trappe", t)]).toEqual([t, true, true]);
  });
  it("une modification d'ouvrage périme le métré", () => {
    const s = d.subdivisions![0]!, apres = applyStudioCommands(d, [{ toolId: "studio.surface.modifier", params: { ...s, sommets: s.sommets.map((p) => ({ ...p, z: p.z * 2 })) } }]);
    expect(quantitesStudio(apres).ouvrages!.ouvrages[0]!.volume).toBeCloseTo(2, 9);
    expect(studioEffetsCommande(d, apres, [], { revisionBase: "r1", revisionSortie: "r2", source: "test", auteurId: "u", requestId: null }).domainesInvalides).toContain("quantites");
  });
});

describe("IP-4a : superpositions entre ouvrages", () => {
  const cherche = (...c: StudioCorpsFerme[]) => studioSuperpositions(c);
  it("superposé en entier, inclus, partiel : volume commun exact", () => {
    const a = corps("a", boite(0, 0, 0, 2, 2, 2), 8);
    expect(cherche(a, corps("b", boite(0, 0, 0, 2, 2, 2), 8)).superpositions).toEqual([{ a: "a", b: "b", volume: expect.closeTo(8, 9), etendue: "entier" }]);
    expect(cherche(a, corps("b", boite(0.5, 0.5, 0.5, 1, 1, 1), 1)).superpositions).toEqual([{ a: "a", b: "b", volume: expect.closeTo(1, 9), etendue: "inclus" }]);
    expect(cherche(a, corps("b", boite(1, 1, 1, 2, 2, 2), 8)).superpositions).toEqual([{ a: "a", b: "b", volume: expect.closeTo(1, 9), etendue: "partiel" }]);
    // Loin de l'origine et tourné : un carré de côté 2 et le même tourné de 45° autour de son centre ont en commun un octogone.
    const r = Math.SQRT2, t = corps("t", boite(5001, 5001 - r, 7, 2, 2, 2, Math.PI / 4), 8), c = corps("c", boite(5000, 5000, 7, 2, 2, 2), 8);
    expect(cherche(c, t).superpositions[0]!.volume).toBeCloseTo(2 * 8 * (Math.SQRT2 - 1), 6);
  });
  it("faces inclinées : deux coins posés tête-bêche ne se recouvrent pas, le même coin décalé si", () => {
    const coin = (id: string, dz: number): StudioCorpsFerme => ({ id, volume: 0.5, sommets: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [1, 0, 1], [1, 1, 1]].map(([x, y, z]) => ({ x: x!, y: y!, z: z! + dz })), faces: [[0, 2, 1], [0, 3, 2], [0, 1, 4], [1, 2, 5], [1, 5, 4], [2, 3, 5], [0, 4, 5], [0, 5, 3]] });
    const inverse: StudioCorpsFerme = { id: "i", volume: 0.5, sommets: [[0, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([x, y, z]) => ({ x: x!, y: y!, z: z! })), faces: [[0, 3, 4], [0, 4, 1], [2, 5, 4], [2, 4, 3], [0, 2, 3], [1, 4, 5], [0, 1, 5], [0, 5, 2]] };
    expect(cherche(coin("a", 0), inverse).superpositions).toEqual([]);
    expect(cherche(coin("a", 0), coin("b", 0.5)).superpositions[0]!.volume).toBeCloseTo(0.125, 9);
  });
  it("un contact, ou un volume commun sous 1 dm³ ou sous 1 % du plus petit, n'est pas signalé", () => {
    const a = corps("a", boite(0, 0, 0, 2, 2, 2), 8);
    expect(cherche(a, corps("b", boite(2, 0, 0, 2, 2, 2), 8)).superpositions).toEqual([]);
    expect(cherche(a, corps("b", boite(1.99, 0, 0, 2, 2, 2), 8)).superpositions).toEqual([]);
    expect(cherche(a, corps("b", boite(1.97, 0, 0, 2, 2, 2), 8)).superpositions).toHaveLength(1);
    expect(cherche(a, corps("b", boite(0, 0, 0, 0.09, 0.1, 0.1), 0.0009)).superpositions).toEqual([]);
  });
  it("au-delà du plafond de calcul, la paire est non évaluée, jamais « aucune superposition »", () => {
    const a = corps("a", boite(0, 0, 0, 2, 2, 2), 8), b = corps("b", boite(0, 0, 0, 2, 2, 2), 8), loin = corps("c", boite(50, 0, 0, 1, 1, 1), 1);
    expect(studioSuperpositions([a, b, loin], { couplesPaire: 3, couplesTotal: 100 })).toEqual({ superpositions: [], nonEvaluees: 1 });
    expect(studioSuperpositions([a, b, loin], { couplesPaire: 100, couplesTotal: 3 })).toEqual({ superpositions: [], nonEvaluees: 1 });
  });
});

describe("IP-4a : export IFC", () => {
  const d = doc(
    { toolId: "studio.niveau.definir", params: { id: "n1", nom: "R+1", cote: 3 } },
    creer("g1", oeuvre("Garde-corps d'accès", "IfcRailing", "GC"), boite(0, 0, 3, 1, 1, 1), { niveauId: "n1" }), creer("t", oeuvre("Ascenseur", "IfcTransportElement"), boite(3, 0, 0, 1, 1, 1)),
    creer("s", oeuvre("Palier"), boite(6, 0, 0, 1, 1, 1)), creer("forme", null, boite(9, 0, 0, 1, 1, 1)),
  );
  const texte = exportStudioIfc(d, { studyName: "Étude", variantName: "V1", timestamp: "2026-12-22T10:00:00" });
  it("classe déclarée, nom, type et étage ; sans classe : objet générique, dit tel quel", () => {
    expect(texte).toMatch(/=IFCRAILING\('[^']+',\$,'Garde-corps d''acc\\X2\\00E8\\X0\\s','[^']*','GC',#\d+,#\d+,'g1',\.NOTDEFINED\.\);/);
    expect(texte.match(/IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(2);
    expect(texte).toContain("IFCPROPERTYSINGLEVALUE('SourceClass',$,IFCLABEL('IfcTransportElement'),$)");
    expect(texte.match(/IFCTRIANGULATEDFACESET\(#\d+,\$,\.T\.,/g)).toHaveLength(3);
    const garde = /#(\d+)=IFCRAILING/.exec(texte)![1], etage = /#(\d+)=IFCBUILDINGSTOREY\('[^']+',\$,'R\+1'/.exec(texte)![1];
    expect(texte).toMatch(new RegExp(`IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^;]*\\(#${garde}\\),#${etage}\\);`));
  });
  it("volée, palier, rampe et volée de rampe : leur entité, leur nombre d'attributs IFC4X3, le palier en LANDING", () => {
    const classes = ["IfcStairFlight", "IfcSlab.LANDING", "IfcSlab", "IfcRamp", "IfcRampFlight"];
    const p = doc(...classes.map((c, i) => creer(`p${i}`, oeuvre(`Pièce ${i}`, c), boite(3 * i, 0, 0, 1, 1, 1))));
    const t = exportStudioIfc(p, { studyName: "Étude", variantName: "V1", timestamp: "2026-12-22T10:00:00" });
    const fin = (i: number) => new RegExp(`=(IFC[A-Z]+)\\([^;]*,'p${i}',([^;]*)\\);`).exec(t)!.slice(1);
    expect(classes.map((_, i) => fin(i))).toEqual([["IFCSTAIRFLIGHT", "$,$,$,$,.NOTDEFINED."], ["IFCSLAB", ".LANDING."], ["IFCSLAB", ".NOTDEFINED."], ["IFCRAMP", ".NOTDEFINED."], ["IFCRAMPFLIGHT", ".NOTDEFINED."]]);
    expect(quantitesStudio(p).ouvrages!.groupes.map((g) => [g.classe, g.nombre]).sort()).toEqual(classes.map((c) => [c, 1]).sort());
    for (const c of ["IfcSlab.ROOF", "IfcRamp.LANDING", "IfcSlab.LANDING.X", ".LANDING"]) expect(refus(() => doc(creer("a", oeuvre("X", c))))).toContain("classe IFC déclarée");
  });
  it("les formes sans déclaration restent hors IFC, et comptées ; la fidélité le dit", () => {
    expect(studioIfcSummary(d).ouvrages).toBe(3);
    expect(texte).toContain("IFCPROPERTYSINGLEVALUE('SubdivisionSurfacesNotExported',$,IFCINTEGER(1),$)");
    expect(studioRapportFidelite(d, "ifc").lignes.filter((l) => l.categorie === "subdivisions").map((l) => [l.raison, l.statut, l.nombre]).sort()).toEqual([
      ["ouvrage-en-classe", "exact", 2], ["ouvrage-en-generique", "approche", 1], ["surface-subdivision-hors-export", "non-couvert", 1]]);
  });
});
