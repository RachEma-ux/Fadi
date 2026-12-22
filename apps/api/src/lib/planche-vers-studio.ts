/**
 * Import de la Planche dans Studio (lot IP-1b, `planche-studio/1`) : une Planche enregistrée sur le compte devient une
 * liste de commandes Studio existantes, un bilan de ce qui est repris, converti ou absent, et rien d'autre. Les quatre
 * domaines de Studio lisent le même document : une seule conversion les sert tous.
 *
 * L'API est le seul endroit qui connaît les deux modèles : ni Studio ni la Planche n'importe l'autre (tests
 * d'indépendance). Pur : ni base, ni réseau, ni DOM.
 *
 * Règles :
 * - rien n'est inventé : une donnée absente de la Planche reste absente ; une donnée non reprise est **comptée** ;
 * - « repris » se prouve : le volume et l'encombrement de chaque mur, dalle et poteau sont recalculés par Studio et
 *   comparés à ceux de la Planche ; un écart range l'objet dans « converti », avec l'écart mesuré ;
 * - la Planche raccourcit un mur dans ses raccords, Studio non : l'axe envoyé est celui du corps réellement construit ;
 * - une forme sans équivalent devient un maillage exact (surface de subdivision au niveau 0), sans quantités ;
 * - chaque objet de la Planche est compté **une seule fois** : repris, converti ou laissé (`CODES_OBJETS`) ;
 * - rien de ce qui décrit le site ne passe (`sansSite`) : seuls entrent les objets dont **toutes** les données sont
 *   connues et sans position (liste blanche), à toute profondeur de groupe ; terrain, limite, voisinage, gabarit et toute
 *   donnée inconnue restent dans la Planche, comptés ; ni l'Emplacement, ni le point de base, ni les surfaces libres. Un objet redessiné à la main ne porte plus de marque : il est copié, et l'interface le dit avant l'import ;
 * - un dessin posé en coordonnées géographiques est refusé, car ses nombres révèlent sa position.
 */
import {
  applyStudioCommands, newStudioDocument, STUDIO_LIMITS, STUDIO_LIMITES_SCENES, studioMesh3d, surfaceNetteDalle,
  type StudioCommand, type StudioDocument, type StudioPoint,
} from "@parcours/atelier-model";
import {
  CLE_CONTEXTE_SITE, CLE_DONNEES_IFC, CLE_FACES_COUPE, CLE_GRILLE_NIVEAUX_FACES, CLE_PROVENANCE_SOL, CLE_TERRAIN_SITE, maillagesPlanche, mesurerLocal, locauxTries, niveauxTries, omisExport, positionsFace,
  type Contexte, type Id, type MaillagePlanche, type Modele, type Mur, type Occurrence, type Vec3,
} from "@parcours/sandbox-planche-model";

export const CONVERTISSEUR_PLANCHE = "planche-studio/1" as const;
/** Au-delà, le dessin est posé en coordonnées géographiques (borne technique, pas une valeur métier) : import refusé. */
export const COORDONNEE_LOCALE_MAX = 10_000;
/** Écarts admis pour dire « repris » : 0,1 mm d'encombrement et un dix-millième du volume. */
const TOL_LONGUEUR = 1e-4, TOL_VOLUME = 1e-4;

/** Ligne du bilan : code stable (libellé par l'interface), nombre, écart de volume mesuré (m³) et noms des objets s'il y en a. */
export interface LigneBilanPlanche { code: string; nombre: number; ecart?: number; noms?: string[] }
export interface BilanPlanche { repris: LigneBilanPlanche[]; converti: LigneBilanPlanche[]; absent: LigneBilanPlanche[] }
export type RefusPlanche = "vide" | "position" | "limites";
export type ConversionPlanche =
  | { statut: "pret"; commandes: StudioCommand[]; objets: number; bilan: BilanPlanche }
  | { statut: "refuse"; motif: RefusPlanche };

type Triplet = [number, number, number];
interface Maillage { sommets: Vec3[]; faces: Triplet[] }

const net = (v: number): number => { const r = Math.round(v * 1e9) / 1e9; return Object.is(r, -0) ? 0 : r; };
const plan = (p: { x: number; y: number }): StudioPoint => ({ x: net(p.x), y: net(p.y) });

class Compte {
  private readonly lignes = new Map<string, LigneBilanPlanche>();
  ajouter(code: string, nombre = 1, ecart?: number): void {
    if (nombre <= 0) return;
    const l = this.lignes.get(code) ?? { code, nombre: 0 };
    l.nombre += nombre;
    if (ecart !== undefined) l.ecart = (l.ecart ?? 0) + Math.abs(ecart);
    this.lignes.set(code, l);
  }
  nommer(code: string, nom: string): void { this.ajouter(code); const l = this.lignes.get(code)!; if (nom) l.noms = [...(l.noms ?? []), nom]; }
  liste(): LigneBilanPlanche[] { return [...this.lignes.values()]; }
}

/** Sommets confondus au micromètre réunis, triangles dégénérés retirés. */
function souder(g: MaillagePlanche): Maillage {
  const index = new Map<string, number>(), sommets: Vec3[] = [], renvoi: number[] = [];
  for (let i = 0; i < g.positions.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => net(Math.round(g.positions[i + k]! * 1e6) / 1e6)) as Triplet;
    const cle = `${x},${y},${z}`;
    let n = index.get(cle);
    if (n === undefined) { n = sommets.length; index.set(cle, n); sommets.push({ x, y, z }); }
    renvoi.push(n);
  }
  const faces: Triplet[] = [];
  for (let i = 0; i < g.triangles.length; i += 3) {
    const t = [0, 1, 2].map((k) => renvoi[g.triangles[i + k]!]!) as Triplet;
    if (new Set(t).size === 3) faces.push(t);
  }
  return { sommets, faces };
}

