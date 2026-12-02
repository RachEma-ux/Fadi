/**
 * Toitures de la Planche (cas 4, lot C1, étape 4b : D4-F5-053, objets du bâtiment repris de l'Atelier). Pur : ni React,
 * ni DOM.
 *
 * La Planche reste indépendante de l'Atelier (décision du 28.11.2026) : la toiture est recopiée dans son modèle avec les
 * paramètres de la toiture de l'Atelier (`ParamsToiture` : contour, type plate / monopente / deux pans, épaisseur, pente,
 * décalage de base) et la même convention de géométrie (fiche DA-07) : un côté du contour est l'égout, la pente monte
 * perpendiculairement vers l'intérieur ; deux pans : faîtage parallèle à l'égout, à mi-distance du côté le plus éloigné.
 * Pas de débord (l'Atelier n'en a pas ; décision du 29.11.2026).
 *
 * Une toiture (`annotations.toitures`, préfixe « t ») part de l'altitude brute de son niveau plus le décalage de base (ou
 * de l'altitude du contour tracé, sans niveau) ; l'épaisseur est mesurée à la verticale, vers le haut. Sa géométrie est un
 * groupe ordinaire de la racine, rattaché au niveau. Faîtage et surface rampante sont calculés, jamais saisis. Aucune
 * pente minimale de couverture n'est contrôlée.
 */
import type { Niveau } from "./annotations.js";
import { aireSignee, nettoyerContour } from "./dalles.js";
import { type Id, type Modele, ajouterSegments, contexte, effacerEntites, estSolide, grouperVide, inverserFace, modifierAnnotations, positionsFace, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { reprendreAttributs, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

/** Types repris de l'Atelier (« bipente » s'y nomme deux pans). */
export const TYPES_TOITURE = ["plate", "monopente", "deux-pans"] as const;
export type TypeToiture = (typeof TYPES_TOITURE)[number];

export interface Toiture {
  readonly id: Id;
  /** Contour en plan, à l'altitude de base (niveau brut + décalage). */
  readonly contour: readonly Vec3[];
  readonly type: TypeToiture;
  /** Pente en degrés (monopente, deux pans) ; `null` pour une toiture plate. */
  readonly pente: number | null;
  readonly epaisseur: number;
  /** Décalage de la base par rapport à l'altitude brute du niveau (m, signé). */
  readonly decalage: number;
  /** Rang du côté d'égout dans le contour (le faîtage d'un toit à deux pans lui est parallèle). */
  readonly egout: number;
  readonly occurrence: Id;
  readonly signature: string;
}

export interface ParametresToiture {
  readonly type: TypeToiture;
  readonly pente: number | null;
  readonly epaisseur: number;
  readonly decalage: number;
}

export type ErreurToiture = "contour" | "convexe" | "pente" | "epaisseur" | "decalage" | "egout" | "construction" | "absente";
export type ResultatToiture = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurToiture };

type P2 = { readonly x: number; readonly y: number };
const EPS = 1e-9;

/** Point à l'intérieur d'un polygone (tir de rayon). */
function interieur(p: P2, poly: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/** Géométrie en plan d'une toiture : pans, hauteur au-dessus du plan d'égout, faîtage, contour subdivisé au faîtage. */
export interface GeometrieToiture {
  readonly pans: readonly (readonly P2[])[];
  /** Hauteur au-dessus de la base d'un point du plan (m). */
  readonly hauteur: (p: P2) => number;
  readonly faitage: readonly [P2, P2] | null;
  readonly contour: readonly P2[];
  /** Hauteur la plus grande (faîtage, ou côté haut d'un monopente). */
  readonly hauteurMax: number;
}

function couperDemiPlan(poly: readonly P2[], d: (p: P2) => number, c: number, garderInf: boolean): P2[] {
  const out: P2[] = [];
  const dedans = (p: P2) => (garderInf ? d(p) <= c + 1e-12 : d(p) >= c - 1e-12);
  for (let k = 0; k < poly.length; k++) {
    const cur = poly[k]!;
    const prec = poly[(k + poly.length - 1) % poly.length]!;
    const ci = dedans(cur);
    const pi = dedans(prec);
    if (ci !== pi) {
      const t = (c - d(prec)) / (d(cur) - d(prec));
      out.push({ x: prec.x + (cur.x - prec.x) * t, y: prec.y + (cur.y - prec.y) * t });
    }
    if (ci) out.push(cur);
  }
  // Un sommet posé sur la ligne de coupe donne aussi un point d'intersection confondu avec lui : un seul est gardé.
  const meme = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
  const net = out.filter((p, k) => k === 0 || !meme(p, out[k - 1]!));
  while (net.length > 1 && meme(net[0]!, net[net.length - 1]!)) net.pop();
  return net;
}

/** Contour convexe (les pans d'un toit en pente sont coupés par demi-plans, comme dans l'Atelier). */
export function estConvexe(pts: readonly P2[]): boolean {
  const n = pts.length;
  let signe = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const c = pts[(i + 2) % n]!;
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-12) continue;
    const s = Math.sign(cr);
    if (signe !== 0 && s !== signe) return false;
    signe = s;
  }
  return true;
}

