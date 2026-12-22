import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it } from "vitest";
import type { ParcoursStep } from "../../lib/api";
import { oublierSaisies, saisiePour } from "../../lib/saisie-gardee";
import { StepForm } from "./StepForm";

beforeEach(oublierSaisies);

const etape = { number: 2, title: "Règlement", form: { intro: "", fields: [{ key: "f1", label: "Zonage", type: "text" }] }, content: { fields: { f1: "Zone I" } } } as unknown as ParcoursStep;
const rendre = (readOnly: boolean) => renderToStaticMarkup(createElement(StepForm, { projectId: "p", step: etape, allSteps: [etape], onCommit: () => undefined, onEnvoyer: async () => "", onEchec: () => undefined, pending: false, readOnly }));

it("en écriture, la saisie gardée est dans le champ", () => {
  saisiePour("etape:p:2:f1", "Zone I").taper("Zone I secteur 5");
  expect(rendre(false)).toContain('value="Zone I secteur 5"');
  expect(rendre(false)).not.toContain("data-biz-non-enregistree");
});

it("passé en lecture seule, le champ montre la valeur du serveur ; la saisie non enregistrée est rappelée à part", () => {
  expect(rendre(true)).not.toContain("data-biz-non-enregistree");
  const s = saisiePour("etape:p:2:f1", "Zone I");
  s.taper("Zone I secteur 5");
  expect(rendre(true)).toContain('value="Zone I"');
  expect(rendre(true)).toContain("« Zone I secteur 5 »");
  s.taper("");
  expect(rendre(true)).toContain("Non enregistré : vous aviez vidé ce champ.");
});
