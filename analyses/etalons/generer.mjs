/**
 * Fichiers étalons d'échange et de précision (X-109, N095) : produits ici par du calcul élémentaire, sans une seule fonction
 * de Fadi, pour que l'application ne se contrôle pas elle-même. Même programme, mêmes octets.
 *
 *   node analyses/etalons/generer.mjs            récrit les fichiers
 *   node analyses/etalons/generer.mjs <dossier>  les écrit ailleurs (contrôle de la CI)
 *
 * Coordonnées fictives : origine conventionnelle du Lambert 93 (700 000 ; 6 600 000) ou voisine. Aucun projet, aucun lieu.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fichiers = new Map();
const poser = (nom, lignes) => fichiers.set(nom, lignes.join("\n") + "\n");
/** Nombre décimal court, sans bruit binaire. */
const n = (v, d = 9) => String(Number(v.toFixed(d)) || 0);

// ------------------------------------------------------------------------------------------------ DXF
const dxf = (unite, calques, entites, blocs = []) => [
  0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1015", ...(unite === null ? [] : [9, "$INSUNITS", 70, unite]), 0, "ENDSEC",
  0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, calques.length, ...calques.flatMap((c) => [0, "LAYER", 2, c.nom, 70, 0, 62, c.couleur ?? 7, 6, "CONTINUOUS", ...(c.epaisseur ? [370, c.epaisseur] : [])]), 0, "ENDTAB", 0, "ENDSEC",
  ...(blocs.length ? [0, "SECTION", 2, "BLOCKS", ...blocs.flat(), 0, "ENDSEC"] : []),
  0, "SECTION", 2, "ENTITIES", ...entites.flat(), 0, "ENDSEC", 0, "EOF",
].map(String);
const ligne = (k, a, b) => [0, "LINE", 8, k, 10, n(a[0]), 20, n(a[1]), 11, n(b[0]), 21, n(b[1])];
const poly = (k, pts) => [0, "LWPOLYLINE", 8, k, 90, pts.length, 70, 1, ...pts.flatMap(([x, y, b]) => [10, n(x), 20, n(y), ...(b ? [42, n(b)] : [])])];
const cercle = (k, c, r) => [0, "CIRCLE", 8, k, 10, n(c[0]), 20, n(c[1]), 40, n(r)];
const u = (t) => [...t].map((c) => (c.codePointAt(0) > 126 ? `\\U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}` : c)).join("");

// ET-A-07 : vingt calques, dix au gabarit ISO 13567 (agent 2, élément 6, présentation 2), dix hors gabarit.
const ISO = ["A-B231--E-", "A-B232--E-", "A-B233--T-", "A-B313--E-", "S-B21---E-", "S-B22---E-", "S-B23---D-", "M-H56---E-", "E-H63---E-", "L-A32---E-"];
const HORS = ["Murs", "cloisons", "A-B231", "A-B231--E-XX", "a-b231--e-", "Élévation", "MOBILIER 1", "B231--E-", "A_B231__E_", "COTES"];
const SERIE = [13, 18, 25, 35, 50, 70, 100];
const calques = [...ISO, ...HORS].map((nom, i) => ({ nom, couleur: 1 + (i % 7), epaisseur: SERIE[i % SERIE.length] }));
poser("echange/ET-A-07-calques.dxf", dxf(4, calques.map((c) => ({ ...c, nom: u(c.nom) })), calques.map((c, i) => ligne(u(c.nom), [0, i * 100], [1000, i * 100]))));
poser("echange/ET-A-07-calques.csv", ["nom;gabarit;epaisseur_mm;code_370", ...calques.map((c, i) => `${c.nom};${i < 10 ? "conforme" : "hors gabarit"};${c.epaisseur / 100};${c.epaisseur}`)]);

