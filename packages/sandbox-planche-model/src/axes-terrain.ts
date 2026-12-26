import { MARGE_TERRAIN, poidsTerrain } from "./terrain-site.js";
import { TOL, dist, type Vec3 } from "./vecteur.js";

export type ZoneAxes = readonly [number, number, number, number]; // xmin, ymin, xmax, ymax
type Segment = readonly [Vec3, Vec3];
type Triangle = readonly [Vec3, Vec3, Vec3];

// Chaque contrainte affine doit rester positive ou nulle entre les deux bornes.
function couper(intervalle: [number, number], a: number, b: number) {
  if (a < 0 && b < 0) return false;
  if (a < 0) intervalle[0] = Math.max(intervalle[0], a / (a - b));
  if (b < 0) intervalle[1] = Math.min(intervalle[1], a / (a - b));
  return intervalle[1] > intervalle[0];
}

function boite(points: readonly Vec3[]): ZoneAxes {
  const x = points.map(p => p.x), y = points.map(p => p.y);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

// Appartenance native sur toute la portion. Pour une traversée franche,
// conserver l’intersection exacte si l’écart est sous la tolérance de soudure.
function couperFace(t: [number,number], a: number, b: number, longueur3D: number) {
  if (Math.min(a,b)<-MARGE_TERRAIN && Math.max(a,b)>0 &&
      MARGE_TERRAIN*longueur3D <= TOL*Math.abs(b-a)) return couper(t,a,b);
  return couper(t,a+MARGE_TERRAIN,b+MARGE_TERRAIN);
}

// Index partagé par tous les axes de la lecture. Pas de balayage du MNT par sommet.
function indexer(faces: readonly Triangle[]) {
  const items = faces.map((face, rang) => ({ face, rang, cadre: boite(face) }));
  type Visite = (zone: ZoneAxes, lire: (face: Triangle, rang: number) => void) => void;
  function noeud(liste: typeof items): Visite {
    let x = Infinity, y = Infinity, u = -Infinity, v = -Infinity;
    for (const { cadre: b } of liste) {
      x = Math.min(x,b[0]); y = Math.min(y,b[1]); u = Math.max(u,b[2]); v = Math.max(v,b[3]);
    }
    const k = u-x > v-y ? 0 : 1;
    const fils: Visite[] = [];
    if (liste.length > 12) {
      liste.sort((a,b) => a.cadre[k]-b.cadre[k]);
      const i = liste.length >> 1;
      fils.push(noeud(liste.slice(0,i)), noeud(liste.slice(i)));
    }
    return (z,lire) => {
      // Deux poids peuvent valoir −MARGE. La dérive maximale dépend de la taille du nœud.
      const dx = 2*MARGE_TERRAIN*(u-x), dy = 2*MARGE_TERRAIN*(v-y);
      if (z[2]<x-dx || z[3]<y-dy || z[0]>u+dx || z[1]>v+dy) return;
      if (fils.length) for (const f of fils) f(z,lire);
      else for (const item of liste) lire(item.face,item.rang);
    };
  }
  return noeud(items);
}

export function projectionAxes(faces: readonly Triangle[], zone: ZoneAxes, cadre: readonly Pick<Vec3,"x"|"y">[]) {
  const visiter = indexer(faces);
  const segments: Segment[] = [], lacunes: Vec3[][] = [];
  // Un seul tracé par intervalle continu de la ligne, même dans un coude.
  let manque: { points: Vec3[]; longueur: number } | undefined;
  let finLigne: Vec3 | undefined;
  function prolonger(a: Vec3,b: Vec3) {
    manque ??= { points:[a], longueur:0 };
    const avant = manque.longueur;
    manque.longueur += dist(a,b);
    manque.points.push(b);
    if (avant<=TOL && manque.longueur>TOL) lacunes.push(manque.points);
  }
  // Un sommet intermédiaire peut séparer deux fragments sous TOL dont
  // la réunion est insérable. Ne franchir ni changement de face ni lacune.
  let dernier: { rang:number; a:Vec3; b:Vec3; emis:boolean } | undefined;
  function terminer() {
    dernier = undefined;
    manque = undefined;
    finLigne = undefined;
  }
  function ajouter(rang:number, a:Vec3, b:Vec3) {
    if (dernier && dernier.rang===rang && dist(dernier.b,a)<1e-9 &&
        (!dernier.emis || dist(a,b)<=TOL)) {
      const p = dernier.a;
      const dx=b.x-p.x, dy=b.y-p.y, dz=b.z-p.z;
      const t=((a.x-p.x)*dx+(a.y-p.y)*dy+(a.z-p.z)*dz)/(dx*dx+dy*dy+dz*dz);
      if (t>0 && t<1 && dist(a,{x:p.x+t*dx,y:p.y+t*dy,z:p.z+t*dz})<1e-9) {
        if (dernier.emis) segments.pop();
        a=p;
      }
    }
    const emis = dist(a,b)>TOL;
    if (emis) segments.push([a,b]);
    dernier = {rang,a,b,emis};
  }
  function projeter([a,b]: Segment) {
    if (finLigne?.x!==a.x || finLigne.y!==a.y) terminer();
    finLigne = undefined;
    const plage: [number, number] = [0,1];
    const [x,y,u,v] = zone;
    if (!couper(plage,a.x-x,b.x-x) || !couper(plage,u-a.x,u-b.x) ||
        !couper(plage,a.y-y,b.y-y) || !couper(plage,v-a.y,v-b.y)) return;
    // Le cadre géographique devient un quadrilatère orienté dans le dessin.
    for (const [i,p] of cadre.entries()) {
      const q = cadre[(i+1)%cadre.length]!;
      const cote = (v: Vec3) => (q.x-p.x)*(v.y-p.y)-(q.y-p.y)*(v.x-p.x);
      if (!couper(plage,cote(a),cote(b))) return;
    }
    if (plage[0]>0) terminer();
    if (plage[1]===1) finLigne = b;
    // Repartir de la portion visible, sans garder les poids des points hors zone.
    const local = (t: number): Vec3 => ({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:0});
    const debutZone = local(plage[0]), finZone = local(plage[1]);
    const dx = finZone.x-debutZone.x, dy = finZone.y-debutZone.y;
    const point = (t: number,z: number): Vec3 => ({x:debutZone.x+t*dx,y:debutZone.y+t*dy,z});
    const morceaux: { rang: number; debut: number; fin: number; altitude: (t:number)=>number }[] = [];
    visiter(boite([debutZone,finZone]), ([p,q,r],rang) => {
      const gauche = poidsTerrain(p,q,r,debutZone.x,debutZone.y);
      const droite = poidsTerrain(p,q,r,finZone.x,finZone.y);
      if (!gauche || !droite) return;
      const z = ([i,j,k]: readonly [number,number,number]) => i*p.z+j*q.z+k*r.z;
      const za = z(gauche), zb = z(droite);
      const longueur3D = Math.hypot(dx,dy,zb-za);
      const t: [number,number] = [0,1];
      for (const k of [0,1,2] as const) {
        if (!couperFace(t,gauche[k],droite[k],longueur3D)) return;
      }
      morceaux.push({rang,debut:t[0],fin:t[1],altitude:f=>za+f*(zb-za)});
    });
    // Découper aux entrées et sorties. Le rang natif (levé avant public)
    // prime sur l’ordre de visite de l’index et le début des intervalles.
    const bornes = [...new Set([0,1,...morceaux.flatMap(m=>[m.debut,m.fin])])].sort((a,b)=>a-b);
    morceaux.sort((a,b)=>a.debut-b.debut);
    const actifs = new Set<typeof morceaux[number]>();
    let prochain = 0;
    for (let i=1;i<bornes.length;i++) {
      const s = bornes[i-1]!, fin = bornes[i]!;
      while (prochain<morceaux.length && morceaux[prochain]!.debut<=s) actifs.add(morceaux[prochain++]!);
      let premier: typeof morceaux[number] | undefined;
      for (const m of actifs) {
        if (m.fin<=s) actifs.delete(m);
        else if (!premier || m.rang<premier.rang) premier=m;
      }
      if (!premier) {
        dernier = undefined;
        prolonger(point(s,0),point(fin,0));
        continue;
      }
      manque = undefined;
      const debut = point(s,premier.altitude(s)), arrivee = point(fin,premier.altitude(fin));
      ajouter(premier.rang,debut,arrivee);
    }
  }
  return { projeter, terminer, segments, lacunes };
}
