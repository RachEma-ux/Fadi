import { LIMITES_IMPORT, type ObjetImporte } from "@parcours/geodata-model";

type Preuve = NonNullable<ObjetImporte["integriteDocumentaire"]>;
export type MotifDocumentaire = Exclude<Preuve, "intact"> | "integrite_non_prouvee" | "fin_validite_masquee";

/** Seul le validateur qui a vu l'original peut attester une ligne. Ni propriété GeoJSON
 * ni rang dans une requête SQL : la clé est celle calculée pour l'insertion de l'objet. */
export function controlesDocumentaires(controles: Record<string, unknown>, objets: readonly ObjetImporte[], codes: readonly string[]) {
  const resultat = { ...controles };
  delete resultat.integriteDocumentaire;
  const preuves: Record<string, Preuve> = Object.create(null);
  objets.forEach((objet, i) => {
    if (objet.integriteDocumentaire) preuves[codes[i]!] = objet.integriteDocumentaire;
  });
  if (Object.keys(preuves).length) resultat.integriteDocumentaire = preuves;
  return resultat;
}

export interface CandidatDocumentaire {
  code: string;
  p: Record<string, unknown> | null;
  motif: MotifDocumentaire | null;
}

export interface CandidatStocke extends CandidatDocumentaire {
  preuve: string | null;
  nombre: number;
  incomplet: boolean;
}

/** Avant la preuve par objet, les rapports ne signalaient pas les coupes de texte.
 * Un diagnostic d'attribut ignoré porte un rang, exploitable uniquement en import privé.
 * Les codes de référence sont libres, sans correspondance garantie avec les rangs. */
export function verifierIntegrite(privee: boolean, diagnostics: unknown, objets: CandidatStocke[], geopackage = false): CandidatDocumentaire[] {
  const maxTexte = privee ? LIMITES_IMPORT.longueurTexte : 2000;
  const maxChamps = privee ? LIMITES_IMPORT.proprietes : 200;
  const suspects = new Set<string>();
  // Le lecteur GeoPackage historique retirait les attributs binaires avant tout diagnostic.
  let perteSansRang = geopackage;
  if (Array.isArray(diagnostics)) {
    for (const d of diagnostics) {
      if (d?.code !== "proprietes-ignorees") continue;
      if (privee && Number.isSafeInteger(d.objet) && d.objet >= 0) suspects.add(String(d.objet + 1));
      else perteSansRang = true;
    }
  }
  return objets.map(({ code, p, motif, preuve, nombre, incomplet }) => {
    let cause = motif;
    if (preuve === "champ_documentaire_perdu" || preuve === "texte_documentaire_tronque") cause = preuve;
    else if (!cause && preuve !== "intact") {
      // Les seuils de l'import portent sur les unités UTF-16, comme String.slice.
      const coupePossible = p && Object.values(p).some(v => typeof v === "string" && v.length >= maxTexte);
      const pertePossible = incomplet && (perteSansRang || suspects.has(code) ||
        (!Array.isArray(diagnostics) && nombre >= maxChamps));
      if (coupePossible || pertePossible || preuve != null) cause = "integrite_non_prouvee";
    }
    return { code, motif: cause, p: cause ? null : p };
  });
}
