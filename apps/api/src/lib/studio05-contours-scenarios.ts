import {
  appliquer, CLE_CONTOURS_ETUDE, CLE_ORIGINE_OBJETS, composer, depuisDessin, entitesCachees, estEmplacement, estVariante, IDENTITE, objetsDuSiteDesignes, originesObjet, pireMotif, varianteActive,
  type Emplacement, type Matrice4, type Modele, type StatutValeur, type Variante, type Vec3,
} from "@parcours/sandbox-planche-model";
import { z } from "zod";
import { segmentsScenario, type ProducteurScenario, type SegmentScenario } from "./studio05-scenarios.js";

/**
 * Contours fermés d'une source Sandbox (00) ou Dessin (01), placés dans le repère du site pour devenir des variantes.
 * Un contour est une suite de segments horizontaux, au même niveau, dont chaque extrémité en joint exactement deux ; les
 * segments montants ne comptent pas, et le contour le plus bas vaut pour ceux qui le répètent au-dessus. Le placement ne se
 * fait que si la source déclare sa position et la direction du nord avec leur statut ; sinon il est « non évalué », avec
 * son motif : rien n'est supposé. La source n'est jamais écrite.
 *
 * D'une Planche, les groupes et composants se lisent aussi, à leur place dans le dessin et sans être déverrouillés. Chacun se
 * lit seul : deux variantes qui partagent un côté restent deux contours. Un contour masqué, ou sur un calque caché, n'est pas
 * proposé et son motif est rendu ; de même ce que la variante active de la Planche ne montre pas. Le terrain et le voisinage du site ne se lisent pas, ni les contours d'une étude insérés sans
 * calage : posés autour de l'origine, ils seraient relus à une place fausse si la Planche se situe ensuite.
 */
export type MotifRepere = "position_absente" | "statut_nord_absent";
export type RepereSource = { etat: "qualifie"; nordStatut: StatutValeur } | { etat: "non_evalue"; motif: MotifRepere };
export const MOTIFS_REFUS = ["masque", "calque_cache", "autre_variante", "sans_calage", "point_commun", "site", "illisible", "trop_de_traits"] as const;
export type MotifRefus = typeof MOTIFS_REFUS[number];
/** Contours non proposés (`masque`, `calque_cache`, `autre_variante`, `point_commun`) ou groupes non lus (les autres motifs), et le nom des premiers. */
export interface RefusContours { readonly motif: MotifRefus; readonly nombre: number; readonly exemples: readonly string[] }
export interface ContoursSource {
  repere: RepereSource;
  /** Sommets en longitude et latitude, sans répéter le premier ; vide tant que le repère n'est pas qualifié. */
  contours: { id: string; points: [number, number][]; /** Groupe qui porte le contour, s'il a un nom. */ groupe?: string }[];
  /** Contours trouvés, y compris ceux qui ne sont pas rendus ; sans ceux qui sont refusés. */
  trouves: number;
  refus: RefusContours[];
}

const CONTOURS_MAX = 50;
const SOMMETS_MAX = 500;
/** Deux extrémités à moins d'un millimètre sont le même point : c'est l'arrondi d'écriture, pas un raccord. */
const PAS_M = 0.001;
/** Au-delà, les groupes suivants ne se lisent pas : des copies de copies peuvent compter des milliards de traits. */
const TRAITS_MAX = 200_000;
const PROFONDEUR_MAX = 32;
const NOMS_MAX = 5;

const emplacementDe = (document: unknown): Emplacement | null => {
  const saisi = (document as { annotations?: { reglages?: { emplacement?: unknown } } } | null)?.annotations?.reglages?.emplacement;
  return estEmplacement(saisi) ? saisi : null;
};

function repereDe(producteur: ProducteurScenario, document: unknown): { repere: RepereSource; emplacement: Emplacement | null } {
  // Un document de Dessin et modélisation (`local-2d`) ne déclare aucune position.
  const emplacement = producteur === "00" ? emplacementDe(document) : null;
  if (!emplacement) return { repere: { etat: "non_evalue", motif: "position_absente" }, emplacement: null };
  if (!emplacement.nordStatut) return { repere: { etat: "non_evalue", motif: "statut_nord_absent" }, emplacement: null };
  return { repere: { etat: "qualifie", nordStatut: emplacement.nordStatut }, emplacement };
}

