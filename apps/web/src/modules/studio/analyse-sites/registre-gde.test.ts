import { readFileSync } from "node:fs";
import { diagrammeZone } from "@parcours/geodata-model";
import { expect, it } from "vitest";
import { projeterRegistreGde, sourceRegistreGde } from "../../../../scripts/generer-registre-gde";
import { disponibiliteGde, estSituationGde, registreGde } from "./registre-gde";

it("conserve les 36 fiches et toutes les colonnes de la matrice documentaire", () => {
  expect(registreGde).toEqual(projeterRegistreGde(readFileSync(sourceRegistreGde, "utf8")));
  expect(registreGde).toHaveLength(36);
  expect(registreGde.filter(estSituationGde)).toHaveLength(1);
  expect(registreGde.every(fiche => fiche.idCanonique === null)).toBe(true);
  expect(new Set(registreGde.map(({ domaine, famille }) => JSON.stringify([domaine, famille]))).size).toBe(36);
});

const situation = registreGde.find(estSituationGde)!;
const zone = { id: "zone-recette", revision: "7" };
const plan = diagrammeZone({
  id: zone.id,
  revision: 7,
  geometrie: { type: "Polygon", coordinates: [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]] },
})!;

it("rend disponible uniquement le plan réel de Situation pour le couple retenu", () => {
  expect(plan).not.toBeNull();
  expect(disponibiliteGde(situation, { vue: "Plan 2D", zone, plan })).toEqual({ etat: "disponible", plan });
  expect(registreGde.filter(fiche => !estSituationGde(fiche)).map(fiche =>
    disponibiliteGde(fiche, { vue: "Plan 2D", zone, plan }),
  )).toEqual(Array(35).fill({ etat: "indisponible", motif: "gabarit-non-atteste" }));
});

it("explique une vue non prise en charge, une zone absente ou un contour non disponible", () => {
  expect(disponibiliteGde(situation, { vue: "Coupe", zone, plan }))
    .toEqual({ etat: "indisponible", motif: "vue-non-prise-en-charge" });
  // L'axonométrie dessine le même contour, vu de biais.
  expect(disponibiliteGde(situation, { vue: "Axonométrie", zone, plan })).toEqual({ etat: "disponible", plan });
  expect(disponibiliteGde(situation, { vue: "Plan 2D", zone: null, plan }))
    .toEqual({ etat: "indisponible", motif: "zone-non-retenue" });
  expect(disponibiliteGde(situation, { vue: "Plan 2D", zone, plan: null }))
    .toEqual({ etat: "indisponible", motif: "plan-indisponible" });
});

it.each([{ ...zone, revision: "8" }, { ...zone, revision: "07" }, { ...zone, id: "autre-zone" }])(
  "écarte le contour associé à un autre couple : %j",
  autre => {
    expect(disponibiliteGde(situation, { vue: "Plan 2D", zone: autre, plan }))
      .toEqual({ etat: "indisponible", motif: "revision-zone-differente" });
  },
);
