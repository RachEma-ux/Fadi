/**
 * Résumés des rubriques pliées de « Que sait-on d'ici ? » : une ligne lue dans la rubrique, jamais une valeur inventée.
 * Une rubrique non évaluée se lit toujours « Non évalué : motif » (le mot, pas seulement un signe) ; une rubrique évaluée
 * dit sa valeur clé ou son compte, accordé (« 1 territoire », « 3 territoires »). Textes en français source, nombres
 * écrits à la française (`formatNombre`) : le traducteur de l'interface passe le tout en anglais, nombres compris.
 * Les noms lus en base (territoires) sont des données : `traduire: false`.
 */
import { formatNombre, libelleNonEvalue, type LectureSite, type MotifNonEvalue, type Rubrique } from "@parcours/geodata-model";

export interface PartieResume { readonly texte: string; readonly traduire: boolean }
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
    if (der && der.traduire && p.traduire) out[out.length - 1] = t(der.texte + p.texte);
    else out.push(p);
  }
  return out;
}

function resume<T>(r: Rubrique<T>, evaluee: (v: T) => PartieResume[]): ResumeSite {
  if (r.etat === "non-evaluee") return { parties: [t(resumeNonEvalue(r.motif))], ton: "non-evaluee" };
  const parties = evaluee(r.valeur);
  if (r.lacunes?.length) parties.push(t(SEP), t("Lecture partielle"));
  return { parties: regrouper(parties), ton: "evaluee" };
}

export type CleRubrique = "unites" | "indicateurs" | "services" | "prix" | "grilles" | "terrain" | "parcelle";

/** Résumé de chaque rubrique d'une lecture de site. `rayonM` : rayon des équipements, tel qu'affiché. */
export function resumesSite(l: LectureSite, rayonM: number): Record<CleRubrique, ResumeSite> {
  return {
    // Unités triées de la plus fine à la plus globale : la plus fine nomme le lieu.
    unites: resume(l.unites, (us) => us.length === 1 ? [donnee(us[0]!.nom)]
      : [donnee(us[0]!.nom), t(SEP), t(compter(us.length, "territoire", "territoires"))]),
    indicateurs: resume(l.indicateurs, (is) => {
      const absentes = is.filter((i) => i.valeur.valeur === null).length;
      return [t(compter(is.length, "indicateur", "indicateurs")), ...(absentes ? [t(SEP), t(compter(absentes, "valeur absente", "valeurs absentes"))] : [])];
    }),
    services: resume(l.services, (ss) => {
      const n = ss.reduce((s, x) => s + x.nombre, 0);
      return [t(n === 0 ? `Aucun équipement dans ${nombre(rayonM)} m` : `${compter(n, "équipement", "équipements")} dans ${nombre(rayonM)} m`)];
    }),
    prix: resume(l.prix, (es) => [t(compter(es.length, "édition publiée", "éditions publiées"))]),
    grilles: resume(l.grilles, (gs) => {
      const hors = gs.filter((g) => g.valeur === null).length;
      return [t(compter(gs.length, "grille", "grilles")), ...(hors ? [t(SEP), t(`${nombre(hors)} hors emprise`)] : [])];
    }),
    terrain: resume(l.terrain, (a) => [t(`Altitude ${formatNombre(a.altitude, 1)} m`)]),
    parcelle: resume(l.parcelle, () => []),
  };
}

/** Ligne d'ensemble : combien de rubriques sont évaluées à cet endroit. */
export function resumeEnsemble(l: LectureSite): string {
  const rs = [l.unites, l.indicateurs, l.services, l.prix, l.grilles, l.terrain, l.parcelle];
  const ev = rs.filter((r) => r.etat === "evaluee").length;
  return ev === 0 ? `Aucune rubrique évaluée sur ${nombre(rs.length)}`
    : `${compter(ev, "rubrique évaluée", "rubriques évaluées")} sur ${nombre(rs.length)}`;
}

/** Formulaire « Lire un autre lieu » : son erreur passe dans le résumé, la section pliée la dit. */
export const resumeLireLieu = (erreur: string | null): ResumeSite => erreur
  ? { parties: [t(`Erreur${SEP}${erreur}`)], ton: "erreur" }
  : { parties: [t("Par longitude et latitude, sans souris")], ton: "evaluee" };
