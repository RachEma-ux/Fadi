import { describe, expect, it } from "vitest";
import { comparerDocumentsStudio } from "./comparaison.js";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioDocument, type StudioPolyline } from "./document-2d.js";
import { exportStudioDxf, exportStudioSvg } from "./export.js";
import { exportStudioIfc } from "./ifc.js";
import { studioLocauxMesures, studioNomLocalImporte, studioSurfaceLocal } from "./locaux-importes.js";
import { studioMettreAJourDepuisPlanche } from "./mise-a-jour-planche.js";
import { studioPlaceNomLocal } from "./objets/local-dessin.js";
import type { StudioLocal } from "./objets/local.js";
import { quantitesStudio } from "./quantites.js";
import { studioVueNiveau } from "./vue-niveau.js";

/** IP-4b : un local de la Planche est un objet de Studio, avec ce que la Planche en déclare. */
const M = "pl-7af4cdf3", RDC = `n1-${M}`, CALQUE = `calque-n1-${M}`, ID = `l12-${M}`;
const VIDE = [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }, { x: 1, y: 2 }];
const declare = (plus: Partial<StudioLocal> = {}): StudioLocal => ({ numero: "01", nom: "Séjour", usage: null, vides: [VIDE], base: 3, surfaceSource: 11, hauteur: 2.5, origineHauteur: "mesuree", ...plus });
const POINTS = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
const poser = (local: StudioLocal = declare(), id = ID, plus: object = {}): StudioCommand => ({ toolId: "studio.dessin.polyligne", params: { id, type: "polyline", layerId: CALQUE, niveauId: RDC, points: POINTS, closed: true, local, ...plus } });
const socle: StudioCommand[] = [
  { toolId: "studio.niveau.definir", params: { id: RDC, nom: "RDC", cote: 3 } },
  { toolId: "studio.calque.creer", params: { id: CALQUE, name: "RDC", visible: true, locked: false } },
];
const etude = (...l: StudioCommand[]): StudioDocument => applyStudioCommands(newStudioDocument("d"), [...socle, ...l]);
const lu = (d: StudioDocument, id = ID) => d.objects.find((o) => o.id === id) as StudioPolyline;
const ifc = (d: StudioDocument) => exportStudioIfc(d, { studyName: "Étude", variantName: "Variante", timestamp: "2026-12-22T10:00:00" });

