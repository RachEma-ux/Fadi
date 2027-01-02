/** Textes et adresses de « Contenus du projet » : fonctions pures. Un texte = un fragment traduit d'un seul tenant. */
import type { GenreObjetSitue } from "@parcours/sandbox-planche-model";
import type { Contenu, ContenusDuProjet, Genre } from "./client";
import { GENRES } from "./client";
import type { IconName } from "../../components/Icon";

export const LIBELLES: Record<Genre, string> = { planche: "Planche", carte: "Carte GeoData", site: "Site de projet", presentation: "Présentation", etude: "Étude économique", jeu: "Jeu de contexte", collection: "Collection de cartes" };
export const ICONES: Record<Genre, IconName> = { planche: "cube", carte: "map", site: "site", presentation: "presentation", etude: "economic-study", jeu: "layers", collection: "folder" };
export const OBJETS: Record<GenreObjetSitue, string> = {
  planche: "Nom de la Planche", texte: "Texte", cote: "Cote", objet: "Objet", composant: "Composant", scene: "Scène", coupe: "Plan de coupe", matiere: "Matière", balise: "Balise", reglage: "Style de cote",
  carte: "Nom de la carte", presentation: "Nom de la présentation", local: "Local", plan: "Plan de vol", son: "Son",
};
/** « Planche de Dana », « Présentation d’Anne » : de qui est un contenu montré par un autre. */
export const genreDe = (c: Pick<Contenu, "genre" | "auteur">): string => (c.auteur ? `${LIBELLES[c.genre]} ${/^[aàâeéèêiîoôuùûy]/i.test(c.auteur) ? "d’" : "de "}${c.auteur}` : LIBELLES[c.genre]);
export const VIDES: Record<Genre, string> = {
  planche: "Aucune Planche rattachée", carte: "Aucune carte rattachée", site: "Aucun site rattaché", presentation: "Aucune présentation rattachée", etude: "Aucune étude rattachée", jeu: "Aucun jeu de contexte partagé", collection: "Aucune collection partagée",
};
export const CORRIGER: Record<Genre, string> = {
  planche: "À corriger dans la Planche :", carte: "À corriger dans la carte :", presentation: "À corriger dans la Planche, puis à publier de nouveau :", site: "", etude: "", jeu: "À corriger dans le jeu de contexte :", collection: "À corriger dans la collection :",
};
export const REFUSES: Record<Genre, string> = {
  planche: "Cette Planche ne peut pas être ouverte.", carte: "Cette carte ne peut pas être ouverte.", presentation: "Cette présentation ne peut pas être ouverte.", site: "", etude: "", jeu: "Ce jeu de contexte ne peut pas être ouvert.", collection: "Cette collection ne peut pas être ouverte.",
};
export const DETACHES: Record<Genre, string> = {
  planche: "Planche détachée du projet. Elle reste dans vos Planches.",
  carte: "Carte détachée du projet. Elle reste dans GeoData.",
  site: "Site détaché du projet. Il reste dans vos sites de projet.",
  presentation: "Présentation détachée du projet. Elle reste publiée.",
  etude: "",
  jeu: "Jeu de contexte détaché du projet. Il reste dans GeoData.",
  collection: "Collection détachée du projet. Elle reste dans GeoData.",
};
/** Aucune ligne « vide » pour eux : ils n'arrivent dans un projet que par un partage. */
export const parPartage = (g: Genre): boolean => g === "jeu" || g === "collection";
const MASCULINS: ReadonlySet<Genre> = new Set<Genre>(["site", "jeu"]);
const NOMS: Record<Genre, [string, string]> = { planche: ["Planche", "Planches"], carte: ["carte", "cartes"], site: ["site", "sites"], presentation: ["présentation", "présentations"], etude: ["étude", "études"], jeu: ["jeu de contexte", "jeux de contexte"], collection: ["collection", "collections"] };
const compte = (n: number, [un, plusieurs]: [string, string]) => `${n} ${n > 1 ? plusieurs : un}`;

export const texteCompte = (genre: Genre, n: number) => compte(n, NOMS[genre]);
export const textePrive = (genre: Genre, n: number) => `${texteCompte(genre, n)} ${MASCULINS.has(genre) ? (n > 1 ? "privés" : "privé") : n > 1 ? "privées" : "privée"}`;

function parGenre(liste: readonly Contenu[]): string[] {
  return GENRES.flatMap((g) => {
    const n = liste.filter((c) => c.genre === g).length;
    return n ? [texteCompte(g, n)] : [];
  }).flatMap((x, i) => (i ? [", ", x] : [x]));
}

