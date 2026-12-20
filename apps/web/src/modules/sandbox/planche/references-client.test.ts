import { afterEach, describe, expect, it, vi } from "vitest";
import { ErreurLectureStep, erreurStepTemporaire, lireStepFabricant, relireStepReference } from "./references-client";

const lectureStep = () => ({
  lecture: {
    format: "step",
    uniteFichier: 1,
    axeFichier: "z",
    objets: [{ nom: "Pièce témoin", cle: "0", positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], triangles: [0, 1, 2], pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
    matieres: {},
    omis: [],
  },
  uniteSource: { libelle: "mm", metresParUnite: 0.001 },
  chemins: [["Pièce témoin"]],
  ignores: [],
});
const fichier = new File(["STEP témoin"], "temoin.step");
const occupe = () => Response.json({ error: "step_occupe" }, { status: 429 });
const reponse = () => Response.json(lectureStep());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Lecture STEP des références de la Planche", () => {
  it("envoie le fichier à la prélecture privée et refuse une réponse de maillage incohérente", async () => {
    const objetHorsIndice = lectureStep();
    objetHorsIndice.lecture.objets[0]!.triangles[2] = 3;
    const clesRepetees = lectureStep();
    clesRepetees.lecture.objets.push(clesRepetees.lecture.objets[0]!);
    clesRepetees.chemins.push(["Autre pièce"]);
    const fetch = vi.fn().mockResolvedValueOnce(reponse()).mockResolvedValueOnce(Response.json(objetHorsIndice)).mockResolvedValueOnce(Response.json(clesRepetees));
    vi.stubGlobal("fetch", fetch);
    await expect(lireStepFabricant(fichier)).resolves.toEqual(lectureStep());
    expect(fetch).toHaveBeenCalledWith("/sandbox/references/lire-step", expect.objectContaining({ method: "POST", body: fichier, credentials: "include" }));
    await expect(lireStepFabricant(fichier)).rejects.toMatchObject({ code: "serveur" });
    await expect(lireStepFabricant(fichier)).rejects.toMatchObject({ code: "serveur" });
  });

  it("attend la relecture en cours, sans envoyer une demande annulée dans la file", async () => {
    let finir!: (r: Response) => void;
    const fetch = vi.fn().mockReturnValueOnce(new Promise<Response>((resolve) => { finir = resolve; })).mockImplementation(async () => reponse());
    vi.stubGlobal("fetch", fetch);
    const premiere = relireStepReference("première");
    const annulation = new AbortController();
    const annulee = relireStepReference("annulée", annulation.signal);
    const rejet = expect(annulee).rejects.toMatchObject({ name: "AbortError" });
    const derniere = relireStepReference("dernière");
    annulation.abort();
    await rejet;
    expect(fetch).toHaveBeenCalledTimes(1);
    finir(reponse());
    await expect(premiere).resolves.toEqual(lectureStep());
    await expect(derniere).resolves.toEqual(lectureStep());
    expect(fetch.mock.calls.map(([adresse]) => adresse)).toEqual(["/sandbox/references/premi%C3%A8re/scene-step", "/sandbox/references/derni%C3%A8re/scene-step"]);
  });

  it("reessaie l'occupation avant de faire progresser la file", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(occupe()).mockImplementation(async () => reponse());
    vi.stubGlobal("fetch", fetch);
    const premiere = relireStepReference("1");
    const suivante = relireStepReference("2");
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(premiere).resolves.toEqual(lectureStep());
    await expect(suivante).resolves.toEqual(lectureStep());
    expect(fetch.mock.calls.map(([adresse]) => adresse)).toEqual(["/sandbox/references/1/scene-step", "/sandbox/references/1/scene-step", "/sandbox/references/2/scene-step"]);
  });

  it("borne la reprise et conserve le motif occupé si le serveur reste indisponible", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => occupe());
    vi.stubGlobal("fetch", fetch);
    const lecture = relireStepReference("repete");
    const rejet = expect(lecture).rejects.toEqual(new ErreurLectureStep("step_occupe"));
    await vi.advanceTimersByTimeAsync(3_000);
    await rejet;
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("distingue une erreur temporaire (429, 503, réseau) d'une absence (404) : relecture possible sur place (revue Codex C)", async () => {
    for (const [reponse503, attendu] of [
      [new Response("", { status: 503 }), "step-indisponible"],
      [Response.json({ error: "step_indisponible" }, { status: 503 }), "step-indisponible"],
      [new Response("", { status: 404 }), null],
    ] as const) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse503));
      const erreur = await relireStepReference("t").catch((e: unknown) => e);
      expect(erreurStepTemporaire(erreur)).toBe(attendu);
    }
    const coupe = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("{\"lecture\":")); c.error(new TypeError("connexion coupée")); } }), { status: 200 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(coupe));
    expect(erreurStepTemporaire(await relireStepReference("t").catch((e: unknown) => e))).toBe("step-indisponible");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("pas du json", { status: 200 })));
    expect(erreurStepTemporaire(await relireStepReference("t").catch((e: unknown) => e))).toBeNull();
    expect(erreurStepTemporaire(new ErreurLectureStep("step_occupe"))).toBe("step-occupe");
    expect(erreurStepTemporaire(new ErreurLectureStep("reseau"))).toBe("step-indisponible");
    expect(erreurStepTemporaire(new ErreurLectureStep("step_fichier"))).toBeNull();
  });
});
