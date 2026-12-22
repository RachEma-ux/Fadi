import { expect, it } from "vitest";
import { accord } from "./accord";

it("accord : 0 et 1 au singulier, le reste au pluriel, pluriel donné quand il ne se forme pas par un « s » final", () => {
  expect([0, 1, 2].map((n) => accord(n, "commande"))).toEqual(["0 commande", "1 commande", "2 commandes"]);
  expect([1, 3].map((n) => accord(n, "règle tenue", "règles tenues"))).toEqual(["1 règle tenue", "3 règles tenues"]);
});
