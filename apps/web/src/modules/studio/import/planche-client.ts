/**
 * Client de l'import de la Planche (lot IP-1b, routes `/studio/api/planches`) et libellés du bilan. Studio ne connaît
 * pas le modèle de la Planche : le serveur convertit et rend des commandes Studio ordinaires, avec le compte de ce qui
 * est repris, converti ou laissé. Pur hors des deux lectures réseau.
 */
import type { StudioCommand, StudioDocument, StudioSourceExterne } from "@parcours/atelier-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { LOCALE, NOMBRES } from "../../../lib/i18n";

export interface PlancheDuCompte { id: string; nom: string; version: number; enregistreeLe: string; niveaux: number; vide: boolean }
export interface LigneBilan { code: string; nombre: number; ecart?: number; noms?: string[] }
export interface BilanImport { repris: LigneBilan[]; converti: LigneBilan[]; absent: LigneBilan[] }
/** Éléments d'une Planche qui contient, ou a contenu, un site importé, sans preuve d'être du bâtiment : hors de `commandes`, `objets` et `bilan`. */
export interface ElementsAVerifier { nombre: number; volumes: number; objets: number; noms: string[]; commandes: StudioCommand[]; bilan: BilanImport }
interface Entete { planche: Pick<PlancheDuCompte, "id" | "nom" | "version" | "enregistreeLe">; convertisseur: string }
export type MotifRefusPlanche = "vide" | "position" | "limites" | "illisible";
export type ImportPret = Entete & { statut: "pret"; empreinteSha256: string; commandes: StudioCommand[]; objets: number; bilan: BilanImport; aVerifier?: ElementsAVerifier; /** Altitude la plus proche de zéro d’un dessin posé loin de son ±0,00. */ altitude?: number };
export type ImportPlanche = ImportPret | (Entete & { statut: "refuse"; motif: MotifRefusPlanche });

const RACINE = "/studio/api/planches";
export const lirePlanches = (): Promise<{ planches: PlancheDuCompte[] }> => apiRequest(RACINE);
export const lireImportPlanche = (id: string, signal?: AbortSignal): Promise<ImportPlanche> => apiRequest(`${RACINE}/${encodeURIComponent(id)}/import`, signal ? { signal } : {});
/** Variante d'un projet qui porte déjà la Planche (IP-3b) ; `copieLe` nul : import interrompu. */
export interface CopieDePlanche { etude: { id: string; nom: string; varianteInitialeId: string }; variante: { id: string; nom: string }; copieLe: string | null; etat: "a-jour" | "ancienne" | "a-ameliorer" | "interrompue" | "independante" }
export const lireCopies = (id: string, projectId: string): Promise<{ copies: CopieDePlanche[] }> => apiRequest(`${RACINE}/${encodeURIComponent(id)}/copies?${new URLSearchParams({ projectId })}`);
const COPIES_MONTREES = 5;
/** Les cinq plus récentes, dans l'ordre du serveur ; le reste sur demande. */
export const copiesMontrees = (copies: readonly CopieDePlanche[], toutes: boolean): { visibles: readonly CopieDePlanche[]; reste: number } =>
  toutes ? { visibles: copies, reste: 0 } : { visibles: copies.slice(0, COPIES_MONTREES), reste: Math.max(0, copies.length - COPIES_MONTREES) };
/** Une grande Planche attend son tour parmi les fichiers lus par le serveur ; trop d'attente : la demande est à refaire. */
export const PLANCHE_OCCUPEE = "Le serveur lit déjà d’autres fichiers. Réessayez dans un instant.";
/** Le quota de Studio répond lui aussi 429, avec sa propre phrase. */
export const plancheOccupee = (e: unknown): boolean => e instanceof ApiError && e.code === "planche_occupee";
export const messageLectureImpossible = (e: unknown): string => (plancheOccupee(e) ? PLANCHE_OCCUPEE : e instanceof ApiError && e.status === 429 && e.serverMessage ? e.serverMessage : "Cette Planche n’a pas pu être lue.");

