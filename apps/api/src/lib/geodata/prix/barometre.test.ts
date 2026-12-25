import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { correspondancesFeenwayDuDossier } from "../correspondances.js";
import { empreinteAttendue } from "../empreinte-fiche.js";
import { lirePrixPublies, rattacherAgregats } from "./agregats.js";
import { verifierBarometre, vueVerificationBarometre } from "./barometre.js";

const lire = (f: string) => readFileSync(new URL("../../../../../../docs/geodata/sources/" + f, import.meta.url));
const C = correspondancesFeenwayDuDossier(fileURLToPath(new URL("../../../../../../docs/geodata/sources/", import.meta.url)));
const registre = lire("prix/prix-sources.json");
const fiche = lire("feenway-barometre-casablanca.json");
const f = JSON.parse(fiche.toString());
const annexe = lire(f.version.annexes.prixPublies.fichier);
const objets = JSON.parse(lire(f.version.fichier).toString()).features.map(
  ({ properties: p }: { properties: { code: string; ville_source: string } }) => ({ code: p.code, villeSource: p.ville_source }));
const lignes = rattacherAgregats(lirePrixPublies(annexe.toString(), f.version.libelle, C!).agregats, objets);
const edition = {
  cle: "feenway-barometre", statut: "active", produit: "agregat-publie", fiche_geodata: f.cle,
  registre, fiche, annexe, jour: "2026-12-20", empreinte_registre: createHash("sha256").update(registre).digest("hex"),
  version: "temoin-g24", empreinte: empreinteAttendue(f), droits: f.version.droits, objets, lignes,
};
const verifier = (delta: Partial<typeof edition>) => verifierBarometre({ ...edition, ...delta }, "export", C);

it("G24 conserve les prix affichés, la précision et les quartiers sans polygone", () => {
  const r = verifier({});
  expect(r.etat).toBe("qualifie");
  if (r.etat !== "qualifie") throw new Error(r.motif);
  expect(r.nature).toBe("prix affichés");
  expect(r.lignes).toHaveLength(66);
  expect(r.lignes.filter(l => l.etatRattachement === "exact")).toHaveLength(16);
  expect(r.lignes.filter(l => l.niveauGeo === "quartier-commercial" && l.codeRattache === null)).toHaveLength(50);
  expect(r.lignes.filter(l => l.prixM2 === null && l.prixM2Approximatif === null)).toHaveLength(3);
  expect(r.lignes.some(l => l.prixMedianApproximatif)).toBe(true);
});

it("G24 écarte un écart de médiane, d'effectif, de période ou de rattachement", () => {
  for (const delta of [{ prixMedian: "0.01" }, { nombreAnnonces: lignes[0]!.nombreAnnonces + 1 },
    { periodeFin: "2000-01-01" }, { codeRattache: "errone" }]) {
    expect(verifier({ lignes: [{ ...lignes[0]!, ...delta }, ...lignes.slice(1)] })).toMatchObject({ etat: "bloque", valeur: null });
  }
  expect(verifier({ lignes: lignes.slice(1) }).etat).toBe("bloque");
});

it("G24 bloque les autres produits, la revue échue, un droit inconnu et les archives modifiées", () => {
  for (const delta of [{ cle: "avito" }, { produit: "observations" }, { statut: "suspendue" },
    { jour: "2027-01-31" }, { droits: { ...edition.droits, export: "inconnu" } },
    { empreinte: "a".repeat(64) }, { annexe: Buffer.concat([annexe, Buffer.from(" ")]) }]) {
    expect(verifier(delta)).toMatchObject({ etat: "bloque", valeur: null });
  }
});

it("B5 sert le verdict et ses preuves sans aucun montant", () => {
  const ed = { libelle: "Baromètre", publieeLe: "2026-11-01" };
  const vue = vueVerificationBarometre(verifier({}), ed);
  expect(vue).toMatchObject({ etat: "qualifie", source: "feenway-barometre", version: "temoin-g24", lignes: 66, edition: ed });
  if (vue.etat !== "qualifie") throw new Error(vue.motif);
  expect(vue.licence).toBeTruthy();
  expect(vue.attribution).toBeTruthy();
  expect(JSON.stringify(vue)).not.toMatch(/prixMedian|prixM2/);
  expect(vueVerificationBarometre(verifier({ annexe: Buffer.from("x") }), null)).toEqual({ etat: "bloque", motif: "edition", edition: null });
});

it("CPT-329 : sans tables de correspondance en base, le baromètre est bloqué, rien n'est deviné", () => {
  expect(verifierBarometre(edition, "export", null)).toMatchObject({ etat: "bloque", motif: "correspondances", valeur: null });
});