/** Rang du côté le plus long (égout par défaut). */
export function coteLePlusLong(pts: readonly P2[]): number {
  let k = 0;
  let L = -1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > L + 1e-9) {
      L = l;
      k = i;
    }
  }
  return k;
}

/**
 * Géométrie d'une toiture (convention de l'Atelier, fiche DA-07) : `h(p) = tan(pente) × d(p)`, `d` distance au côté
 * d'égout vers l'intérieur. Toiture plate : un pan, hauteur nulle. `null` si la pente ou le contour ne s'y prêtent pas.
 */
export function geometrieToiture(contour: readonly P2[], type: TypeToiture, pente: number | null, egout: number): GeometrieToiture | null {
  if (contour.length < 3 || egout < 0 || egout >= contour.length) return null;
  if (type === "plate") return { pans: [[...contour]], hauteur: () => 0, faitage: null, contour: [...contour], hauteurMax: 0 };
  if (pente === null || !(pente > 0) || pente >= 89) return null;
  const e0 = contour[egout]!;
  const e1 = contour[(egout + 1) % contour.length]!;
  const L = Math.hypot(e1.x - e0.x, e1.y - e0.y);
  if (L < EPS) return null;
  const u = { x: (e1.x - e0.x) / L, y: (e1.y - e0.y) / L };
  let n = { x: -u.y, y: u.x };
  if (aireSignee(contour) < 0) n = { x: -n.x, y: -n.y };
  const d = (p: P2) => (p.x - e0.x) * n.x + (p.y - e0.y) * n.y;
  const dmax = Math.max(...contour.map(d));
  if (!(dmax > 1e-6)) return null;
  const tg = Math.tan((pente * Math.PI) / 180);
  if (type === "monopente") return { pans: [[...contour]], hauteur: (p) => tg * Math.max(0, d(p)), faitage: null, contour: [...contour], hauteurMax: tg * dmax };
  const c = dmax / 2;
  const pans = [couperDemiPlan(contour, d, c, true), couperDemiPlan(contour, d, c, false)].filter((p) => p.length >= 3);
  const sub: P2[] = [];
  for (let k = 0; k < contour.length; k++) {
    const a = contour[k]!;
    const b = contour[(k + 1) % contour.length]!;
    sub.push(a);
    const da = d(a) - c;
    const db = d(b) - c;
    if ((da < -1e-12 && db > 1e-12) || (da > 1e-12 && db < -1e-12)) {
      const t = da / (da - db);
      sub.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  const surFaitage = sub.filter((p) => Math.abs(d(p) - c) < 1e-9);
  let faitage: readonly [P2, P2] | null = null;
  if (surFaitage.length >= 2) {
    const s = (p: P2) => p.x * u.x + p.y * u.y;
    const tri = [...surFaitage].sort((a, b) => s(a) - s(b));
    faitage = [tri[0]!, tri[tri.length - 1]!];
  }
  return { pans, hauteur: (p) => tg * (c - Math.abs(d(p) - c)), faitage, contour: sub, hauteurMax: tg * c };
}

/** Surface rampante (m²) : aire en plan de chaque pan divisée par le cosinus de la pente ; plate : aire en plan. */
export function surfaceRampante(t: Pick<Toiture, "contour" | "type" | "pente" | "egout">): number | null {
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout);
  if (!g) return null;
  const cos = t.type === "plate" || t.pente === null ? 1 : Math.cos((t.pente * Math.PI) / 180);
  const s = g.pans.reduce((a, p) => a + Math.abs(aireSignee(p)), 0) / cos;
  return Math.round(s * 1e9) / 1e9;
}

/** Altitude du faîtage (dessus, au point le plus haut) : base + épaisseur + hauteur la plus grande. */
export function altitudeFaitage(t: Pick<Toiture, "contour" | "type" | "pente" | "egout" | "epaisseur">): number | null {
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout);
  if (!g) return null;
  return (t.contour[0]?.z ?? 0) + t.epaisseur + g.hauteurMax;
}

