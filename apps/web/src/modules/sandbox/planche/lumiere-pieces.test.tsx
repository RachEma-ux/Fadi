/** Lumière des pièces (X-357) : calcul réparti sur plusieurs fils, annulation, échec dit, panneaux. */
import { CIEL_UNIFORME, type ReglagesLumiere, type ScenePresentation, type SurfaceLumiere, ajouterRectangle, calculerLumiere, eclairageDePresentation, modeleVide, preparerScenePresentation, v3 } from "@parcours/sandbox-planche-model";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PorteeWorker, brancher } from "../../../lib/calcul/protocole-worker";
import { budgetNavigateur } from "../../../lib/calcul/budget";
import type { DemandeWorker } from "../../../lib/calcul/hote-worker";
import { calculerCarte, eclairerScene } from "./lumiere-client";
import { AvanceeLumiere, type LumierePieces, ReglageLumiere, eclairerCopie, eclairerOuGarder, useLumierePieces } from "./lumiere-pieces";
import { traitementsLumiere } from "./lumiere-traitements";

vi.mock("./lumiere-client", async (original) => {
  const vrai = await original<typeof import("./lumiere-client")>();
  return { ...vrai, eclairerScene: vi.fn(vrai.eclairerScene) };
});

/** Fil d'essai : les vrais traitements, sur le fil courant, avec copie des messages. */
class FilEssai extends EventTarget {
  static vivants = 0;
  private arrete = false;
  private readonly portee: PorteeWorker = { onmessage: null, postMessage: (d) => !this.arrete && queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: structuredClone(d) }))) };
  constructor(muet = false) {
    super();
    FilEssai.vivants++;
    if (!muet) brancher(this.portee, traitementsLumiere());
  }
  postMessage(d: unknown) {
    const copie = structuredClone(d);
    setTimeout(() => !this.arrete && this.portee.onmessage?.(new MessageEvent("message", { data: copie as DemandeWorker })), 0);
  }
  terminate() {
    if (!this.arrete) FilEssai.vivants--;
    this.arrete = true;
  }
}
const sol = (y: number): SurfaceLumiere => ({ positions: [0, y, 0, 4, y, 0, 4, y, 4, 0, y, 4], indices: [0, 2, 1, 0, 3, 2], couleur: [0.7, 0.7, 0.7], opacite: 1 });
const REGLAGES: ReglagesLumiere = { pas: 0.5, rayons: 16, rebonds: 2, ciel: { haut: [1, 1, 1], bas: [0.2, 0.2, 0.2] }, soleil: { vers: [0, 1, 0], eclairement: [2, 2, 2] } };
const creer = () => new FilEssai() as unknown as Worker;

