/** Lecteur 3D générique (étape 5, A5c) : moteur, taille, rendu à la demande, mesures, capture, libération. */
import { describe, expect, it } from "vitest";
import { Lecteur3D, type RenduLecteur } from "./lecteur";

function fauxMoteur() {
  const m = { rendus: 0, taille: [0, 0], styles: false, libere: false, localClippingEnabled: false, info: { render: { calls: 7, triangles: 99 } },
    setPixelRatio() {}, setSize(w: number, h: number, styles = false) { m.taille = [w, h]; m.styles = styles; }, render() { m.rendus++; }, dispose() { m.libere = true; } };
  return m;
}

function lecteurDeTest() {
  const file: (() => void)[] = [];
  const canevas = { toBlob: (f: (b: Blob | null) => void) => f(new Blob(["png"])) } as unknown as HTMLCanvasElement;
  let horloge = 0;
  const mesures = { rendus: [] as number[], appels: 0, triangles: 0, moteur: "webgl2" as const, autre: "garde" };
  const l = new Lecteur3D<RenduLecteur & ReturnType<typeof fauxMoteur>>(canevas, { champDeVisionDeg: 45, mesures, planifier: (f) => file.push(f), annulerPlan: () => { file.length = 0; }, maintenant: () => (horloge += 2) });
  return { l, file, mesures };
}

describe("Lecteur3D", () => {
  it("démarre sur le moteur créé et tient l'objet de mesures de l'hôte (identité gardée)", async () => {
    const { l, mesures } = lecteurDeTest();
    const m = fauxMoteur();
    const c = await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    expect(c.moteur).toBe("webgl2");
    expect(l.moteur).toBe(m);
    expect(l.mesures).toBe(mesures);
  });

  it("rendu à la demande : une seule image en attente, mesures relevées après l'image", async () => {
    const { l, file, mesures } = lecteurDeTest();
    const m = fauxMoteur();
    await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    l.rendre();
    l.rendre();
    expect(file.length).toBe(1);
    let rappels = 0;
    l.onRendu = () => rappels++;
    file.shift()!();
    expect(m.rendus).toBe(1);
    expect(mesures).toMatchObject({ appels: 7, triangles: 99, rendus: [2], autre: "garde" });
    expect(rappels).toBe(1);
    l.rendre();
    expect(file.length).toBe(1);
  });

  it("rend immédiatement une image directe ou composée sans programmer une nouvelle image", async () => {
    const { l, file, mesures } = lecteurDeTest();
    const m = fauxMoteur();
    await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    l.rendreImage();
    expect(m.rendus).toBe(1);
    let compositions = 0;
    l.rendreImage(() => {
      compositions++;
      m.info.render.calls = 9;
      m.info.render.triangles = 123;
    });
    expect(compositions).toBe(1);
    expect(m.rendus).toBe(1);
    expect(file).toHaveLength(0);
    expect(mesures).toMatchObject({ appels: 9, triangles: 123, rendus: [2, 2] });
  });

  it("redimensionne le canevas de présentation sans ajouter d'image à la cadence de l'hôte", async () => {
    const { l, file } = lecteurDeTest();
    const m = fauxMoteur();
    await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    l.redimensionner(640, 320, { styles: true, rendre: false });
    expect(m.taille).toEqual([640, 320]);
    expect(m.styles).toBe(true);
    expect(l.perspective.aspect).toBe(2);
    expect(file).toHaveLength(0);
  });

  it("redimensionner : taille bornée à 1 px, rapport de la perspective, cadre parallèle", async () => {
    const { l } = lecteurDeTest();
    const m = fauxMoteur();
    await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    l.echelleParallele = 10;
    l.redimensionner(400, 200);
    expect(m.taille).toEqual([400, 200]);
    expect(l.perspective.aspect).toBe(2);
    expect([l.parallele.top, l.parallele.bottom]).toEqual([5, -5]);
    l.redimensionner(0, 0);
    expect([l.largeur, l.hauteur]).toEqual([1, 1]);
  });

  it("capture : rendu immédiat puis PNG ; sans moteur, null ; libérer annule et libère", async () => {
    const { l, file } = lecteurDeTest();
    expect(await l.capturer()).toBeNull();
    const m = fauxMoteur();
    await l.demarrer("webgl2", { ouvrirWebGl2: () => m });
    expect(await l.capturer()).toBeInstanceOf(Blob);
    expect(m.rendus).toBe(1);
    l.rendre();
    l.liberer();
    expect(file.length).toBe(0);
    expect(m.libere).toBe(true);
    expect(l.moteur).toBeNull();
    l.rendreImage();
    expect(m.rendus).toBe(1);
  });
});
