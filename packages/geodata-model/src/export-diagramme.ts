/**
 * GDE-L05 · Exports d'un diagramme enregistré : plan composé pur, puis SVG multicouche, PDF et DXF.
 *
 * L'hôte (le serveur) résout les droits, relit les objets et rend son verdict AVANT d'appeler ce module ; il lui
 * transmet des calques déjà autorisés. Le module ne lit rien, n'écrit rien et ne date rien : mêmes entrées, mêmes
 * octets. Le fond cartographique (tuiles) n'est jamais inclus, et le fichier le dit en français et en anglais.
 * Aucune image matricielle n'est produite : un calque matriciel est refusé par l'hôte, jamais capturé.
 */
import { cadreDiagramme, lireModeCadreDiagramme, type CadreDiagramme, type ModeCadreDiagramme } from "./cadre-diagramme.js";
import { validerGeoJSON } from "./geojson.js";
import { RAYON_MOYEN_M, libelleDistance } from "./mesures.js";

export const FORMATS_EXPORT_DIAGRAMME = ["svg", "pdf", "dxf"] as const;
export type FormatExportDiagramme = (typeof FORMATS_EXPORT_DIAGRAMME)[number];
export const FORMAT_SVG_DIAGRAMME = "fadi-diagramme-svg/1" as const;
/** Mention portée par chaque fichier : le fond cartographique n'est pas exporté. */
export const MENTION_FOND = { fr: "Fond non inclus", en: "Basemap not included" } as const;
/** Borne du volume dessiné (coordonnées écrites), au-delà l'export est refusé avec son motif. */
export const POINTS_MAX_EXPORT = 400_000;

export function lireFormatExportDiagramme(v: unknown): FormatExportDiagramme | null {
  return FORMATS_EXPORT_DIAGRAMME.find((f) => f === v) ?? null;
}

export interface GeometrieExport {
  readonly type: string;
  readonly coordinates?: unknown;
  readonly geometries?: readonly GeometrieExport[];
}

export interface EntreeLegendeExport {
  readonly libelle: string;
  readonly couleur: string;
}

/** Calque autorisé par l'hôte : objets déjà filtrés et colorés selon la composition enregistrée. */
export interface CalqueExport {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string;
  readonly opacite: number;
  readonly objets: readonly { readonly code: string; readonly geometrie: GeometrieExport; readonly couleur: string }[];
  readonly legende: readonly EntreeLegendeExport[];
  readonly attribution: string;
  readonly licence: string;
}

export interface TraceZoneExport {
  readonly type: "contour" | "sommets";
  readonly visible: boolean;
  readonly opacite: number;
}

export interface DemandePlanDiagramme {
  readonly diagramme: { readonly id: string; readonly revision: number; readonly nom: string };
  readonly zone: { readonly id: string; readonly revision: number; readonly geometrie: GeometrieExport };
  readonly cadre: ModeCadreDiagramme;
  /** Traces de la zone dans l'ordre du diagramme : la première est dessinée au-dessus. */
  readonly traces: readonly TraceZoneExport[];
  /** Calques dans l'ordre de la composition : le premier est dessous. */
  readonly calques: readonly CalqueExport[];
  readonly decisionExportId: string;
  /** `null` = tout le diagramme ; sinon le seul calque exporté. */
  readonly calqueSeul: string | null;
}

type Point = readonly [number, number];
export type ElementExport =
  | { readonly genre: "surface"; readonly anneaux: readonly (readonly Point[])[]; readonly remplissage: string; readonly trait: string; readonly opaciteRemplissage: number }
  | { readonly genre: "ligne"; readonly points: readonly Point[]; readonly trait: string }
  | { readonly genre: "point"; readonly x: number; readonly y: number; readonly remplissage: string; readonly trait: string; readonly rayon: number };

export interface GroupeExport {
  /** `calque-<coucheId>` ou `zone-<trace>`. */
  readonly id: string;
  readonly coucheId: string | null;
  readonly versionId: string | null;
  readonly titre: string;
  readonly opacite: number;
  readonly elements: readonly ElementExport[];
}

