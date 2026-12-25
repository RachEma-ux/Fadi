import { describe, expect, it } from "vitest";
import { ajouterRectangle, copier, grouper, masquerEntites, modeleVide, modifierAnnotations, peindreFacesCote, peindreOccurrences, pousserTirer, type Modele } from "./geometrie-libre.js";
import { exporterGltf, MATRICE_VERS_GLTF } from "./echanges-gltf.js";
import { construireScene, lireGlb, lireGltfJson, maillagesDeScene, multiplier, poserScene } from "./formats-3d.js";
import { maillagesPlanche } from "./representation.js";
import { v3 } from "./vecteur.js";
import { disponibiliteCoordonnees, MOTIFS_COORDONNEES } from "./echanges-coordonnees.js";
import { rapportExport } from "./echanges-l6.js";

/** Une boîte 2 × 2 × 1 en composant « Tabouret », copiée une fois à x + 3, peinte en chêne ; une face libre à x = 5. */
function planche(): { modele: Modele; chene: string } {
  let chene = "";
  const a = modifierAnnotations(modeleVide(), (an, id) => {
    chene = id("m");
    an.materiaux[chene] = { id: chene, nom: "Chêne", couleur: "#b08040" };
  }).modele;
  const r = ajouterRectangle(a, v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const b = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 1).modele;
  const g = grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom: "Tabouret", genre: "composant" });
  const p = peindreOccurrences(g.modele, [g.occurrence], chene).modele;
  const c = copier(p, [g.occurrence], v3(3, 0, 0)).modele;
  return { modele: ajouterRectangle(c, v3(5, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele, chene };
}

function lireJson(o: Uint8Array): Record<string, unknown> {
  const dv = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const n = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(o.subarray(20, 20 + n))) as Record<string, unknown>;
}

const binDe = (o: Uint8Array) => o.subarray(28 + new DataView(o.buffer, o.byteOffset, o.byteLength).getUint32(12, true));

const boite = (pos: readonly number[]) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, pos[i]!);
    max[i % 3] = Math.max(max[i % 3]!, pos[i]!);
  }
  return [...min, ...max].map((x) => Math.round(x * 1e5) / 1e5);
};

