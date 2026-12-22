import { describe, expect, it, vi } from "vitest";
import { menuPlus, repartir } from "./BandeauRepliable";
import type { ActionBarre } from "./BarreActions";

const picto = "annuler" as const;
const action = (id: string, plus: Partial<ActionBarre> = {}): ActionBarre => ({ id, picto, libelle: id, onClick: () => undefined, ...plus });
const groupes = [[action("annuler"), action("retablir"), action("repeter-commande")], [action("cadrer"), action("zoom")]];
const ids = (l: readonly ActionBarre[]) => l.map((a) => a.id);

describe("bandeau repliable", () => {
  it("replie Zoom d'abord, Annuler en dernier, sans perdre de commande", () => {
    expect(ids(repartir(groupes, 0).repliees)).toEqual([]);
    expect(ids(repartir(groupes, 1).repliees)).toEqual(["zoom"]);
    expect(ids(repartir(groupes, 4).restent.flat())).toEqual(["annuler"]);
    for (let n = 0; n <= 6; n++) {
      const { restent, repliees } = repartir(groupes, n);
      expect([...ids(restent.flat()), ...ids(repliees)].sort()).toEqual(ids(groupes.flat()).sort());
    }
  });
  it("garde l'état et le geste de chaque commande dans « Plus »", () => {
    const geste = vi.fn();
    const [e] = menuPlus([action("zoom", { pressed: true, disabled: true, onClick: geste })]).entrees;
    expect(e).toMatchObject({ genre: "commande", id: "plus-zoom", coche: true, disabled: true });
    if (e?.genre === "commande") e.onClick();
    expect(geste).toHaveBeenCalledOnce();
  });
});
