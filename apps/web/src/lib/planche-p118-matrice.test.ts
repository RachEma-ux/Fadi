import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, polygoneMurRaccorde, type JeuNatif, type Occurrence } from "@parcours/atelier-model";
import { exporterIfcStructure, importerIfcLu, lireIfcStructure, locauxTries, mesurerLocal, modeleVide, relireIfcStructure, SCHEMAS_IFC, solDuLocal, type ObjetIfcStructure } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "../modules/sandbox/planche/booleens-manifold";

/**
 * Matrice P.118, murs, portes, fenêtres, dalles, toits, volées et espaces dans la Planche : chaque valeur attendue vient du jeu natif, jamais
 * d'un export. Une baie est contrôlée dans le corps relu après réexport : le mur est percé à sa place et le corps a ses
 * cotes. Seuls les raccords d'angle des murs viennent du calcul de l'Atelier, car la source ne les dessine pas.
 */
type Paire = readonly [number, number];
interface Mur { id: string; a: Paire; b: Paire; height: number; thickness: number; lineRef?: string; type?: string }
interface Baie { id: string; hostWallId: string; t: number; width: number; height: number; sill: number }
interface Trace { id: string; name: string; role?: string; points: Paire[]; holes?: { poly: Paire[] }[]; height: number; baseOffset: number; vertexOffsets?: readonly number[] }
interface Volee { id: string; a: Paire; b: Paire; width: number; height: number; baseOffset: number; stairGroup?: string; planReferenceOnly?: boolean; incomingDisplay?: boolean }
interface Espace { code: string; name: string; area: number }
interface Niveau { id: string; name: string; elevation: number; walls: Mur[]; doors: Baie[]; windows: Baie[]; rooms: Espace[]; paths: Trace[]; stairs: Volee[] }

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

it.each(SCHEMAS_IFC)("P.118 %s : les portes et les fenêtres gardent étage, ouverture, cotes et place, et leur mur reste percé", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  // Le contrôle qui précède tout téléchargement accepte le fichier : l'export n'est pas refusé.
  expect(relireIfcStructure(ecrit, schema, ecrit.contenu).ecarts).toEqual([]);
  const objets = new Map(lireIfcStructure(ecrit.contenu).objets.map((o) => [o.globalId, o]));
  const bilan = { IfcDoor: { acceptees: 0, sansAlignement: 0 }, IfcWindow: { acceptees: 0, sansAlignement: 0 } };
  const baies = niveaux.flatMap((n) => [...n.doors.map((d) => ({ n, d, classe: "IfcDoor" as const })), ...n.windows.map((d) => ({ n, d, classe: "IfcWindow" as const }))]);
  for (const { n, d, classe } of baies) {
    const hote = n.walls.find((w) => w.id === d.hostWallId)!;
    const baie = objets.get(gid(d.id))!, mur = objets.get(gid(hote.id))!;
    expect(baie, d.id).toMatchObject({ classe, etage: gid(`niveau|${n.id}`) });
    expect(baie.baie?.lien?.mur, d.id).toBe(gid(hote.id));
    const l = Math.hypot(hote.b[0] - hote.a[0], hote.b[1] - hote.a[1]);
    const ux = (hote.b[0] - hote.a[0]) / l, uy = (hote.b[1] - hote.a[1]) / l;
    const [cx, cy, cz] = [hote.a[0] + d.t * l * ux, hote.a[1] + d.t * l * uy, n.elevation + d.sill + d.height / 2];
    const normale: Paire = [-uy, ux];
    // Juste à l'intérieur des quatre bords de la baie : rien ; juste au-dessus : le mur (si le mur dépasse la baie).
    for (const [du, dz] of [[0, 0], [d.width / 2 - 0.02, 0], [0.02 - d.width / 2, 0], [0, d.height / 2 - 0.02]] as const)
      expect(traversees(mur, [cx + du * ux + 1e-4 * ux, cy + du * uy + 1e-4 * uy, cz + dz + 1e-4], normale), `${d.id} vide`).toBe(0);
    if (hote.height > d.sill + d.height + 0.05)
      expect(traversees(mur, [cx + 1e-4 * ux, cy + 1e-4 * uy, cz + d.height / 2 + 0.02], normale), `${d.id} linteau`).toBeGreaterThanOrEqual(2);
    // Cotes et place du corps de la baie, le long du mur et en hauteur.
    let [u0, u1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < baie.positions.length; i += 3) {
      const u = (baie.positions[i]! - hote.a[0]) * ux + (baie.positions[i + 1]! - hote.a[1]) * uy, z = baie.positions[i + 2]!;
      [u0, u1, z0, z1] = [Math.min(u0, u), Math.max(u1, u), Math.min(z0, z), Math.max(z1, z)];
    }
    expect(u0, d.id).toBeCloseTo(d.t * l - d.width / 2, 5);
    expect(u1, d.id).toBeCloseTo(d.t * l + d.width / 2, 5);
    expect(z0, d.id).toBeCloseTo(n.elevation + d.sill, 5);
    expect(z1, d.id).toBeCloseTo(n.elevation + d.sill + d.height, 5);
    // La source ne dit pas toujours la nature ni l'alignement du mur : la baie est là, sa place dans l'épaisseur reste non évaluée.
    bilan[classe][hote.lineRef && hote.type ? "acceptees" : "sansAlignement"]++;
  }
  expect(bilan).toEqual({ IfcDoor: { acceptees: 79, sansAlignement: 5 }, IfcWindow: { acceptees: 0, sansAlignement: 127 } });
}, 120_000);