// ET-A-08 : fond de géomètre loin de l'origine, en mètres ; variante au fichier sans unité ($INSUNITS = 0).
const [X, Y] = [700000, 6600000];
const fond = [
  poly("PARCELLE", [[X, Y], [X + 40, Y], [X + 40, Y + 25], [X, Y + 25]]),
  poly("BATI", [[X + 5, Y + 5], [X + 17, Y + 5], [X + 17, Y + 13, 1], [X + 5, Y + 13]]),
  ligne("VOIRIE", [X - 5, Y - 3], [X + 45, Y - 3]), ligne("VOIRIE", [X - 5, Y - 9.5], [X + 45, Y - 9.5]),
  [0, "ARC", 8, "VOIRIE", 10, n(X + 45), 20, n(Y + 2), 40, 5, 50, 270, 51, 360], cercle("ARBRES", [X + 30, Y + 18], 1.25),
  [0, "INSERT", 8, "BORNES", 2, "BORNE", 10, X, 20, Y], [0, "INSERT", 8, "BORNES", 2, "BORNE", 10, X + 40, 20, Y + 25],
  [0, "TEXT", 8, "TEXTES", 10, X + 10, 20, Y + 9, 40, 0.5, 1, "101.25"],
  [0, "MTEXT", 8, "TEXTES", 10, X + 2, 20, Y + 22, 40, 0.5, 71, 1, 1, u("Pièce d'eau")],
];
const borne = [[0, "BLOCK", 8, "0", 2, "BORNE", 70, 0, 10, 0, 20, 0, ...cercle("0", [0, 0], 0.1), ...ligne("0", [-0.2, 0], [0.2, 0]), ...ligne("0", [0, -0.2], [0, 0.2]), 0, "ENDBLK", 8, "0"]];
const calquesFond = ["PARCELLE", "BATI", "VOIRIE", "ARBRES", "BORNES", "TEXTES"].map((nom) => ({ nom }));
poser("echange/ET-A-08-fond-geometre.dxf", dxf(6, calquesFond, fond, borne));
poser("echange/ET-A-08-sans-unite.dxf", dxf(0, calquesFond, fond, borne));

// ET-A-09 : accents, ligature, exposant, signes ; hauteurs 2,5, 3,5 et 5 mm.
const TEXTES = ["Séjour – 25,40 m²", "Pièce d'eau", "Œil-de-bœuf", "⌀ 0,80", "±0,00"];
const textes = TEXTES.flatMap((t, i) => [2.5, 3.5, 5].map((h, j) => ({ t, h, x: j * 80, y: i * 10 })));
poser("echange/ET-A-09-textes.dxf", dxf(4, [{ nom: "TEXTES" }], textes.map((q) => [0, "TEXT", 8, "TEXTES", 10, q.x, 20, q.y, 40, q.h, 1, u(q.t)])));
poser("echange/ET-A-09-textes.csv", ["texte;hauteur_mm", ...textes.map((q) => `${q.t};${q.h}`)]);

// E-FAB-08 : panneau 600 × 400 × 18, quatre perçages Ø 8, rainure 4 × 8.
poser("fabrication/E-FAB-08-panneau.dxf", dxf(4, [{ nom: "DECOUPE_EXTERIEURE" }, { nom: "PERCAGE_12MM" }, { nom: "RAINURE_8MM" }], [
  poly("DECOUPE_EXTERIEURE", [[0, 0], [600, 0], [600, 400], [0, 400]]),
  ...[[37, 37], [563, 37], [563, 363], [37, 363]].map((c) => cercle("PERCAGE_12MM", c, 4)),
  poly("RAINURE_8MM", [[20, 380], [580, 380], [580, 384], [20, 384]]),
]));

// ------------------------------------------------------------------------------------------------ OBJ, STL
/** Boîte (x, y, z, dx, dy, dz) : huit sommets, six faces de quatre sommets orientées vers l'extérieur. */
const boite = ([x, y, z, dx, dy, dz]) => ({
  s: [[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z], [x, y, z + dz], [x + dx, y, z + dz], [x + dx, y + dy, z + dz], [x, y + dy, z + dz]],
  f: [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]],
});
const obj = (objets) => {
  const l = ["# Étalon Fadi, unités : mètres, Z vers le haut"];
  let base = 0;
  for (const [nom, { s, f }] of objets) {
    l.push(`o ${nom}`, ...s.map((p) => `v ${p.map((c) => n(c)).join(" ")}`), ...f.map((q) => `f ${q.map((i) => i + base).join(" ")}`));
    base += s.length;
  }
  return l;
};
const couches = [["Beton", [0, 0, 0, 5, 0.2, 3]], ["Isolant", [0, 0.2, 0, 5, 0.1, 3]], ["Platre", [0, 0.3, 0, 5, 0.013, 3]]];
poser("precision/ET-A-05-mur-multicouche.obj", obj(couches.map(([nom, b]) => [nom, boite(b)])));
const ouvert = boite([0, 0, 0, 4, 0.2, 3]);
poser("precision/ET-A-06-maillage-ouvert.obj", obj([["Mur_ouvert", { s: ouvert.s, f: ouvert.f.filter((_, i) => i !== 3) }]]));
const EN_L = [["Corps", [0, 0, 0, 10, 6, 6]], ["Aile", [0, 6.5, 0, 4, 6, 3]], ["Auvent", [4.5, 7, 2.6, 3, 2, 0.2]], ["Poutre", [4.5, 7, 2.3, 3, 0.2, 0.3]]];
poser("precision/ET-A-13-batiment-en-l.obj", obj(EN_L.map(([nom, b]) => [nom, boite(b)])));
poser("precision/ET-A-13-batiment-en-l.csv", ["objet;x;y;z;dx;dy;dz", ...EN_L.map(([nom, b]) => [nom, ...b].join(";"))]);