/** Pourquoi un trait ne se voit pas dans la Planche. */
type Cache = Extract<MotifRefus, "masque" | "calque_cache" | "autre_variante">;
type Trait = SegmentScenario & { readonly cache?: Cache | undefined };
interface Boucle {
  id: string; points: { x: number; y: number }[]; z: number; groupe?: string | undefined;
  /** Pourquoi elle n'est pas proposée ; au `point_commun`, `nombre` boucles se touchent et `points` les couvre toutes. */
  ecart?: Cache | "point_commun" | undefined; nombre?: number;
}
type Extremite = SegmentScenario["debut"];

const pas = (v: number) => Math.round(v / PAS_M);
const cleXY = ({ x, y }: { x: number; y: number }) => `${pas(x)} ${pas(y)}`;

/** Boucles d'un même contexte de dessin, de la plus basse à la plus haute. */
function bouclesDe(segments: readonly Trait[]): Boucle[] {
  const niveaux = new Map<number, Trait[]>();
  for (const segment of segments) {
    const z = pas(segment.debut.z ?? 0);
    if (z !== pas(segment.fin.z ?? 0) || cleXY(segment.debut) === cleXY(segment.fin)) continue;
    const niveau = niveaux.get(z);
    if (niveau) niveau.push(segment); else niveaux.set(z, [segment]);
  }
  return [...niveaux].sort(([a], [b]) => a - b).flatMap(([z, niveau]) => bouclesDuNiveau(niveau).map(b => ({ ...b, z })));
}

/** Un contour répété, au-dessus ou dans un autre groupe, ne vaut qu'une fois. */
function sansRepetition(boucles: readonly Boucle[], connues = new Set<string>()): Boucle[] {
  return boucles.filter(({ points }) => {
    const cle = points.map(cleXY).sort().join("|");
    return !connues.has(cle) && connues.add(cle);
  });
}

function bouclesDuNiveau(segments: readonly Trait[]): Omit<Boucle, "z">[] {
  const voisins = new Map<string, { segment: Trait; autre: Extremite; ici: Extremite }[]>();
  const ajouter = (ici: Extremite, autre: Extremite, segment: Trait) => {
    const liste = voisins.get(cleXY(ici));
    if (liste) liste.push({ segment, autre, ici }); else voisins.set(cleXY(ici), [{ segment, autre, ici }]);
  };
  for (const segment of segments) { ajouter(segment.debut, segment.fin, segment); ajouter(segment.fin, segment.debut, segment); }
  const vus = new Set<string>();
  const boucles: Omit<Boucle, "z">[] = [];
  for (const depart of voisins.keys()) {
    if (vus.has(depart)) continue;
    // Tout ce qui touche ce point est lu d'un bloc : une branche ou un bout libre écarte le groupe entier.
    const groupe: string[] = [];
    const attente = [depart];
    vus.add(depart);
    while (attente.length) {
      const point = attente.pop()!;
      groupe.push(point);
      for (const { autre } of voisins.get(point)!) if (!vus.has(cleXY(autre))) { vus.add(cleXY(autre)); attente.push(cleXY(autre)); }
    }
    const degres = groupe.map(point => voisins.get(point)!.length);
    if (groupe.length < 3 || degres.some(d => d % 2)) continue;
    if (degres.some(d => d !== 2)) {
      // Des boucles fermées qui se touchent en un point : laquelle suivre au croisement ne se devine pas.
      const touches = groupe.flatMap(point => voisins.get(point)!), caches = touches.flatMap(({ segment }) => segment.cache ?? []);
      boucles.push({
        id: touches.map(({ segment }) => segment.id).sort()[0]!, points: groupe.map(point => { const { x, y } = voisins.get(point)![0]!.ici; return { x, y }; }),
        ecart: caches[0] ?? "point_commun", nombre: touches.length / 2 - groupe.length + 1,
      });
      continue;
    }
    const points: Boucle["points"] = [];
    const ids: string[] = [];
    let cache: Cache | undefined;
    for (let point = depart, venu: Trait | null = null; points.length < groupe.length;) {
      const { ici, autre, segment }: { ici: Extremite; autre: Extremite; segment: Trait } = voisins.get(point)!.find(v => v.segment !== venu)!;
      points.push({ x: ici.x, y: ici.y });
      ids.push(segment.id);
      cache ??= segment.cache;
      venu = segment;
      point = cleXY(autre);
    }
    boucles.push({ id: ids.sort()[0]!, points, ecart: cache });
  }
  return boucles;
}

