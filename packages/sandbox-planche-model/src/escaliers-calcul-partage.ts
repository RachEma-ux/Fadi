/** Calcul pur commun à Planche et au paquet autonome Escaliers. Pas de dépendance, ni règle normative implicite. */
const EPS = 1e-9;
export type PointMarche = [x: number, y: number];
export type FormeHistorique = "droit" | "palier" | "l" | "u" | "balance";
export interface EntreeMarchesHistoriques {
  type: FormeHistorique; sens?: "gauche" | "droite"; n: number; H: number; g: number; w: number;
  rangPalier?: number; profondeurPalier?: number; videCentral?: number;
}
export interface MarcheHistorique { contour: PointMarche[]; dessus: number }
type EtatCritere = "dans" | "limite" | "hors" | null;
type CleCritere = "hauteurMarche" | "giron" | "blondel" | "echappee" | "largeur";
interface RegleNumerique { min: number | null; max: number | null; relu: boolean; source: string }

export function marchesHistoriques(p: EntreeMarchesHistoriques): MarcheHistorique[] {
  var l= marchesBrutes(p);
  if(p.sens==="droite")l.forEach(function(m){m.contour=m.contour.map(function(q){return [q[0],-q[1]] as PointMarche;}).reverse();});
  return l;
}
function marchesBrutes(p: EntreeMarchesHistoriques): MarcheHistorique[] {
  var n = p.n;
  var h = p.H / n;
  var g = p.g;
  var w = p.w;
  const l: MarcheHistorique[] = [];
  var rect = function (x0: number, y0: number, dx: number, dy: number, k: number) { l.push({ contour: [[x0, y0], [x0 + dx, y0], [x0 + dx, y0 + dy], [x0, y0 + dy]], dessus: (k + 1) * h }); };
  var nb = n - 1;
  if (p.type === "droit") {
    for (var k = 0; k < nb; k++) rect(k * g, 0, g, w, k);
    return l;
  }
  // Première volée : la moitié des marches avant le tournant (ou le palier).
  var m1 = p.rangPalier ? p.rangPalier-1 : Math.floor((nb - (p.type === "balance" ? 3 : 1)) / 2);
  var x = 0;
  for (var i = 0; i < m1; i++) { rect(x, 0, g, w, i); x += g; }
  var reste = nb - m1 - (p.type === "balance" ? 3 : 1);
  if (p.type === "palier") {
    var profondeur=p.profondeurPalier||w;
    rect(x,0,profondeur,w,m1);
    x+=profondeur;
    for (var j = 0; j < reste; j++) rect(x + j * g, 0, g, w, m1 + 1 + j);
  } else if (p.type === "l") {
    rect(x, 0, w, w, m1);
    for (var a = 0; a < reste; a++) rect(x, w + a * g, w, g, m1 + 1 + a);
  } else if (p.type === "u") {
    // Palier sur toute la largeur des deux volées, retour vers −x.
    var vide=p.videCentral||0;
    rect(x,0,p.profondeurPalier||w,2*w+vide,m1);
    for(var b=0;b<reste;b++)rect(x-(b+1)*g,w+vide,g,w,m1+1+b);
  } else {
    // Balancé : trois marches en éventail autour de l'angle intérieur (x, w), sur le carré du tournant.
    const c: PointMarche = [x, w];
    l.push({ contour: [c, [x, 0], [x + (2 * w) / 3, 0]], dessus: (m1 + 1) * h });
    l.push({ contour: [c, [x + (2 * w) / 3, 0], [x + w, 0], [x + w, w / 3]], dessus: (m1 + 2) * h });
    l.push({ contour: [c, [x + w, w / 3], [x + w, w]], dessus: (m1 + 3) * h });
    for (var q = 0; q < reste; q++) rect(x, w + q * g, w, g, m1 + 3 + q);
  }
  return l;
}