/**
 * Studio exige une variété orientée. Deux faces ne partagent leurs sommets que par une arête parcourue exactement une
 * fois dans chaque sens ; partout ailleurs (parois de deux vides qui se touchent) les sommets sont dédoublés sur place.
 * La forme ne bouge pas.
 */
function recoudre({ sommets, faces }: Maillage): Maillage {
  const aretes = new Map<string, number[]>();
  faces.forEach((t, q) => { for (let k = 0; k < 3; k++) { const c = `${t[k]}>${t[(k + 1) % 3]}`; const l = aretes.get(c); if (l) l.push(q * 3 + k); else aretes.set(c, [q * 3 + k]); } });
  const parent = Array.from({ length: faces.length * 3 }, (_, i) => i);
  const racine = (x: number): number => { let r = x; while (parent[r] !== r) r = parent[r]!; while (parent[x] !== r) { const s = parent[x]!; parent[x] = r; x = s; } return r; };
  const suivant = (c: number) => c - (c % 3) + ((c % 3) + 1) % 3;
  for (const [cle, l] of aretes) {
    const [a, b] = cle.split(">");
    const inverse = aretes.get(`${b}>${a}`);
    if (l.length !== 1 || inverse?.length !== 1) continue;
    parent[racine(l[0]!)] = racine(suivant(inverse[0]!));
    parent[racine(suivant(l[0]!))] = racine(inverse[0]!);
  }
  const rang = new Map<number, number>(), sortie: Vec3[] = [];
  const nouvelles = faces.map((t, q) => t.map((v, k) => {
    const r = racine(q * 3 + k);
    let n = rang.get(r);
    if (n === undefined) { n = sortie.length; rang.set(r, n); sortie.push(sommets[v]!); }
    return n;
  }) as Triplet);
  return { sommets: sortie, faces: nouvelles };
}

interface Mesure { volume: number; min: Triplet; max: Triplet }
/** Volume signé (autour du premier sommet, sans perte de précision loin de l'origine) et encombrement. */
function mesurer(sommets: readonly Vec3[], faces: readonly (readonly number[])[]): Mesure {
  const min: Triplet = [Infinity, Infinity, Infinity], max: Triplet = [-Infinity, -Infinity, -Infinity];
  const o = sommets[0] ?? { x: 0, y: 0, z: 0 };
  let volume = 0;
  for (const f of faces) {
    const [a, b, c] = f.map((i) => { const p = sommets[i]!; return [p.x - o.x, p.y - o.y, p.z - o.z] as Triplet; }) as [Triplet, Triplet, Triplet];
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (const i of f) { const p = sommets[i]!; [p.x, p.y, p.z].forEach((v, k) => { min[k] = Math.min(min[k]!, v); max[k] = Math.max(max[k]!, v); }); }
  }
  return { volume, min, max };
}
const memeVolume = (a: Mesure, b: Mesure): boolean => Math.abs(a.volume - b.volume) <= Math.max(1e-6, Math.abs(a.volume) * TOL_VOLUME);
const identiques = (a: Mesure, b: Mesure): boolean =>
  memeVolume(a, b) && a.min.every((v, k) => Math.abs(v - b.min[k]!) <= TOL_LONGUEUR) && a.max.every((v, k) => Math.abs(v - b.max[k]!) <= TOL_LONGUEUR);

const aire = (r: readonly Vec3[]): number => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

/** Matières effectives des faces visibles d'un objet (recto, sinon celle héritée), avec leur aire dans la définition. */
function matieresDe(m: Modele, c: Contexte, herite: Id | undefined, aires: Map<Id | undefined, number>, profondeur = 0): void {
  if (profondeur > 32) return;
  for (const o of Object.values(c.occurrences)) {
    const d = m.definitions[o.definition];
    if (d && !o.masquee) matieresDe(m, d.contenu, o.materiau ?? herite, aires, profondeur + 1);
  }
  for (const f of Object.values(c.faces)) {
    if (f.masquee) continue;
    const { exterieur } = positionsFace(c, f);
    let x = 0, y = 0, z = 0;
    exterieur.forEach((a, i) => { const b = exterieur[(i + 1) % exterieur.length]!; x += (a.y - b.y) * (a.z + b.z); y += (a.z - b.z) * (a.x + b.x); z += (a.x - b.x) * (a.y + b.y); });
    const id = f.materiauRecto ?? herite;
    aires.set(id, (aires.get(id) ?? 0) + Math.hypot(x, y, z) / 2);
  }
}

/**
 * Axe du corps construit : celui du mur, ramené aux deux bouts réels du volume (raccords de la Planche). Un bout coupé
 * en biais dans un angle finit à mi-chemin de ses deux faces : l'axe s'y arrête, le volume est le même (`biais`).
 */
