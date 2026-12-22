/** « Versions et jalons » : restaurer un jalon, une condition du visa du 22.12.2026 par essai. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lireRegistreVersions, modeleVide, poserJalon, registreVide, serialiserRegistreVersions, type Jalon, type Modele } from "@parcours/sandbox-planche-model";

const { magasin } = vi.hoisted(() => ({ magasin: new Map<string, string>() }));
vi.mock("../../../lib/local-store", () => ({
  localStore: {
    getValueChecked: async (k: string) => magasin.get(k) ?? null,
    setValueChecked: async (k: string, v: string) => { if (magasin.has("plein")) throw new Error("plein"); magasin.set(k, v); },
    removeValue: async (k: string) => void magasin.delete(k),
  },
}));
vi.mock("./planches-client", async (reel) => ({ ...(await reel<typeof import("./planches-client")>()), lireJalonServeur: async () => null }));
import { annuler, enregistrer, historiqueInitial, retablir } from "./historique";
import { nomOperation } from "./operations-langue";
import { PanneauVersions } from "./panneaux-l7";
import { ecartZero, jalonsParJour, offreRestauration, preparerRestauration, questionRestauration, type EtatRestauration } from "./restauration-jalon";
import { chargerRegistre, garderDessin } from "./versions-stockage";

const dessin = (n: number): Modele => ({ ...modeleVide(), prochainId: n });
const ancien = dessin(7), actuel = dessin(9);
const poser = (m: Modele, nom: string, id: string, altitudeZero?: number | null) => garderDessin("p", m, { nom, date: "2026-12-22T13:05:00", id, ...(altitudeZero !== undefined ? { altitudeZero } : {}) });
const demande = (jalon: Jalon) => ({ planche: "p", jalon, actuel, nom: "Avant restauration", date: "2026-12-22T18:40:00", id: "j-avant", altitudeZero: 12.5 });
const offre = { offerte: true, motif: null } as const;
const rendu = (jalons: readonly Jalon[], o: { choisi?: string; restauration?: EtatRestauration; offre?: Parameters<typeof PanneauVersions>[0]["offre"]; courante?: Parameters<typeof PanneauVersions>[0]["courante"] } = {}) =>
  renderToStaticMarkup(<PanneauVersions revision={null} statuts={[]} onRevision={() => {}} lecture={false} courante={o.courante ?? null} jalons={jalons} choisi={o.choisi ?? null} onChoisir={() => {}}
    onPoserJalon={() => {}} onDeriver={() => {}} lu={null} onLire={() => {}} offre={o.offre ?? offre} restauration={o.restauration ?? null} onRestaurer={() => {}} onConfirmerRestauration={() => {}} onFermerRestauration={() => {}}
    variantes={[]} emissions={[]} onDestinataire={() => {}} origine={null} onOuvrirOrigine={null} disponibilite={() => ({ disponible: true, motif: null })} />);

beforeEach(() => magasin.clear());

describe("Restaurer un jalon", () => {
  it("le dessin actuel est gardé dans un jalon neuf, relu, avant que l'ancien soit rendu ; aucun jalon n'est effacé", async () => {
    const { jalon } = await poser(ancien, "Dépôt permis", "j-1");
    const r = await preparerRestauration(demande(jalon));
    expect(r).toMatchObject({ genre: "prete", modele: ancien, cree: true, garde: { nom: "Avant restauration", altitudeZero: 12.5 } });
    expect((await chargerRegistre("p")).jalons.map((j) => j.id)).toEqual(["j-avant", "j-1"]);
  });

  it("jalon impossible à écrire : rien n'est rendu à poser, le registre ne bouge pas, l'écran le dit", async () => {
    const { jalon } = await poser(ancien, "Dépôt permis", "j-1");
    magasin.set("plein", "oui");
    expect(await preparerRestauration(demande(jalon))).toEqual({ genre: "echec", cause: "garde" });
    expect((await chargerRegistre("p")).jalons).toHaveLength(1);
    const html = rendu([jalon], { choisi: "j-1", restauration: { phase: "echec", jalon, cause: "garde" } });
    expect(html).toContain("Rien n&#x27;a été restauré.");
    expect(html).toContain("n&#x27;a pas pu être gardé dans un jalon");
  });

  it("contenu du jalon absent ou modifié : refusé, et aucun jalon « Avant restauration » n'est posé", async () => {
    const { jalon } = await poser(ancien, "Dépôt permis", "j-1");
    for (const k of magasin.keys()) if (k.endsWith("/j-1")) magasin.set(k, "{}");
    expect(await preparerRestauration(demande(jalon))).toEqual({ genre: "echec", cause: "contenu" });
    expect((await chargerRegistre("p")).jalons).toHaveLength(1);
  });

  it("condition 1 : dessin actuel déjà gardé, la confirmation et le message final nomment ce jalon", async () => {
    const { jalon } = await poser(ancien, "Dépôt permis", "j-1");
    const { registre } = await poser(actuel, "Esquisse nord", "j-2");
    const question = await questionRestauration("p", registre, jalon, actuel, null);
    expect(question).toMatchObject({ garde: { nom: "Esquisse nord" }, identique: false });
    const q = rendu(registre.jalons, { choisi: "j-1", restauration: question });
    expect(q).toContain("est déjà gardé dans le jalon «\u00a0Esquisse nord\u00a0». Aucun autre jalon n&#x27;est posé.");
    expect(q).not.toContain("Avant restauration");
    const r = await preparerRestauration(demande(jalon));
    if (r.genre !== "prete") throw new Error(r.cause);
    expect([r.cree, r.garde.id, r.registre.jalons.length]).toEqual([false, "j-2", 2]);
    const fin = rendu(registre.jalons, { choisi: "j-1", restauration: { phase: "faite", jalon, garde: r.garde, cree: r.cree } });
    expect(fin).toContain("était déjà gardé dans le jalon «\u00a0Esquisse nord\u00a0»");
  });

  it("dessin actuel identique au jalon demandé : rien à restaurer, aucun bouton Restaurer", async () => {
    const { jalon, registre } = await poser(actuel, "Dépôt permis", "j-1");
    const html = rendu(registre.jalons, { choisi: "j-1", restauration: await questionRestauration("p", registre, jalon, actuel, null) });
    expect(html).toContain("rien à restaurer");
    expect(html).not.toContain("data-planche-restauration-confirmer");
  });

  it("condition 2 : le ±0,00 n'est dit que s'il a été noté et diffère ; le pas de restauration ne le change jamais", async () => {
    const note = (await poser(ancien, "Dépôt permis", "j-1", 12)).jalon;
    const sansNote: Jalon = poserJalon(registreVide(), ancien, { nom: "Ancien jalon", date: "d", id: "j-0" }).jalon;
    expect(ecartZero(note, 12.5)).toEqual({ jalon: 12, projet: 12.5 });
    expect(ecartZero(note, 12)).toBeNull();
    expect(ecartZero(sansNote, 12.5)).toBeNull();
    expect(ecartZero({ ...note, altitudeZero: null }, 12.5)).toEqual({ jalon: null, projet: 12.5 });
    const html = rendu([note], { choisi: "j-1", restauration: { phase: "question", jalon: note, garde: null, identique: false, zero: ecartZero(note, 12.5), occupe: false } });
    expect(html).toContain("Le ±0,00 du projet ne change pas : il reste à 12,50 m. Il était à 12,00 m à la pose du jalon.");
    expect(rendu([note], { choisi: "j-1", restauration: { phase: "question", jalon: note, garde: null, identique: false, zero: { jalon: null, projet: 12.5 }, occupe: false } })).toContain("Il était non défini à la pose du jalon.");
    expect(rendu([sansNote], { choisi: "j-0", restauration: { phase: "question", jalon: sansNote, garde: null, identique: false, zero: ecartZero(sansNote, 12.5), occupe: false } })).not.toContain("±0,00");
    expect(enregistrer(historiqueInitial(actuel), ancien, nomOperation("planche.version.operation-restaurer")).present.zero).toBeUndefined();
    // Noté dans le registre, relu ; un registre d'avant se relit sans rien supposer.
    const relu = lireRegistreVersions(serialiserRegistreVersions({ jalons: [note, sansNote], emissions: [] }))!;
    expect(relu.jalons.map((j) => j.altitudeZero)).toEqual([12, undefined]);
  });

  it("condition 3 : jamais offert à un invité ni en lecture ; inactif avec sa raison pendant une session", async () => {
    const libre = { lecture: false, invite: false, session: false, vueEclatee: false };
    expect(offreRestauration(libre)).toEqual({ offerte: true, motif: null });
    expect(offreRestauration({ ...libre, session: true, invite: true }).offerte).toBe(false);
    expect(offreRestauration({ ...libre, lecture: true }).offerte).toBe(false);
    const enSession = offreRestauration({ ...libre, session: true });
    const { jalon } = await poser(ancien, "Dépôt permis", "j-1");
    expect(rendu([jalon], { choisi: "j-1", offre: enSession })).toMatch(/<button[^>]*disabled=""[^>]*data-planche-versions-restaurer/);
    expect(rendu([jalon], { choisi: "j-1", offre: enSession })).toContain("Session de dessin ouverte : terminez-la pour restaurer un jalon.");
    expect(rendu([jalon], { choisi: "j-1", offre: offreRestauration({ ...libre, session: true, invite: true }) })).not.toContain("data-planche-versions-restaurer");
  });

  it("condition 5 : la restauration est un seul pas ; Annuler rend le dessin d'avant, Rétablir la refait", () => {
    const h = enregistrer(historiqueInitial(actuel), ancien, nomOperation("planche.version.operation-restaurer"));
    expect(h.present.operation).toBe("Restaurer un jalon");
    expect(annuler(h)!.present.modele).toBe(actuel);
    expect(retablir(annuler(h)!)!.present.modele).toBe(ancien);
  });

  it("condition 6 : jalons par jour, pliés, résumé entier « 3 jalons, dernier : … »", () => {
    const j = (id: string, nom: string, date: string): Jalon => ({ id, nom, date, statut: "", indice: "", empreinte: "a".repeat(64), objets: 1 });
    const jalons = [j("a", "Esquisse nord", "2026-12-22T09:18:00"), j("c", "Dépôt permis", "2026-12-22T14:05:00"), j("b", "Variante toiture", "2026-12-22T11:32:00"), j("z", "Esquisse", "2026-12-19T10:00:00")];
    expect(jalonsParJour(jalons).map((d) => [d.jour, d.jalons.map((x) => x.id)])).toEqual([["22.12.2026", ["c", "b", "a"]], ["19.12.2026", ["z"]]]);
    const html = rendu(jalons, { courante: { numero: 1234, date: "2026-12-22T19:12:00", taille: 1887437 } });
    expect(html).toContain("3 jalons, dernier : Dépôt permis");
    expect(html).toContain("1 jalon : Esquisse");
    expect(html).toContain("14:05 · statut non renseigné");
    expect(html).toContain("N° 1\u202f234 · 22.12.2026 19:12");
    expect(html).toContain("1,8 Mo");
    expect(html).toContain("Seuls les jalons sont conservés. Un enregistrement remplace le précédent.");
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it("version non confirmée par le compte : ni numéro ni taille supposés", () => {
    const html = rendu([]);
    expect(html).toContain("Numéro non connu : dessin pas confirmé sur votre compte");
    expect(html).toContain("Non évalué");
  });
});