/** État d'une valeur au regard d'une règle numérique : « dans », « limite », « hors » ; null sans règle. */
export function juger(v: unknown, regle: RegleNumerique | null | undefined, marge: number): EtatCritere {
  if (!regle || typeof v !== "number" || !isFinite(v)) return null;
  if ((regle.min !== null && v < regle.min - EPS) || (regle.max !== null && v > regle.max + EPS)) return "hors";
  if (marge > 0 && ((regle.min !== null && v < regle.min + marge - EPS) || (regle.max !== null && v > regle.max - marge + EPS))) return "limite";
  return "dans";
}
/** Pire état d'une liste (null ignorés) ; null si aucun critère n'est évaluable. */
export function pire(etats: readonly EtatCritere[]): EtatCritere {
  var l = etats.filter(function (e) { return e; });
  if (!l.length) return null;
  return l.indexOf("hors") >= 0 ? "hors" : l.indexOf("limite") >= 0 ? "limite" : "dans";
}
/** Évalue un escalier { h, g, largeur, echappee } sur une portée : par critère, et l'état d'ensemble. */
export function evaluer(esc: { h?: number | null; g?: number | null; largeur?: number | null; echappee?: number | null }, portee: { regles: Partial<Record<CleCritere, RegleNumerique>>; marge: number } | null) {
  const criteres: { cle: CleCritere; valeur: number | null | undefined; etat: EtatCritere; regle: RegleNumerique | null }[] = [];
  if (!portee) return { etat: null, relu: true, criteres: criteres };
  var r = portee.regles;
  var ajouter = function (cle: CleCritere, v: number | null | undefined) {
    var e = juger(v, r[cle], portee.marge);
    criteres.push({ cle: cle, valeur: v, etat: e, regle: r[cle] || null });
  };
  ajouter("hauteurMarche", esc.h);
  ajouter("giron", esc.g);
  ajouter("blondel", typeof esc.h === "number" && typeof esc.g === "number" ? 2 * esc.h + esc.g : null);
  ajouter("echappee", esc.echappee);
  ajouter("largeur", esc.largeur);
  var evalues = criteres.filter(function (c) { return c.etat; });
  return { etat: pire(evalues.map(function (c) { return c.etat; })), relu: evalues.every(function (c) { return c.regle?.relu === true; }), criteres: criteres };
}


/** Tracé XY retenu, sans consommation du dessin. Le côté intérieur est explicite et constant. */
export interface TrajetEscalier {
  readonly pointsM: readonly (readonly [number, number])[];
  readonly largeurM: number;
  readonly fouleeM: number;
  readonly contremarches: number;
  readonly coteInterieur: "gauche" | "droite";
}
type TrajetRepere = { points: PointMarche[]; abscisses: number[]; longueur: number };
const ecart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
const determinant = (a: PointMarche, b: PointMarche, c: PointMarche) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const borne = (v: number, a: number, b: number) => v >= Math.min(a, b) - EPS && v <= Math.max(a, b) + EPS;
const toucheSegment = (p: PointMarche, a: PointMarche, b: PointMarche) =>
  Math.abs(determinant(a,b,p)) <= EPS && borne(p[0],a[0],b[0]) && borne(p[1],a[1],b[1]);
const croise = (a: PointMarche, b: PointMarche, c: PointMarche, d: PointMarche) =>
  toucheSegment(c,a,b) || toucheSegment(d,a,b) || toucheSegment(a,c,d) || toucheSegment(b,c,d)
  || (determinant(a,b,c) * determinant(a,b,d) < 0 && determinant(c,d,a) * determinant(c,d,b) < 0);
function simple(p: PointMarche[], ferme: boolean) {
  const n = ferme ? p.length : p.length - 1;
  for (let i=0;i<n;i++) {
    if (ecart(p[i]!,p[(i+1)%p.length]!) <= EPS) return false;
    for (let j=i+2;j<n;j++) {
      if (ferme && i===0 && j===n-1) continue;
      if (croise(p[i]!,p[(i+1)%p.length]!,p[j]!,p[(j+1)%p.length]!)) return false;
    }
  }
  return true;
}

/**
 * Les morceaux proviennent des intervalles d'abscisse sur la foulée (pas du nombre d'échantillons du tracé).
 * Le tracé saisi représente le bord intérieur. Aucun calcul normatif ni rapprochement en arc circulaire.
 */