const texte = z.string().max(200);
const fini = z.number().refine(Number.isFinite);
const vue = { masquee: z.boolean().optional(), balise: texte.optional() };
const donnees = z.record(z.string(), z.unknown()).optional();
const contexte = z.object({
  sommets: z.record(z.string(), z.object({ position: z.object({ x: fini, y: fini, z: fini }) })),
  aretes: z.record(z.string(), z.object({ a: texte, b: texte, ...vue })),
  occurrences: z.record(z.string(), z.unknown()).optional(),
});
/** Lue à part : une copie illisible n'empêche pas de lire les autres. */
const occurrence = z.object({ definition: texte, transformation: z.array(fini).length(16), nom: z.string().optional(), donnees, ifc: z.unknown().optional(), ...vue });
type Contexte = z.infer<typeof contexte>;
type Occurrence = z.infer<typeof occurrence>;

const objet = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? v as Record<string, unknown> : {});
const propre = (v: unknown, cle: string): unknown => (Object.hasOwn(objet(v), cle) ? objet(v)[cle] : undefined);

/** Contours d'une Planche, racine d'abord, puis les groupes, du plus grand contour au plus petit. */
function contoursPlanche(document: unknown): { boucles: Boucle[]; refus: RefusContours[] } {
  const refus = new Map<MotifRefus, { nombre: number; readonly exemples: string[] }>();
  const refuser = (motif: MotifRefus, nom?: string, nombre = 1) => {
    let r = refus.get(motif);
    if (!r) refus.set(motif, r = { nombre: 0, exemples: [] });
    r.nombre += nombre;
    if (nom && r.exemples.length < NOMS_MAX && !r.exemples.includes(nom)) r.exemples.push(nom);
  };
  const racine = contexte.safeParse(propre(document, "racine"));
  if (!racine.success) return { boucles: [], refus: [] };
  const balises = propre(propre(document, "annotations"), "balises");
  const cacheDe = (o: { masquee?: boolean | undefined; balise?: string | undefined }): Cache | undefined =>
    o.masquee ? "masque" : o.balise !== undefined && objet(propre(balises, o.balise))["visible"] === false ? "calque_cache" : undefined;
  // Base et seule variante active, comme à l'écran : le reste de la Planche n'est pas proposé.
  const variantes = Object.fromEntries(Object.entries(objet(propre(propre(document, "annotations"), "variantes"))).filter((e): e is [string, Variante] => estVariante(...e)));
  const vues = { annotations: { variantes } } as unknown as Modele, horsVue = entitesCachees(vues), masques = new Set(varianteActive(vues)?.masques);
  const designes = objetsDuSiteDesignes(objet(document) as unknown as Modele);
  const cacheRacine = (id: string): Cache | undefined => (!horsVue.has(id) ? undefined : masques.has(id) ? "masque" : "autre_variante");
  const definitions = new Map<string, { readonly contenu: Contexte; readonly nom: string; readonly donnees: Record<string, unknown>; readonly classeIfc: unknown } | null>();
  const definitionDe = (id: string) => {
    let d = definitions.get(id);
    if (d === undefined) {
      const lue = objet(propre(propre(document, "definitions"), id)), contenu = contexte.safeParse(lue["contenu"]);
      d = contenu.success ? { contenu: contenu.data, nom: typeof lue["nom"] === "string" ? lue["nom"] : "", donnees: objet(lue["donnees"]), classeIfc: lue["classeIfc"] } : null;
      definitions.set(id, d);
    }
    return d;
  };
  let lus = 0;
  const deLaRacine: Boucle[] = [], desGroupes: Boucle[] = [];
  const parcourir = (c: Contexte, M: Matrice4, chemin: string, nom: string | undefined, cache: Cache | undefined, profondeur: number) => {
    const traits = Object.entries(c.aretes).flatMap(([id, a]): Trait[] => {
      const [debut, fin] = [a.a, a.b].map(s => (Object.hasOwn(c.sommets, s) ? c.sommets[s]!.position as Vec3 : undefined));
      return debut && fin ? [{ id: chemin + id, repere: "local-3d", unite: "m", debut: appliquer(M, debut), fin: appliquer(M, fin), cache: cache ?? cacheDe(a) ?? (profondeur ? undefined : cacheRacine(id)) }] : [];
    });
    lus += traits.length;
    (profondeur === 0 ? deLaRacine : desGroupes).push(...bouclesDe(traits).map(b => ({ ...b, groupe: nom })));
    for (const [id, brute] of Object.entries(c.occurrences ?? {})) {
      const lue = occurrence.safeParse(brute), d = lue.success ? definitionDe(lue.data.definition) : null;
      if (!lue.success || !d) {
        const noms = [propre(brute, "nom"), propre(propre(propre(document, "definitions"), String(propre(brute, "definition"))), "nom")];
        refuser("illisible", noms.flatMap(n => (typeof n === "string" && n.trim() ? [n.trim()] : []))[0] ?? nom);
        continue;
      }
      const o = lue.data;
      const nomme = o.nom?.trim() || d.nom.trim() || nom;
      if (duSite(id, o, d, designes)) refuser("site", nomme);
      else if (sansCalage(o.donnees)) refuser("sans_calage", nomme);
      else if (profondeur >= PROFONDEUR_MAX || lus + Object.keys(d.contenu.aretes).length > TRAITS_MAX) refuser("trop_de_traits", nomme);
      else {
        // Un groupe vide compte aussi : des copies de copies sans trait ne doivent pas durer sans fin.
        lus++;
        parcourir(d.contenu, composer(M, o.transformation), `${chemin}${id}/`, nomme, cache ?? cacheDe(o) ?? (profondeur ? undefined : cacheRacine(id)), profondeur + 1);
      }
    }
  };
  parcourir(racine.data, IDENTITE, "", undefined, undefined, 0);
  // Même règle que dans un seul contexte : le contour le plus bas vaut pour ceux qui le répètent au-dessus.
  desGroupes.sort((a, b) => a.z - b.z);
  const vus = new Set<string>(), visible = (b: Boucle) => !b.ecart;
  const boucles = sansRepetition(deLaRacine.filter(visible), vus);
  boucles.push(...sansRepetition(desGroupes.filter(visible), vus).map(b => ({ b, aire: aireDe(b) })).sort((x, y) => y.aire - x.aire).map(({ b }) => b));
  for (const b of sansRepetition([...deLaRacine, ...desGroupes].filter(x => !visible(x)), vus)) refuser(b.ecart!, b.groupe, b.nombre);
  return { boucles, refus: MOTIFS_REFUS.flatMap(motif => { const r = refus.get(motif); return r ? [{ motif, ...r }] : []; }) };
}