export interface LigneCartouche {
  readonly nature: "echelle" | "legende" | "attribution" | "fond";
  readonly texte: string;
  readonly y: number;
  readonly taille: number;
  /** Pastille de légende devant le texte, sinon `null`. */
  readonly pastille: string | null;
  readonly retrait: number;
}

export interface PlanDiagramme {
  readonly largeur: 220;
  readonly hauteur: number;
  readonly cadre: CadreDiagramme;
  readonly barreMetres: number;
  readonly groupes: readonly GroupeExport[];
  readonly cartouche: readonly LigneCartouche[];
  readonly titre: string;
  readonly metadonnees: Readonly<Record<string, unknown>>;
}

export type ResultatPlanDiagramme =
  | { readonly ok: true; readonly plan: PlanDiagramme }
  | { readonly ok: false; readonly motif: "zone" | "volume" | "calque" | "entree" };

const ID = /^[A-Za-z0-9_.-]{1,64}$/;
const COULEUR = /^#[0-9a-fA-F]{6}$/;
const texteValide = (s: unknown, n: number): s is string =>
  typeof s === "string" && s.trim().length > 0 && s.length <= n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(s);

/** Projection du diagramme (même cadrage que `diagrammeZone`) : Mercator, emprise de la zone dans un carré de 220. */
export function projectionDiagramme(zoneGeometrie: GeometrieExport):
  { readonly projeter: (lon: number, lat: number) => Point; readonly barreMetres: number; readonly empriseVue: readonly [number, number, number, number] } | null {
  const type = zoneGeometrie.type;
  if (type !== "Polygon" && type !== "MultiPolygon") return null;
  const lu = validerGeoJSON({ type: "Feature", properties: {}, geometry: zoneGeometrie });
  if (!lu.ok || !lu.rapport.emprise) return null;
  const [ouest, sud, est, nord] = lu.rapport.emprise;
  if (est - ouest >= 180 || nord >= 85 || sud <= -85 || est <= ouest || nord <= sud) return null;
  const ordonnee = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  const largeur = ((est - ouest) * Math.PI) / 180;
  const hauteur = ordonnee(nord) - ordonnee(sud);
  const facteur = 200 / Math.max(largeur, hauteur);
  const x0 = (220 - largeur * facteur) / 2;
  const y0 = (220 - hauteur * facteur) / 2;
  const latitudeCentrale = Math.atan(Math.sinh((ordonnee(nord) + ordonnee(sud)) / 2));
  // Emprise géographique du carré 220 × 220 entier (le cadre y est inscrit) : bornes de la lecture des objets.
  const lon = (x: number) => ouest + ((x - x0) / facteur) * 180 / Math.PI;
  const lat = (y: number) => (Math.atan(Math.sinh(ordonnee(nord) - (y - y0) / facteur)) * 180) / Math.PI;
  return {
    projeter: (lo, la) => [x0 + ((lo - ouest) * Math.PI) / 180 * facteur, y0 + (ordonnee(nord) - ordonnee(la)) * facteur],
    barreMetres: (50 * RAYON_MOYEN_M * Math.cos(latitudeCentrale)) / facteur,
    empriseVue: [lon(0), lat(220), lon(220), lat(0)],
  };
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

function estPosition(p: unknown): p is [number, number] {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    Math.abs(p[0] as number) <= 180 && Math.abs(p[1] as number) < 85;
}

/** Éléments d'une géométrie GeoJSON projetée ; une géométrie illisible ne produit rien (jamais inventée). */
function elementsDe(g: GeometrieExport, projeter: (lon: number, lat: number) => Point, couleur: string, compte: { n: number }): ElementExport[] {
  const pt = (p: [number, number]): Point => {
    compte.n++;
    const [x, y] = projeter(p[0], p[1]);
    return [r4(x), r4(y)];
  };
  const anneaux = (a: unknown): Point[][] | null =>
    Array.isArray(a) && a.every((r) => Array.isArray(r) && r.length >= 4 && r.every(estPosition))
      ? (a as [number, number][][]).map((r) => r.map(pt))
      : null;
  const ligne = (l: unknown): Point[] | null => (Array.isArray(l) && l.length >= 2 && l.every(estPosition) ? (l as [number, number][]).map(pt) : null);
  const c = g.coordinates;
  switch (g.type) {
    case "Point":
      if (!estPosition(c)) return [];
      { const [x, y] = pt(c); return [{ genre: "point", x, y, remplissage: couleur, trait: "#22383e", rayon: 2.5 }]; }
    case "MultiPoint":
      return Array.isArray(c) ? c.filter(estPosition).map((p) => { const [x, y] = pt(p); return { genre: "point" as const, x, y, remplissage: couleur, trait: "#22383e", rayon: 2.5 }; }) : [];
    case "LineString": { const l = ligne(c); return l ? [{ genre: "ligne", points: l, trait: couleur }] : []; }
    case "MultiLineString":
      return Array.isArray(c) ? c.flatMap((x) => { const l = ligne(x); return l ? [{ genre: "ligne" as const, points: l, trait: couleur }] : []; }) : [];
    case "Polygon": { const a = anneaux(c); return a ? [{ genre: "surface", anneaux: a, remplissage: couleur, trait: couleur, opaciteRemplissage: 0.6 }] : []; }
    case "MultiPolygon":
      return Array.isArray(c) ? c.flatMap((x) => { const a = anneaux(x); return a ? [{ genre: "surface" as const, anneaux: a, remplissage: couleur, trait: couleur, opaciteRemplissage: 0.6 }] : []; }) : [];
    case "GeometryCollection":
      return (g.geometries ?? []).flatMap((x) => elementsDe(x, projeter, couleur, compte));
    default:
      return [];
  }
}

/** Découpe un texte en lignes d'au plus `n` caractères, aux espaces si possible. */
export function couperTexte(s: string, n: number): string[] {
  const mots = s.trim().split(/\s+/);
  const lignes: string[] = [];
  let courante = "";
  for (const mot of mots) {
    for (let morceau = mot; morceau.length > 0;) {
      const libre = courante ? n - courante.length - 1 : n;
      if (morceau.length <= libre) { courante = courante ? courante + " " + morceau : morceau; morceau = ""; }
      else if (courante) { lignes.push(courante); courante = ""; }
      else { lignes.push(morceau.slice(0, n)); morceau = morceau.slice(n); }
    }
  }
  if (courante) lignes.push(courante);
  return lignes;
}

/**
 * Plan composé d'un diagramme : groupes par calque dans l'ordre d'affichage, puis traces de la zone, cadre, nord,
 * échelle locale approximative, légende, attributions et mention du fond. Aucune valeur n'est ajoutée : la légende
 * reprend celle que l'hôte a lue, et une couleur invalide refuse l'entrée.
 */
export function composerPlanDiagramme(d: DemandePlanDiagramme): ResultatPlanDiagramme {
  if (!ID.test(d.diagramme.id) || !ID.test(d.zone.id) || !ID.test(d.decisionExportId) || !Number.isSafeInteger(d.diagramme.revision) ||
    d.diagramme.revision < 1 || !Number.isSafeInteger(d.zone.revision) || d.zone.revision < 1 || !texteValide(d.diagramme.nom, 120) ||
    !lireModeCadreDiagramme(d.cadre)) return { ok: false, motif: "entree" };
  for (const c of d.calques) {
    if (!ID.test(c.coucheId) || !ID.test(c.versionId) || !texteValide(c.titre, 200) || !texteValide(c.attribution, 500) ||
      !texteValide(c.licence, 200) || !(c.opacite >= 0 && c.opacite <= 1) ||
      !c.objets.every((o) => COULEUR.test(o.couleur)) || !c.legende.every((e) => COULEUR.test(e.couleur) && texteValide(e.libelle, 200))) {
      return { ok: false, motif: "entree" };
    }
  }
  const calques = d.calqueSeul === null ? d.calques : d.calques.filter((c) => c.coucheId === d.calqueSeul);
  if (d.calqueSeul !== null && calques.length !== 1) return { ok: false, motif: "calque" };
  const projection = projectionDiagramme(d.zone.geometrie);
  if (!projection) return { ok: false, motif: "zone" };
  const compte = { n: 0 };
  const groupes: GroupeExport[] = calques.map((c) => ({
    id: `calque-${c.coucheId}`, coucheId: c.coucheId, versionId: c.versionId, titre: c.titre, opacite: c.opacite,
    elements: c.objets.flatMap((o) => elementsDe(o.geometrie, projection.projeter, o.couleur, compte)),
  }));
  if (d.calqueSeul === null) {
    const zone = elementsDe(d.zone.geometrie, projection.projeter, "#88cbc0", compte);
    // Ordre du diagramme : la première trace est au-dessus, donc écrite en dernier.
    for (const t of [...d.traces].reverse()) {
      if (!t.visible) continue;
      const elements: ElementExport[] = t.type === "contour"
        ? zone.map((e) => (e.genre === "surface" ? { ...e, trait: "#1a6b70", opaciteRemplissage: 0.52 } : e))
        : zone.flatMap((e) => e.genre === "surface"
          ? e.anneaux.flatMap((a) => a.slice(0, -1).map((p) => ({ genre: "point" as const, x: p[0], y: p[1], remplissage: "#ffe7b6", trait: "#913e13", rayon: 2 })))
          : []);
      groupes.push({ id: `zone-${t.type}`, coucheId: null, versionId: null, titre: t.type === "contour" ? "Contour de la zone" : "Sommets de la zone", opacite: t.opacite, elements });
    }
  }
  if (compte.n > POINTS_MAX_EXPORT) return { ok: false, motif: "volume" };

  // Cartouche sous le plan : échelle et nord, légende, attributions, mention du fond.
  const cartouche: LigneCartouche[] = [];
  let y = 234;
  const ligne = (nature: LigneCartouche["nature"], texte: string, taille: number, pastille: string | null = null, retrait = 0) => {
    for (const t of couperTexte(texte, pastille ? 40 - retrait / 5 : 46 - retrait / 5)) {
      cartouche.push({ nature, texte: t, y, taille, pastille, retrait });
      pastille = null;
      y += taille + 3;
    }
  };
  ligne("echelle", `Nord en haut · échelle locale approximative ≈ ${libelleDistance(projection.barreMetres)}`, 8);
  for (const c of [...calques].reverse()) {
    ligne("legende", c.titre, 8, c.legende.length === 1 ? c.legende[0]!.couleur : null);
    if (c.legende.length > 1) for (const e of c.legende) ligne("legende", e.libelle, 7, e.couleur, 8);
  }
  for (const c of calques) ligne("attribution", `${c.titre} : ${c.attribution} · ${c.licence}`, 7);
  ligne("fond", `${MENTION_FOND.fr} · ${MENTION_FOND.en}`, 7);
  const metadonnees = {
    format: FORMAT_SVG_DIAGRAMME, diagrammeId: d.diagramme.id, revision: d.diagramme.revision, zoneId: d.zone.id,
    zoneRevision: d.zone.revision, cadre: d.cadre, projection: "mercator", crs: "OGC:CRS84", decisionExportId: d.decisionExportId,
    portee: d.calqueSeul === null ? "diagramme" : "calque",
    calques: calques.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId, licence: c.licence, attribution: c.attribution })),
    fond: { inclus: false, mention: MENTION_FOND },
    echelle: { barreUnites: 50, barreMetres: projection.barreMetres, nature: "approximative" },
  };
  return {
    ok: true,
    plan: { largeur: 220, hauteur: Math.ceil(y + 4), cadre: cadreDiagramme(d.cadre), barreMetres: projection.barreMetres, groupes, cartouche, titre: d.diagramme.nom, metadonnees },
  };
}

