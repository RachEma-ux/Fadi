export interface Regle { poids: number; sens: "croissant" | "decroissant"; minimum: number | null }
export interface Variante { id: string; valeurs: (number | null)[] }

export function classer(variantes: Variante[], regles: Regle[]) {
  const poidsCorrects = regles.length > 0 && regles.every(r => Number.isFinite(r.poids) && r.poids >= 0 && r.poids <= 100)
    && regles.reduce((n, r) => n + r.poids, 0) === 100;
  return variantes.map(v => {
    const contributions: number[] = [];
    let motif = poidsCorrects ? "" : "Le total des poids doit atteindre 100.";
    regles.forEach((r, i) => {
      if (r.minimum !== null && (!Number.isFinite(r.minimum) || r.minimum < 0 || r.minimum > 100)) {
        motif = "Seuil impératif hors de la plage 0 à 100.";
        return;
      }
      if (r.poids === 0 && r.minimum === null) { contributions.push(0); return; }
      const valeur = v.valeurs[i];
      if (valeur == null || !Number.isFinite(valeur) || valeur < 0 || valeur > 100) {
        motif ||= "Mesure requise indisponible.";
        return;
      }
      const normalisee = r.sens === "croissant" ? valeur : 100 - valeur;
      if (r.minimum !== null && normalisee < r.minimum) motif = "Contrainte impérative non satisfaite.";
      contributions.push(normalisee * r.poids / 100);
    });
    return { id: v.id, motif, contributions, score: motif ? null : contributions.reduce((n, x) => n + x, 0) };
  }).sort((a,b) => (b.score ?? -1) - (a.score ?? -1) || a.id.localeCompare(b.id));
}

export function sensibilite(variantes: Variante[], regles: Regle[]) {
  const tete = (rr: Regle[]) => {
    const eligibles = classer(variantes,rr).filter(v => v.score !== null);
    return eligibles.filter(v => Math.abs(v.score! - eligibles[0]!.score!) < 1e-9).map(v => v.id).sort().join(", ");
  };
  const avant = tete(regles);
  if (!avant) return [];
  const changements = [];
  for (const [i, source] of regles.entries()) {
    for (const [j, cible] of regles.entries()) {
      if (i === j || source.poids < 5 || cible.poids > 95) continue;
      const rr = regles.map((r,k) => ({ ...r, poids: r.poids + (k === i ? -5 : k === j ? 5 : 0) }));
      const apres = tete(rr);
      if (avant !== apres) changements.push({ i, j, avant, apres });
    }
  }
  return changements;
}
