/** Image d'une scène : deux dessins du modèle (la scène, puis la vue de la personne), et la vue revient telle quelle. */
import { describe, expect, it, vi } from "vitest";
import { type Modele, type Scene, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { OPTIONS_AFFICHAGE_DEFAUT, VuePlanche } from "./vue-planche";

const scene: Scene = { id: "s1", nom: "Vue", position: v3(9, -9, 9), cible: v3(0, 0, 0), champDeVision: 35, projection: "perspective", ombres: true };

// La méthode réelle ; seuls le dessin et la toile sont remplacés.
function vueEssai() {
  const modele: Modele = modeleVide();
  const v = Object.create(VuePlanche.prototype) as VuePlanche;
  const camera = { position: v3(1, 2, 3) };
  const eclate = { etat: { ecart: 3, deplacements: {}, traversants: "avec" }, pris: "n1" };
  const glisse = new Map([["n1", v3(4, 0, 0)]]);
  const vus: unknown[] = [];
  Object.assign(v, {
    modeleSource: modele, eclate, glisseEclate: glisse, options: OPTIONS_AFFICHAGE_DEFAUT, denominateurPoche: 50,
    camera: { far: 100, updateProjectionMatrix: vi.fn() },
    moteur: { shadowMap: { enabled: false } }, soleil: { castShadow: false },
    majSoleil: vi.fn(), majSol: vi.fn(), majFlecheNord: vi.fn(), poserEchellePoche: vi.fn(), etatCamera: () => camera, appliquerScene: vi.fn(),
    majModele: vi.fn(() => { vus.push([v["eclate"], v.lireOptions().ombres]); v["glisseEclate"] = new Map(); }),
    glisserEtages: vi.fn(), captureDefinition: vi.fn(() => Promise.resolve(null)),
  });
  return { v, modele, camera, eclate, glisse, vus };
}

describe("image d'une scène", () => {
  it("dessine deux fois, la scène rassemblée puis la vue d'avant", async () => {
    const { v, modele, camera, eclate, glisse, vus } = vueEssai();
    await v.capturerImageScene(scene, modele, 160, 90, false, null);
    expect(vus).toEqual([[null, true], [eclate, OPTIONS_AFFICHAGE_DEFAUT.ombres]]);
    expect(v.lireOptions()).toEqual(OPTIONS_AFFICHAGE_DEFAUT);
    expect(v.appliquerScene).toHaveBeenLastCalledWith(camera);
    expect(v.glisserEtages).toHaveBeenCalledWith(glisse);
  });

  it("rend la vue d'avant même si la capture échoue", () => {
    const { v, modele, camera, eclate } = vueEssai();
    v.captureDefinition = () => { throw new Error("toile perdue"); };
    expect(() => v.capturerImageScene(scene, modele, 160, 90, false, null)).toThrow("toile perdue");
    expect(v["eclate"]).toBe(eclate);
    expect(v.appliquerScene).toHaveBeenLastCalledWith(camera);
    expect(v.lireOptions()).toEqual(OPTIONS_AFFICHAGE_DEFAUT);
  });
});
