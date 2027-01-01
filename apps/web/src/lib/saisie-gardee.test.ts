import { describe, expect, it, vi } from "vitest";
import { EcartServeur, SaisieGardee, UnSeulEnvoi, avisEcart, avisEcartChamp, demandePour, exigerValeurLue, memeContenu, oublierSaisies, prevenirAvantDePerdre, reprendreSiInchange, saisieEnDanger, saisiePour, viderSiInchange } from "./saisie-gardee";

/** Réponse commandée par l'essai : aucune attente fixe. */
function reponse<T>() {
  let rendre!: (v: T) => void, refuser!: (e: unknown) => void;
  const promesse = new Promise<T>((a, b) => { rendre = a; refuser = b; });
  return { promesse, rendre, refuser };
}
const tour = () => new Promise<void>((r) => setTimeout(r, 0));

describe("saisie gardée pendant l'enregistrement", () => {
  it("garde ce qui est tapé pendant l'envoi, puis l'envoie fondé sur la valeur enregistrée", async () => {
    const s = new SaisieGardee("");
    const r = reponse<string>();
    s.taper("Zone I");
    const fin = s.soumettre("Zone I", () => r.promesse);
    s.taper("Zone I secteur 5");
    s.recevoir("Zone I"); // l'écran relit le serveur avant la fin de l'envoi
    expect(s.etat().saisie).toBe("Zone I secteur 5");
    r.rendre("Zone I");
    await fin;
    expect(s.etat()).toMatchObject({ saisie: "Zone I secteur 5", base: "Zone I", autre: null, echec: false });
    const second = vi.fn(async () => "Zone I secteur 5");
    await s.soumettre("Zone I secteur 5", second);
    expect(second).toHaveBeenCalledWith("Zone I");
    expect(s.propre()).toBe(true);
  });

  it("reprend la forme du serveur si rien n'a changé depuis l'envoi", async () => {
    const s = new SaisieGardee("");
    s.taper("1,50");
    await s.soumettre("1.5", async () => "1.5");
    expect(s.etat().saisie).toBe("1.5");
  });

  it("deux validations pendant un envoi partent l'une après l'autre, chacune sur la précédente", async () => {
    const s = new SaisieGardee("a");
    const r1 = reponse<string>(), bases: string[] = [];
    s.taper("b");
    const f1 = s.soumettre("b", (base) => { bases.push(base); return r1.promesse; });
    s.taper("c");
    const f2 = s.soumettre("c", async (base) => { bases.push(base); return "c"; });
    await tour();
    expect(bases).toEqual(["a"]);
    r1.rendre("b");
    await Promise.all([f1, f2]);
    expect(bases).toEqual(["a", "b"]);
    expect(s.etat()).toMatchObject({ saisie: "c", base: "c", envois: [] });
  });

  it("une file extérieure reçoit aussitôt les deux envois, le second fondé sur le premier", async () => {
    const s = new SaisieGardee("a");
    const r1 = reponse<string>(), r2 = reponse<string>(), bases: string[] = [];
    s.taper("b");
    const f1 = s.soumettre("b", (base) => { bases.push(base); return r1.promesse; }, { file: true });
    s.taper("c");
    const f2 = s.soumettre("c", (base) => { bases.push(base); return r2.promesse; }, { file: true });
    expect(bases).toEqual(["a", "b"]);
    r1.rendre("b"); await f1;
    expect(s.etat().saisie).toBe("c");
    r2.rendre("c"); await f2;
    expect(s.propre()).toBe(true);
  });

  it("revenir au texte d'origine pendant l'envoi est une modification : il part aussi", async () => {
    const s = new SaisieGardee("a");
    const r = reponse<string>(), second = vi.fn(async () => "a");
    s.taper("b");
    const f1 = s.soumettre("b", () => r.promesse);
    s.taper("a");
    const f2 = s.soumettre("a", second);
    r.rendre("b");
    await Promise.all([f1, f2]);
    expect(second).toHaveBeenCalledWith("b");
    expect(s.etat().saisie).toBe("a");
  });

  it("un échec garde la saisie, le dit, et valider de nouveau renvoie", async () => {
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", async () => { throw new Error("500"); });
    expect(s.etat()).toMatchObject({ saisie: "b", base: "a", echec: true });
    const second = vi.fn(async () => "b");
    await s.soumettre("b", second);
    expect(second).toHaveBeenCalledWith("a");
    expect(s.etat()).toMatchObject({ saisie: "b", echec: false });
  });

  it("après un échec, l'envoi suivant se fonde sur ce que le serveur porte vraiment", async () => {
    const s = new SaisieGardee("a");
    const r = reponse<string>(), second = vi.fn(async () => "c");
    s.taper("b");
    const f1 = s.soumettre("b", () => r.promesse);
    s.taper("c");
    const f2 = s.soumettre("c", second);
    r.refuser(new Error("500"));
    await Promise.all([f1, f2]);
    expect(second).toHaveBeenCalledWith("a");
    expect(s.etat()).toMatchObject({ saisie: "c", echec: false });
  });

  it("la valeur d'un autre membre remplace un champ intact, et se montre à côté d'une saisie en cours", () => {
    const intact = new SaisieGardee("a");
    intact.recevoir("x");
    expect(intact.etat()).toMatchObject({ saisie: "x", autre: null });
    const enCours = new SaisieGardee("a");
    enCours.taper("ma saisie");
    enCours.recevoir("x");
    expect(enCours.etat()).toMatchObject({ saisie: "ma saisie", autre: { valeur: "x" } });
    enCours.recevoir("ma saisie");
    expect(enCours.etat()).toMatchObject({ saisie: "ma saisie", autre: null });
  });

  it("un refus montre la valeur du serveur et garde la saisie ; valider ensuite la remplace en connaissance de cause", async () => {
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", async () => { throw new EcartServeur("x"); });
    expect(s.etat()).toMatchObject({ saisie: "b", autre: { valeur: "x" } });
    const second = vi.fn(async () => "b");
    await s.soumettre("b", second);
    expect(second).toHaveBeenCalledWith("x");
  });

  it("un refus déjà consigné ailleurs rend le champ au serveur, sauf s'il a changé depuis l'envoi", async () => {
    const intact = new SaisieGardee("a");
    intact.taper("b");
    await intact.soumettre("b", async () => { throw new EcartServeur("x", true); });
    expect(intact.etat()).toMatchObject({ saisie: "x", base: "x" });
    const modifie = new SaisieGardee("a");
    modifie.taper("b");
    const r = reponse<string>();
    const fin = modifie.soumettre("b", () => r.promesse);
    modifie.taper("b suite");
    r.refuser(new EcartServeur("x", true));
    await fin;
    expect(modifie.etat()).toMatchObject({ saisie: "b suite", autre: { valeur: "x" } });
  });

  it("un écran en retard sur la réponse ne ramène pas l'ancienne valeur", async () => {
    const s = new SaisieGardee({ nom: "a" }, memeContenu);
    s.taper({ nom: "b" });
    await s.soumettre({ nom: "b" }, async () => ({ nom: "b" }));
    s.recevoir({ nom: "a" }); // même valeur que celle déjà affichée, nouvel objet
    expect(s.etat().saisie).toEqual({ nom: "b" });
    s.recevoir({ nom: "b" });
    expect(s.etat()).toMatchObject({ saisie: { nom: "b" }, autre: null });
  });

  it("une valeur inchangée n'est pas envoyée", async () => {
    const s = new SaisieGardee("a"), envoi = vi.fn(async () => "a");
    await s.soumettre("a", envoi);
    expect(envoi).not.toHaveBeenCalled();
  });

  it("une saisie non enregistrée est retrouvée à la réouverture de l'écran, puis oubliée à la déconnexion", () => {
    const s = saisiePour("projet:champ", "a");
    s.taper("b");
    expect(saisiePour("projet:champ", "a")).toBe(s);
    expect(saisiePour("projet:autre", "a")).not.toBe(s);
    oublierSaisies();
    expect(saisiePour("projet:champ", "a").etat().saisie).toBe("a");
  });
});