function validerParametres(p: ParametresToiture): ErreurToiture | null {
  if (!Number.isFinite(p.epaisseur) || p.epaisseur <= 0) return "epaisseur";
  if (!Number.isFinite(p.decalage)) return "decalage";
  if (p.type !== "plate" && (p.pente === null || !Number.isFinite(p.pente) || p.pente <= 0 || p.pente >= 89)) return "pente";
  return null;
}

/**
 * Construit le groupe d'une toiture : arêtes des pans (dessous et dessus) et arêtes verticales du contour subdivisé, tracées
 * dans un groupe vide ; les faces se ferment d'elles-mêmes. Le groupe doit être un solide de volume aire × épaisseur
 * (épaisseur verticale constante), sinon `null`.
 */
function construire(m: Modele, g: GeometrieToiture, z0: number, ep: number): { modele: Modele; occurrence: Id } | null {
  try {
    const gr = grouperVide(m, { nom: "Toiture" });
    const occ = gr.occurrence;
    const bas = (p: P2): Vec3 => ({ x: p.x, y: p.y, z: z0 + g.hauteur(p) });
    const haut = (p: P2): Vec3 => ({ x: p.x, y: p.y, z: z0 + ep + g.hauteur(p) });
    const segments: [Vec3, Vec3][] = [];
    for (const pan of g.pans)
      for (let i = 0; i < pan.length; i++) {
        const a = pan[i]!;
        const b = pan[(i + 1) % pan.length]!;
        segments.push([bas(a), bas(b)], [haut(a), haut(b)]);
      }
    // Arêtes verticales aux sommets du contour ; pas au droit du faîtage quand il tombe au milieu d'un côté droit (le
    // pignon reste une seule face) ; un faîtage posé sur un vrai sommet du contour garde son arête.
    const surFaitage = (p: P2) => g.faitage !== null && g.faitage.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9);
    const n = g.contour.length;
    const aligne = (k: number) => {
      const a = g.contour[(k + n - 1) % n]!;
      const p = g.contour[k]!;
      const b = g.contour[(k + 1) % n]!;
      return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) < 1e-9 * Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) ** 2);
    };
    g.contour.forEach((p, k) => {
      if (!(surFaitage(p) && aligne(k))) segments.push([bas(p), haut(p)]);
    });
    let modele = ajouterSegments(gr.modele, segments, { dans: occ }).modele;
    // Une face verticale fermée le long du faîtage (ses deux bouts sont de vrais sommets) est intérieure : retirée, ses
    // arêtes restent celles des pans.
    {
      const c0 = contexte(modele, occ);
      const e = 1e-4;
      const interieures = Object.values(c0.faces)
        .filter((f) => Math.abs(f.normale.z) <= 1e-6)
        .filter((f) => {
          const pts = positionsFace(c0, f).exterieur;
          const g0 = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 });
          return interieur({ x: g0.x + f.normale.x * e, y: g0.y + f.normale.y * e }, g.contour) && interieur({ x: g0.x - f.normale.x * e, y: g0.y - f.normale.y * e }, g.contour);
        })
        .map((f) => f.id);
      if (interieures.length > 0) modele = effacerEntites(modele, interieures, { dans: occ }).modele;
    }
    // Faces tournées vers l'extérieur : dessus vers le haut, dessous vers le bas, côtés hors du contour.
    const c = contexte(modele, occ);
    for (const f of Object.values(c.faces)) {
      const pts = positionsFace(c, f).exterieur;
      const g0 = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length, z: a.z + q.z / pts.length }), { x: 0, y: 0, z: 0 });
      let dehors: boolean;
      if (Math.abs(f.normale.z) > 1e-6) {
        const dessus = Math.abs(g0.z - (z0 + ep + g.hauteur(g0))) < Math.abs(g0.z - (z0 + g.hauteur(g0)));
        dehors = dessus ? f.normale.z > 0 : f.normale.z < 0;
      } else {
        const e = 1e-4;
        dehors = !interieur({ x: g0.x + f.normale.x * e, y: g0.y + f.normale.y * e }, g.contour);
      }
      if (!dehors) modele = inverserFace(modele, f.id, { dans: occ }).modele;
    }
    if (!estSolide(modele, occ)) return null;
    const v = volume(modele, occ);
    const attendu = Math.abs(aireSignee(g.contour)) * ep;
    if (v === null || Math.abs(v - attendu) > 1e-6 * Math.max(1, attendu)) return null;
    return { modele, occurrence: occ };
  } catch {
    return null;
  }
}