export const NOM_PLANCHE_VIDE = "Planche sans titre";
/** Planche donnée par une adresse, absente des Planches du compte (retirée, ou celle d'un autre). */
export const PLANCHE_ABSENTE = "Cette Planche n’est pas sur votre compte.";
export const dateCourte = (iso: string): string => new Date(iso).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" });

const reunir = (a: readonly LigneBilan[], b: readonly LigneBilan[]): LigneBilan[] => {
  const r = new Map(a.map((l) => [l.code, l]));
  for (const l of b) { const x = r.get(l.code), ecart = (x?.ecart ?? 0) + (l.ecart ?? 0); r.set(l.code, x ? { ...x, nombre: x.nombre + l.nombre, ...(ecart ? { ecart } : {}) } : l); }
  return [...r.values()];
};
/** Que des volumes, ou des éléments de plusieurs genres. */
export const queDesVolumes = (v: Pick<ElementsAVerifier, "nombre" | "volumes">): boolean => v.nombre === v.volumes;
/** L'import selon la case des éléments à vérifier : copiés avec le reste, ou comptés dans « Ne passe pas ». */
export function avecElementsCoches(r: ImportPret, coches: boolean): ImportPret {
  const v = r.aVerifier, b = r.bilan;
  if (!v) return r;
  if (!coches) return { ...r, bilan: { ...b, absent: [{ code: queDesVolumes(v) ? "volumes-a-verifier" : "elements-a-verifier", nombre: v.nombre }, ...b.absent] } };
  return { ...r, commandes: [...r.commandes, ...v.commandes], objets: r.objets + v.objets, bilan: { repris: reunir(b.repris, v.bilan.repris), converti: reunir(b.converti, v.bilan.converti), absent: reunir(b.absent, v.bilan.absent) } };
}
export const libelleCopierAussi = (v: Pick<ElementsAVerifier, "nombre" | "volumes">): string => {
  const n = entier(v.nombre), pluriel = v.nombre > 1;
  return queDesVolumes(v) ? (pluriel ? `Copier aussi ${n} volumes sans classe` : `Copier aussi ${n} volume sans classe`) : pluriel ? `Copier aussi ${n} éléments sans classe` : `Copier aussi ${n} élément sans classe`;
};
export const libelleOrigine = (n: number): string => (n > 1 ? "À vérifier : ils peuvent venir du terrain importé." : "À vérifier : il peut venir du terrain importé.");
/** Noms montrés (deux lignes au plus à 390 px) et nombre de volumes qu'ils ne nomment pas. */
export function nomsAVerifier({ nombre, noms }: Pick<ElementsAVerifier, "nombre" | "noms">, place = 64): { noms: string; autres: number } {
  const montres: string[] = [];
  for (const n of new Set(noms)) { if (montres.length && [...montres, n].join(", ").length > place) break; montres.push(n); }
  return { noms: montres.join(", "), autres: nombre - noms.filter((n) => montres.includes(n)).length };
}

/** Provenance de la copie : la Planche, sa version et son empreinte ; jamais une position ni un lien permanent. */
export const sourcePlanche = (r: ImportPret, id: string, recuLe: string): StudioSourceExterne => ({
  id, type: "source", format: "planche", versionFormat: r.convertisseur, nomFichier: r.planche.nom.trim() || NOM_PLANCHE_VIDE, empreinteSha256: r.empreinteSha256, recuLe,
  auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null, transformation: "identite", restrictions: null, objets: r.objets,
  planche: { id: r.planche.id, version: r.planche.version, enregistreeLe: r.planche.enregistreeLe, convertisseur: r.convertisseur },
});
/** Altitude du dessin, telle qu'elle est écrite dans la Planche : l'écran prévient, il ne la corrige pas. */
export const phraseAltitude = (altitude: number): string =>
  `Son point le plus proche est à ${altitude.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m. Si c’est une altitude réelle, les membres du projet la liront dans Studio.`;
export const sourcesPlanche = (doc: Pick<StudioDocument, "sources">): StudioSourceExterne[] => (doc.sources ?? []).filter((s) => s.format === "planche");