describe("formulaire à champs indépendants changé ailleurs", () => {
  const VIDE = { notes: "", owner: "" };
  const ouvrir = () => new SaisieGardee(VIDE, memeContenu, true);

  it("un champ pas touché prend la valeur de l'autre appareil ; sans autre écart, plus rien n'est signalé", () => {
    const s = ouvrir();
    s.taper({ ...VIDE, notes: "ma note" });
    s.recevoir({ notes: "", owner: "B" });
    expect(s.etat()).toMatchObject({ saisie: { notes: "ma note", owner: "B" }, base: { notes: "", owner: "B" }, autre: null });
    s.taper({ notes: "", owner: "B" });
    expect(s.propre()).toBe(true);
  });
  it("un champ changé des deux côtés reste, avec l'écart ; le champ repris suit encore le serveur", async () => {
    const s = ouvrir();
    s.taper({ ...VIDE, notes: "ma note" });
    s.recevoir({ notes: "sa note", owner: "B" });
    expect(s.etat()).toMatchObject({ saisie: { notes: "ma note", owner: "B" }, base: VIDE, autre: { valeur: { notes: "sa note", owner: "B" } } });
    s.recevoir({ notes: "sa note", owner: "C" });
    expect(s.etat().saisie).toEqual({ notes: "ma note", owner: "C" });
    const lues: unknown[] = [];
    await s.soumettre(s.etat().saisie, async (lue) => { lues.push(lue); return { notes: "ma note", owner: "C" }; });
    expect(lues).toEqual([{ notes: "sa note", owner: "C" }]);
    expect(s.propre()).toBe(true);
  });
  it("un champ vidé exprès n'est pas rempli par l'autre valeur", () => {
    const s = new SaisieGardee({ notes: "avant", owner: "" }, memeContenu, true);
    s.taper({ notes: "", owner: "" });
    s.recevoir({ notes: "après", owner: "" });
    expect(s.etat()).toMatchObject({ saisie: { notes: "" }, autre: { valeur: { notes: "après" } } });
  });
  it("sans ce réglage, le formulaire entier reste tel quel (une position ne se mélange pas)", () => {
    const s = new SaisieGardee({ lon: "1", lat: "1" }, memeContenu);
    s.taper({ lon: "2", lat: "1" });
    s.recevoir({ lon: "1", lat: "9" });
    expect(s.etat().saisie).toEqual({ lon: "2", lat: "1" });
  });
  it("l'avis dit vide un champ vide, et gardée une saisie", () => {
    expect(avisEcart("Responsable", "B", "")).toContain("Vous l’aviez laissé vide");
    expect(avisEcart("Responsable", "B", "A")).toContain("Votre saisie est gardée");
    // Un champ sans bouton ne dit pas d'enregistrer.
    for (const saisie of ["", "A"]) expect(avisEcartChamp("Responsable", "B", saisie)).toMatch(/« B »\. .*revenez dans le champ, puis quittez-le\.$/);
  });
});

