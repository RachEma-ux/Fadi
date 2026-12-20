import { describe, expect, it } from "vitest";
import { relireDxf } from "./dxf-feuilles.js";
import { ErreurFabrication, aretesOuvertesGabarit, classerContour, comptesGabarit, contourDe, contoursEnMillimetres, contoursGabarit, dxfGabarit, estGabarit, mettreAPlat, nomFichierGabarit, svgGabarit, tailleGabarit } from "./fabrication.js";
import { type Modele, aire, ajouterSegment, contexte, creerGroupeDepuisFaces, definirDonneesDefinition, deplacerSommets, echelle, grouper, modeleVide, rotation, transformer, translation } from "./geometrie-libre.js";
import { type Vec3, v3 } from "./vecteur.js";

const carre = (x0: number, y0: number, z: number, cx: number, cy: number): Vec3[] => [v3(x0, y0, z), v3(x0 + cx, y0, z), v3(x0 + cx, y0 + cy, z), v3(x0, y0 + cy, z)];
const trou = (x0: number, y0: number, z: number, c: number): Vec3[] => [v3(x0, y0, z), v3(x0, y0 + c, z), v3(x0 + c, y0 + c, z), v3(x0 + c, y0, z)];

/** Boîte 0,4 × 0,3 × 0,2 m (six faces), la face du dessus percée d'un trou carré de 0,1 m. */
function boite(): { m: Modele; occ: string } {
  const [X, Y, Z] = [0.4, 0.3, 0.2];
  const p = (x: number, y: number, z: number) => v3(x * X, y * Y, z * Z);
  const faces = [
    [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)]],
    [[p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], trou(0.15, 0.1, Z, 0.1)],
    [[p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)]],
    [[p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]],
    [[p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)]],
    [[p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1)]],
  ];
  const g = creerGroupeDepuisFaces(modeleVide(), faces);
  return { m: g.modele, occ: g.occurrence };
}

const defDe = (m: Modele, occ: string): string => m.racine.occurrences[occ]!.definition;

describe("F22 Fabrication — mettre à plat (lot 1)", () => {
  it("un objet choisi entier : sa plus grande face, rabattue à plat à 1:1 à côté de l'objet, qui ne change pas", () => {
    const { m, occ } = boite();
    const r = mettreAPlat(m, [occ]);
    expect(r.pieces).toBe(1);
    expect(r.modele.racine.occurrences[occ]).toBe(m.racine.occurrences[occ]);
    expect(r.modele.definitions[defDe(m, occ)]).toBe(m.definitions[defDe(m, occ)]);
    const d = r.modele.definitions[r.definition]!;
    expect(d.nom).toBe("Gabarit de découpe");
    expect(estGabarit(r.modele, r.definition)).toBe(true);
    const faces = Object.values(d.contenu.faces);
    expect(faces).toHaveLength(1);
    expect(Math.abs(faces[0]!.normale.z)).toBeCloseTo(1, 9);
    // Plus grande face nette : le fond plein (0,12 m²), pas le dessus percé (0,11 m²).
    expect(faces[0]!.trous).toHaveLength(0);
    const pts = Object.values(d.contenu.sommets).map((s) => s.position);
    expect(Math.min(...pts.map((q) => q.x))).toBeGreaterThan(0.4);
    for (const q of pts) expect(q.z).toBeCloseTo(0, 9);
  });

  it("faces choisies dans l'objet ouvert : toutes rabattues, aires gardées, trous compris, écart de 20 mm", () => {
    const { m, occ } = boite();
    const c = contexte(m, occ);
    const dessus = Object.values(c.faces).find((f) => f.trous.length === 1)!.id;
    const cote = Object.values(c.faces).find((f) => f.normale.x > 0.9)!.id;
    const r = mettreAPlat(m, [dessus, cote], { dans: occ });
    expect(r.pieces).toBe(2);
    const g = r.modele.definitions[r.definition]!.contenu;
    const aires = Object.keys(g.faces).map((f) => aire(r.modele, f, { dans: r.occurrence })).sort();
    expect(aires[0]).toBeCloseTo(0.3 * 0.2, 9);
    expect(aires[1]).toBeCloseTo(0.4 * 0.3 - 0.01, 9);
    const [a, b] = Object.values(g.faces).map((f) => f.exterieur.map((s) => g.sommets[s]!.position.x));
    const [fin, debut] = Math.min(...a!) < Math.min(...b!) ? [Math.max(...a!), Math.min(...b!)] : [Math.max(...b!), Math.min(...a!)];
    expect(debut - fin).toBeCloseTo(0.02, 9);
    expect(mettreAPlat(m, [dessus, cote], { dans: occ, ecart: 0.05 }).modele).not.toBe(r.modele);
  });

  it("refus motivés : rien de choisi, rien qui donne une face", () => {
    const m = ajouterSegment(modeleVide(), v3(0, 0, 0), v3(1, 0, 0)).modele;
    expect(() => mettreAPlat(m, [])).toThrow(ErreurFabrication);
    try {
      mettreAPlat(m, Object.keys(m.racine.aretes));
    } catch (e) {
      expect((e as ErreurFabrication).motif).toBe("sans-face");
    }
  });
});