const identifiants = (doc: object): string[] => Object.values(doc).flatMap((v: unknown) => (Array.isArray(v) ? v.flatMap((x: { id?: unknown } | null) => (typeof x?.id === "string" ? [x.id] : [])) : []));
/** Des objets d'une Planche sont dans la variante, avec ou sans leur ligne « Source ». */
export const portePlanche = (doc: Pick<StudioDocument, "sources">): boolean => sourcesPlanche(doc).length > 0 || identifiants(doc).some((id) => /-pl-[0-9a-f]{8}$/.test(id));
/** Import interrompu : des objets de cette Planche sont déjà là, sans ligne « Source ». */
export function importInterrompu(doc: Pick<StudioDocument, "sources">, commandes: readonly StudioCommand[]): boolean {
  const la = new Set(identifiants(doc));
  return commandes.some((c) => la.has(String((c.params as { id?: unknown }).id)));
}

/** Niveau montré en plan après l'import : celui qui porte des ouvrages (à défaut, des locaux) et dont la cote est la plus proche de zéro. */
export function niveauDAccueil(doc: Pick<StudioDocument, "niveaux" | "architecture" | "objects">): string | null {
  const de = (l: readonly object[]) => l.flatMap((x) => ("niveauId" in x && typeof x.niveauId === "string" ? [x.niveauId] : [])), ouvrages = de(doc.architecture ?? []);
  const portes = new Set(ouvrages.length ? ouvrages : de(doc.objects));
  return (doc.niveaux ?? []).filter((n) => portes.has(n.id)).sort((a, b) => Math.abs(a.cote) - Math.abs(b.cote) || b.cote - a.cote)[0]?.id ?? null;
}

export const MESSAGES_REFUS_PLANCHE: Readonly<Record<MotifRefusPlanche, string>> = {
  vide: "Cette Planche ne contient aucun mur, dalle, forme ni scène.",
  position: "Cette Planche est dessinée en coordonnées géographiques : sa copie montrerait la position du site aux membres du projet.",
  limites: "Cette Planche dépasse les limites d’une variante Studio.",
  illisible: "Le dessin de cette Planche est illisible.",
};