/** Constats de la relecture indépendante du mécanisme (22.12.2026). */
describe("saisie gardée : constats de relecture", () => {
  it("la valeur d'un autre membre lue pendant l'envoi ne disparaît pas à notre réponse", async () => {
    const intact = new SaisieGardee("a"), r = reponse<string>();
    intact.taper("b");
    const f = intact.soumettre("b", () => r.promesse);
    intact.recevoir("x");
    expect(intact.etat().autre).toEqual({ valeur: "x" });
    r.rendre("b"); await f;
    intact.recevoir("x");
    expect(intact.etat().saisie).toBe("x");
    const modifie = new SaisieGardee("a"), r2 = reponse<string>();
    modifie.taper("b");
    const f2 = modifie.soumettre("b", () => r2.promesse);
    modifie.recevoir("x"); modifie.taper("b suite");
    r2.rendre("b"); await f2;
    expect(modifie.etat()).toMatchObject({ saisie: "b suite", base: "b", autre: { valeur: "x" } });
    modifie.recevoir("b"); // relecture : le serveur porte bien la nôtre
    expect(modifie.etat()).toMatchObject({ saisie: "b suite", autre: null });
  });

  it("un nombre vidé (null) puis remis pendant l'envoi part aussi", async () => {
    const s = new SaisieGardee<number | null>(5), r = reponse<number | null>(), ecrits: unknown[] = [];
    s.taper(null);
    const f = s.soumettre(null, () => { ecrits.push(null); return r.promesse; });
    s.taper(5);
    const g = s.soumettre(5, async () => { ecrits.push(5); return 5; });
    r.rendre(null); await Promise.all([f, g]);
    expect(ecrits).toEqual([null, 5]);
  });

  it("dans une file, valider après un refus montré aboutit", async () => {
    let serveur = "x";
    const envoi = async (base: string) => { if (base !== serveur) throw new EcartServeur(serveur); return (serveur = "b"); };
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", envoi, { file: true });
    expect(s.etat()).toMatchObject({ saisie: "b", autre: { valeur: "x" } });
    await s.soumettre("b", envoi, { file: true });
    expect(serveur).toBe("b");
    expect(s.propre()).toBe(true);
  });

  it("après un échec, revenir à l'ancienne valeur part aussi : l'écriture a pu aboutir sans que la réponse arrive", async () => {
    let serveur = "a";
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", async () => { serveur = "b"; throw new Error("réponse perdue"); });
    s.taper("a");
    const retour = vi.fn(async () => (serveur = "a"));
    await s.soumettre("a", retour);
    expect(retour).toHaveBeenCalledTimes(1);
    expect(serveur).toBe("a");
    expect(s.etat()).toMatchObject({ saisie: "a", echec: false, autre: null });
  });

  it("deux refus pour la même valeur, puis une validation : l'autre valeur n'est pas montrée une seconde fois", async () => {
    const s = new SaisieGardee("a"), r1 = reponse<string>(), r2 = reponse<string>();
    s.taper("b");
    const f1 = s.soumettre("b", () => r1.promesse, { file: true });
    s.taper("c");
    const f2 = s.soumettre("c", () => r2.promesse, { file: true });
    r1.refuser(new EcartServeur("x")); await f1;
    expect(s.etat().autre).toEqual({ valeur: "x" });
    const r3 = reponse<string>();
    s.taper("d");
    const f3 = s.soumettre("d", () => r3.promesse, { file: true });
    r2.refuser(new EcartServeur("x")); await f2;
    r3.rendre("d"); await f3;
    expect(s.etat()).toMatchObject({ saisie: "d", base: "d", autre: null });
  });

  it("le même nombre écrit autrement pendant l'envoi n'est pas une modification", async () => {
    const s = new SaisieGardee("1"), r = reponse<string>(), second = vi.fn(async () => "1.5");
    s.taper("1,5");
    const f = s.soumettre("1.5", () => r.promesse);
    s.taper("1,50");
    await s.soumettre("1.5", second);
    r.rendre("1.5"); await f;
    expect(second).not.toHaveBeenCalled();
    expect(s.propre()).toBe(true);
  });

  it("l'ordre des clés d'un objet n'en change pas le contenu", () => {
    expect(memeContenu({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(memeContenu([1, 2], [2, 1])).toBe(false);
  });

  it("une clé ouverte deux fois partage une seule saisie, même propre", () => {
    oublierSaisies();
    const un = saisiePour("k", "a"), deux = saisiePour("k", "a");
    expect(deux).toBe(un);
    const fin = un.abonner(() => undefined);
    un.taper("b");
    fin();
    expect(saisiePour("k", "a").etat().saisie).toBe("b");
  });

  it("une saisie propre rouverte part de la valeur du serveur", () => {
    oublierSaisies();
    saisiePour("k", "a");
    expect(saisiePour("k", "z").etat().saisie).toBe("z");
  });

  it("à la déconnexion, un envoi encore en attente ne part pas", async () => {
    oublierSaisies();
    const s = saisiePour("k", "a"), r = reponse<string>(), second = vi.fn(async () => "c");
    s.taper("b");
    const f = s.soumettre("b", () => r.promesse);
    await tour();
    s.taper("c");
    const g = s.soumettre("c", second);
    oublierSaisies();
    r.rendre("b"); await Promise.all([f, g]);
    expect(second).not.toHaveBeenCalled();
  });
});

describe("relecture juste avant l'écriture", () => {
  it("refuse une autre valeur, laisse passer la valeur lue et celle qu'un envoi à la réponse perdue avait déjà écrite", () => {
    expect(() => exigerValeurLue("a", "x", "b")).toThrow(EcartServeur);
    expect(() => exigerValeurLue("a", "a", "b")).not.toThrow();
    expect(() => exigerValeurLue("a", "b", "b")).not.toThrow();
  });
});

describe("champ vidé après l'envoi", () => {
  it("se vide s'il contient encore le texte envoyé, garde le message suivant sinon", () => {
    expect(viderSiInchange("Premier")("Premier ")).toBe("");
    expect(viderSiInchange("Premier")("Second")).toBe("Second");
  });
});

describe("formulaire repris de la réponse", () => {
  it("suit la réponse s'il n'a pas changé depuis l'envoi, garde la saisie sinon", () => {
    const reprendre = reprendreSiInchange({ lieu: "A", nord: "0" }, { lieu: "A", nord: "0,00" });
    expect(reprendre({ lieu: "A", nord: "0" })).toEqual({ lieu: "A", nord: "0,00" });
    expect(reprendre({ lieu: "A bis", nord: "0" })).toEqual({ lieu: "A bis", nord: "0" });
  });
});

describe("un seul envoi à la fois", () => {
  it("un double clic n'envoie qu'une demande", async () => {
    const r = reponse<string>(), envoi = vi.fn(() => r.promesse), etats: boolean[] = [];
    const v = new UnSeulEnvoi((x) => etats.push(x));
    const premier = v.lancer({ nom: "z" }, envoi);
    expect(await v.lancer({ nom: "z" }, envoi)).toBeUndefined();
    r.rendre("ok");
    expect(await premier).toBe("ok");
    expect(envoi).toHaveBeenCalledTimes(1);
    expect(etats).toEqual([true, false]);
  });
  it("la même demande après un échec garde sa clé ; un autre contenu, ou la suivante après un succès, en reçoit une nouvelle", async () => {
    let n = 0;
    const cles: string[] = [], v = new UnSeulEnvoi(undefined, () => `cle-${++n}`);
    const echec = async (c: string) => { cles.push(c); throw new Error("réseau"); };
    const succes = async (c: string) => { cles.push(c); };
    await expect(v.lancer("a", echec)).rejects.toThrow("réseau");
    await v.lancer("a", succes);
    await v.lancer("a", succes);
    await expect(v.lancer("b", echec)).rejects.toThrow();
    await v.lancer("c", succes);
    expect(cles).toEqual(["cle-1", "cle-1", "cle-2", "cle-3", "cle-4"]);
  });
  it("un bouton remonté après un échec renvoie la même demande ; un autre bouton, ou un autre compte, non", async () => {
    let n = 0;
    const cles: string[] = [], bouton = (nom: string) => new UnSeulEnvoi(undefined, () => `cle-${++n}`, demandePour(nom));
    const echec = async (c: string) => { cles.push(c); throw new Error("réseau"); };
    const succes = async (c: string) => { cles.push(c); };
    await expect(bouton("zone").lancer("a", echec)).rejects.toThrow("réseau");
    await expect(bouton("collection").lancer("a", echec)).rejects.toThrow("réseau");
    await expect(bouton("zone").lancer("a", echec)).rejects.toThrow("réseau");
    oublierSaisies();
    await bouton("zone").lancer("a", succes);
    await bouton("zone").lancer("a", succes);
    expect(cles).toEqual(["cle-1", "cle-2", "cle-1", "cle-3", "cle-4"]);
  });
  it("deux fichiers différents n'ont jamais la même clé d'envoi", async () => {
    let n = 0;
    const cles: string[] = [], v = new UnSeulEnvoi(undefined, () => `cle-${++n}`);
    await v.lancer(new File(["1"], "un.kmz"), async (c) => { cles.push(c); throw new Error("réseau"); }).catch(() => undefined);
    await v.lancer(new File(["2"], "deux.kmz"), async (c) => { cles.push(c); });
    expect(cles).toEqual(["cle-1", "cle-2"]);
  });
  it("un contenu illisible ne bloque pas le bouton", async () => {
    const v = new UnSeulEnvoi(), boucle: Record<string, unknown> = {};
    boucle["soi"] = boucle;
    await expect(v.lancer(boucle, async () => 1)).rejects.toThrow();
    expect(await v.lancer("a", async () => "ok")).toBe("ok");
  });
});

describe("prévenir avant de recharger ou de fermer la page", () => {
  const quitter = () => {
    let ecouteur!: (e: BeforeUnloadEvent) => void;
    prevenirAvantDePerdre({ addEventListener: (_nom: string, f: unknown) => { ecouteur = f as typeof ecouteur; } } as unknown as Window);
    const e = { preventDefault: vi.fn(), returnValue: undefined as unknown };
    ecouteur(e as unknown as BeforeUnloadEvent);
    return e.preventDefault.mock.calls.length > 0;
  };
  it("demande tant qu'un texte n'est pas parti, plus rien une fois enregistré", async () => {
    oublierSaisies();
    expect(quitter()).toBe(false);
    const c = saisiePour("champ", "a"), r = reponse<string>();
    c.taper("b");
    expect(quitter()).toBe(true);
    const fin = c.soumettre("b", () => r.promesse);
    expect(quitter()).toBe(true);
    r.rendre("b");
    await fin;
    expect(quitter()).toBe(false);
  });
  it("un envoi confié à la file qui survit au rechargement ne demande rien ; un texte tapé ensuite, si", () => {
    oublierSaisies();
    const c = saisiePour("champ", "a");
    c.taper("b");
    void c.soumettre("b", () => new Promise<string>(() => undefined), { file: true });
    expect(saisieEnDanger()).toBe(false);
    c.taper("bc");
    expect(saisieEnDanger()).toBe(true);
  });
  it("un envoi refusé demande encore ; une étude pas encore créée ne compte que tant que son écran est ouvert", async () => {
    oublierSaisies();
    const c = saisiePour("champ", "a");
    c.taper("b");
    await c.soumettre("b", async () => { throw new Error("panne"); }, { file: true });
    expect(saisieEnDanger()).toBe(true);
    oublierSaisies();
    // Un écran qui ne retrouvera pas son texte l'abandonne en se fermant ; son envoi en cours compte encore.
    const etude = saisiePour("etude", "");
    etude.taper("x");
    let finir = (_: string) => {};
    const envoi = etude.soumettre("x", () => new Promise<string>((ok) => { finir = ok; }));
    await Promise.resolve();
    etude.taper("xy");
    etude.abandonnerTexte();
    expect([etude.etat().saisie, saisieEnDanger()]).toEqual(["x", true]);
    finir("x");
    await envoi;
    expect(saisieEnDanger()).toBe(false);
  });
});

describe("fiche enregistrée par son écran", () => {
  const lue = { nom: "A", note: "n" };
  const fiche = () => new SaisieGardee<{ nom: string; note: string }>(lue, memeContenu, true);

  it("la valeur enregistrée devient la référence ; l'écran encore en retard ne la défait pas", () => {
    const s = fiche();
    const envoyee = { nom: "B ", note: "n" };
    s.taper(envoyee);
    s.enregistree(envoyee, { nom: "B", note: "n" });
    expect(s.propre()).toBe(true);
    s.recevoir({ ...lue }); // relecture pas encore arrivée
    expect(s.etat().saisie.nom).toBe("B");
    s.recevoir({ nom: "B", note: "n" });
    expect(s.etat()).toMatchObject({ saisie: { nom: "B", note: "n" }, autre: null });
  });

  it("un champ changé pendant l'envoi reste à enregistrer, seul", () => {
    const s = fiche();
    const envoyee = { nom: "B ", note: "n" };
    s.taper(envoyee);
    s.taper({ nom: "B ", note: "suite" });
    s.enregistree(envoyee, { nom: "B", note: "n" });
    expect(s.etat()).toMatchObject({ saisie: { nom: "B", note: "suite" }, base: { nom: "B", note: "n" }, autre: null });
    expect(s.propre()).toBe(false);
  });
});
