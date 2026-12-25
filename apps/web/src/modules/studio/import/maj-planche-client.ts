/**
 * « Mettre à jour depuis la Planche » (lot IP-2) : client des routes `/studio/api/planches/…/mise-a-jour` et libellés. Le
 * serveur compare et reste seul juge ; ici, chaque objet se nomme par sa nature, son nom et son mur, jamais par un
 * identifiant. Les libellés sont rendus par morceaux courts, que chaque langue traduit seuls. Pur hors des appels réseau.
 */
import type { StudioChangementMaj, StudioDesaccordMaj, StudioObjetMaj, StudioProprieteMaj } from "@parcours/atelier-model";
import { dateCourte, PLANCHE_OCCUPEE, plancheOccupee } from "./planche-client";
import { ApiError, apiRequest } from "../../../lib/api";
import { LANGUE, LOCALE, NOMBRES } from "../../../lib/i18n";
import { entreGuillemets } from "../ouvrages/ouvrages-ui";

export interface PorteeVariante { projectId: string; studyId: string; variantId: string }
/** `interrompu` : une partie de la Planche est dans la variante, sans ligne « Source ». */
export interface PlancheAMettreAJour { id: string; nom: string; version: number; enregistreeLe: string; interrompu?: true }
export interface ApercuMaj {
  planche: { id: string; nom: string; version: number; enregistreeLe: string };
  /** Absente : l'import a été interrompu, la mise à jour le termine. */
  copieLe: string | null; baseRevisionId: string; empreinte: string; canWrite: boolean; /** La Planche n'a pas été enregistrée depuis la copie. */ memeVersion: boolean; convertisseurChange: boolean; plancheChangee: boolean;
  /** Éléments à vérifier d'une Planche qui a contenu un site importé, jamais copiés ici : ils restent dans la Planche. */
  nonCopies: { nombre: number; volumes: number };
  /** Import interrompu : éléments à vérifier qui manquent, cochés ou non ; absent s'il n'en manque aucun. */
  aVerifier?: { nombre: number; volumes: number; noms: string[] };
  /** La Planche est inscrite deux fois dans les sources ; la mise à jour n'en garde qu'une. */
  sourceEnDouble: boolean;
  suivra: StudioChangementMaj[]; reste: StudioChangementMaj[]; desaccords: StudioDesaccordMaj[];
  /** Murs dont seuls les bouts changent, et leur volume total avant et après. */
  coupes?: { cles: string[]; volumeAvant: number; volumeApres: number } | null;
  /** Murs dont un bout reste comme dans Studio : la coupe de la Planche n'y tient pas. */
  boutsGardes?: StudioObjetMaj[];
}
const RACINE = "/studio/api/planches";
const portee = ({ projectId, studyId, variantId }: PorteeVariante): PorteeVariante => ({ projectId, studyId, variantId });
const poster = <T,>(chemin: string, corps: unknown, signal?: AbortSignal): Promise<T> => apiRequest(`${RACINE}/${chemin}`, { method: "POST", body: JSON.stringify(corps), ...(signal ? { signal } : {}) });
export const lirePlanchesAMettreAJour = (p: PorteeVariante): Promise<{ planches: PlancheAMettreAJour[] }> => apiRequest(`${RACINE}/mises-a-jour?${new URLSearchParams({ ...portee(p) })}`);
export const lireApercuMaj = (p: PorteeVariante, id: string, prendre: readonly string[], aVerifier = false, signal?: AbortSignal): Promise<ApercuMaj> =>
  poster(`${encodeURIComponent(id)}/mise-a-jour/apercu`, { ...portee(p), prendre, aVerifier }, signal);
/** `nouvelleVariante` : nom de la variante dérivée qui reçoit la mise à jour ; absent, la variante comparée la reçoit. */
export const appliquerMaj = (p: PorteeVariante, a: ApercuMaj, prendre: readonly string[], requestId: string, aVerifier = false, nouvelleVariante?: string): Promise<{ variant: { id: string } }> =>
  poster(`${encodeURIComponent(a.planche.id)}/mise-a-jour`, { ...portee(p), prendre, aVerifier, requestId, baseRevisionId: a.baseRevisionId, empreinte: a.empreinte, ...(nouvelleVariante ? { nouvelleVariante } : {}) });

/** Nom proposé d'une variante mise à jour à part, borné comme tout nom de variante. */
export const nomVarianteMaj = (variante: string, enregistreeLe: string): string => {
  const fin = `, Planche ${LANGUE === "en" ? "of" : "du"} ${dateCourte(enregistreeLe)}`;
  return `${variante.slice(0, 160 - fin.length)}${fin}`;
};