describe("F15 lot 4b — export glTF binaire (.glb)", () => {
  it("en-tête GLB valide, blocs alignés sur 4, octets reproductibles", () => {
    const { modele } = planche();
    const r = exporterGltf(modele, "Esquisse A");
    const dv = new DataView(r.octets.buffer, r.octets.byteOffset, r.octets.byteLength);
    expect(dv.getUint32(0, true)).toBe(0x46546c67);
    expect(dv.getUint32(4, true)).toBe(2);
    expect(dv.getUint32(8, true)).toBe(r.octets.byteLength);
    expect(dv.getUint32(12, true) % 4).toBe(0);
    expect(r.octets.byteLength % 4).toBe(0);
    expect(exporterGltf(modele, "Esquisse A").octets).toEqual(r.octets);
  });

  it("hiérarchie et noms : racine tournée Y vers le haut, un nœud par occurrence, composant écrit une fois et posé deux fois", () => {
    const { modele } = planche();
    const r = exporterGltf(modele, "Esquisse A");
    expect(r.objets).toBe(3);
    expect(r.triangles).toBe(12 + 12 + 2);
    expect(r.composants).toBe(1);
    expect(r.groupes).toBe(0);
    expect(r.matieres).toBe(1);
    expect(r.nonEtanches).toBe(1); // la face libre
    const j = lireJson(r.octets) as { scenes: { nodes: number[] }[]; nodes: { name: string; mesh?: number; children?: number[]; matrix?: number[] }[]; meshes: unknown[]; materials: { name: string; doubleSided: boolean; pbrMetallicRoughness: { baseColorFactor: number[] } }[] };
    const racine = j.nodes[j.scenes[0]!.nodes[0]!]!;
    expect(racine.name).toBe("Esquisse A");
    expect(racine.matrix).toEqual([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
    const enfants = racine.children!.map((i) => j.nodes[i]!);
    expect(enfants.map((n) => n.name)).toEqual(["Tabouret", "Tabouret", "Géométrie libre"]);
    expect(enfants[0]!.mesh).toBe(enfants[1]!.mesh);
    expect(j.meshes).toHaveLength(2);
    expect(j.materials[0]).toMatchObject({ name: "Chêne", doubleSided: true });
    // #b08040 en sRGB → linéaire
    expect(j.materials[0]!.pbrMetallicRoughness.baseColorFactor.map((x) => Math.round(x * 1000) / 1000)).toEqual([0.434, 0.216, 0.051, 1]);
  });

  it("aller-retour : relu par l'import glTF de la Planche (axe Y), mêmes boîtes englobantes qu'au départ, composant retrouvé", () => {
    const { modele } = planche();
    const l = lireGlb(exporterGltf(modele).octets);
    expect(l.axeFichier).toBe("y");
    const relus = maillagesDeScene(l, "y").map((x) => boite(x.positions));
    const depart = maillagesPlanche(modele).map((x) => boite(x.positions));
    expect(relus.sort()).toEqual(depart.sort());
    const s = construireScene(l, 1, "y");
    expect(s.composants).toBe(1);
    expect(Object.values(l.matieres)).toEqual([{ nom: "Chêne", couleur: "#b08040" }]);
  });

  it("faces sans matière : neutres et non métalliques dans le fichier, toujours sans matière une fois réimportées", () => {
    type Fichier = { meshes: { primitives: { material?: number }[] }[]; materials: { name: string; pbrMetallicRoughness: Record<string, unknown>; extras?: unknown }[] };
    const { modele } = planche();
    const r = exporterGltf(modele), j = lireJson(r.octets) as unknown as Fichier;
    const primitives = j.meshes.flatMap((x) => x.primitives);
    // Chaque primitive a sa matière ; la neutre vient après celles du dessin, sans couleur écrite.
    expect(primitives.every((p) => p.material !== undefined)).toBe(true);
    expect(j.materials.map((x) => x.name)).toEqual(["Chêne", "Sans matière"]);
    expect(j.materials[1]!.pbrMetallicRoughness).toEqual({ metallicFactor: 0, roughnessFactor: 0.9 });
    expect(primitives.some((p) => p.material === 0) && primitives.some((p) => p.material === 1)).toBe(true);
    expect(r.matieres).toBe(1);
    // Import : aucune matière inventée, ni dans la lecture, ni dans le dessin.
    const l = lireGlb(r.octets), s = construireScene(l, 1, "y");
    expect(s.objets.filter((o) => o.matiere === undefined).length).toBeGreaterThan(0);
    const { modele: relu } = poserScene(modeleVide(), s, 1);
    expect(Object.values(relu.annotations?.materiaux ?? {}).map((x) => x.nom)).toEqual(["Chêne"]);
    expect(Object.values(relu.racine.occurrences).some((o) => o.materiau === undefined)).toBe(true);
    // Dessin entièrement peint : pas de matière neutre.
    const { modele: base, chene } = planche();
    const peint = peindreFacesCote(base, Object.keys(base.racine.faces), "recto", chene).modele;
    expect((lireJson(exporterGltf(peint).octets) as unknown as Fichier).materials.map((x) => x.name)).toEqual(["Chêne"]);
    // Une matière du même nom venue d'un autre logiciel, sans la marque de Fadi, reste lue.
    const autre = JSON.parse(JSON.stringify(j)) as Fichier;
    for (const x of autre.materials) delete x.extras;
    expect(Object.values(lireGltfJson(autre as never, binDe(r.octets), "glb").matieres).map((x) => x.nom)).toEqual(["Chêne", "Sans matière"]);
  });

  it("la rotation racine est l'inverse exact du passage Y → Z de l'import", () => {
    expect(multiplier([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1], MATRICE_VERS_GLTF)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("masqués laissés de côté ; verso différent du recto compté ; Planche vide = fichier valide sans tampon", () => {
    const { modele } = planche();
    const occ = Object.keys(modele.racine.occurrences).sort()[1]!;
    const sans = exporterGltf(masquerEntites(modele, [occ]).modele);
    expect(sans.objets).toBe(2);
    const face = Object.keys(modele.racine.faces)[0]!;
    const verso = exporterGltf(peindreFacesCote(modele, [face], "verso", planche().chene).modele);
    expect(verso.versoOmis).toBe(1);
    const vide = exporterGltf(modeleVide());
    expect(vide.objets).toBe(0);
    const j = lireJson(vide.octets);
    expect(j["buffers"]).toBeUndefined();
    expect(lireGlb(vide.octets).objets).toHaveLength(0);
  });

  it("arêtes libres et annotations comptées comme omises", () => {
    const { modele } = planche();
    expect(exporterGltf(modele).omis).toEqual({ aretesLibres: 0, annotations: 0 });
  });

  it("coordonnées projetées : la géométrie libre garde le millimètre (décalage porté par le nœud)", () => {
    const m = ajouterRectangle(modeleVide(), v3(2600000.123, 1200000.456, 400), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const r = exporterGltf(m);
    const j = lireJson(r.octets) as { nodes: { name: string; translation?: number[] }[] };
    expect(j.nodes.find((n) => n.name === "Géométrie libre")?.translation).toEqual([2600000, 1200000, 400]);
    const relu = maillagesDeScene(lireGlb(r.octets), "y")[0]!;
    const xs = relu.positions.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(2600000.123, 3);
  });

  it("rapport : lignes Matières et Composants ; unité source refusée (glTF en mètres)", () => {
    const { modele } = planche();
    const r = exporterGltf(modele);
    const rap = rapportExport("glb", "p.glb", r, 0, "2026-11-29", { unite: "mètre", repere: "Planche" });
    expect(rap.lignes.map((l) => [l.cle, l.ecrits, l.omis])).toEqual([
      ["objets", 3, 0],
      ["matieres", 1, 0],
      ["composants", 1, null],
      ["aretes-libres", null, 0],
      ["annotations", null, 0],
      ["surfaces-ouvertes", null, null],
    ]);
    expect(disponibiliteCoordonnees(modele, "source", "glb")).toBe(MOTIFS_COORDONNEES.sourceGltf);
  });

  it("gros maillage : 40 000 faces d'une même matière écrites sans dépasser la limite d'arguments", () => {
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const [id, face] = Object.entries(r.racine.faces)[0]!;
    const faces = { ...r.racine.faces };
    for (let i = 0; i < 40000; i++) faces[`${id}-${i}`] = { ...face, id: `${id}-${i}` };
    const gros: Modele = { ...r, racine: { ...r.racine, faces } };
    const e = exporterGltf(gros);
    expect(e.triangles).toBe(2 * 40001);
  });

  it("coordonnées projetées dans un groupe : la définition garde le millimètre, maillage partagé, décalage dans un nœud enfant", () => {
    const r = ajouterRectangle(modeleVide(), v3(2600000.123, 1200000.456, 400), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const g = grouper(r, [...Object.keys(r.racine.faces), ...Object.keys(r.racine.aretes)], { nom: "Dalle", genre: "composant" });
    const c = copier(g.modele, [g.occurrence], v3(3, 0, 0)).modele;
    const e = exporterGltf(c);
    const j = lireJson(e.octets) as { meshes: unknown[]; nodes: { name: string; mesh?: number; translation?: number[]; children?: number[] }[] };
    expect(j.meshes).toHaveLength(1);
    const porteurs = j.nodes.filter((n) => n.mesh !== undefined);
    expect(porteurs).toHaveLength(2);
    for (const n of porteurs) expect(n.translation).toEqual([2600000, 1200000, 400]);
    const relus = maillagesDeScene(lireGlb(e.octets), "y");
    const xs = relus.flatMap((x) => x.positions.filter((_, i) => i % 3 === 0));
    const ys = relus.flatMap((x) => x.positions.filter((_, i) => i % 3 === 1));
    expect(Math.min(...xs)).toBeCloseTo(2600000.123, 3);
    expect(Math.min(...ys)).toBeCloseTo(1200000.456, 3);
  });
});
