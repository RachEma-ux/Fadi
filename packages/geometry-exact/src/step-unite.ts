/** Unité déclarée par les représentations géométriques du document STEP. */
export interface UniteSourceStep {
  readonly libelle: string;
  readonly metresParUnite: number;
}

export interface PartieEntite {
  readonly type: string;
  readonly arguments: readonly string[];
}

const PREFIXES_SI = new Map<string, UniteSourceStep>([
  ["$", { libelle: "m", metresParUnite: 1 }],
  [".MILLI.", { libelle: "mm", metresParUnite: 0.001 }],
  [".CENTI.", { libelle: "cm", metresParUnite: 0.01 }],
  [".DECI.", { libelle: "dm", metresParUnite: 0.1 }],
  [".MICRO.", { libelle: "micrometre", metresParUnite: 0.000001 }],
  [".KILO.", { libelle: "km", metresParUnite: 1000 }],
]);

/** Le seul découpage nécessaire ici est celui des instructions Part 21, hors chaînes et commentaires. */
export function* instructionsStep(texte: string): Generator<string> {
  let debut = 0;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (c === "'" || c === '"') {
      let fin = texte.indexOf(c, i + 1);
      while (fin >= 0 && c === "'" && texte[fin + 1] === c) fin = texte.indexOf(c, fin + 2);
      if (fin < 0) return;
      i = fin;
    } else if (c === "/" && texte[i + 1] === "*") {
      const fin = texte.indexOf("*/", i + 2);
      if (fin < 0) return;
      i = fin + 1;
    } else if (c === ";") {
      yield texte.slice(debut, i);
      debut = i + 1;
    }
  }
}