const cube = boite([0, 0, 0, 0.02, 0.02, 0.02]);
const [cubeRetourne, cubeOuvert] = [{ s: cube.s, f: cube.f.map((q, i) => (i === 1 ? [...q].reverse() : q)) }, { s: cube.s, f: cube.f.filter((_, i) => i !== 1) }];
// Jonction en T : l'arête basse avant porte un sommet au milieu, connu de la seule face du dessous.
const cubeEnT = { s: [...cube.s, [0.01, 0, 0]], f: [[1, 4, 3, 2, 9], ...cube.f.slice(1)] };
poser("fabrication/E-FAB-10-face-retournee.obj", obj([["Cube", cubeRetourne]]));
poser("fabrication/E-FAB-10-bord-libre.obj", obj([["Cube", cubeOuvert]]));
poser("fabrication/E-FAB-10-jonction-en-t.obj", obj([["Cube", cubeEnT]]));
const caisson = [0, 0, 0, 0.72, 0.56, 0.018];
poser("fabrication/E-FAB-12-caisson-origine.obj", obj([["Caisson", boite(caisson)]]));
poser("fabrication/E-FAB-12-caisson-loin.obj", obj([["Caisson", boite([712345.678, 6612123.456, 0, 0.72, 0.56, 0.018])]]));
poser("fabrication/E-FAB-11-maquette.obj", obj([["Mur", boite([0, 0, 0, 5, 0.2, 2.5])], ["Garde_corps", boite([6, 0, 0, 3, 0.05, 1])]]));

/** STL ASCII en millimètres ; la normale vient du sens de parcours. */
const stl = (nom, triangles) => [`solid ${nom}`, ...triangles.flatMap(([a, b, c]) => {
  const [p, q] = [b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i])];
  const w = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const l = Math.hypot(...w);
  return [`facet normal ${w.map((v) => n(v / l, 6)).join(" ")}`, "outer loop", ...[a, b, c].map((s) => `vertex ${s.map((v) => n(v, 6)).join(" ")}`), "endloop", "endfacet"];
}), `endsolid ${nom}`];
const enMm = boite([0, 0, 0, 20, 20, 20]);
poser("fabrication/E-FAB-09-cube-20mm.stl", stl("cube_20mm", enMm.f.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]].map((t) => t.map((i) => enMm.s[i - 1])))));
const [R, H, N] = [5, 20, 24];
const bord = (i, z) => [R * Math.cos((2 * Math.PI * i) / N), R * Math.sin((2 * Math.PI * i) / N), z];
poser("fabrication/E-FAB-09-cylindre-24-cotes.stl", stl("cylindre_d10_h20", Array.from({ length: N }, (_, i) => i).flatMap((i) => [
  [bord(i, 0), bord(i + 1, 0), bord(i + 1, H)], [bord(i, 0), bord(i + 1, H), bord(i, H)], [[0, 0, 0], bord(i + 1, 0), bord(i, 0)], [[0, 0, H], bord(i, H), bord(i + 1, H)],
])));

