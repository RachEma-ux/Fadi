import type { Mur } from "./annotations.js";
import type { Definition, Id, Modele, Occurrence } from "./geometrie-libre.js";

const arrondi = (x: number): number => Math.round(x * 1e4);

/**
 * Sommets, transformation, matières et verrou (forme d'origine, gardée pour les murs déjà posés), puis les groupes
 * imbriqués (mur en couches : un groupe par couche) quand il y en a.
 */
export function signerGroupeMur(m: Modele, o: Occurrence, def: Definition, profondeur: number, compter: (n: number) => void = () => {}): string {
  compter(1 + Object.keys(def.contenu.sommets).length + Object.keys(def.contenu.faces).length);
  const sommets = Object.values(def.contenu.sommets)
    .map((s) => `${arrondi(s.position.x)},${arrondi(s.position.y)},${arrondi(s.position.z)}`)
    .sort()
    .join(";");
  const matieres = Object.values(def.contenu.faces)
    .filter((f) => f.materiauRecto !== undefined || f.materiauVerso !== undefined)
    .map((f) => `${f.materiauRecto ?? ""}/${f.materiauVerso ?? ""}`)
    .sort()
    .join(";");
  const imbriques = profondeur > 2 ? [] : Object.values(def.contenu.occurrences).map((x) => {
    const d = m.definitions[x.definition];
    return d ? `(${signerGroupeMur(m, x, d, profondeur + 1, compter)})` : "()";
  });
  return `${sommets}|T${o.transformation.map(arrondi).join(",")}|M${matieres}|${o.verrouille ? "V" : ""}${imbriques.length ? `|S${imbriques.sort().join("")}` : ""}`;
}

/** Extrait exclusivement les signatures directes enregistrées à la pose du mur. */
function couchesSignees(signature: string, compter: (n: number) => void): Set<string> {
  compter(1 + Math.ceil(signature.length / 128));
  const i = signature.indexOf("|S(");
  const signes = new Set<string>();
  if (i === -1) return signes;
  let debut = i + 2;
  let profondeur = 0;
  for (let k = debut; k < signature.length; k++) {
    if (signature[k] === "(") profondeur++;
    else if (signature[k] === ")") {
      if (--profondeur < 0) return new Set();
      if (profondeur === 0) {
        const signe = signature.slice(debut + 1, k);
        if (!signe || signes.has(signe)) return new Set();
        signes.add(signe);
        debut = k + 1;
      }
    }
  }
  return debut === signature.length ? signes : new Set();
}

/** La nature d'une couche ancienne exige sa signature de pose, non la seule parenté. */
export function definitionsNativesMurs(m: Modele, compter: (n: number) => void = () => {}): ReadonlySet<Id> {
  const resultat = new Set<Id>();
  const relever = (mur: Mur, d: Definition) => {
    resultat.add(d.id);
    if (!mur.couches?.length) return;
    const occurrences = Object.values(d.contenu.occurrences);
    compter(occurrences.length);
    if (occurrences.every(o => m.definitions[o.definition]?.provenanceMetre === "mur")) return;
    const signes = couchesSignees(mur.signature, compter);
    if (signes.size !== mur.couches.length) return;
    const candidats = new Map<string, Set<Id>>();
    for (const o of occurrences) {
      const couche = m.definitions[o.definition];
      if (!couche || Object.keys(couche.contenu.occurrences).length) continue;
      const signe = signerGroupeMur(m, o, couche, 1, compter);
      if (!signes.has(signe)) continue;
      const defs = candidats.get(signe) ?? new Set<Id>();
      defs.add(couche.id);
      candidats.set(signe, defs);
    }
    for (const defs of candidats.values()) if (defs.size === 1) for (const id of defs) resultat.add(id);
  };

  const aRetrouver = new Map<Id, Mur>();
  for (const mur of Object.values(m.annotations?.murs ?? {})) {
    compter(1);
    const o = m.racine.occurrences[mur.occurrence];
    const d = o && m.definitions[o.definition];
    if (d) relever(mur, d);
    else aRetrouver.set(mur.occurrence, mur);
  }
  // Les définitions sont indexées à plat : l'ID de l'occurrence annotée suffit
  // quel que soit le nombre de groupes parents. La même preuve ne regarde que
  // ses couches directes ; le parcours reste soumis au budget du métré.
  if (aRetrouver.size) for (const d of Object.values(m.definitions)) {
    compter(1);
    for (const o of Object.values(d.contenu.occurrences)) {
      compter(1);
      const mur = aRetrouver.get(o.id);
      if (!mur) continue;
      aRetrouver.delete(o.id);
      const definition = m.definitions[o.definition];
      if (definition) relever(mur, definition);
    }
    if (!aRetrouver.size) break;
  }
  return resultat;
}
