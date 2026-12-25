/**
 * Langue de l'interface (D-163) : français (par défaut) ou anglais, préférence locale de l'appareil. Le français
 * reste la langue source : les textes sont écrits en français dans le code et traduits à l'affichage par le
 * dictionnaire anglais (`en.json`), chargé seulement quand l'anglais est choisi. Les données du projet (saisies,
 * noms, exemples) et les documents produits (PDF, DXF, IFC, rapports) ne sont pas traduits : ce sont des contenus, pas
 * l'interface. L'outil Parcelle a son propre dictionnaire (`parcelle-en.json`, `traduireParcelle`), fichiers exportés compris.
 */
export type Langue = "fr" | "en";

export const LANGUES: { code: Langue; nom: string }[] = [
  { code: "fr", nom: "Français" },
  { code: "en", nom: "English" },
];

export const CLE_LANGUE = "fadi.langue";

function lireLangue(): Langue {
  try {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem(CLE_LANGUE);
    return v === "en" ? "en" : "fr";
  } catch {
    return "fr";
  }
}

/** Langue de cette page (fixée au chargement : changer de langue recharge la page). */
export const LANGUE: Langue = lireLangue();

/** Paramètre régional des dates (et des tris de texte). Jamais pour un nombre d'un texte d'interface : voir `NOMBRES`. */
export const LOCALE = LANGUE === "en" ? "en-GB" : "fr-FR";

/**
 * Paramètre régional des nombres de tout texte d'interface : toujours le français, langue source (D-163). En anglais, la
 * traduction de l'affichage (`traduire.ts`) les convertit (« 1 234,5 » devient « 1,234.5 ») ; un nombre déjà écrit à
 * l'anglaise y serait relu comme français (« 1,234 » deviendrait « 1.234 »). Contrôle : `nombres-interface.test.ts`.
 */
export const NOMBRES = "fr-FR";

/**
 * Nombre déjà formaté au format `NOMBRES` (« 1 234,5 »), écrit dans la langue de l'écran (« 1,234.5 ») : pour un texte
 * marqué `translate="no"` (il contient un nom saisi), que la traduction de l'affichage ne relit pas.
 */
export const nombreEcran = (nombre: string, langue: Langue = LANGUE): string =>
  langue === "en" ? nombre.replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)[\u202f\u00a0](?=\d{3})/g, "$1,") : nombre;

/**
 * Nom saisi cité dans un texte composé (`aria-label`, `title`) : entre guillemets de la langue de la page, il n'est jamais
 * traduit (`estCite`, `traduire.ts`) — une balise nommée « Escalier » ne devient pas « Staircase ».
 */
export const citer = (nom: string, langue: Langue = LANGUE): string => (langue === "en" ? `“${nom}”` : `«\u00a0${nom}\u00a0»`);

/** Enregistre la langue choisie et recharge la page pour l'appliquer partout. */
export function choisirLangue(l: Langue): void {
  if (l === LANGUE) return;
  try {
    localStorage.setItem(CLE_LANGUE, l);
  } catch {
    /* stockage indisponible : la langue ne sera pas retenue */
  }
  window.location.reload();
}

/** Dictionnaire de l'interface, posé au démarrage en anglais (`demarrerLangue`) ; `null` en français. */
let traducteurInterface: import("./traduire").Traducteur | null = null;

export function definirTraducteurInterface(t: import("./traduire").Traducteur | null): void {
  traducteurInterface = t;
}

/**
 * Gabarit d'interface dans la langue demandée (D-163) : le français vient du code, l'anglais de `en.json` (même clé).
 * Les valeurs sont posées ensuite par l'appelant, hors traduction : un libellé saisi (« Dalle 1,2 ») reste intact. Clé
 * absente du dictionnaire ou dictionnaire non chargé : le français, jamais un texte inventé.
 */
export function modeleInterface(fr: string, langue: Langue = LANGUE): string {
  return langue === "en" ? traducteurInterface?.gabarit(fr) ?? fr : fr;
}

let anglais: Promise<import("./traduire").Traducteur> | undefined;
/** Traducteur chargé, pour une traduction immédiate à l'affichage (null tant que le dictionnaire n'est pas lu). */
let pret: import("./traduire").Traducteur | null = null;

/**
 * Textes déjà écrits en anglais par un catalogue (Planche : `modules/sandbox/messages.ts`) : la traduction de
 * l'affichage les laisse tels quels (`Traducteur`, « Close » ne devient pas « Closed »), sous la racine de la Planche
 * seulement (`ZONE_CATALOGUE_ANGLAIS`) : ailleurs, le même texte se lit en français (« Location » reste « Rental » dans
 * GeoData, qu'une Planche ait été ouverte ou non). Déclarés au chargement du catalogue, en anglais seulement ; un texte
 * avec paramètres ne se déclare pas.
 */
