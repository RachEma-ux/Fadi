import { expect, it } from "vitest";
import { celluleTexteCsvChiffrage, type BilanMurs, type RapportMetreClasse } from "@parcours/sandbox-planche-model";
import { csvMetreClasse } from "./metre-classe-csv";

it("CSV français : unités séparées, quantité absente vide, distinction non classés, injection tableur neutralisée", () => {
  const m2 = { unite: "m²", quantite: "28.4", objets: 3, evalues: 2 } as const;
  const m3 = { unite: "m³", quantite: null, objets: 1, evalues: 0 } as const;
  const r: Extract<RapportMetreClasse, { ok: true }> = {
    ok: true, geometrieNue: true, orphelins: [["o1"]], nonClasses: { chemins: [["o2"], ["o3"]], parUnite: [m2] },
    lots: [{ lot: " =FORMULE", sousTotaux: [m2, m3], lignes: [{
      categorie: { id: "c", lot: " =FORMULE", codeOuvrage: "-42", libelle: 'Volume "V"', unite: "m³" },
      couverture: m3, objets: [{ chemin: ["o4"], unite: "m³", quantite: null, motif: "non-solide" }],
    }] }],
  };
  const csv = csvMetreClasse(r, null);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('"Catégorie";"\' =FORMULE";"\'-42";"Volume ""V""";"m³";"";"1";"0";"Non évaluée";"Volume : support non solide";""\r\n');
  expect(csv).toContain('"m²";"28,4";"3";"2";"Partielle";"1 non évalué";""\r\n');
  expect(csv).toContain('"Non classés";"";"";"";"u";"2";"2";"";"Non classés";"";""\r\n');
  expect(csv).toContain('"Hors classement";"Sans identité d’occurrence";""\r\n');
});

it.each(["＝A", " ＋42", "－1", "＠CALCUL"])("neutralise le préfixe pleine largeur %s comme Chiffrage", (valeur) => {
  const couverture = { unite: "m²", quantite: null, objets: 1, evalues: 0 } as const;
  const r = { ok: true, geometrieNue: false, orphelins: [], nonClasses: { chemins: [], parUnite: [] },
    lots: [{ lot: valeur, sousTotaux: [couverture], lignes: [{
      categorie: { id: "c", lot: valeur, codeOuvrage: valeur, libelle: valeur, unite: "m²" },
      couverture, objets: [{ chemin: ["i"], unite: "m²", quantite: null, motif: "surface-mur-non-qualifiee" }],
    }] }],
  } as const;
  const cell = celluleTexteCsvChiffrage(valeur);
  expect(cell).toBe("'" + valeur);
  expect(csvMetreClasse(r, null)).toContain(`"Catégorie";"${cell}";"${cell}";"${cell}";"m²";"";"1";"0";"Non évaluée";"Surface de mur non qualifiée"`);
});

it("laisse la quantité vide et explique la provenance non prouvée", () => {
  const couverture = { unite: "m²", quantite: null, objets: 1, evalues: 0 } as const;
  const csv = csvMetreClasse({ ok: true, geometrieNue: false, orphelins: [], nonClasses: { chemins: [["a"], ["b"]], parUnite: [], sansSurface: [{ motif: "provenance-non-prouvee", n: 2 }] },
    lots: [{ lot: "Lot", sousTotaux: [couverture], lignes: [{
      categorie: { id: "c", lot: "Lot", codeOuvrage: "P", libelle: "Plateau", unite: "m²" },
      couverture, objets: [{ chemin: ["i"], unite: "m²", quantite: null, motif: "provenance-non-prouvee", toutesFaces: 12.5 }],
    }] }],
  }, null);
  expect(csv).toContain('"Plateau";"m²";"";"1";"0";"Non évaluée";"Surface non évaluée : provenance non prouvée";"12,5"');
  expect(csv).toContain('"Quantité non classée";"";"";"";"m²";"";"2";"0";"Non évaluée";"Surface non évaluée : provenance non prouvée"');
});

it("murs : définition et seuil saisis, détail, et raison des murs absents du total", () => {
  const couverture = { unite: "m²", quantite: "28.44", objets: 4, evalues: 2 } as const;
  const murs: BilanMurs = {
    evalues: 2, surface: 28.44, deduites: { n: 1, surface: 2.52 }, nonDeduites: { n: 1, surface: 1.2 }, sansMesure: 1,
    exterieurs: { n: 1, surface: 20.4 }, interieurs: { n: 0, surface: 0 }, nonPrecises: { n: 1, surface: 8.04 }, recouverts: { n: 2, surface: 0.09 }, coins: { n: 4, surface: 1.2 }, sansTrace: 3,
    nonEvalues: [{ motif: "geometrie-modifiee", n: 2 }],
  };
  const r: Extract<RapportMetreClasse, { ok: true }> = { ok: true, geometrieNue: false, orphelins: [], nonClasses: { chemins: [["a"]], parUnite: [], murs: { ...murs, evalues: 0, surface: 0, nonEvalues: [{ motif: "murs-superposes", n: 1 }] } },
    lots: [{ lot: "Lot", sousTotaux: [couverture], lignes: [{ categorie: { id: "c", lot: "Lot", codeOuvrage: "M", libelle: "Murs", unite: "m²" }, couverture, objets: [], murs }] }] };
  const csv = csvMetreClasse(r, 2);
  expect(csv).toContain('"Surface des murs";"Lot";"M";"Une face, à l\'axe du mur, baies de 2 m² et plus déduites";"m²";"28,44";"4";"2";"Partielle";"";""\r\n');
  expect(csv).toContain('"Détail des murs";"Lot";"M";"Baies non déduites";"m²";"1,2";"1";"1";"Évaluée";"";""\r\n');
  expect(csv).toContain('"Détail des murs";"Lot";"M";"Côté non précisé dans le modèle";"m²";"8,04";"1";"1";"Évaluée";"";""\r\n');
  expect(csv).toContain('"Murs non évalués";"Lot";"M";"Absents du total";"m²";"";"2";"0";"Non évaluée";"Surface non évaluée :');
  expect(csv).toContain('"Murs non évalués";"Non classés";"";"Absents du total";"m²";"";"1";"0";"Non évaluée";"Surface non évaluée : murs qui se recouvrent sur plus de 3 %, ou trop nombreux pour être comparés";""\r\n');
  expect(csv).toContain('"Détail des murs";"Lot";"M";"Coins d\'équerre communs, comptés une seule fois et partagés entre les murs";"m²";"1,2";"4";"4";"Évaluée";"";""\r\n');
  expect(csv).toContain('"Détail des murs";"Lot";"M";"Murs qui se recouvrent, comptés deux fois (jusqu\'à 3 % de leur surface)";"m²";"0,09";"2";"2";"Évaluée";"";""\r\n');
  expect(csv).toContain("Tracé absent du fichier, longueur déduite de la forme (au moins 3 fois l'épaisseur, limite choisie par Fadi)\";\"u\";\"3\"");
  expect(csvMetreClasse(r, null)).toContain("Une face, à l'axe du mur, baies déduites\"");
});
