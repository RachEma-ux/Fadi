import { lireStep } from "../../../packages/atelier-model/src/studio/import-ifc/step.ts";
import { exportStudioIfc } from "../../../packages/atelier-model/src/studio/ifc.ts";

export function produitsIfcQ11(ifc) {
  return [...lireStep(ifc).entites.values()].filter(e => ["IFCWALL", "IFCOPENINGELEMENT", "IFCDOOR", "IFCWINDOW", "IFCSLAB"].includes(e.type))
    .map(e => ({ n: e.n, type: e.type, nom: e.attrs[2]?.v, guid: e.attrs[0]?.v }));
}

export function exporterStudioQ11(doc, key) {
  return exportStudioIfc(doc, { studyName: "Q11", variantName: "Témoin", timestamp: "2026-12-20T00:00:00Z", key });
}
