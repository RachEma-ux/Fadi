import { expect, it } from "vitest";
import type { ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { motifSansReference, situationLue } from "./situation-etude";
import composant from "./SituationEtude.tsx?raw";

const zone = (id: string) => ({ id, revision: 2, nature: "zone", etat: "archivee" }) as unknown as ZoneGeoData;
const motif = (reponse: Parameters<typeof situationLue>[0]) => {
  const lue = situationLue(reponse, { id: "z-etude", revision: "1" });
  expect(lue.resultat.etat).toBe("reference-indisponible");
  return motifSansReference(lue);
};

it("zone absente d'une liste limitée aux plus récentes : dite hors de la liste, pas indisponible (G7-023)", () => {
  expect(motif({ zones: [zone("autre")], tronque: true })).toBe(P.zoneHorsListe);
  // Liste entière, ou zone présente mais archivée : la référence est bien indisponible.
  expect(motif({ zones: [zone("autre")], tronque: false })).toBe(P.referenceIndisponible);
  expect(motif({ zones: [zone("autre")] })).toBe(P.referenceIndisponible);
  expect(motif({ zones: [zone("z-etude")], tronque: true })).toBe(P.referenceIndisponible);
  expect(motif({})).toBe(P.referenceIndisponible);
  expect(motifSansReference(null)).toBe(P.referenceIndisponible);
});

it("l'écran Situation affiche ce motif", () => {
  expect(composant).toContain("motif = motifSansReference(resultat ? lecture : null);");
});