/** Volume d'un corps fermé, mesuré depuis son premier sommet. */
function volume(o: ObjetIfcStructure): number {
  const p = o.positions, t = o.triangles;
  const s = (i: number) => [p[3 * i]! - p[0]!, p[3 * i + 1]! - p[1]!, p[3 * i + 2]! - p[2]!] as const;
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = s(t[i]!), b = s(t[i + 1]!), c = s(t[i + 2]!);
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return v / 6;
}

const natif = importerModeleNatif(jeu).modele;
/** Écarts d'un mur relu avec la source : étage, classe, épaisseur, hauteur et volume, baies déduites. */
function ecartsMur(n: Niveau, w: Mur, o: ObjetIfcStructure | undefined): string[] {
  if (!o) return ["absent"];
  const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / l, uy = (w.b[1] - w.a[1]) / l;
  let [q0, q1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < o.positions.length; i += 3) {
    const q = (o.positions[i + 1]! - w.a[1]) * ux - (o.positions[i]! - w.a[0]) * uy, z = o.positions[i + 2]! - n.elevation;
    [q0, q1, z0, z1] = [Math.min(q0, q), Math.max(q1, q), Math.min(z0, z), Math.max(z1, z)];
  }
  const sol = polygoneMurRaccorde(natif, natif.objets[w.id] as Occurrence<"mur">);
  const aire = Math.abs(sol.reduce((s, a, i) => { const b = sol[(i + 1) % sol.length]!; return s + a.x * b.y - a.y * b.x; }, 0)) / 2;
  const vide = [...n.doors, ...n.windows].filter((d) => d.hostWallId === w.id)
    .reduce((s, d) => s + d.width * w.thickness * (Math.min(w.height, d.sill + d.height) - d.sill), 0);
  const loin = (a: number, b: number) => Math.abs(a - b) > 1e-5;
  return [
    ...(o.classe === "IfcWall" ? [] : ["classe"]), ...(o.etage === gid(`niveau|${n.id}`) ? [] : ["étage"]),
    ...(loin(q0, -w.thickness / 2) || loin(q1, w.thickness / 2) ? ["épaisseur"] : []), ...(loin(z0, 0) || loin(z1, w.height) ? ["hauteur"] : []),
    ...(Math.abs(volume(o) - (aire * w.height - vide)) > 1e-4 ? ["volume"] : []),
  ];
}