describe("local : un contour, ses vides et sa déclaration", () => {
  it("garde ce que la Planche déclare, tel quel ; un document sans local ne change pas", () => {
    const d = etude(poser());
    expect(lu(d).local).toEqual(declare());
    expect(validateStudioDocument(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(studioNomLocalImporte(d, ID)).toBe("01 Séjour");
    expect(Object.keys(lu(etude({ toolId: "studio.dessin.polyligne", params: { id: "p", type: "polyline", points: POINTS, closed: true } }), "p"))).toEqual(["id", "type", "points", "closed"]);
  });

  it.each([
    ["contour ouvert", poser(declare(), ID, { closed: false })], ["hauteur sans origine", poser(declare({ origineHauteur: null }))], ["origine sans hauteur", poser(declare({ hauteur: null }))],
    ["hauteur nulle", poser(declare({ hauteur: 0 }))], ["nom vide", poser(declare({ nom: " " }))], ["champ inconnu", poser({ ...declare(), position: "x" } as never)], ["niveau inconnu", poser(declare(), ID, { niveauId: "absent" })],
  ])("refuse : %s", (_n, c) => expect(() => etude(c)).toThrow());

  it("un niveau ne se donne qu'à un local", () => {
    const { local: _l, ...sans } = poser().params as Record<string, unknown>;
    expect(() => etude({ toolId: "studio.dessin.polyligne", params: sans } as unknown as StudioCommand)).toThrow(/local/);
  });

  it("déplacé, tourné ou copié, ses vides le suivent ; il suit son niveau et s'en détache s'il est supprimé", () => {
    const d = etude(poser());
    const x = applyStudioCommands(d, [{ toolId: "studio.dessin.deplacer", params: { id: ID, dx: 10, dy: 0 } }] as never);
    expect(lu(x).local!.vides[0]![0]).toEqual({ x: 11, y: 1 });
    const c = applyStudioCommands(d, [{ toolId: "studio.dessin.copier", params: { ids: [ID], dx: 10, dy: 0, copies: 1, prefix: "copie" } }] as never);
    expect(lu(c, "copie-1-0")).toMatchObject({ niveauId: RDC, local: { nom: "Séjour" } });
    expect([ID, "copie-1-0"].map((i) => studioSurfaceLocal(lu(c, i)))).toEqual([11, 11]);
    expect(lu(applyStudioCommands(d, [{ toolId: "studio.niveau.definir", params: { id: RDC, nom: "RDC", cote: 4 } }])).local!.base).toBe(4);
    const s = lu(applyStudioCommands(d, [{ toolId: "studio.dessin.supprimer", params: { ids: [RDC] } }] as never));
    expect([s.niveauId, s.local!.base]).toEqual([undefined, 3]);
  });

  it("la vue d'un autre niveau ne le montre pas, même quand la géométrie libre est gardée", () => {
    const d = applyStudioCommands(etude(poser()), [{ toolId: "studio.niveau.definir", params: { id: "n2", nom: "Étage", cote: 6 } }]);
    expect([studioVueNiveau(d, "n2"), studioVueNiveau(d, RDC, { libres: "masquer" })].map((v) => v.objects.length)).toEqual([0, 1]);
  });
});

describe("local : mesures", () => {
  it("surface nette de ses vides, comparée à celle de la Planche ; hauteur et volume seulement si elle est donnée", () => {
    const d = etude(poser(), poser(declare({ numero: "02", vides: [], surfaceSource: 11.9, hauteur: null, origineHauteur: null }), "l2-" + M));
    expect(studioLocauxMesures(d).map((l) => [l.numero, l.surface, l.ecart === null ? null : Math.round(l.ecart * 100) / 100, l.volume])).toEqual([["01", 11, 0, 27.5], ["02", 12, 0.1, null]]);
    const q = quantitesStudio(d);
    expect(q.locaux).toMatchObject({ nombre: 2, surface: { valeur: 23 } });
    expect(q.totaux.filter((t) => t.grandeur === "surface" || t.grandeur === "volume")).toEqual([]);
    expect(q.objets.map((o) => o.valeurs.find((v) => v.grandeur === "volume"))).toMatchObject([{ valeur: 27.5 }, { valeur: null, motif: "hauteur-non-declaree" }]);
  });

  it("un vide sorti du contour après une modification : surface non évaluée, jamais une valeur fausse", () => {
    const d = etude(poser(declare(), ID, { points: [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 1.5, y: 3 }, { x: 0, y: 3 }] }));
    expect(studioLocauxMesures(d)[0]).toMatchObject({ surface: null, ecart: null, volume: null });
    expect(quantitesStudio(d).objets[0]!.valeurs.find((v) => v.grandeur === "surface")).toMatchObject({ valeur: null, motif: "vides-hors-contour" });
    expect(ifc(d)).toContain("'FootPrint','GeometricCurveSet'");
  });

  it("la comparaison de deux révisions dit que la déclaration a changé", () => {
    const r = comparerDocumentsStudio(etude(poser()), etude(poser(declare({ nom: "Salon" }))));
    expect(r.objets[0]).toMatchObject({ etat: "modifie", proprietes: ["local"] });
  });
});

describe("local : IFC", () => {
  it("IfcSpace agrégé à son étage, profil percé et hauteur ; origine de la hauteur dite ; rien d'inventé sans hauteur", () => {
    const t = ifc(etude(poser(), poser(declare({ numero: "02", nom: "Dépôt", usage: "Stock", vides: [], surfaceSource: 12, hauteur: null, origineHauteur: null }), "l2-" + M)));
    expect(t.match(/IFCSPACE\(/g)).toHaveLength(2);
    expect(t).toContain("IFCARBITRARYPROFILEDEFWITHVOIDS");
    expect(t).toMatch(/IFCEXTRUDEDAREASOLID\(#\d+,\$,#\d+,2\.5\)/);
    expect(t.match(/IFCEXTRUDEDAREASOLID\(/g)).toHaveLength(1);
    expect(t).toContain("IFCQUANTITYAREA('NetFloorArea',$,$,11.,$)");
    expect(t.match(/'Height',\$,\$/g)).toHaveLength(1);
    expect(t).toContain("IFCPROPERTYSINGLEVALUE('Usage',$,IFCLABEL('Stock'),$)");
    const etage = /#(\d+)=IFCBUILDINGSTOREY\('[^']+',\$,'RDC'/.exec(t)![1], espaces = [...t.matchAll(/#(\d+)=IFCSPACE/g)].map((m) => `#${m[1]}`).join(",");
    expect(t).toMatch(new RegExp(`IFCRELAGGREGATES\\([^#]*#${etage},\\(${espaces}\\)\\)`));
    expect(t).not.toContain("IFCRELCONTAINEDINSPATIALSTRUCTURE");
  });
});

describe("mise à jour d'une étude importée avant IP-4b", () => {
  const ANCIEN = `locaux-n1-${M}`;
  const avant = etude(
    { toolId: "studio.calque.creer", params: { id: ANCIEN, name: "Locaux RDC", visible: false, locked: false } },
    { toolId: "studio.dessin.polyligne", params: { id: ID, type: "polyline", layerId: ANCIEN, points: POINTS, closed: true } },
    { toolId: "studio.dessin.texte", params: { id: `l12-nom-${M}`, type: "text", layerId: ANCIEN, position: { x: 2, y: 1 }, height: 0.25, rotation: 0, content: "01 Séjour", justification: "center" } });
  const planche = etude(poser());

  it("le contour devient un local, le texte et le calque partent ; rien à trancher, même calque allumé dans Studio", () => {
    for (const studio of [avant, applyStudioCommands(avant, [{ toolId: "studio.calque.modifier", params: { id: ANCIEN, name: "Locaux RDC", visible: true, locked: false } }] as never)]) {
      const r = studioMettreAJourDepuisPlanche(avant, planche, studio);
      expect(r.desaccords).toEqual([]);
      expect(r.document).toEqual(planche);
      expect(r.suivra.find((c) => c.type === "local")).toMatchObject({ nom: "01 Séjour", niveau: "RDC", etat: "modifie" });
    }
  });

  it("un contour redessiné dans Studio garde son tracé ; un contour devenu volume reste un volume", () => {
    const points = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 3 }, { x: 0, y: 3 }];
    const redessine = applyStudioCommands(avant, [{ toolId: "studio.dessin.modifier", params: { ...lu(avant), points } }] as never);
    const r = studioMettreAJourDepuisPlanche(avant, planche, redessine);
    expect([lu(r.document).points, studioLocauxMesures(r.document)[0]!.ecart]).toEqual([points, 3]);
    const volume = validateStudioDocument({ ...avant, objects: [{ ...lu(avant), extrusion: { base: 0, height: 2 } }] });
    const v = studioMettreAJourDepuisPlanche(avant, planche, volume).document;
    expect([studioLocauxMesures(v).length, quantitesStudio(v).objets[0]!.nature]).toEqual([0, "prisme-polyligne"]);
  });

  it("un calque « Locaux » où Studio a dessiné reste", () => {
    const studio = applyStudioCommands(avant, [{ toolId: "studio.dessin.ligne", params: { id: "trait", type: "line", layerId: ANCIEN, start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } }, { toolId: "studio.calque.modifier", params: { id: ANCIEN, name: "Locaux RDC", visible: true, locked: false } }] as never);
    const r = studioMettreAJourDepuisPlanche(avant, planche, studio);
    expect([r.desaccords, r.document.layers!.some((l) => l.id === ANCIEN)]).toEqual([[], true]);
  });

  it("ce qui change ensuite dans la Planche se dit champ par champ", () => {
    const suite = etude(poser(declare({ nom: "Salon", hauteur: 2.8 })));
    const r = studioMettreAJourDepuisPlanche(planche, suite, planche);
    expect(r.suivra[0]!.proprietes).toEqual([{ nom: "local-nom", studio: "Séjour", planche: "Salon" }, { nom: "local-hauteur", studio: 2.5, planche: 2.8 }]);
  });
});

describe("local : plans exportés", () => {
  it("le nom reste dans la pièce, hors de ses vides ; SVG et DXF portent le contour, le vide et le nom", () => {
    const enL = { points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 10 }, { x: 0, y: 10 }], closed: true };
    const { position: p, largeur } = studioPlaceNomLocal(enL);
    expect(p.x > 0 && p.y > 0 && (p.y < 2 ? p.x < 10 : p.x < 2 && p.y < 10)).toBe(true);
    expect(largeur).toBe(10);
    const d = etude(poser()), svg = exportStudioSvg(d), dxf = exportStudioDxf(d);
    expect(svg).toContain(">01 Séjour</text>");
    expect(svg.match(/data-local-vide=/g)).toHaveLength(1);
    expect(dxf.match(/^POLYLINE\r?$/gm)).toHaveLength(2);
    expect(dxf).toMatch(/01 S.*jour/);
  });
});
