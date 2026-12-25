import { afterEach, describe, expect, it } from "vitest";
import { ranger, sansCleReservee } from "./cles-reservees.js";
import { estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, grouper, modeleVide, type Modele } from "./geometrie-libre.js";
import { deltaPartage, modelePartage, rendreReserve } from "./partage-session.js";
import { emploiMatieres } from "./matieres.js";
import { serialisationStable } from "./delta.js";
import { v3 } from "./vecteur.js";

const heritees = () => [Object.getOwnPropertyNames(Object.prototype).sort().join(), Object.getOwnPropertyNames(Object).sort().join()];
const AVANT = heritees();
afterEach(() => {
  const apres = heritees();
  for (const n of Object.getOwnPropertyNames(Object.prototype)) if (!AVANT[0]!.split(",").includes(n)) delete (Object.prototype as unknown as Record<string, unknown>)[n];
  expect(apres).toEqual(AVANT);
});

function dessin(donnees: string): Modele {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]).modele;
  const lire = () => JSON.parse(donnees) as never;
  return { ...g, racine: { ...g.racine, occurrences: Object.fromEntries(Object.entries(g.racine.occurrences).map(([id, o]) => [id, { ...o, donnees: lire() }])) },
    definitions: Object.fromEntries(Object.entries(g.definitions).map(([id, d]) => [id, { ...d, donnees: lire() }])) };
}
const RESERVEES = ['{"__proto__":{"a1":"oui"}}', '{"ifc":{"__proto__":{"a2":"oui"}}}', '{"ifc":{"proprietes":{"__proto__":{"IsExternal":true}}}}', '{"ifc":{"types":{"__proto__":{"a3":"IFCBOOLEAN"}},"proprietes":{}}}', '{"tierce":{"x":[{"__proto__":{"a4":1}}]}}'];

describe("noms réservés dans un dessin reçu", () => {
  it.each(RESERVEES)("dessin et opération refusés : %s", (donnees) => {
    const m = dessin(donnees);
    expect(lireModelePlanche(m)).toBeNull();
    expect(estDeltaPlanche({ racine: { occurrences: m.racine.occurrences } })).toBe(false);
    expect(estDeltaPlanche({ definitions: m.definitions })).toBe(false);
    expect(estDeltaPlanche({ annotations: { reglages: { donneesExtensions: JSON.parse(donnees) } } })).toBe(false);
    expect(lireModelePlanche({ ...modeleVide(), annotations: { ...dessin("{}").annotations, guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {}, reglages: { donneesExtensions: JSON.parse(donnees) } } })).toBeNull();
  });

  it("identifiant réservé dans une table : refusé", () => {
    const t = JSON.parse('{"__proto__":{"id":"__proto__"}}');
    for (const k of ["guides", "materiaux", "textes"]) expect(estDeltaPlanche({ annotations: { [k]: t } })).toBe(false);
    expect(estDeltaPlanche({ racine: { sommets: t } })).toBe(false);
    expect(estDeltaPlanche({ definitions: t })).toBe(false);
  });

  it.each([...RESERVEES, '{"constructor":{"keys":"oui","a5":1}}', '{"ifc":{"constructor":1,"proprietes":{"constructor":{"entries":true}}}}'])("déjà enregistré, le partage n'écrit que dans le dessin : %s", (donnees) => {
    const m = dessin(donnees), p = modelePartage(m, null);
    deltaPartage({ racine: { occurrences: m.racine.occurrences }, definitions: m.definitions }, null);
    expect(({} as Record<string, unknown>)["a1"]).toBeUndefined();
    expect(typeof Object.keys).toBe("function");
    // Rien n'est perdu chez l'hôte.
    expect(serialisationStable(rendreReserve(p, m, null).definitions)).toBe(serialisationStable(m.definitions));
  });

  it("une propriété nommée « constructor » reste une donnée admise", () => {
    const m = dessin('{"tierce":{"constructor":"texte"}}');
    expect(lireModelePlanche(m)).toBe(m);
    expect(estDeltaPlanche({ definitions: m.definitions })).toBe(true);
  });

  it("comptage par matière : un identifiant réservé reste une clé du compte", () => {
    const m = dessin("{}");
    const faces = Object.fromEntries(Object.entries(Object.values(m.definitions)[0]!.contenu.faces).map(([id, f]) => [id, { ...f, materiauRecto: "__proto__" }]));
    emploiMatieres({ ...m, racine: { ...m.racine, faces } });
    expect("faces" in {}).toBe(false);
  });
});

it("rangement en clés propres, à tous les niveaux", () => {
  const t: Record<string, Record<string, unknown>> = {};
  ranger(t, "__proto__", "a6", 1);
  ranger(t, "toString", "b", 2);
  ranger(t, "toString", "__proto__", 3);
  expect(JSON.stringify(t)).toBe('{"__proto__":{"a6":1},"toString":{"b":2,"__proto__":3}}');
  expect([sansCleReservee(t), sansCleReservee({ a: [{ b: null }] }), sansCleReservee(undefined)]).toEqual([false, true, true]);
});
