/** Statistiques de la référence 16. Ne transforme pas absence de données en zéro. */
export function rangSup(serie, p) {
  if (!(p > 0 && p <= 1)) throw new RangeError("quantile (0,1]");
  const a = [...serie].filter(Number.isFinite).sort((x, y) => x - y);
  return a[Math.ceil(p * a.length) - 1] ?? null;
}

export function resumeSerie(serie) {
  const valides = serie.filter(Number.isFinite);
  return { n: valides.length, ignores: serie.length - valides.length,
    p50: rangSup(valides, .50), p95: rangSup(valides, .95),
    min: valides.length ? valides.reduce((a,b)=>Math.min(a,b)) : null,
    max: valides.length ? valides.reduce((a,b)=>Math.max(a,b)) : null };
}

/** Une lecture effective de l'API n'est pas interchangeable avec un autre capteur ou une autre machine. */
export function comparerReperes(a, b) {
  const champs = ["sha","corpus","navigateur","hote","materiel","os","modeGraphique","profil","ecran","dpr","collecteGpu"];
  const aj = x=>JSON.stringify(x);
  return champs.filter(k=>a[k]===undefined||b[k]===undefined||a[k]===null||b[k]===null||aj(a[k])!==aj(b[k]));
}
