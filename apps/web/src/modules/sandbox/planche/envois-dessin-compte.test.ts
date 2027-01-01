import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limiteDessin, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { installerEnvoisDuCompte, oublierCompteDesEnvois, poserCompteDesEnvois } from "../../../lib/envois-du-compte";
import { creerLien } from "./consultations-client";
import { envoyerJalonServeur, envoyerPlanche } from "./planches-client";
import { ApiSessionsDessin, zeroAEnvoyer } from "./session-dessin";

/** Assez lourd pour être compressé avant de partir. */
const lourd: Modele = { ...modeleVide(), definitions: { d1: { id: "d1", nom: "Lourd", genre: "composant", contenu: modeleVide().racine, description: "x".repeat(1_200_000) } } };
const geant: Modele = { ...lourd, definitions: { d1: { ...lourd.definitions["d1"]!, description: "x".repeat(limiteDessin() + 10) } } };
const session = { plancheId: "a", nom: "A", modele: lourd, requestId: "r", zero: zeroAEnvoyer(null, null) };

/** Écritures arrivées au serveur ; une demande interrompue n'y arrive pas, comme avec le vrai `fetch`. */
let ecritures: string[];
let retirer: () => void;
beforeEach(() => {
  oublierCompteDesEnvois();
  ecritures = [];
  const page = {
    location: { href: "https://fadi.test/sandbox", origin: "https://fadi.test" }, dispatchEvent: () => true,
    fetch: async (entree: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      if (init?.method && init.method !== "GET") ecritures.push(`${init.method} ${String(entree)}`);
      return new Response(JSON.stringify({ planches: [{ id: "p", taille: 10 * limiteDessin() }] }), { status: 201 });
    },
  } as unknown as Window & typeof globalThis;
  retirer = installerEnvoisDuCompte(page);
  vi.stubGlobal("fetch", page.fetch);
  poserCompteDesEnvois("a");
});
afterEach(() => { retirer(); oublierCompteDesEnvois(); vi.unstubAllGlobals(); });

const ENVOIS: [string, string, () => Promise<unknown>][] = [
  ["une Planche", "PUT /sandbox/planches/p", () => envoyerPlanche("p", "A", lourd, 0, [])],
  ["un jalon", "PUT /sandbox/planches/p/jalons/j", () => envoyerJalonServeur("p", "j", JSON.stringify(lourd))],
  ["un lien de consultation", "POST /sandbox/consultations", () => creerLien({ nom: "A", modele: lourd, echeance: null, mesure: false })],
  ["une session de dessin", "POST /projects/p/sessions-dessin", () => new ApiSessionsDessin().ouvrir("p", session)],
];

describe("Un dessin qui se prépare avant de partir reste au compte qui l'envoie", () => {
  it.each(ENVOIS)("%s : même compte, l'envoi part", async (_nom, attendue, envoyer) => {
    await envoyer().catch(() => null);
    expect(ecritures).toEqual([attendue]);
  });
  it.each(ENVOIS)("%s : compte changé pendant la préparation, rien ne part", async (_nom, _attendue, envoyer) => {
    const envoi = envoyer().catch(() => null);
    poserCompteDesEnvois("b");
    await envoi;
    expect(ecritures).toEqual([]);
  });
  it("une Planche au-delà de la limite commune, déjà plus lourde sur le compte : l'envoi part", async () => {
    await envoyerPlanche("p", "A", geant, 0, []);
    expect(ecritures).toEqual(["PUT /sandbox/planches/p"]);
  });
  it("une Planche au-delà de la limite commune : compte changé pendant la relecture de sa limite, rien ne part", async () => {
    const envoi = envoyerPlanche("p", "A", geant, 0, []);
    poserCompteDesEnvois("b");
    await envoi;
    expect(ecritures).toEqual([]);
  });
});
