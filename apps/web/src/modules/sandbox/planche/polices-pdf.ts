/**
 * (C2, D2a) Police incorporée aux PDF des feuilles : Liberation Sans (SIL OFL 1.1, `public/licences/liberation-sans/`),
 * chargée seulement à la première émission, puis gardée pour la session. Si le chargement échoue, le PDF reste en
 * Helvetica standard et la note d'émission le dit.
 */
import { type PolicesPdf, lirePoliceTrueType } from "@parcours/sandbox-planche-model";

export const ADRESSES_POLICES_PDF = { normale: "/polices/LiberationSans-Regular.ttf", grasse: "/polices/LiberationSans-Bold.ttf" } as const;
let enCours: Promise<PolicesPdf | null> | null = null;

async function lire(adresse: string) {
  const r = await fetch(adresse);
  if (!r.ok) return null;
  return lirePoliceTrueType(new Uint8Array(await r.arrayBuffer()));
}

/** Polices du PDF, ou `null` si elles n'ont pas pu être chargées (un nouvel essai est fait à l'émission suivante). */
export function chargerPolicesPdf(): Promise<PolicesPdf | null> {
  enCours ??= Promise.all([lire(ADRESSES_POLICES_PDF.normale), lire(ADRESSES_POLICES_PDF.grasse)])
    .then(([normale, grasse]) => (normale && grasse ? { normale, grasse } : null))
    .catch(() => null)
    .then((p) => {
      if (!p) enCours = null;
      return p;
    });
  return enCours;
}