// --- SVG ----------------------------------------------------------------------------------------------------------------

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const chemin = (pts: readonly Point[], ferme: boolean) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ") + (ferme ? "Z" : "");

function masqueSvg(f: CadreDiagramme): string {
  return f.type === "rectangle" ? `<rect x="${f.x}" y="${f.y}" width="${f.largeur}" height="${f.hauteur}"/>`
    : f.type === "cercle" ? `<circle cx="${f.x}" cy="${f.y}" r="${f.rayon}"/>`
    : `<polygon points="${f.sommets.map(([x, y]) => `${x},${y}`).join(" ")}"/>`;
}

/** SVG multicouche : un groupe par calque (dans l'ordre), légende et attribution à part, provenance en métadonnées. */
export function svgDiagramme(p: PlanDiagramme): string {
  const groupes = p.groupes.map((g) => {
    const corps = g.elements.map((e) =>
      e.genre === "surface" ? `<path d="${e.anneaux.map((a) => chemin(a, true)).join(" ")}" fill="${e.remplissage}" fill-opacity="${e.opaciteRemplissage}" fill-rule="evenodd" stroke="${e.trait}"/>`
        : e.genre === "ligne" ? `<path d="${chemin(e.points, false)}" fill="none" stroke="${e.trait}" stroke-width="1.5"/>`
        : `<circle cx="${e.x}" cy="${e.y}" r="${e.rayon}" fill="${e.remplissage}" stroke="${e.trait}"/>`).join("");
    const attributs = g.coucheId ? ` data-couche="${xml(g.coucheId)}" data-version="${xml(g.versionId ?? "")}"` : "";
    return `<g id="${xml(g.id)}"${attributs} opacity="${g.opacite}"><title>${xml(g.titre)}</title>${corps}</g>`;
  }).join("\n");
  const textes = p.cartouche.map((l) => {
    const x = 10 + l.retrait;
    const pastille = l.pastille ? `<rect x="${x}" y="${l.y - l.taille + 1}" width="${l.taille - 1}" height="${l.taille - 1}" fill="${l.pastille}"/>` : "";
    return `${pastille}<text x="${l.pastille ? x + l.taille + 2 : x}" y="${l.y}" font-size="${l.taille}">${xml(l.texte)}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.largeur} ${p.hauteur}" role="img" aria-labelledby="titre description">
<title id="titre">${xml(p.titre)}</title><desc id="description">Diagramme orienté au nord. Échelle locale approximative. ${MENTION_FOND.fr}. ${MENTION_FOND.en}.</desc>
<metadata>${xml(JSON.stringify(p.metadonnees))}</metadata>
<defs><clipPath id="cadre">${masqueSvg(p.cadre)}</clipPath></defs>
<g id="plan" clip-path="url(#cadre)">
${groupes}
</g>
<g id="legende" fill="#22383e"><path d="M10 220v5h50v-5" stroke="#22383e" fill="none"/><path d="M198 226v-14l-3 5m3-5 3 5" stroke="#22383e" fill="none"/><text x="205" y="226" font-size="10">N</text>${textes}</g>
</svg>`;
}

// --- PDF ----------------------------------------------------------------------------------------------------------------

const PT = 72 / 25.4;
const nb = (v: number) => (Math.round(v * 1000) / 1000).toString();
function rvb(c: string): string {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => nb(x / 255)).join(" ");
}
/** Helvetica WinAnsi : Latin-1 direct, quelques signes typographiques, le reste remplacé par « ? ». */
function winAnsi(s: string): string {
  const speciaux: Record<string, number> = { "’": 0x92, "‘": 0x91, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "…": 0x85, "€": 0x80, "≈": 0x7e };
  let r = "";
  for (const ch of s) {
    const code = speciaux[ch] ?? ch.codePointAt(0)!;
    const c = code > 255 ? 0x3f : code;
    const car = String.fromCharCode(c);
    r += car === "(" || car === ")" || car === "\\" ? "\\" + car : car;
  }
  return r;
}

/** PDF d'une page, en couleurs RVB : le plan (découpé par le cadre) puis le cartouche. Aucune date : octets stables. */
export function pdfDiagramme(p: PlanDiagramme): Uint8Array {
  const echelle = 180 / 220;
  const hauteurMm = Math.max(297, p.hauteur * echelle + 30);
  const X = (x: number) => nb((15 + x * echelle) * PT);
  const Y = (y: number) => nb((hauteurMm - 15 - y * echelle) * PT);
  const alphas = new Map<number, string>();
  const etat = (a: number) => {
    const k = Math.round(a * 1000) / 1000;
    if (!alphas.has(k)) alphas.set(k, `G${alphas.size}`);
    return `/${alphas.get(k)} gs`;
  };
  const l: string[] = ["q"];
  const f = p.cadre;
  if (f.type === "rectangle") l.push(`${X(f.x)} ${Y(f.y + f.hauteur)} ${nb(f.largeur * echelle * PT)} ${nb(f.hauteur * echelle * PT)} re W n`);
  else if (f.type === "cercle") {
    const pts = Array.from({ length: 64 }, (_, i) => [f.x + f.rayon * Math.cos((i * Math.PI) / 32), f.y + f.rayon * Math.sin((i * Math.PI) / 32)] as const);
    l.push(pts.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + " h W n");
  } else l.push(f.sommets.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + " h W n");
  const trace = (pts: readonly Point[], ferme: boolean) => pts.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + (ferme ? " h" : "");
  for (const g of p.groupes) {
    l.push("q", "0.5 w");
    for (const e of g.elements) {
      if (e.genre === "surface") {
        l.push(etat(g.opacite * e.opaciteRemplissage), `${rvb(e.remplissage)} rg`, e.anneaux.map((a) => trace(a, true)).join(" ") + " f*");
        l.push(etat(g.opacite), `${rvb(e.trait)} RG`, e.anneaux.map((a) => trace(a, true)).join(" ") + " S");
      } else if (e.genre === "ligne") {
        l.push(etat(g.opacite), `${rvb(e.trait)} RG`, "1 w", trace(e.points, false) + " S", "0.5 w");
      } else {
        const r = e.rayon;
        const pts = Array.from({ length: 12 }, (_, i) => [e.x + r * Math.cos((i * Math.PI) / 6), e.y + r * Math.sin((i * Math.PI) / 6)] as const);
        l.push(etat(g.opacite), `${rvb(e.remplissage)} rg ${rvb(e.trait)} RG`, trace(pts, true) + " B");
      }
    }
    l.push("Q");
  }
  l.push("Q", etat(1), "0.133 0.22 0.243 RG 0.133 0.22 0.243 rg 0.5 w");
  l.push(`${X(10)} ${Y(220)} m ${X(10)} ${Y(225)} l ${X(60)} ${Y(225)} l ${X(60)} ${Y(220)} l S`);
  l.push(`${X(198)} ${Y(226)} m ${X(198)} ${Y(212)} l ${X(195)} ${Y(217)} m ${X(198)} ${Y(212)} l ${X(201)} ${Y(217)} l S`);
  l.push(`BT /F1 ${nb(10 * echelle * PT)} Tf ${X(205)} ${Y(226)} Td (N) Tj ET`);
  for (const c of p.cartouche) {
    const x = 10 + c.retrait;
    if (c.pastille) l.push(`${rvb(c.pastille)} rg ${X(x)} ${Y(c.y)} ${nb((c.taille - 1) * echelle * PT)} ${nb((c.taille - 1) * echelle * PT)} re f 0.133 0.22 0.243 rg`);
    l.push(`BT /F1 ${nb(c.taille * echelle * PT)} Tf ${X(c.pastille ? x + c.taille + 2 : x)} ${Y(c.y)} Td (${winAnsi(c.texte)}) Tj ET`);
  }
  const flux = l.join("\n");
  const gs = [...alphas].map(([a, nom]) => `/${nom} << /ca ${nb(a)} /CA ${nb(a)} >>`).join(" ");
  const objets = [
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${nb(210 * PT)} ${nb(hauteurMm * PT)}] /Resources << /Font << /F1 5 0 R >> /ExtGState << ${gs} >> >> /Contents 4 0 R >>`,
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`,
    `<< /Title (${winAnsi(p.titre)}) /Subject (${winAnsi(`${MENTION_FOND.fr} - ${MENTION_FOND.en}`)}) /Producer (Fadi - GeoData) >>`,
  ];
  let doc = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const decalages: number[] = [];
  objets.forEach((o, i) => {
    decalages.push(doc.length);
    doc += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = doc.length;
  doc += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}`;
  doc += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const octets = new Uint8Array(doc.length);
  for (let i = 0; i < doc.length; i++) octets[i] = doc.charCodeAt(i) & 0xff;
  return octets;
}

// --- DXF ----------------------------------------------------------------------------------------------------------------

/** Couleurs ACI de base (index → RVB) pour l'approximation des couleurs dans un DXF R12. */
const ACI: readonly (readonly [number, number, number, number])[] = [
  [1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0], [8, 128, 128, 128], [9, 192, 192, 192],
  [30, 255, 127, 0], [140, 0, 127, 255], [94, 0, 127, 0], [12, 165, 0, 0], [42, 165, 124, 0],
];
export function aciProche(c: string): number {
  const v = parseInt(c.slice(1), 16);
  const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  let meilleur = ACI[0]!;
  let d = Infinity;
  for (const a of ACI) {
    const e = (a[1] - r) ** 2 + (a[2] - g) ** 2 + (a[3] - b) ** 2;
    if (e < d) { d = e; meilleur = a; }
  }
  return meilleur[0];
}
/** Nom de calque DXF R12 : lettres, chiffres, « _ » et « - » seulement, en majuscules. */
export const calqueDxf = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_").toUpperCase().slice(0, 31);
/** Calques fixes du DXF, réservés : un calque du diagramme ne les reprend jamais. */
const CALQUES_FIXES = ["CADRE", "LEGENDE", "ATTRIBUTION"] as const;
/**
 * Noms DXF des groupes, uniques (GDE-L05-R3) : deux noms identiques après troncature à 31 caractères (ou un nom fixe)
 * reçoivent `_2`, `_3`… dans l'ordre des groupes, la base étant raccourcie pour tenir dans 31 caractères.
 */
export function nomsCalquesDxf(sources: readonly string[]): string[] {
  const pris = new Set<string>(CALQUES_FIXES);
  return sources.map((source) => {
    const base = calqueDxf(source);
    let nom = base;
    for (let n = 2; pris.has(nom); n++) nom = `${base.slice(0, 31 - `_${n}`.length)}_${n}`;
    pris.add(nom);
    return nom;
  });
}
/** Texte DXF R12 : une seule ligne (sauts de ligne remplacés par une espace), hors ASCII en \U+XXXX. */
const texteDxf = (s: string) => Array.from(s.replace(/\r\n|[\r\n\u2028\u2029]/g, " ")).map((ch) => (ch.codePointAt(0)! < 128 ? ch : `\\U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`)).join("");

/**
 * DXF R12 en mètres (échelle locale approximative du diagramme, y vers le haut) : un calque DXF par calque du
 * diagramme, plus ZONE_*, CADRE, LEGENDE et ATTRIBUTION. Les couleurs sont approchées par l'index ACI le plus proche.
 */
export function dxfDiagramme(p: PlanDiagramme): string {
  const m = p.barreMetres / 50;
  const X = (x: number) => nb(x * m);
  const Y = (y: number) => nb((220 - y) * m);
  const out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), String(v));
  const calques = new Map<string, number>();
  const noms = nomsCalquesDxf(p.groupes.map((gr) => (gr.coucheId ? `CALQUE_${gr.coucheId}` : gr.id.replace("-", "_"))));
  p.groupes.forEach((gr, i) => {
    const premiere = gr.elements[0];
    const couleur = premiere ? (premiere.genre === "ligne" ? premiere.trait : premiere.remplissage) : "#000000";
    calques.set(noms[i]!, aciProche(couleur));
  });
  for (const nom of CALQUES_FIXES) calques.set(nom, 7);
  g(999, `Fadi GeoData ${FORMAT_SVG_DIAGRAMME.replace("svg", "dxf")} - ${MENTION_FOND.fr} - ${MENTION_FOND.en} - unites : metres, echelle locale approximative`);
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, calques.size);
  for (const [nom, c] of calques) { g(0, "LAYER"); g(2, nom); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const polyligne = (calque: string, pts: readonly Point[], ferme: boolean, couleur: string) => {
    g(0, "POLYLINE"); g(8, calque); g(62, aciProche(couleur)); g(66, 1); g(70, ferme ? 1 : 0);
    for (const q of ferme ? pts.slice(0, -1) : pts) { g(0, "VERTEX"); g(8, calque); g(10, X(q[0])); g(20, Y(q[1])); g(30, 0); }
    g(0, "SEQEND"); g(8, calque);
  };
  for (const [i, gr] of p.groupes.entries()) {
    const calque = noms[i]!;
    for (const e of gr.elements) {
      if (e.genre === "surface") for (const a of e.anneaux) polyligne(calque, a, true, e.remplissage);
      else if (e.genre === "ligne") polyligne(calque, e.points, false, e.trait);
      else { g(0, "CIRCLE"); g(8, calque); g(62, aciProche(e.remplissage)); g(10, X(e.x)); g(20, Y(e.y)); g(30, 0); g(40, nb(e.rayon * m)); }
    }
  }
  const f = p.cadre;
  if (f.type === "rectangle") polyligne("CADRE", [[f.x, f.y], [f.x + f.largeur, f.y], [f.x + f.largeur, f.y + f.hauteur], [f.x, f.y + f.hauteur], [f.x, f.y]], true, "#000000");
  else if (f.type === "cercle") { g(0, "CIRCLE"); g(8, "CADRE"); g(10, X(f.x)); g(20, Y(f.y)); g(30, 0); g(40, nb(f.rayon * m)); }
  else polyligne("CADRE", [...f.sommets, f.sommets[0]!], true, "#000000");
  p.cartouche.forEach((c) => {
    g(0, "TEXT"); g(8, c.nature === "attribution" || c.nature === "fond" ? "ATTRIBUTION" : "LEGENDE"); g(10, X(10 + c.retrait)); g(20, Y(c.y)); g(30, 0); g(40, nb(c.taille * m)); g(1, texteDxf(c.texte));
  });
  g(0, "ENDSEC"); g(0, "EOF");
  return out.join("\n") + "\n";
}

export interface FichierExportDiagramme {
  readonly octets: Uint8Array;
  readonly mediaType: string;
  readonly extension: FormatExportDiagramme;
}

/** Octets du fichier demandé, tous dérivés du même plan composé. */
export function encoderExportDiagramme(p: PlanDiagramme, format: FormatExportDiagramme): FichierExportDiagramme {
  if (format === "pdf") return { octets: pdfDiagramme(p), mediaType: "application/pdf", extension: "pdf" };
  if (format === "dxf") return { octets: new TextEncoder().encode(dxfDiagramme(p)), mediaType: "application/dxf", extension: "dxf" };
  return { octets: new TextEncoder().encode(svgDiagramme(p)), mediaType: "image/svg+xml", extension: "svg" };
}