/**
 * Pose une toiture (un pas d'historique à l'appelant). `egout` : rang du côté d'égout dans le contour (par défaut le côté le
 * plus long). Le contour est ramené à l'altitude de base ; la toiture est rattachée au niveau donné (s'il y en a un).
 */
export function poserToiture(m: Modele, contour: readonly Vec3[], p: ParametresToiture, niveau: Niveau | null, egout?: number): ResultatToiture {
  const e = validerParametres(p);
  if (e) return { ok: false, erreur: e };
  const c = nettoyerContour(contour);
  if (!c) return { ok: false, erreur: "contour" };
  if (p.type !== "plate" && !estConvexe(c)) return { ok: false, erreur: "convexe" };
  const k = egout ?? coteLePlusLong(c);
  if (!Number.isInteger(k) || k < 0 || k >= c.length) return { ok: false, erreur: "egout" };
  const z0 = (niveau ? niveau.altitude : (c[0]?.z ?? 0)) + p.decalage;
  const cz = c.map((q) => ({ x: q.x, y: q.y, z: z0 }));
  const pente = p.type === "plate" ? null : p.pente;
  const g = geometrieToiture(cz, p.type, pente, k);
  if (!g) return { ok: false, erreur: "pente" };
  const b = construire(m, g, z0, p.epaisseur);
  if (!b) return { ok: false, erreur: "construction" };
  let modele = b.modele;
  if (niveau) modele = rattacherOccurrencesNiveau(modele, [b.occurrence], niveau.id).modele;
  const signature = signatureGroupe(modele, b.occurrence) ?? "";
  let id = "";
  modele = modifierAnnotations(modele, (a, nouvelId) => {
    id = nouvelId("t");
    a.toitures[id] = { id, contour: cz, type: p.type, pente, epaisseur: p.epaisseur, decalage: p.decalage, egout: k, occurrence: b.occurrence, signature };
  }).modele;
  return { ok: true, modele, id };
}

/** La géométrie de la toiture est encore celle qui a été posée (sinon, modifiée à la main : jamais reconstruite). */
export function toitureIntacte(m: Modele, t: Pick<Toiture, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, t.occurrence) === t.signature;
}

