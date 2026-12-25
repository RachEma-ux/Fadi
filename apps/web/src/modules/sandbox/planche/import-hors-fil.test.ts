import {
  ajouterRectangle, ajouterReference, construireScene, maillagesPlanche, modeleVide,
  pieceVisaC5, poserScene, positionsReference, referencesDe, trianglesAuProjet, v3, type LectureScene,
} from "@parcours/sandbox-planche-model";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUDGET_IMPORT_S, borneImport, lancerImport, lireDebit, type TravailleurImport } from "./import-hors-fil";
import type { DemandeImport, MessageImport } from "./import-planche.worker";

class Faux implements TravailleurImport {
  onmessage: ((e: { data: MessageImport }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  recus: DemandeImport[] = [];
  arrete = false;
  postMessage(m: DemandeImport): void {
    this.recus.push(m);
  }
  terminate(): void {
    this.arrete = true;
  }
  repondre(m: MessageImport): void {
    this.onmessage?.({ data: m });
  }
}

const memoire = new Map<string, string>();
beforeEach(() => {
  memoire.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => void memoire.set(k, v), removeItem: (k: string) => void memoire.delete(k) };
});
const demande = { format: "obj" as const, donnees: "v 0 0 0", echelle: 1, nom: "x" };

describe("import hors du fil principal (cas 4, étape 7a)", () => {
  it("borne = débit mesuré × budget, au millier inférieur, jamais sous 1 000", () => {
    expect(BUDGET_IMPORT_S).toBe(20);
    expect(borneImport(3200)).toBe(64000);
    expect(borneImport(10)).toBe(1000);
  });
  it("sans débit gardé : étalonnage d'abord, puis import avec la borne mesurée", async () => {
    const w = new Faux();
    const etats: string[] = [];
    const x = lancerImport(demande, (e) => etats.push(e.phase), { creer: () => w });
    expect(w.recus[0]).toEqual({ genre: "etalonner" });
    w.repondre({ genre: "etalon", trianglesParSeconde: 5000 });
    expect(lireDebit()?.trianglesParSeconde).toBe(5000);
    expect(w.recus[1]).toMatchObject({ genre: "importer", borne: 100000 });
    w.repondre({ genre: "lu", triangles: 10, echelleFichier: null });
    w.repondre({ genre: "progression", fait: 10, total: 10 });
    w.repondre({ genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 3 });
    expect(await x.issue).toMatchObject({ genre: "fini", triangles: 10 });
    expect(etats).toEqual(["etalonnage", "lecture", "insertion", "insertion"]);
    expect(w.arrete).toBe(true);
  });
  it("Annuler arrête le travailleur ; trop gros et erreur rendus tels quels", async () => {
    memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({ trianglesParSeconde: 100, mesure: "2026-11-27T10:00:00Z" }));
    const w = new Faux();
    const x = lancerImport(demande, () => {}, { creer: () => w });
    expect(w.recus[0]).toMatchObject({ genre: "importer", borne: 2000 });
    x.annuler();
    expect(await x.issue).toEqual({ genre: "annule" });
    expect(w.arrete).toBe(true);
    const w2 = new Faux();
    const y = lancerImport(demande, () => {}, { creer: () => w2 });
    w2.repondre({ genre: "trop-gros", triangles: 5000, borne: 2000 });
    expect(await y.issue).toEqual({ genre: "trop-gros", triangles: 5000, borne: 2000 });
    const w3 = new Faux();
    const z = lancerImport(demande, () => {}, { creer: () => w3 });
    w3.repondre({ genre: "erreur", code: "illisible", message: "Aucun triangle" });
    expect(await z.issue).toEqual({ genre: "erreur", message: "Aucun triangle" });
  });
});

function sceneStep(x: number): LectureScene {
  return {
    format: "step", uniteFichier: 1, axeFichier: "z", matieres: {}, omis: [],
    objets: [{ nom: "Face", cle: "face", positions: [0,0,0, 0,1,0, 0,0,1], triangles: [0,1,2],
      pose: [1,0,0,x, 0,1,0,0, 0,0,1,0, 0,0,0,1] }],
  };
}

