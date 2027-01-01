import {
  ajouterRectangle, ajouterReference, construireScene, exporterIfc, grouper, lireMaillages, maillagesPlanche,
  modeleVide, pieceVisaC5, poserScene, positionsReference, pousserTirer, referencesDe, trianglesAuProjet, v3,
  type FormatImport, type LectureScene,
} from "@parcours/sandbox-planche-model";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { BUDGET_IMPORT_S, borneImport, hoteImport, lancerImport, lireDebit, lireReferenceHorsFil, noterPose, type EnvironnementImport } from "./import-hors-fil";
import { NATURE_ETALONNER, NATURE_IMPORTER, NATURE_LIRE_REFERENCE_FICHIER, NATURE_REFERENCE, TRAITEMENTS_IMPORT, type ReponseImport } from "./import-traitements";

/** Demande reçue par le travailleur (protocole commun, B8.3). */
interface Recue { readonly id: number; readonly nature: string; readonly charge: Record<string, unknown> }

/** Faux Worker : écouteurs de l'hôte commun, demandes reçues, réponses injectées. */
class Faux {
  private ecouteurs: Record<string, ((e: unknown) => void)[]> = {};
  recus: Recue[] = [];
  arrete = false;
  addEventListener(type: string, f: (e: unknown) => void): void { (this.ecouteurs[type] ??= []).push(f); }
  removeEventListener(): void {}
  postMessage(m: Recue): void { this.recus.push(m); }
  terminate(): void { this.arrete = true; }
  emettre(type: string, e: unknown): void { for (const f of this.ecouteurs[type] ?? []) f(e); }
  /** Réponse à la dernière demande reçue. */
  repondre(valeur: ReponseImport | Record<string, unknown>): void { this.emettre("message", { data: { id: this.recus.at(-1)!.id, valeur } }); }
  progresser(progression: { etape: string; fait?: number; total?: number }): void { this.emettre("message", { data: { id: this.recus.at(-1)!.id, progression } }); }
  get worker(): Worker { return this as unknown as Worker; }
}
const env = (w: Faux) => ({ creer: () => w.worker, workerDisponible: () => true });
const tour = () => new Promise<void>((r) => setTimeout(r, 0));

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
    const x = lancerImport(demande, (e) => etats.push(e.phase), env(w));
    await tour();
    expect(w.recus[0]).toEqual({ id: 1, nature: NATURE_ETALONNER, charge: {} });
    w.repondre({ genre: "etalon", trianglesParSeconde: 5000 });
    await tour();
    expect(lireDebit()?.trianglesParSeconde).toBe(5000);
    expect(w.recus[1]).toMatchObject({ nature: NATURE_IMPORTER, charge: { borne: 100000, format: "obj" } });
    w.progresser({ etape: "lu", total: 10 });
    w.progresser({ etape: "insertion", fait: 10, total: 10 });
    w.repondre({ genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 3 });
    expect(await x.issue).toMatchObject({ genre: "fini", triangles: 10 });
    expect(etats).toEqual(["etalonnage", "lecture", "insertion", "insertion"]);
    expect(w.arrete).toBe(true);
  });
  it("deux imports simultanés : la pose de l'un affine le débit avec sa propre mesure (B8.3d)", async () => {
    memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({ trianglesParSeconde: 5000, mesure: "2026-12-21T00:00:00.000Z" }));
    const wa = new Faux(), wb = new Faux();
    const a = lancerImport(demande, () => {}, env(wa));
    const b = lancerImport(demande, () => {}, env(wb));
    await tour();
    wa.progresser({ etape: "lu", total: 2000 });
    wa.repondre({ genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 1000 });
    const ia = await a.issue;
    wb.progresser({ etape: "lu", total: 4000 });
    wb.repondre({ genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 400 });
    const ib = await b.issue;
    // Seul A est posé : le débit gardé est le sien (2 000 triangles en 1 s), jamais celui de B fini après lui.
    if (ia.genre !== "fini" || ib.genre !== "fini") throw new Error("imports non finis");
    expect([ia.mesure, ib.mesure]).toEqual([{ triangles: 2000, ms: 1000 }, { triangles: 4000, ms: 400 }]);
    noterPose(ia.mesure, 0);
    expect(lireDebit()?.trianglesParSeconde).toBe(2000);
    // Sous mille triangles (ou sans durée) : aucune mesure, le débit gardé ne bouge pas.
    noterPose(undefined, 5);
    expect(lireDebit()?.trianglesParSeconde).toBe(2000);
  });
  it("Annuler arrête le travailleur ; trop gros et erreur rendus tels quels", async () => {
    memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({ trianglesParSeconde: 100, mesure: "2026-11-27T10:00:00Z" }));
    const w = new Faux();
    const x = lancerImport(demande, () => {}, env(w));
    await tour();
    expect(w.recus[0]).toMatchObject({ nature: NATURE_IMPORTER, charge: { borne: 2000 } });
    x.annuler();
    expect(await x.issue).toEqual({ genre: "annule" });
    expect(w.arrete).toBe(true);
    const w2 = new Faux();
    const y = lancerImport(demande, () => {}, env(w2));
    await tour();
    w2.repondre({ genre: "trop-gros", triangles: 5000, borne: 2000 });
    expect(await y.issue).toEqual({ genre: "trop-gros", triangles: 5000, borne: 2000 });
    const w3 = new Faux();
    const z = lancerImport(demande, () => {}, env(w3));
    await tour();
    w3.repondre({ genre: "erreur", code: "illisible", message: "Aucun triangle" });
    expect(await z.issue).toEqual({ genre: "erreur", message: "Aucun triangle" });
  });
  it("Worker module disponible mais impossible à construire : « travailleur indisponible », jamais de calcul direct", async () => {
    const x = lancerImport(demande, () => {}, { creer: () => { throw new Error("refusé"); }, workerDisponible: () => true });
    expect(await x.issue).toEqual({ genre: "erreur", message: "travailleur indisponible" });
  });
  it("panne du Worker pendant l'import : erreur dite, aucun repli sur le fil principal", async () => {
    memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({ trianglesParSeconde: 100, mesure: "essai" }));
    const w = new Faux();
    const x = lancerImport(demande, () => {}, env(w));
    await tour();
    w.emettre("error", {});
    expect(await x.issue).toEqual({ genre: "erreur", message: "travailleur en panne" });
    expect(w.recus).toHaveLength(1);
  });
  it("l'hôte recrée un Worker neuf après une panne non comptée, jamais celui déjà arrêté (relecture B8.3, P2-1)", async () => {
    const faux: Faux[] = [];
    const h = hoteImport({ workerDisponible: () => true, creer: () => { const f = new Faux(); faux.push(f); return f.worker; } })!;
    const premiere = h.hote.demander(NATURE_ETALONNER, {}, { compterEchec: false }).catch((e: unknown) => e);
    await tour();
    faux[0]!.emettre("error", {});
    expect(await premiere).toMatchObject({ code: "interrompu" });
    expect(faux[0]!.arrete).toBe(true);
    const seconde = h.hote.demander(NATURE_ETALONNER, {});
    await tour();
    expect(faux).toHaveLength(2);
    expect(faux[1]!.arrete).toBe(false);
    expect(faux[1]!.recus).toHaveLength(1);
    faux[1]!.repondre({ genre: "etalon", trianglesParSeconde: 10 });
    expect(await seconde).toEqual({ genre: "etalon", trianglesParSeconde: 10 });
    h.hote.arreter();
  });
  it("exécution directe : les progressions « lu » puis « insertion » remontent comme avec un Worker", async () => {
    memoire.set("fadi.sandbox.planche.import.debit", JSON.stringify({ trianglesParSeconde: 100000, mesure: "essai" }));
    const etats: { phase: string; fait: number; total: number }[] = [];
    const x = lancerImport({ format: "obj", donnees: "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 1 1 0\nf 1 2 3\nf 2 4 3\n", echelle: 1, nom: "t" },
      (e) => etats.push({ phase: e.phase, fait: e.fait, total: e.total }), { workerDisponible: () => false });
    expect(await x.issue).toMatchObject({ genre: "fini", triangles: 2 });
    expect(etats[0]).toEqual({ phase: "lecture", fait: 0, total: 0 });
    expect(etats[1]).toEqual({ phase: "insertion", fait: 0, total: 2 }); // « lu »
    expect(etats.at(-1)).toMatchObject({ phase: "insertion", total: 2 });
    expect(etats.at(-1)!.fait).toBe(etats.at(-1)!.total);
  });
  it("sans Worker module (détecté au départ) : mêmes traitements, directement, dès la première demande", async () => {
    let creations = 0;
    const etats: string[] = [];
    const x = lancerImport({ format: "obj", donnees: "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n", echelle: 1, nom: "t" }, (e) => etats.push(e.phase),
      { creer: () => { creations += 1; return new Faux().worker; }, workerDisponible: () => false });
    const issue = await x.issue;
    expect(issue).toMatchObject({ genre: "fini", triangles: 1, ignores: 0, echelle: 1 });
    expect(creations).toBe(0);
    expect(etats[0]).toBe("etalonnage");
    expect(lireDebit()?.trianglesParSeconde).toBeGreaterThan(0);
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
        // Faux Worker sur un vrai MessageChannel : la portée du module est port1, l'hôte écoute port2.
        const client = {postMessage:(m:unknown,t?:Transferable[])=>port2.postMessage(m,t??[]),
          addEventListener:(type:string,f:EventListener)=>port2.addEventListener(type,f),removeEventListener:()=>{},
          terminate:()=>{port2.onmessage=null;}} as unknown as Worker;
        port2.start();
        envois.mockClear();
        const issue = await lancerImport({genre:"reference",lecture},()=>{},{creer:()=>client,workerDisponible:()=>true}).issue;
        if (issue.genre!=="fini-reference") throw Error(issue.genre);
        const fin = envois.mock.calls.filter(([m])=>(m as {valeur?:{genre?:string}}).valeur?.genre==="fini-reference");
        expect(fin).toHaveLength(1);
        const message = (fin[0]![0] as {valeur:Extract<ReponseImport,{genre:"fini-reference"}>}).valeur;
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
    const travail=lancerImport({genre:"reference",lecture:sceneStep(0)},()=>{},env(w));
    await tour();
    w.repondre({...message,...erreur});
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
  const demandes: Recue[] = [];
  const ecouteurs: Record<string, ((e: unknown) => void)[]> = {};
  const client = {
    addEventListener: (type: string, f: (e: unknown) => void) => { (ecouteurs[type] ??= []).push(f); },
    removeEventListener: () => {}, terminate: arreter,
    postMessage(m: Recue) { demandes.push(m); port1.postMessage(m); },
  } as unknown as Worker;
  const emettre = (type: string, e: unknown) => { for (const f of ecouteurs[type] ?? []) f(e); };
  const reception = new Promise<void>(resolve => {
    port1.onmessage = e => {
      if (e.data === "fin-du-test") resolve();
      else if (e.data === "messageerror") emettre("messageerror", new MessageEvent("messageerror"));
      else emettre("message", e);
    };
    port2.onmessage = e => {
      port2.postMessage(reponse === "messageerror" ? reponse : { id: (e.data as Recue).id, valeur: reponse });
      port2.postMessage("fin-du-test");
    };
  });
  const travail = lancerImport({genre:"reference",lecture:sceneStep(0)},()=>{}, {creer:()=>client, workerDisponible:()=>true});
  try {
    await reception;
    const issue = await travail.issue;
    expect(arreter).toHaveBeenCalledTimes(1);
    expect(demandes.map(m=>m.nature)).toEqual([etalonnage ? NATURE_ETALONNER : NATURE_REFERENCE]);
    return issue;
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

function ifcReferenceEssai(): string {
  const rectangle = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const boite = pousserTirer(rectangle, Object.keys(rectangle.racine.faces)[0]!, 1).modele;
  const groupe = grouper(boite, [...Object.keys(boite.racine.faces), ...Object.keys(boite.racine.aretes)], { nom: "Boîte", genre: "composant" }).modele;
  return exporterIfc(groupe, "Essai", new Date("2026-10-21T12:00:00Z")).contenu;
}

async function avecPortWorker<T>(travail: (environnement: EnvironnementImport) => Promise<T>): Promise<T> {
  const { port1, port2 } = new MessageChannel();
  brancher(port1 as unknown as PorteeWorker, TRAITEMENTS_IMPORT);
  const worker = {
    postMessage: (message: unknown, transfert?: Transferable[]) => port2.postMessage(message, transfert ?? []),
    addEventListener: (genre: string, ecouter: EventListener) => port2.addEventListener(genre, ecouter),
    removeEventListener: (genre: string, ecouter: EventListener) => port2.removeEventListener(genre, ecouter),
    terminate: () => port2.close(),
  } as unknown as Worker;
  port2.start();
  try {
    return await travail({ creer: () => worker, workerDisponible: () => true });
  } finally {
    port1.close();
    port2.close();
  }
}

describe("PL2-069 — lecture des fichiers de référence", () => {
  const obj = "v 500000.1 0 0\nv 500002 0 0\nv 500000.1 2 0\nf 1 2 3\n";
  const stl = "solid essai\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 2 0\nendloop\nendfacet\nendsolid essai\n";
  const fichiers: readonly (readonly [FormatImport, () => string, number])[] = [
    ["obj", () => obj, 1],
    ["stl", () => stl, 1],
    ["ifc", ifcReferenceEssai, 12],
  ];

  it.each(fichiers)("%s conserve ses triangles, son échelle et sa précision au chargement et à la relecture", async (format, texte, n) => {
    const contenu = texte();
    const fichier = new Blob([contenu]);
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const lecture = lireMaillages(format, octets);
    const attendu = positionsReference(lecture.maillages);
    expect(attendu.triangles).toBe(n);

    // L'archive renvoie le fichier d'origine, sous forme d'ArrayBuffer.
    const buffer = await fichier.arrayBuffer();
    const frontal = { echelle: lecture.echelleFichier ?? 1, placement: { x: 0, y: 0, z: 0, rotation: 0 } };
    for (const demande of [
      { format, donnees: fichier, archive: false },
      { format, donnees: buffer, archive: true },
    ]) {
      const lu = await avecPortWorker((env) => lireReferenceHorsFil(demande, new AbortController().signal, env));
      if (lu.genre !== "fichier-reference-lu") throw new Error(JSON.stringify(lu));
      expect(lu.triangles).toBe(n);
      expect(lu.echelleFichier).toBe(lecture.echelleFichier);
      expect(lu.positions).toEqual(attendu.positions);
      expect(trianglesAuProjet(frontal, lu.positions)).toEqual(trianglesAuProjet(frontal, attendu.positions));
    }
    expect(buffer.byteLength).toBe(0);
    expect(await fichier.text()).toBe(contenu);
  });

  it.each([
    ["obj", "v 0 0 0\nf 1 2 3\n", "lecture"],
    ["stl", "solid vide\nendsolid vide\n", "lecture"],
    ["ifc", "ISO-10303-21;\nDATA;\nENDSEC;\n", "lecture"],
  ] as const)("%s conserve le refus d'un fichier illisible ou vide", async (format, texte, code) => {
    expect(() => lireMaillages(format, texte)).toThrow();
    const issue = await avecPortWorker((env) => lireReferenceHorsFil({ format, donnees: new Blob([texte]), archive: false }, new AbortController().signal, env));
    expect(issue).toEqual({ genre: "erreur", code });
  });

  it("conserve le refus d'unité IFC", async () => {
    const texte = ifcReferenceEssai().replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,.MEGA.,.METRE.)");
    expect(() => lireMaillages("ifc", texte)).toThrow();
    const issue = await avecPortWorker((env) => lireReferenceHorsFil({ format: "ifc", donnees: new Blob([texte]), archive: false }, new AbortController().signal, env));
    expect(issue).toEqual({ genre: "erreur", code: "unite" });
  });

  it("IFC à deux unités : la contradiction est dite, et l'échelle déjà choisie permet de le relire", async () => {
    const texte = ifcReferenceEssai().replace(/#(\d+)=IFCSIUNIT\(\*,\.LENGTHUNIT\.,\$,\.METRE\.\);/, "$&\n#90001=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);").replace("IFCUNITASSIGNMENT((", "IFCUNITASSIGNMENT((#90001,");
    const lire = (metresParUnite?: number) => avecPortWorker((env) => lireReferenceHorsFil({ format: "ifc", donnees: new Blob([texte]), archive: false, ...(metresParUnite ? { metresParUnite } : {}) }, new AbortController().signal, env));
    expect(await lire()).toEqual({ genre: "erreur", code: "unite-contradictoire" });
    expect(await lire(0.001)).toMatchObject({ genre: "fichier-reference-lu", echelleFichier: 0.001 });
  });

  it("sans Worker, refuse sans lire le Blob ni créer de travailleur", async () => {
    const blob = new Blob([obj]);
    const lire = vi.spyOn(blob, "arrayBuffer");
    const creer = vi.fn(() => new Faux().worker);
    const issue = await lireReferenceHorsFil({ format: "obj", donnees: blob, archive: false }, new AbortController().signal, { creer, workerDisponible: () => false });
    expect(issue).toEqual({ genre: "erreur", code: "travailleur-indisponible" });
    expect(creer).not.toHaveBeenCalled();
    expect(lire).not.toHaveBeenCalled();
  });

  it("un Worker déjà occupé est arrêté et sa réponse tardive ne change pas l'annulation", async () => {
    const controle = new AbortController();
    const worker = new Faux();
    const promesse = lireReferenceHorsFil({ format: "obj", donnees: new Blob([obj]), archive: false }, controle.signal, env(worker));
    await tour();
    expect(worker.recus).toHaveLength(1);
    expect(worker.recus[0]?.nature).toBe(NATURE_LIRE_REFERENCE_FICHIER);
    controle.abort();
    worker.repondre({ genre: "fichier-reference-lu", triangles: 1, positions: new Float32Array(9), precision: "exacte", source: null, echelleFichier: null });
    expect(await promesse).toEqual({ genre: "annule" });
    expect(worker.arrete).toBe(true);
  });

  it("refuse une réponse qui ne contient pas les positions annoncées", async () => {
    const worker = new Faux();
    const promesse = lireReferenceHorsFil({ format: "obj", donnees: new Blob([obj]), archive: false }, new AbortController().signal, env(worker));
    await tour();
    worker.repondre({ genre: "fichier-reference-lu", triangles: 2, positions: new Float32Array(9), precision: "exacte", source: null, echelleFichier: null });
    expect(await promesse).toEqual({ genre: "erreur", code: "lecture" });
    expect(worker.arrete).toBe(true);
  });
});
