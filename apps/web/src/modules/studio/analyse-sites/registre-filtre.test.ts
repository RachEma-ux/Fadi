import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apresRecherche, filtrerRegistre, qualifierReference, retenirReference, type CoucheSource, type ReferencesEtude } from "./references-etude";

/** L16-5.4 · Un filtre du registre des sources ne retire pas une source déjà retenue. */
const version = { id: "version-1", revision: "1".repeat(64) };
const couche: CoucheSource = {
  id: "couche-1", titre: "Couche de recette",
  version: {
    id: version.id, empreinte: version.revision, libelle: "Version 1", etat: "publiee",
    droits: { consultation: "autorise", stockage: "autorise", export: "refuse" },
    source: { titre: "Source de recette" },
  },
};
const retenue = { id: "version-0", titre: "Source déjà retenue", empreinte: "0".repeat(64) };
const aQualifier = { id: "fiche-documentaire", titre: "Fiche à qualifier", empreinte: "registre" };
const etat: ReferencesEtude = { references: [retenue, aQualifier], sources: [{ id: retenue.id, revision: retenue.empreinte }] };
const fiches = [
  { id: "f1", jeu_ou_service: "Cadastre", producteur: "Office A" },
  { id: "f2", jeu_ou_service: "Bruit routier", producteur: "Office B" },
];

describe("L16-5.4 · filtre du registre des sources", () => {
  it("le filtre ne réduit que les propositions du registre, jamais les références retenues", () => {
    const avant = structuredClone(etat);
    expect(filtrerRegistre(fiches, "  BRUIT ").map(f => f.id)).toEqual(["f2"]);
    expect(filtrerRegistre(fiches, "zzz")).toEqual([]);
    expect(filtrerRegistre(fiches, "")).toEqual(fiches);
    expect(etat).toEqual(avant);
  });

  it("une nouvelle recherche annule le choix « Référence à qualifier » : retenir ajoute, sans remplacer une source sans rapport", () => {
    const suite = apresRecherche("bruit");
    expect(suite).toEqual({ recherche: "bruit", departs: [0], selection: "", ancienne: "" });
    const qualifiee = qualifierReference({ coucheId: couche.id, source: version }, couche)!;
    const apres = retenirReference(etat, qualifiee, suite.ancienne || undefined);
    expect(apres.references.map(r => r.id)).toEqual([retenue.id, aQualifier.id, version.id]);
    // Sans l'annulation, la référence à qualifier aurait été remplacée par cette source sans rapport.
    expect(retenirReference(etat, qualifiee, aQualifier.id).references.map(r => r.id)).toEqual([retenue.id, version.id]);
  });

  it("le champ de recherche passe par apresRecherche et ne modifie jamais les références de l'étude", () => {
    const source = readFileSync(new URL("./PanneauReferences.tsx", import.meta.url), "utf8");
    const champ = source.match(/<input type="search" value=\{recherche\} onChange=\{event => \{[\s\S]*?\}\} \/>/)?.[0] ?? "";
    expect(champ).toMatch(/apresRecherche\(event\.target\.value\)/);
    expect(champ).toMatch(/setAncienne\(suite\.ancienne\)/);
    expect(champ).not.toMatch(/modifier\(/);
    expect(source).toMatch(/const fiches = registre\.etat === "prete" \? filtrerRegistre\(registre\.valeur, recherche\) : \[\];/);
    expect(source).toMatch(/\{etat\.references\.map\(ref => \(/);
  });
});