export const dateEtHeure = (iso: string): string => {
  const d = new Date(iso), jour = d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" });
  return LOCALE.startsWith("fr") ? `${jour} à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}` : `${jour}, ${d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}`;
};

/** Nature d'un objet : singulier, pluriel, féminin. */
type Nature = readonly [un: string, plusieurs: string, feminin?: true];
const AUTRE: Nature = ["objet", "objets"];
const NATURES: Readonly<Record<string, Nature>> = {
  wall: ["mur", "murs"], porte: ["porte", "portes", true], fenetre: ["fenêtre", "fenêtres", true], baie: ["ouverture", "ouvertures", true], slab: ["dalle", "dalles", true], column: ["poteau", "poteaux"],
  beam: ["poutre", "poutres", true], ladder: ["échelle d’accès", "échelles d’accès", true], "surface-subdivision": ["forme", "formes", true], ouvrage: ["ouvrage", "ouvrages"], niveaux: ["niveau", "niveaux"], layers: ["calque", "calques"],
  scene: ["scène", "scènes", true], appearance: ["couleur", "couleurs", true], polyline: ["contour", "contours"], local: ["local", "locaux"], text: ["texte", "textes"], line: ["trait", "traits"],
  dimensions: ["cote", "cotes", true], dimension: ["cote", "cotes", true],
};
const natureDe = (type: string): Nature => NATURES[type] ?? AUTRE;
const majuscule = (t: string): string => t.charAt(0).toLocaleUpperCase("fr") + t.slice(1);

const ETATS = { ajoute: "ajouté", supprime: "retiré", modifie: "modifié" } as const, ETATS_STUDIO = { ajoute: "dessiné", supprime: "supprimé", modifie: "modifié" } as const;
export const accorder = (mot: string, type: string, n = 1): string => `${mot}${natureDe(type)[2] ? "e" : ""}${n > 1 ? "s" : ""}`;
export const etatDe = (c: StudioChangementMaj, studio: boolean, n = 1): string => `${accorder((studio ? ETATS_STUDIO : ETATS)[c.etat], c.type, n)}${studio && c.etat !== "modifie" ? " dans Studio" : ""}`;

/** Une couleur qui arrive ou part avec son objet ne se compte pas à part. */
export const sansCouleursSuivies = (l: readonly StudioChangementMaj[]): StudioChangementMaj[] => {
  const cles = new Set(l.map((x) => `${x.etat} ${x.cle.slice(x.cle.indexOf(":") + 1)}`));
  return l.filter((x) => x.type !== "appearance" || !cles.has(`${x.etat} ${x.cle.slice(x.cle.indexOf(":") + 1).replace(/^couleur-/, "")}`));
};
/** Résumé d'une section : « 1 fenêtre » « ajoutée », « 2 murs » « modifiés »… */
export function resumeMaj(l: readonly StudioChangementMaj[], studio: boolean): { quantite: string; etat: string }[] {
  const groupes = new Map<string, { c: StudioChangementMaj; n: number }>();
  for (const c of l) { const k = `${natureDe(c.type)[0]} ${c.etat}`, g = groupes.get(k); if (g) g.n++; else groupes.set(k, { c, n: 1 }); }
  return [...groupes.values()].map(({ c, n }) => ({ quantite: `${n.toLocaleString(NOMBRES)} ${natureDe(c.type)[n > 1 ? 1 : 0]}`, etat: etatDe(c, studio, n) }));
}

export const libelleNonCopies = ({ nombre: n, volumes }: ApercuMaj["nonCopies"]): string => {
  const N = n.toLocaleString(NOMBRES);
  return n === volumes ? (n > 1 ? `${N} volumes sans classe restent dans la Planche : ils peuvent venir du terrain importé.` : "1 volume sans classe reste dans la Planche : il peut venir du terrain importé.")
    : n > 1 ? `${N} éléments sans classe restent dans la Planche : ils peuvent venir du terrain importé.` : "1 élément sans classe reste dans la Planche : il peut venir du terrain importé.";
};
export interface Morceau { texte: string; donnee?: boolean }
/** « Porte » « P12 » « , » « mur » « Façade » « , » « Rez » : les noms du projet ne se traduisent pas. */
export function nommer(o: StudioObjetMaj): Morceau[] {
  const objet = (type: string, nom: string | null, debut: boolean): Morceau[] => {
    const n = natureDe(type)[0], mot = debut ? majuscule(n) : n;
    if (!nom || nom.toLocaleLowerCase("fr") === n) return [{ texte: mot }];
    return nom.toLocaleLowerCase("fr").startsWith(n) ? [{ texte: nom, donnee: true }] : [{ texte: mot }, { texte: ` ${entreGuillemets(nom)}`, donnee: true }];
  };
  return [...objet(o.type, o.nom, true), ...(o.hote ? [{ texte: ", " }, ...objet(o.hote.type, o.hote.nom, false)] : []), ...(o.niveau ? [{ texte: `, ${o.niveau}`, donnee: true }] : [])];
}

