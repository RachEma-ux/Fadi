/**
 * Cas 2, lot 5 (n° 105) — fuseaux horaires lus dans la base des fuseaux du navigateur (Intl), jamais codés en dur :
 * liste des noms seulement ; le décalage d'une heure légale vient du serveur (`use-fuseau-solaire.ts`). Sans React ni DOM.
 */

import { estFuseauLieu } from "@parcours/sandbox-planche-model";

/** Noms des fuseaux de lieux connus du navigateur (ni abréviation, ni décalage signé) ; liste vide s'il ne les donne pas. */
export function fuseauxDuNavigateur(): readonly string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (cle: string) => string[] };
  try {
    return intl.supportedValuesOf ? intl.supportedValuesOf("timeZone").filter(estFuseauLieu) : [];
  } catch {
    return [];
  }
}
