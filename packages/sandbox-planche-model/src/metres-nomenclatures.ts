/** F11.2 — Métrés de matière et nomenclatures. Une occurrence physique est identifiée par son chemin. */
import { contexteFormule, evaluerParametres, type ValeurDynamique } from "./composants-dynamiques.js";
import { type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence, IDENTITE, composer } from "./geometrie-libre.js";
import { aireFaceMonde, type PorteeMetre } from "./metres.js";
import { entitesCachees, modeleCompte } from "./variantes-vue.js";

export interface ReferenceFaceMetre { readonly id: Id; readonly chemin: readonly Id[] }
export const cleFaceMetre = (id: Id, chemin: readonly Id[]): string => JSON.stringify([chemin,id]);
export const cleOccurrenceMetre = (chemin: readonly Id[]): string => JSON.stringify(chemin);
export interface LigneMatiereMetre {
  readonly materiau: Id | null; readonly nom: string | null; readonly couleur: string | null;
  readonly surface: number; readonly faces: readonly ReferenceFaceMetre[];
  /** Occurrence immédiate de la face ou géométrie libre (chemin vide). */
  readonly objets: readonly (readonly Id[])[];
}
export interface OccurrenceMetree { readonly chemin: readonly Id[]; readonly id: Id; readonly definition: Id; readonly nom: string }
export interface LigneComposantMetre {
  readonly cle: string; readonly valeur: ValeurDynamique | null;
  readonly occurrences: readonly OccurrenceMetree[]; readonly definitions: readonly Id[];
}
export type GrouperComposantsMetre = { readonly genre: "definition" | "description" | "article" }
  | { readonly genre: "attribut"; readonly nom: string };
type GroupeComposant = { valeur: ValeurDynamique | null; occurrences: OccurrenceMetree[]; definitions: Set<Id> };

export interface NomenclaturesMetre {
  readonly matieres: readonly LigneMatiereMetre[];
  readonly composants: readonly LigneComposantMetre[];
  readonly attributs: readonly string[];
  /** Saturation du garde : ne pas prendre ce total partiel pour une somme complète. */
  readonly tronquee: boolean;
}
export interface OptionsNomenclaturesMetre {
  readonly portee: PorteeMetre;
  readonly visibles?: boolean;
  readonly grouper?: GrouperComposantsMetre;
  /** Si posé par la vue, mêmes masques d’édition/état des travaux que le dessin affiché. */
  readonly facesVisibles?: ReadonlySet<string>;
  readonly occurrencesVisibles?: ReadonlySet<string>;
}
const LIMITE_PROFONDEUR = 32;
const LIMITE_ENTREES = 250000;
const normaliser = (v: string): string => v.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const nettoyer = (v: unknown): ValeurDynamique | null => typeof v === "number" && Number.isFinite(v) ? v
  : typeof v === "string" && v.trim() ? v.trim() : null;

