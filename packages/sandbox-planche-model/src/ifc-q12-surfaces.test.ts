import { describe, expect, it } from "vitest";
import { lireGrapheIfcQ12 } from "./ifc-q12-admission.js";
import { mesurerDalleIfcQ12, mesurerVideIfcQ12, type SourceDalleIfcQ12 } from "./ifc-q12-surfaces.js";
import type { Vec3 } from "./vecteur.js";

const base = 3.75;
const hauteur = 0.4000004;
const rectangle = (x: number, y: number, largeur: number, profondeur: number): Vec3[] => [
  { x, y, z: base }, { x: x + largeur, y, z: base },
  { x: x + largeur, y: y + profondeur, z: base }, { x, y: y + profondeur, z: base },
];
const source: SourceDalleIfcQ12 = {
  base, hauteur,
  contour: rectangle(40, 20, 6.0000004, 4),
  tremies: [rectangle(41, 21, 1, 1), rectangle(43, 21, 2, 1)],
};

const guid = (i: number): string => String(i).padStart(22, "0");
const reel = (v: number): string => v.toFixed(6);

function extrusion(id: number, points: readonly Vec3[], z: number, h: number): string {
  const [polyligne, profil, position, axe, volume, representation, forme] = Array.from({ length: 7 }, (_, i) => id + i);
  const noeuds = points.map((p, i) => ({ id: id + 7 + i, texte: `#${id + 7 + i}=IFCCARTESIANPOINT((${reel(p.x)},${reel(p.y)}));` }));
  const boucle = [...noeuds, noeuds[0]!].map((p) => `#${p.id}`).join(",");
  return `${noeuds.map((o) => o.texte).join("\n")}
#${polyligne}=IFCPOLYLINE((${boucle}));
#${profil}=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${polyligne});
#${position}=IFCCARTESIANPOINT((0.,0.,${reel(z)}));
#${axe}=IFCAXIS2PLACEMENT3D(#${position},$,$);
#${volume}=IFCEXTRUDEDAREASOLID(#${profil},#${axe},#9,${reel(h)});
#${representation}=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#${volume}));
#${forme}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${representation}));`;
}

function step(natif: SourceDalleIfcQ12): string {
  return `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4X3_ADD2'));ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#3=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);
#4=IFCUNITASSIGNMENT((#1,#2,#3));
#5=IFCPROJECT('${guid(5)}',$,'Q12',$,$,$,$,(#10),#4);
#6=IFCCARTESIANPOINT((0.,0.,0.));
#7=IFCAXIS2PLACEMENT3D(#6,$,$);
#8=IFCLOCALPLACEMENT($,#7);
#9=IFCDIRECTION((0.,0.,1.));
#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#7,$);
#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);
#12=IFCBUILDINGSTOREY('${guid(12)}',$,'Etage',$,$,#8,$,$,.ELEMENT.,4.);
#13=IFCSLAB('${guid(13)}',$,'Dalle',$,$,#8,#106,$,.FLOOR.);
#14=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(14)}',$,$,$,(#13),#12);
${extrusion(100, natif.contour, natif.base, natif.hauteur)}
${natif.tremies.map((anneau, i) => {
    const ref = 200 + i * 100;
    const vide = 15 + i * 2;
    // Rotation du sommet de départ et inversion du parcours, sans changement du contour.
    const contour = [...anneau.slice(1), anneau[0]!].reverse();
    return `${extrusion(ref, contour, natif.base, natif.hauteur)}
#${vide}=IFCOPENINGELEMENT('${guid(vide)}',$,$,$,$,#8,#${ref + 6},$,.OPENING.);
#${vide + 1}=IFCRELVOIDSELEMENT('${guid(vide + 1)}',$,$,$,#13,#${vide});`;
  }).join("\n")}
