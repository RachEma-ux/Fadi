/**
 * Congé et chanfrein d'arêtes de volume (cas 4, lot C1, suite point 6 : D2-F1-001 ; maquette
 * `cas-4/maquettes/c1-suite-6a-conge.png`). Pur : ni React, ni DOM.
 *
 * Chaque arête choisie doit border deux faces planes non coplanaires. Ses deux faces reculent de t (congé : t = r / tan(α/2),
 * α l'ouverture entre les faces ; chanfrein : d1 et d2) et une bande la remplace : `segments` facettes adoucies tangentes
 * aux faces (congé) ou une facette plane (chanfrein). Aux extrémités (sommet de trois arêtes et trois faces seulement) :
 * - une seule arête choisie : la bande s'arrête sur la troisième face, qui reçoit le profil ;
 * - deux arêtes choisies : les deux bandes se rejoignent en onglet sur le plan qui passe par la troisième arête ;
 * - trois arêtes choisies : coin arrondi (triangle sphérique de centre à r des trois faces), triangle pour un chanfrein.
 * Tout autre sommet, un rayon qui ne tient pas ou une arête libre : rien n'est modifié, l'arête est dite (refus d'ensemble,
 * la forme reste fermée). Matières et balises des faces gardées ; la bande prend la matière et la balise de la première face. Un pas.
 */
import { type FaceExplicite, type Id, type Modele, contexte, newell, remplacerFaces } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";

export interface ParametresConge3D {
  readonly genre: "conge" | "chanfrein";
  readonly rayon: number;
  readonly d1: number;
  readonly d2: number;
  readonly segments: number;
  /** Coins où les trois arêtes sont choisies (congé) : triangle sphérique (arrondi, par défaut) ou onglets. */
  readonly coins?: "arrondi" | "onglet";
}

export type EtatArete3D = "ok" | "ne-tient-pas" | "coin" | "libre" | "plat";

export interface Arete3D {
  readonly id: Id;
  readonly a: Vec3;
  readonly b: Vec3;
  /** Arête rentrante (le congé ajoute de la matière). */
  readonly rentrante: boolean;
  /** L'une de ses deux faces a des trous. */
  readonly faceTrouee: boolean;
  readonly recul: readonly [number, number];
  readonly etat: EtatArete3D;
}

export type ErreurConge3D = "selection" | "reglage" | "refuse";

export type ApercuConge3D =
  | {
      readonly ok: true;
      readonly aretes: readonly Arete3D[];
      /** Coins à deux ou trois arêtes traités. */
      readonly coins: number;
      /** Dont coins où les trois arêtes sont choisies. */
      readonly coinsTrois: number;
      /** Facettes des bandes (les autres nouvelles faces sont celles des coins). */
      readonly facettesBandes: number;
      readonly retirer: readonly Id[];
      readonly faces: readonly FaceExplicite[];
      readonly nouvellesFaces: number;
      readonly adoucir: readonly (readonly [Vec3, Vec3])[];
    }
  | { readonly ok: false; readonly erreur: ErreurConge3D; readonly aretes?: readonly Arete3D[] };

const EPS = 1e-9;
const TOLP = 1e-6;
const proche = (a: Vec3, b: Vec3) => len(sub(a, b)) <= TOLP;

/** Arc (ou segment) d'un profil tangent aux directions d1, d2 depuis X ; du côté d1 au côté d2. */
function profil(X: Vec3, d1: Vec3, d2: Vec3, t: readonly [number, number], p: ParametresConge3D, ss: readonly number[]): Vec3[] {
  const t1 = add(X, scale(d1, t[0]));
  const t2 = add(X, scale(d2, t[1]));
  if (p.genre === "chanfrein") return [t1, t2];
  const g = Math.acos(Math.max(-1, Math.min(1, dot(d1, d2))));
  const centre = add(X, scale(normalize(add(d1, d2)), p.rayon / Math.sin(g / 2)));
  return arcS(centre, t1, t2, ss);
}

/** Pas uniformes de 0 à 1. */
const uniformes = (n: number): number[] => Array.from({ length: n + 1 }, (_, k) => k / n);

/** Interpolation sphérique de `segments` pas entre deux points à même distance de `centre`. */
function arc(centre: Vec3, p1: Vec3, p2: Vec3, segments: number): Vec3[] {
  return arcS(centre, p1, p2, uniformes(segments));
}

