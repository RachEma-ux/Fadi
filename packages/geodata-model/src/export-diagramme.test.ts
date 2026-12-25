import { describe, expect, it } from "vitest";
import { diagrammeZone } from "./diagramme-zone.js";
import {
  COTE_PLAN_MIN_MM, MENTION_ALTITUDE, MENTION_FOND, POINTS_MAX_EXPORT, aciProche, calqueDxf, nomsCalquesDxf, composerPlanDiagramme, couperTexte, dxfDiagramme, encoderExportDiagramme,
  lireFormatExportDiagramme, pdfDiagramme, projectionDiagramme, svgDiagramme, type CalqueExport, type DemandePlanDiagramme, type FeuilleExport, type PlanDiagramme,
} from "./export-diagramme.js";

// Témoin synthétique étiqueté : aucune donnée réelle.
const zone = { id: "zone-t", revision: 3, geometrie: { type: "Polygon", coordinates: [[[6.6, 46.5], [6.61, 46.5], [6.61, 46.51], [6.6, 46.51], [6.6, 46.5]]] } };
const eau: CalqueExport = {
  coucheId: "eau", versionId: "v2", titre: "Cours d'eau (synthétique)", opacite: 0.8,
  objets: [{ code: "r1", couleur: "#2563eb", geometrie: { type: "LineString", coordinates: [[6.6, 46.505], [6.61, 46.506]] } }],
  legende: [{ libelle: "Cours d'eau (synthétique)", couleur: "#2563eb" }], attribution: "Jeu témoin & Co", licence: "Licence d'essai",
};
const parcelles: CalqueExport = {
  coucheId: "parcelles", versionId: "v1", titre: "Parcelles (synthétique)", opacite: 1,
  objets: [
    { code: "p1", couleur: "#1b9e77", geometrie: { type: "Polygon", coordinates: [[[6.601, 46.501], [6.604, 46.501], [6.604, 46.504], [6.601, 46.501]]] } },
    { code: "p2", couleur: "#9e9e9e", geometrie: { type: "MultiPoint", coordinates: [[6.605, 46.505], [6.606, 46.506]] } },
  ],
  legende: [{ libelle: "moins de 10 m²", couleur: "#1b9e77" }, { libelle: "Valeur absente", couleur: "#9e9e9e" }],
  attribution: "Témoin", licence: "Essai",
};
function demande(d: Partial<DemandePlanDiagramme> = {}): DemandePlanDiagramme {
  return {
    diagramme: { id: "gdd_essai", revision: 2, nom: "Parcelle témoin" }, zone, cadre: "rectangle",
    traces: [{ type: "sommets", visible: true, opacite: 1 }, { type: "contour", visible: true, opacite: 0.9 }],
    calques: [parcelles, eau], decisionExportId: "gdxd_1", calqueSeul: null, ...d,
  };
}
const plan = (d: Partial<DemandePlanDiagramme> = {}): PlanDiagramme => {
  const r = composerPlanDiagramme(demande(d));
  if (!r.ok) throw new Error(r.motif);
  return r.plan;
};

/** Parseur XML strict du sous-ensemble produit (balises équilibrées, attributs entre guillemets, entités connues). */
function lireXml(s: string) {
  const pile: string[] = [];
  const ouverts: { nom: string; attributs: Record<string, string> }[] = [];
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|<!--|<\?|&(?!amp;|lt;|gt;|quot;|apos;)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (!m[2]) throw new Error(`XML invalide près de ${m.index}`);
    if (m[1]) { if (pile.pop() !== m[2]) throw new Error(`balise ${m[2]} mal fermée`); continue; }
    const attributs = Object.fromEntries([...m[3]!.matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1]!, a[2]!]));
    ouverts.push({ nom: m[2], attributs });
    if (!m[4]) pile.push(m[2]);
  }
  if (pile.length) throw new Error(`balises non fermées : ${pile.join(",")}`);
  return ouverts;
}