describe("F22 Fabrication — classes de découpe (lot 1)", () => {
  const gabarit = () => {
    const { m, occ } = boite();
    const c = contexte(m, occ);
    const dessus = Object.values(c.faces).find((f) => f.trous.length === 1)!.id;
    const r = mettreAPlat(m, [dessus], { dans: occ });
    return { m: r.modele, def: r.definition, occ: r.occurrence };
  };

  it("posées d'office : contour extérieur = découpe extérieure, trou traversant = découpe intérieure", () => {
    const { m, def } = gabarit();
    const cs = contoursGabarit(m, def);
    expect(cs.map((x) => x.classe).sort()).toEqual(["exterieure", "interieure"]);
    expect(comptesGabarit(m, def).classes).toEqual({ exterieure: 1, interieure: 1, poche: 0, gravure: 0 });
  });

  it("un contour tracé dans une pièce (rempli par une autre face) est d'office une gravure", () => {
    const g = creerGroupeDepuisFaces(modeleVide(), [[carre(0, 0, 0, 0.4, 0.3), trou(0.05, 0.05, 0, 0.1)], [[v3(0.05, 0.05, 0), v3(0.15, 0.05, 0), v3(0.15, 0.15, 0), v3(0.05, 0.15, 0)]]]);
    const r = mettreAPlat(g.modele, [g.occurrence]);
    // L'objet entier donne sa plus grande face seulement : on classe directement le groupe d'origine comme gabarit.
    expect(r.pieces).toBe(1);
    const m2 = { ...g.modele, definitions: { ...g.modele.definitions, [g.definition]: { ...g.modele.definitions[g.definition]!, donnees: { fabrication: { gabarit: true, classes: {} } } } } };
    expect(comptesGabarit(m2, g.definition).classes).toEqual({ exterieure: 1, interieure: 0, poche: 0, gravure: 1 });
  });

  it("clic droit : la classe d'un contour change (désigné par sa face ou une de ses arêtes) ; une poche exige sa profondeur", () => {
    const { m, def } = gabarit();
    const c = m.definitions[def]!.contenu;
    const f = Object.values(c.faces)[0]!;
    const ext = contourDe(m, def, { genre: "face", id: f.id })!;
    expect(ext.classe).toBe("exterieure");
    const areteTrou = contoursGabarit(m, def).find((x) => x.classe === "interieure")!.aretes[0]!;
    const int = contourDe(m, def, { genre: "arete", id: areteTrou })!;
    expect(int.classe).toBe("interieure");
    expect(() => classerContour(m, def, int.cle, "poche")).toThrow(ErreurFabrication);
    const m2 = classerContour(m, def, int.cle, "poche", 0.006).modele;
    expect(comptesGabarit(m2, def)).toEqual({ classes: { exterieure: 1, interieure: 0, poche: 1, gravure: 0 }, poches: [0.006] });
    const m3 = classerContour(m2, def, ext.cle, "gravure").modele;
    expect(comptesGabarit(m3, def).classes.gravure).toBe(1);
    expect(() => classerContour(m3, def, "x,y", "gravure")).toThrow(ErreurFabrication);
  });
});

