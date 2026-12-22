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
  expect(attributsRaccourci("Ctrl+Maj+Espace, Maj+I, Y")).toMatchObject({ "aria-keyshortcuts": "Control+Shift+Space Shift+I Y" });
  expect(attributsRaccourci("Ctrl+Maj+Espace, Maj+I, Y")).toHaveProperty("title");
  expect(attributsRaccourci(null)).toEqual({});
});