export function nomenclaturesMetre(m: Modele, options: OptionsNomenclaturesMetre): NomenclaturesMetre {
  const { portee, visibles, facesVisibles, occurrencesVisibles, grouper = { genre: "definition" } } = options;
  // « Objets visibles » suit les faces du dessin affiché, qui a déjà retiré les autres variantes.
  if (!visibles) m = modeleCompte(m);
  const cible = portee.portee === "selection" ? portee.chemin ?? [] : [];
  const choix = new Set(portee.portee === "selection" ? portee.ids : []);
  const toutes = portee.portee === "tout";
  const variantes = visibles ? entitesCachees(m) : new Set<Id>();
  const materiaux = m.annotations?.materiaux ?? {};
  const baliseVisible = (id: Id | undefined): boolean => !id || m.annotations?.balises[id]?.visible !== false;
  const mat = new Map<Id | null, { surface: number; faces: ReferenceFaceMetre[]; objets: Map<string, readonly Id[]> }>();
  const comp = new Map<string, GroupeComposant>();
  const attributs = new Map<string, string>();
  const parDefinition = new Map<Id, Readonly<Record<string, ValeurDynamique>>>();
  let tronquee = false, entrees = 0;

  const ajouterComposant = (o: Occurrence, d: Definition, chemin: readonly Id[]): void => {
    if (d.genre !== "composant") return;
    for (const p of d.dynamique?.parametres ?? []) if (!attributs.has(p.nom.toLowerCase())) attributs.set(p.nom.toLowerCase(), p.nom);
    let valeur: ValeurDynamique | null;
    if (grouper.genre === "definition") valeur = d.nom;
    else if (grouper.genre === "description") valeur = nettoyer(d.description);
    else {
      let donnees = parDefinition.get(d.id);
      if (!donnees) {
        donnees = d.dynamique ? evaluerParametres(d.dynamique, contexteFormule(m, d.id)).valeurs : {};
        parDefinition.set(d.id, donnees);
      }
      const nom = grouper.genre === "attribut"
        ? Object.keys(donnees).find((n) => n.toLowerCase() === grouper.nom.toLowerCase())
        : Object.keys(donnees).find((n) => ["codearticle","articlecode","sku","referencearticle"].includes(normaliser(n)));
      valeur = nom === undefined ? null : nettoyer(donnees[nom]);
    }
    const cle = grouper.genre === "definition" ? JSON.stringify(["def",d.id]) : JSON.stringify(["val",valeur]);
    let g = comp.get(cle);
    if (!g) { g = { valeur, occurrences: [], definitions: new Set() }; comp.set(cle,g); }
    g.occurrences.push({ chemin, id:o.id, definition:d.id, nom:o.nom ?? d.nom });
    g.definitions.add(d.id);
  };

  const parcourir = (c: Contexte, W: Matrice4, chemin: readonly Id[], herite: Id | undefined, pris: boolean): boolean => {
    if (chemin.length > LIMITE_PROFONDEUR) { tronquee = true; return false; }
    const cadre = chemin.length === cible.length;
    let auMoinsUneFace = false;
    if (pris || cadre) for (const f of Object.values(c.faces)) {
      if (!pris && !choix.has(f.id)) continue;
      if (++entrees > LIMITE_ENTREES) { tronquee = true; break; }
      if (visibles && (f.masquee || !baliseVisible(f.balise) || (!chemin.length && variantes.has(f.id)) ||
        (facesVisibles && !facesVisibles.has(cleFaceMetre(f.id,chemin))))) continue;
      const aire = aireFaceMonde(c,f,W);
      if (!Number.isFinite(aire)) { tronquee = true; continue; }
      auMoinsUneFace = true;
      const ref = f.materiauRecto ?? herite ?? null;
      let g = mat.get(ref);
      if (!g) { g = { surface:0, faces:[], objets:new Map() }; mat.set(ref,g); }
      g.surface += aire;
      g.faces.push({ id:f.id, chemin });
      g.objets.set(cleOccurrenceMetre(chemin),chemin);
    }
    for (const o of Object.values(c.occurrences)) {
      if (!pris && !cadre && cible[chemin.length] !== o.id) continue;
      if (++entrees > LIMITE_ENTREES) { tronquee = true; break; }
      if (visibles && (o.masquee || !baliseVisible(o.balise) || (!chemin.length && variantes.has(o.id)))) continue;
      const d = m.definitions[o.definition];
      if (!d) continue;
      const sous = [...chemin,o.id];
      const dansPortee = pris || (cadre && choix.has(o.id));
      const aDesFaces = parcourir(d.contenu,composer(W,o.transformation),sous,o.materiau ?? herite,dansPortee);
      auMoinsUneFace ||= aDesFaces;
      if (dansPortee && (!visibles || (occurrencesVisibles ? occurrencesVisibles.has(cleOccurrenceMetre(sous)) : aDesFaces || !facesVisibles))) ajouterComposant(o,d,sous);
    }
    return auMoinsUneFace;
  };
  parcourir(m.racine,IDENTITE,[],undefined,toutes);

  const composants = [...comp].map(([cle,g]) => ({ cle, valeur:g.valeur, occurrences:g.occurrences, definitions:[...g.definitions] }));
  const matieres = [...mat].map(([materiau,g]) => ({ materiau,
    nom:materiau === null ? null : materiaux[materiau]?.nom ?? null, couleur:materiau === null ? null : materiaux[materiau]?.couleur ?? null,
    surface:g.surface, faces:g.faces, objets:[...g.objets.values()] }));
  return { matieres, composants, attributs:[...attributs.values()].sort((a,b)=>a.localeCompare(b)), tronquee };
}

/** Exports de tableaux déjà filtrés/triés ; le guillemet CSV ne suffit pas à neutraliser une formule tableur. */
export function csvNomenclature(entetes: readonly string[], lignes: readonly (readonly (string | number)[])[]): string {
  const proteger = (v: string | number): string => {
    const s=String(v);
    const propre=typeof v==="string" && /^[\s]*[=+\-@\t\r]/u.test(s) ? "'" + s : s;
    return '"' + propre.replace(/"/g,'""') + '"';
  };
  return "\ufeff" + [entetes,...lignes].map((l)=>l.map(proteger).join(";")).join("\r\n")+"\r\n";
}