function visa(x: number, positions: Float32Array) {
  const m = ajouterRectangle(modeleVide(),v3(x,0.25,0.25),v3(-2,0,0),v3(0,0.25,0)).modele;
  const r = ajouterReference(m,{nom:"Face",format:"step",echelle:1,triangles:1,date:"2026-12-20",
    fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}});
  if (!r.ok) throw Error(r.erreur);
  const ref = referencesDe(r.modele)[0]!;
  const piece = pieceVisaC5(r.modele,ref,positions,0,"Essai")!;
  return { doubles: [...trianglesAuProjet(ref,positions)], distances: piece.distances };
}

it("STEP transmet la source au visa via un vrai MessageChannel à chaque lecture", async () => {
  const {port1,port2} = new MessageChannel();
  const envois = vi.spyOn(port1,"postMessage");
  vi.stubGlobal("self",port1);
  try {
    await import("./import-planche.worker");
    memoire.set("fadi.sandbox.planche.import.debit",JSON.stringify({trianglesParSeconde:1000,mesure:"essai"}));
    for (const x of [500000.1,10.1,0.1,0,500000.125]) {
      for (const passage of ["import","réouverture"]) {
        const base = sceneStep(x);
        // À X=0, précéder la face exacte d’une face qui s’effondre en Float32.
        const lecture: LectureScene = x!==0 ? base : {...base, objets:[
          {...sceneStep(500000).objets[0]!, cle:"effondree", positions:[0,0,0, 0.001,0,0, 0,1,0]},
          ...base.objets,
        ]};
        const scene = poserScene(modeleVide(),construireScene(lecture,1,"z"),1);
        const avant = positionsReference(maillagesPlanche(scene.modele)).positions;
        const attendu = visa(x,avant);
        expect(attendu.distances.find(d=>d.local[0]===x)).toMatchObject({distance:0,depassement:false});
        expect(attendu.distances.find(d=>d.local[0]===x-2)).toMatchObject({distance:2,depassement:true});
        const client: TravailleurImport = {onmessage:null,onerror:null,
          postMessage: m=>port2.postMessage(m),terminate:()=>{port2.onmessage=null;}};
        port2.onmessage = e=>client.onmessage?.(e);
        envois.mockClear();
        const issue = await lancerImport({genre:"reference",lecture},()=>{},{creer:()=>client}).issue;
        if (issue.genre!=="fini-reference") throw Error(issue.genre);
        const fin = envois.mock.calls.filter(([m])=>m.genre==="fini-reference");
        expect(fin).toHaveLength(1);
        const message = fin[0]![0] as Extract<MessageImport,{genre:"fini-reference"}>;
        expect(issue.triangles).toBe(1);
        const exact = Math.fround(x)===x;
        expect(fin[0]![1]).toHaveLength(exact?1:2);
        expect(message.precision).toBe(exact?"exacte":"double");
        expect(message.positions.buffer.byteLength).toBe(0);
        if (!exact) {
          expect(message.source?.buffer.byteLength).toBe(0);
          expect(message.source?.buffer).not.toBe(message.positions.buffer);
        }
        expect(issue.positions).toEqual(avant);
        expect.soft(visa(x,issue.positions),passage+" "+x).toEqual(attendu);
      }
    }
  } finally {
    envois.mockRestore();
    port1.close();
    port2.close();
    vi.unstubAllGlobals();
  }
});

it("STEP refuse les messages incomplets et incohérents sans repli sur le rendu",async()=>{
  const positions=new Float32Array([0,0,0,1,0,0,0,1,0]);
  const message={genre:"fini-reference",triangles:1,objets:1,ignores:0,positions};
  memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({trianglesParSeconde:100, mesure:"test"}));
  const invalide=new Float64Array(positions);
  invalide[0]=NaN;
  for (const erreur of [
    {}, {genre:undefined}, {precision:"double"}, {precision:"double",source:null},
    {precision:"double",source:new Float64Array(8)},
    {precision:"double",source:new Float64Array(9)},
    {precision:"double",source:positions}, {precision:"double",source:invalide},
    {precision:"exacte",source:new Float64Array(positions)},
    {precision:"exacte",source:null,triangles:2},
    {precision:"exacte",source:null,positions:new Float64Array(positions)},
    {precision:"exacte",source:null,positions:new Float32Array(9).fill(Infinity)},
    {precision:"exacte",source:null,positions:undefined},
    {precision:"exacte",source:null,objets:undefined},
  ]) {
    const w=new Faux();
    const travail=lancerImport({genre:"reference",lecture:sceneStep(0)},()=>{},{creer:()=>w});
    w.repondre({...message,...erreur} as unknown as MessageImport);
    expect(await travail.issue).toMatchObject({genre:"erreur"});
    expect(w.arrete).toBe(true);
  }
});