export function repartirTrajetEscalier(t: TrajetEscalier): {
  readonly contours: PointMarche[][];
  readonly gironM: number;
  readonly departM: PointMarche;
  readonly arriveeM: PointMarche;
} | null {
  const { contremarches, largeurM, fouleeM }=t;
  if (!Number.isSafeInteger(contremarches) || contremarches<3 || contremarches>150
    || !Number.isFinite(largeurM) || largeurM<=EPS || !Number.isFinite(fouleeM) || fouleeM<=EPS
    || fouleeM>=largeurM || !["gauche","droite"].includes(t.coteInterieur)
    || !Array.isArray(t.pointsM) || t.pointsM.length<2 || t.pointsM.length>512
    || !t.pointsM.every((p: readonly number[]) => Array.isArray(p) && p.length===2 && p.every(x=>Number.isFinite(x) && Math.abs(x)<=1e4))) return null;
  const points: PointMarche[]=t.pointsM.map(([x,y])=>[x,y]);
  if (!simple(points,false)) return null;
  const sens=t.coteInterieur==="gauche"?-1:1;
  const directions=points.slice(1).map(([x,y],i)=>{
    const [a,b]=points[i]!, l=Math.hypot(x-a,y-b);
    return [(x-a)/l,(y-b)/l] as PointMarche;
  });
  const bord = (distance: number): PointMarche[] | null => {
    const normales = directions.map(([x,y]) => [-y*sens,x*sens] as PointMarche);
    const d: PointMarche[]=[];
    for (let i=0;i<points.length;i++) {
      const [x,y]=points[i]!;
      const n=normales[i]??normales[i-1]!, p=normales[i-1]??normales[i]!;
      const s=1+p[0]*n[0]+p[1]*n[1];
      // Un retournement ou un onglet extrême ne produit pas de contour fiable.
      if (s<=EPS || Math.hypot(p[0]+n[0],p[1]+n[1])/s>4) return null;
      d.push([x+distance*(p[0]+n[0])/s,y+distance*(p[1]+n[1])/s]);
    }
    for(let i=0;i<directions.length;i++){
      const [a,b]=d[i]!,[x,y]=d[i+1]!,[u,v]=directions[i]!;
      if ((x-a)*u+(y-b)*v<=EPS) return null;
    }
    return simple(d,false) ? d : null;
  };
  const exterieur=bord(largeurM), foulee=bord(fouleeM);
  if (!exterieur||!foulee || !simple([...points,...exterieur.slice().reverse()],true)) return null;
  const ref: TrajetRepere={points:foulee,abscisses:[0],longueur:0};
  for(let i=1;i<foulee.length;i++){ref.longueur+=ecart(foulee[i]!,foulee[i-1]!);ref.abscisses.push(ref.longueur);}
  const nb=contremarches-1, gironM=ref.longueur/nb;
  if (gironM<=EPS) return null;
  const portion=(ligne:PointMarche[], a:number,b:number):PointMarche[]=>{
    const point=(s:number):PointMarche=>{
      const i=Math.min(ref.points.length-2,Math.max(0,ref.abscisses.findIndex(x=>x>=s)-1));
      const [x,y]=ligne[i]!,[u,v]=ligne[i+1]!;
      const f=(s-ref.abscisses[i]!)/(ref.abscisses[i+1]!-ref.abscisses[i]!);
      return [x+(u-x)*f,y+(v-y)*f];
    };
    return [point(a),...ligne.filter((_,i)=>ref.abscisses[i]!>a+EPS && ref.abscisses[i]!<b-EPS),point(b)];
  };
  const contours:PointMarche[][]=[];
  for(let i=0;i<nb;i++){
    const a=i*gironM,b=i===nb-1?ref.longueur:(i+1)*gironM;
    const contour=[...portion(points,a,b),...portion(exterieur,a,b).reverse()];
    if(!simple(contour,true)) return null;
    const aire=contour.reduce((s,[x,y],j)=>{
      const [u,v]=contour[(j+1)%contour.length]!;
      return s+x*v-y*u;
    },0);
    if(Math.abs(aire)<=EPS) return null;
    contours.push(aire<0?contour.reverse():contour);
  }
  const centre = (i:number):PointMarche=>[(points[i]![0]+exterieur[i]![0])/2,(points[i]![1]+exterieur[i]![1])/2];
  return {contours,gironM,departM:centre(0),arriveeM:centre(points.length-1)};
}
