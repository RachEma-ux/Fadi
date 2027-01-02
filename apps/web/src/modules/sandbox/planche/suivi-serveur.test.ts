/** Réouverture d'une Planche que le serveur a déjà : ni envoi, ni date qui avance, ni incarnation perdue. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { changeeAilleursSeulement, creerSuiviServeur, dejaSurServeurSelonSuivi, lireSuiviServeur, suiviApresEnregistre, type SuiviServeur } from "./brouillon";
import { creerSynchroServeur } from "./synchro-serveur";
import { modeleVide } from "@parcours/sandbox-planche-model";

const E = "a".repeat(64);
const vide: SuiviServeur = { versions: {}, envois: {}, empreintes: {} };

/** Un envoi accepté : version, empreinte, et la réponse du serveur gardée (comme le fait la Planche). */
function apresEnvoi(s: SuiviServeur, maintenant: string, reponse: { version: number; modifieLe: string; incarnation?: string }): SuiviServeur {
  const v = { ...s, versions: { ...s.versions, p: reponse.version }, empreintes: { ...(s.empreintes ?? {}), p: E } };
  return suiviApresEnregistre(v, "p", reponse, maintenant);
}

/** Liste du serveur qui confirme la réponse gardée (la Planche n'a pas bougé là-bas). */
const confirme = (s: SuiviServeur) => ({ nom: "P", liste: Object.entries(s.acceptes ?? {}).map(([id, a]) => ({ id, nom: "P", ...a })) });

describe("suivi du serveur à la réouverture", () => {
  it("rouvrir deux fois sans envoi : la date reste celle du serveur, l'instant d'envoi ne bouge pas", () => {
    let s = apresEnvoi(vide, "2026-12-22T10:00:05Z", { version: 3, modifieLe: "2026-12-22T10:00:04Z", incarnation: "inc-3" });
    for (const reouverture of ["2026-12-22T11:00:00Z", "2026-12-22T12:00:00Z"]) {
      const deja = dejaSurServeurSelonSuivi(s, "p", E, confirme(s));
      expect(deja).toEqual({ version: 3, modifieLe: "2026-12-22T10:00:04Z", incarnation: "inc-3" });
      s = suiviApresEnregistre(s, "p", deja!, reouverture);
      // Relu tel quel après un aller-retour par le stockage.
      s = lireSuiviServeur(JSON.stringify(s));
    }
    expect(s.envois["p"]).toBe("2026-12-22T10:00:05Z");
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))?.modifieLe).toBe("2026-12-22T10:00:04Z");
  });

  it("un vrai envoi suivant garde la nouvelle réponse et son instant", () => {
    let s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3", incarnation: "inc-3" });
    s = apresEnvoi(s, "t2", { version: 4, modifieLe: "s4", incarnation: "inc-4" });
    expect(s.envois["p"]).toBe("t2");
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))).toEqual({ version: 4, modifieLe: "s4", incarnation: "inc-4" });
  });

  it("sans réponse gardée (suivi d'avant ce lot), autre empreinte ou autre version : null, le dessin part", () => {
    const ancien = lireSuiviServeur(JSON.stringify({ versions: { p: 3 }, envois: { p: "t" }, empreintes: { p: E } }));
    expect(dejaSurServeurSelonSuivi(ancien, "p", E, { nom: "P", liste: [{ id: "p", nom: "P", version: 3, modifieLe: "t" }] })).toBeNull();
    const s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3" });
    expect(dejaSurServeurSelonSuivi(s, "p", "b".repeat(64), confirme(s))).toBeNull();
    expect(dejaSurServeurSelonSuivi({ ...s, versions: { p: 5 } }, "p", E, confirme(s))).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, confirme(s))).toEqual({ version: 3, modifieLe: "s3" });
  });

  it("nom par défaut affiché dans l'autre langue : la même Planche, elle ne repart pas", () => {
    const s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3" });
    const liste = [{ id: "p", nom: "Brouillon Sandbox", version: 3, modifieLe: "s3" }];
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "Sandbox draft", liste })).toEqual({ version: 3, modifieLe: "s3" });
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "Maison", liste })).toBeNull();
  });

  it("une réponse illisible dans le stockage est ignorée", () => {
    const s = lireSuiviServeur(JSON.stringify({ versions: { p: 3 }, envois: {}, empreintes: { p: E }, acceptes: { p: { version: "3", modifieLe: 1 }, q: { version: 2, modifieLe: "s2", incarnation: 7 } } }));
    expect(s.acceptes).toEqual({ q: { version: 2, modifieLe: "s2" } });
  });
});

