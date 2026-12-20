/** Métadonnée Fadi hors des XML buildingSMART BCF 2.1. Jamais une preuve de droit. */
export const BCF_PROVENANCE = "fadi/bcf-revisions.json";
export const GUID_BCF = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const GUID_IFC_BCF = /^[0-3][0-9A-Za-z_$]{21}$/;
const LIMITE_COMPOSANTS = 500;
export type BcfPoint = { x: number; y: number; z: number };
export type BcfCamera = { position: BcfPoint; direction: BcfPoint; haut: BcfPoint } &
  ({ type: "perspective"; champ: number } | { type: "orthogonale"; echelle: number });
export interface BcfVueLiee { guid: string; camera: BcfCamera; composants: string[] }
export type BcfRevision = { flux: "planche"; projet: string; planche: string; revision: string } |
  { flux: "studio"; projet: string; etude: string; variante: string; revision: string } |
  { flux: "atelier"; projet: string; revision: number; modele?: string };
export interface BcfProvenance { sujet: string; vue: string; source: BcfRevision; cible?: BcfPoint }

export const blocBcf = (s: string, balise: string) =>
  new RegExp(`<${balise}(?:\\s[^>]*)?>([\\s\\S]*?)</${balise}>`).exec(s)?.[1] ?? null;
export const attributBcf = (s: string, balise: string, attribut: string): string | null => {
  const m = new RegExp(`<${balise}(?=[\\s/>])([^>]*)>`).exec(s);
  return m ? new RegExp(`(?:^|\\s)${attribut}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(m[1]!)?.slice(1).find(x => x !== undefined) ?? null : null;
};
const nombre = (s: string | null) => s !== null && s.trim() !== "" ? Number(s) : NaN;
const norme = (p: BcfPoint) => Math.hypot(p.x, p.y, p.z);
const point = (x: unknown): x is BcfPoint => {
  if (!x || typeof x !== "object") return false;
  const p = x as Partial<BcfPoint>;
  return [p.x, p.y, p.z].every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e6);
};
const lirePoint = (s: string, tag: string) => {
  const b = blocBcf(s, tag) ?? "";
  const p = { x: nombre(blocBcf(b, "X")), y: nombre(blocBcf(b, "Y")), z: nombre(blocBcf(b, "Z")) };
  return point(p) ? p : null;
};
const cle = (sujet: string, vue: string) => `${sujet.toLowerCase()}|${vue.toLowerCase()}`;

export function bcfProvenances(raw: string | undefined): ReadonlyMap<string, BcfProvenance> {
  const out = new Map<string, BcfProvenance>();
  if (!raw || raw.length > 1_000_000) return out;
  try {
    const a = JSON.parse(raw);
    if (a?.version !== 1 || !Array.isArray(a.liens) || a.liens.length > 500) return out;
    for (const l of a.liens) {
      const s = l?.source;
      const id = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x);
      if (typeof l?.sujet !== "string" || !GUID_BCF.test(l.sujet) || typeof l.vue !== "string" || !GUID_BCF.test(l.vue)
        || !s || !id(s.projet) || !(s.flux === "planche"
          ? id(s.planche) && typeof s.revision === "string" && /^[0-9a-f]{16}$/.test(s.revision)
          : s.flux === "studio" ? id(s.etude) && id(s.variante) && id(s.revision)
          : s.flux === "atelier" && Number.isSafeInteger(s.revision) && s.revision >= 0 && (s.modele === undefined || id(s.modele)))
        || (l.cible !== undefined && !point(l.cible))) continue;
      // Sujet et point de vue de même GUID : lien ambigu, refusé.
      if (l.sujet.toLowerCase() === l.vue.toLowerCase()) continue;
      const k = cle(l.sujet, l.vue);
      if (out.has(k)) return new Map();
      out.set(k, { sujet: l.sujet.toLowerCase(), vue: l.vue.toLowerCase(), source: s.flux === "planche"
        ? { flux: s.flux, projet: s.projet, planche: s.planche, revision: s.revision }
        : s.flux === "studio"
        ? { flux: s.flux, projet: s.projet, etude: s.etude, variante: s.variante, revision: s.revision }
        : { flux: s.flux, projet: s.projet, revision: s.revision, ...(s.modele ? { modele: s.modele } : {}) }, ...(l.cible ? { cible: { x: l.cible.x, y: l.cible.y, z: l.cible.z } } : {}) });
    }
  } catch { return new Map(); }
  return out;
}
export const bcfProvenanceDe = (liens: ReadonlyMap<string, BcfProvenance>, sujet: string, vue: string) => liens.get(cle(sujet, vue));
export const bcfEcrireProvenances = (liens: readonly BcfProvenance[]) => JSON.stringify({ version: 1, liens });

/** Seule la vue unique explicitement référencée est qualifiable ; aucun recours à un nom supposé. */
export function bcfLireVue(markup: string, fichier: (nom: string) => string | undefined): BcfVueLiee | null {
  const refs = [...markup.matchAll(/<Viewpoints(?=[\s>])[^>]*>[\s\S]*?<\/Viewpoints>/g)];
  if (refs.length !== 1) return null;
  const r = refs[0]![0], guid = attributBcf(r, "Viewpoints", "Guid"), nom = blocBcf(r, "Viewpoint")?.trim();
  if (!guid || !GUID_BCF.test(guid) || !nom || !/^[A-Za-z0-9_-]+\.bcfv$/.test(nom)) return null;
  const xml = fichier(nom);
  if (!xml || attributBcf(xml, "VisualizationInfo", "Guid")?.toLowerCase() !== guid.toLowerCase()) return null;
  const vue = blocBcf(xml, "VisualizationInfo") ?? "";
  const p = blocBcf(vue, "PerspectiveCamera"), o = blocBcf(vue, "OrthogonalCamera");
  if ((p === null) === (o === null)) return null;
  const cam = (p ?? o)!;
  const position = lirePoint(cam, "CameraViewPoint"), direction = lirePoint(cam, "CameraDirection"), haut = lirePoint(cam, "CameraUpVector");
  const v = nombre(blocBcf(cam, p === null ? "ViewToWorldScale" : "FieldOfView"));
  if (!position || !direction || !haut || norme(direction) < 1e-9 || norme(haut) < 1e-9
    || Math.abs(direction.x * haut.x + direction.y * haut.y + direction.z * haut.z) >= (1 - 1e-9) * norme(direction) * norme(haut)
    || !Number.isFinite(v) || (p === null ? v <= 0 : v < 45 || v > 60)) return null;
  const sel = blocBcf(blocBcf(vue, "Components") ?? "", "Selection") ?? "";
  const composants: string[] = [];
  for (const m of sel.matchAll(/<Component(?=[\s/>])[^>]*>/g)) {
    const id = attributBcf(m[0], "Component", "IfcGuid");
    if (!id || !GUID_IFC_BCF.test(id) || composants.length >= LIMITE_COMPOSANTS) return null;
    composants.push(id);
  }
  return { guid: guid.toLowerCase(), camera: { position, direction, haut, ...(p === null ? { type: "orthogonale", echelle: v } : { type: "perspective", champ: v }) }, composants: [...new Set(composants)] };
}

export function bcfEcrireVue(vue: BcfVueLiee): string {
  const xyz = (tag: string, p: BcfPoint) => `<${tag}><X>${p.x}</X><Y>${p.y}</Y><Z>${p.z}</Z></${tag}>`;
  const c = vue.camera;
  const tag = c.type === "perspective" ? "PerspectiveCamera" : "OrthogonalCamera";
  const taille = c.type === "perspective" ? `<FieldOfView>${c.champ}</FieldOfView>` : `<ViewToWorldScale>${c.echelle}</ViewToWorldScale>`;
  const ids = [...new Set(vue.composants.filter(g => GUID_IFC_BCF.test(g)))].slice(0, LIMITE_COMPOSANTS);
  return `<VisualizationInfo Guid="${vue.guid}">${ids.length ? `<Components><Selection>${ids.map(g => `<Component IfcGuid="${g}"/>`).join("")}</Selection><Visibility DefaultVisibility="true"/></Components>` : ""}<${tag}>${xyz("CameraViewPoint", c.position)}${xyz("CameraDirection", c.direction)}${xyz("CameraUpVector", c.haut)}${taille}</${tag}></VisualizationInfo>`;
}

/** Un GUID ambigu dans l'IFC n'est jamais qualifié ; pas de casse modifiée. */
export function bcfIndexProduits(paires: Iterable<readonly [string, string]>): ReadonlyMap<string, string> {
  const possibles = new Map<string, string | null>();
  for (const [natif, guid] of paires) if (GUID_IFC_BCF.test(guid)) possibles.set(guid, possibles.has(guid) ? null : natif);
  return new Map([...possibles].flatMap(([guid, natif]) => natif === null ? [] : [[guid, natif] as const]));
}