function arcS(centre: Vec3, p1: Vec3, p2: Vec3, ss: readonly number[]): Vec3[] {
  const a = sub(p1, centre);
  const b = sub(p2, centre);
  const r = len(a);
  const beta = Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (r * len(b)))));
  const pts: Vec3[] = [];
  for (const s of ss) {
    pts.push(beta < EPS ? add(centre, a) : add(centre, scale(add(scale(a, Math.sin((1 - s) * beta)), scale(b, Math.sin(s * beta))), 1 / Math.sin(beta))));
  }
  pts[0] = p1;
  pts[pts.length - 1] = p2;
  return pts;
}

/** Glisse les points le long de u jusqu'au plan (n, o) ; null si u est parallèle au plan. */
function glisser(pts: readonly Vec3[], u: Vec3, n: Vec3, o: Vec3): Vec3[] | null {
  const du = dot(n, u);
  if (Math.abs(du) < 1e-9) return null;
  return pts.map((x) => add(x, scale(u, dot(n, sub(o, x)) / du)));
}

/** Intersection des droites (P1, u1) et (P2, u2) d'un même plan ; null si parallèles. */
function croiser(P1: Vec3, u1: Vec3, P2: Vec3, u2: Vec3): Vec3 | null {
  const w = cross(u1, u2);
  const l = dot(w, w);
  if (l < 1e-18) return null;
  return add(P1, scale(u1, dot(cross(sub(P2, P1), u2), w) / l));
}

/** Facette orientée pour que sa normale suive `vers`. */
function orientee(pts: Vec3[], vers: Vec3, base: { readonly materiauRecto?: string | undefined; readonly materiauVerso?: string | undefined; readonly balise?: Id | undefined }): FaceExplicite {
  let n = newell(pts);
  if (dot(n, vers) < 0) {
    pts = [...pts].reverse();
    n = scale(n, -1);
  }
  return { boucles: [pts], normale: normalize(n), materiauRecto: base.materiauRecto, materiauVerso: base.materiauVerso, balise: base.balise };
}