describe("réouverture : la liste légère du serveur confirme, sinon l'ancien chemin (envoi, conflit éventuel)", () => {
  const s = apresEnvoi(vide, "t1", { version: 3, modifieLe: "s3", incarnation: "inc-3" });
  const fiche = { id: "p", nom: "P", version: 3, modifieLe: "s3", incarnation: "inc-3" };
  it("identique : confirmé, le dessin ne repart pas", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [fiche] })).toEqual({ version: 3, modifieLe: "s3", incarnation: "inc-3" });
  });
  it("version plus récente ailleurs : null, l'envoi part et ouvre le conflit", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, version: 4, modifieLe: "s4", incarnation: "inc-4" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, incarnation: "inc-autre" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, modifieLe: "s3b" }] })).toBeNull();
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, nom: "Renommée" }] })).toBeNull();
  });
  it("Planche retirée du serveur : null, l'envoi part (retirée : la copie d'ici y repart)", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: [{ ...fiche, id: "q" }] })).toBeNull();
  });
  it("serveur muet (liste illisible ou injoignable) : null, l'envoi part comme avant", () => {
    expect(dejaSurServeurSelonSuivi(s, "p", E, { nom: "P", liste: null })).toBeNull();
  });
});

describe("suivi du serveur tenu en mémoire", () => {
  afterEach(() => vi.unstubAllGlobals());
  const empreinte = (x: SuiviServeur) => ({ ...x, empreintes: { ...(x.empreintes ?? {}), p: E } });

  it("un envoi accepté note l'empreinte, la version et la réponse dans le même instant : aucune n'efface l'autre", async () => {
    const ecrits: SuiviServeur[] = [];
    const suivi = creerSuiviServeur(async () => vide, async (s) => void ecrits.push(s));
    await suivi.lire();
    await Promise.all([
      suivi.ecrire(empreinte),
      suivi.ecrire((x) => ({ ...x, versions: { ...x.versions, p: 1 } })),
      suivi.ecrire((x) => suiviApresEnregistre(x, "p", { version: 1, modifieLe: "2026-12-22T10:00:04Z" }, "2026-12-22T10:00:05Z")),
    ]);
    const attendu = { versions: { p: 1 }, empreintes: { p: E }, acceptes: { p: { version: 1 } } };
    expect(await suivi.lire()).toMatchObject(attendu);
    expect(ecrits.at(-1)).toMatchObject(attendu);
  });

  it("changé pendant la première lecture : le suivi lu est gardé", async () => {
    let lectures = 0;
    const suivi = creerSuiviServeur(async () => { lectures++; await new Promise((f) => setTimeout(f, 5)); return { versions: { q: 4 }, envois: {} }; }, async () => undefined);
    await Promise.all([suivi.lire(), suivi.ecrire(empreinte), suivi.lire(), suivi.ecrire((x) => ({ ...x, versions: { ...x.versions, p: 1 } }))]);
    expect(await suivi.lire()).toMatchObject({ versions: { q: 4, p: 1 }, empreintes: { p: E } });
    expect(lectures).toBe(2); // au départ, puis juste avant d'écrire les deux changements ensemble
  });

  it("stockage illisible ou refusé : le suivi reste tenu en mémoire", async () => {
    const suivi = creerSuiviServeur(async () => { throw new Error("illisible"); }, async () => { throw new Error("refusé"); });
    await suivi.ecrire(empreinte);
    expect((await suivi.lire()).empreintes).toEqual({ p: E });
  });

  it("deux onglets : chacun écrit ses Planches, aucun ne rend une vieille version à celles de l'autre", async () => {
    let range: SuiviServeur = { versions: { p: 1, q: 1, r: 1 }, envois: {} };
    const onglet = () => creerSuiviServeur(async () => lireSuiviServeur(JSON.stringify(range)), async (s) => { range = s; });
    const [a, b] = [onglet(), onglet()];
    await Promise.all([a.lire(), b.lire()]);
    await a.ecrire((x) => ({ ...empreinte(x), versions: { ...x.versions, p: 2 } }));
    await b.ecrire((x) => ({ ...x, versions: { ...x.versions, q: 5 } }));
    expect(range).toMatchObject({ versions: { p: 2, q: 5, r: 1 }, empreintes: { p: E } });
    // L'autre onglet avance ensuite la même Planche : une écriture d'ici pour « r » ne la fait pas reculer.
    await b.ecrire((x) => ({ ...x, versions: { ...x.versions, p: 3 } }));
    await a.ecrire((x) => ({ ...x, versions: { ...x.versions, r: 2 } }));
    expect(range.versions).toEqual({ p: 3, q: 5, r: 2 });
    // Une Planche retirée par un onglet le reste.
    await a.ecrire((x) => ({ ...x, versions: { p: 2, q: 1 } }));
    expect(range.versions).toEqual({ p: 3, q: 5 });
    // L'onglet garde la version sur laquelle son dessin a été fait : une Planche avancée ailleurs reste un conflit.
    expect((await a.lire()).versions["q"]).toBe(1);
  });

  it("stockage refusé une fois : le changement est écrit avec le suivant", async () => {
    let range: SuiviServeur = vide;
    let refuser = true;
    const suivi = creerSuiviServeur(async () => range, async (s) => { if (refuser) throw new Error("refusé"); range = s; });
    await suivi.ecrire(empreinte);
    refuser = false;
    await suivi.ecrire((x) => ({ ...x, versions: { ...x.versions, p: 1 } }));
    expect(range).toMatchObject({ versions: { p: 1 }, empreintes: { p: E } });
  });

  it("deux onglets dans le même instant : relecture et écriture se suivent sous le même verrou", async () => {
    // Verrou du navigateur, tenu par un seul onglet à la fois.
    let libre: Promise<unknown> = Promise.resolve();
    const noms: string[] = [];
    vi.stubGlobal("navigator", { locks: { request: (nom: string, faire: () => Promise<unknown>) => { noms.push(nom); return (libre = libre.then(faire)); } } });
    let range: SuiviServeur = { versions: { p: 1, q: 1 }, envois: {} };
    const passer = () => new Promise((f) => setTimeout(f, 2));
    const onglet = () => creerSuiviServeur(async () => { const lu = range; await passer(); return lu; }, async (s) => { await passer(); range = s; });
    const [a, b] = [onglet(), onglet()];
    await Promise.all([a.lire(), b.lire()]);
    await Promise.all([a.ecrire((x) => ({ ...x, versions: { ...x.versions, p: 2 } })), b.ecrire((x) => ({ ...x, versions: { ...x.versions, q: 2 } }))]);
    expect(range.versions).toEqual({ p: 2, q: 2 });
    expect(new Set(noms).size).toBe(1);
  });

  it("envois successifs d'une même Planche : chaque version acceptée est rangée, une page rechargée la retrouve", async () => {
    let range: SuiviServeur = vide;
    const suivi = creerSuiviServeur(async () => range, async (s) => { range = lireSuiviServeur(JSON.stringify(s)); });
    let version = 0;
    const synchro = creerSynchroServeur({
      envoyer: async () => ({ genre: "enregistre", version: ++version, modifieLe: "t" }),
      lireVersions: async () => (await suivi.lire()).versions,
      ecrireVersions: (versions) => suivi.ecrire((x) => ({ ...x, versions })),
      annoncer: () => undefined,
    });
    for (const prochainId of [2, 3, 4]) {
      await synchro.enregistre("p", "P", { ...modeleVide(), prochainId });
      expect(range.versions).toEqual({ p: version });
    }
  });
});