/**
 * Terrain, voisinage, parcelle ou servitude, par ses marques, sa classe IFC ou les données du projet qui le désignent. Les contours
 * d'une étude insérés dans la Planche, eux, se relisent, même sortis de leur groupe : leur marque et sa trace ne comptent pas.
 */
function duSite(id: string, o: Occurrence, d: { readonly donnees: Record<string, unknown>; readonly classeIfc: unknown }, designes: ReadonlySet<string>): boolean {
  const propres = (donnees: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(donnees ?? {}).filter(([cle]) => cle !== CLE_CONTOURS_ETUDE && cle !== CLE_ORIGINE_OBJETS));
  type Lus = Parameters<typeof originesObjet>;
  return pireMotif(originesObjet({ id, ifc: o.ifc, donnees: propres(o.donnees) } as unknown as Lus[0], { donnees: propres(d.donnees), classeIfc: d.classeIfc } as Lus[1], designes)) === "site";
}

const sansCalage = (donnees: Occurrence["donnees"]): boolean =>
  donnees?.[CLE_CONTOURS_ETUDE] !== undefined && propre(donnees[CLE_CONTOURS_ETUDE], "placement") !== "cale";

const aireDe = ({ points }: Boucle): number => {
  const [o] = points;
  return Math.abs(points.reduce((s, p, i) => { const q = points[(i + 1) % points.length]!; return s + (p.x - o!.x) * (q.y - o!.y) - (q.x - o!.x) * (p.y - o!.y); }, 0)) / 2;
};

/** Contours d'un document de Dessin et modélisation, sans groupe ni calque caché. */
function contoursDessin(segments: readonly SegmentScenario[]): { boucles: Boucle[]; refus: RefusContours[] } {
  const lues = sansRepetition(bouclesDe(segments)), ecartees = lues.filter(b => b.ecart);
  const nombre = ecartees.reduce((n, b) => n + (b.nombre ?? 1), 0);
  return { boucles: lues.filter(b => !b.ecart), refus: nombre ? [{ motif: "point_commun", nombre, exemples: [] }] : [] };
}

export function contoursScenario(producteur: ProducteurScenario, document: unknown): ContoursSource {
  const { boucles, refus } = producteur === "00" ? contoursPlanche(document) : contoursDessin(segmentsScenario(producteur, document));
  const { repere, emplacement } = repereDe(producteur, document);
  const rendues = emplacement ? boucles.filter(({ points }) => points.length <= SOMMETS_MAX).slice(0, CONTOURS_MAX) : [];
  return {
    repere, trouves: boucles.length, refus,
    contours: rendues.map(({ id, points, groupe }) => ({
      id, points: points.map(({ x, y }) => [...depuisDessin(emplacement!, x, y)] as [number, number]), ...(groupe ? { groupe } : {}),
    })),
  };
}
