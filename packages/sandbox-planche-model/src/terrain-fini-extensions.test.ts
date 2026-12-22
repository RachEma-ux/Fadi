import { describe, expect, it } from "vitest";
import { ajouterSegment, contexte, creerGroupeDepuisFaces, definirDonneesOccurrence, modeleVide, modifierAnnotations, verrouillerOccurrences, type Id, type Modele } from "./geometrie-libre.js";
import { creerServicesExtension, type AccesPlanche } from "./services-extensions.js";
import { classerSelection, modifierBalise } from "./balises-l4.js";
import { v3 } from "./vecteur.js";

const NOMS = ["modele.lire", "modele.modifier", "donnees", "outil"] as const;
const LIRE = "site.terrain-fini-lire";
const RELEVER = "site.terrain-fini-relever";
const terrain = () => {
  const a = v3(0, 0, 0), b = v3(3, 0, 1), c = v3(3, 3, 0), d = v3(0, 3, -1), centre = v3(1, 1, 1.2);
  const faces = [[[a, b, centre]], [[b, c, centre]], [[c, d, centre]], [[d, a, centre]]];
  const s = creerGroupeDepuisFaces(modeleVide(), faces, { nom: "Naturel" });
  const source = definirDonneesOccurrence(s.modele, s.occurrence, { site: { terrain: { points: 5 } } }).modele;
  const f = creerGroupeDepuisFaces(source, faces, { nom: "Fini" });
  const m = definirDonneesOccurrence(f.modele, f.occurrence, { site: { "terrain-fini": { source: s.occurrence }, autre: "conservée" } }).modele;
  return { m, id: f.occurrence, source: s.occurrence };
};
function service(m: Modele, extension = "site", dans?: Id) {
  const etat = { m, pas: [] as string[] };
  const acces: AccesPlanche = {
    modele: () => etat.m, selection: () => [], dans: () => dans, selectionner: () => {},
    appliquer: (x, nom) => { etat.m = x; etat.pas.push(nom); return true; },
  };
  return { etat, servir: creerServicesExtension({ id: extension, permissions: [...NOMS] }, acces).servir };
}
function lire(p: ReturnType<typeof service>, id: Id) {
  const r = p.servir(LIRE, { id });
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("terrain non lu");
  return r.resultat as { version: number; sommets: { id: Id; point: [number, number, number] }[] };
}

