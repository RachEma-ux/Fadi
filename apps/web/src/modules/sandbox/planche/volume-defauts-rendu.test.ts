import { Group } from "three";
import { describe, expect, it, vi } from "vitest";
import { VuePlanche } from "./vue-planche";

const v = (x: number, y: number, z: number) => ({ x, y, z });
describe("F04.3 — même groupe de surlignage natif que F06", () => {
  it("pose le segment courant, le remplace puis efface sans laisser de ligne fantôme", () => {
    const groupeSolide = new Group(), rendre = vi.fn();
    const vue = { groupeSolide, rendre } as unknown as VuePlanche;
    const poser = (a: Parameters<VuePlanche["poserDefautsSolide"]>[0], courant?: Parameters<VuePlanche["poserDefautsSolide"]>[1]) =>
      VuePlanche.prototype.poserDefautsSolide.call(vue, a, courant);
    const relire = () => VuePlanche.prototype.defautVolumeCourantAffiche.call(vue);
    const bord = [v(13, 6, 4), v(14, 6, 4)] as const;
    const multiple = [v(13, 6, 4), v(13, 7, 4)] as const;
    poser({ bords: [bord], multiples: [multiple] }, bord);
    expect(relire()).toEqual([13, 6, 4, 14, 6, 4]);
    expect(groupeSolide.children.map(x => x.name)).toEqual(["bords", "multiples", "defaut-volume-courant"]);
    poser({ bords: [bord], multiples: [multiple] }, multiple);
    expect(relire()).toEqual([13, 6, 4, 13, 7, 4]);
    expect(groupeSolide.children).toHaveLength(3);
    poser({ isolees: [bord] }); // F06 reprend la couche sans laisser le défaut F04.
    expect(relire()).toBeNull();
    expect(groupeSolide.children.map(x => x.name)).toEqual(["isolees"]);
    poser(null);
    expect(relire()).toBeNull();
    expect(groupeSolide.children).toHaveLength(0);
    expect(rendre).toHaveBeenCalledTimes(4);
  });
});
