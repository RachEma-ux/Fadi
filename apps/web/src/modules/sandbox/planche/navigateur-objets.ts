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

export function parcoursNavigateur(modele: Modele, filtres: FiltresNavigateur, deplies: ReadonlySet<string>, objetSansNom: string): LigneNavigateur[] {
  const texte = normaliser(filtres.texte);
  const filtre = Boolean(texte || filtres.genre || filtres.balise || filtres.visibilite || filtres.verrou);
  const parcourir = (c: Contexte, parents: readonly Id[], verrouParent: boolean, masqueParent: boolean): LigneNavigateur[] => {
    const resultat: LigneNavigateur[] = [];
    for (const o of Object.values(c.occurrences)) {
      const d = modele.definitions[o.definition];
      const balise = o.balise ? modele.annotations?.balises[o.balise] : undefined;
      const chemin = [...parents, o.id];
      const nomPropre = o.nom ?? d?.nom ?? "";
      const nom = o.nom ?? `${d?.nom ?? objetSansNom} (${o.id})`;
      const genre = d?.genre ?? "groupe";
      const verrouille = verrouParent || o.verrouille === true || balise?.verrouillee === true;
      const masqueEffectif = masqueParent || o.masquee === true || balise?.visible === false;
      const correspond = (!texte || normaliser(nom).includes(texte))
        && (!filtres.genre || genre === filtres.genre)
        && (!filtres.balise || (filtres.balise === SANS_BALISE_NAVIGATEUR ? !o.balise : o.balise === filtres.balise))
        && (!filtres.visibilite || (filtres.visibilite === "masque") === masqueEffectif)
        && (!filtres.verrou || (filtres.verrou === "verrouille") === verrouille);
      const ouverte = deplies.has(cleCheminNavigateur(chemin));
      const fils = d && chemin.length < 32 && (filtre || ouverte) ? parcourir(d.contenu, chemin, verrouille, masqueEffectif) : [];
      if (!correspond && fils.length === 0) continue;
      const couleur = balise?.couleur;
      resultat.push({ id:o.id, parent:parents.at(-1), chemin, profondeur:parents.length, nom, nomPropre, genre,
        masquee:o.masquee === true, masqueEffectif, verrouille, enfants:d ? Object.keys(d.contenu.occurrences).length : 0,
        deployee:filtre ? fils.length > 0 : ouverte, correspond, balise:o.balise, nomBalise:balise?.nom,
        couleurBalise:couleur && /^#[\da-f]{6}$/i.test(couleur) ? couleur : undefined });
      // Boucle plutôt que push(...fils) : un très gros contexte importé dépasserait la pile d'appels (B21).
      for (const f of fils) resultat.push(f);
    }
    return resultat;
  };
  return parcourir(modele.racine, [], false, false);
}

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
