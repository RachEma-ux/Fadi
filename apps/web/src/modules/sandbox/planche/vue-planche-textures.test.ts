/**
 * Revue de Dot sur #736 (F12, lot 7b) : une image partagée par plusieurs lots de rendu (tailles, coloris) est résolue une
 * seule fois, au plus grand besoin de tous les lots ; une réponse périmée n'est pas posée. Les méthodes réelles de la vue
 * sont appelées sur un objet minimal (projection, réponses du serveur et chargement doublés, sans WebGL).
 */
import { describe, expect, it, vi } from "vitest";
import type { TextureMatiere } from "@parcours/sandbox-planche-model";
import { VuePlanche } from "./vue-planche";

type Face = { readonly ppm: number };
const t = (largeur: number): TextureMatiere => ({ empreinte: "e".repeat(64), largeur, hauteur: 0.15, licence: "essai", largeurPx: 460, hauteurPx: 300, type: "image/png" });
const proto = VuePlanche.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;

function vue(reponses: (besoin: number) => Promise<{ cle: string; url: string } | null>) {
  const demandes: number[] = [];
  const v = {
    rappels: { resoudreTexture: (_e: string, besoin: number) => (demandes.push(besoin), reponses(besoin)) },
    texturesMatieres: new Map(),
    pixelsParMetreFaces: (faces: readonly Face[]) => Math.max(0, ...faces.map((f) => f.ppm)),
    moteur: { getPixelRatio: () => 1 },
    rendre: () => undefined,
  } as Record<string, unknown>;
  v["resoudreResolution"] = (e: unknown) => proto["resoudreResolution"]!.call(v, e);
  return { v, demandes };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));

describe("F12 lot 7b : résolution d'une image partagée par plusieurs lots", () => {
  it("trois lots (original et deux coloris) à distances différentes : une demande, au plus grand besoin", async () => {
    const { v, demandes } = vue(async (b) => ({ cle: `n${b}`, url: `u${b}` }));
    const groupes = [{ t: t(1), faces: [{ ppm: 4096 }] }, { t: t(1), faces: [{ ppm: 1024 }] }, { t: t(1), faces: [{ ppm: 256 }] }];
    const entree = proto["textureMatiere"]!.call(v, t(1), null, groupes) as { charger: unknown };
    const charger = vi.fn();
    entree.charger = charger;
    await attendre();
    expect(demandes).toEqual([4096]);
    // Rapprochement de la face la plus proche : un besoin plus grand est demandé.
    (groupes[0]!.faces as Face[])[0] = { ppm: 6144 };
    proto["resoudreResolution"]!.call(v, entree);
    await attendre();
    expect(demandes).toEqual([4096, 6144]);
    expect(charger).toHaveBeenLastCalledWith("u6144", "n6144");
  });

  it("tailles réelles différentes sous la même empreinte : le besoin tient compte de chacune", async () => {
    const { v, demandes } = vue(async (b) => ({ cle: `n${b}`, url: `u${b}` }));
    const entree = proto["textureMatiere"]!.call(v, t(1), null, [{ t: t(1), faces: [{ ppm: 100 }] }, { t: t(3), faces: [{ ppm: 100 }] }]) as { charger: unknown };
    entree.charger = vi.fn();
    await attendre();
    expect(demandes).toEqual([300]);
  });

  it("une réponse arrivée après un nouveau besoin est périmée : elle n'est pas posée", async () => {
    const resolveurs = new Map<number, (x: { cle: string; url: string }) => void>();
    const { v } = vue((b) => new Promise((r) => resolveurs.set(b, r)));
    const groupes = [{ t: t(1), faces: [{ ppm: 1024 }] }];
    const entree = proto["textureMatiere"]!.call(v, t(1), null, groupes) as { charger: unknown };
    const charger = vi.fn();
    entree.charger = charger;
    (groupes[0]!.faces as Face[])[0] = { ppm: 4096 };
    proto["resoudreResolution"]!.call(v, entree);
    resolveurs.get(4096)!({ cle: "n4096", url: "u4096" });
    await attendre();
    resolveurs.get(1024)!({ cle: "n1024", url: "u1024" });
    await attendre();
    expect(charger.mock.calls).toEqual([["u4096", "n4096"]]);
  });
});