export const ZONE_CATALOGUE_ANGLAIS = "data-textes-anglais";
export const TEXTES_ANGLAIS = new Set<string>();
export function declarerTextesAnglais(textes: Iterable<string>): void {
  for (const x of textes) if (x.trim()) TEXTES_ANGLAIS.add(x.trim());
}

function traducteurAnglais(): Promise<import("./traduire").Traducteur> {
  anglais ??= Promise.all([import("./traduire"), import("./en.json")])
    .then(([{ Traducteur }, { default: dictionnaire }]) => (pret = new Traducteur(dictionnaire, TEXTES_ANGLAIS)))
    // Un chargement manqué n'est pas retenu : la demande suivante réessaie.
    .catch((err: unknown) => { anglais = undefined; throw err; });
  return anglais;
}

/**
 * Traduit l'interface de Fadi affichée dans un autre document (le panneau Harmonie, dans l'outil Parcelle de l'étape 01) :
 * la traduction de la page ne suit que son propre document. `racine` et ce qu'elle contient sont seuls traduits.
 */
export async function traduirePanneau(racine: Element, langue: Langue = LANGUE): Promise<() => void> {
  if (langue !== "en") return () => undefined;
  try {
    const [t, { demarrerTraductionDom }] = await Promise.all([traducteurAnglais(), import("./dom")]);
    return demarrerTraductionDom(t, racine, false);
  } catch {
    // Sans dictionnaire, le panneau reste lisible en français.
    return () => undefined;
  }
}

/**
 * Traduit l'outil Parcelle (étape 01, document à part) avec son dictionnaire, chargé seulement en anglais, et lui donne de
 * quoi écrire ses fichiers exportés (`window.parcelleTraduire`). Le panneau Harmonie, posé dans l'outil, garde sa traduction :
 * `data-traduit-a-part` l'en retire. Sans dictionnaire, l'outil reste lisible en français.
 */
export async function traduireParcelle(doc: Document, langue: Langue = LANGUE): Promise<() => void> {
  if (langue !== "en" || !doc.body) return () => undefined;
  try {
    const [{ Traducteur }, { default: dictionnaire }, { demarrerTraductionDom }] = await Promise.all([import("./traduire"), import("./parcelle-en.json"), import("./dom")]);
    const t = new Traducteur(dictionnaire);
    const fenetre = doc.defaultView as (Window & { parcelleTraduire?: (texte: string) => string }) | null;
    if (fenetre) fenetre.parcelleTraduire = (texte) => t.traduire(texte);
    doc.documentElement.lang = "en";
    return demarrerTraductionDom(t, doc.body, false);
  } catch {
    return () => undefined;
  }
}

let suivi: ((n: Node) => void) | null = null;
/** Posé par la traduction de l'affichage (`dom.ts`) à son démarrage ; `null` à son arrêt. */
export function definirSuiviTraduction(f: ((n: Node) => void) | null): void {
  suivi = f;
}
/**
 * Garde un nœud traduit même s'il part dans une autre fenêtre : la Planche détachée quitte le document que la traduction
 * suit, et ses textes changés là-bas (aide de l'outil…) resteraient en français. Sans effet en français.
 */
export function suivreTraduction(n: Node): void {
  suivi?.(n);
}

/** Traduit un libellé hors du DOM principal, par exemple une réponse envoyée à un panneau isolé. */
export async function traduireTexteInterface(texte: string, langue: Langue = LANGUE, catalogueAnglais = false): Promise<string> {
  if (langue !== "en") return texte;
  try {
    return (await traducteurAnglais()).traduire(texte, catalogueAnglais);
  } catch {
    // Une traduction indisponible ne doit pas masquer la réponse d’origine.
    return texte;
  }
}

/**
 * Traduit tout de suite un libellé français à afficher (nom d'opération de l'historique, par exemple) ; le libellé
 * enregistré, lui, ne change pas. Tant que le dictionnaire n'est pas lu, le français s'affiche et la lecture démarre.
 * Une valeur entre guillemets (nom saisi) reste telle quelle. `catalogueAnglais` : texte de la Planche (voir
 * `TEXTES_ANGLAIS`).
 */
export function traduireAffichage(texte: string, langue: Langue = LANGUE, catalogueAnglais = false): string {
  if (langue !== "en" || !texte) return texte;
  if (!pret) {
    void traduireTexteInterface("", langue);
    return texte;
  }
  return pret.traduire(texte, catalogueAnglais);
}

// En anglais, le dictionnaire se lit dès le chargement : les libellés traduits à l'affichage le sont du premier coup.
if (LANGUE === "en" && typeof window !== "undefined") void traduireTexteInterface("");