it.each(SCHEMAS_IFC)("P.118 %s : les 220 murs gardent étage, axe, épaisseur, hauteur et volume, baies déduites", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  const objets = new Map(lireIfcStructure(ecrit.contenu).objets.map((o) => [o.globalId, o]));
  let acceptes = 0, nonEvalues = 0;
  for (const n of niveaux) for (const w of n.walls) {
    expect(ecartsMur(n, w, objets.get(gid(w.id))), w.id).toEqual([]);
    // Le corps est là, mais la source ne dit pas de quel côté de l'axe se place l'épaisseur, ou la nature du mur.
    if (w.lineRef && w.type) acceptes++; else nonEvalues++;
  }
  expect({ acceptes, nonEvalues }).toEqual({ acceptes: 196, nonEvalues: 24 });
}, 120_000);

it("P.118 : le contrôle des murs voit les baies non percées, et le rapport d'import les annonce", () => {
  const lecture = lireIfcStructure(texte);
  expect((lecture.decoupesNonFaites ?? []).length).toBeGreaterThan(0);
  const objets = new Map(lecture.objets.map((o) => [o.globalId, o]));
  const perces = niveaux.flatMap((n) => n.walls.filter((w) => [...n.doors, ...n.windows].some((d) => d.hostWallId === w.id)).map((w) => ({ n, w })));
  expect(perces.length).toBeGreaterThan(0);
  for (const { n, w } of perces) expect(ecartsMur(n, w, objets.get(gid(w.id))), w.id).toEqual(["volume"]);
}, 120_000);

const aireDe = (p: readonly Paire[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;
const rampe = niveaux.flatMap((n) => n.paths.filter((p) => p.role === "basement-ramp"));
const hauteurs = (o: ObjetIfcStructure) => { const z = o.positions.filter((_, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)] as const; };

it.each(SCHEMAS_IFC)("P.118 %s : dalles, toiture et acrotère gardent leur étage, leurs cotes et leur volume, trous déduits", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  const dalles = lireIfcStructure(ecrit.contenu).objets.filter((o) => o.classe === "IfcSlab");
  let trous = 0;
  const attendues = niveaux.flatMap((n) => n.paths.filter((p) => p.role === "floor-slab" || p.role === "roof-slab").map((p) => ({ n, p })));
  for (const { n, p } of attendues) {
    const bas = n.elevation + p.baseOffset;
    // Le pan d'un toit a son propre identifiant sous l'IfcRoof : il se reconnaît à son nom, son étage et son altitude.
    const trouvees = dalles.filter((o) => (p.role === "floor-slab" ? o.globalId === gid(p.id) : o.nom === p.name && Math.abs(hauteurs(o)[0] - bas) < 1e-5));
    expect(trouvees, p.id).toHaveLength(1);
    const o = trouvees[0]!, [z0, z1] = hauteurs(o);
    expect(o.etage, p.id).toBe(gid(`niveau|${n.id}`));
    expect(z0, p.id).toBeCloseTo(bas, 5);
    expect(z1, p.id).toBeCloseTo(bas + p.height, 5);
    expect(Math.abs(volume(o) - (aireDe(p.points) - (p.holes ?? []).reduce((s, h) => s + aireDe(h.poly), 0)) * p.height), p.id).toBeLessThan(1e-3);
    trous += p.holes?.length ?? 0;
  }
  // Les autres IfcSlab sont les trois paliers de la rampe, vérifiés plus bas.
  const paliers = new Set(rampe.map((p) => gid(p.id)));
  expect({ dalles: dalles.filter((o) => !paliers.has(o.globalId)).length, attendues: attendues.length, trous }).toEqual({ dalles: 8, attendues: 8, trous: 21 });
}, 120_000);

it.each(SCHEMAS_IFC)("P.118 %s : la rampe du sous-sol garde ses trois volées, ses trois paliers, leur étage, leur pente et leur volume", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  const objets = new Map(lireIfcStructure(ecrit.contenu).objets.map((o) => [o.globalId, o]));
  const ss = niveaux.find((n) => n.id === "ss")!;
  const classes = rampe.map((p) => {
    const o = objets.get(gid(p.id))!, v = p.vertexOffsets!, [z0, z1] = hauteurs(o);
    expect(o.etage, p.id).toBe(gid("niveau|ss"));
    expect(z0, p.id).toBeCloseTo(ss.elevation + Math.min(...v), 5);
    expect(z1, p.id).toBeCloseTo(ss.elevation + Math.max(...v) + p.height, 5);
    expect(volume(o), p.id).toBeCloseTo(aireDe(p.points) * p.height, 3);
    return o.classe;
  });
  expect(classes).toEqual(["IfcSlab", "IfcRampFlight", "IfcRampFlight", "IfcRampFlight", "IfcSlab", "IfcSlab"]);
}, 120_000);