describe("F09.5 : le service réservé au pinceau Site", () => {
  it("refuse toute autre extension même si les permissions déclarées sont identiques", () => {
    const { m, id } = terrain();
    for (const extension of ["essai-autre", "plans", "site-test"]) {
      const p = service(m, extension);
      expect(p.servir(LIRE, { id, extension: "site" })).toMatchObject({ ok: false, erreur: "permission_refusee" });
      expect(p.servir(RELEVER, { id, version: 1, altitudes: [["s1", 2]], extension: "site" })).toMatchObject({ ok: false, erreur: "permission_refusee" });
      expect(p.etat.m).toBe(m);
      expect(p.etat.pas).toHaveLength(0);
    }
  });

  it("garde l'identité, les données, les liens, la connectivité et XY du groupe, écrit Z une fois", () => {
    const { m, id, source } = terrain();
    const p = service(m);
    const lu = lire(p, id);
    const q = lu.sommets.find((s) => s.point[0] === 1 && s.point[1] === 1)!;
    expect(p.etat.m).toBe(m);
    const donnees = { id, version: lu.version, altitudes: [[q.id, 1.5]] };
    expect(p.servir(RELEVER, donnees)).toEqual({ ok: true, resultat: { modifies: 1 } });
    expect(p.etat.pas).toEqual(["Retoucher le terrain au pinceau"]);
    expect(p.etat.m.racine.occurrences).toEqual(m.racine.occurrences);
    expect(contexte(p.etat.m, source)).toBe(contexte(m, source));
    expect(contexte(p.etat.m, id).aretes).toEqual(contexte(m, id).aretes);
    expect(contexte(p.etat.m, id).sommets[q.id]!.position).toEqual(v3(1, 1, 1.5));
    expect(p.servir(RELEVER, donnees)).toEqual({ ok: true, resultat: { motif: "perime" } });
    expect(p.etat.pas).toHaveLength(1);
  });

  it("refuse un jeton périmé, une cible différente et un sommet hors terrain sans appliquer quoi que ce soit", () => {
    const { m, id, source } = terrain();
    const p = service(m);
    const lu = lire(p, id);
    // La cible est relue avant le jeton : le terrain naturel n'est pas un terrain fini.
    expect(p.servir(RELEVER, { id: source, version: lu.version, altitudes: [] })).toEqual({ ok: true, resultat: { motif: "absent" } });
    const faux = Object.keys(contexte(m, source).sommets)[0]!;
    expect(p.servir(RELEVER, { id, version: lu.version, altitudes: [[faux, 4]] })).toEqual({ ok: true, resultat: { motif: "positions" } });
    const lu2 = lire(p, id);
    const apres = ajouterSegment(m, v3(12, 12, 0), v3(13, 13, 1)).modele;
    p.etat.m = apres;
    expect(p.servir(RELEVER, { id, version: lu2.version, altitudes: [[lu2.sommets[0]!.id, 4]] })).toEqual({ ok: true, resultat: { motif: "perime" } });
    expect(p.etat.m).toBe(apres);
    expect(p.etat.pas).toHaveLength(0);
  });

  it("refuse le naturel, le fini verrouillé, le contexte imbriqué et un pli qui changerait les faces", () => {
    const { m, id, source } = terrain();
    expect(service(m).servir(LIRE, { id: source })).toEqual({ ok: true, resultat: { motif: "absent" } });
    expect(service(verrouillerOccurrences(m, [id], true).modele).servir(LIRE, { id })).toEqual({ ok: true, resultat: { motif: "verrouille" } });
    expect(service(m, "site", id).servir(LIRE, { id })).toEqual({ ok: true, resultat: { motif: "contexte" } });
    // Revue F2 (#866) : un terrain fini classé dans une balise verrouillée n'est ni lu ni relevé.
    const b = modifierAnnotations(m, (a, nid) => { const k = nid("b"); a.balises[k] = { id: k, nom: "Géomètre", couleur: "#2f7bd6", visible: true }; return k; });
    const classe = classerSelection(b.modele, [id], b.extra).modele;
    const pv = service(classe), luv = lire(pv, id);
    pv.etat.m = modifierBalise(classe, b.extra, { verrouillee: true }).modele;
    const verrouillee = pv.etat.m;
    expect(pv.servir(LIRE, { id })).toEqual({ ok: true, resultat: { motif: "verrouille" } });
    // Le verrou posé après la lecture est rendu comme tel, pas comme un jeton périmé (contre-revue F2 #866).
    expect(pv.servir(RELEVER, { id, version: luv.version, altitudes: [[luv.sommets[0]!.id, 4]] })).toEqual({ ok: true, resultat: { motif: "verrouille" } });
    const pv2 = service(verrouillee);
    expect(pv2.servir(LIRE, { id })).toEqual({ ok: true, resultat: { motif: "verrouille" } });
    expect(pv2.etat.pas).toHaveLength(0);
    const poly = creerGroupeDepuisFaces(m, [[[v3(0, 0, 0), v3(3, 0, 0), v3(3, 3, 0), v3(0, 3, 0)]]], { nom: "Plan fini" });
    const mp = definirDonneesOccurrence(poly.modele, poly.occurrence, { site: { "terrain-fini": { source } } }).modele;
    const p = service(mp), lu = lire(p, poly.occurrence);
    expect(p.servir(RELEVER, { id: poly.occurrence, version: lu.version, altitudes: [[lu.sommets[0]!.id, 4]] })).toEqual({ ok: true, resultat: { motif: "connectivite" } });
    expect(p.etat.m).toBe(mp);
    expect(p.etat.pas).toHaveLength(0);
  });
});
