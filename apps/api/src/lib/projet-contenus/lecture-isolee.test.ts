import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { ATTENTE_MAX, lireIsole, type ContenuALire } from "./lecture-isolee.js";

const modele = JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele);
const planche = (m = modele, nom = "Villa"): ContenuALire => ({ genre: "planche", nom, modele: m });
const lire = (c: ContenuALire | null, avecCopie = true, delai?: number) => lireIsole("a", () => Promise.resolve(c), avecCopie, delai);

describe("lecture isolée d'un contenu montré", () => {
  it("rend la copie, le verdict seul, ou le refus", async () => {
    const lue = await lire(planche());
    if (lue?.etat !== "lu" || !lue.reponse.ok) throw new Error("copie attendue");
    expect(Object.keys(JSON.parse(lue.reponse.copie).racine.faces)).toHaveLength(1);
    expect(await lire(planche(), false)).toEqual({ etat: "lu", reponse: { ok: true, copie: "", sonsRetires: [] } });
    expect(await lire(planche(modele, "EPSG 2154"))).toMatchObject({ reponse: { ok: false, motif: "texte-coordonnees" } });
    expect(await lire(null)).toBeNull();
  }, 30_000);

  it("un contenu illisible, impossible à transmettre ou à charger se refuse sans gêner les suivants", async () => {
    let creux: unknown = 1;
    for (let k = 0; k < 100_000; k += 1) creux = [creux];
    const vide = new Uint8Array(30);
    const issues = await Promise.all([
      lire(planche("{")), lire(planche("[".repeat(200_000) + "]".repeat(200_000))), lire(planche()),
      lire({ genre: "presentation", publication: { nom: "N", scenes: { complete: vide, allegee: vide }, ambiance: creux as never, sons: {} } }),
      lireIsole("a", () => Promise.reject(new Error("base")), true), lire(planche()),
    ]);
    expect(issues.map((i) => (i?.etat === "lu" ? i.reponse.ok || i.reponse.motif : i?.etat))).toEqual(["illisible", "illisible", true, "illisible", "indisponible", true]);
  }, 30_000);

  it("une lecture trop longue est arrêtée ; l'API répond pendant ce temps et la lecture suivante aboutit", async () => {
    let tours = 0;
    const horloge = setInterval(() => { tours += 1; }, 5);
    const lourde = JSON.stringify({ racine: Array.from({ length: 400_000 }, () => ({ a: 1 })) });
    expect(await lire(planche(lourde), true, 1)).toEqual({ etat: "interrompue" });
    expect(await lire(planche())).toMatchObject({ etat: "lu", reponse: { ok: true } });
    clearInterval(horloge);
    expect(tours).toBeGreaterThan(3);
  }, 30_000);

  it("un membre qui demande sans cesse n'empêche pas un autre d'être servi", async () => {
    // Les deux postes démarrés d'abord : l'ordre mesuré ensuite est celui des tours.
    await Promise.all(["a", "b"].map((c) => lireIsole(c, () => Promise.resolve(planche()), false)));
    const ordre: string[] = [];
    let charges = 0;
    const demander = async (compte: string, nom: string) => {
      const i = await lireIsole(compte, () => { charges += 1; return Promise.resolve(planche()); }, true);
      if (i?.etat === "lu") ordre.push(nom);
      return i?.etat;
    };
    const a = Array.from({ length: ATTENTE_MAX + 30 }, (_, k) => demander("a", `a${k}`));
    const b = [demander("b", "b0"), demander("b", "b1")];
    // Un contenu en attente n'est pas chargé.
    expect(charges).toBe(2);
    expect(await Promise.all(b)).toEqual(["lu", "lu"]);
    // Une en lecture et le reste dans la limite d'attente ; les autres sont rendues tout de suite, à redemander.
    expect((await Promise.all(a)).filter((e) => e === "lu")).toHaveLength(ATTENTE_MAX + 1);
    expect(ordre.indexOf("b1")).toBeLessThan(ordre.indexOf("a10"));
  }, 30_000);
});