describe("changée ailleurs seulement (X-433) : au moindre doute, non", () => {
  const s = apresEnvoi(vide, "2026-12-22T10:00:05Z", { version: 3, modifieLe: "2026-12-22T10:00:04Z", incarnation: "inc" });
  const ailleurs = { version: 5, incarnation: "inc" };
  it("dessin et nom du dernier envoi accepté, version plus récente de la même Planche : oui", () => {
    expect(changeeAilleursSeulement(s, "p", E, ailleurs)).toBe(true);
  });
  it.each([
    ["dessin ou nom changé ici", s, "b".repeat(64), ailleurs],
    ["même version au compte", s, E, { version: 3, incarnation: "inc" }],
    ["version plus ancienne au compte", s, E, { version: 2, incarnation: "inc" }],
    ["Planche supprimée puis recréée", s, E, { version: 5, incarnation: "autre" }],
    ["incarnation non lue", s, E, { version: 5 }],
    ["aucune réponse gardée", { ...s, acceptes: {} }, E, ailleurs],
    ["réponse gardée d'une autre version", { ...s, versions: { p: 4 } }, E, ailleurs],
    ["empreinte inconnue", { ...s, empreintes: {} }, E, ailleurs],
    ["jamais envoyée", vide, E, ailleurs],
  ] as const)("%s : non", (_cas, suivi, empreinte, serveur) => {
    expect(changeeAilleursSeulement(suivi, "p", empreinte, serveur)).toBe(false);
  });
});
