import { describe, expect, it } from "vitest";
import { reporterOperation, renumeroterModele } from "./dessin-a-plusieurs.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, composer, deplacer, eclater, effacerEntites, grouper, modeleVide, type Definition, type Modele } from "./geometrie-libre.js";
import { poserOmbres, type OmbreCapturee } from "./ombres-capturees.js";
import { deltaPartage, dessinOperation, modelePartage, rendreReserve } from "./partage-session.js";
import { estTraceReservee, tracesDe } from "./traces-reservees.js";
import { v3 } from "./vecteur.js";

const ombre = (x: number, heure = 14): OmbreCapturee => {
  const p = [v3(x, 0, 0), v3(x + 2, 0, 0), v3(x + 2, 1, 0), v3(x, 1, 0)];
  return { nom: `Ombre 21.06 ${heure} h 00`, cle: `c${x}`, date: { mois: 6, jour: 21 }, heure, legale: true, azimut: 200, hauteur: 60, direction: v3(0, 0, 1), segments: p.map((a, i) => [a, p[(i + 1) % 4]!] as const), aire: 2, aireFace: 10, hypotheses: [], conformite: "non-evaluee" };
};
const maison = (): Modele => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  return grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]).modele;
};
const hote = (): Modele => poserOmbres(maison(), [ombre(10)], 2026).modele;
const SIGNES = ["Ombre 21.06", "14 h 00", "Ombre portée", "21.06.2026"];
const signes = (v: unknown) => SIGNES.filter((x) => JSON.stringify(v).includes(x));
const traces = (m: Modele): Definition[] => Object.values(m.definitions).filter((d) => d.nom.startsWith("Ombre "));
const poseDe = (m: Modele, d: string) => Object.values(m.racine.occurrences).find((o) => o.definition === d);
/** Ce que fait le serveur d'une opération, puis l'écran de l'hôte. */
const operation = (session: Modele, apres: Modele, parHote = false) => dessinOperation(session, apres, null, parHote);
const memes = (a: Modele, b: Modele) => expect(differencePlanche(a, b)).toBeNull();

