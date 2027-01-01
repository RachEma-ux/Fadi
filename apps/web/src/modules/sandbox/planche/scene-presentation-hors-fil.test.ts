import { describe, expect, it } from "vitest";
import { ajouterRectangle, glbDeScene, modeleVide, modifierAnnotations, peindreFacesCote, preparerScenePresentation, preparerScenesAbords, v3, type ScenePresentation } from "@parcours/sandbox-planche-model";
import { brancher, executerDirectement, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { HoteWorker } from "../../../lib/calcul/hote-worker";
import { compresserScene } from "./scene-compression";
import { creerPreparateurScene } from "./scene-presentation-hors-fil";
import { TRAITEMENTS_SCENE } from "./scene-presentation-traitements";

const dessin = () => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;

/** Travailleur simulé : le vrai protocole, les messages copiés et leurs tampons transférés comme dans le navigateur. */
function travailleur(): Worker {
  const ecouteurs: ((e: MessageEvent) => void)[] = [];
  const portee: PorteeWorker = { onmessage: null, postMessage: (m, transfer = []) => { const data = structuredClone(m, { transfer }); queueMicrotask(() => ecouteurs.forEach((f) => f({ data } as MessageEvent))); } };
  brancher(portee, TRAITEMENTS_SCENE);
  return {
    addEventListener: (type: string, f: (e: MessageEvent) => void) => { if (type === "message") ecouteurs.push(f); },
    postMessage: (m: unknown) => { const data = structuredClone(m); queueMicrotask(() => void portee.onmessage!({ data } as never)); },
    terminate: () => undefined,
  } as unknown as Worker;
}
const comparer = (a: ScenePresentation, b: ScenePresentation) => {
  expect(glbDeScene(a.complete)).toEqual(glbDeScene(b.complete));
  expect(glbDeScene(a.allegee)).toEqual(glbDeScene(b.allegee));
  expect(a.rapport).toEqual(b.rapport);
};

describe("scène de présentation hors du fil principal (CPT-027)", () => {
  it("travailleur et calcul direct rendent les mêmes octets qu'avant, compression comprise, deux fois de suite", async () => {
    const m = dessin(), avant = preparerScenePresentation(m, { nom: "Maison" });
    for (const disponible of [true, false]) {
      const p = creerPreparateurScene(new HoteWorker({ creer: travailleur, delaiMs: 10_000, workerDisponible: () => disponible, direct: executerDirectement(TRAITEMENTS_SCENE) }));
      const s = await p.scene(m, "Maison");
      comparer(s, avant);
      expect(await p.compresser(s.complete)).toEqual(await compresserScene(avant.complete));
      expect(await p.compresser(s.allegee)).toEqual(await compresserScene(avant.allegee));
      comparer(s, avant);
    }
  });

  it("les deux versions d'une publication (X-360) : mêmes octets dans le travailleur et en direct ; gardées pour le même choix", async () => {
    const m = dessin(), choix = { terrain: true, voisins: true }, avant = preparerScenesAbords(m, choix, { nom: "Maison" });
    for (const disponible of [true, false]) {
      const p = creerPreparateurScene(new HoteWorker({ creer: travailleur, delaiMs: 10_000, workerDisponible: () => disponible, direct: executerDirectement(TRAITEMENTS_SCENE) }));
      const s = await p.abords(m, choix, "Maison");
      comparer(s.avec, avant.avec);
      if (!s.sans.ok || !avant.sans.ok) throw new Error("version sans abords refusée");
      comparer(s.sans.scene, avant.sans.scene);
      expect({ ...s, avec: null, sans: null }).toEqual({ ...avant, avec: null, sans: null });
      expect(await p.abords(m, { ...choix }, "Maison")).toBe(s);
      expect(await p.abords(m, { terrain: false, voisins: true }, "Maison")).not.toBe(s);
    }
  });

  it("un dessin et une version ne se calculent qu'une fois ; un autre dessin ou un autre nom, à nouveau ; un échec n'est pas gardé", async () => {
    const natures: string[] = [];
    let echec = false;
    const direct = executerDirectement(TRAITEMENTS_SCENE);
    const p = creerPreparateurScene({ demander: async (nature: string, charge: unknown) => { natures.push(nature); if (echec) throw new Error("panne"); return direct(nature, charge, () => undefined) as never; } });
    const m = dessin();
    const [a, b] = await Promise.all([p.scene(m, "A"), p.scene(m, "A")]);
    expect(a).toBe(b);
    await Promise.all([p.compresser(a.complete), p.compresser(a.complete)]);
    expect(natures).toHaveLength(2);
    await p.scene(m, "B");
    await p.scene(dessin(), "B");
    expect(natures).toHaveLength(4);
    echec = true;
    const autre = dessin();
    await expect(p.scene(autre, "A")).rejects.toThrow("panne");
    await expect(p.compresser(a.allegee)).rejects.toThrow("panne");
    echec = false;
    await p.scene(autre, "A");
    await p.compresser(a.allegee);
    expect(natures).toHaveLength(8);
  });

  it("les images des matières passent dans la scène, travailleur ou calcul direct", async () => {
    const octets = Uint8Array.of(0xff, 0xd8, 0xff, 1, 2, 3, 4), image = { octets, type: "image/jpeg" as const };
    const images = new Map([["bois", { complete: image, allegee: image }]]);
    let m = modifierAnnotations(dessin(), (a) => {
      a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", texture: { empreinte: "a".repeat(64), largeur: 1, hauteur: 1, licence: "Essai", largeurPx: 8, hauteurPx: 8, type: "image/jpeg" } };
    }).modele;
    m = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
    const attendu = preparerScenePresentation(m, { nom: "Maison", images });
    expect(attendu.complete.json["images"]).toHaveLength(1);
    for (const disponible of [true, false]) {
      const p = creerPreparateurScene(new HoteWorker({ creer: travailleur, delaiMs: 10_000, workerDisponible: () => disponible, direct: executerDirectement(TRAITEMENTS_SCENE) }));
      const s = await p.scene(m, "Maison", images);
      comparer(s, attendu);
      expect(s.moyennes).toEqual(attendu.moyennes);
      expect(octets).toHaveLength(7);
    }
  });
});
