import { COMPOSITION_INITIALE, validerComposition, type Camera, type Composition } from "@parcours/geodata-model";

/** Lire uniquement le cadrage. Les autres champs d'une carte privée ne sont
 * jamais transférés à la composition courante par cette opération. */
export function cadrageValide(camera: unknown): Camera | null {
  const lecture = validerComposition({ ...COMPOSITION_INITIALE, camera });
  return lecture.ok ? lecture.composition.camera : null;
}

export function reprendreCadrage(composition: Composition, camera: Camera): Composition {
  return { ...composition, camera };
}