describe("ombres capturées et diagramme solaire dans une session sans Emplacement annoncé", () => {
  it("l'invité ne reçoit ni la date, ni l'heure, ni le tracé ; avec l'Emplacement, tout ; l'hôte retrouve son dessin", () => {
    const m = hote(), p = modelePartage(m, null);
    expect(signes(m)).toEqual(SIGNES);
    expect(signes(p)).toEqual([]);
    const d = traces(m)[0]!;
    expect(p.definitions[d.id]!.contenu.aretes).toEqual({});
    expect(signes(modelePartage(m, "point"))).toEqual([]);
    expect(modelePartage(m, "emplacement")).toBe(m);
    expect(modelePartage(p, null)).toBe(p);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(p)))).not.toBeNull();
    memes(rendreReserve(p, m, null), m);
    expect(rendreReserve(p, p, null)).toBe(p);
    const maisonSeule = maison();
    expect(modelePartage(maisonSeule, null)).toBe(maisonSeule);
  });

  it("une opération lue seule, ou rapportée au dessin quand le nom ne dit rien, suit la même règle", () => {
    const avant = maison(), m = hote();
    expect(signes(deltaPartage(differencePlanche(avant, m)!, null))).toEqual([]);
    const d = traces(m)[0]!, { description: _d, ...reste } = d;
    const renomme: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...reste, nom: "Zone" } } };
    expect(Object.keys(deltaPartage(differencePlanche(avant, renomme)!, null).definitions![d.id]!.contenu.faces).length).toBeGreaterThan(0);
    expect(estTraceReservee(operation(avant, renomme, true).definitions[d.id])).toBe(true);
  });

  it("nom posé sur l'objet : retenu, puis rendu", () => {
    const m = hote(), d = traces(m)[0]!, o = poseDe(m, d.id)!;
    const n: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [o.id]: { ...o, nom: "Ombre 21.06 14 h 00 (sud)" } } } };
    expect(signes(modelePartage(n, null))).toEqual([]);
    memes(rendreReserve(modelePartage(n, null), n, null), n);
  });

  it.each(["l'ombre seule", "tout le dessin", "définition effacée aussi"])("un invité efface (%s) : l'ombre de l'hôte reste, à sa place", (cas) => {
    const m = hote(), s = modelePartage(m, null), d = traces(m)[0]!, o = poseDe(m, d.id)!;
    const efface = effacerEntites(s, cas === "tout le dessin" ? Object.keys(s.racine.occurrences) : [o.id]).modele;
    const { [d.id]: _r, ...sans } = efface.definitions;
    const apres = operation(s, cas.startsWith("définition") ? { ...efface, definitions: sans } : efface);
    const h = rendreReserve(apres, m, null);
    expect(h.definitions[d.id]).toEqual(d);
    expect(h.racine.occurrences[o.id]).toEqual(o);
    expect(Object.keys(h.racine.occurrences)).toHaveLength(cas === "tout le dessin" ? 1 : 2);
    expect(signes(apres)).toEqual([]);
  });

  it("un invité efface ou éclate le groupe qui contient l'ombre : elle revient à sa place dans le dessin", () => {
    const m0 = hote(), o = poseDe(m0, traces(m0)[0]!.id)!;
    const g = grouper(m0, Object.keys(m0.racine.occurrences)).modele, porteur = Object.keys(g.racine.occurrences)[0]!;
    const m = deplacer(g, [porteur], v3(5, 0, 0)).modele, s = modelePartage(m, null), d = traces(m)[0]!;
    expect(signes(s)).toEqual([]);
    const dedans = Object.values(m.definitions[m.racine.occurrences[porteur]!.definition]!.contenu.occurrences).find((x) => x.definition === d.id)!;
    const attendue = composer(m.racine.occurrences[porteur]!.transformation, dedans.transformation);
    const h = rendreReserve(operation(s, effacerEntites(s, [porteur]).modele), m, null);
    expect(h.definitions[d.id]).toEqual(d);
    expect(poseDe(h, d.id)!.transformation).toEqual(attendue);
    const e = rendreReserve(operation(s, eclater(s, porteur).modele), m, null);
    expect(e.definitions[d.id]).toEqual(d);
    expect(poseDe(e, d.id)!.transformation).toEqual(attendue);
    expect(Object.values(e.racine.occurrences).filter((x) => x.definition === d.id)).toHaveLength(1);
    expect(o.definition).toBe(d.id);
  });

  it("un invité groupe tout et déplace : l'ombre suit, entière ; ce qu'il dessine dans le groupe vide s'y ajoute", () => {
    const m = hote(), s = modelePartage(m, null), d = traces(m)[0]!;
    const g = grouper(s, Object.keys(s.racine.occurrences)).modele, h = rendreReserve(operation(s, g), m, null);
    expect(h.definitions[d.id]).toEqual(d);
    const dessine = ajouterRectangle(s, v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), { dans: poseDe(s, d.id)!.id }).modele;
    const r = rendreReserve(operation(s, dessine), m, null).definitions[d.id]!;
    expect(Object.keys(r.contenu.aretes)).toHaveLength(Object.keys(d.contenu.aretes).length + 4);
    expect(r.nom).toBe(d.nom);
  });

  it("l'hôte efface lui-même son ombre, puis annule : elle revient entière de sa mémoire", () => {
    const m = hote(), s = modelePartage(m, null), d = traces(m)[0]!, o = poseDe(m, d.id)!;
    const local = effacerEntites(m, [o.id]).modele, s1 = operation(s, modelePartage(local, null), true);
    expect(s1.racine.occurrences[o.id]).toBeUndefined();
    const h1 = rendreReserve(s1, local, null, tracesDe(m));
    expect(h1.racine.occurrences[o.id]).toBeUndefined();
    const s2 = appliquerDeltaPlanche(s1, differencePlanche(s1, s)!);
    memes(rendreReserve(s2, h1, null, tracesDe(m)), m);
  });

  it("l'invité annule son propre effacement : rien ne se perd et rien ne double", () => {
    const m = hote(), s = modelePartage(m, null), s1 = operation(s, effacerEntites(s, Object.keys(s.racine.occurrences)).modele);
    const s2 = operation(s1, appliquerDeltaPlanche(s1, differencePlanche(s1, s)!));
    memes(rendreReserve(s2, m, null), m);
  });

  it("ombre capturée pendant qu'un autre dessine : renumérotée par le serveur, elle retrouve son tracé", () => {
    const base = maison(), local = poserOmbres(base, [ombre(10)], 2026).modele;
    const autre = ajouterRectangle(base, v3(20, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const r = reporterOperation(base, [differencePlanche(base, autre)!], differencePlanche(base, modelePartage(local, null))!);
    if (!r.ok) throw new Error(r.motif);
    expect(signes(r.modele)).toEqual([]);
    const suivi = renumeroterModele(local, base.prochainId, r.delta.prochainId! - local.prochainId), h = rendreReserve(r.modele, suivi, null);
    expect(traces(h)).toHaveLength(1);
    expect(traces(h)[0]!.contenu).toEqual(traces(suivi)[0]!.contenu);
    expect(Object.keys(h.racine.faces)).toEqual(Object.keys(autre.racine.faces));
  });

  it("deux ombres, dont une copiée : chacune garde son tracé ; copie d'un groupe vide par un invité : effaçable", () => {
    const m = poserOmbres(hote(), [ombre(20, 16)], 2026).modele, s = modelePartage(m, null);
    const h = rendreReserve(operation(s, effacerEntites(s, Object.keys(s.racine.occurrences)).modele), m, null);
    expect(traces(h).map((d) => d.nom).sort()).toEqual(traces(m).map((d) => d.nom).sort());
    const d = s.definitions[traces(m)[0]!.id]!, copie = { ...d, id: "d9000" };
    const avec: Modele = { ...s, definitions: { ...s.definitions, d9000: copie }, racine: { ...s.racine, occurrences: { ...s.racine.occurrences, o9001: { ...poseDe(s, d.id)!, id: "o9001", definition: "d9000" } } } };
    expect(operation(avec, effacerEntites(avec, ["o9001"]).modele).racine.occurrences["o9001"]).toBeUndefined();
  });

  it.each([1, 2, 3])("un invité efface le groupe qui contient l'ombre à %i niveau(x) : elle revient, sous un identifiant à elle", (niveaux) => {
    let m = hote();
    for (let i = 0; i < niveaux; i++) m = grouper(m, Object.keys(m.racine.occurrences)).modele;
    const s = modelePartage(m, null), d = traces(m)[0]!, apres = operation(s, effacerEntites(s, Object.keys(s.racine.occurrences)).modele);
    const h = rendreReserve(apres, m, null), ids = [h.racine, ...Object.values(h.definitions).map((x) => x.contenu)].flatMap((c) => Object.keys(c.occurrences));
    expect(h.definitions[d.id]).toEqual(d);
    expect(poseDe(h, d.id)).toBeDefined();
    expect(new Set(ids).size).toBe(ids.length);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(apres)))).not.toBeNull();
  });

  it("un invité remplace l'ombre par un autre objet, ou la rend unique : l'ombre garde sa place, l'objet posé reste ; annulé, rien ne double", () => {
    const m = hote(), s = modelePartage(m, null), d = traces(m)[0]!, o = poseDe(s, d.id)!;
    const autre = Object.values(s.racine.occurrences).find((x) => x.id !== o.id)!.definition;
    const remplace: Modele = { ...s, racine: { ...s.racine, occurrences: { ...s.racine.occurrences, [o.id]: { ...o, definition: autre } } } };
    const s1 = operation(s, remplace), h = rendreReserve(s1, m, null);
    expect(h.definitions[d.id]).toEqual(d);
    expect(poseDe(h, d.id)!.transformation).toEqual(o.transformation);
    expect(s1.racine.occurrences[o.id]!.definition).toBe(autre);
    expect(s1.prochainId).toBe(s.prochainId);
    memes(operation(s1, appliquerDeltaPlanche(s1, differencePlanche(s1, s)!)), s);
    // Remplacée une seconde fois : toujours là.
    const p = poseDe(s1, d.id)!, encore: Modele = { ...s1, racine: { ...s1.racine, occurrences: { ...s1.racine.occurrences, [p.id]: { ...p, definition: autre } } } };
    expect(poseDe(operation(s1, encore), d.id)).toBeDefined();
  });

  it("groupe posé deux fois avec son ombre : chaque pose effacée revient à sa place", () => {
    const g = grouper(hote(), Object.keys(hote().racine.occurrences)).modele, a = Object.values(g.racine.occurrences)[0]!;
    const t = deplacer(g, [a.id], v3(0, 9, 0)).modele.racine.occurrences[a.id]!.transformation;
    const s = modelePartage({ ...g, racine: { ...g.racine, occurrences: { [a.id]: a, o900: { ...a, id: "o900", transformation: t } } }, prochainId: 901 }, null), d = Object.values(s.definitions).find(estTraceReservee)!;
    const places = (m: Modele) => Object.values(m.racine.occurrences).filter((o) => o.definition === d.id).map((o) => o.transformation);
    expect(places(operation(s, effacerEntites(s, ["o900"]).modele))).toHaveLength(1);
    expect(new Set(places(operation(s, effacerEntites(s, [a.id, "o900"]).modele)).map((x) => JSON.stringify(x))).size).toBe(2);
  });

  it("sous-groupe fait par l'hôte dans son ombre : réservé avec elle, puis rendu ; posé aussi ailleurs, il reste au dessin", () => {
    const m0 = hote(), d = traces(m0)[0]!, m = grouper(m0, Object.keys(d.contenu.aretes), { dans: poseDe(m0, d.id)!.id }).modele;
    const sous = Object.values(Object.values(m.definitions).find((x) => x.id === d.id)!.contenu.occurrences)[0]!.definition;
    const p = modelePartage(m, null);
    expect(Object.keys(m.definitions[sous]!.contenu.aretes).length).toBeGreaterThan(0);
    expect(p.definitions[sous]!.contenu.aretes).toEqual({});
    memes(rendreReserve(p, m, null), m);
    memes(rendreReserve(operation(p, effacerEntites(p, [poseDe(p, d.id)!.id]).modele), m, null, tracesDe(m)), m);
    const ailleurs: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, o950: { ...poseDe(m, d.id)!, id: "o950", definition: sous } } } };
    expect(modelePartage(ailleurs, null).definitions[sous]).toEqual(m.definitions[sous]);
  });
});
