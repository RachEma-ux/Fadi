import { jsonStable } from "./empreinte";

type ParametreCalcul = string | number | boolean | null | readonly ParametreCalcul[] | {
  readonly [nom: string]: ParametreCalcul | undefined;
};

/** Entrées du calcul et portée vérifiée par l’appelant. */
export interface CleCalcul {
  readonly methode: string;
  readonly versionAlgorithme: string;
  /** Valeurs JSON canoniques lues par le calcul. */
  readonly parametres: ParametreCalcul;
  readonly references: readonly { readonly id: string; readonly revision: string }[];
  readonly crs: string | null;
  readonly unite: string | null;
  /** Identifiant canonique de la portée de droits, fourni par l’appelant. */
  readonly porteeDroits: string;
}

/** JSON à clés triées. L’ordre des références et des tableaux de paramètres est conservé. */
export function serialiserCleCalcul(cle: CleCalcul): string {
  const { methode, versionAlgorithme, parametres, references, crs, unite, porteeDroits } = cle;
  return jsonStable({
    methode,
    versionAlgorithme,
    parametres,
    references: references.map(({ id, revision }) => ({ id, revision })),
    crs,
    unite,
    porteeDroits,
  });
}

export async function empreinteCleCalcul(cle: CleCalcul): Promise<string> {
  const octets = new TextEncoder().encode(serialiserCleCalcul(cle));
  const empreinte = await globalThis.crypto.subtle.digest("SHA-256", octets);
  return Array.from(new Uint8Array(empreinte), (octet) => octet.toString(16).padStart(2, "0")).join("");
}
