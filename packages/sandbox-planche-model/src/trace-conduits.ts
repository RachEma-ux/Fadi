import { appliquer, composer, inverserMatrice, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { axeFluide, coteDepart, estFluides, type BoutFluide, type ConduitFluide, type Fluides, type PointFluide } from "./fluides.js";

export function positionBout(f: Fluides, b: BoutFluide) {
  return "port" in b ? f.equipements.find(e => e.id === b.equipement)?.ports.find(p => p.id === b.port)
    : f.piquages.find(p => p.id === b.piquage);
}

export function traceConduit(f: Fluides, c: ConduitFluide) {
  const a = positionBout(f, c.depart), b = positionBout(f, c.arrivee);
  if (!a || !b) throw new Error("Extrémité de conduit absente.");
  return axeFluide([a, ...c.coins, b], coteDepart(f, c), c.pente);
}

/** Les extrémités sont des références. Recaler seulement les ports transformés et les tés liés.
 * Les ancrages d'un nouveau té ne peuvent viser que des tés déjà présents. */
/** Le composant déclaré comme équipement a quitté la racine : supprimé, groupé ou éclaté. */
export const COMPOSANT_DECLARE_ABSENT = "Équipement relié à un réseau.";
export function suivreConduits(avant: Modele, m: Modele): Modele {
  const f = m.annotations?.fluides;
  if (!f) return m;
  let change = false;
  const equipements = f.equipements.map(e => {
    if (e.origine.genre !== "composant") return e;
    const id = e.origine.instance, a = avant.racine.occurrences[id], b = m.racine.occurrences[id];
    if (a && !b) throw new Error(COMPOSANT_DECLARE_ABSENT);
    if (!a || !b || a.transformation === b.transformation || a.transformation.every((v,i) => v === b.transformation[i])) return e;
    const inv = inverserMatrice(a.transformation);
    if (!inv) throw new Error("Transformation de port impossible.");
    const mat = composer(b.transformation, inv);
    change = true;
    return { ...e, ports: e.ports.map(p => {
      if (p.z == null && (mat[2] || mat[6])) throw new Error("Cote du port absente.");
      const q = appliquer(mat, { x:p.x, y:p.y, z:p.z ?? 0 });
      return { ...p, x:q.x, y:q.y, z:p.z == null ? null : q.z };
    }) };
  });
  if (!change && avant.annotations?.fluides === f) return m;
  const suite: Fluides = { ...f, equipements, piquages: f.piquages.map(p => ({...p})) };
  const point = (b: BoutFluide | PointFluide) => "x" in b ? b : positionBout(suite,b);
  for (const p of suite.piquages) {
    if (!p.suivi) continue;
    const {a,b,fraction:t} = p.suivi, u = point(a), v = point(b);
    if (!u || !v || !(t>0 && t<1)) throw new Error("Piquage sans support.");
    const x = u.x + (v.x-u.x)*t, y = u.y + (v.y-u.y)*t;
    if (p.x !== x || p.y !== y) {
      Object.assign(p,{x,y});
      change = true;
    }
  }
  if (!change) return m;
  if (!estFluides(suite)) throw new Error("Le déplacement invalide le réseau.");
  return modifierAnnotations(m, a => { a.fluides = suite; }).modele;
}

/** Flèches de lecture dans le sens du tracé, dimension graphique proportionnelle au segment. */
export function dessinConduit(f: Fluides, c: ConduitFluide, plan: number) {
  const points = traceConduit(f,c).chemin.map(p => ({...p, z:p.z ?? plan}));
  const lignes = [points];
  for (const [i,a] of points.entries()) {
    const b = points[i+1];
    if (!b) continue;
    const x = (a.x+b.x)/2, y = (a.y+b.y)/2, z = (a.z+b.z)/2;
    const dx = (b.x-a.x)/16, dy = (b.y-a.y)/16;
    lignes.push([{x:x-dx-dy/2,y:y-dy+dx/2,z},{x,y,z},{x:x-dx+dy/2,y:y-dy-dx/2,z}]);
  }
  return lignes;
}
