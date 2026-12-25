/**
 * Résumés des rubriques pliées de « Que sait-on d'ici ? » : une ligne lue dans la rubrique, jamais une valeur inventée.
 * Une rubrique non évaluée se lit toujours « Non évalué : motif » (le mot, pas seulement un signe) ; une rubrique évaluée
 * dit sa valeur clé ou son compte, accordé (« 1 territoire », « 3 territoires »). Textes en français source, nombres
 * écrits à la française (`formatNombre`) : le traducteur de l'interface passe le tout en anglais, nombres compris.
 * Les noms lus en base (territoires) sont des données : `traduire: false`.
 */
import { formatNombre, libelleNonEvalue, type ContextePoint, type LectureSite, type MotifNonEvalue, type Rubrique } from "@parcours/geodata-model";

/** `alerte` : partie montrée en badge d'alerte (« Source provisoire »), lisible section pliée. */
export interface PartieResume { readonly texte: string; readonly traduire: boolean; readonly alerte?: boolean }
export interface ResumeSite { readonly parties: readonly PartieResume[]; readonly ton: "evaluee" | "non-evaluee" | "erreur" }

const SEP = " · ";
const t = (texte: string): PartieResume => ({ texte, traduire: true });
const donnee = (texte: string): PartieResume => ({ texte, traduire: false });
const nombre = (n: number) => formatNombre(n, 0);

/** « 1 territoire », « 3 territoires » : le nombre et son nom accordé. */
export const compter = (n: number, un: string, plusieurs: string) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;

/** Première lettre en minuscule, sauf un sigle (deux majuscules en tête). */
const minuscule = (x: string) => (x.length > 1 && x[1] === x[1]!.toUpperCase() && x[1] !== x[1]!.toLowerCase() ? x : x.charAt(0).toLowerCase() + x.slice(1));

/**
 * Motif d'une rubrique non évaluée, une seule forme partout : « Non évalué : motif », motif en minuscule. Un libellé
 * qui commence déjà par « Non évalué(e) » (« : », « , » ou parenthèses) est ramené à cette forme.
 */
export function resumeNonEvalue(motif: MotifNonEvalue): string {
  const l = libelleNonEvalue(motif);
  const m = /^Non évaluée?\s*(?::|,)?\s*\(?(.*?)\)?$/.exec(l);
  const texte = m ? m[1]! : l;
  return texte ? `Non évalué : ${minuscule(texte)}` : "Non évalué";
}

/** Parties traduisibles voisines réunies : le traducteur lit « A · B » en entier et traduit chaque morceau. */
export function regrouper(parties: readonly PartieResume[]): PartieResume[] {
  const out: PartieResume[] = [];
  for (const p of parties) {
    const der = out.at(-1);
    if (der && der.traduire && p.traduire && !der.alerte && !p.alerte) out[out.length - 1] = t(der.texte + p.texte);
    else out.push(p);
  }
  return out;
}

/**
 * Une source provisoire se voit aussi section pliée : badge d'alerte en fin de résumé. Le séparateur reste à part (non
 * fusionné) : le traducteur ne lit pas une partie qui finit par « · ».
 */
const provisoire = (r: Rubrique<unknown>): PartieResume[] =>
  r.provenance.some((p) => p.qualification?.etat === "provisoire") ? [donnee(SEP), { texte: "Source provisoire", traduire: true, alerte: true }] : [];

function resume<T>(r: Rubrique<T>, evaluee: (v: T) => PartieResume[]): ResumeSite {
  if (r.etat === "non-evaluee") return { parties: regrouper([t(resumeNonEvalue(r.motif)), ...provisoire(r)]), ton: "non-evaluee" };
  const parties = evaluee(r.valeur);
  if (r.lacunes?.length) parties.push(t(SEP), t("Lecture partielle"));
  return { parties: regrouper([...parties, ...provisoire(r)]), ton: "evaluee" };
}

export type CleRubrique = "unites" | "indicateurs" | "services" | "prix" | "grilles" | "terrain" | "parcelle";