export function apercuConge3D(m: Modele, selection: readonly Id[], p: ParametresConge3D, dans?: Id): ApercuConge3D {
  const fini = (x: number) => Number.isFinite(x) && x > 0;
  if (p.genre === "conge" ? !(fini(p.rayon) && Number.isInteger(p.segments) && p.segments >= 1 && p.segments <= 999) : !(fini(p.d1) && fini(p.d2))) return { ok: false, erreur: "reglage" };
  const c = contexte(m, dans);
  if (selection.length === 0 || selection.some((id) => !c.aretes[id])) return { ok: false, erreur: "selection" };
  const choisies = new Set(selection);
  const pos = (s: Id) => c.sommets[s]!.position;
  const N = p.genre === "conge" ? p.segments : 1;

  // Boucles des faces : sens de chaque boucle et voisinage.
  const faces = Object.values(c.faces);
  const boucles = (f: (typeof faces)[number]) => [f.exterieur, ...f.trous];
  const sens = new Map<string, number>();
  for (const f of faces) boucles(f).forEach((b, k) => sens.set(`${f.id}|${k}`, (k === 0 ? 1 : -1) * Math.sign(dot(newell(b.map(pos)), f.normale)) || 1));
  const cleA = (u: Id, w: Id) => (u < w ? `${u}|${w}` : `${w}|${u}`);
  const areteDe = new Map<string, Id>();
  for (const a of Object.values(c.aretes)) areteDe.set(cleA(a.a, a.b), a.id);
  const facesDe = new Map<Id, Id[]>();
  const facesDuSommet = new Map<Id, Set<Id>>();
  for (const f of faces) for (const b of boucles(f)) for (let i = 0; i < b.length; i++) {
    const e = areteDe.get(cleA(b[i]!, b[(i + 1) % b.length]!));
    if (e) facesDe.set(e, [...(facesDe.get(e) ?? []), f.id]);
    const s = facesDuSommet.get(b[i]!) ?? new Set<Id>();
    s.add(f.id);
    facesDuSommet.set(b[i]!, s);
  }
  const aretesDuSommet = new Map<Id, Id[]>();
  for (const a of Object.values(c.aretes)) for (const s of [a.a, a.b]) aretesDuSommet.set(s, [...(aretesDuSommet.get(s) ?? []), a.id]);

  /** Direction dans la face f, perpendiculaire à l'arête (u, w), vers l'intérieur de f. */
  const versInterieur = (f: Id, u: Id, w: Id): Vec3 | null => {
    const F = c.faces[f]!;
    for (const [k, b] of boucles(F).entries()) for (let i = 0; i < b.length; i++) {
      const x = b[i]!;
      const y = b[(i + 1) % b.length]!;
      if ((x === u && y === w) || (x === w && y === u)) return normalize(scale(cross(F.normale, sub(pos(y), pos(x))), sens.get(`${f}|${k}`)!));
    }
    return null;
  };

  // Arêtes choisies : faces, directions, reculs.
  interface Info { id: Id; A: Id; B: Id; u: Vec3; f: [Id, Id]; d: [Vec3, Vec3]; t: [number, number]; rentrante: boolean; etat: EtatArete3D }
  const infos = new Map<Id, Info>();
  for (const id of selection) {
    const a = c.aretes[id]!;
    const u = normalize(sub(pos(a.b), pos(a.a)));
    const fs = facesDe.get(id) ?? [];
    const base: Info = { id, A: a.a, B: a.b, u, f: ["", ""], d: [u, u], t: [0, 0], rentrante: false, etat: "ok" };
    if (fs.length !== 2) {
      infos.set(id, { ...base, etat: "libre" });
      continue;
    }
    const [f1, f2] = fs as [Id, Id];
    const n1 = c.faces[f1]!.normale;
    const n2 = c.faces[f2]!.normale;
    const d1 = versInterieur(f1, a.a, a.b);
    const d2 = versInterieur(f2, a.a, a.b);
    if (!d1 || !d2 || len(cross(n1, n2)) < 1e-6) {
      infos.set(id, { ...base, f: [f1, f2], etat: "plat" });
      continue;
    }
    const g = Math.acos(Math.max(-1, Math.min(1, dot(d1, d2))));
    const t: [number, number] = p.genre === "conge" ? [p.rayon / Math.tan(g / 2), p.rayon / Math.tan(g / 2)] : [p.d1, p.d2];
    infos.set(id, { ...base, f: [f1, f2], d: [d1, d2], t, rentrante: dot(d2, n1) > EPS });
  }
  const marquer = (id: Id, etat: EtatArete3D) => {
    const x = infos.get(id);
    if (x && x.etat === "ok") infos.set(id, { ...x, etat });
  };

  // Sommets : nombre d'arêtes choisies ; seuls les sommets de trois arêtes et trois faces sont traités.
  const sommets = new Set<Id>();
  for (const x of infos.values()) if (x.etat === "ok") sommets.add(x.A).add(x.B);
  const choisiesEn = (s: Id) => (aretesDuSommet.get(s) ?? []).filter((e) => choisies.has(e));
  for (const s of sommets) {
    if ((aretesDuSommet.get(s) ?? []).length !== 3 || (facesDuSommet.get(s)?.size ?? 0) !== 3) for (const e of choisiesEn(s)) marquer(e, "coin");
  }
  const recul = (e: Id, f: Id): number => {
    const x = infos.get(e);
    if (!x) return 0;
    return x.f[0] === f ? x.t[0] : x.f[1] === f ? x.t[1] : 0;
  };

  // Faces touchées : nouveaux contours ; coins des faces par sommet.
  const coin = new Map<string, Vec3>();
  const touchees = new Set<Id>();
  for (const x of infos.values()) {
    if (x.etat !== "ok") continue;
    touchees.add(x.f[0]).add(x.f[1]);
    for (const s of [x.A, x.B]) if (choisiesEn(s).length === 1) for (const f of facesDuSommet.get(s) ?? []) touchees.add(f);
  }
  // Pas des profils : uniformes ; le milieu s'ajoute quand des onglets à trois arêtes coupent un profil impair en deux.
  const onglets3 = p.genre === "conge" && p.coins === "onglet";
  const PAS = p.genre === "chanfrein" ? [0, 1] : onglets3 && N % 2 === 1 ? [...uniformes(N).slice(0, (N + 1) / 2), 0.5, ...uniformes(N).slice((N + 1) / 2)] : uniformes(N);
  const profilEn = (x: Info, s: Id) => profil(pos(s), x.d[0], x.d[1], x.t, p, PAS);
  const nouvelles = new Map<Id, Vec3[][]>();
  for (const f of touchees) {
    const F = c.faces[f]!;
    const res: Vec3[][] = [];
    for (const b of boucles(F)) {
      const morceaux: Vec3[][] = [];
      for (let i = 0; i < b.length; i++) {
        const v = b[i]!;
        const av = b[(i - 1 + b.length) % b.length]!;
        const ap = b[(i + 1) % b.length]!;
        const ep = areteDe.get(cleA(av, v))!;
        const en = areteDe.get(cleA(v, ap))!;
        const sp = choisies.has(ep) && infos.get(ep)!.etat === "ok" ? recul(ep, f) : 0;
        const sn = choisies.has(en) && infos.get(en)!.etat === "ok" ? recul(en, f) : 0;
        if (sp === 0 && sn === 0) {
          const dehors = choisiesEn(v).filter((e) => e !== ep && e !== en && infos.get(e)?.etat === "ok");
          if (dehors.length === 1 && choisiesEn(v).length === 1) {
            // Bout d'une arête choisie hors de cette face : la face reçoit son profil.
            const x = infos.get(dehors[0]!)!;
            const pr = glisser(profilEn(x, v), x.u, F.normale, pos(v));
            if (!pr) {
              marquer(x.id, "coin");
              morceaux.push([pos(v)]);
              continue;
            }
            // Le profil part du côté de la première face de l'arête ; il suit la boucle depuis l'arête précédente.
            morceaux.push((facesDe.get(ep) ?? []).includes(x.f[0]) ? pr : [...pr].reverse());
          } else morceaux.push([pos(v)]);
          continue;
        }
        const ip = versInterieur(f, av, v)!;
        const inn = versInterieur(f, v, ap)!;
        const up = normalize(sub(pos(v), pos(av)));
        const un = normalize(sub(pos(ap), pos(v)));
        const q = croiser(add(pos(v), scale(ip, sp)), up, add(pos(v), scale(inn, sn)), un) ?? (Math.abs(sp - sn) < EPS ? add(pos(v), scale(ip, sp)) : null);
        if (!q) {
          for (const e of [ep, en]) marquer(e, "ne-tient-pas");
          morceaux.push([pos(v)]);
          continue;
        }
        coin.set(`${f}|${v}`, q);
        morceaux.push([q]);
      }
      // Chaque côté garde un sens et une longueur.
      for (let i = 0; i < b.length; i++) {
        const j = (i + 1) % b.length;
        const de = morceaux[i]![morceaux[i]!.length - 1]!;
        const a = morceaux[j]![0]!;
        if (dot(sub(a, de), sub(pos(b[j]!), pos(b[i]!))) <= EPS) {
          for (const s of [b[i]!, b[j]!]) for (const e of choisiesEn(s)) marquer(e, "ne-tient-pas");
        }
      }
      res.push(morceaux.flat());
    }
    nouvelles.set(f, res);
  }

  // Bouts des bandes, onglets et coins.
  const bouts = new Map<string, Vec3[]>();
  const ajouts: FaceExplicite[] = [];
  const adoucir: [Vec3, Vec3][] = [];
  let coins = 0;
  let coins3 = 0;
  let facettesBandes = 0;
  const traites = new Set<Id>();
  const estOk = (e: Id) => infos.get(e)?.etat === "ok";
  for (const s of sommets) {
    const S = choisiesEn(s).filter(estOk);
    if (S.length === 0 || S.length !== choisiesEn(s).length) {
      for (const e of S) marquer(e, "coin");
      continue;
    }
    if (S.length === 1) {
      const x = infos.get(S[0]!)!;
      const fin = [...(facesDuSommet.get(s) ?? [])].find((f) => f !== x.f[0] && f !== x.f[1]);
      const pr = fin ? glisser(profilEn(x, s), x.u, c.faces[fin]!.normale, pos(s)) : null;
      if (!pr) marquer(x.id, "coin");
      else bouts.set(`${x.id}|${s}`, pr);
      continue;
    }
    const xs = S.map((e) => infos.get(e)!);
    const coinDe = (f: Id) => coin.get(`${f}|${s}`);
    if (S.length === 2) {
      const [x, y] = xs.sort((a, b) => (a.id < b.id ? -1 : 1)) as [Info, Info];
      const T = x.f.find((f) => y.f.includes(f));
      const libre = (aretesDuSommet.get(s) ?? []).find((e) => !choisies.has(e));
      const K = T ? coinDe(T) : undefined;
      if (!T || !libre || !K) {
        for (const e of S) marquer(e, "coin");
        continue;
      }
      const ax = x.f[0] === T ? x.f[1] : x.f[0];
      const ay = y.f[0] === T ? y.f[1] : y.f[0];
      const cx = coinDe(ax);
      const cy = coinDe(ay);
      if (!cx || !cy) {
        for (const e of S) marquer(e, "coin");
        continue;
      }
      if (p.genre === "chanfrein") {
        bouts.set(`${x.id}|${s}`, [coinDe(x.f[0])!, coinDe(x.f[1])!]);
        bouts.set(`${y.id}|${s}`, [coinDe(y.f[0])!, coinDe(y.f[1])!]);
        if (!proche(cx, cy)) ajouts.push(orientee([K, cx, cy], add(add(c.faces[T]!.normale, c.faces[ax]!.normale), c.faces[ay]!.normale), c.faces[T]!));
        coins++;
        continue;
      }
      // Onglet : le profil de la première arête glisse jusqu'au plan qui passe par la troisième arête et le coin K.
      const l = c.aretes[libre]!;
      const ul = normalize(sub(pos(l.a === s ? l.b : l.a), pos(s)));
      const nm = cross(ul, sub(K, pos(s)));
      const pr = len(nm) > 1e-9 ? glisser(profilEn(x, s), x.u, normalize(nm), pos(s)) : null;
      if (!pr || !proche(cx, cy)) {
        for (const e of S) marquer(e, "coin");
        continue;
      }
      bouts.set(`${x.id}|${s}`, pr);
      // Même courbe pour la seconde arête, du côté de sa première face.
      const debutT = x.f[0] === T;
      const versT = debutT ? pr : [...pr].reverse(); // de K vers le côté libre
      bouts.set(`${y.id}|${s}`, y.f[0] === T ? versT : [...versT].reverse());
      coins++;
      continue;
    }
    // Trois arêtes choisies.
    const fs = [...(facesDuSommet.get(s) ?? [])];
    const cs = fs.map(coinDe);
    if (cs.some((q) => !q)) {
      for (const e of S) marquer(e, "coin");
      continue;
    }
    const vers = fs.reduce((acc, f) => add(acc, c.faces[f]!.normale), { x: 0, y: 0, z: 0 });
    if (p.genre === "chanfrein") {
      for (const x of xs) bouts.set(`${x.id}|${s}`, [coinDe(x.f[0])!, coinDe(x.f[1])!]);
      ajouts.push(orientee(cs as Vec3[], vers, c.faces[fs[0]!]!));
      coins++;
      coins3++;
      continue;
    }
    // Centre à r des trois faces : intersection des trois plans décalés (même côté que les centres des profils).
    const ns = fs.map((f) => c.faces[f]!.normale);
    const ds = fs.map((f, k) => {
      const x = xs.find((y) => y.f.includes(f))!;
      const ce = add(pos(s), scale(normalize(add(x.d[0], x.d[1])), p.rayon / Math.sin(Math.acos(Math.max(-1, Math.min(1, dot(x.d[0], x.d[1])))) / 2)));
      return dot(ns[k]!, ce);
    });
    const det = dot(ns[0]!, cross(ns[1]!, ns[2]!));
    if (Math.abs(det) < 1e-9) {
      for (const e of S) marquer(e, "coin");
      continue;
    }
    const C = scale(add(add(scale(cross(ns[1]!, ns[2]!), ds[0]!), scale(cross(ns[2]!, ns[0]!), ds[1]!)), scale(cross(ns[0]!, ns[1]!), ds[2]!)), 1 / det);
    if (onglets3) {
      // Onglets : chaque bande s'arrête sur le plus éloigné des plans bissecteurs avec ses deux voisines.
      const vers_ = (x: Info) => (x.A === s ? x.u : scale(x.u, -1));
      let bon3 = true;
      for (const x of xs) {
        const ax = vers_(x);
        const plans = xs.filter((y) => y !== x).map((y) => normalize(sub(ax, vers_(y))));
        const pts = profilEn(x, s).map((X) => {
          let best: Vec3 | null = null;
          for (const n of plans) {
            const du = dot(n, x.u);
            if (Math.abs(du) < 1e-9) continue;
            const q = add(X, scale(x.u, dot(n, sub(C, X)) / du));
            if (!best || dot(sub(q, pos(s)), ax) > dot(sub(best, pos(s)), ax)) best = q;
          }
          return best;
        });
        if (pts.some((q) => !q)) bon3 = false;
        else bouts.set(`${x.id}|${s}`, pts as Vec3[]);
      }
      if (!bon3) for (const e of S) marquer(e, "coin");
      coins++;
      coins3++;
      continue;
    }
    let bon = true;
    for (const x of xs) {
      const pr = arc(C, coinDe(x.f[0])!, coinDe(x.f[1])!, N);
      if (Math.abs(len(sub(pr[0]!, C)) - p.rayon) > TOLP || Math.abs(len(sub(pr[N]!, C)) - p.rayon) > TOLP) bon = false;
      bouts.set(`${x.id}|${s}`, pr);
    }
    if (!bon) {
      for (const e of S) marquer(e, "coin");
      continue;
    }
    // Triangle sphérique : rangées entre les points de tangence (même découpage que les profils sur les bords).
    const [P0, P1, P2] = cs as [Vec3, Vec3, Vec3];
    const rangees: Vec3[][] = [];
    for (let k = 0; k <= N; k++) {
      const g = arc(C, P0, P2, N)[k]!;
      const d = arc(C, P1, P2, N)[k]!;
      rangees.push(N - k === 0 ? [g] : arc(C, g, d, N - k));
    }
    for (let k = 0; k < N; k++) {
      const r0 = rangees[k]!;
      const r1 = rangees[k + 1]!;
      for (let j = 0; j < r0.length - 1; j++) {
        ajouts.push(orientee([r0[j]!, r0[j + 1]!, r1[j]!], vers, c.faces[fs[0]!]!));
        if (j < r1.length - 1) ajouts.push(orientee([r0[j + 1]!, r1[j + 1]!, r1[j]!], vers, c.faces[fs[0]!]!));
      }
      for (let j = 0; j < r0.length - 1; j++) adoucir.push([r0[j]!, r0[j + 1]!], [r0[j]!, r1[Math.min(j, r1.length - 1)]!], [r0[j + 1]!, r1[Math.min(j, r1.length - 1)]!]);
      if (r1.length > 1) for (let j = 0; j < r1.length - 1; j++) adoucir.push([r1[j]!, r1[j + 1]!], [r0[j + 1]!, r1[j + 1]!]);
    }
    coins++;
    coins3++;
    traites.add(s);
  }

  // Bandes.
  for (const x of infos.values()) {
    if (x.etat !== "ok") continue;
    const debut = bouts.get(`${x.id}|${x.A}`);
    const fin = bouts.get(`${x.id}|${x.B}`);
    if (!debut || !fin || debut.length !== fin.length) {
      marquer(x.id, "coin");
      continue;
    }
    const F1 = c.faces[x.f[0]]!;
    const vers = add(F1.normale, c.faces[x.f[1]]!.normale);
    for (let k = 0; k < debut.length; k++) if (dot(sub(fin[k]!, debut[k]!), x.u) <= EPS) marquer(x.id, "ne-tient-pas");
    if (infos.get(x.id)!.etat !== "ok") continue;
    for (let k = 0; k + 1 < debut.length; k++) ajouts.push(orientee([debut[k]!, debut[k + 1]!, fin[k + 1]!, fin[k]!], vers, F1));
    facettesBandes += debut.length - 1;
    if (p.genre === "conge") for (let k = 0; k < debut.length; k++) adoucir.push([debut[k]!, fin[k]!]);
  }

  const gardees: FaceExplicite[] = [...nouvelles].map(([f, bs]) => {
    const F = c.faces[f]!;
    return { boucles: bs, normale: F.normale, materiauRecto: F.materiauRecto, materiauVerso: F.materiauVerso, balise: F.balise, masquee: F.masquee };
  });
  const faitesAvant = [...infos.values()].some((x) => x.etat !== "ok");
  // Contrôle : la forme reste fermée là où elle l'était (chaque côté des faces nouvelles bordé deux fois).
  if (!faitesAvant) {
    const cleP = (q: Vec3) => `${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)}`;
    const cleC = (q1: Vec3, q2: Vec3) => [cleP(q1), cleP(q2)].sort().join("|");
    const usage = (bs: readonly (readonly (readonly Vec3[])[])[]) => {
      const u = new Map<string, number>();
      for (const f of bs) for (const b of f) for (let i = 0; i < b.length; i++) {
        const k = cleC(b[i]!, b[(i + 1) % b.length]!);
        if (cleP(b[i]!) !== cleP(b[(i + 1) % b.length]!)) u.set(k, (u.get(k) ?? 0) + 1);
      }
      return u;
    };
    const intactes = faces.filter((f) => !nouvelles.has(f.id)).map((f) => boucles(f).map((b) => b.map(pos)));
    const avant = usage(faces.map((f) => boucles(f).map((b) => b.map(pos))));
    const apres = usage([...intactes, ...[...gardees, ...ajouts].map((f) => f.boucles)]);
    const ouverts = (u: Map<string, number>) => [...u.values()].filter((n) => n !== 2).length;
    if (ouverts(apres) > ouverts(avant)) {
      for (const x of infos.values()) if (choisiesEn(x.A).length > 1 || choisiesEn(x.B).length > 1) marquer(x.id, "coin");
      if ([...infos.values()].every((x) => x.etat === "ok")) for (const x of infos.values()) marquer(x.id, "coin");
    }
  }
  const finales: Arete3D[] = selection.map((id) => {
    const x = infos.get(id)!;
    return { id, a: pos(x.A), b: pos(x.B), rentrante: x.rentrante, faceTrouee: x.f.some((f) => (c.faces[f]?.trous.length ?? 0) > 0), recul: x.t, etat: x.etat };
  });
  if (finales.some((a) => a.etat !== "ok")) return { ok: false, erreur: "refuse", aretes: finales };
  return { ok: true, aretes: finales, coins, coinsTrois: coins3, facettesBandes, retirer: [...nouvelles.keys()], faces: [...gardees, ...ajouts], nouvellesFaces: ajouts.length, adoucir };
}

