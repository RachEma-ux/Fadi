import type { Id, Modele, Contexte } from "@parcours/sandbox-planche-model";

export interface FiltresNavigateur {
  texte: string;
  genre: "" | "groupe" | "composant";
  balise: string;
  visibilite: "" | "visible" | "masque";
  verrou: "" | "libre" | "verrouille";
}
export const FILTRES_VIDES: FiltresNavigateur = { texte: "", genre: "", balise: "", visibilite: "", verrou: "" };
export const SANS_BALISE_NAVIGATEUR = ":sans-balise";
export const cleCheminNavigateur = (chemin: readonly Id[]) => JSON.stringify(chemin);
const normaliser = (texte: string) => texte.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export interface LigneNavigateur {
  id: Id; parent?: Id; chemin: readonly Id[]; profondeur: number;
  nom: string; nomPropre: string; genre: "groupe" | "composant";
  masquee: boolean; masqueEffectif: boolean; verrouille: boolean; enfants: number; deployee: boolean;
  correspond: boolean; balise?: Id; nomBalise?: string; couleurBalise?: string;
}

/** Lignes affichées au plus : au-delà, le panneau dit combien manquent et comment les trouver. */
export const LIMITE_LIGNES_NAVIGATEUR = 800;
const PROFONDEUR_MAX = 32;
const VERROUILLE = 1, MASQUE = 2;

export interface ResultatNavigateur {
  readonly lignes: LigneNavigateur[];
  /** Lignes de l'arbre, affichées ou non. */
  readonly total: number;
  /** Objets qui répondent aux filtres, affichés ou non. */
  readonly correspondances: number;
}

/**
 * Lignes du Navigateur. Une définition posée plusieurs fois n'est lue et comptée qu'une fois par état hérité : le temps suit
 * le nombre de définitions, pas celui des poses. `epinglees` : lignes toujours montrées, dans la limite (sélection, renommage).
 */
