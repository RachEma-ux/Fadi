import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import { exporterIfcStructure, importerIfcLu, lireIfcStructure, locauxTries, mesurerLocal, modeleVide, relireIfcStructure, SCHEMAS_IFC, type ObjetIfcStructure } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "../modules/sandbox/planche/booleens-manifold";

/**
 * Matrice P.118, portes et espaces dans la Planche : chaque valeur attendue vient du jeu natif, jamais d'un export. Une
 * porte est contrôlée dans le corps relu après réexport : le mur est percé à sa place et le corps a ses cotes.
 */
type Paire = readonly [number, number];
interface Mur { id: string; a: Paire; b: Paire; height: number; lineRef?: string; type?: string }
interface Porte { id: string; hostWallId: string; t: number; width: number; height: number; sill: number }
interface Espace { code: string; name: string; area: number }
interface Niveau { id: string; name: string; elevation: number; walls: Mur[]; doors: Porte[]; rooms: Espace[] }

const jeu = JSON.parse(readFileSync(resolve(__dirname, "../../../api/src/data/examples/p118-native-model.json"), "utf8")) as JeuNatif
  & { domains: { floorDesign: { levels: Record<string, Niveau> } } };
const horodatage = "2026-12-20T00:00:00.000Z";
const projet = { id: "temoin-p118", code: "P118", nom: "P118" };
const gid = (id: string) => guidIfc(`${projet.id}|${id}`);
const niveaux = Object.values(jeu.domains.floorDesign.levels);

const texte = exporterIfc(importerModeleNatif(jeu).modele, { projet, revision: 1, horodatage }).contenu;
let importe: ReturnType<typeof importerIfcLu>;
beforeAll(async () => {
  const lecture = lireIfcStructure(texte, { booleens: await chargerBooleens() });
  expect(lecture.decoupesNonFaites ?? []).toEqual([]);
  importe = importerIfcLu(modeleVide(), { octets: new TextEncoder().encode(texte), texte, lecture },
    { niveaux: true, trame: false, georef: false }, "P118.ifc");
}, 120_000);

/** Nombre de triangles du corps traversés par la droite horizontale (x, y, z) + s·(nx, ny). */
function traversees(o: ObjetIfcStructure, [x, y, z]: readonly [number, number, number], [nx, ny]: Paire): number {
  const p = o.positions;
  // Coordonnées dans le plan perpendiculaire à la droite : le long du mur, et la hauteur.
  const uv = (i: number): Paire => [(p[3 * i]! - x) * -ny + (p[3 * i + 1]! - y) * nx, p[3 * i + 2]! - z];
  let n = 0;
  for (let i = 0; i < o.triangles.length; i += 3) {
    const s = [uv(o.triangles[i]!), uv(o.triangles[i + 1]!), uv(o.triangles[i + 2]!)];
    const c = s.map((a, k) => { const b = s[(k + 1) % 3]!; return a[0] * b[1] - a[1] * b[0]; });
    if (c.every((v) => v > 1e-12) || c.every((v) => v < -1e-12)) n++;
  }
  return n;
}

it.each(SCHEMAS_IFC)("P.118 %s : les portes gardent étage, ouverture, cotes et place, et leur mur reste percé", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  // Le contrôle qui précède tout téléchargement accepte le fichier : l'export n'est pas refusé.
  expect(relireIfcStructure(ecrit, schema, ecrit.contenu).ecarts).toEqual([]);
  const objets = new Map(lireIfcStructure(ecrit.contenu).objets.map((o) => [o.globalId, o]));
  let acceptees = 0, sansAlignement = 0;
  for (const n of niveaux) for (const d of n.doors) {
    const hote = n.walls.find((w) => w.id === d.hostWallId)!;
    const porte = objets.get(gid(d.id))!, mur = objets.get(gid(hote.id))!;
    expect(porte, d.id).toMatchObject({ classe: "IfcDoor", etage: gid(`niveau|${n.id}`) });
    expect(porte.baie?.lien?.mur, d.id).toBe(gid(hote.id));
    const l = Math.hypot(hote.b[0] - hote.a[0], hote.b[1] - hote.a[1]);
    const ux = (hote.b[0] - hote.a[0]) / l, uy = (hote.b[1] - hote.a[1]) / l;
    const [cx, cy, cz] = [hote.a[0] + d.t * l * ux, hote.a[1] + d.t * l * uy, n.elevation + d.sill + d.height / 2];
    const normale: Paire = [-uy, ux];
    // Juste à l'intérieur des quatre bords de la baie : rien ; juste au-dessus : le mur (si le mur dépasse la porte).
    for (const [du, dz] of [[0, 0], [d.width / 2 - 0.02, 0], [0.02 - d.width / 2, 0], [0, d.height / 2 - 0.02]] as const)
      expect(traversees(mur, [cx + du * ux + 1e-4 * ux, cy + du * uy + 1e-4 * uy, cz + dz + 1e-4], normale), `${d.id} vide`).toBe(0);
    if (hote.height > d.sill + d.height + 0.05)
      expect(traversees(mur, [cx + 1e-4 * ux, cy + 1e-4 * uy, cz + d.height / 2 + 0.02], normale), `${d.id} linteau`).toBeGreaterThanOrEqual(2);
    // Cotes et place du corps de la porte, le long du mur et en hauteur.
    let [u0, u1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < porte.positions.length; i += 3) {
      const u = (porte.positions[i]! - hote.a[0]) * ux + (porte.positions[i + 1]! - hote.a[1]) * uy, z = porte.positions[i + 2]!;
      [u0, u1, z0, z1] = [Math.min(u0, u), Math.max(u1, u), Math.min(z0, z), Math.max(z1, z)];
    }
    expect(u0, d.id).toBeCloseTo(d.t * l - d.width / 2, 5);
    expect(u1, d.id).toBeCloseTo(d.t * l + d.width / 2, 5);
    expect(z0, d.id).toBeCloseTo(n.elevation + d.sill, 5);
    expect(z1, d.id).toBeCloseTo(n.elevation + d.sill + d.height, 5);
    // La source ne dit pas toujours la nature ni l'alignement du mur : la porte est là, sa place dans l'épaisseur reste non évaluée.
    if (hote.lineRef && hote.type) acceptees++; else sansAlignement++;
  }
  expect({ acceptees, sansAlignement }).toEqual({ acceptees: 79, sansAlignement: 5 });
}, 120_000);

it("P.118 : les 45 espaces déclarés arrivent en locaux, avec leur étage, leur nom et leur aire déclarée", () => {
  const locaux = locauxTries(importe.modele);
  let n45 = 0;
  for (const n of niveaux) for (const e of n.rooms) {
    n45++;
    const l = locaux.find((x) => x.ifc?.globalId === gid(`${n.id}-espace-${e.code}`))!;
    expect(l, `${n.id} ${e.code}`).toBeDefined();
    expect(l.ifc).toMatchObject({ name: e.code, longName: e.name, aireDeclaree: e.area, etageGlobalId: gid(`niveau|${n.id}`) });
    const mesure = mesurerLocal(importe.modele, l);
    expect(mesure.niveau).toMatchObject({ nom: n.name, altitude: n.elevation });
    // Aucune hauteur de local dans la source : ni hauteur ni volume.
    expect(mesure).toMatchObject({ hauteur: null, volume: null });
  }
  expect(n45).toBe(45);
});
