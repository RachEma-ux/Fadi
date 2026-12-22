import type { EtudeEconomique } from "@parcours/domain-model";
import { cleSensibilite } from "./comparaison";
import { postesLiesMetre } from "./estimation";
import { conventionInvalide, type Langue } from "./resumes-sections";
import type { SaisieCadre } from "./cadre-etude";

/**
 * Studio 06 · sections pliables : champ ou section en cause d'un enregistrement refusé. La page passe à l'onglet,
 * ouvre la section, y amène la vue et le focus (le champ, ou le titre de la section s'il n'y a pas de champ
 * unique), et marque le champ `aria-invalid` jusqu'à sa prochaine saisie.
 */
export interface ChampErreur {
  onglet: "cadrer" | "donnees" | "analyser" | "comparer";
  /** Clé de la section (`data-section`). */
  section: string;
  /** Sélecteur du champ dans la section ; absent : le titre de la section reçoit le focus. */
  champ?: string;
  /** Scénario à afficher (poste lié à un métré dans un autre scénario que celui affiché). */
  scenario?: string;
  /** Valeur dont la plage est refusée (`cleSensibilite`), à afficher dans Sensibilité. */
  valeur?: string;
}

/** Identifiant de l'avis d'enregistrement de la page, lu avec le champ en cause. */
export const ID_AVIS_ETUDE = "studio-economie-avis-etude";

export const CHAMPS_ERREUR = {
  question: { onglet: "cadrer", section: "cadrer-etude", champ: "[data-studio-cadre-question]" },
  perimetre: { onglet: "cadrer", section: "cadrer-etude", champ: "[data-studio-cadre-perimetre]" },
  date: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-date]" },
  devise: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-devise]" },
  horizon: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-horizon]" },
  sources: { onglet: "donnees", section: "donnees-sources" },
  diagnostic: { onglet: "donnees", section: "donnees-diagnostic" },
  postes: { onglet: "analyser", section: "analyser-postes" },
  sensibilite: { onglet: "comparer", section: "comparer-sensibilite", champ: "[data-studio-sensibilite-basse]" },
} as const satisfies Record<string, ChampErreur>;

/** Champ de Cadrer qui fait refuser le document, dans l'ordre des refus de `documentDeSaisie` ; aucun sinon. */
export function champDuCadre(s: SaisieCadre, langue: Langue): ChampErreur | undefined {
  if (!s.question.trim()) return CHAMPS_ERREUR.question;
  if (!s.perimetre.trim()) return CHAMPS_ERREUR.perimetre;
  const c = conventionInvalide(s, langue);
  return c === null ? undefined : CHAMPS_ERREUR[c];
}

/** Amène la vue et le focus sur le champ en cause d'une section ouverte, marqué `aria-invalid` ; `null` si pas encore ouverte. */
export function pointerChamp(racine: ParentNode, c: ChampErreur): HTMLElement | null {
  const section = racine.querySelector<HTMLDetailsElement>(`details[data-section="${c.section}"]`);
  // Section pas encore ouverte (rendu suivant) : rien n'est pointé, la page réessaie.
  if (!section?.open) return null;
  const cible = (c.champ ? section.querySelector<HTMLElement>(c.champ) : null) ?? section.querySelector<HTMLElement>(":scope > summary");
  if (!cible) return null;
  cible.scrollIntoView?.({ block: "center" });
  cible.focus({ preventScroll: true });
  if (c.champ && cible.matches(c.champ)) {
    cible.setAttribute("aria-invalid", "true");
    // Le motif du refus est lu avec le champ (avis de la page).
    const avis = document.getElementById(ID_AVIS_ETUDE);
    if (avis) cible.setAttribute("aria-describedby", ID_AVIS_ETUDE);
    cible.addEventListener("input", () => { cible.removeAttribute("aria-invalid"); if (avis) cible.removeAttribute("aria-describedby"); }, { once: true });
  }
  return cible;
}

/** Plage refusée : la section Sensibilité affiche sa valeur, même si une autre était affichée. */
export function champPlage(etude: EtudeEconomique, index: number | null): ChampErreur {
  const s = index === null ? undefined : etude.sensibilites?.[index];
  return s ? { ...CHAMPS_ERREUR.sensibilite, valeur: cleSensibilite(s) } : CHAMPS_ERREUR.sensibilite;
}

/** Index de la première plage refusée dans la réponse du serveur (`refus: [{ index }]`), ou `null`. */
export function indexRefus(corps: unknown): number | null {
  const refus = (corps as { refus?: unknown } | null)?.refus;
  const i = Array.isArray(refus) ? (refus[0] as { index?: unknown } | undefined)?.index : undefined;
  return typeof i === "number" && Number.isInteger(i) ? i : null;
}

/** Poste lié à un métré : le premier scénario qui en porte un est affiché, même si un autre l'était. */
export function champMetre(etude: EtudeEconomique): ChampErreur {
  const s = etude.scenarios.find((x) => postesLiesMetre([x]).length > 0);
  return s ? { ...CHAMPS_ERREUR.postes, scenario: s.id } : CHAMPS_ERREUR.postes;
}