type Libelle = readonly [un: string, plusieurs: string];
/** Libellé d'une ligne : `n` est remplacé par le nombre ; un code inconnu reste compté, sous son code. */
const LIBELLES: Readonly<Record<string, Libelle>> = {
  niveaux: ["n niveau, avec son nom et son altitude", "n niveaux, avec leur nom et leur altitude"],
  murs: ["n mur : tracé, épaisseur, hauteur, niveau", "n murs : tracé, épaisseur, hauteur, niveau"],
  portes: ["n porte : place, largeur, hauteur, vantaux et sens d’ouverture", "n portes : place, largeur, hauteur, vantaux et sens d’ouverture"],
  fenetres: ["n fenêtre : place, largeur, hauteur, allège, vantaux et sens d’ouverture", "n fenêtres : place, largeur, hauteur, allège, vantaux et sens d’ouverture"],
  baies: ["n baie libre : place, largeur, hauteur", "n baies libres : place, largeur, hauteur"],
  dalles: ["n dalle, avec ses vides", "n dalles, avec leurs vides"],
  poteaux: ["n poteau", "n poteaux"],
  ouvrages: ["n ouvrage : volume exact, nom, classe et type déclarés, niveau ; dans les quantités, à part, et dans l’IFC", "n ouvrages : volume exact, nom, classe et type déclarés, niveau ; dans les quantités, à part, et dans l’IFC"],
  "ouvrages-sans-classe": ["n ouvrage sans classe déclarée dans la Planche", "n ouvrages sans classe déclarée dans la Planche"],
  "ouvrages-superposes": ["n superposition entre deux ouvrages, signalée dans les quantités", "n superpositions entre ouvrages, signalées dans les quantités"],
  "superpositions-non-evaluees": ["n paire d’ouvrages voisins : superposition non évaluée, au-delà du plafond de calcul", "n paires d’ouvrages voisins : superpositions non évaluées, au-delà du plafond de calcul"],
  "sans-volume": ["n de ces formes n’est pas un volume fermé : elle ne peut pas être un ouvrage compté", "n de ces formes ne sont pas des volumes fermés : elles ne peuvent pas être des ouvrages comptés"],
  "declaration-refusee": ["n de ces formes a un nom, une classe ou un type que Studio ne lit pas : elle n’est pas un ouvrage compté", "n de ces formes ont un nom, une classe ou un type que Studio ne lit pas : elles ne sont pas des ouvrages comptés"],
  "ouvrages-dalles": ["n dalle aux vides qui se touchent : devient un ouvrage au volume exact, compté à part", "n dalles aux vides qui se touchent : deviennent des ouvrages au volume exact, comptés à part"],
  couleurs: ["Couleur de n matière", "Couleur de n matières"],
  scenes: ["n scène : point de vue, cible, champ de vision", "n scènes : point de vue, cible, champ de vision"],
  "angles-murs": ["n mur dans un angle : reste un mur, au même volume ; son bout est simplifié", "n murs dans un angle : restent des murs, au même volume ; leurs bouts sont simplifiés"],
  "murs-ecart": ["n mur dont le volume change", "n murs dont le volume change"],
  "dalles-ecart": ["n dalle dont le volume change", "n dalles dont le volume change"],
  "poteaux-ecart": ["n poteau dont le volume change", "n poteaux dont le volume change"],
  "formes-escaliers": ["n volée ou palier d’escalier : devient une forme visible en 3D, sans quantités", "n volées et paliers d’escalier : deviennent des formes visibles en 3D, sans quantités"],
  "formes-toitures": ["n toiture : devient une forme visible en 3D, sans quantités", "n toitures : deviennent des formes visibles en 3D, sans quantités"],
  "formes-lineaires": ["n élément linéaire : devient une forme visible en 3D, sans quantités", "n éléments linéaires : deviennent des formes visibles en 3D, sans quantités"],
  "formes-plaques": ["n panneau : devient une forme visible en 3D, sans quantités", "n panneaux : deviennent des formes visibles en 3D, sans quantités"],
  "formes-revetements": ["n revêtement : devient une forme visible en 3D, sans quantités", "n revêtements : deviennent des formes visibles en 3D, sans quantités"],
  "formes-dalles": ["n dalle aux vides qui se touchent : devient une forme visible en 3D, sans quantités", "n dalles aux vides qui se touchent : deviennent des formes visibles en 3D, sans quantités"],
  "formes-autres": ["n autre objet : devient une forme visible en 3D, sans quantités", "n autres objets : deviennent des formes visibles en 3D, sans quantités"],
  "couleurs-principales": ["n objet à plusieurs matières : couleur de la plus grande", "n objets à plusieurs matières : couleur de la plus grande"],
  transparences: ["n transparence rendue par la finition verre, sans sa valeur", "n transparences rendues par la finition verre, sans leur valeur"],
  locaux: ["n local : contour, vides, numéro, nom, usage et hauteur ; surface identique à la Planche", "n locaux : contours, vides, numéros, noms, usages et hauteurs ; surfaces identiques à la Planche"],
  "locaux-surface": ["n local dont la surface change : l’écart est dit dans les quantités", "n locaux dont la surface change : l’écart est dit dans les quantités"],
  "hauteurs-locaux": ["Hauteur de n local : non évaluée dans la Planche", "Hauteur de n locaux : non évaluée dans la Planche"],
  "reperes-baies": ["Repère de n baie", "Repères de n baies"],
  "baies-mur-forme": ["n baie d’un mur importé comme forme", "n baies de murs importés comme formes"],
  "raccords-murs": ["n raccord de murs que la Planche signale sans le résoudre : bouts laissés tels quels", "n raccords de murs que la Planche signale sans les résoudre : bouts laissés tels quels"],
  "couches-mur": ["Couches de n mur", "Couches de n murs"],
  "formes-refusees": ["n forme refusée par Studio", "n formes refusées par Studio"],
  "volumes-a-verifier": ["n volume sans classe, non coché : il peut venir du terrain importé", "n volumes sans classe, non cochés : ils peuvent venir du terrain importé"],
  "elements-a-verifier": ["n élément sans classe, non coché : il peut venir du terrain importé", "n éléments sans classe, non cochés : ils peuvent venir du terrain importé"],
  "objets-site": ["n objet du site (terrain, limite, voisinage) : jamais copié dans Studio", "n objets du site (terrain, limite, voisinage) : jamais copiés dans Studio"],
  "objets-ifc": ["n objet d’un fichier IFC, hors bâtiment ou d’origine non prouvée : jamais copié dans Studio", "n objets d’un fichier IFC, hors bâtiment ou d’origine non prouvée : jamais copiés dans Studio"],
  "objets-ifc-anciens": ["n objet d’un ancien import IFC, d’origine inconnue : réimportez le fichier IFC dans la Planche", "n objets d’un ancien import IFC, d’origine inconnue : réimportez le fichier IFC dans la Planche"],
  "etages-ifc": ["n étage nommé dans l’IFC sans niveau dans la Planche : ses objets arrivent sans niveau", "n étages nommés dans l’IFC sans niveau dans la Planche : leurs objets arrivent sans niveau"],
  "imports-ifc-groupes": ["n import IFC trop grand pour être lu objet par objet : laissé groupé", "n imports IFC trop grands pour être lus objet par objet : laissés groupés"],
  "objets-inconnus": ["n objet à donnée non reconnue, qui peut porter une position : jamais copié dans Studio", "n objets à donnée non reconnue, qui peut porter une position : jamais copiés dans Studio"],
  "point-de-base": ["Point de base : jamais copié dans Studio", "Point de base : jamais copié dans Studio"],
  "objets-traits": ["n objet sans surface, fait de traits seulement", "n objets sans surface, faits de traits seulement"],
  "famille:escaliers": ["n escalier sans forme visible", "n escaliers sans forme visible"],
  "famille:escaliersV2": ["n escalier sans forme visible", "n escaliers sans forme visible"],
  "famille:toitures": ["n toiture sans forme visible", "n toitures sans forme visible"],
  "famille:balises": ["n balise", "n balises"],
  "famille:plansDeCoupe": ["n plan de coupe", "n plans de coupe"],
  "famille:feuilles": ["n feuille de mise en page", "n feuilles de mise en page"],
  "famille:correspondances": ["n repère d’unités d’un fichier importé", "n repères d’unités de fichiers importés"],
  "famille:typesMurs": ["n type de mur", "n types de murs"],
  "objets-masques": ["n objet masqué dans la Planche", "n objets masqués dans la Planche"],
  "couleurs-refusees": ["Couleur de n objet", "Couleur de n objets"],
  "noms-matieres": ["Nom de n matière", "Nom de n matières"],
  "textures-matieres": ["Texture de n matière", "Texture de n matières"],
  "locaux-ouverts": ["n local sans contour fermé", "n locaux sans contour fermé"],
  "scenes-refusees": ["n scène refusée par Studio", "n scènes refusées par Studio"],
  "ombres-scenes": ["Ombres de n scène", "Ombres de n scènes"],
  "etats-scenes": ["État affiché de n scène", "États affichés de n scènes"],
  "surfaces-libres": ["n surface libre", "n surfaces libres"],
  "traits-libres": ["n trait libre", "n traits libres"],
  annotations: ["n cote, texte ou repère", "n cotes, textes et repères"],
  "famille:planDeVol": ["Plan de vol", "Plan de vol"],
  "famille:parcoursVisite": ["Parcours de visite", "Parcours de visite"],
  "famille:repere": ["Repère du dessin", "Repère du dessin"],
  emplacement: ["Emplacement du site : jamais copié dans Studio", "Emplacement du site : jamais copié dans Studio"],
};
const entier = (n: number) => n.toLocaleString(NOMBRES);
export function libelleLigne({ code, nombre }: LigneBilan): string {
  const l = LIBELLES[code];
  if (!l) return `Autre donnée non reprise (${code}) : ${entier(nombre)}`;
  return l[nombre > 1 ? 1 : 0].replace(/\bn\b/, entier(nombre));
}