function axeDuCorps(w: Mur, corps: Maillage): { axe: Vec3[]; decalage: number; biais: boolean } {
  const [a, b] = w.axe;
  if (w.axe.length !== 2 || w.ferme || !a || !b) return { axe: [...w.axe], decalage: 0, biais: false };
  const l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  const points = corps.sommets.map((p) => ({ t: (p.x - a.x) * ux + (p.y - a.y) * uy, n: (p.y - a.y) * ux - (p.x - a.x) * uy }));
  const n0 = Math.min(...points.map((p) => p.n)), n1 = Math.max(...points.map((p) => p.n));
  const face = (n: number) => { const t = points.filter((p) => Math.abs(p.n - n) < 1e-5).map((p) => p.t); return [Math.min(...t), Math.max(...t)] as const; };
  const [d0, d1] = face(n0), [g0, g1] = face(n1), t0 = (d0 + g0) / 2, t1 = (d1 + g1) / 2;
  if (!(t1 - t0 > 1e-6)) return { axe: [a, b], decalage: 0, biais: false };
  return { biais: Math.abs(d0 - g0) > TOL_LONGUEUR || Math.abs(d1 - g1) > TOL_LONGUEUR, axe: [{ x: a.x + ux * t0, y: a.y + uy * t0, z: a.z }, { x: a.x + ux * t1, y: a.y + uy * t1, z: a.z }], decalage: t0 };
}

/** Prisme droit à base rectangulaire horizontale : la section et la hauteur d'un poteau, sinon null. */
function sectionPoteau({ sommets }: Maillage): { position: StudioPoint; rotation: number; width: number; depth: number; height: number; base: number } | null {
  if (sommets.length !== 8) return null;
  const z0 = Math.min(...sommets.map((s) => s.z)), z1 = Math.max(...sommets.map((s) => s.z));
  const bas = sommets.filter((s) => Math.abs(s.z - z0) < 1e-6), haut = sommets.filter((s) => Math.abs(s.z - z1) < 1e-6);
  if (bas.length !== 4 || haut.length !== 4 || !bas.every((p) => haut.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2e-6))) return null;
  const c = { x: bas.reduce((s, p) => s + p.x, 0) / 4, y: bas.reduce((s, p) => s + p.y, 0) / 4 };
  bas.sort((p, q) => Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(q.y - c.y, q.x - c.x));
  const [p, q, r] = bas as [Vec3, Vec3, Vec3];
  const ux = q.x - p.x, uy = q.y - p.y, vx = r.x - q.x, vy = r.y - q.y, width = Math.hypot(ux, uy), depth = Math.hypot(vx, vy);
  if (Math.abs(ux * vx + uy * vy) > 1e-5 * width * depth) return null;
  let rotation = Math.atan2(uy, ux);
  if (rotation < 0) rotation += 2 * Math.PI;
  return { position: plan(c), rotation: net(rotation % (2 * Math.PI)), width: net(width), depth: net(depth), height: net(z1 - z0), base: net(z0) };
}

/** Marques des objets qui décrivent le site, son voisinage ou la parcelle : comptés sous ce nom. */
const MARQUES_SITE: ReadonlySet<string> = new Set([CLE_TERRAIN_SITE, CLE_CONTEXTE_SITE, "limite-cadastrale", CLE_PROVENANCE_SOL, "site", "contexte-analyses", "gabarits-servitudes"]);
/**
 * **Liste blanche** des données attachées à un objet qui passe : les seules connues pour ne rien dire de la position.
 * Une donnée absente de cette liste, même future, laisse l'objet dans la Planche (`objets-inconnus`).
 * La donnée `ifc` ne suffit pas : la classe et les contenants lus dans le fichier décident (`motifIfc`, `objets-ifc`).
 */
const DONNEES_ADMISES: ReadonlySet<string> = new Set([
  CLE_DONNEES_IFC, CLE_GRILLE_NIVEAUX_FACES, CLE_FACES_COUPE,
  "bois", "bois-percages", "controles", "coordination-structure", "escaliers", "fabrication", "parois", "plans", "surfaces-programme", "surfaces-reglementaires", "toitures", "trame-axes",
]);
/** Champs connus d'un objet et de sa définition : un champ ajouté au modèle de la Planche se décide ici (typage exhaustif). */
const CHAMPS_OBJET: Record<keyof Occurrence, true> = {
  id: true, definition: true, transformation: true, materiau: true, balise: true, nom: true, donnees: true, masquee: true, verrouille: true, repere: true, niveau: true,
  statut: true, horsAccrochage: true, ifc: true, ouverture: true, copieDe: true,
};
const CHAMPS_DEFINITION: Record<keyof Modele["definitions"][Id], true> = {
  id: true, nom: true, genre: true, contenu: true, description: true, provenanceMetre: true, donnees: true, collerA: true, decouperOuverture: true, faceCamera: true, piece: true,
  dynamique: true, composantAgence: true, volumeCompose: true, classeIfc: true, proprietesIfc: true, panneau: true, classifications: true, calepinage: true,
};
/** Objets du site désignés depuis les données du projet de l'extension, sans marque sur l'objet. */
const OBJETS_DESIGNES: Readonly<Record<string, readonly string[]>> = { "contexte-analyses": ["contexte.objet"], "gabarits-servitudes": ["gabarit.objet", "servitudes.zones"] };
/** Classes IFC du terrain, du sous-sol, des abords et des ouvrages linéaires (comparées en capitales). */
const CLASSE_SITE = /^IFC(SITE|GEO|BOREHOLE|EARTHWORKS|REINFORCEDSOIL|ALIGNMENT|LINEAR|REFERENT|ROAD|RAILWAY|BRIDGE|MARINE|FACILITY|PAVEMENT|COURSE|KERB|TRACK)/;
/**
 * **Liste blanche** des classes d'un objet venu d'un fichier IFC. `IfcBuildingElementProxy` et `IfcCivilElement` n'y
 * sont pas : bien des logiciels y rangent le terrain ; `IfcBuilding` et `IfcSpace` ne sont pas des ouvrages.
 */
