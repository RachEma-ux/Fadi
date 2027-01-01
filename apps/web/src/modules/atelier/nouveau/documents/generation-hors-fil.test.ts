/**
 * Compute Engine, lot B8.2c (CE-08, publication) : génération des documents de l'Atelier sur le protocole commun des
 * Workers. Le Worker (vrai module, exécuté dans le processus d'essai par un faux Worker) et l'exécution directe rendent
 * les mêmes vues et feuilles que le code pur (comparées à l'appel direct) ; une génération remplacée
 * n'est jamais rendue ; la même clé ne recalcule pas ; une panne est dite, sans rejeu sur le fil principal ; une réponse
 * forgée est refusée. Jeu : P.118 natif du dépôt.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  appliquerLot, composerFeuille, CONTRAT_COMMANDES, empreinteFeuille, empreinteVue, genererVue, importerModeleNatif, m, objetsDeClasse, paramsDeDefinition, pt, serialisationStable, VERSION_CALCUL_DESSINS,
  type Commande, type JeuNatif, type ModeleAtelier, type ParamsFeuille,
} from "@parcours/atelier-model";
import { describe, expect, it, vi } from "vitest";
import { ErreurHote } from "../../../../lib/calcul/hote-worker";
import {
  CANAL_COMPARAISON, CANAL_EMPREINTES, CANAL_FEUILLE, CANAL_VUE, cleGeneration, cleGenerationVersion, creerCalculGeneration, empreintesDocumentsHorsFil, MESSAGE_GENERATION_IMPOSSIBLE, MESSAGE_GENERATION_INDISPONIBLE, MESSAGE_GENERATION_INTERROMPUE, messageGeneration,
} from "./generation-client";
import { motifDemandeEmpreintes, motifDemandeFeuille, motifDemandeVue, motifReponseEmpreintes, motifReponseFeuille, motifReponseVue, NATURE_FEUILLE, NATURE_VUE } from "./generation-traitements";
import { serialiserCleCalcul } from "../../../../lib/calcul/cle-calcul";

vi.setConfig({ testTimeout: 60_000 });

/** P.118 natif du dépôt : le jeu peut évoluer, la comparaison se fait toujours avec le code pur. */
const JEU = JSON.parse(readFileSync(new URL("../../../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const COMMANDES: Commande[] = [
  { type: "vue.creer", params: { id: "v-plan", type: "plan", titre: "Plan du RDC", echelle: 200, niveauId: "rdc" } },
  { type: "vue.creer", params: { id: "v-facade", type: "facade", titre: "Façade sud", echelle: 200, orientation: "sud" } },
  { type: "vue.creer", params: { id: "v-coupe", type: "coupe", titre: "Coupe AA", echelle: 200, ligneA: pt(-30, 5), ligneB: pt(30, 5) } },
  { type: "feuille.creer", params: { id: "f-a3", titre: "Plan et façade", numero: "A-101", format: "A3", orientation: "paysage", vues: [{ vueId: "v-plan", x: 120, y: 170 }, { vueId: "v-facade", x: 300, y: 200 }] } },
];
const ETAT: ModeleAtelier = appliquerLot(importerModeleNatif(JEU).modele, { requestId: "b82c", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "B8.2c", commands: COMMANDES }).etat;
const PROJET = { nom: "Escalier B et mezzanine", code: "P.118" };
const REVISION = 12;
const PROJET_ID = "projet-essai";
const sha = (v: unknown) => createHash("sha256").update(serialisationStable(v)).digest("hex");

const paramsVue = (id: string) => paramsDeDefinition(ETAT.definitions[id]!);
const paramsFeuille = () => ETAT.definitions["f-a3"]!.params as unknown as ParamsFeuille;
const demandeVue = (id: string) => ({ etat: ETAT, params: paramsVue(id), definitionId: id, options: {} });
const cleVue = (id: string) => cleGeneration(NATURE_VUE, PROJET_ID, id, empreinteVue(ETAT, paramsVue(id)), null, {});
const demandeFeuille = () => ({ etat: ETAT, params: paramsFeuille(), revision: REVISION, projet: PROJET, definitionId: "f-a3", options: {} });
const cleFeuille = () => cleGeneration(NATURE_FEUILLE, PROJET_ID, "f-a3", empreinteFeuille(ETAT, paramsFeuille(), PROJET), REVISION, {});

type Mode = "reel" | "plante" | "forge";

class FauxWorker extends EventTarget {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  termine = false;
  recues = 0;
  private readonly portee: { onmessage: ((e: { data: unknown }) => unknown) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
  private readonly pret: Promise<void>;
  constructor(private readonly mode: Mode) {
    super();
    this.portee = { onmessage: null, postMessage: (m, t) => this.rendre(m, t) };
    this.pret = mode === "reel" ? this.charger() : Promise.resolve();
  }
  private async charger(): Promise<void> {
    const g = globalThis as { self?: unknown };
    const avant = g.self;
    g.self = this.portee;
    vi.resetModules();
    try { await import("./generation.worker"); } finally { g.self = avant; }
  }
  private rendre(m: unknown, transfert?: Transferable[]): void {
    const data = structuredClone(m, transfert ? { transfer: transfert } : undefined);
    setTimeout(() => { if (!this.termine) { const e = new MessageEvent("message", { data }); this.onmessage?.(e); this.dispatchEvent(e); } }, 0);
  }
  postMessage(m: unknown): void {
    const data = structuredClone(m) as { id: number };
    this.recues++;
    void this.pret.then(() => {
      if (this.termine) return;
      if (this.mode === "plante") {
        setTimeout(() => { if (!this.termine) { const e = new Event("error"); this.onerror?.(e); this.dispatchEvent(e); } }, 0);
        return;
      }
      // Valeur bien enveloppée mais forgée : primitives illisibles.
      if (this.mode === "forge") { this.rendre({ id: data.id, valeur: { vue: { primitives: "forgé", empreinte: "x", avertissements: [] }, ms: 0 } }); return; }
      (globalThis as { self?: unknown }).self = this.portee;
      void this.portee.onmessage?.({ data });
    });
  }
  terminate(): void { this.termine = true; }
}

const avecFaux = (mode: Mode) => {
  const crees: FauxWorker[] = [];
  const calcul = creerCalculGeneration({ creer: () => { const w = new FauxWorker(mode); crees.push(w); return w as unknown as Worker; }, workerDisponible: () => true });
  return { calcul, crees };
};
const code = async (p: Promise<unknown>) => p.then(() => "resolue", (e: unknown) => (e instanceof ErreurHote ? e.code : String(e)));

describe("B8.2c : génération des documents de l'Atelier hors du fil principal", () => {
  it("sans Worker, l'exécution directe rend les vues et la feuille du code pur", async () => {
    const calcul = creerCalculGeneration({ workerDisponible: () => false });
    for (const id of ["v-plan", "v-facade", "v-coupe"]) {
      const v = await calcul.vue(cleVue(id), demandeVue(id), { projetId: PROJET_ID });
      expect(sha(v)).toBe(sha(genererVue(ETAT, paramsVue(id), id)));
    }
    const f = await calcul.feuille(cleFeuille(), demandeFeuille(), { projetId: PROJET_ID });
    expect(sha(f)).toBe(sha(composerFeuille(ETAT, paramsFeuille(), REVISION, PROJET, "f-a3")));
  });

  it("par le Worker (vrai module) : mêmes vues et même feuille ; la même clé ne recalcule pas", async () => {
    const { calcul, crees } = avecFaux("reel");
    for (const id of ["v-plan", "v-coupe"]) {
      const v = await calcul.vue(cleVue(id), demandeVue(id), { projetId: PROJET_ID, canal: CANAL_VUE });
      expect(sha(v)).toBe(sha(genererVue(ETAT, paramsVue(id), id)));
    }
    const f = await calcul.feuille(cleFeuille(), demandeFeuille(), { projetId: PROJET_ID, canal: CANAL_FEUILLE });
    expect(sha(f)).toBe(sha(composerFeuille(ETAT, paramsFeuille(), REVISION, PROJET, "f-a3")));
    // Même clé que le dernier résultat du canal : rendu sans recalcul.
    const encore = await calcul.feuille(cleFeuille(), demandeFeuille(), { projetId: PROJET_ID, canal: CANAL_FEUILLE });
    expect(sha(encore)).toBe(sha(f));
    expect(calcul.diagnostic).toEqual({ creations: 1, calculs: 3 });
    expect(crees[0]!.recues).toBe(3);
    calcul.arreter();
  });

  it("version du calcul : même version, résultat relu ; version changée, recalcul ; la version est celle de l'empreinte du modèle", async () => {
    expect(cleVue("v-plan").versionAlgorithme).toBe(VERSION_CALCUL_DESSINS);
    const calcul = creerCalculGeneration({ workerDisponible: () => false });
    const demander = (versionAlgorithme: string) =>
      calcul.vue({ ...cleVue("v-plan"), versionAlgorithme }, demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
    const premiere = await demander(VERSION_CALCUL_DESSINS);
    expect(await demander(VERSION_CALCUL_DESSINS)).toBe(premiere);
    expect(calcul.diagnostic.calculs).toBe(1);
    const suivante = await demander(`${VERSION_CALCUL_DESSINS}-suivante`);
    expect(suivante).not.toBe(premiere);
    expect(calcul.diagnostic.calculs).toBe(2);
  });

  it("la clé change avec les traits externes, la révision d'une feuille et le projet", () => {
    const e = (c: ReturnType<typeof cleVue>) => JSON.stringify(c);
    const base = cleVue("v-plan");
    expect(e(cleGeneration(NATURE_VUE, PROJET_ID, "v-plan", base.references[0]!.revision, null, { externes: [] }))).not.toBe(e(base));
    expect(e(cleGeneration(NATURE_VUE, PROJET_ID, "v-plan", base.references[0]!.revision, null, { externes: [{ id: "r", traits: null }] })))
      .not.toBe(e(cleGeneration(NATURE_VUE, PROJET_ID, "v-plan", base.references[0]!.revision, null, { externes: [] })));
    expect(e(cleGeneration(NATURE_VUE, "autre", "v-plan", base.references[0]!.revision, null, {}))).not.toBe(e(base));
    expect(e(cleGeneration(NATURE_FEUILLE, PROJET_ID, "f-a3", "x", 13, {}))).not.toBe(e(cleGeneration(NATURE_FEUILLE, PROJET_ID, "f-a3", "x", 12, {})));
  });

  it("une génération plus récente sur le canal écarte la précédente sans arrêter le Worker ; sans canal, rien n'est écarté", async () => {
    const { calcul, crees } = avecFaux("reel");
    const premiere = calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
    const sansCanal = calcul.vue(cleVue("v-facade"), demandeVue("v-facade"), { projetId: PROJET_ID });
    const seconde = calcul.vue(cleVue("v-coupe"), demandeVue("v-coupe"), { projetId: PROJET_ID, canal: CANAL_VUE });
    const e = await premiere.catch((x: unknown) => x);
    expect(e instanceof ErreurHote && e.code).toBe("remplacee");
    expect(messageGeneration(e)).toBeNull();
    expect(sha(await seconde)).toBe(sha(genererVue(ETAT, paramsVue("v-coupe"), "v-coupe")));
    expect(sha(await sansCanal)).toBe(sha(genererVue(ETAT, paramsVue("v-facade"), "v-facade")));
    expect(crees.filter((w) => w.termine)).toHaveLength(0);
    calcul.arreter();
  });

  it("B8.2d : vue d'une version sur son propre canal ; n'écarte pas l'aperçu ; même clé sans recalcul ; autre version la remplace", async () => {
    // « Version » d'essai : le P.118 après une commande réelle (épaisseur d'un mur du RDC), comme une version enregistrée.
    const mur = objetsDeClasse(ETAT, "mur", "rdc")[0]!;
    const version = appliquerLot(ETAT, { requestId: "v", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "v", commands: [{ type: "objet.modifier", params: { id: mur.id, params: { epaisseur: m(0.31) } } }] }).etat;
    const p = paramsVue("v-plan");
    const cleVersion = (e: ModeleAtelier) => cleGeneration(NATURE_VUE, PROJET_ID, "v-plan", empreinteVue(e, p), null, {});
    const demandeVersion = (e: ModeleAtelier) => ({ etat: e, params: p, definitionId: "v-plan", options: {} });
    expect(empreinteVue(version, p)).not.toBe(empreinteVue(ETAT, p));
    const { calcul, crees } = avecFaux("reel");
    const courant = calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
    const premiere = calcul.vue(cleVersion(ETAT), demandeVersion(ETAT), { projetId: PROJET_ID, canal: CANAL_COMPARAISON });
    const autre = calcul.vue(cleVersion(version), demandeVersion(version), { projetId: PROJET_ID, canal: CANAL_COMPARAISON });
    // Une autre version sur le canal de comparaison remplace la précédente ; l'aperçu courant n'est pas écarté.
    const e = await premiere.catch((x: unknown) => x);
    expect(e instanceof ErreurHote && e.code).toBe("remplacee");
    expect(sha(await courant)).toBe(sha(genererVue(ETAT, p, "v-plan")));
    const v = await autre;
    expect(sha(v)).toBe(sha(genererVue(version, p, "v-plan")));
    const avant = calcul.diagnostic.calculs;
    expect(sha(await calcul.vue(cleVersion(version), demandeVersion(version), { projetId: PROJET_ID, canal: CANAL_COMPARAISON }))).toBe(sha(v));
    expect(calcul.diagnostic.calculs).toBe(avant);
    expect(crees).toHaveLength(1);
    expect(crees[0]!.termine).toBe(false);
    calcul.arreter();
  });

  it("panne du Worker : interrompu, jamais rejoué sur le fil principal ; indisponible après trois pannes, sans nouveau Worker", async () => {
    const { calcul, crees } = avecFaux("plante");
    const codes: string[] = [];
    for (let k = 0; k < 4; k++) codes.push(await code(calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE })));
    expect(codes).toEqual(["interrompu", "interrompu", "interrompu", "indisponible"]);
    expect(crees).toHaveLength(3);
    // Aucun résultat retenu : la même clé redemande (et reste indisponible).
    expect(calcul.diagnostic.calculs).toBe(4);
    // « Réessayer » : un Worker neuf est créé, avec trois nouveaux essais avant l'indisponibilité.
    calcul.relancer();
    expect(await code(calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE }))).toBe("interrompu");
    expect(crees).toHaveLength(4);
  });

  it("réponse forgée refusée (EX-063) : jamais rendue, Worker arrêté", async () => {
    const { calcul, crees } = avecFaux("forge");
    expect(await code(calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID }))).toBe("invalide");
    expect(crees[0]!.termine).toBe(true);
  });

  it("une demande mal formée est refusée par le traitement (erreur de calcul, Worker sain)", async () => {
    const { calcul, crees } = avecFaux("reel");
    const r = await calcul.vue(cleVue("v-plan"), { ...demandeVue("v-plan"), definitionId: "" }, { projetId: PROJET_ID }).catch((x: unknown) => x);
    expect(r instanceof ErreurHote && r.code).toBe("calcul");
    expect(messageGeneration(r)).toBe(MESSAGE_GENERATION_IMPOSSIBLE);
    expect(crees[0]!.termine).toBe(false);
    calcul.arreter();
  });

  it("messages d'interface et validations", () => {
    expect(messageGeneration(new ErreurHote("interrompu", ""))).toBe(MESSAGE_GENERATION_INTERROMPUE);
    expect(messageGeneration(new ErreurHote("delai", ""))).toBe(MESSAGE_GENERATION_INTERROMPUE);
    expect(messageGeneration(new ErreurHote("indisponible", ""))).toBe(MESSAGE_GENERATION_INDISPONIBLE);
    expect(messageGeneration(new ErreurHote("annulee", ""))).toBeNull();
    expect(motifDemandeVue(demandeVue("v-plan"))).toBeNull();
    expect(motifDemandeVue({ ...demandeVue("v-plan"), etat: null })).toBe("modèle absent");
    expect(motifDemandeVue({ ...demandeVue("v-plan"), options: { externes: "x" } })).toBe("traits externes invalides");
    expect(motifDemandeFeuille(demandeFeuille())).toBeNull();
    expect(motifDemandeFeuille({ ...demandeFeuille(), revision: 1.5 })).toBe("révision invalide");
    expect(motifDemandeFeuille({ ...demandeFeuille(), projet: { nom: "P" } })).toBe("projet invalide");
    const v = genererVue(ETAT, paramsVue("v-plan"), "v-plan");
    expect(motifReponseVue({ vue: v, ms: 1 })).toBeNull();
    expect(motifReponseVue({ vue: { ...v, objets: [1] }, ms: 1 })).toBe("objets invalides");
    expect(motifReponseVue({ vue: v })).toBe("réponse invalide");
    const f = composerFeuille(ETAT, paramsFeuille(), REVISION, PROJET, "f-a3");
    expect(motifReponseFeuille({ feuille: f, ms: 1 })).toBeNull();
    expect(motifReponseFeuille({ feuille: { ...f, largeur: 0 }, ms: 1 })).toBe("dimensions invalides");
    expect(motifReponseFeuille({ feuille: { ...f, primitives: [{}] }, ms: 1 })).toBe("primitives invalides");
  });
});