/** Résumé d'une ligne, en fragments : la section repliée dit déjà ce qui peut être ouvert et ce qui reste privé. */
export function resume(page: ContenusDuProjet): string[] {
  const c = { ...page, contenus: page.contenus.filter((x) => !x.detacheLe) };
  const prives = Object.values(c.prives).reduce((a, b) => a + b, 0);
  const suitePrives = prives ? [" · ", compte(prives, ["contenu privé", "contenus privés"])] : [];
  const miens = c.contenus.filter((x) => x.mien);
  if (miens.length) {
    const montres = c.contenus.filter((x) => x.montre).length, partages = c.contenus.filter((x) => !x.montre && x.partages).length;
    return [...parGenre(c.contenus), " · ", montres ? compte(montres, ["montré aux membres", "montrés aux membres"]) : "aucun montré aux membres", ...(partages ? [" · ", compte(partages, ["partagé avec des membres choisis", "partagés avec des membres choisis"])] : []), ...suitePrives];
  }
  const ouvrables = c.contenus.filter((x) => !x.refus);
  if (ouvrables.length) return [compte(ouvrables.length, ["contenu à ouvrir :", "contenus à ouvrir :"]), " ", ...parGenre(ouvrables), ...suitePrives];
  return prives || c.contenus.length ? ["Aucun contenu à ouvrir", ...suitePrives] : ["Aucun contenu rattaché"];
}

/** Dit à l'auteur avant de montrer : rien ne distingue plus ces faces de celles du terrain. */
export const facesNonMontrees = (n: number): string =>
  `${n.toLocaleString("fr-FR")} ${n > 1 ? "faces sans groupe ne seront pas montrées" : "face sans groupe ne sera pas montrée"} : le terrain éclaté s’y trouve mêlé. Pour garder celles du bâtiment, groupez-les avant d’éclater le terrain.`;

/** Détail d'un contenu à soi ; ce qui n'est pas connu est dit, jamais supposé. */
export function detail(c: Pick<Contenu, "genre" | "nombre">, date: string | null): string {
  switch (c.genre) {
    case "planche": return date ? `version enregistrée le ${date}` : "";
    case "carte": return c.nombre === null ? "" : c.nombre === 0 ? "aucune couche" : `${c.nombre} couche${c.nombre > 1 ? "s" : ""}`;
    case "site": return c.nombre ? "altitude de référence déclarée" : "altitude non évaluée";
    case "presentation": return date ? `publiée le ${date}` : "";
    case "etude": return `Studio 06, révision ${c.nombre}`;
    case "jeu": return c.nombre === null ? "" : `${c.nombre} couche${c.nombre > 1 ? "s" : ""}`;
    case "collection": return c.nombre === null ? "" : `${c.nombre} carte${c.nombre > 1 ? "s" : ""}`;
  }
}

export function etatDe(c: Contenu, detacheLe: string | null = null): string {
  if (detacheLe) return `Détaché par le propriétaire le ${detacheLe}`;
  if (!c.present) return "Ce contenu n’est plus disponible.";
  if (!c.mien) return c.genre === "planche" ? "Lecture seule, sans l’Emplacement" : c.genre === "carte" ? "Lecture seule, sans le cadrage du site" : c.genre === "jeu" ? "Lecture seule, sans le lieu" : "Lecture seule";
  if (c.montre) return "Montrée aux membres, en lecture seule";
  if (c.partages && c.genre === "jeu") return `Partagé avec ${c.partages} personne${c.partages > 1 ? "s" : ""}, en lecture seule`;
  if (c.partages) return `Partagée avec ${c.partages} personne${c.partages > 1 ? "s" : ""}, en lecture seule`;
  if (c.genre === "jeu") return "Privé : visible de vous uniquement";
  if (c.genre === "site") return "Privé : jamais montré aux membres";
  return c.genre === "etude" ? "Privée : visible de vous uniquement. Rattachement définitif." : "Privée : visible de vous uniquement";
}

/** Adresse d'ouverture : le contenu lui-même pour son auteur, la lecture filtrée par le serveur pour un membre. */
export function adresse(projet: string, c: Contenu): string {
  if (!c.mien || c.cible === null || parPartage(c.genre)) return `/projets/${encodeURIComponent(projet)}/contenus/${encodeURIComponent(c.id)}/${c.genre}`;
  const id = encodeURIComponent(c.cible);
  switch (c.genre) {
    case "planche": return `/sandbox?planche=${id}`;
    case "carte": return `/geodata#carte=${id}`;
    case "site": return `/geodata?site=${id}`;
    case "presentation": return `/presentation/${id}`;
    case "etude": return `/studio/analyse-economique?etude=${id}`;
    default: return "/geodata";
  }
}

/** Étendue d'une couche signalée, en km ; `null` : emprise inconnue. */
export const etendue = (km: number | null) => (km === null ? "emprise inconnue" : km < 1 ? "moins de 1 km" : `environ ${Math.round(km)} km`);