const CLASSES_IMPORTEES: ReadonlySet<string> = new Set([
  "WALL", "WALLSTANDARDCASE", "WALLELEMENTEDCASE", "SLAB", "SLABSTANDARDCASE", "SLABELEMENTEDCASE", "ROOF", "BEAM", "BEAMSTANDARDCASE", "COLUMN", "COLUMNSTANDARDCASE", "DOOR", "DOORSTANDARDCASE",
  "WINDOW", "WINDOWSTANDARDCASE", "STAIR", "STAIRFLIGHT", "RAMP", "RAMPFLIGHT", "RAILING", "COVERING", "CURTAINWALL", "PLATE", "PLATESTANDARDCASE", "MEMBER", "MEMBERSTANDARDCASE", "FOOTING", "PILE",
  "CHIMNEY", "SHADINGDEVICE", "BUILDINGELEMENTPART", "ELEMENTASSEMBLY", "FURNISHINGELEMENT", "FURNITURE", "SYSTEMFURNITUREELEMENT", "TRANSPORTELEMENT", "DISTRIBUTIONELEMENT", "FLOWTERMINAL", "FLOWSEGMENT", "FLOWFITTING",
].map((c) => `IFC${c}`));

type Motif = "site" | "ifc" | "ancien" | "inconnu" | null;
/** Numéro de création d'un objet (« o350 » : 350) ; illisible : NaN. */
const numeroId = (id: string): number => Number(/^[a-z]+(\d+)$/.exec(id)?.[1] ?? NaN);
const objetDe = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** L'objet (ou sa définition) garde une trace d'un fichier IFC. */
const vientDIfc = (o: Occurrence | null, d: Modele["definitions"][Id] | undefined): boolean => !!o?.ifc || !!o?.donnees?.[CLE_DONNEES_IFC] || !!d?.donnees?.[CLE_DONNEES_IFC];

/**
 * Classe et origine d'un objet, jamais son nom : du site dès qu'une de ses classes ou un de ses contenants l'est, même
 * reclassé à la main ; venu d'un fichier IFC, il ne passe que si sa classe et tous ses contenants sont connus et mènent à
 * un bâtiment. Sans origine enregistrée (import antérieur), rien ne le prouve : il reste dans la Planche.
 */
function motifIfc(o: Occurrence, d: Modele["definitions"][Id] | undefined): Motif {
  const lues = [o.ifc, d?.donnees?.[CLE_DONNEES_IFC], objetDe(d?.donnees?.[CLE_DONNEES_IFC])["origine"]].map(objetDe);
  const importees = lues.flatMap((x) => (typeof x["classe"] === "string" ? [x["classe"].toUpperCase()] : []));
  const origine = lues[2]!, parents = Array.isArray(origine["parents"]) ? origine["parents"].map((p) => String(p).toUpperCase()) : [];
  const choisie = objetDe(d?.classeIfc)["classe"];
  if ([...importees, ...parents, ...(typeof choisie === "string" ? [choisie.toUpperCase()] : [])].some((c) => CLASSE_SITE.test(c))) return "site";
  if (!vientDIfc(o, d)) return null;
  if (!Array.isArray(origine["parents"])) return "ancien";
  return origine["batiment"] === true && importees.length > 0
    && importees.every((c) => CLASSES_IMPORTEES.has(c)) && parents.every((c) => c === "IFCSPACE" || CLASSES_IMPORTEES.has(c)) ? null : "ifc";
}

const textesDe = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textesDe) : []);

/**
 * La Planche réduite aux objets dont toutes les données sont connues et sans position, à toute profondeur ; les objets
 * du site et ceux à donnée inconnue sont comptés à part ; un groupe qui n'avait rien d'autre disparaît.
 */