const face = {
  genre: "fini-reference", precision: "exacte", source: null, triangles: 1, objets: 1, ignores: 0,
  positions: new Float32Array([0,0,0, 1,0,0, 0,1,0]),
};

// La sentinelle suit la réponse sur le même port. Elle détecte une issue pendante sans délai arbitraire.
async function echanger(reponse: unknown, etalonnage = false) {
  if (!etalonnage) memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({trianglesParSeconde:100, mesure:"test"}));
  const {port1,port2} = new MessageChannel();
  const arreter = vi.fn();
  const demandes: DemandeImport[] = [];
  const client: TravailleurImport = {
    onmessage:null, onerror:null, onmessageerror:null, terminate:arreter,
    postMessage(m) { demandes.push(m); port1.postMessage(m); },
  };
  const reception = new Promise<void>(resolve => {
    port1.onmessageerror = e => client.onmessageerror?.(e);
    port1.onmessage = e => {
      if (e.data === "fin-du-test") resolve();
      else if (e.data === "messageerror") port1.dispatchEvent(new MessageEvent("messageerror"));
      else client.onmessage?.(e);
    };
    port2.onmessage = () => {
      port2.postMessage(reponse);
      port2.postMessage("fin-du-test");
    };
  });
  const travail = lancerImport({genre:"reference",lecture:sceneStep(0)},()=>{}, {creer:()=>client});
  try {
    await reception;
    expect(arreter).toHaveBeenCalledTimes(1);
    expect(demandes.map(m=>m.genre)).toEqual([etalonnage ? "etalonner" : "reference"]);
    return await travail.issue;
  } finally {
    travail.annuler();
    port1.close();
    port2.close();
  }
}

describe("protocole STEP sur MessageChannel", () => {
  it.each(["fini-referenc", "", "fbx-lu", "fini", "fini-scene", "etalon"])("ferme sur le genre inattendu %s", async genre => {
    expect(await echanger({genre, trianglesParSeconde:100})).toMatchObject({genre:"erreur",message:/inattendue/});
  });
  it("ferme sur un événement messageerror injecté sur le port", async () => {
    expect(await echanger("messageerror")).toMatchObject({genre:"erreur",message:/illisible/});
  });
  it.each([undefined, "50", NaN, Infinity, -Infinity, 0, -1])("refuse le débit %s avant lecture et stockage", async trianglesParSeconde => {
    expect(await echanger({genre:"etalon", trianglesParSeconde},true)).toMatchObject({genre:"erreur",message:/Débit/});
    expect(memoire.size).toBe(0);
  });
  it("refuse les triangles sans objet", async () => {
    expect(await echanger({...face,objets:0})).toMatchObject({genre:"erreur",message:/objet/});
  });
  it("refuse toute face dégénérée, même après une face valide ou avec doubles", async () => {
    // L’arrondi séparé de 0,1 et 0,3 donne une aire apparente à ces points alignés.
    const source = new Float64Array([0,0,0, 1,0.1,0, 3,0.3,0]);
    for (const message of [
      {...face,precision:"double",source,positions:new Float32Array(source)},
      {...face,positions:new Float32Array(9)},
      {...face,triangles:2,positions:new Float32Array([...face.positions,0,0,0,1,1,1,2,2,2])},
      {...face,precision:"double",source:new Float64Array(9),positions:new Float32Array(9)},
    ]) expect(await echanger(message)).toMatchObject({genre:"erreur",message:/face/});
  });
  it("écarte aussi un débit en cache qui déborde à la lecture", () => {
    memoire.set("fadi.sandbox.planche.import.debit", '{"trianglesParSeconde":1e400,"mesure":"test"}');
    expect(lireDebit()).toBeNull();
  });
  it("accepte deux objets dont un seul garde une face", async () => {
    expect(await echanger({...face,objets:2})).toMatchObject({genre:"fini-reference",triangles:1,objets:2});
  });
});