describe("calcul réparti", () => {
  beforeEach(() => {
    FilEssai.vivants = 0;
    vi.stubGlobal("Worker", FilEssai);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("même carte sur un fil, sur trois fils et sans fil ; progression croissante ; aucun fil ne reste", async () => {
    const surfaces = [sol(0), sol(2)], attendue = calculerLumiere(surfaces, REGLAGES);
    for (const fils of [1, 3]) {
      const parts: number[] = [];
      const c = await calculerCarte(surfaces, REGLAGES, { fils, creer, avancer: (p) => parts.push(p) });
      expect(Array.from(c.valeurs)).toEqual(Array.from(attendue.valeurs));
      expect(parts.at(-1)).toBe(1);
      expect([...parts].sort((a, b) => a - b)).toEqual(parts);
      expect(FilEssai.vivants).toBe(0);
    }
  });

  it("pas plus de fils que de places de calcul", async () => {
    const places = budgetNavigateur.places;
    try {
      for (const n of [1, 3]) {
        budgetNavigateur.regler(n);
        let crees = 0;
        await calculerCarte([sol(0)], REGLAGES, { creer: () => { crees++; return creer(); } });
        expect(crees).toBe(n);
      }
    } finally {
      budgetNavigateur.regler(places);
    }
  });

  it("annulée pendant le calcul : refusée, fils arrêtés", async () => {
    const arret = new AbortController();
    const p = calculerCarte([sol(0)], REGLAGES, { fils: 2, creer: () => new FilEssai(true) as unknown as Worker, signal: arret.signal });
    arret.abort();
    await expect(p).rejects.toMatchObject({ code: "annulee" });
    expect(FilEssai.vivants).toBe(0);
  });
});

describe("la présentation ne dépend jamais du calcul", () => {
  const scene: ScenePresentation = preparerScenePresentation(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele);
  const jour = eclairageDePresentation(true, { x: 0, y: -0.5, z: 0.87 });
  const echec = (m: string) => async () => Promise.reject(new Error(m));

  it("échec, projet trop grand, nuit, annulation : la scène d'origine, avec la raison", async () => {
    expect(await eclairerOuGarder(scene, jour, {}, echec("memoire"))).toEqual({ versions: scene, issue: "echec" });
    expect(await eclairerOuGarder(scene, jour, {}, echec("trop-grande"))).toEqual({ versions: scene, issue: "trop-grande" });
    expect(await eclairerOuGarder(scene, null, {}, echec("jamais appelé"))).toEqual({ versions: scene, issue: "nuit" });
    const arret = new AbortController();
    arret.abort();
    expect(await eclairerOuGarder(scene, jour, { signal: arret.signal }, echec("annulee"))).toEqual({ versions: scene, issue: "annulee" });
  });

  it("réussie : les versions éclairées", async () => {
    const versions = { complete: scene.complete, allegee: scene.allegee };
    expect(await eclairerOuGarder(scene, jour, {}, async () => versions)).toEqual({ versions, issue: "faite" });
  });

  it("copie sans la position : ciel uniforme par-dessus la lumière de l'auteur ; son échec garde celle de l'auteur et se dit", async () => {
    const versions = { complete: scene.complete, allegee: scene.allegee }, faite = { versions, issue: "faite" as const };
    const eclairer = vi.fn(async (s: ScenePresentation) => ({ complete: s.complete, allegee: s.allegee }));
    expect(await eclairerCopie(scene, faite, {}, eclairer)).toEqual(faite);
    expect(eclairer.mock.calls[0]!.slice(1)).toEqual([expect.objectContaining({ cle: "ciel-uniforme", soleil: null }), {}, "copie"]);
    expect(await eclairerCopie(scene, faite, {}, echec("memoire"))).toEqual({ versions, issue: "copie" });
    const arret = new AbortController();
    arret.abort();
    expect((await eclairerCopie(scene, faite, { signal: arret.signal }, echec("annulee"))).issue).toBe("annulee");
    // De nuit, ou sans la lumière de l'auteur : rien à ajouter.
    expect(await eclairerCopie(scene, { versions, issue: "nuit" }, {}, echec("jamais appelé"))).toEqual({ versions, issue: "nuit" });
  });
});

describe("la lumière gardée va à la place demandée", () => {
  const crochet = () => {
    let l: LumierePieces | null = null;
    renderToStaticMarkup(<Lecteur sur={(x) => void (l = x)} />);
    return l as unknown as LumierePieces;
  };
  function Lecteur({ sur }: { sur: (l: LumierePieces) => void }) {
    sur(useLumierePieces());
    return null;
  }

  it("même scène sous le même ciel, lien puis fichier et l'inverse : jamais la version de l'autre ; une redemande est reprise", async () => {
    const scene = preparerScenePresentation(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele);
    const pour = { auteur: { complete: { ...scene.complete }, allegee: scene.allegee }, copie: { complete: { ...scene.complete }, allegee: scene.allegee } };
    const calcul = vi.mocked(eclairerScene).mockImplementation(async (_s, _e, _o, destination = "auteur") => pour[destination]);
    for (const ordre of [["copie", "auteur"], ["auteur", "copie"]] as const) {
      const l = crochet();
      calcul.mockClear();
      for (const destination of [...ordre, ...ordre]) expect((await l.eclairer("publication", scene, CIEL_UNIFORME, { destination })).versions).toBe(pour[destination]);
      expect(calcul).toHaveBeenCalledTimes(2);
    }
  });
});

describe("réglage et progression", () => {
  const html = (p: Partial<Parameters<typeof ReglageLumiere>[0]>) => renderToStaticMarkup(<ReglageLumiere voulue onRegler={() => undefined} environnement lieu nuit={false} {...p} />);
  it("jamais présentée comme une étude ; sans emplacement, de nuit ou sans environnement, c'est dit", () => {
    expect(html({})).toContain("pas une étude d&#x27;éclairage");
    expect(html({})).toContain('aria-checked="true"');
    expect(html({})).not.toContain("data-planche-lumiere-note");
    expect(html({ lieu: false })).toContain('data-planche-lumiere-note="sans-lieu"');
    expect(html({ nuit: true })).toContain('data-planche-lumiere-note="nuit"');
    expect(html({ environnement: false })).toContain('data-planche-lumiere-note="sans-soleil"');
    expect(html({ voulue: false, lieu: false })).not.toContain("data-planche-lumiere-note");
  });
  it("Annuler accompagne la progression, et disparaît avec elle", () => {
    expect(renderToStaticMarkup(<AvanceeLumiere avancee={0.42} onAnnuler={() => undefined} />)).toMatch(/42.*data-planche-lumiere-annuler/s);
    expect(renderToStaticMarkup(<AvanceeLumiere avancee={null} onAnnuler={() => undefined} />)).toBe("");
  });
});