const compter = (l: readonly LigneBilan[], codes: (c: string) => boolean) => l.reduce((t, x) => t + (codes(x.code) ? x.nombre : 0), 0);
const quantite = (n: number, [un, plusieurs]: Libelle): string[] => (n ? [`${entier(n)} ${n > 1 ? plusieurs : un}`] : []);

/** Résumés d'une ligne des trois sections, par morceaux courts (chacun se traduit seul). */
export function resumes({ repris, converti, absent }: BilanImport): { repris: string[]; converti: string[]; absent: string[] } {
  const r = (c: string, l: Libelle) => quantite(compter(repris, (x) => x === c), l);
  const c = (test: (x: string) => boolean, l: Libelle) => quantite(compter(converti, test), l);
  const a = (test: (x: string) => boolean, l: Libelle) => quantite(compter(absent, test), l);
  const reste = compter(absent, (x) => !["imports-ifc-groupes", "reperes-baies", "surfaces-libres", "hauteurs-locaux", "volumes-a-verifier", "elements-a-verifier", "objets-site", "objets-ifc", "objets-ifc-anciens", "objets-inconnus", "formes-refusees", "emplacement"].includes(x));
  return {
    repris: [...r("niveaux", ["niveau", "niveaux"]), ...r("murs", ["mur", "murs"]),
      ...quantite(compter(repris, (x) => x === "portes" || x === "fenetres" || x === "baies"), ["ouverture", "ouvertures"]),
      ...r("dalles", ["dalle", "dalles"]), ...r("poteaux", ["poteau", "poteaux"]), ...r("ouvrages", ["ouvrage", "ouvrages"]), ...r("locaux", ["local", "locaux"]), ...r("scenes", ["scène", "scènes"])],
    converti: [...c((x) => x === "etages-ifc", ["étage IFC dont les objets arrivent sans niveau", "étages IFC dont les objets arrivent sans niveau"]), ...c((x) => x.endsWith("-ecart"), ["ouvrage au volume changé", "ouvrages au volume changé"]), ...c((x) => x === "ouvrages-dalles", ["dalle devient un ouvrage", "dalles deviennent des ouvrages"]), ...c((x) => x.startsWith("formes-"), ["objet devient une forme visible en 3D, sans quantités", "objets deviennent des formes visibles en 3D, sans quantités"]),
      ...c((x) => x === "locaux-surface", ["local à la surface changée", "locaux à la surface changée"]), ...c((x) => x === "angles-murs", ["mur garde son volume, bout simplifié", "murs gardent leur volume, bouts simplifiés"])],
    absent: [...a((x) => x === "imports-ifc-groupes", ["import IFC laissé groupé", "imports IFC laissés groupés"]), ...a((x) => x === "volumes-a-verifier", ["volume sans classe", "volumes sans classe"]), ...a((x) => x === "elements-a-verifier", ["élément sans classe", "éléments sans classe"]), ...a((x) => x === "objets-site", ["objet du site", "objets du site"]), ...a((x) => x === "formes-refusees", ["forme refusée", "formes refusées"]), ...a((x) => x === "objets-ifc" || x === "objets-ifc-anciens", ["objet IFC d’origine non prouvée", "objets IFC d’origine non prouvée"]), ...a((x) => x === "objets-inconnus", ["objet à donnée non reconnue", "objets à donnée non reconnue"]), ...a((x) => x === "reperes-baies", ["repère de baie", "repères de baies"]), ...a((x) => x === "hauteurs-locaux", ["hauteur de local non évaluée", "hauteurs de locaux non évaluées"]), ...a((x) => x === "surfaces-libres", ["surface libre", "surfaces libres"]),
      ...(reste ? ["autres détails listés"] : []), ...a((x) => x === "emplacement", ["emplacement", "emplacements"]).map(() => "emplacement")],
  };
}
