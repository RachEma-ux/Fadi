import { expect, it } from "vitest";
import { sourcesAdministrees } from "./administration-sources.js";
import { listerFiches } from "./fiches.js";

const ligne = (o: Record<string, unknown> = {}) => ({
  id: "src-fictive", producteur: "Producteur fictif", jeu: "Jeu fictif", territoire: "Maroc", licence: "Licence indiquée", cible_type: null, cible_fiche: null, decide_le: null, motif: null,
  couverture_preuve: null, qualite_preuve: null, droits: null, revoque_le: null, motif_revocation: null, plans: [], plans_prives: 0, plans_en_service: 0, ...o,
});
const base = (rows: unknown[]) => ({ query: async () => ({ rows }) }) as never;

it("liste les fiches livrées avec leur titre et leur licence ; toutes se relisent", () => {
  const fiches = listerFiches();
  expect(fiches.length).toBeGreaterThan(10);
  expect(new Set(fiches.map((f) => f.type))).toEqual(new Set(["terrain", "fiche-qualifiee"]));
  for (const f of fiches) expect([f.nom, f.titre.length > 3, f.titre === f.nom, f.resolue.trouvee]).toEqual([f.nom, true, false, true]);
});

it("activation : titre et licence de la fiche ; fiche disparue → inconnus, sans nom interne", async () => {
  const f = listerFiches().find((x) => x.type === "terrain")!;
  const active = { cible_type: "terrain", decide_le: "2026-05-06T08:00:00Z", motif: "Recette", couverture_preuve: "Relevé", droits: {} };
  const { sources, fiches } = await sourcesAdministrees(base([ligne({ ...active, cible_fiche: f.nom }), ligne({ ...active, cible_fiche: "fiche-disparue" }), ligne({ revoque_le: "2026-06-01T08:00:00Z", motif_revocation: "Fin d'essai" })]));
  expect(sources[0]!.activation).toMatchObject({ fiche: f.titre, licence: f.licence, qualitePreuve: null });
  expect(sources[1]!.activation).toMatchObject({ fiche: null, licence: null });
  expect(JSON.stringify(sources)).not.toContain("fiche-disparue");
  expect(sources[2]).toMatchObject({ activation: null, revocation: { motif: "Fin d'essai" } });
  expect(fiches.some((x) => x.motifs.length === 0)).toBe(true);
});
