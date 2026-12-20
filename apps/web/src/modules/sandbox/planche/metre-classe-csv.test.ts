import { expect, it } from "vitest";
import type { RapportMetreClasse } from "@parcours/sandbox-planche-model";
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
  const csv = csvMetreClasse(r);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('"Catégorie";"\' =FORMULE";"\'-42";"Volume ""V""";"m³";"";"1";"0";"Non évaluée";"Volume : support non solide"\r\n');
  expect(csv).toContain('"m²";"28,4";"3";"2";"Partielle";"1 exclus"\r\n');
  expect(csv).toContain('"Non classés";"";"";"";"u";"2";"2";"";"Non classés";""\r\n');
  expect(csv).toContain('"Hors classement";"Sans identité d’occurrence"\r\n');
});