/** Décompose une instance simple ou complexe, en laissant intacts les arguments imbriqués. */
export function partiesEntite(texte: string): PartieEntite[] {
  const tokens = (texte.match(/\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"|#\d+|\.[a-z_][a-z_0-9]*\.|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z_0-9]*|[^\s]/gi) ?? [])
    .filter((token) => !token.startsWith("/*"))
    .map((token) => token.startsWith("'") || token.startsWith('"') ? token : token.toUpperCase());
  const complexe = tokens[0] === "(";
  const parties: PartieEntite[] = [];
  let i = complexe ? 1 : 0;
  while (i < tokens.length && !(complexe && i === tokens.length - 1 && tokens[i] === ")")) {
    const type = tokens[i++];
    if (!type || !/^[A-Z][A-Z_0-9]*$/.test(type) || tokens[i++] !== "(") return [];
    const debut = i;
    let profondeur = 1;
    while (i < tokens.length && profondeur > 0) {
      if (tokens[i] === "(") profondeur++;
      if (tokens[i] === ")") profondeur--;
      i++;
    }
    if (profondeur !== 0) return [];
    parties.push({ type, arguments: tokens.slice(debut, i - 1) });
    if (!complexe) return i === tokens.length ? parties : [];
  }
  return complexe && i === tokens.length - 1 && tokens[i] === ")" ? parties : [];
}

const estReference = (token: string | undefined): token is string => typeof token === "string" && /^#\d+$/.test(token);
export const estRepresentation = (type: string): boolean => type !== "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION"
  && (type === "SHAPE_REPRESENTATION" || type.endsWith("_SHAPE_REPRESENTATION"));

function lireUnite(
  ref: string,
  entites: ReadonlyMap<string, readonly PartieEntite[]>,
  ancetres: ReadonlySet<string> = new Set(),
): UniteSourceStep | null {
  if (ancetres.has(ref) || ancetres.size >= 64) return null;
  const parties = entites.get(ref);
  if (!parties?.some((p) => p.type === "LENGTH_UNIT")) return null;

  const si = parties.find((p) => p.type === "SI_UNIT");
  if (si) {
    const [prefixe, virgule, unite] = si.arguments;
    return si.arguments.length === 3 && virgule === "," && unite === ".METRE." && prefixe
      ? PREFIXES_SI.get(prefixe) ?? null : null;
  }

  const conversion = parties.find((p) => p.type === "CONVERSION_BASED_UNIT");
  if (!conversion || conversion.arguments.length !== 3) return null;
  const [nom, virgule, refMesure] = conversion.arguments;
  if (!nom?.startsWith("'") || virgule !== "," || !estReference(refMesure)) return null;
  const mesure = entites.get(refMesure)?.find((p) =>
    (p.type === "LENGTH_MEASURE_WITH_UNIT" || p.type === "MEASURE_WITH_UNIT") && p.arguments.length > 0,
  );
  if (!mesure || mesure.arguments.length !== 6) return null;
  const [type, ouverture, nombre, fermeture, separateur, uniteMesure] = mesure.arguments;
  const facteur = Number(nombre);
  if ((type !== "LENGTH_MEASURE" && type !== "POSITIVE_LENGTH_MEASURE") || ouverture !== "(" || fermeture !== ")"
    || separateur !== "," || !estReference(uniteMesure) || !Number.isFinite(facteur) || facteur <= 0) return null;
  const base = lireUnite(uniteMesure, entites, new Set([...ancetres, ref]));
  const libelle = nom.slice(1, -1).replaceAll("''", "'").trim();
  const metresParUnite = facteur * (base?.metresParUnite ?? 0);
  return libelle && libelle.length <= 120 && Number.isFinite(metresParUnite) && metresParUnite > 0
    ? { libelle, metresParUnite } : null;
}

/** Recherche la longueur assignée aux contextes des représentations, hors unités orphelines. */
export function uniteDansStep(texte: string): UniteSourceStep | null {
  const entites = new Map<string, readonly PartieEntite[]>();
  const contextes = new Set<string>();
  const utilises = new Set<string>();
  let donnees = false;

  for (const instruction of instructionsStep(texte)) {
    const tete = instruction.replace(/^(?:\s+|\/\*[\s\S]*?\*\/)+/, "");
    if (/^DATA(?:\s*\(|\s*$)/i.test(tete)) { donnees = true; continue; }
    if (/^ENDSEC\s*$/i.test(tete)) { donnees = false; continue; }
    // Préfiltre par mot seulement : un commentaire Part 21 peut séparer le type de sa parenthèse ; le lexeur décide.
    if (!donnees || !/(?:LENGTH_UNIT|MEASURE_WITH_UNIT|GLOBAL_UNIT_ASSIGNED_CONTEXT|SHAPE_REPRESENTATION)/i.test(tete)) continue;
    const match = /^(#\d+)(?:\s|\/\*[\s\S]*?\*\/)*=/.exec(tete);
    if (!match) continue;
    const ref = match[1]!;
    const parties = partiesEntite(tete.slice(match[0].length));
    if (parties.length === 0) continue;
    const representation = parties.find((p) => estRepresentation(p.type));
    if (representation) {
      // Une instance complexe porte les attributs hérités dans sa partie REPRESENTATION.
      const contenu = parties.find((p) => p.type === "REPRESENTATION") ?? representation;
      const contexte = contenu.arguments.at(-1);
      if (estReference(contexte)) utilises.add(contexte);
    }
    if (parties.some((p) => p.type === "GLOBAL_UNIT_ASSIGNED_CONTEXT")) contextes.add(ref);
    entites.set(ref, parties);
  }

  let lue: UniteSourceStep | null = null;
  for (const contexte of utilises.size ? utilises : contextes) {
    const assignation = entites.get(contexte)?.find((p) => p.type === "GLOBAL_UNIT_ASSIGNED_CONTEXT");
    if (!assignation) return null;
    let porteLongueur = false;
    for (const ref of assignation.arguments.filter(estReference)) {
      if (!entites.get(ref)?.some((p) => p.type === "LENGTH_UNIT")) continue;
      porteLongueur = true;
      const unite = lireUnite(ref, entites);
      if (!unite || (lue && Math.abs(lue.metresParUnite - unite.metresParUnite) > Number.EPSILON * Math.max(lue.metresParUnite, unite.metresParUnite) * 8)) return null;
      lue ??= unite;
    }
    if (!porteLongueur) return null;
  }
  return lue;
}
