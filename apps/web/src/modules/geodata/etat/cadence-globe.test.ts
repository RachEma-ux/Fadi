import { expect, it, vi } from "vitest";
import { surveillerCadenceGlobe } from "./cadence-globe";

it("suspend au troisième pas lent consécutif, en tenant compte de la durée réelle", () => {
  const pause = vi.fn();
  const cadence = surveillerCadenceGlobe(pause);
  cadence.debutPas()(18, 950);
  cadence.debutPas()(19, 950); // exactement 20 images/s
  cadence.debutPas()(18, 950);
  cadence.debutPas()(20, 1100);
  expect(pause).not.toHaveBeenCalled();
  const fin = cadence.debutPas();
  cadence.debutPas(); // le moteur est encore occupé, le pas lent en cours reste mesurable
  fin(10, 960);
  fin(10, 960);
  expect(pause).toHaveBeenCalledTimes(1);
});

it("oublie une série interrompue et ignore la fin tardive de l’ancien pas", () => {
  const pause = vi.fn();
  const cadence = surveillerCadenceGlobe(pause);
  cadence.debutPas()(1, 1000);
  cadence.debutPas()(2, 1000);
  const ancien = cadence.debutPas();
  cadence.interrompre();
  ancien(3, 1000);
  cadence.debutPas()(4, 1000);
  cadence.debutPas()(5, 1000);
  expect(pause).not.toHaveBeenCalled();
});
