// Lot SU-3 : site privé, périmètres déclarés, lecture KML / KMZ synthétique, décision des sorties réseau.
// Toutes les coordonnées sont synthétiques (carrés autour de 0° / 0°) : aucun site réel.
import { describe, expect, it } from "vitest";
import {
  avertissementsPerimetres, centreSite, cercleWgs84, contoursPerimetres, decisionSortie, distanceM, ECHELLES_PERIMETRE, empriseSite, geometrieDepuisKml,
  lireFichierKmlSite, lireKmlSite, ErreurKmlSite, PERIMETRES_NON_DEFINIS, SORTIES_RESEAU, validerSitePrive, type GeometrieSite,
} from "./index.js";

const carre = (x: number, y: number, c = 0.001) => [[x, y], [x + c, y], [x + c, y + c], [x, y + c], [x, y]];
const poly = (x = 0, y = 0): GeometrieSite => ({ repere: "geographic", type: "Polygon", coordinates: [carre(x, y) as [number, number][]] });

describe("site privé (SU-3) : validation", () => {
  it("accepte un polygone tagué geographic ; portée toujours privée ; périmètres non définis par défaut", () => {
    const r = validerSitePrive({ nom: "  Essai  ", origine: "dessin", geometrie: poly() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.site).toMatchObject({ nom: "Essai", portee: "privee", origine: "dessin" });
    expect(r.site.perimetres).toEqual(PERIMETRES_NON_DEFINIS);
    expect(r.site.perimetres.every((p) => p.rayonM === null)).toBe(true);
  });

  it("refuse sans repère tagué, un repère autre, une portée publique, un anneau ouvert, des coordonnées hors WGS 84", () => {
    const sans = { type: "Polygon", coordinates: [carre(0, 0)] };
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: sans })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: { ...sans, repere: "cadastral" } })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", portee: "commune", geometrie: poly() })).toMatchObject({ ok: false, champ: "portee" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: { repere: "geographic", type: "Polygon", coordinates: [carre(0, 0).slice(0, 4)] } })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: { repere: "geographic", type: "Polygon", coordinates: [carre(200, 0)] } })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "", origine: "dessin", geometrie: poly() })).toMatchObject({ ok: false, champ: "nom" });
    expect(validerSitePrive({ nom: "S", origine: "ailleurs", geometrie: poly() })).toMatchObject({ ok: false, champ: "origine" });
  });

  it("point seulement pour un emplacement ; MultiPolygon admis", () => {
    const pt = { repere: "geographic", type: "Point", coordinates: [0.5, 0.5] };
    expect(validerSitePrive({ nom: "S", origine: "emplacement", geometrie: pt }).ok).toBe(true);
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: pt })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "S", origine: "emplacement", geometrie: poly() })).toMatchObject({ ok: false, champ: "geometrie" });
    expect(validerSitePrive({ nom: "S", origine: "kml", geometrie: { repere: "geographic", type: "MultiPolygon", coordinates: [[carre(0, 0)], [carre(0.01, 0)]] } }).ok).toBe(true);
  });

  it("périmètres déclarés : quatre échelles, rayon null (non défini) ou dans les bornes ; jamais zéro ; ordre signalé sans blocage", () => {
    const p = (r: (number | null)[]) => ECHELLES_PERIMETRE.map((echelle, i) => ({ echelle, rayonM: r[i] }));
    const ok = validerSitePrive({ nom: "S", origine: "dessin", geometrie: poly(), perimetres: p([500, null, 20_000, 10_000]) });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(avertissementsPerimetres(ok.site.perimetres)).toEqual([{ echelle: "regional", precedente: "territorial" }]);
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: poly(), perimetres: p([0, null, null, null]) })).toMatchObject({ ok: false, champ: "perimetres" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: poly(), perimetres: p([1, 2, 3]).slice(0, 3) })).toMatchObject({ ok: false, champ: "perimetres" });
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: poly(), perimetres: [...p([1, 2, 3, 4]).slice(0, 3), { echelle: "local", rayonM: 5 }] })).toMatchObject({ ok: false, champ: "perimetres" });
  });

  it("centre d'un multipolygone : sens de parcours des anneaux sans effet (aires absolues)", () => {
    const carre = (x: number, cote: number, inverse: boolean): [number, number][] => {
      const r: [number, number][] = [[x, 0], [x + cote, 0], [x + cote, cote], [x, cote], [x, 0]];
      return inverse ? r.reverse() : r;
    };
    const attendu = (0.0005 * 1e-6 + 0.00225 * 0.25e-6) / 1.25e-6;
    for (const inverse of [false, true]) {
      const c = centreSite({ repere: "geographic", type: "MultiPolygon", coordinates: [[carre(0, 0.001, false)], [carre(0.002, 0.0005, inverse)]] } as GeometrieSite);
      expect(c.lon).toBeCloseTo(attendu, 9);
    }
  });

  it("centre d'un petit site loin de l'origine : exact, et stable à l'arrondi à neuf décimales que le serveur relit", () => {
    const anneau = (x: number, y: number): number[][] => [[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]];
    const polygone = (a: number[][]) => ({ repere: "geographic", type: "Polygon", coordinates: [a] }) as unknown as GeometrieSite;
    const g = polygone(anneau(6.632, 46.519));
    const arrondi = polygone(anneau(6.632, 46.519).map((p) => p.map((v) => Number(v.toFixed(9)))));
    const c = centreSite(g), r = centreSite(arrondi);
    expect(c.lon).toBeCloseTo(6.6325, 9);
    expect(c.lat).toBeCloseTo(46.5195, 9);
    expect(Math.abs(c.lon - r.lon)).toBeLessThan(1e-9);
    expect(Math.abs(c.lat - r.lat)).toBeLessThan(1e-9);
  });

  it("centre, emprise et cercles des seuls périmètres définis (rayon mesuré sur la sphère)", () => {
    const g = poly(0, 0);
    const c = centreSite(g);
    expect(c.repere).toBe("geographic");
    expect(c.lon).toBeCloseTo(0.0005, 9);
    expect(c.lat).toBeCloseTo(0.0005, 9);
    expect(empriseSite(g)).toEqual([0, 0, 0.001, 0.001]);
    const contours = contoursPerimetres({ geometrie: g, perimetres: ECHELLES_PERIMETRE.map((echelle, i) => ({ echelle, rayonM: i === 1 ? 1000 : null })) });
    expect(contours.map((x) => x.echelle)).toEqual(["urbain"]);
    const anneau = cercleWgs84(c, 1000);
    expect(anneau[0]).toEqual(anneau[anneau.length - 1]);
    for (const q of anneau) expect(distanceM(c, { repere: "geographic", lon: q[0], lat: q[1] })).toBeCloseTo(1000, 0);
  });
});