it.each(SCHEMAS_IFC)("P.118 %s : les 27 volées gardent leur place, leur largeur et leur hauteur ; les 5 renvois de plan n'ont pas de corps", (schema) => {
  const ecrit = exporterIfcStructure(importe.modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
  const objets = new Map(lireIfcStructure(ecrit.contenu).objets.map((o) => [o.globalId, o]));
  let volees = 0, renvois = 0;
  for (const n of niveaux) for (const v of n.stairs) {
    const o = objets.get(gid(v.id));
    if (v.planReferenceOnly || v.incomingDisplay) { expect(o, v.id).toBeUndefined(); renvois++; continue; }
    volees++;
    expect(o, v.id).toMatchObject({ classe: v.stairGroup === "A" ? "IfcStairFlight" : "IfcStair", etage: gid(`niveau|${n.id}`) });
    const l = Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]), ux = (v.b[0] - v.a[0]) / l, uy = (v.b[1] - v.a[1]) / l;
    const boite = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < o!.positions.length; i += 3) {
      const x = o!.positions[i]! - v.a[0], y = o!.positions[i + 1]! - v.a[1];
      [x * ux + y * uy, y * ux - x * uy, o!.positions[i + 2]!].forEach((c, k) => {
        boite[2 * k] = Math.min(boite[2 * k]!, c); boite[2 * k + 1] = Math.max(boite[2 * k + 1]!, c);
      });
    }
    const bas = n.elevation + v.baseOffset;
    [0, l, -v.width / 2, v.width / 2, bas, bas + v.height].forEach((c, k) => expect(boite[k], `${v.id} ${k}`).toBeCloseTo(c, 5));
  }
  expect({ volees, renvois }).toEqual({ volees: 27, renvois: 5 });
}, 120_000);

it("P.118 : les 45 espaces du programme sont dits sans être posés ; les pièces du plan gardent leur place exacte", () => {
  const { locaux } = importe;
  const posables = locauxTries(importe.modele);
  const attendus = niveaux.flatMap((n) => n.rooms.map((e) => ({ etage: n.name, nom: `${e.code} ${e.name}`, aire: e.area })));
  expect(attendus).toHaveLength(45);
  const cle = (e: { etage: string | null; nom: string }) => `${e.etage}|${e.nom}`;
  const trier = <T extends { etage: string | null; nom: string }>(l: readonly T[]) => [...l].sort((a, b) => (cle(a) < cle(b) ? -1 : 1));
  expect(trier(locaux!.nonPoses)).toEqual(trier(attendus));
  const cotes = locaux!.nonPoses.map((e) => niveaux.find((n) => n.name === e.etage)!.elevation);
  expect(cotes).toEqual([...cotes].sort((a, b) => a - b));
  for (const n of niveaux) for (const e of n.rooms) expect(posables.some((l) => l.ifc?.globalId === gid(`${n.id}-espace-${e.code}`))).toBe(false);
  // Une seule pièce dessinée n'a pas de sol lisible : son trou est dégénéré dans la source.
  expect({ crees: locaux!.crees, refuses: locaux!.refuses.length, recouvrements: locaux!.recouvrements }).toEqual({ crees: 73, refuses: 1, recouvrements: [] });
  expect(posables).toHaveLength(73);
  let sommets = 0;
  for (const n of niveaux) for (const p of n.paths.filter((x) => x.role === "room")) {
    const l = posables.find((x) => x.ifc?.globalId === gid(p.id));
    if (!l) continue;
    const sol = solDuLocal(importe.modele, l)!;
    // Chaque sommet du sol est un sommet du tracé du plan, à la même place.
    for (const v of sol.exterieur) { sommets++; expect(p.points.some(([x, y]) => Math.hypot(x - v.x, y - v.y) < 1e-6)).toBe(true); }
    expect(mesurerLocal(importe.modele, l)).toMatchObject({ niveau: { nom: n.name, altitude: n.elevation }, hauteur: null, volume: null });
  }
  expect(sommets).toBeGreaterThan(73 * 3);
}, 120_000);

