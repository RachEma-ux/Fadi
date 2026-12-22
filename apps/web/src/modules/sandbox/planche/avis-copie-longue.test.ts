import { expect, it } from "vitest";
import { copieAuDela } from "./avis-copie-longue";
import { attributsRaccourci } from "./outils-planche";

it("signale seulement une copie hors réseau au-delà du plafond", () => {
  const creeLe = "2026-01-01T00:00:00.000Z";
  expect(copieAuDela({ creeLe, copieJusqua: null })).toBe(false);
  expect(copieAuDela({ creeLe })).toBe(false);
  expect(copieAuDela({ creeLe, copieJusqua: "2026-01-31T00:00:00.000Z" })).toBe(false);
  expect(copieAuDela({ creeLe, copieJusqua: "2026-01-31T00:00:01.000Z" })).toBe(true);
});

it("dit le raccourci dans l'infobulle et aux aides techniques", () => {
  expect(attributsRaccourci("Ctrl+Alt+Maj+9")).toMatchObject({ "aria-keyshortcuts": "Control+Alt+Shift+9" });
  // Une suite de touches n'est pas un accord : l'infobulle seule la dit.
  expect(attributsRaccourci("Ctrl+Maj+Espace, Maj+I, Y")).toEqual({ title: "Ctrl+Maj+Espace, Maj+I, Y" });
  expect(attributsRaccourci(null)).toEqual({});
});