// ------------------------------------------------------------------------------------------------ Terrain
// E-FAB-13 et 14 : cent points, plan incliné de 2 % vers l'est, altitude 100,000 à l'ouest.
const semis = Array.from({ length: 100 }, (_, k) => [712000 + (k % 10) * 5, 6612000 + Math.floor(k / 10) * 5, 100 + (k % 10) * 5 * 0.02]);
poser("fabrication/E-FAB-13-semis.xyz", semis.map(([x, y, z]) => `${n(x, 3)} ${n(y, 3)} ${z.toFixed(3)}`));
const mailles = Array.from({ length: 81 }, (_, k) => (k % 9) + 1 + Math.floor(k / 9) * 10);
poser("fabrication/E-FAB-14-terrain.landxml", [
  '<?xml version="1.0" encoding="UTF-8"?>', '<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-12-25" time="12:00:00">',
  '<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA"/></Units>',
  '<CoordinateSystem epsgCode="2154" horizontalDatum="RGF93" verticalDatum="NGF-IGN69"/>', '<Surfaces><Surface name="Terrain_2_pour_cent"><Definition surfType="TIN">', "<Pnts>",
  ...semis.map(([x, y, z], i) => `<P id="${i + 1}">${y.toFixed(3)} ${x.toFixed(3)} ${z.toFixed(3)}</P>`), "</Pnts>", "<Faces>",
  ...mailles.flatMap((a) => [`<F>${a} ${a + 1} ${a + 11}</F>`, `<F>${a} ${a + 11} ${a + 10}</F>`]), "</Faces>", "</Definition></Surface></Surfaces>", "</LandXML>",
]);

// ------------------------------------------------------------------------------------------------ Précision
// ET-A-02 : mire d'échelle (segments en mètres, au sol).
poser("precision/ET-A-02-mire.csv", ["nom;x1;y1;x2;y2;longueur_m", "carre bas;0;0;10;0;10", "carre droite;10;0;10;10;10", "carre haut;10;10;0;10;10", "carre gauche;0;10;0;0;10",
  "un metre;2;2;3;2;1", "un decimetre;2;3;2.1;3;0.1", "un millimetre;2;4;2.001;4;0.001"]);

// ET-A-03 : cinquante saisies, six unités, expressions.
const saisies = [
  ["2400", "mm", 2.4], ["600.5", "mm", 0.6005], ["37", "mm", 0.037], ["9.5", "mm", 0.0095], ["0.1", "mm", 0.0001], ["2350", "mm", 2.35], ["1", "mm", 0.001], ["12345.6", "mm", 12.3456],
  ["240", "cm", 2.4], ["60.05", "cm", 0.6005], ["0.01", "cm", 0.0001], ["1", "cm", 0.01], ["2.4", "m", 2.4], ["0.6005", "m", 0.6005], ["0.0001", "m", 0.0001], ["10", "m", 10], ["100.8334", "m", 100.8334],
  ["0.0024", "km", 2.4], ["1", "km", 1000], ["1.5", "km", 1500], ["1", "in", 0.0254], ["39.5", "in", 1.0033], ["0.25", "in", 0.00635], ["12", "in", 0.3048], ["1", "ft", 0.3048], ["10", "ft", 3.048], ["0.5", "ft", 0.1524],
  ["2400mm", "m", 2.4], ["240cm", "m", 2.4], ["2.4m", "mm", 2.4], ["0.0024km", "m", 2.4], ["1in", "m", 0.0254], ["1ft", "m", 0.3048], ["600.5mm", "cm", 0.6005], ["18mm", "m", 0.018], ["3.2mm", "m", 0.0032],
  ["2400-2*50", "mm", 2.3], ["2400 - 2*50", "mm", 2.3], ["(2400-100)/2", "mm", 1.15], ["3*600.5", "mm", 1.8015], ["2.5+0.18", "m", 2.68], ["12*0.8334", "m", 10.0008], ["1m-18mm", "m", 0.982], ["2*(1+0.25)", "m", 2.5],
  ["10/4", "m", 2.5], ["1m+1cm+1mm", "m", 1.011], ["600+2*18", "mm", 0.636], ["720-2*(18+3.2)", "mm", 0.6776], ["1ft+1in", "m", 0.3302], ["0.1+0.2", "m", 0.3],
];
if (saisies.length !== 50) throw new Error(`ET-A-03 : ${saisies.length} saisies`);
poser("precision/ET-A-03-saisies.csv", ["saisie;unite_projet;valeur_m", ...saisies.map((q) => q.join(";"))]);