/** Résumé de chaque rubrique d'une lecture de site (le rayon des équipements est dans le titre de la rubrique). */
export function resumesSite(l: LectureSite): Record<CleRubrique, ResumeSite> {
  // Territoire le plus fin (premier des unités) : celui dont les indicateurs sont lus.
  const fin = l.unites.etat === "evaluee" ? l.unites.valeur[0] : undefined;
  return {
    // Unités triées de la plus fine à la plus globale : la plus fine nomme le lieu.
    unites: resume(l.unites, (us) => us.length === 1 ? [donnee(us[0]!.nom)]
      : [donnee(us[0]!.nom), t(SEP), t(compter(us.length, "territoire", "territoires"))]),
    indicateurs: resume(l.indicateurs, (is) => {
      const absentes = is.filter((i) => i.valeur.valeur === null).length;
      return [...(fin ? [donnee(fin.nom), t(SEP)] : []), t(compter(is.length, "indicateur", "indicateurs")),
        ...(absentes ? [t(SEP), t(compter(absentes, "valeur absente", "valeurs absentes"))] : [])];
    }),
    // Points lus, additionnés couche par couche : un même lieu présent dans deux couches compte deux fois, d'où « dans
    // N couches ». Aucun point lu n'est pas une absence : la couverture du rayon par la couche n'est pas évaluée.
    services: resume(l.services, (ss) => {
      const n = ss.reduce((s, x) => s + x.nombre, 0);
      return [t(n === 0 ? `${compter(0, "point lu", "points lus")}${SEP}Couverture non évaluée`
        : `${compter(n, "point lu", "points lus")} dans ${compter(ss.length, "couche", "couches")}`)];
    }),
    prix: resume(l.prix, (es) => [t(compter(es.length, "édition publiée", "éditions publiées"))]),
    grilles: resume(l.grilles, (gs) => {
      // Trois motifs distincts : hors de l'emprise de la grille, cellule sans donnée dans l'emprise, ou droit qui manque.
      const hors = gs.filter((g) => g.valeur === null && g.motif === "hors-emprise").length;
      const interdites = gs.filter((g) => g.valeur === null && g.motif === "calcul-interdit").length;
      const vides = gs.filter((g) => g.valeur === null && g.motif !== "hors-emprise" && g.motif !== "calcul-interdit").length;
      return [t(compter(gs.length, "grille", "grilles")), ...(hors ? [t(SEP), t(`${nombre(hors)} hors emprise`)] : []),
        ...(vides ? [t(SEP), t(`${nombre(vides)} sans donnée`)] : []), ...(interdites ? [t(SEP), t(`${nombre(interdites)} sans droit de calcul`)] : [])];
    }),
    // Le titre dit déjà « Altitude » : le résumé ne donne que la valeur.
    terrain: resume(l.terrain, (a) => [t(`${formatNombre(a.altitude, 1)} m`)]),
    parcelle: resume(l.parcelle, () => []),
  };
}

/**
 * Ligne d'ensemble : combien de rubriques sont évaluées à cet endroit, « Environnement et population » compris. `contexte`
 * null : sa lecture a échoué, ses six rubriques comptent comme non évaluées.
 */
export function resumeEnsemble(l: LectureSite, contexte: ContextePoint | null): string {
  const c = contexte;
  const nonLue = { etat: "non-evaluee" } as const;
  const rs = [l.unites, l.indicateurs, l.services, l.prix, l.grilles, l.terrain, l.parcelle,
    ...(c ? [c.occupationSol, c.population, c.bruit, c.risques, c.roseDesVents, c.temperature] : Array.from({ length: 6 }, () => nonLue))];
  const ev = rs.filter((r) => r.etat === "evaluee").length;
  return ev === 0 ? `Aucune rubrique évaluée sur ${nombre(rs.length)}`
    : `${compter(ev, "rubrique évaluée", "rubriques évaluées")} sur ${nombre(rs.length)}`;
}

/** Formulaire « Lire un autre lieu » : son erreur passe dans le résumé, la section pliée la dit. */
export const resumeLireLieu = (erreur: string | null): ResumeSite => erreur
  ? { parties: [t(`Erreur${SEP}${erreur}`)], ton: "erreur" }
  : { parties: [t("Par longitude et latitude, sans souris")], ton: "evaluee" };
