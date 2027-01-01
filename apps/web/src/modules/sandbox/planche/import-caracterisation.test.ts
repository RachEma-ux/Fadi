/**
 * Compute Engine, lot B8.3 : caractérisation de l'import de la Planche, écrite et verte AVANT le passage du travailleur
 * `import-planche.worker.ts` au protocole commun. Le vrai module du travailleur tourne dans une portée simulée ; pour
 * chaque entrée synthétique, l'issue (contenus, scène, référence, trop gros, erreur) est réduite à une empreinte
 * sha256 qui ne doit pas changer. Seule la passerelle `executer` dépend du protocole ; les cas et les empreintes, non.
 */
import { createHash } from "node:crypto";
import { lireScene } from "@parcours/sandbox-planche-model";
import { describe, expect, it, vi } from "vitest";
import { IFC_ESSAI } from "./import-caracterisation-ifc";

/** Issue d'un import, sans durée mesurée. `lu` : triangles annoncés avant la construction. */
interface Issue { readonly lu: number | null; readonly fin: Record<string, unknown> }

/**
 * Passerelle vers le travailleur, protocole commun (B8.3) : le vrai module branche la table sur la portée simulée ;
 * la demande `{ id, nature, charge }` reçoit des progressions puis une valeur. `lu` = progression « lu ».
 */
const NATURES: Record<string, string> = { importer: "planche.import.importer", scene: "planche.import.scene", reference: "planche.import.reference" };
async function executer(demande: Record<string, unknown>): Promise<Issue> {
  vi.resetModules();
  const recus: Record<string, unknown>[] = [];
  let fini: () => void = () => {};
  const termine = new Promise<void>((r) => (fini = r));
  const porte = {
    onmessage: null as ((e: { data: unknown }) => unknown) | null,
    postMessage(m: Record<string, unknown>) {
      recus.push(m);
      if ("valeur" in m || "erreur" in m) fini();
    },
  };
  (globalThis as { self?: unknown }).self = porte;
  await import("./import-planche.worker");
  const { genre, ...charge } = demande;
  void porte.onmessage?.({ data: { id: 1, nature: NATURES[genre as string], charge } });
  await termine;
  const lu = recus.find((m) => (m.progression as { etape?: string } | undefined)?.etape === "lu");
  const derniere = recus.at(-1)!;
  if (!("valeur" in derniere)) throw new Error(String(derniere.erreur));
  const fin = { ...(derniere.valeur as Record<string, unknown>) };
  delete fin.ms;
  return { lu: lu ? ((lu.progression as { total: number }).total) : null, fin };
}

/** Sérialisation canonique : tableaux typés en octets (base64), clés triées. */
function canon(v: unknown): unknown {
  if (ArrayBuffer.isView(v)) return { octets: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64"), type: v.constructor.name };
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}
/** `jonctions` (B14) s'est ajouté après le relevé et ne change rien au reste : jugé à part, hors de l'empreinte. */
const empreinte = ({ lu, fin: { jonctions: _, ...fin } }: Issue): string => createHash("sha256").update(JSON.stringify(canon({ lu, fin }))).digest("hex");

const OBJ = "o cube\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nf 1 2 3 4\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n";
const STL = "solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 3 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 2 0 0\nvertex 2 3 0\nvertex 0 3 0\nendloop\nendfacet\nendsolid t\n";
const PLY = new TextEncoder().encode("ply\nformat ascii 1.0\nelement vertex 8\nproperty float x\nproperty float y\nproperty float z\nelement face 6\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n0 0 1\n1 0 1\n1 1 1\n0 1 1\n4 0 1 2 3\n4 4 5 6 7\n4 0 1 5 4\n4 1 2 6 5\n4 2 3 7 6\n4 3 0 4 7\n");

const CAS: Record<string, () => Record<string, unknown>> = {
  obj: () => ({ genre: "importer", format: "obj", donnees: OBJ, echelle: 0.5, nom: "cube", borne: 1000 }),
  stl: () => ({ genre: "importer", format: "stl", donnees: STL, echelle: null, nom: "plan", borne: 1000 }),
  ifc: () => ({ genre: "importer", format: "ifc", donnees: IFC_ESSAI, echelle: null, nom: "demo", borne: 100000 }),
  "obj trop gros": () => ({ genre: "importer", format: "obj", donnees: OBJ, echelle: 1, nom: "cube", borne: 3 }),
  "obj illisible": () => ({ genre: "importer", format: "obj", donnees: "rien", echelle: 1, nom: "vide", borne: 1000 }),
  "scène ply": () => ({ genre: "scene", format: "ply", donnees: PLY, echelle: 0.01, axe: "y", borne: 1000 }),
  "scène ply allégée": () => ({ genre: "scene", format: "ply", donnees: PLY, echelle: 1, axe: "z", borne: 1000, alleger: { part: 0.5, ecartMax: 0.01 } }),
  "référence ply": () => ({ genre: "reference", lecture: lireScene("ply", PLY), borne: 1000 }),
  "référence trop grosse": () => ({ genre: "reference", lecture: lireScene("ply", PLY), borne: 2 }),
};

/** Empreintes relevées sur main (e33154be / cf7097fe), avant B8.3. */
const ATTENDU: Record<string, string> = {
  "obj": "6feba83e3dcc025d6a43537e224290ce266208abdb13b859892ed596861f67c2", // fini
  "stl": "7f6f057e588f5c5ffe9d1ee1eec70afb21604ccf3accd927449a5022ff47d53f", // fini
  "ifc": "c74908dbf54c3ba86ac557938236b789e2707356d0bef61a5fc3741d6e2b34c0", // fini
  "obj trop gros": "af5ed41f22ed5dab3dc6cfc819b300827dca8a537c2b74498b4a2dbbaef7d7fd", // trop-gros
  "obj illisible": "6b56637641aef73f009b5afd44cf74b9bc629e60488e4aa9b60ed25edc348ba3", // erreur
  "scène ply": "b696300e2a93ce5e22cebbd9eebcd153cf750bf54869b65c53e3cfb1812278cf", // fini-scene
  "scène ply allégée": "984b28fa37eec587afcab2a9a00343f316ee6256f24b3dc725517e04c638216b", // fini-scene
  "référence ply": "064c90c91faabb0a9a0ebdaa29b55291857697defefe26173cd46b6328cbb8d7", // fini-reference
  "référence trop grosse": "14922c2efc528e01d6e813e2537af7f07729c06c0fa3e098cbec28d27a1b15bc", // trop-gros
};

describe("B8.3 — caractérisation de l'import de la Planche (avant et après le protocole commun)", () => {
  for (const [nom, demande] of Object.entries(CAS)) {
    it(nom, async () => {
      const issue = await executer(demande());
      if (process.env.B83_RELEVER) console.log(`  ${JSON.stringify(nom)}: "${empreinte(issue)}", // ${issue.fin.genre}`);
      expect(empreinte(issue)).toBe(ATTENDU[nom]);
      expect(issue.fin.jonctions).toBe(issue.fin.genre === "fini" ? 0 : undefined);
    });
  }
});