describe("B8.2c-R : détection du Worker module au départ, valeur retenue gelée", () => {
  it("sans Worker module détecté, aucun Worker n'est construit : exécution directe dès la première demande", async () => {
    let construits = 0;
    const creer = () => { construits++; return new FauxWorker("reel") as unknown as Worker; };
    // Détection par défaut (ici, pas de Worker dans l'environnement d'essai) puis détection explicite.
    for (const calcul of [creerCalculGeneration({ creer }), creerCalculGeneration({ creer, workerDisponible: () => false })]) {
      const v = await calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
      expect(sha(v)).toBe(sha(genererVue(ETAT, paramsVue("v-plan"), "v-plan")));
      expect(calcul.diagnostic.creations).toBe(0);
    }
    expect(construits).toBe(0);
  });

  it("la détection n'a lieu qu'une fois par client", async () => {
    let essais = 0;
    const crees: FauxWorker[] = [];
    const calcul = creerCalculGeneration({ creer: () => { const w = new FauxWorker("reel"); crees.push(w); return w as unknown as Worker; }, workerDisponible: () => { essais++; return true; } });
    await calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
    await calcul.vue(cleVue("v-coupe"), demandeVue("v-coupe"), { projetId: PROJET_ID, canal: CANAL_VUE });
    expect(essais).toBe(1);
    expect(crees.length).toBe(1);
    calcul.arreter();
  });

  it("en développement, la valeur venue du Worker et retenue par canal est gelée ; la même clé la redonne telle quelle", async () => {
    const calcul = creerCalculGeneration({ creer: () => new FauxWorker("reel") as unknown as Worker, workerDisponible: () => true, figer: true });
    const v = await calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE });
    expect(Object.isFrozen(v)).toBe(true);
    expect(Object.isFrozen(v.primitives)).toBe(true);
    expect(() => { (v as { empreinte: string }).empreinte = "x"; }).toThrow(TypeError);
    expect(await calcul.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE })).toBe(v);
    calcul.arreter();
  });

  it("hors développement, ou en exécution directe (valeur partagée avec le modèle), rien n'est gelé", async () => {
    const parWorker = creerCalculGeneration({ creer: () => new FauxWorker("reel") as unknown as Worker, workerDisponible: () => true, figer: false });
    expect(Object.isFrozen(await parWorker.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE }))).toBe(false);
    parWorker.arreter();
    const direct = creerCalculGeneration({ workerDisponible: () => false, figer: true });
    expect(Object.isFrozen(await direct.vue(cleVue("v-plan"), demandeVue("v-plan"), { projetId: PROJET_ID, canal: CANAL_VUE }))).toBe(false);
  });
});