/**
 * Modifie une toiture (type, pente, épaisseur, décalage, côté d'égout) : elle est reconstruite sous le même identifiant,
 * rattachée au même niveau. Passer d'une toiture plate à une toiture en pente demande une pente. Une toiture modifiée à la
 * main n'est jamais reconstruite.
 */
export function modifierToiture(m: Modele, id: Id, changement: Partial<ParametresToiture> & { readonly egout?: number }): ResultatToiture {
  const t = m.annotations?.toitures?.[id];
  if (!t) return { ok: false, erreur: "absente" };
  if (!toitureIntacte(m, t)) return { ok: false, erreur: "construction" };
  const p: ParametresToiture = {
    type: changement.type ?? t.type,
    pente: changement.pente === undefined ? t.pente : changement.pente,
    epaisseur: changement.epaisseur ?? t.epaisseur,
    decalage: changement.decalage ?? t.decalage,
  };
  const idNiveau = m.racine.occurrences[t.occurrence]?.niveau ?? null;
  const niveau = idNiveau ? (m.annotations?.niveaux?.[idNiveau] ?? null) : null;
  const base = niveau ? niveau.altitude : (t.contour[0]?.z ?? 0) - t.decalage;
  const contour = t.contour.map((q) => ({ x: q.x, y: q.y, z: base }));
  const ancienne = m.racine.occurrences[t.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const sans = effacerEntites(m, [t.occurrence]).modele;
  const r = poserToiture(sans, contour, p, niveau, changement.egout ?? t.egout);
  if (!r.ok) return r;
  // Même identifiant ; nom, matière, balise et données du groupe sont repris.
  const nouvelle = r.modele.annotations!.toitures![r.id]!;
  const repris = reprendreAttributs(r.modele, nouvelle.occurrence, ancienne, ancienneDef);
  const signature = signatureGroupe(repris, nouvelle.occurrence) ?? "";
  return {
    ok: true,
    id,
    modele: modifierAnnotations(repris, (a) => {
      delete a.toitures[r.id];
      a.toitures[id] = { ...nouvelle, id, signature };
    }).modele,
  };
}

/** Toitures du modèle dont le groupe existe encore. */
export function toituresDuModele(m: Modele): Toiture[] {
  return Object.values(m.annotations?.toitures ?? {}).filter((t) => m.racine.occurrences[t.occurrence]);
}

/** Toiture dont le groupe est l'occurrence donnée (Info entité), ou `null`. */
export function toitureDeOccurrence(m: Modele, occurrence: Id): Toiture | null {
  return Object.values(m.annotations?.toitures ?? {}).find((t) => t.occurrence === occurrence) ?? null;
}

/** Supprime l'annotation d'une toiture (sa géométrie reste, comme un groupe ordinaire). */
export function oublierToiture(m: Modele, id: Id): Modele {
  if (!m.annotations?.toitures?.[id]) return m;
  return modifierAnnotations(m, (a) => {
    delete a.toitures[id];
  }).modele;
}

/** Toiture reçue (document, delta) : jamais crue sur parole. */
export function estToiture(id: Id, v: unknown): v is Toiture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  const contour = d["contour"];
  const type = d["type"];
  const pente = d["pente"];
  return (
    d["id"] === id &&
    Array.isArray(contour) &&
    contour.length >= 3 &&
    contour.length <= 10000 &&
    contour.every(point) &&
    (TYPES_TOITURE as readonly unknown[]).includes(type) &&
    (type === "plate" ? pente === null : fini(pente) && pente > 0 && pente < 89) &&
    fini(d["epaisseur"]) &&
    d["epaisseur"] > 0 &&
    fini(d["decalage"]) &&
    Number.isInteger(d["egout"]) &&
    (d["egout"] as number) >= 0 &&
    (d["egout"] as number) < contour.length &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string"
  );
}
