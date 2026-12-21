import { describe, expect, it } from "vitest";
import { versionAlgorithmeSchema } from "@parcours/sandbox-planche-model";
import { empreinteCleCalcul, serialiserCleCalcul, type CleCalcul } from "./cle-calcul";

const cle = {
  methode: "calcul-test",
  versionAlgorithme: "1",
  parametres: { z: [2, 1], a: { y: true, x: null } },
  references: [{ id: "entree-a", revision: "revision-1" }, { id: "entree-b", revision: "revision-2" }],
  crs: "EPSG:2154",
  unite: "m",
  porteeDroits: "projet:test-a",
} satisfies CleCalcul;

describe("clé de calcul B6a", () => {
  it("sérialise canoniquement les objets et conserve l’ordre des tableaux", async () => {
    const reordonnee = { ...cle, parametres: { a: { x: null, y: true, option: undefined }, z: [2, 1] } };
    expect(serialiserCleCalcul(cle)).toBe(
      '{"crs":"EPSG:2154","methode":"calcul-test","parametres":{"a":{"x":null,"y":true},"z":[2,1]},'
      + '"porteeDroits":"projet:test-a","references":[{"id":"entree-a","revision":"revision-1"},'
      + '{"id":"entree-b","revision":"revision-2"}],"unite":"m","versionAlgorithme":"1"}',
    );
    expect(serialiserCleCalcul(reordonnee)).toBe(serialiserCleCalcul(cle));
    const empreinte = await empreinteCleCalcul(cle);
    expect(empreinte).toMatch(/^[a-f0-9]{64}$/);
    await expect(empreinteCleCalcul(reordonnee)).resolves.toBe(empreinte);
  });

  it("écarte la couleur et la caméra de présentation sans filtrer les paramètres du calcul", async () => {
    const presentation = {
      ...cle,
      couleur: "bleu",
      camera: { x: 2 },
      references: cle.references.map((reference) => ({ ...reference, couleur: "vert" })),
    };
    expect(serialiserCleCalcul(presentation)).toBe(serialiserCleCalcul(cle));
    await expect(empreinteCleCalcul(presentation)).resolves.toBe(await empreinteCleCalcul(cle));
    expect(serialiserCleCalcul({ ...cle, parametres: { couleur: "bleu" } }))
      .not.toBe(serialiserCleCalcul({ ...cle, parametres: { couleur: "vert" } }));
  });

  const differences: Record<string, Partial<CleCalcul>> = {
    "la méthode": { methode: "autre-calcul" },
    "la version d’algorithme": { versionAlgorithme: "2" },
    "un paramètre": { parametres: { ...cle.parametres, a: { y: false, x: null } } },
    "l’ordre des paramètres d’un tableau": { parametres: { ...cle.parametres, z: [1, 2] } },
    "l’identité d’une référence": { references: [{ id: "entree-c", revision: "revision-1" }, cle.references[1]!] },
    "la révision d’une référence": { references: [{ id: "entree-a", revision: "revision-3" }, cle.references[1]!] },
    "l’ordre des références": { references: [...cle.references].reverse() },
    "le CRS": { crs: "EPSG:4326" },
    "l’unité": { unite: "mm" },
    "la portée des droits": { porteeDroits: "projet:test-b" },
  };

  it.each(Object.entries(differences))("sépare les clés quand change %s", async (_nom, difference) => {
    const autre = { ...cle, ...difference };
    expect(serialiserCleCalcul(autre)).not.toBe(serialiserCleCalcul(cle));
    await expect(empreinteCleCalcul(autre)).resolves.not.toBe(await empreinteCleCalcul(cle));
  });

  it("D3 : la version d'algorithme d'un schéma associe paquet appelant et version du schéma (revue F2 #877)", async () => {
    const v1 = { ...cle, versionAlgorithme: versionAlgorithmeSchema("essai-schemas@1.2.0", 1) };
    const v2 = { ...cle, versionAlgorithme: versionAlgorithmeSchema("essai-schemas@2.0.0", 1) };
    expect(v1.versionAlgorithme).toBe("essai-schemas@1.2.0+schema-v1");
    expect(serialiserCleCalcul(v1)).toContain('"versionAlgorithme":"essai-schemas@1.2.0+schema-v1"');
    await expect(empreinteCleCalcul(v1)).resolves.not.toBe(await empreinteCleCalcul(v2));
    expect(versionAlgorithmeSchema("essai-schemas@1.2.0", 2)).not.toBe(v1.versionAlgorithme);
  });
});