describe("B8.2e : empreintes hors du fil principal, vue d'une version sans hachage", () => {
  const attendues = () => ({
    vues: Object.fromEntries(["v-coupe", "v-facade", "v-plan"].map((id) => [id, empreinteVue(ETAT, paramsVue(id))])),
    feuilles: { "f-a3": empreinteFeuille(ETAT, paramsFeuille(), PROJET) },
  });

  it("les empreintes du Worker (vrai module) et de l'exécution directe sont celles du code pur, pour toutes les vues et feuilles", async () => {
    const { calcul } = avecFaux("reel");
    const parWorker = await calcul.empreintes({ etat: ETAT, projet: PROJET }, { projetId: PROJET_ID, canal: CANAL_EMPREINTES });
    expect(parWorker).toEqual(attendues());
    calcul.arreter();
    const direct = creerCalculGeneration({ workerDisponible: () => false });
    expect(await direct.empreintes({ etat: ETAT, projet: PROJET }, { projetId: PROJET_ID })).toEqual(attendues());
  });

  it("une demande par modèle, partagée ; un autre modèle relance ; un modèle plus récent écarte le précédent, qui n'est pas retenu", async () => {
    const { calcul } = avecFaux("reel");
    const a = empreintesDocumentsHorsFil(ETAT, PROJET, { projetId: PROJET_ID }, calcul);
    expect(empreintesDocumentsHorsFil(ETAT, PROJET, { projetId: PROJET_ID }, calcul)).toBe(a);
    expect(await a).toEqual(attendues());
    expect(calcul.diagnostic.calculs).toBe(1);
    // Deux modèles nouveaux de suite : le premier est remplacé (jamais rendu), le second rendu.
    const e1 = { ...ETAT }, e2 = { ...ETAT };
    const r1 = empreintesDocumentsHorsFil(e1, PROJET, { projetId: PROJET_ID }, calcul);
    const r2 = empreintesDocumentsHorsFil(e2, PROJET, { projetId: PROJET_ID }, calcul);
    const x = await r1.catch((e: unknown) => e);
    expect(x instanceof ErreurHote && x.code).toBe("remplacee");
    expect(await r2).toEqual(attendues());
    // Le calcul écarté n'est pas retenu : redemandé, il est relancé.
    const r1bis = empreintesDocumentsHorsFil(e1, PROJET, { projetId: PROJET_ID }, calcul);
    expect(r1bis).not.toBe(r1);
    expect(await r1bis).toEqual(attendues());
    calcul.arreter();
  });

  it("un échec n'est pas retenu : sur le même modèle, l'appel suivant redemande et rend le résultat", async () => {
    const demandes: unknown[] = [];
    const calcul = {
      empreintes: (d: unknown) => {
        demandes.push(d);
        return demandes.length === 1 ? Promise.reject(new ErreurHote("interrompu", MESSAGE_GENERATION_INTERROMPUE)) : Promise.resolve(attendues());
      },
      vue: () => Promise.reject(new Error("non utilisé")),
      feuille: () => Promise.reject(new Error("non utilisé")),
      arreter: () => {},
    } as unknown as Parameters<typeof empreintesDocumentsHorsFil>[3];
    const modele = { ...ETAT };
    const echec = await empreintesDocumentsHorsFil(modele, PROJET, { projetId: PROJET_ID }, calcul).catch((e: unknown) => e);
    expect(echec instanceof ErreurHote && echec.code).toBe("interrompu");
    expect(await empreintesDocumentsHorsFil(modele, PROJET, { projetId: PROJET_ID }, calcul)).toEqual(attendues());
    expect(demandes).toHaveLength(2);
    // Réussi, il est retenu : un troisième appel ne redemande rien.
    await empreintesDocumentsHorsFil(modele, PROJET, { projetId: PROJET_ID }, calcul);
    expect(demandes).toHaveLength(2);
  });

  it("validation des empreintes (EX-063)", () => {
    expect(motifDemandeEmpreintes({ etat: ETAT, projet: PROJET })).toBeNull();
    expect(motifDemandeEmpreintes({ etat: ETAT })).toBe("projet invalide");
    expect(motifReponseEmpreintes({ ...attendues(), ms: 1 })).toBeNull();
    expect(motifReponseEmpreintes({ vues: { v: "pas une empreinte" }, feuilles: {}, ms: 1 })).toBe("empreintes invalides");
    expect(motifReponseEmpreintes({ vues: {}, ms: 1 })).toBe("empreintes invalides");
  });

  it("vue d'une version : clé sans empreinte du modèle (version, révision, paramètres) ; l'empreinte revient du Worker", async () => {
    const version = { id: "ver-1", revision: 11 };
    const cle = cleGenerationVersion(PROJET_ID, "v-facade", version, paramsVue("v-facade"));
    const texte = serialiserCleCalcul(cle);
    expect(texte).not.toContain(empreinteVue(ETAT, paramsVue("v-facade")));
    expect(serialiserCleCalcul(cleGenerationVersion(PROJET_ID, "v-facade", { ...version, revision: 12 }, paramsVue("v-facade")))).not.toBe(texte);
    expect(serialiserCleCalcul(cleGenerationVersion(PROJET_ID, "v-facade", version, { ...paramsVue("v-facade"), echelle: 100 }))).not.toBe(texte);
    const { calcul } = avecFaux("reel");
    const v = await calcul.vue(cle, demandeVue("v-facade"), { projetId: PROJET_ID, canal: CANAL_COMPARAISON });
    expect(v.empreinte).toBe(empreinteVue(ETAT, paramsVue("v-facade")));
    expect(await calcul.vue(cle, demandeVue("v-facade"), { projetId: PROJET_ID, canal: CANAL_COMPARAISON })).toBe(v);
    expect(calcul.diagnostic.calculs).toBe(1);
    calcul.arreter();
  });
});