const PROPRIETES: Readonly<Record<string, string>> = {
  thickness: "épaisseur", width: "largeur", depth: "profondeur", height: "hauteur", sill: "allège", base: "niveau de pose", position: "position", cote: "cote", axis: "tracé", bouts: "coupe des bouts", contour: "contour", holes: "vides",
  points: "tracé", sommets: "forme", faces: "forme", "ouvrage-nom": "nom déclaré", "ouvrage-classe": "classe", "ouvrage-origineClasse": "origine de la classe", "ouvrage-type": "type déclaré", ouvrage: "nom, classe ou type déclaré", layerId: "calque", niveauId: "niveau", color: "couleur", finish: "finition", content: "texte", name: "nom", nom: "nom", camera: "point de vue", visible: "visibilité",
  local: "déclaration du local", "local-numero": "numéro", "local-nom": "nom", "local-usage": "usage", "local-hauteur": "hauteur", "local-origineHauteur": "origine de la hauteur", "local-surfaceSource": "surface dans la Planche", "local-vides": "vides", "local-base": "niveau de pose",
  locked: "verrouillage", justification: "côté de référence", kind: "genre", swing: "vantaux et sens d’ouverture", hostId: "mur porteur", rotation: "rotation",
};
export const nomPropriete = (p: string): string => PROPRIETES[p] ?? "autre réglage";
const LONGUEURS = new Set(["thickness", "width", "depth", "height", "sill", "base", "position", "cote", "local-hauteur", "local-base"]);
/** Valeur lisible d'une propriété simple ; null : elle ne se montre pas en un mot. */
export function valeurDe(p: string, v: StudioProprieteMaj["studio"]): string | null {
  if (typeof v === "number" && LONGUEURS.has(p)) return `${v.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} m`;
  return typeof v === "string" && ["color", "content", "name", "nom", "local-numero", "local-nom", "local-usage"].includes(p) ? v : null;
}

/** Réponse perdue, ou panne du serveur : l'écriture est peut-être faite. */
export const nonConfirmee = (e: unknown): boolean => !(e instanceof ApiError) || e.status >= 500;
/** Variante créée sans sa mise à jour, parce que la Planche a changé entre les deux ; null : autre refus. */
export function varianteSansMaj(e: unknown): string | null {
  const b = e instanceof ApiError ? (e.body as { error?: unknown; variantId?: unknown } | null) : null;
  return b?.error === "variante_sans_maj" && typeof b.variantId === "string" ? b.variantId : null;
}

export function messageRefusMaj(e: unknown): string {
  if (!(e instanceof ApiError) || nonConfirmee(e)) return "Mise à jour non confirmée. Réessayez : rien n’est fait en double.";
  if (e.status === 403) return "Vous ne pouvez pas modifier cette variante.";
  if (e.status === 404) return "Cette Planche n’est plus sur votre compte.";
  if (plancheOccupee(e)) return PLANCHE_OCCUPEE;
  if (e.status === 429 && e.serverMessage) return e.serverMessage;
  if (e.status === 423) return "Un autre compte modifie ce projet en ce moment.";
  switch ((e.body as { error?: unknown } | null)?.error) {
    case "archived": return "Cette variante est archivée : elle ne se modifie plus.";
    case "stale_revision": case "apercu_perime": return "La Planche ou la variante a changé entre-temps. La comparaison est relancée, rien n’a été écrit.";
    case "copie_introuvable": return "La copie d’origine ne se retrouve pas dans l’historique de cette variante : la mise à jour est impossible.";
    case "planche_refusee": return "La Planche d’aujourd’hui ne peut plus entrer dans Studio : elle est vide, trop grande ou dessinée en coordonnées géographiques.";
    case "mise_a_jour_invalide": return "Le résultat serait refusé par Studio : rien n’a été écrit.";
    default: return "Mise à jour refusée par le serveur : rien n’a été écrit.";
  }
}