// ET-A-04 : cotes à montrer avec ou sans « ≈ », façade de douze baies de 0,8334 m.
poser("precision/ET-A-04-cotes.csv", ["valeur_m;decimales;exacte", ...[[2.4, 2, "oui"], [2.405, 2, "non"], [2.405, 3, "oui"], [0.8334, 2, "non"], [0.8334, 4, "oui"], [10.0008, 2, "non"], [10, 2, "oui"], [0.6004, 3, "non"], [0.5996, 4, "oui"]].map((q) => q.join(";"))]);
poser("precision/ET-A-04-facade.csv", ["baie;debut_m;fin_m", ...Array.from({ length: 12 }, (_, i) => `${i + 1};${n(i * 0.8334)};${n((i + 1) * 0.8334)}`)]);

// ET-A-10 : épaisseurs de trait de la série ISO 128, en millimètres, en points et en code DXF 370.
poser("precision/ET-A-10-traits.csv", ["epaisseur_mm;points;code_370", ...[0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2].map((e) => `${e};${n((e * 72) / 25.4, 4)};${Math.round(e * 100)}`)]);

// ET-A-11 : quinze quasi-coïncidences et cinq cas sains, un contour par cas, à 10 m les uns des autres.
const cas = [];
for (let i = 0; i < 10; i++) cas.push([`sommets-${i + 1}`, "confondus", [[0, 0], [2, 0]], [[2.0003, 0], [4, 1]]]);
const t = Math.tan((0.1 * Math.PI) / 180);
for (let i = 0; i < 5; i++) cas.push([`angle-${i + 1}`, "angle", [[0, 0], [3, 0], [3, 3 * (1 + i / 10)], [3 * (1 + i / 10) * t, 3 * (1 + i / 10)]]]);
for (let i = 0; i < 5; i++) cas.push([`sain-${i + 1}`, "sain", [[0, 0], [3, 0], [3, 2 + i / 10], [0, 2 + i / 10]]]);
poser("precision/ET-A-11-quasi-coincidences.json", [JSON.stringify(cas.map(([nom, defaut, ...traces], i) => ({ nom, defaut, traces: traces.map((l) => l.map(([x, y]) => [Number(n(x + (i % 5) * 10)), Number(n(y + Math.floor(i / 5) * 10))])) })), null, 1)]);

// ET-A-14 : formats de planche (points PostScript, un point = 25,4 / 72 mm).
poser("precision/ET-A-14-formats.csv", ["format;largeur_mm;hauteur_mm;largeur_pt;hauteur_pt", ...[["A4", 210, 297], ["A3", 297, 420], ["A2", 420, 594], ["A1", 594, 841], ["A0", 841, 1189]].map(([f, l, h]) => `${f};${l};${h};${n((l * 72) / 25.4, 2)};${n((h * 72) / 25.4, 2)}`)]);

// ET-A-15 et ER-25 : surfaces non rondes ; le total se fait sur les valeurs internes.
const pieces = [["Séjour", 5.137, 4.043], ["Cuisine", 3.333, 2.777], ["Chambre 1", 3.017, 3.491], ["Chambre 2", 2.983, 3.111], ["Salle d'eau", 1.905, 2.405], ["Dégagement", 1.137, 3.719], ["Œil-de-bœuf", 1.043, 1.217], ["Cellier", 1.337, 1.783]];
poser("precision/ET-A-15-surfaces.csv", ["local;largeur_m;longueur_m;surface_m2", ...pieces.map(([p, a, b]) => `${p};${a};${b};${n(a * b)}`), `Total;;;${n(pieces.reduce((s, [, a, b]) => s + a * b, 0))}`]);
poser("reglementaire/ER-25-arrondis.csv", ["local;largeur_m;longueur_m;surface_m2", ...[1, 2, 3, 4, 5].map((i) => `Local ${i};2.51;4;10.04`), "Chambre;2.249;4;8.996"]);

