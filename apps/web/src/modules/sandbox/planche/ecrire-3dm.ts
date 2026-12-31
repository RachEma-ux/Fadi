/**
 * GWS-290 : fichier 3DM des tracés de découpe, écrit par rhino3dm (McNeel, MIT ; `public/licences/rhino3dm-9.2.0.txt`).
 * Chargé seulement au moment d'un export 3DM : ce module s'importe toujours par import dynamique, et son `.wasm` reste un
 * fichier séparé. Millimètres, un calque par classe, une polyligne par tracé ; la source est écrite dans les notes.
 */
import { calques3dm, type TraceDecoupe } from "@parcours/sandbox-planche-model";
import { memoriserSaufEchec } from "../../../lib/calcul/memoire";
import rhino3dm, { type RhinoModule } from "rhino3dm";
import binaire from "rhino3dm/rhino3dm.wasm?url";

let chargement: Promise<RhinoModule> | null = null;
const moteur = () => memoriserSaufEchec(() => chargement, (p) => { chargement = p; }, () => rhino3dm({ locateFile: (f) => (f.endsWith(".wasm") ? binaire : f) }));

export function ecrire3dmAvec(R: RhinoModule, traces: readonly TraceDecoupe[], notes: string): Uint8Array {
  const f = new R.File3dm();
  f.settings.modelUnitSystem = R.UnitSystem.Millimeters;
  f.notes.notes = notes;
  for (const c of calques3dm(traces)) {
    const calque = f.layers.addLayer(c.nom, c.couleur);
    for (const courbe of c.courbes) {
      const attributs = new R.ObjectAttributes();
      attributs.layerIndex = calque;
      if (courbe.nom) attributs.name = courbe.nom;
      f.objects.addPolyline(courbe.points.map(({ x, y }) => ({ X: x, Y: y, Z: 0 })), attributs);
    }
  }
  // Copie : le tableau rendu peut pointer dans la mémoire du moteur.
  return Uint8Array.from(f.toByteArray());
}

export const ecrire3dm = async (traces: readonly TraceDecoupe[], notes: string): Promise<Uint8Array> => ecrire3dmAvec(await moteur(), traces, notes);
