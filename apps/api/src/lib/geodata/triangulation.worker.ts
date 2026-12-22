/**
 * GDE-L11 (relecture E-27 de 10983732, P2-1) : travailleur de triangulation des surfaces L02, hors du fil des requêtes.
 * Reçoit les WKB locaux d'un calque et la limite de triangles restante ; rend les surfaces ou la cause du refus.
 */
import { parentPort } from "node:worker_threads";
import { triangulerWkb, type Surface } from "./triangulation-wkb.js";

export interface DemandeTriangulation { readonly wkb: readonly string[]; readonly limiteTriangles: number }
export type ReponseTriangulation =
  | { readonly ok: true; readonly surfaces: Surface[]; readonly triangles: number }
  | { readonly ok: false; readonly cause: "triangulation" | "limite" };

export function traiter({ wkb, limiteTriangles }: DemandeTriangulation): ReponseTriangulation {
  const surfaces: Surface[] = [];
  let triangles = 0;
  for (const hex of wkb) {
    const s = triangulerWkb(hex);
    if (!s || !s.triangles.length) return { ok: false, cause: "triangulation" };
    triangles += s.triangles.length / 3;
    if (triangles > limiteTriangles) return { ok: false, cause: "limite" };
    surfaces.push(s);
  }
  return { ok: true, surfaces, triangles };
}

parentPort?.on("message", (demande: DemandeTriangulation) => {
  let r: ReponseTriangulation;
  try {
    r = traiter(demande);
  } catch {
    r = { ok: false, cause: "triangulation" };
  }
  parentPort!.postMessage(r);
});
