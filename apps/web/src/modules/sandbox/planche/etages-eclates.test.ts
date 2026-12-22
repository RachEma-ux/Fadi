/** Vue éclatée : historique propre à la vue, étage pris et raisons de ne pas l'évaluer. */
import { describe, expect, it } from "vitest";
import { GROUPE_TRAVERSANTS } from "@parcours/sandbox-planche-model";
import { annulerVueEclatee, deplacerEtage, ouvrirVueEclatee, reglerVueEclatee, retablirVueEclatee } from "./etages-eclates";

describe("vue éclatée — historique de la vue", () => {
  it("un déplacement est un pas ; le même réglage n'en est pas un ; annuler puis rétablir le retrouve", () => {
    const v0 = ouvrirVueEclatee(3);
    const v1 = reglerVueEclatee(v0, deplacerEtage(v0.present, "n1", { x: 2, y: 0, z: 1 }));
    expect(v1.passe).toHaveLength(1);
    expect(reglerVueEclatee(v1, { ...v1.present }).passe).toHaveLength(1);
    const v2 = annulerVueEclatee(v1);
    expect(v2.present).toEqual(v0.present);
    expect(retablirVueEclatee(v2).present).toEqual(v1.present);
    expect(annulerVueEclatee(v2).avis).toBe("rien-annuler");
  });
  it("un déplacement nul remet l'étage en place, sans trace", () => {
    const v = ouvrirVueEclatee(3);
    const e = deplacerEtage(v.present, "n1", { x: 2, y: 0, z: 0 });
    expect(deplacerEtage(e, "n1", { x: 0, y: 0, z: 0 })).toEqual(v.present);
  });
  it("les ouvrages à part ne restent pas pris quand ils rejoignent leur étage", () => {
    const v = { ...reglerVueEclatee(ouvrirVueEclatee(3), { ecart: 3, deplacements: {}, traversants: "a-part" }), pris: GROUPE_TRAVERSANTS };
    expect(reglerVueEclatee(v, { ...v.present, traversants: "avec" }).pris).toBeNull();
    expect(annulerVueEclatee(v).pris).toBeNull();
  });
});