// ------------------------------------------------------------------------------------------------ Réglementaire (géométrie seule)
/** Rectangles signés : la surface du cas est la somme des aires, comptées en plus ou en moins. */
const surfaces = [
  ["ER-01", "Surface de plancher, maison à étage", 136.12, [["Rez, nu intérieur", 1, 9.4, 7.4], ["Étage, nu intérieur", 1, 9.4, 7.4], ["Trémie", -1, 1, 3]]],
  ["ER-02", "Surface de plancher, garage déduit", 118.12, [["Rez", 1, 9.4, 7.4], ["Étage", 1, 9.4, 7.4], ["Trémie", -1, 1, 3], ["Garage", -1, 3, 6]]],
  ["ER-03", "Surface de plancher, comble", 113.56, [["Rez", 1, 9.4, 7.4], ["Comble au-dessus de 1,80 m", 1, 9.4, 5], ["Trémie", -1, 1, 3]]],
  ["ER-04", "Emprise au sol", 89.6, [["Bâtiment", 1, 10, 8], ["Auvent sur poteaux", 1, 2, 3], ["Balcon en surplomb", 1, 1.2, 3]]],
  ["ER-05", "Surface habitable", 130.14, [["Rez", 1, 9.4, 7.4], ["Cloisons du rez", -1, 20, 0.07], ["Cage d'escalier", -1, 1, 3], ["Gaine du rez", -1, 0.3, 0.3], ["Étage", 1, 9.4, 7.4], ["Trémie", -1, 1, 3], ["Cloisons de l'étage", -1, 20, 0.07], ["Gaine de l'étage", -1, 0.3, 0.3]]],
  ["ER-06", "Surface privative, comble", 28.3, [["Lot au-dessus de 1,80 m", 1, 8, 3.6], ["Cloisons", -1, 1, 0.5]]],
  ["ER-23", "Surface de plancher, trois niveaux", 360, [["Niveau 0", 1, 12, 10], ["Niveau 1", 1, 12, 10], ["Niveau 2", 1, 12, 10]]],
  ["ER-24", "Plan en L, retrait de 10 × 8", 520, [["Plan", 1, 30, 20], ["Retrait", -1, 10, 8]]],
];
poser("reglementaire/ER-surfaces.json", [JSON.stringify(surfaces.map(([id, objet, surface, r]) => ({ id, objet, surface_m2: surface, rectangles: r.map(([nom, signe, largeur, longueur]) => ({ nom, signe, largeur, longueur })) })), null, 1)]);
// ER-07 et E-FAB-15 : hauteur à franchir = n × h, ligne de foulée = (n − 1) × g.
poser("reglementaire/ER-07-escaliers.csv", ["cas;contremarches;hauteur_marche_m;giron_m;hauteur_m;foulee_m;blondel_m",
  ...[["ER-07 A", 16, 0.17, 0.28], ["ER-07 B", 15, 0.18, 0.28], ["ER-07 C", 15, 0.185, 0.28], ["ER-07 D", 17, 0.16, 0.3], ["E-FAB-15 A", 5, 0.16, 0.3], ["E-FAB-15 B", 5, 0.19, 0.25]].map(([c, k, h, g]) => [c, k, h, g, n(k * h), n((k - 1) * g), n(2 * h + g)].join(";"))]);
poser("reglementaire/ER-09-rampes.csv", ["cas;hauteur_m;longueur_m;pente", ...[["ER-09 A", 0.4, 8], ["ER-09 B", 0.4, 5], ["ER-09 C", 0.05, 0.5], ["ER-09 D", 0.6, 12], ["E-FAB-16 A", 0.8, 20], ["E-FAB-16 B", 0.44, 8], ["E-FAB-16 C", 0.09, 1]].map(([c, h, l]) => [c, h, l, n(h / l)].join(";"))]);

// ------------------------------------------------------------------------------------------------ Fabrication (débit)
poser("fabrication/E-FAB-05-cuisine.csv", ["repere;longueur_mm;largeur_mm;fil", ...[["C1", 720, 560, "bloque"], ["C2", 720, 560, "bloque"], ["C3", 720, 560, "bloque"], ["C4", 720, 560, "bloque"], ["F1", 716, 597, "libre"], ["F2", 716, 597, "libre"], ["F3", 716, 397, "libre"], ["B1", 564, 540, "libre"], ["B2", 564, 540, "libre"], ["T1", 564, 100, "libre"], ["T2", 564, 100, "libre"], ["E1", 562, 520, "libre"]].map((q) => q.join(";"))]);
poser("fabrication/E-FAB-20-traverses.csv", ["repere;longueur_mm;affichage_mm", "T1;600.4;600,4", "T2;599.6;599,6"]);

const sortie = process.argv[2] ?? dirname(fileURLToPath(import.meta.url));
for (const [nom, texte] of fichiers) {
  mkdirSync(dirname(join(sortie, nom)), { recursive: true });
  writeFileSync(join(sortie, nom), texte);
}
console.log(`${fichiers.size} fichiers étalons écrits.`);
