/** Identité commune aux objets de l’aperçu et de l’export. */
export function cleObjetDiagramme(coucheId: string, versionId: string, id: string): string {
  return JSON.stringify([coucheId, versionId, id]);
}

/** Translations de présentation en mètres du repère local, par rang déclaré. */
export function decalagesEclates(rangs: readonly number[], espacementM: number): number[] | null {
  if (!Number.isFinite(espacementM) || espacementM < 0 || rangs.some(r => !Number.isSafeInteger(r) || r < 0))
    return null;
  const decalages = rangs.map(rang => espacementM === 0 ? 0 : rang * espacementM);
  return decalages.every(Number.isFinite) ? decalages : null;
}