/** Applique le congé (ou le chanfrein) ; rien n'est modifié si une arête est refusée. */
export function appliquerConge3D(m: Modele, selection: readonly Id[], p: ParametresConge3D, dans?: Id): { readonly ok: true; readonly modele: Modele; readonly apercu: Extract<ApercuConge3D, { ok: true }> } | Extract<ApercuConge3D, { ok: false }> {
  const a = apercuConge3D(m, selection, p, dans);
  if (!a.ok) return a;
  return { ok: true, modele: remplacerFaces(m, a.retirer, a.faces, a.adoucir, dans !== undefined ? { dans } : {}).modele, apercu: a };
}

/** Forme du choix d'arêtes : une chaîne fermée, une chaîne ouverte, ou des arêtes sans chaîne unique. */
export function chaineAretes(m: Modele, aretes: readonly Id[], dans?: Id): "fermee" | "ouverte" | "aucune" {
  const c = contexte(m, dans);
  const degre = new Map<Id, number>();
  const voisins = new Map<Id, Id[]>();
  for (const id of aretes) {
    const a = c.aretes[id];
    if (!a) return "aucune";
    for (const [s, t] of [[a.a, a.b], [a.b, a.a]] as const) {
      degre.set(s, (degre.get(s) ?? 0) + 1);
      voisins.set(s, [...(voisins.get(s) ?? []), t]);
    }
  }
  if (aretes.length === 0 || [...degre.values()].some((d) => d > 2)) return "aucune";
  // Connexe ?
  const depart = degre.keys().next().value as Id;
  const vus = new Set<Id>([depart]);
  const pile = [depart];
  while (pile.length) for (const t of voisins.get(pile.pop()!) ?? []) if (!vus.has(t)) vus.add(t), pile.push(t);
  if (vus.size !== degre.size) return "aucune";
  const bouts = [...degre.values()].filter((d) => d === 1).length;
  return bouts === 0 ? "fermee" : bouts === 2 && aretes.length > 1 ? "ouverte" : "aucune";
}