describe("F22 Fabrication — exporter le gabarit (lot 1)", () => {
  const gabarit = () => {
    const { m, occ } = boite();
    const dessus = Object.values(contexte(m, occ).faces).find((f) => f.trous.length === 1)!.id;
    const r = mettreAPlat(m, [dessus], { dans: occ });
    return { m: r.modele, def: r.definition };
  };

  it("taille et contours en millimètres, à 1:1", () => {
    const { m, def } = gabarit();
    expect(tailleGabarit(m, def)).toEqual({ largeur: 400, hauteur: 300 });
    const r = contoursEnMillimetres(m, def);
    const xs = r.contours.flatMap((x) => x.points.map((p) => p.x));
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(400);
  });

  it("SVG : mm écrits, une couleur par classe, épaisseur réglable ; option défonceuse : remplissages et profondeur", () => {
    const { m, def } = gabarit();
    const svg = svgGabarit(m, def, { epaisseur: 0.2, couleurs: { exterieure: "#000001", interieure: "#000002", poche: "#000003", gravure: "#000004" } });
    expect(svg).toContain('width="400mm" height="300mm" viewBox="0 0 400 300"');
    expect(svg).toContain('stroke="#000001" stroke-width="0.2"');
    expect(svg).toContain('stroke="#000002"');
    expect(svg).not.toContain("shaper:");
    const cle = contoursGabarit(m, def).find((x) => x.classe === "interieure")!.cle;
    const m2 = classerContour(m, def, cle, "poche", 0.006).modele;
    const d = svgGabarit(m2, def, { defonceuse: true });
    expect(d).toContain('xmlns:shaper="http://www.shapertools.com/namespaces/shaper"');
    expect(d).toContain('fill="#000000" stroke="#000000"');
    expect(d).toContain('fill="#7f7f7f" stroke="none"');
    expect(d).toContain('shaper:cutDepth="6mm"');
    // Couleur mal formée : celle d'origine.
    expect(svgGabarit(m, def, { couleurs: { exterieure: "rouge", interieure: "#1d5bd8", poche: "#7b3fb5", gravure: "#2a8a3e" } })).toContain('stroke="#d62828"');
  });

  it("DXF R2000 en millimètres : une polyligne fermée par contour, un calque par classe (poche avec sa profondeur)", () => {
    const { m, def } = gabarit();
    const cle = contoursGabarit(m, def).find((x) => x.classe === "interieure")!.cle;
    const dxf = dxfGabarit(classerContour(m, def, cle, "poche", 0.0065).modele, def);
    const r = relireDxf(dxf)!;
    expect(r.version).toBe("AC1015");
    expect(r.calques).toEqual(expect.arrayContaining(["DECOUPE_EXTERIEURE", "POCHE_6_5MM"]));
    expect(r.entites).toEqual({ LWPOLYLINE: 2 });
    expect(dxf).toContain("$INSUNITS\n70\n4");
  });

  it("un contour ouvert (arête isolée dans le gabarit) est refusé avec son motif et ses arêtes", () => {
    const { m, def } = gabarit();
    const occ = Object.values(m.racine.occurrences).find((o) => o.definition === def)!.id;
    const m2 = ajouterSegment(m, v3(0.6, 0, 0), v3(0.7, 0, 0), { dans: occ }).modele;
    expect(aretesOuvertesGabarit(m2, def)).toHaveLength(1);
    expect(() => svgGabarit(m2, def)).toThrow("fabrication:ouvert");
    expect(tailleGabarit(m2, def)).toBeNull();
  });

  it("refuse les exports d'un patron dont un sommet intérieur a quitté le plan", () => {
    const g = creerGroupeDepuisFaces(modeleVide(), [
      [carre(0, 0, 0, 1, 1)], [carre(1, 0, 0, 1, 1)],
      [carre(0, 1, 0, 1, 1)], [carre(1, 1, 0, 1, 1)],
    ]);
    const c = contexte(g.modele, g.occurrence);
    const centre = Object.values(c.sommets).find(({ position }) => position.x === 1 && position.y === 1)!;
    const aretesInterieures = Object.values(c.aretes).filter((a) => a.a === centre.id || a.b === centre.id);
    expect(aretesInterieures).toHaveLength(4);
    const patron = definirDonneesDefinition(g.modele, g.definition, {
      fabrication: { gabarit: true, patron: true, plis: aretesInterieures.slice(0, 2).map((a) => a.id) },
    }).modele;
    const plat = contoursEnMillimetres(patron, g.definition);
    expect(plat.contours).toHaveLength(1);
    expect(plat.plis).toHaveLength(2);
    expect(plat.fentes).toHaveLength(2);

    const releve = deplacerSommets(patron, new Map([[centre.id, v3(1, 1, 0.0001)]]), { dans: g.occurrence }).modele;
    const bord = (modele: Modele): Vec3[] => [...contoursGabarit(modele, g.definition)[0]!.points]
      .sort((a, b) => a.x - b.x || a.y - b.y);
    expect(bord(releve)).toEqual(bord(patron));
    expect(() => svgGabarit(releve, g.definition)).toThrow("fabrication:hors-plan");
    expect(() => dxfGabarit(releve, g.definition)).toThrow("fabrication:hors-plan");
    expect(tailleGabarit(releve, g.definition)).toBeNull();
  });

  it("refuse les deux exports si une pièce a été groupée dans un gabarit multi-pièces, sans omettre silencieusement cette pièce", () => {
    const { m, occ } = boite();
    const ids = Object.keys(contexte(m, occ).faces).slice(0, 2);
    const r = mettreAPlat(m, ids, { dans: occ });
    const pid = Object.keys(contexte(r.modele, r.occurrence).faces)[0]!;
    expect(contoursGabarit(r.modele, r.definition).length).toBeGreaterThan(1);
    const groupe = grouper(r.modele, [pid], { dans: r.occurrence });
    expect(Object.keys(contexte(groupe.modele, r.occurrence).faces)).toHaveLength(1);
    expect(() => svgGabarit(groupe.modele, r.definition, {}, [r.occurrence])).toThrow("fabrication:imbrique");
    expect(() => dxfGabarit(groupe.modele, r.definition, [r.occurrence])).toThrow("fabrication:imbrique");
    expect(tailleGabarit(groupe.modele, r.definition, [r.occurrence])).toBeNull();
  });

  it("exporte les placements rigides directs, refuse une échelle ou un miroir sur l’occurrence ou un parent", () => {
    const { m, def } = gabarit();
    const occ = Object.values(m.racine.occurrences).find((o) => o.definition === def)!.id;
    const origine = v3(0, 0, 0);
    const rigide = transformer(transformer(m, [occ], rotation(origine, v3(1, 0, 0), Math.PI / 4)).modele, [occ], translation(v3(2, 3, 4))).modele;
    expect(svgGabarit(rigide, def, {}, [occ])).toContain('width="400mm" height="300mm"');
    expect(relireDxf(dxfGabarit(rigide, def, [occ]))!.entites).toEqual({ LWPOLYLINE: 2 });
    for (const f of [v3(2, 2, 2), v3(-1, 1, 1), v3(2, 1, 1)]) {
      const deforme = transformer(m, [occ], echelle(origine, f)).modele;
      expect(() => svgGabarit(deforme, def, {}, [occ])).toThrow("fabrication:transformation");
      expect(() => dxfGabarit(deforme, def, [occ])).toThrow("fabrication:transformation");
      expect(tailleGabarit(deforme, def, [occ])).toBeNull();
    }
    const parent = grouper(m, [occ]);
    const enfant = Object.values(contexte(parent.modele, parent.occurrence).occurrences)[0]!.id;
    expect(tailleGabarit(parent.modele, def, [parent.occurrence, enfant])).toEqual({ largeur: 400, hauteur: 300 });
    const scaled = transformer(parent.modele, [parent.occurrence], echelle(origine, v3(2, 2, 2))).modele;
    expect(() => dxfGabarit(scaled, def, [parent.occurrence, enfant])).toThrow("fabrication:transformation");
    expect(() => svgGabarit(m, def, {}, ["occurrence-perimee"])).toThrow("fabrication:pas-gabarit");
  });

  it("nom de fichier sûr", () => {
    expect(nomFichierGabarit("Gabarit de découpe", "svg")).toBe("gabarit-de-decoupe.svg");
    expect(nomFichierGabarit("Boîte", "dxf")).toBe("gabarit-boite.dxf");
  });
});
