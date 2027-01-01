import { describe, expect, it } from "vitest";
import { nordPourK1 } from "../../modules/sandbox/planche/nord-k1";
import { comparerSiteK1 } from "./comparaison-k1";

describe("nord de la Planche dans la comparaison d'un relief", () => {
  it("un site sans nord : le 0° des ombres n'est pas transmis, le relief est « non comparé » avec le motif nord", () => {
    const lieu = { latitude: 33, longitude: -7, nord: 0 };
    const nord = nordPourK1(lieu, "p:0", null, { position: lieu, observations: { nord: null } });
    expect(nord).toBeNull();
    const document = { origine: { lon: -7, lat: 33 }, nord: 0, zero: null } as Parameters<typeof comparerSiteK1>[0];
    const dessin = { longitude: -7, latitude: 33, zero: null, systemeVertical: null };
    expect(comparerSiteK1(document, { ...dessin, nord }, null)).toEqual({ etat: "site-non-compare", manques: ["nord"] });
    expect(comparerSiteK1(document, { ...dessin, nord: 0 }, null)).toEqual({ etat: "conforme" });
  });
});
