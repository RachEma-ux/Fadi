import { describe, expect, it } from "vitest";
import type { Composition } from "@parcours/geodata-model";
import { disponibiliteComplete, disponibiliteDeVersion, versionsAVerifier, type EtatVersionRecu } from "./etats-versions";

const couche = (coucheId: string, versionId: string) => ({ coucheId, versionId }) as Composition["couches"][number];
const compo = (...c: Composition["couches"]) => ({ couches: c }) as unknown as Composition;

describe("B2 · états des versions d'une carte ouverte", () => {
  it("ne demande que les versions sans disponibilité connue, par paquets de 20", () => {
    const c = compo(couche("a", "v1"), couche("b", "v2"), couche("c", "v2"));
    expect(versionsAVerifier(c, { a: { etat: "disponible", versionPlusRecente: null } }, new Map())).toEqual([["v2"]]);
    const lues = new Map<string, EtatVersionRecu>([["v2", { id: "v2", etat: "inconnue" }]]);
    expect(versionsAVerifier(c, {}, lues)).toEqual([["v1"]]);
    const grande = compo(...Array.from({ length: 45 }, (_, i) => couche(`c${i}`, `v${i}`)));
    expect(versionsAVerifier(grande, {}, new Map()).map((p) => p.length)).toEqual([20, 20, 5]);
  });

  it("dit une version plus récente, un retrait avec son motif, ou une couche inaccessible", () => {
    expect(disponibiliteDeVersion({ id: "v", etat: "publiee", versionPlusRecente: "v9" })).toEqual({ etat: "disponible", versionPlusRecente: "v9" });
    expect(disponibiliteDeVersion({ id: "v", etat: "retiree", motifRetrait: "erreur de source" })).toEqual({ etat: "retiree", motif: "Version retirée : erreur de source" });
    expect(disponibiliteDeVersion({ id: "v", etat: "inconnue" }).etat).toBe("inaccessible");
  });

  it("la carte enregistrée fait foi pour ses couches ; les autres prennent la version lue", () => {
    const c = compo(couche("a", "v1"), couche("b", "v2"), couche("d", "v4"));
    const lues = new Map<string, EtatVersionRecu>([["v1", { id: "v1", etat: "retiree", motifRetrait: "x" }], ["v2", { id: "v2", etat: "publiee", versionPlusRecente: "v3" }]]);
    const r = disponibiliteComplete(c, { a: { etat: "disponible", versionPlusRecente: null } }, lues);
    expect(r["a"]).toEqual({ etat: "disponible", versionPlusRecente: null });
    expect(r["b"]).toEqual({ etat: "disponible", versionPlusRecente: "v3" });
    expect(r["d"]).toBeUndefined();
  });
});
