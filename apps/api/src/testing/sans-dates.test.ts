import { describe, expect, it } from "vitest";
import { sansDates } from "./sans-dates.js";

/** Le motif de `projet-contenus.test.ts` : nom du projet, latitude 33.7654321, longitude -7.1234567. */
const INTERDIT = /Villa|33\.76|7\.12|objets/;
const reponse = (plus: object = {}) => JSON.stringify({ contenus: [{ nom: "", modifieLe: "2027-01-02T12:31:37.128Z", creeLe: "2027-01-02T12:31:33.765Z", ...plus }] });

describe("sansDates", () => {
  it("une date dont les secondes ressemblent à une position ne compte pas", () => {
    expect(reponse()).toMatch(INTERDIT);
    expect(sansDates(reponse())).not.toMatch(INTERDIT);
    for (const d of ["2027-01-02T12:31:07.128Z", "2027-01-02T12:31:37.128+01:00", "2027-01-02T12:31:37.128456Z"]) expect(sansDates(d), d).toBe("<date>");
  });

  it("une vraie position, un nom ou la clé interdite sont toujours vus, à côté d'une date comme seuls", () => {
    for (const plus of [{ longitude: -7.1234567 }, { longitude: 7.12 }, { latitude: 33.7654321 }, { nom: "Villa 33.7654321, -7.1234567" }, { nom: "Villa" },
      { refus: { objets: [] } }, { nom: "2027-01-02T12:31:37.128Z 7.1234567" }, { nom: "2027-01-02T12:31:37.128Z7.1234567" }, { nom: "12:31:37.128" }]) {
      expect(sansDates(reponse(plus)), JSON.stringify(plus)).toMatch(INTERDIT);
    }
  });
});