describe("sorties réseau (SU-3) : garde de confidentialité", () => {
  it("terrain distant et géocodeur gardés : refusés tant qu'un site privé est actif ; fond du navigateur non gardé (déclaré)", () => {
    expect(decisionSortie("terrain-distant", true)).toMatchObject({ autorisee: false });
    expect(decisionSortie("terrain-distant", false)).toEqual({ autorisee: true });
    expect(decisionSortie("geocodeur", true)).toMatchObject({ autorisee: false });
    expect(decisionSortie("fond-fournisseur", true)).toEqual({ autorisee: true });
    expect(SORTIES_RESEAU.find((s) => s.id === "fond-fournisseur")).toMatchObject({ par: "navigateur", parametre: "vue-affichee", gardee: false });
  });

  it("T11-3 : le relais de tuiles par le serveur est gardé comme toute lecture du serveur", () => {
    expect(decisionSortie("fond-relais", true)).toMatchObject({ autorisee: false });
    expect(decisionSortie("fond-relais", false)).toEqual({ autorisee: true });
    expect(SORTIES_RESEAU.find((s) => s.id === "fond-relais")).toMatchObject({ par: "serveur", parametre: "vue-affichee", gardee: true });
  });
});

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Synthétique</name>
<!-- fixture synthétique : aucun lieu réel -->
<Folder><name>Lots</name>
<Placemark><name>Lot A &amp; B</name><Polygon><outerBoundaryIs><LinearRing><coordinates>0,0,12 0.001,0,12 0.001,0.001,12 0,0.001,12 0,0,12</coordinates></LinearRing></outerBoundaryIs>
<innerBoundaryIs><LinearRing><coordinates>0.0004,0.0004 0.0006,0.0004 0.0006,0.0006 0.0004,0.0004</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
<Placemark><MultiGeometry><Polygon><outerBoundaryIs><LinearRing><coordinates>0.002,0 0.003,0 0.003,0.001</coordinates></LinearRing></outerBoundaryIs></Polygon>
<LineString><coordinates>0,0 1,1</coordinates></LineString><Point><coordinates>0,0</coordinates></Point></MultiGeometry></Placemark>
</Folder><Placemark><name>Repère</name><Point><coordinates>0.5,0.5</coordinates></Point></Placemark>
<GroundOverlay><name>image</name></GroundOverlay></Document></kml>`;

/** Archive ZIP synthétique (une entrée), stockée ou compressée — écrite ici pour le test seulement. */
async function zip(nom: string, texte: string, compresser: boolean): Promise<Uint8Array> {
  const donnees = new TextEncoder().encode(texte);
  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff; for (const o of donnees) c = table[(c ^ o) & 0xff]! ^ (c >>> 8);
  const crc = (c ^ 0xffffffff) >>> 0;
  const brut = compresser ? new Uint8Array(await new Response(new Blob([donnees]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()) : donnees;
  const n = new TextEncoder().encode(nom);
  const loc = new Uint8Array(30 + n.length), cen = new Uint8Array(46 + n.length), fin = new Uint8Array(22);
  const lv = new DataView(loc.buffer), cv = new DataView(cen.buffer), fv = new DataView(fin.buffer);
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, compresser ? 8 : 0, true); lv.setUint32(14, crc, true); lv.setUint32(18, brut.length, true); lv.setUint32(22, donnees.length, true); lv.setUint16(26, n.length, true); loc.set(n, 30);
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, compresser ? 8 : 0, true); cv.setUint32(16, crc, true); cv.setUint32(20, brut.length, true); cv.setUint32(24, donnees.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, 0, true); cen.set(n, 46);
  fv.setUint32(0, 0x06054b50, true); fv.setUint16(8, 1, true); fv.setUint16(10, 1, true); fv.setUint32(12, cen.length, true); fv.setUint32(16, loc.length + brut.length, true);
  const r = new Uint8Array(loc.length + brut.length + cen.length + fin.length);
  r.set(loc, 0); r.set(brut, loc.length); r.set(cen, loc.length + brut.length); r.set(fin, loc.length + brut.length + cen.length);
  return r;
}

describe("lecture KML / KMZ de site (SU-3, fixture synthétique)", () => {
  it("polygones (contour et trous, anneaux refermés), lignes / points / superpositions écartés avec compte rendu, altitudes signalées", () => {
    const l = lireKmlSite(KML);
    expect(l.nom).toBe("Synthétique");
    expect(l.polygones.map((p) => p.nom)).toEqual(["Lots / Lot A & B", "Polygone 2"]);
    expect(l.polygones[0]!.anneaux).toHaveLength(2);
    expect(l.polygones[0]!.anneaux[0]!).toHaveLength(5);
    expect(l.polygones[1]!.anneaux[0]![3]).toEqual([0.002, 0]);
    expect(l.ecartes).toEqual({ lignes: 1, points: 2, superpositions: 1, modeles3d: 0, trajets: 0, altitudesEcartees: true });
  });

  it("choix explicite des polygones : aucun → rien ; un → Polygon ; plusieurs → MultiPolygon ; la géométrie est valide pour l'API", () => {
    const l = lireKmlSite(KML);
    expect(geometrieDepuisKml(l, [])).toBeNull();
    expect(geometrieDepuisKml(l, [1])?.type).toBe("Polygon");
    const g = geometrieDepuisKml(l, [1, 0, 1])!;
    expect(g).toMatchObject({ repere: "geographic", type: "MultiPolygon" });
    expect(validerSitePrive({ nom: "S", origine: "kml", geometrie: g }).ok).toBe(true);
  });

  it("plusieurs surfaces sous un même nom : chacune porte son rang ; une surface seule n'en porte pas", () => {
    const surface = (x: number) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${x},0 ${x + 0.001},0 ${x + 0.001},0.001</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    const l = lireKmlSite(`<kml><Document><Placemark><name>Seule</name>${surface(0)}</Placemark><Placemark><name>Trois</name><MultiGeometry>${surface(0.01)}${surface(0.02)}${surface(0.03)}</MultiGeometry></Placemark></Document></kml>`);
    expect(l.polygones.map((p) => [p.nom, p.partie])).toEqual([["Seule", undefined], ["Trois", { rang: 1, total: 3 }], ["Trois", { rang: 2, total: 3 }], ["Trois", { rang: 3, total: 3 }]]);
    expect(geometrieDepuisKml(l, [2])).toMatchObject({ type: "Polygon", coordinates: [[[0.02, 0], [0.021, 0], [0.021, 0.001], [0.02, 0]]] });
  });

  it("refuse un fichier qui n'est pas un KML, une coordonnée illisible, un XML tronqué", () => {
    expect(() => lireKmlSite("<gpx></gpx>")).toThrow(ErreurKmlSite);
    expect(() => lireKmlSite('<kml><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>a,b 0,0 1,1</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>')).toThrow(/illisible/);
    expect(() => lireKmlSite("<kml><Document>")).toThrow(ErreurKmlSite);
  });

  it("KMZ stocké ou compressé lu sans réseau ; archive altérée refusée", async () => {
    for (const compresse of [false, true]) {
      const l = await lireFichierKmlSite(await zip("doc.kml", KML, compresse));
      expect(l.polygones).toHaveLength(2);
    }
    const z = await zip("doc.kml", KML, true);
    z[40] = z[40]! ^ 0xff;
    await expect(lireFichierKmlSite(z)).rejects.toThrow(ErreurKmlSite);
    await expect(lireFichierKmlSite(await zip("autre.txt", "x", false))).rejects.toThrow(/sans fichier/);
  });
});