export function sansSite(m: Modele): { modele: Modele; site: number; ifc: number; anciens: number; inconnus: number } {
  const projet = m.annotations?.reglages?.donneesExtensions ?? {};
  const designes = new Set(Object.entries(OBJETS_DESIGNES).flatMap(([ext, cles]) => cles.flatMap((c) => textesDe(projet[ext]?.[c]))));
  const natifs = new Set(Object.values(m.annotations ?? {}).flatMap((f) => Object.values(objetDe(f)).flatMap((x) => { const o = objetDe(x)["occurrence"]; return typeof o === "string" ? [o] : []; })));
  const traits = (d: Modele["definitions"][Id] | undefined) => !!d && Object.keys(d.contenu.faces).length + Object.keys(d.contenu.aretes).length > 0;
  const portent = new Map<Id, boolean>();
  /** Groupe qui contient, à toute profondeur, un objet venu d'un fichier IFC. */
  const contientIfc = (id: Id): boolean => {
    const deja = portent.get(id);
    if (deja !== undefined) return deja;
    portent.set(id, false);
    const r = Object.values(m.definitions[id]?.contenu.occurrences ?? {}).some((o) => vientDIfc(o, m.definitions[o.definition]) || contientIfc(o.definition));
    portent.set(id, r);
    return r;
  };
  // Groupes de rangement d'un import et tout ce qu'ils posent : une forme sans trace y vient d'un objet éclaté.
  const rangement = new Set<Id>(), suivre = (id: Id): void => {
    if (rangement.has(id)) return;
    rangement.add(id);
    for (const o of Object.values(m.definitions[id]?.contenu.occurrences ?? {})) if (!vientDIfc(o, m.definitions[o.definition])) suivre(o.definition);
  };
  for (const [id, d] of Object.entries(m.definitions)) if (!vientDIfc(null, d) && contientIfc(id)) suivre(id);
  // Un import IFC antérieur a pu poser des objets sans aucune trace (GlobalId illisible) : tout objet sans trace créé avant
  // la fin de cet import est tenu pour inconnu ; un ouvrage de la Planche ou un objet dessiné ensuite ne l'est pas.
  const finAncien = Math.max(-1, ...Object.values(m.annotations?.correspondances ?? {}).filter((c) => c.format === "ifc" && !c.origines).map((c) => { const n = numeroId(c.id); return Number.isNaN(n) ? Infinity : n; }));
  const motifDe = (o: Occurrence): Motif => {
    const d = m.definitions[o.definition], cles = [...Object.keys(o.donnees ?? {}), ...Object.keys(d?.donnees ?? {})];
    if (designes.has(o.id) || cles.some((k) => MARQUES_SITE.has(k))) return "site";
    const ifc = motifIfc(o, d);
    if (ifc) return ifc;
    if (!vientDIfc(o, d) && !natifs.has(o.id) && traits(d)) {
      if (rangement.has(o.definition)) return "ifc";
      if (finAncien >= 0 && !(numeroId(o.id) > finAncien)) return "ancien";
    }
    const connus = cles.every((k) => DONNEES_ADMISES.has(k)) && Object.keys(o).every((k) => Object.hasOwn(CHAMPS_OBJET, k)) && Object.keys(d ?? {}).every((k) => Object.hasOwn(CHAMPS_DEFINITION, k));
    return connus ? null : "inconnu";
  };
  const n = { site: 0, ifc: 0, ancien: 0, inconnu: 0 };
  const vides = new Set<Id>();
  const purger = (c: Contexte): Contexte => {
    const gardees = Object.entries(c.occurrences).filter(([, o]) => { const x = motifDe(o); if (x) n[x]++; return x === null && !vides.has(o.definition); });
    return gardees.length === Object.keys(c.occurrences).length ? c : { ...c, occurrences: Object.fromEntries(gardees) };
  };
  // Le contenu d'abord : une définition vidée de tout retire aussi les objets qui la posent.
  const definitions: Record<Id, Modele["definitions"][Id]> = {}, vues = new Set<Id>();
  const visiter = (id: Id): void => {
    const d = m.definitions[id];
    if (!d || vues.has(id)) return;
    vues.add(id);
    for (const o of Object.values(d.contenu.occurrences)) if (!motifDe(o)) visiter(o.definition);
    const contenu = purger(d.contenu);
    definitions[id] = contenu === d.contenu ? d : { ...d, contenu };
    if (contenu !== d.contenu && ![contenu.occurrences, contenu.faces, contenu.aretes].some((x) => Object.keys(x).length)) vides.add(id);
  };
  for (const o of Object.values(m.racine.occurrences)) if (!motifDe(o)) visiter(o.definition);
  const racine = purger(m.racine);
  // Une définition que plus rien ne pose (celle du terrain) sort aussi : ses traits seraient comptés.
  return { modele: n.site || n.ifc || n.ancien || n.inconnu ? { ...m, racine, definitions } : m, site: n.site, ifc: n.ifc, anciens: n.ancien, inconnus: n.inconnu };
}

/** Codes du bilan qui comptent des **objets** de la Planche ; chaque objet visible de la racine relève d'un seul. */
export const CODES_OBJETS = {
  repris: ["murs", "dalles", "poteaux"],
  converti: ["angles-murs", "murs-ecart", "dalles-ecart", "poteaux-ecart", "formes-escaliers", "formes-toitures", "formes-lineaires", "formes-plaques", "formes-revetements", "formes-dalles", "formes-autres"],
  absent: ["formes-refusees", "objets-traits", "objets-masques", "objets-site", "objets-ifc", "objets-ifc-anciens", "objets-inconnus"],
} as const;

const FAMILLES_LUES = new Set(["materiaux", "scenes", "reglages", "niveaux", "locaux", "murs", "dalles", "guides", "cotes", "textes"]);
const nombreDe = (v: unknown): number => (v === null || v === undefined ? 0 : Array.isArray(v) ? v.length : typeof v === "object" ? Object.keys(v).length : 1);
/** Familles qui portent une position ou le contexte du site : nommées ensemble, jamais détaillées. */
const FAMILLES_UNIQUES = new Set(["repere", "enveloppe", "planDeVol", "parcoursVisite", "presentation", "exigencesBim", "zonesThermiques", "classementMetre", "schemasParametriques"]);

/**
 * Conversion d'une Planche lue (`lireModelePlanche`). `marque` : fin des identifiants Studio, tirée de l'identifiant de
 * la Planche (leur début, seul montré par les panneaux de Studio, distingue les ouvrages) ; deux conversions de la même Planche rendent les mêmes identifiants (mise à jour, lot IP-2).
 */