export function resultatNavigateur(modele: Modele, filtres: FiltresNavigateur, deplies: ReadonlySet<string>, objetSansNom: string, epinglees: ReadonlySet<string> = new Set()): ResultatNavigateur {
  const texte = normaliser(filtres.texte);
  const filtre = Boolean(texte || filtres.genre || filtres.balise || filtres.visibilite || filtres.verrou);
  const lire = (c: Contexte) => Object.values(c.occurrences).map((o) => {
    const d = modele.definitions[o.definition];
    const balise = o.balise ? modele.annotations?.balises[o.balise] : undefined;
    const nom = o.nom ?? `${d?.nom ?? objetSansNom} (${o.id})`;
    const genre = d?.genre ?? ("groupe" as const);
    const propre = (o.verrouille === true || balise?.verrouillee === true ? VERROUILLE : 0) | (o.masquee === true || balise?.visible === false ? MASQUE : 0);
    const candidat = (!texte || normaliser(nom).includes(texte))
      && (!filtres.genre || genre === filtres.genre)
      && (!filtres.balise || (filtres.balise === SANS_BALISE_NAVIGATEUR ? !o.balise : o.balise === filtres.balise));
    return { o, d, balise, nom, genre, propre, candidat };
  });
  type Noeud = ReturnType<typeof lire>[number];
  const repond = (n: Noeud, etat: number) => n.candidat
    && (!filtres.visibilite || (filtres.visibilite === "masque") === Boolean(etat & MASQUE))
    && (!filtres.verrou || (filtres.verrou === "verrouille") === Boolean(etat & VERROUILLE));
  const contenus = new Map<Id, readonly Noeud[]>();
  const contenu = (id: Id): readonly Noeud[] => {
    let r = contenus.get(id);
    if (!r) contenus.set(id, (r = modele.definitions[id] ? lire(modele.definitions[id]!.contenu) : []));
    return r;
  };
  const comptes = new Map<string, { readonly total: number; readonly correspondances: number }>();
  /** Lignes que le filtre montre sous un objet, sans les construire. */
  const compter = (definition: Id, etat: number, profondeur: number): { readonly total: number; readonly correspondances: number } => {
    const cle = `${profondeur}|${etat}|${definition}`;
    const connu = comptes.get(cle);
    if (connu) return connu;
    let total = 0, correspondances = 0;
    if (profondeur < PROFONDEUR_MAX) for (const n of contenu(definition)) {
      const e = etat | n.propre;
      const dessous = compter(n.o.definition, e, profondeur + 1);
      const oui = repond(n, e);
      if (!oui && dessous.total === 0) continue;
      total += 1 + dessous.total;
      correspondances += (oui ? 1 : 0) + dessous.correspondances;
    }
    const r = { total, correspondances };
    comptes.set(cle, r);
    return r;
  };
  const lignes: LigneNavigateur[] = [];
  let total = 0, correspondances = 0, reserve = Math.min(epinglees.size, LIMITE_LIGNES_NAVIGATEUR);
  const parcourir = (noeuds: readonly Noeud[], parents: readonly Id[], herite: number) => {
    for (const n of noeuds) {
      const { o, d, balise } = n;
      const etat = herite | n.propre;
      const chemin = [...parents, o.id];
      const correspond = repond(n, etat);
      const dessous = filtre && d ? compter(o.definition, etat, chemin.length) : null;
      if (!correspond && !dessous?.total) continue;
      const cle = cleCheminNavigateur(chemin);
      const deployee = dessous ? dessous.total > 0 : deplies.has(cle);
      const epinglee = epinglees.has(cle);
      total++;
      if (correspond) correspondances++;
      if (epinglee ? lignes.length < LIMITE_LIGNES_NAVIGATEUR : lignes.length < LIMITE_LIGNES_NAVIGATEUR - reserve) {
        const couleur = balise?.couleur;
        lignes.push({ id: o.id, parent: parents.at(-1), chemin, profondeur: parents.length, nom: n.nom, nomPropre: o.nom ?? d?.nom ?? "", genre: n.genre,
          masquee: o.masquee === true, masqueEffectif: Boolean(etat & MASQUE), verrouille: Boolean(etat & VERROUILLE), enfants: d ? contenu(o.definition).length : 0,
          deployee, correspond, balise: o.balise, nomBalise: balise?.nom,
          couleurBalise: couleur && /^#[\da-f]{6}$/i.test(couleur) ? couleur : undefined });
      }
      if (epinglee && reserve > 0) reserve--;
      if (!d || !deployee || chemin.length >= PROFONDEUR_MAX) continue;
      if (dessous && !epinglee && lignes.length >= LIMITE_LIGNES_NAVIGATEUR - reserve) {
        total += dessous.total;
        correspondances += dessous.correspondances;
      } else parcourir(contenu(o.definition), chemin, etat);
    }
  };
  parcourir(lire(modele.racine), [], 0);
  return { lignes, total, correspondances };
}

export const parcoursNavigateur = (modele: Modele, filtres: FiltresNavigateur, deplies: ReadonlySet<string>, objetSansNom: string): LigneNavigateur[] =>
  resultatNavigateur(modele, filtres, deplies, objetSansNom).lignes;

export function deplierAncetresNavigateur(deplies: ReadonlySet<string>, chemin: readonly Id[]): Set<string> {
  const r = new Set(deplies);
  for (let i = 1; i <= chemin.length; i++) r.add(cleCheminNavigateur(chemin.slice(0, i)));
  return r;
}

export function motifRemonteeNavigateur(modele: Modele, chemin: readonly Id[], lecture: boolean): "lecture" | "racine" | "verrouille" | "partage" | "absent" | null {
  if (lecture) return "lecture";
  if (chemin.length < 2) return "racine";
  // Compte les références structurales. Tout ancêtre instancié plusieurs fois rend sa descendance ambiguë,
  // même si le parent immédiat de la ligne figure une seule fois dans sa définition.
  const references = new Map<Id, number>();
  for (const c of [modele.racine, ...Object.values(modele.definitions).map((d) => d.contenu)]) {
    for (const o of Object.values(c.occurrences)) references.set(o.definition, (references.get(o.definition) ?? 0) + 1);
  }
  let c = modele.racine;
  for (let i = 0; i < chemin.length; i++) {
    const o = c.occurrences[chemin[i]!];
    if (!o) return "absent";
    if (o.verrouille || (o.balise && modele.annotations?.balises[o.balise]?.verrouillee)) return "verrouille";
    if (i === chemin.length - 1) break; // remonter une occurrence précise d'un composant partagé est valable
    if ((references.get(o.definition) ?? 0) > 1) return "partage";
    const d = modele.definitions[o.definition];
    if (!d) return "absent";
    c = d.contenu;
  }
  return null;
}
