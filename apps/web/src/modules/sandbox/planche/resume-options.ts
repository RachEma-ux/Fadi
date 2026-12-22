/**
 * Résumé d'une ligne des options d'un outil, lu dans la barre elle-même : valeurs saisies avec leur unité, choix de liste,
 * boutons enfoncés, cases cochées, dans l'ordre de l'écran. Aucune barre n'a donc de résumé à écrire ni à tenir à jour.
 */
export interface ElementResume {
  readonly texte: string;
  /** Nom saisi par une personne : jamais traduit. */
  readonly nom: boolean;
  /** Nombre saisi : deux nombres égaux sont deux valeurs (100 mm sur 100 mm). */
  readonly nombre?: boolean;
}
export interface ResumeOptions {
  readonly elements: readonly ElementResume[];
  /** Une valeur obligatoire manque ou n'est pas lisible. */
  readonly manque: boolean;
}

/** `data-hors-resume` : réglage qui n'apprend rien en une ligne (mode de saisie, nombre de carreaux). */
const CHAMPS = 'input:not([data-hors-resume]), select:not([data-hors-resume]), button[aria-pressed="true"]';
/** Trois valeurs au plus : la ligne se lit d'un coup d'œil. */
const RESUME_MAX = 3;
const texteDe = (e: Element | null | undefined): string => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const estNom = (e: Element): boolean => e.closest('[translate="no"]') !== null;

/** Nom du réglage qui porte ce choix (« Chevauchement »). */
const nomReglage = (e: Element): string => (e.closest('[role="group"]')?.getAttribute("aria-label") ?? texteDe(e.closest("label")?.querySelector("span"))).trim();

function lire(e: Element): ElementResume | null {
  // Un réglage indisponible n'agit pas : il n'a rien à dire.
  if (e.matches(":disabled") && !e.matches("[readonly]")) return null;
  if (e.tagName === "SELECT") {
    const s = e as HTMLSelectElement;
    const o = s.selectedOptions[0];
    return s.value !== "" && o ? { texte: texteDe(o), nom: estNom(o) } : null;
  }
  if (e.tagName === "BUTTON") {
    // « Oui » se dit par le nom du réglage ; « Non » est l'absence de réglage.
    const valeur = (e as HTMLElement).dataset.plancheOptionValeur ?? "";
    if (valeur.endsWith(":non")) return null;
    return { texte: valeur.endsWith(":oui") ? nomReglage(e) : texteDe(e), nom: estNom(e) };
  }
  const i = e as HTMLInputElement;
  if (i.type === "checkbox" || i.type === "radio") return i.checked ? { texte: texteDe(i.closest("label")), nom: false } : null;
  if (i.type !== "text" && i.type !== "number") return null;
  const valeur = i.value.trim();
  // « 0 ° », « 0,00 m » : le réglage est absent.
  if (!valeur || /^0+([.,]0+)?$/.test(valeur)) return null;
  // L'unité suit le champ, ou termine son libellé : « Largeur (mm) ».
  const unite = i.nextElementSibling?.getAttribute("aria-hidden") === "true" ? texteDe(i.nextElementSibling) : (/\(([^()]{1,3})\)$/.exec(texteDe(i.closest("label")?.querySelector("span")))?.[1] ?? "");
  // Un nombre sans unité ne dit rien sans son nom : « Segments 12 ».
  const nomChamp = unite ? "" : (i.getAttribute("aria-label") ?? texteDe(i.closest("label")?.querySelector("span")));
  return { texte: unite ? `${valeur}${unite === "°" ? "" : "\u00a0"}${unite}` : `${nomChamp} ${valeur}`.trim(), nom: true, nombre: true };
}

/** `titre` : nom de l'outil, déjà écrit devant le résumé, donc jamais répété. `mesure` : valeur en cours, dite d'abord. */
export function resumerOptions(barre: Element, tete: Element, titre: string, mesure = ""): ResumeOptions {
  const elements: ElementResume[] = mesure ? [{ texte: mesure, nom: true }] : [];
  let premier: Element | null = null;
  for (const e of barre.querySelectorAll(CHAMPS)) {
    if (tete.contains(e) || e.closest("[data-options-actions]")) continue;
    const r = lire(e);
    if (!r?.texte || r.texte === titre || elements.length === RESUME_MAX || elements.some((x, i) => x.texte === r.texte && !(r.nombre && (i > 0 || !mesure)))) continue;
    premier ??= e;
    elements.push(r);
  }
  // Un choix seul ne dit rien sans son réglage : « Refusé · Chevauchement », la valeur d'abord car la ligne s'abrège.
  const reglage = elements.length === 1 && premier ? nomReglage(premier) : "";
  if (reglage && reglage !== titre) elements.push({ texte: reglage, nom: false });
  return { elements, manque: barre.querySelector('[aria-invalid="true"]') !== null };
}

export const memeResume = (a: ResumeOptions, b: ResumeOptions): boolean =>
  a.manque === b.manque && a.elements.length === b.elements.length && a.elements.every((x, i) => x.texte === b.elements[i]!.texte && x.nom === b.elements[i]!.nom);