export function convertirPlanche(lue: Modele, marque: string): ConversionPlanche {
  const { modele: m, site, ifc, anciens, inconnus } = sansSite(lue);
  const an = m.annotations;
  const maillages = maillagesPlanche(m);
  const objetsMailles = maillages.filter((g) => g.id !== "racine" && g.triangles.length);
  if (!objetsMailles.length && !nombreDe(an?.locaux) && !nombreDe(an?.scenes)) return { statut: "refuse", motif: "vide" };
  const loin = (x: number, y: number) => Math.abs(x) > COORDONNEE_LOCALE_MAX || Math.abs(y) > COORDONNEE_LOCALE_MAX;
  if (maillages.some((g) => g.positions.some((_, i) => i % 3 === 0 && loin(g.positions[i]!, g.positions[i + 1]!)))
    || Object.values(an?.scenes ?? {}).some((s) => loin(s.position.x, s.position.y) || loin(s.cible.x, s.cible.y))) return { statut: "refuse", motif: "position" };

  const repris = new Compte(), converti = new Compte(), absent = new Compte();
  const id = (x: string) => `${x}-${marque}`;
  const commandes: StudioCommand[] = [];
  const calques: StudioCommand[] = [], niveaux: StudioCommand[] = [];
  const calqueNiveau = (n: Id) => id(`calque-${n}`), calqueLocaux = (n: Id | null) => id(`locaux-${n ?? "sans-niveau"}`);
  const connus = new Set<Id>();
  for (const n of niveauxTries(m)) {
    connus.add(n.id);
    niveaux.push({ toolId: "studio.niveau.definir", params: { id: id(n.id), nom: n.nom, cote: net(n.altitude) } });
    calques.push({ toolId: "studio.calque.creer", params: { id: calqueNiveau(n.id), name: n.nom.slice(0, STUDIO_LIMITS.layerName), visible: true, locked: false } });
    repris.ajouter("niveaux");
  }
  const lieu = (o: Occurrence | undefined) => (o?.niveau && connus.has(o.niveau) ? { layerId: calqueNiveau(o.niveau), niveauId: id(o.niveau) } : {});
  const calqueDe = (o: Occurrence | undefined) => (o?.niveau && connus.has(o.niveau) ? { layerId: calqueNiveau(o.niveau) } : {});
  const vierge = newStudioDocument("conversion"), socle = niveaux.length ? applyStudioCommands(vierge, [...niveaux, ...calques]) : vierge;
  /** Commandes acceptées par le modèle Studio, et le document qui les porte ; null : refusées, rien n'est ajouté. */
  const essayer = (l: StudioCommand[]): StudioDocument | null => { try { return applyStudioCommands(socle, l); } catch { return null; } };
  const mesureStudio = (doc: StudioDocument, cible: string): Mesure | null => {
    const g = (studioMesh3d(doc).architecture ?? []).find((x) => x.id === cible);
    return g ? mesurer(g.vertices, g.triangles) : null;
  };

  const occurrences = m.racine.occurrences;
  const parOccurrence = new Map(objetsMailles.map((g) => [g.id as Id, g]));
  const poses = new Map<Id, string>();
  /** Objet typé : retenu s'il est accepté ; « repris » si Studio le reconstruit à l'identique, sinon « converti ». */
  const typer = (occ: Id, cible: string, l: StudioCommand[], code: string, o: { biais?: boolean; reference?: Mesure } = {}): boolean => {
    const g = parOccurrence.get(occ), doc = g ? essayer(l) : null, s = doc ? mesureStudio(doc, cible) : null;
    if (!g || !s) return false;
    const corps = souder(g), p = o.reference ?? mesurer(corps.sommets, corps.faces);
    commandes.push(...l);
    poses.set(occ, cible);
    if (o.biais && memeVolume(p, s)) converti.ajouter("angles-murs");
    else if (identiques(p, s)) repris.ajouter(code);
    else converti.ajouter(`${code}-ecart`, 1, s.volume - p.volume);
    return true;
  };

  const JUSTIFICATION = { axe: "center", interieur: "right", exterieur: "left" } as const;
  for (const w of Object.values(an?.murs ?? {})) {
    const g = parOccurrence.get(w.occurrence);
    if (!g || !w.axe.length) continue;
    const { axe, decalage, biais } = axeDuCorps(w, souder(g)), o = occurrences[w.occurrence], cible = id(w.id), baies = w.baies ?? [];
    const points = axe.map(plan);
    if (w.ferme && points.length > 2) points.push({ ...points[0]! });
    const pose = typer(w.occurrence, cible, [
      { toolId: "studio.architecture.mur", params: { id: cible, type: "wall", ...lieu(o), axis: points, thickness: w.epaisseur, height: w.hauteur, base: net(w.axe[0]!.z), justification: JUSTIFICATION[w.reference] } },
      ...baies.map((b): StudioCommand => ({ toolId: "studio.architecture.ouverture", params: { id: id(`${w.id}-${b.id}`), type: "opening", hostId: cible, position: net(b.distance - decalage), width: b.largeur, height: b.hauteur, sill: b.allege, ...(b.genre === "porte" || b.genre === "fenetre" ? { kind: b.genre } : { kind: "baie" as const }) } })),
    ], "murs", { biais });
    for (const b of baies) {
      if (pose) repris.ajouter(b.genre === "porte" ? "portes" : b.genre === "fenetre" ? "fenetres" : "baies"); else absent.ajouter("baies-mur-forme");
      absent.ajouter("sens-ouverture");
    }
    if (w.couches?.length) absent.ajouter("couches-mur");
  }
  // Vides qui se touchent : réunis quand la surface nette reste un contour simple ; sinon la dalle passe en forme.
  const dallesEnForme = new Set<Id>();
  for (const d of Object.values(an?.dalles ?? {})) {
    const nette = surfaceNetteDalle(d.contour.map(plan), d.tremies.map((t) => t.map(plan)));
    if (nette.motif) { dallesEnForme.add(d.occurrence); continue; }
    const [contour, ...vides] = nette.reunis ? nette.anneaux : [d.contour.map(plan), ...d.tremies.map((t) => t.map(plan))];
    const cible = id(d.id), haut = d.contour[0]?.z ?? 0, base = net(haut - d.epaisseur);
    // Référence déclarée (contour, vides, épaisseur) : elle ne dépend pas de la triangulation du dessin.
    const xs = d.contour.map((p) => p.x), ys = d.contour.map((p) => p.y);
    const reference: Mesure = { volume: (aire(d.contour) - d.tremies.reduce((t, v) => t + aire(v), 0)) * d.epaisseur, min: [Math.min(...xs), Math.min(...ys), haut - d.epaisseur], max: [Math.max(...xs), Math.max(...ys), haut] };
    typer(d.occurrence, cible, [{ toolId: "studio.structure.element", params: { id: cible, type: "slab", ...lieu(occurrences[d.occurrence]), contour: contour!, ...(vides.length ? { holes: vides } : {}), thickness: d.epaisseur, base } }], "dalles", { reference });
  }

  const escaliers = new Set([...Object.values(an?.escaliers ?? {}), ...Object.values(an?.escaliersV2 ?? {})].map((e) => (e as { occurrence?: Id }).occurrence));
  const toitures = new Set(Object.values(an?.toitures ?? {}).map((t) => (t as { occurrence?: Id }).occurrence));
  const NATURES: Readonly<Record<string, string>> = { IfcMember: "formes-lineaires", IfcPlate: "formes-plaques", IfcCovering: "formes-revetements" };
  for (const g of objetsMailles) {
    const occ = g.id as Id, o = occurrences[occ];
    if (poses.has(occ) || !o) continue;
    const classe = (m.definitions[o.definition]?.classeIfc as { classe?: string } | undefined)?.classe, cible = id(occ), corps = souder(g);
    if (classe === "IfcColumn") {
      const s = sectionPoteau(corps);
      if (s && typer(occ, cible, [{ toolId: "studio.structure.element", params: { id: cible, type: "column", ...lieu(o), ...s } }], "poteaux")) continue;
    }
    const forme = recoudre(corps);
    const c: StudioCommand = { toolId: "studio.subdivision.creer", params: { id: cible, type: "surface-subdivision", ...calqueDe(o), sommets: forme.sommets, faces: forme.faces, niveau: 0 } };
    if (!essayer([c])) { absent.nommer("formes-refusees", (o.nom ?? m.definitions[o.definition]?.nom ?? "").trim()); continue; }
    commandes.push(c);
    poses.set(occ, cible);
    converti.ajouter(dallesEnForme.has(occ) ? "formes-dalles" : escaliers.has(occ) || /^escalier\b/i.test(g.nom) ? "formes-escaliers" : toitures.has(occ) ? "formes-toitures" : (classe && NATURES[classe]) || "formes-autres");
  }
  absent.ajouter("objets-masques", Object.values(occurrences).filter((o) => o.masquee).length);
  absent.ajouter("objets-traits", Object.values(occurrences).filter((o) => !o.masquee && !parOccurrence.has(o.id)).length);
  absent.ajouter("objets-site", site);
  absent.ajouter("objets-ifc", ifc);
  absent.ajouter("objets-ifc-anciens", anciens);
  absent.ajouter("objets-inconnus", inconnus);

  // Identifiant tiré de l'objet Studio, pas de l'occurrence : poser une baie dans un mur renouvelle son occurrence.
  // Couleurs : la matière de l'objet, sinon celle qui couvre la plus grande aire. Seule la couleur passe.
  let apparences = 0;
  const matieresPosees = new Set<Id>();
  const typees = new Set(commandes.flatMap((c) => (c.toolId === "studio.subdivision.creer" ? [] : [(c.params as { id: string }).id])));
  const couleursDeFormes = couleurDeFormeAdmise();
  for (const [occ, cible] of poses) {
    const o = occurrences[occ]!, d = m.definitions[o.definition], aires = new Map<Id | undefined, number>();
    if (d) matieresDe(m, d.contenu, o.materiau, aires);
    const [principale] = [...aires].sort((a, b) => b[1] - a[1])[0] ?? [o.materiau];
    if (aires.size > 1) converti.ajouter("couleurs-principales");
    const mat = principale ? an?.materiaux[principale] : undefined;
    if (!mat) continue;
    if (!/^#[0-9a-f]{6}$/i.test(mat.couleur) || apparences >= STUDIO_LIMITES_SCENES.apparences || (!typees.has(cible) && !couleursDeFormes)) { absent.ajouter("couleurs-refusees"); continue; }
    const translucide = mat.opacite !== undefined && mat.opacite < 1;
    commandes.push({ toolId: "studio.apparence.definir", params: { id: `couleur-${cible}`, type: "appearance", target: { kind: "object", id: cible }, color: mat.couleur.toLowerCase(), ...(translucide ? { finish: "glass" as const } : {}) } });
    apparences++;
    matieresPosees.add(mat.id);
    if (translucide) converti.ajouter("transparences");
  }
  repris.ajouter("couleurs", matieresPosees.size);
  absent.ajouter("noms-matieres", nombreDe(an?.materiaux));
  absent.ajouter("textures-matieres", Object.values(an?.materiaux ?? {}).filter((x) => x.texture || x.motif || x.parametrique).length);

  // Locaux : contour fermé et nom, sur un calque masqué par niveau.
  const calquesLocaux = new Set<string>();
  for (const l of locauxTries(m)) {
    const q = mesurerLocal(m, l), f = m.racine.faces[l.face];
    if (q.etat !== "ferme" || !f) { absent.ajouter("locaux-ouverts"); continue; }
    const pos = positionsFace(m.racine, f), calque = calqueLocaux(q.niveau?.id ?? null);
    const nouveau: StudioCommand[] = calquesLocaux.has(calque) ? [] : [{ toolId: "studio.calque.creer", params: { id: calque, name: `Locaux ${q.niveau?.nom ?? "sans niveau"}`.slice(0, STUDIO_LIMITS.layerName), visible: false, locked: false } }];
    const contour: StudioCommand = { toolId: "studio.dessin.polyligne", params: { id: id(l.id), type: "polyline", layerId: calque, points: pos.exterieur.map(plan), closed: true } };
    const nom: StudioCommand[] = q.centre ? [{ toolId: "studio.dessin.texte", params: { id: id(`${l.id}-nom`), type: "text", layerId: calque, position: plan(q.centre), height: 0.25, rotation: 0, content: `${l.numero} ${l.nom}`.trim(), justification: "center" } }] : [];
    const calqueEssai: StudioCommand[] = [{ toolId: "studio.calque.creer", params: { id: calque, name: "Locaux", visible: true, locked: false } }];
    if (!essayer([...calqueEssai, contour, ...nom])) { absent.ajouter("locaux-ouverts"); continue; }
    calquesLocaux.add(calque);
    calques.push(...nouveau);
    commandes.push(contour, ...nom);
    converti.ajouter("locaux");
  }

  const visibles = [...connus].map(calqueNiveau);
  let scenes = 0;
  for (const s of Object.values(an?.scenes ?? {}).sort((a, b) => (a.ordre ?? Infinity) - (b.ordre ?? Infinity) || (a.id < b.id ? -1 : 1))) {
    const point = (p: Vec3) => ({ x: net(p.x), y: net(p.y), z: net(p.z) });
    const distance = Math.hypot(s.position.x - s.cible.x, s.position.y - s.cible.y, s.position.z - s.cible.z);
    const c: StudioCommand = { toolId: "studio.scene.creer", params: {
      id: id(s.id), type: "scene", frame: "local-3d", name: s.nom,
      camera: s.projection === "perspective"
        ? { projection: "perspective", position: point(s.position), target: point(s.cible), fov: s.champDeVision }
        : { projection: "orthographic", position: point(s.position), target: point(s.cible), height: 2 * distance * Math.tan((s.champDeVision * Math.PI) / 360) },
      visibleLayers: ["default", ...visibles], displayMode: "shaded-edges",
    } };
    if (scenes >= STUDIO_LIMITES_SCENES.scenes || !essayer([c])) { absent.ajouter("scenes-refusees"); continue; }
    commandes.push(c);
    scenes++;
    repris.ajouter("scenes");
    if (s.ombres !== undefined || s.soleil) absent.ajouter("ombres-scenes");
    if (s.etat || s.repere) absent.ajouter("etats-scenes");
  }

  // Tout le reste est compté, y compris une famille que ce convertisseur ne connaît pas encore.
  absent.ajouter("surfaces-libres", Object.values(m.racine.faces).filter((f) => !f.masquee && !Object.values(an?.locaux ?? {}).some((l) => l.face === f.id)).length);
  const omis = omisExport(m);
  absent.ajouter("traits-libres", omis.aretesLibres);
  absent.ajouter("annotations", omis.annotations);
  // L'objet d'un escalier ou d'une toiture est déjà compté : sa fiche ne l'est pas une seconde fois.
  const fichesHors = (v: unknown): number => nombreDe(v) - (v && typeof v === "object" ? Object.values(v).filter((x) => Object.hasOwn(occurrences, (x as { occurrence?: Id } | null)?.occurrence ?? "")).length : 0);
  for (const [famille, v] of Object.entries(an ?? {})) if (!FAMILLES_LUES.has(famille)) absent.ajouter(`famille:${famille}`, FAMILLES_UNIQUES.has(famille) ? Math.min(1, nombreDe(v)) : fichesHors(v));
  if (an?.reglages?.emplacement) absent.ajouter("emplacement");
  if (an?.reglages?.pointDeBase) absent.ajouter("point-de-base");

  const toutes = [...niveaux, ...calques, ...commandes];
  if (!commandes.length) return { statut: "refuse", motif: "vide" };
  try { applyStudioCommands(vierge, toutes); } catch { return { statut: "refuse", motif: "limites" }; }
  return { statut: "pret", commandes: toutes, objets: toutes.length - niveaux.length - calques.length - apparences - scenes, bilan: { repris: repris.liste(), converti: converti.liste(), absent: absent.liste() } };
}

/** Studio accepte-t-il une couleur posée sur une forme (surface de subdivision) ? Lu dans le modèle, jamais supposé. */
function couleurDeFormeAdmise(): boolean {
  try {
    applyStudioCommands(newStudioDocument("essai"), [
      { toolId: "studio.subdivision.creer", params: { id: "f", type: "surface-subdivision", sommets: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }], faces: [[0, 1, 2]], niveau: 0 } },
      { toolId: "studio.apparence.definir", params: { id: "a", type: "appearance", target: { kind: "object", id: "f" }, color: "#000000" } },
    ]);
    return true;
  } catch { return false; }
}
