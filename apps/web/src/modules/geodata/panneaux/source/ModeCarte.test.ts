import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, lireDroits, type EtatDroit } from "@parcours/geodata-model";
import { ajouterCouche, basculerVisibilite } from "../../composition-ops";
import { compositionModeCarte, couchesEnContoursSeuls, couchesRetenuesRenduesCarte } from "./ModeCarte";

const styleDefaut = { mode: "simple", couleur: "#2b8cbe" } as const;
const reference = (coucheId: string, versionId: string) => ({ coucheId, versionId });
const relue = (id: string, versionId: string, tuiles: EtatDroit = "autorise") => ({
  id,
  styleDefaut,
  version: { id: versionId, etat: "publiee", droits: lireDroits({ consultation: "autorise", tuiles }) },
});

describe("Composition du mode Carte de Source", () => {
  it("ajoute la seule retenue autorisée sans modifier le fond, la caméra ou les calques natifs", () => {
    const native = ajouterCouche(COMPOSITION_INITIALE, "native", "v-native", styleDefaut);
    const retenues = [reference("source", "v-source"), reference("refus", "v-refus")];
    const lectures = [relue("hors-source", "v-hors-source"), relue("source", "v-source"), relue("refus", "v-refus", "refuse")];

    const composition = compositionModeCarte(native, retenues, lectures);

    expect(composition.couches.map((c) => c.coucheId)).toEqual(["native", "source"]);
    expect(composition.couches[0]).toBe(native.couches[0]);
    expect(composition.couches[1]).toMatchObject({ versionId: "v-source", visible: true, style: styleDefaut });
    expect(composition.camera).toBe(native.camera);
    expect(composition.fond).toBe(native.fond);
    expect(native.couches).toHaveLength(1);
  });

  it("préserve le masquage natif d'une retenue déjà présente lors du recalcul", () => {
    const native = basculerVisibilite(ajouterCouche(COMPOSITION_INITIALE, "source", "v-source", styleDefaut), "source");
    const retenues = [reference("source", "v-source")];
    const lectures = [relue("source", "v-source")];

    const composition = compositionModeCarte(native, retenues, lectures);

    expect(composition.couches).toHaveLength(1);
    expect(composition).toBe(native);
    expect(composition.couches[0]?.visible).toBe(false);
    expect(compositionModeCarte(native, [], lectures)).toBe(native);
  });

  it("préserve la référence native si le même identifiant est associé à une autre version", () => {
    const native = ajouterCouche(COMPOSITION_INITIALE, "source", "v-native", styleDefaut);
    const retenues = [reference("source", "v-source")];

    expect(compositionModeCarte(native, retenues, [relue("source", "v-source")])).toBe(native);
  });

  it("fait disparaître la couche ajoutée à Source après retrait de la retenue", () => {
    const native = ajouterCouche(COMPOSITION_INITIALE, "native", "v-native", styleDefaut);
    const lectures = [relue("source", "v-source")];

    const avantRetrait = compositionModeCarte(native, [reference("source", "v-source")], lectures);
    expect(avantRetrait.couches.map((c) => c.coucheId)).toEqual(["native", "source"]);
    expect(compositionModeCarte(native, [], lectures)).toBe(native);
  });

  it("conserve un déplacement de la caméra sans écrire la composition native", () => {
    const retenues = [reference("source", "v-source")];
    const lectures = [relue("source", "v-source")];
    const deplacee = { ...COMPOSITION_INITIALE, camera: { ...COMPOSITION_INITIALE.camera, zoom: 8 } };

    expect(compositionModeCarte(deplacee, retenues, lectures).camera).toBe(deplacee.camera);
    expect(compositionModeCarte(deplacee, retenues, lectures).couches).toEqual(
      compositionModeCarte(COMPOSITION_INITIALE, retenues, lectures).couches,
    );
    expect(deplacee.couches).toEqual([]);
  });

  it("compte comme non rendue une retenue dont l'entrée native est à 0 % d'opacité", () => {
    const retenues = [reference("source", "v-source")];
    const lectures = [relue("source", "v-source")];
    const native = (opacite: number) => [{ coucheId: "source", versionId: "v-source", visible: true, opacite }];
    expect(couchesRetenuesRenduesCarte(native(0), retenues, lectures)).toHaveLength(0);
    expect(couchesRetenuesRenduesCarte(native(0.4), retenues, lectures)).toHaveLength(1);
  });

  it("compte comme rendue, en contours seuls, une couche de polygones à 0 % de remplissage (G3-012)", () => {
    const retenues = [reference("source", "v-source")];
    const lue = (typeGeometrie: "polygone" | "ligne" | "raster") => [{ ...relue("source", "v-source"), typeGeometrie }];
    const native = (opacite: number, visible = true) => [{ coucheId: "source", versionId: "v-source", visible, opacite }];
    expect(couchesRetenuesRenduesCarte(native(0), retenues, lue("polygone"))).toHaveLength(1);
    expect(couchesEnContoursSeuls(native(0), retenues, lue("polygone"))).toHaveLength(1);
    expect(couchesEnContoursSeuls(native(0.4), retenues, lue("polygone"))).toHaveLength(0);
    expect(couchesEnContoursSeuls(native(0, false), retenues, lue("polygone"))).toHaveLength(0);
    for (const t of ["ligne", "raster"] as const) expect(couchesRetenuesRenduesCarte(native(0), retenues, lue(t))).toHaveLength(0);
  });
});
