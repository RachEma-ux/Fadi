/** C2 D6a : contrat pur d'une édition de feuille. L'appelant serveur doit contrôler les droits et assurer l'atomicité. */
export interface PorteeEditionFeuille {
  readonly espace: string;
  readonly projet: string;
  readonly planche: string;
  readonly feuille: string;
}
export interface CandidatEdition {
  readonly portee: PorteeEditionFeuille;
  readonly tentative: string;
  readonly indice: string;
  /** SHA-256 des octets produits, calculé et vérifié côté serveur avant persistance. */
  readonly sha256: string;
}
export interface RecuEdition extends CandidatEdition {
  readonly id: string;
}
export type DecisionEdition =
  | { readonly genre: "creer"; readonly candidat: CandidatEdition }
  | { readonly genre: "rejouer"; readonly recu: RecuEdition }
  | { readonly genre: "refus"; readonly motif: "interdit" | "invalide" | "tentative-differente" | "indice-deja-emis" };

function memePortee(a: PorteeEditionFeuille, b: PorteeEditionFeuille): boolean {
  return a.espace === b.espace && a.projet === b.projet && a.planche === b.planche && a.feuille === b.feuille;
}

/**
 * Même tentative + même empreinte : même reçu. Un indice déjà émis ne change jamais de lien.
 * Cette fonction ne publie ni ne stocke rien ; les contraintes d'unicité doivent être transactionnelles côté serveur.
 */
export function deciderEmissionFeuille(
  autorise: boolean,
  candidat: CandidatEdition,
  recus: readonly RecuEdition[],
): DecisionEdition {
  if (!autorise) return { genre: "refus", motif: "interdit" };
  const indice = typeof candidat.indice === "string" ? candidat.indice.trim().normalize("NFC") : "";
  if (!indice || indice.length > 10 || /[\p{Cc}\p{Cf}]/u.test(indice) ||
      !/^[0-9a-f]{64}$/.test(candidat.sha256) ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(candidat.tentative) ||
      !["espace", "projet", "planche", "feuille"].every((k) => {
        const v = candidat.portee?.[k as keyof PorteeEditionFeuille];
        return typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
      })) {
    return { genre: "refus", motif: "invalide" };
  }
  const espaces = recus.filter((r) => memePortee(r.portee, candidat.portee));
  const parTentative = espaces.find((r) => r.tentative === candidat.tentative);
  if (parTentative) {
    return parTentative.sha256 === candidat.sha256 && parTentative.indice === indice
      ? { genre: "rejouer", recu: parTentative }
      : { genre: "refus", motif: "tentative-differente" };
  }
  if (espaces.some((r) => r.indice === indice)) return { genre: "refus", motif: "indice-deja-emis" };
  return { genre: "creer", candidat: { portee: candidat.portee, tentative: candidat.tentative, indice, sha256: candidat.sha256 } };
}

/** Pas de fuite de reçus en l'absence d'un contrôle positif sur cette portée. */
export function lireRecuEditionFeuille(
  id: string, recus: readonly RecuEdition[], accesActuel: (portee: PorteeEditionFeuille) => boolean,
): RecuEdition | null {
  const r = recus.find((x) => x.id === id);
  return r && accesActuel(r.portee) ? r : null;
}