it("P.118 : un fichier qui ne dit rien du repère garde les 118 locaux, et signale ceux qui se recouvrent", () => {
  const ancien = texte.replace(/^#\d+=IFCPROPERTYSINGLEVALUE\('RepereRelieAuPlan'.*$/gm, (ligne) => ligne.replace("RepereRelieAuPlan", "Autre"));
  expect(ancien).not.toBe(texte);
  const { locaux } = importerIfcLu(modeleVide(), { octets: new TextEncoder().encode(ancien), texte: ancien, lecture: lireIfcStructure(ancien) },
    { niveaux: true, trame: false, georef: false }, "P118.ifc");
  expect({ crees: locaux!.crees, refuses: locaux!.refuses.length, nonPoses: locaux!.nonPoses }).toEqual({ crees: 118, refuses: 1, nonPoses: [] });
  expect(locaux!.recouvrements.length).toBeGreaterThan(0);
  for (const r of locaux!.recouvrements) expect(r.aire).toBeGreaterThan(0);
}, 120_000);

it.each(SCHEMAS_IFC)("P.118 %s : les six étages gardent identité, nom, altitude et objets, d'un export à l'autre", (schema) => {
  const options = { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null };
  const attendus = niveaux.map((n) => ({ globalId: gid(`niveau|${n.id}`), nom: n.name, altitude: n.elevation })).sort((a, b) => a.altitude - b.altitude);
  const etages = (contenu: string) => lireIfcStructure(contenu).etages.map(({ globalId, nom, altitude }) => ({ globalId, nom, altitude })).sort((a, b) => a.altitude! - b.altitude!);
  const parEtage = (contenu: string) => Object.fromEntries(attendus.map((e) => [e.globalId, lireIfcStructure(contenu).objets.filter((o) => o.etage === e.globalId).map((o) => o.globalId).sort()]));
  expect(etages(texte)).toEqual(attendus);
  const premier = exporterIfcStructure(importe.modele, options).contenu;
  expect(etages(premier)).toEqual(attendus);
  // Noms de type (ObjectType) des objets posés : tous gardés au réexport.
  const types = (contenu: string) => lireIfcStructure(contenu).objets.filter((o) => o.typeObjet).map((o) => `${o.globalId} ${o.typeObjet!.nom} ${o.typeObjet!.utilisateur}`).sort();
  expect(types(texte).length).toBeGreaterThan(800);
  expect(types(premier)).toEqual(types(texte));
  expect(parEtage(premier)).toEqual(parEtage(texte));
  const second = importerIfcLu(modeleVide(), { octets: new TextEncoder().encode(premier), texte: premier, lecture: lireIfcStructure(premier) },
    { niveaux: true, trame: false, georef: false }, "retour.ifc");
  expect(etages(exporterIfcStructure(second.modele, options).contenu)).toEqual(attendus);
}, 120_000);
