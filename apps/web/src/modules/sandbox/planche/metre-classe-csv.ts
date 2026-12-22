import { celluleTexteCsvChiffrage as texte, type RapportMetreClasse } from "@parcours/sandbox-planche-model";

// Les textes saisis ne doivent jamais devenir des formules de tableur.
const citer = (v: string) => `"${v.replace(/"/g, '""')}"`;
const quantite = (v: string | null) => v?.replace(".", ",") ?? "";
const motif = { "non-solide": "Volume : support non solide", chevauchement: "Chevauchement parent-enfant", "grandeur-absente": "Grandeur absente",
  "provenance-non-prouvee": "Surface non évaluée : provenance non prouvée",
  "surface-mur-non-qualifiee": "Surface de mur non qualifiée",
  "orientation-incoherente": "Volume : orientation des faces incohérente",
  "relation-coques-non-qualifiee": "Volume : relation entre les coques non qualifiée" } as const;

export function csvMetreClasse(r: Extract<RapportMetreClasse, { ok: true }>): string {
  const lignes: string[][] = [["Type", "Lot", "Code ouvrage", "Libellé", "Unité", "Quantité", "Objets", "Évalués", "État", "Motif", "Définition"]];
  const etat = (evalues: number, objets: number) => objets === 0 ? "Sans objet" : evalues === 0 ? "Non évaluée" : evalues < objets ? "Partielle" : "Évaluée";
  for (const lot of r.lots) {
    for (const l of lot.lignes) {
      const c = l.categorie;
      const v = l.couverture;
      const motifs = [...new Set(l.objets.flatMap(o => o.motif ? [motif[o.motif]] : []))].join(" / ");
      lignes.push(["Catégorie", texte(lot.lot), texte(c.codeOuvrage), texte(c.libelle), v.unite, quantite(v.quantite),
        String(v.objets), String(v.evalues), etat(v.evalues, v.objets), motifs]);
    }
    for (const v of lot.sousTotaux) lignes.push(["Sous-total", texte(lot.lot), "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), v.evalues < v.objets ? `${v.objets - v.evalues} exclus` : ""]);
  }
  if (r.nonClasses.chemins.length) {
    lignes.push(["Non classés", "", "", "", "u", String(r.nonClasses.chemins.length), String(r.nonClasses.chemins.length), "", "Non classés", ""]);
    for (const v of r.nonClasses.parUnite) if (v.unite !== "u") lignes.push(["Quantité non classée", "", "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), ""]);
    const n = r.nonClasses.sansProvenance;
    if (n) lignes.push(["Quantité non classée", "", "", "", "m²", "", String(n), "0", "Non évaluée", motif["provenance-non-prouvee"]]);
  }
  if (r.geometrieNue) lignes.push(["Géométrie nue", "", "", "", "", "", "", "", "Hors classement", "Sans identité d’occurrence"]);
  if (r.orphelins.length) lignes.push(["Affectations orphelines", "", "", "", "", "", String(r.orphelins.length), "", "Hors classement", "Occurrence absente"]);
  return "\uFEFF" + lignes.map((l, i) => (i ? [...l, l[4] === "m²" ? "Surface de toutes les faces" : ""] : l).map(citer).join(";")).join("\r\n") + "\r\n";
}