ENDSEC;END-ISO-10303-21;`;
}

function mesurer(natif: SourceDalleIfcQ12, texte = step(natif)) {
  const r = lireGrapheIfcQ12(texte);
  if (!r.ok) throw Error(JSON.stringify(r));
  return mesurerDalleIfcQ12(r.graphe, 13, natif);
}

describe("Q12 · métré de dalle extrudée et de ses vides traversants", () => {
  it("mesure les anneaux, la déduction de chaque vide et l'écart dû à l'écriture STEP", () => {
    const lu = mesurer(source);
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    expect(lu.surfaceBrute).toMatchObject({ apres: 24, unite: "m2" });
    expect(lu.surfaceNette).toMatchObject({ apres: 21, unite: "m2" });
    expect(lu.surfaceNette.avant).toBeCloseTo(21.0000016, 11);
    expect(lu.volumeBrut.apres).toBeCloseTo(9.6, 13);
    expect(lu.volumeNet.apres).toBeCloseTo(8.4, 13);
    expect(lu.volumeNet.avant).toBeCloseTo(21.0000016 * hauteur, 11);
    for (const m of [lu.surfaceBrute, lu.surfaceNette, lu.volumeBrut, lu.volumeNet]) {
      expect(m.ecart).toBeGreaterThan(0);
      expect(m.borne).toBeGreaterThanOrEqual(m.ecart);
    }
  });

  it("refuse le vide sans relation, en double, déplacé ou non traversant", () => {
    const fichier = step(source);
    expect(mesurer(source, fichier.replace(/^#16=.*\n/m, ""))).toMatchObject({ ok: false, motif: "geometrie", detail: "nombre-vides-contradictoire" });
    expect(mesurer(source, fichier.replace("ENDSEC;END-ISO", `#401=IFCRELVOIDSELEMENT('${guid(401)}',$,$,$,#13,#15);\nENDSEC;END-ISO`)))
      .toMatchObject({ ok: false, motif: "geometrie", detail: "relation-vide-ambigue", step: 15 });
    expect(mesurer(source, fichier.replace(/^(#207=IFCCARTESIANPOINT\(\()[^,]+,/m, "$1 41.5,")))
      .toMatchObject({ ok: false, motif: "geometrie", detail: "contour-vide-contradictoire" });
    expect(mesurer(source, fichier.replace(/^(#204=.*),0\.400000\);$/m, "$1,0.300000);")))
      .toMatchObject({ ok: false, motif: "geometrie", detail: "vide-non-traversant", step: 15 });
  });

  it("refuse les vides devenus adjacents à la précision STEP", () => {
    const presqueJointes = { ...source, tremies: [rectangle(41, 21, 1.0000004, 1), rectangle(42.00000049, 21, 1, 1)] };
    expect(mesurer(presqueJointes)).toMatchObject({ ok: false, motif: "geometrie", detail: "anneaux-relus-invalides" });
  });

  it("mesure séparément le vide attesté, en contrôlant son plan et sa hauteur", () => {
    const fichier = lireGrapheIfcQ12(step(source));
    if (!fichier.ok) throw Error(JSON.stringify(fichier));
    const vide = { contour: source.tremies[0]!, base, hauteur };
    const lu = mesurerVideIfcQ12(fichier.graphe, 15, vide);
    expect(lu).toMatchObject({ ok: true, volume: { avant: hauteur, apres: 0.4, unite: "m3" } });
    if (lu.ok) expect(lu.volume.borne).toBeGreaterThanOrEqual(lu.volume.ecart);
    expect(mesurerVideIfcQ12(fichier.graphe, 15, { ...vide, hauteur: hauteur + 0.1 }))
      .toEqual({ ok: false, motif: "geometrie", detail: "extrusion-vide-contradictoire", step: 15 });
    expect(mesurerVideIfcQ12(fichier.graphe, 15, { ...vide, contour: source.tremies[1]! }))
      .toEqual({ ok: false, motif: "geometrie", detail: "contour-vide-contradictoire", step: 15 });
  });

  it("reprend le placement relatif d’une trémie F074 uniquement sur son hôte et ses axes identitaires", () => {
    const fichier = step(source)
      .replace("DATA;\n", `DATA;
#80=IFCLOCALPLACEMENT(#8,#7);
#81=IFCLOCALPLACEMENT($,#7);
#82=IFCCARTESIANPOINT((0.,0.,0.1));
#83=IFCAXIS2PLACEMENT3D(#82,$,$);
`)
      .replace(`#15=IFCOPENINGELEMENT('${guid(15)}',$,$,$,$,#8,`, `#15=IFCOPENINGELEMENT('${guid(15)}',$,$,$,$,#80,`);
    const vide = { contour: source.tremies[0]!, base, hauteur };
    function mesurerRelatif(texte: string, attendu = vide) {
      const lu = lireGrapheIfcQ12(texte);
      if (!lu.ok) throw Error(JSON.stringify(lu));
      return mesurerVideIfcQ12(lu.graphe, 15, attendu);
    }

    expect(mesurerRelatif(fichier)).toMatchObject({ ok: true, volume: { apres: 0.4, unite: "m3" } });
    expect(mesurer(source, fichier)).toMatchObject({ ok: true, volumeNet: { apres: 8.4, unite: "m3" } });
    const incoherent = { ok: false, motif: "geometrie", detail: "extrusion-vide-contradictoire", step: 15 };
    // Même repère numérique, mais un autre parent que le placement de la dalle hôte.
    expect(mesurerRelatif(fichier.replace("#80=IFCLOCALPLACEMENT(#8,#7)", "#80=IFCLOCALPLACEMENT(#81,#7)"))).toEqual(incoherent);
    expect(mesurerRelatif(fichier.replace("#80=IFCLOCALPLACEMENT(#8,#7)", "#80=IFCLOCALPLACEMENT(#8,#83)"))).toEqual(incoherent);
    expect(mesurerRelatif(fichier.replace("#8=IFCLOCALPLACEMENT($,#7)", "#8=IFCLOCALPLACEMENT($,#83)"))).toEqual(incoherent);
    const contour = vide.contour.map(p => ({ ...p, x: p.x + 2e-6 }));
    expect(mesurerRelatif(fichier, { ...vide, contour }))
      .toEqual({ ok: false, motif: "geometrie", detail: "contour-vide-contradictoire", step: 15 });
  });
});