describe("GDE-L05 · plan composé", () => {
  it("même cadrage que le plan de zone G17", () => {
    const p = projectionDiagramme(zone.geometrie)!;
    const z = diagrammeZone(zone)!;
    expect(p.barreMetres).toBeCloseTo(z.barreMetres, 9);
    const premier = z.chemins[0]!.match(/M([\d.]+) ([\d.]+)/)!;
    const [x, y] = p.projeter(6.6, 46.5);
    expect(x).toBeCloseTo(Number(premier[1]), 3);
    expect(y).toBeCloseTo(Number(premier[2]), 3);
    const [o, su, e, n] = p.empriseVue;
    expect(p.projeter(o, n)[0]).toBeCloseTo(0, 6);
    expect(p.projeter(o, n)[1]).toBeCloseTo(0, 6);
    expect(p.projeter(e, su)[0]).toBeCloseTo(220, 6);
    expect(p.projeter(e, su)[1]).toBeCloseTo(220, 6);
  });

  it("groupes dans l'ordre d'affichage, traces de zone au-dessus, la première trace en dernier", () => {
    expect(plan().groupes.map((g) => g.id)).toEqual(["calque-parcelles", "calque-eau", "zone-contour", "zone-sommets"]);
    expect(plan({ traces: [{ type: "contour", visible: true, opacite: 1 }, { type: "sommets", visible: false, opacite: 1 }] }).groupes.map((g) => g.id))
      .toEqual(["calque-parcelles", "calque-eau", "zone-contour"]);
  });

  it("calque seul : son groupe, sa légende et son attribution, sans la zone ni les autres", () => {
    const p = plan({ calqueSeul: "eau" });
    expect(p.groupes.map((g) => g.id)).toEqual(["calque-eau"]);
    const texte = p.cartouche.map((l) => l.texte).join("\n");
    expect(texte).toContain("Jeu témoin & Co");
    expect(texte).not.toContain("Parcelles");
    expect(p.metadonnees["portee"]).toBe("calque");
    expect(composerPlanDiagramme(demande({ calqueSeul: "absent" }))).toEqual({ ok: false, motif: "calque" });
  });

  it("refus : entrée invalide, couleur inventée, zone non projetable, volume", () => {
    expect(composerPlanDiagramme(demande({ decisionExportId: "a b" }))).toEqual({ ok: false, motif: "entree" });
    expect(composerPlanDiagramme(demande({ calques: [{ ...eau, objets: [{ ...eau.objets[0]!, couleur: "bleu" }] }] }))).toEqual({ ok: false, motif: "entree" });
    expect(composerPlanDiagramme(demande({ zone: { ...zone, geometrie: { type: "Point", coordinates: [6.6, 46.5] } } }))).toEqual({ ok: false, motif: "zone" });
    const n = POINTS_MAX_EXPORT + 1;
    const lourd: CalqueExport = { ...eau, objets: [{ code: "x", couleur: "#000000", geometrie: { type: "LineString", coordinates: Array.from({ length: n }, (_, i) => [6.6 + i * 1e-8, 46.5]) } }] };
    expect(composerPlanDiagramme(demande({ calques: [lourd] }))).toEqual({ ok: false, motif: "volume" });
  });

  it("géométrie illisible : rien n'est dessiné pour elle, rien n'est inventé", () => {
    const p = plan({ calques: [{ ...eau, objets: [{ code: "x", couleur: "#000000", geometrie: { type: "Polygon", coordinates: [[[1, 2]]] } }] }] });
    expect(p.groupes[0]!.elements).toEqual([]);
  });

  it("cartouche : échelle approximative, légende lue, attributions et mention du fond FR et EN", () => {
    const lignes = plan().cartouche;
    expect(lignes[0]!.nature).toBe("echelle");
    expect(lignes.filter((l) => l.nature === "legende").map((l) => l.texte)).toEqual(["Cours d'eau (synthétique)", "Parcelles (synthétique)", "moins de 10 m²", "Valeur absente"]);
    expect(lignes.at(-1)).toMatchObject({ nature: "fond", texte: `${MENTION_FOND.fr} · ${MENTION_FOND.en}` });
    expect(couperTexte("un deux trois quatre", 9)).toEqual(["un deux", "trois", "quatre"]);
    expect(couperTexte("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });
});

describe("GDE-L05 · encodeurs", () => {
  it("SVG multicouche relu : un groupe par calque dans l'ordre, provenance, aucune image", () => {
    const svg = svgDiagramme(plan());
    const elements = lireXml(svg);
    const groupes = elements.filter((e) => e.nom === "g" && e.attributs["id"]?.startsWith("calque-"));
    expect(groupes.map((g) => [g.attributs["id"], g.attributs["data-couche"], g.attributs["data-version"], g.attributs["opacity"]]))
      .toEqual([["calque-parcelles", "parcelles", "v1", "1"], ["calque-eau", "eau", "v2", "0.8"]]);
    expect(elements.some((e) => e.nom === "image" || e.nom === "foreignObject")).toBe(false);
    expect(elements.filter((e) => e.nom === "path").length).toBeGreaterThanOrEqual(3);
    const meta = JSON.parse(svg.match(/<metadata>(.*)<\/metadata>/)![1]!.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"));
    expect(meta).toMatchObject({ format: "fadi-diagramme-svg/1", diagrammeId: "gdd_essai", revision: 2, zoneRevision: 3, decisionExportId: "gdxd_1",
      fond: { inclus: false, mention: MENTION_FOND }, calques: [{ coucheId: "parcelles", versionId: "v1" }, { coucheId: "eau", versionId: "v2", attribution: "Jeu témoin & Co" }] });
    expect(svg).toContain("Fond non inclus · Basemap not included");
    expect(svg).toContain('clip-path="url(#cadre)"');
  });

  it("mêmes entrées, mêmes octets, dans les trois formats", () => {
    for (const f of ["svg", "pdf", "dxf"] as const) {
      expect(encoderExportDiagramme(plan(), f).octets).toEqual(encoderExportDiagramme(plan(), f).octets);
    }
    expect(lireFormatExportDiagramme("pdf")).toBe("pdf");
    expect(lireFormatExportDiagramme("png")).toBeNull();
  });

  it("PDF relu : table des renvois juste, couleurs RVB, attribution et mention du fond", () => {
    const octets = pdfDiagramme(plan());
    const texte = Array.from(octets, (c) => String.fromCharCode(c)).join("");
    expect(texte.startsWith("%PDF-1.4")).toBe(true);
    const xref = Number(texte.match(/startxref\n(\d+)/)![1]);
    expect(texte.slice(xref, xref + 4)).toBe("xref");
    const decalages = [...texte.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    decalages.forEach((d, i) => expect(texte.slice(d, d + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    const flux = texte.match(/stream\n([\s\S]*?)\nendstream/)![1]!;
    expect(texte).toContain(`/Length ${flux.length} `);
    expect(flux).toMatch(/0\.145 0\.388 0\.922 RG/); // #2563eb
    expect(flux).toContain("(Fond non inclus \xb7 Basemap not included) Tj");
    expect(flux).toContain("Jeu t\xe9moin & Co");
    expect(flux).toContain(" W n");
    expect(texte).toContain("/ExtGState");
  });

  it("DXF R12 relu : un calque DXF par calque, entités et textes dans leur calque, mètres", () => {
    const dxf = dxfDiagramme(plan());
    const paires: [number, string][] = [];
    const l = dxf.trimEnd().split("\n");
    for (let i = 0; i < l.length; i += 2) paires.push([Number(l[i]), l[i + 1]!]);
    expect(paires.at(-1)).toEqual([0, "EOF"]);
    const calques = paires.flatMap(([c, v], i) => (c === 0 && v === "LAYER" ? [paires[i + 1]![1]] : []));
    expect(calques).toEqual(["CALQUE_PARCELLES", "CALQUE_EAU", "ZONE_CONTOUR", "ZONE_SOMMETS", "CADRE", "LEGENDE", "ATTRIBUTION"]);
    const entites = paires.flatMap(([c, v], i) => (c === 0 && ["POLYLINE", "CIRCLE", "TEXT"].includes(v) ? [[v, paires[i + 1]![1]]] : []));
    expect(entites).toContainEqual(["POLYLINE", "CALQUE_EAU"]);
    expect(entites).toContainEqual(["CIRCLE", "CALQUE_PARCELLES"]);
    expect(entites).toContainEqual(["TEXT", "ATTRIBUTION"]);
    expect(dxf).toContain("Fond non inclus \\U+00B7 Basemap not included");
    expect(calqueDxf("a.b/c")).toBe("A_B_C");
    expect(aciProche("#ff0000")).toBe(1);
    // Échelle : 50 unités du plan = la barre en mètres.
    const p = plan();
    const x = paires.filter(([c]) => c === 10).map(([, v]) => Number(v));
    expect(Math.max(...x)).toBeLessThanOrEqual((220 * p.barreMetres) / 50 + 1e-6);
  });

  it("GDE-L05-R3 : noms de calques DXF uniques après troncature, textes sur une ligne", () => {
    const long = "x".repeat(40);
    expect(nomsCalquesDxf([`CALQUE_${long}a`, `CALQUE_${long}b`, `CALQUE_${long}c`, "cadre", "court"]))
      .toEqual([`CALQUE_${"X".repeat(24)}`, `CALQUE_${"X".repeat(22)}_2`, `CALQUE_${"X".repeat(22)}_3`, "CADRE_2", "COURT"]);
    for (const n of nomsCalquesDxf(Array.from({ length: 12 }, () => long))) expect(n.length).toBeLessThanOrEqual(31);
    // Dans le fichier : deux calques dont les identifiants ne diffèrent qu'au-delà de 31 caractères restent distincts.
    const p = plan();
    const groupes = p.groupes.map((g, i) => (g.coucheId ? { ...g, coucheId: `${"c".repeat(30)}${i}` } : g));
    const cartouche = [...p.cartouche, { ...p.cartouche[0]!, texte: "ligne 1\nligne 2\r\nligne 3" }];
    const dxf = dxfDiagramme({ ...p, groupes, cartouche });
    const l = dxf.trimEnd().split("\n");
    const paires: [number, string][] = [];
    for (let i = 0; i < l.length; i += 2) paires.push([Number(l[i]), l[i + 1]!]);
    expect(paires.length * 2).toBe(l.length);
    const calques = paires.flatMap(([c, v], i) => (c === 0 && v === "LAYER" ? [paires[i + 1]![1]] : []));
    expect(new Set(calques).size).toBe(calques.length);
    expect(calques.filter((c) => c.startsWith("CALQUE_")).length).toBe(groupes.filter((g) => g.coucheId).length);
    expect(dxf).toContain("ligne 1 ligne 2 ligne 3");
  });
});

describe("Feuille L04 exportée (PLA-514)", () => {
  const relief: NonNullable<FeuilleExport["relief"]> = {
    versionId: "terrain-t", equidistance: 5, titre: "Témoin / T03",
    credits: ["Terrain synthétique / terrain-t / Fadi, essai / Licence d'essai", "Référence fictive"], pas: 0.25,
    courbes: [500, 505, 510].map((altitude, i) => ({
      altitude, maitresse: altitude === 500, geometrie: { type: "MultiLineString", coordinates: [[[6.6, 46.502 + i * 0.002], [6.605, 46.503 + i * 0.002], [6.61, 46.502 + i * 0.002]]] },
    })),
  };
  const feuille = (f: Partial<FeuilleExport> = {}): FeuilleExport => ({ gabarit: "situation", orientation: "paysage", legende: "droite", relief: null, langue: "fr", annotations: 0, ...f });
  const texte = (o: Uint8Array) => Buffer.from(o).toString("latin1");

  it("le plan libre ne change pas : mêmes octets avec ou sans le champ", () => {
    expect(svgDiagramme(plan({ feuille: undefined }))).toBe(svgDiagramme(plan()));
    expect(plan().feuille).toBeUndefined();
  });

  it.each([["paysage", "droite"], ["paysage", "dessous"], ["portrait", "droite"], ["portrait", "dessous"]] as const)(
    "A4 %s, légende %s : page aux bonnes dimensions, plan et textes dans les marges, sans recouvrement", (orientation, legende) => {
      const p = plan({ feuille: feuille({ gabarit: "topographie", orientation, legende, relief }) });
      const f = p.feuille!;
      expect([f.largeurMm, f.hauteurMm]).toEqual(orientation === "paysage" ? [297, 210] : [210, 297]);
      const mm = f.largeurMm / f.largeur;
      expect(220 * mm).toBeGreaterThanOrEqual(COTE_PLAN_MIN_MM);
      expect(-f.x * mm).toBeGreaterThanOrEqual(11.9);
      expect((f.x + f.largeur - 220) * mm).toBeGreaterThanOrEqual(11.9);
      for (const l of p.cartouche.slice(1)) {
        expect((l.x! - f.x) * mm).toBeGreaterThanOrEqual(11.9);
        expect((f.y + f.hauteur - l.y) * mm).toBeGreaterThanOrEqual(11.5);
        // Titre au-dessus du plan, légende à droite ou dessous, jamais dessus.
        if (l.nature === "titre") expect(l.y).toBeLessThan(0);
        else if (legende === "droite") expect(l.x!).toBeGreaterThan(220);
        else expect(l.y - l.taille).toBeGreaterThan(226);
      }
      // Deux lignes d'une même colonne ne se touchent pas.
      const lignes = p.cartouche.slice(1).filter((l) => l.nature !== "titre");
      for (const [i, l] of lignes.entries()) for (const k of lignes.slice(i + 1)) if (k.x === l.x) expect(Math.abs(k.y - l.y)).toBeGreaterThan(l.taille);
      const svg = svgDiagramme(p);
      lireXml(svg);
      expect(svg).toContain(`width="${f.largeurMm}mm" height="${f.hauteurMm}mm"`);
      const media = /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(texte(pdfDiagramme(p)))!;
      expect(Number(media[1]) / 72 * 25.4).toBeCloseTo(f.largeurMm, 1);
      expect(Number(media[2]) / 72 * 25.4).toBeCloseTo(f.hauteurMm, 1);
    });

  it("courbes sous les calques, maîtresses cotées, crédits et mentions écrits ; trois formats déterministes", () => {
    const p = plan({ feuille: feuille({ gabarit: "topographie", relief, annotations: 2 }) });
    expect(p.groupes.map((g) => g.id)).toEqual(["terrain-courbes", "terrain-maitresses", "calque-parcelles", "calque-eau", "zone-contour", "zone-sommets"]);
    expect(p.groupes[0]!.elements).toHaveLength(2);
    expect(p.groupes[1]!.elements.map((e) => e.genre)).toEqual(["ligne", "texte"]);
    const svg = svgDiagramme(p), dxf = dxfDiagramme(p);
    expect(svg).toContain(">500 m</text>");
    const ecrit = p.cartouche.map((l) => l.texte).join(" ");
    for (const t of ["Topographie et courbes", "Courbes maîtresses", "Courbes de niveau", "Lacunes du terrain non évaluées", MENTION_ALTITUDE.fr, "Pas du terrain 0,25 m / Équidistance 5 m", "Annotations non incluses : 2", "Révision de la zone 3"]) expect(ecrit).toContain(t);
    expect(dxf).toContain("\nTERRAIN_COURBES\n");
    expect(dxf).toContain("\nFEUILLE\n");
    for (const format of ["svg", "pdf", "dxf"] as const) expect(encoderExportDiagramme(p, format).octets).toEqual(encoderExportDiagramme(plan({ feuille: feuille({ gabarit: "topographie", relief, annotations: 2 }) }), format).octets);
  });

  it.each([["lu", relief], ["non lu par l'hôte", null]] as const)("calque seul, relief %s : la feuille reste, sans le terrain ni les traces", (_, lu) => {
    const p = plan({ feuille: feuille({ gabarit: "topographie", relief: lu }), calqueSeul: "eau" });
    expect(p.groupes.map((g) => g.id)).toEqual(["calque-eau"]);
    expect(p.feuille).toBeDefined();
    expect(p.cartouche.map((l) => l.texte).join(" ")).not.toMatch(/Courbes|altitude/);
  });

  it("un titre long en capitales reste dans la marge", () => {
    const titre = "PLAN D'AMÉNAGEMENT COMMUNAL ET MOUVEMENTS DE TERRAIN DU SECTEUR HAMMAM WAGONS MAXIMUM MOULIN";
    for (const orientation of ["portrait", "paysage"] as const) {
      const p = plan({ diagramme: { ...demande().diagramme, nom: titre }, feuille: feuille({ orientation }) });
      const lignes = p.cartouche.filter((l) => l.nature === "titre");
      expect(lignes.slice(0, -1).map((l) => l.texte).join(" ")).toBe(titre);
      const f = p.feuille!;
      // Largeurs d'Helvetica (AFM) des capitales du titre, en millièmes de cadratin.
      const afm: Record<string, number> = { " ": 278, "'": 191, I: 278, J: 500, L: 556, F: 611, T: 611, Z: 611, A: 667, "É": 667, E: 667, P: 667, S: 667, V: 667, X: 667, B: 667, C: 722, D: 722, H: 722, N: 722, R: 722, U: 722, G: 778, O: 778, M: 833, W: 944 };
      for (const l of lignes.slice(0, -1)) {
        const largeur = [...l.texte].reduce((s, c) => s + afm[c]!, 0) / 1000 * l.taille;
        expect(l.x! + largeur).toBeLessThanOrEqual(f.x + f.largeur - 12 * f.largeur / f.largeurMm + 0.01);
      }
    }
  });

  it("légende trop longue : refus, rien n'est coupé ; terrain absent d'une topographie ou de trop : refus", () => {
    const longue = { ...parcelles, legende: Array.from({ length: 90 }, (_, i) => ({ libelle: `Classe ${i}`, couleur: "#1b9e77" })) };
    for (const legende of ["droite", "dessous"] as const) expect(composerPlanDiagramme(demande({ calques: [longue], feuille: feuille({ legende }) }))).toEqual({ ok: false, motif: "legende" });
    expect(composerPlanDiagramme(demande({ feuille: feuille({ gabarit: "topographie" }) }))).toEqual({ ok: false, motif: "entree" });
    expect(composerPlanDiagramme(demande({ feuille: feuille({ relief }) }))).toEqual({ ok: false, motif: "entree" });
  });

  it("la longueur est sous la barre ; un trait pour des lignes, un rond pour des points ; police sans empattements", () => {
    const p = plan({ feuille: feuille() });
    const barre = p.cartouche[0]!;
    expect(barre.texte).toMatch(/^≈ [\d,]+ k?m$/);
    expect(barre.y).toBeGreaterThan(225 + barre.taille);
    expect(barre.x! + barre.texte.length * barre.taille * 0.265).toBeCloseTo(35, 1);
    expect(p.cartouche.slice(1).some((l) => l.texte.includes(barre.texte))).toBe(false);
    expect(p.cartouche.find((l) => l.texte === "Sommets de la zone")!.rond).toBe(true);
    const eauSeule = plan({ feuille: feuille(), calqueSeul: "eau" }).cartouche.find((l) => l.nature === "legende" && l.pastille)!;
    expect(eauSeule.trait).toBeGreaterThan(0);
    const svg = svgDiagramme(p);
    lireXml(svg);
    expect(svg).toMatch(/<svg [^>]*font-family="Helvetica, Arial, [^"]*sans-serif"/);
  });

  it("une seule langue par feuille, les textes de la source inchangés", () => {
    const de = (langue: "fr" | "en") => plan({ feuille: feuille({ gabarit: "topographie", relief, langue, annotations: 2 }) });
    const mots = (langue: "fr" | "en") => de(langue).cartouche.map((l) => l.texte).join(" ");
    expect(mots("fr")).not.toMatch(/Basemap|not included|North/);
    expect(mots("en")).not.toMatch(/Fond non|non inclus|Nord|Courbes|Sommets|Contour de|Pas du|Révision/);
    for (const t of ["Basemap not included", "Elevation tint not included", "Terrain resolution 0.25 m / Contour interval 5 m", "Annotations not included: 2", "Licence d'essai"]) expect(mots("en")).toContain(t);
    expect(svgDiagramme(de("en"))).toContain("Diagram oriented to the north");
  });

  it("nord : tout méridien est vertical ; échelle : juste au centre, l'écart suit la latitude, d'où « approximative »", () => {
    for (const [sud, nord] of [[46.5, 46.51], [33, 34], [-34, -33.9]] as const) {
      const g = { type: "Polygon", coordinates: [[[6.6, sud], [6.62, sud], [6.62, nord], [6.6, nord], [6.6, sud]]] } as const;
      const q = projectionDiagramme(g)!;
      expect(q.projeter(6.61, sud)[0]).toBeCloseTo(q.projeter(6.61, nord)[0], 9);
      expect(q.projeter(6.61, nord)[1]).toBeLessThan(q.projeter(6.61, sud)[1]);
      const metres = (lat: number) => 50 / (q.projeter(6.61, lat)[0] - q.projeter(6.6, lat)[0]) * 0.01 * Math.PI / 180 * 6_371_008.8 * Math.cos(lat * Math.PI / 180);
      expect(metres((sud + nord) / 2) / q.barreMetres).toBeCloseTo(1, 3);
      expect(Math.abs(metres(nord) / q.barreMetres - 1)).toBeLessThan(0.006);
    }
  });
});
