/**
 * Langue de l'interface (D-163) : français (par défaut) ou anglais, préférence locale de l'appareil. Le français
 * reste la langue source : les textes sont écrits en français dans le code et traduits à l'affichage par le
 * dictionnaire anglais (`en.json`), chargé seulement quand l'anglais est choisi. Les données du projet (saisies,
 * noms, exemples), les documents produits (PDF, DXF, IFC, rapports) et l'outil Parcelle du prototype ne sont pas
 * traduits : ce sont des contenus, pas l'interface.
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

let anglais: Promise<import("./traduire").Traducteur> | undefined;

function traducteurAnglais(): Promise<import("./traduire").Traducteur> {
  anglais ??= Promise.all([import("./traduire"), import("./en.json")])
    .then(([{ Traducteur }, { default: dictionnaire }]) => new Traducteur(dictionnaire))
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
    return demarrerTraductionDom(t, racine);
  } catch {
    // Sans dictionnaire, le panneau reste lisible en français.
    return () => undefined;
  }
}

/** Traduit un libellé hors du DOM principal, par exemple une réponse envoyée à un panneau isolé. */
export async function traduireTexteInterface(texte: string, langue: Langue = LANGUE): Promise<string> {
  if (langue !== "en") return texte;
  try {
    return (await traducteurAnglais()).traduire(texte);
  } catch {
    // Une traduction indisponible ne doit pas masquer la réponse d’origine.
    return texte;
  }
}
