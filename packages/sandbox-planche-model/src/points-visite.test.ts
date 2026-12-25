/** Points d'intérêt et textes de visite (lot 7b) : attache à l'objet, envoi au client, contrôle des données reçues. */
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { copieSansPosition } from "./copie-sans-position.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, deplacer, effacerEntites, grouper, masquerEntites, modeleVide, modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import {
  POINTS_VISITE_MAX, TEXTE_POINT_MAX, ancreAuPoint, creerPointVisite, deplacerPointVisite, estPointVisite, memeDessinAuxPoints, modifierPointVisite,
  objetDuPointPresent, pointsAffiches, pointsPlaces, pointsPourClient, pointsRefuses, pointsVisiteDe, siteDuLien, supprimerPointVisite, type AncrePoint,
} from "./points-visite.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { v3 } from "./vecteur.js";
import { deriverVisiteClient, piecesDesPoints } from "./visite-client.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const saisie = (nom: string, montrer = true) => ({ nom, texte: `Texte : ${nom}`, lien: "", montrer });

/** Groupe carré de 1 m posé en (x, y, z). */
function objet(m: Modele, x: number, y: number, z = 0): { modele: Modele; id: Id } {
  const r = ajouterRectangle(m, v3(x, y, z), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const neufs = (k: "faces" | "aretes") => Object.keys(r.racine[k]).filter((id) => !m.racine[k][id]);
  const g = grouper(r, [...neufs("faces"), ...neufs("aretes")], { nom: "Table", genre: "groupe" });
  return { modele: g.modele, id: g.occurrence };
}

/** RDC, Séjour de 6 × 5 m, un mur de 6 m et 2,80 m de haut avec une fenêtre, une table. */
function maison() {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  const r = ajouterRectangle(m, v3(0, 0, 0), v3(6, 0, 0), v3(0, 5, 0)).modele;
  const l = ok(creerLocal(r, Object.keys(r.racine.faces)[0]!, { numero: "0.01", nom: "Séjour" }));
  const w = ok(poserMurs(l.modele, [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = ok(poserBaie(w.modele, w.ids[0]!, { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.1, allege: 0.9, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
  const t = objet(m, 3, 3, 0.02);
  const mur = t.modele.annotations!.murs![w.ids[0]!]!;
  return { modele: t.modele, table: t.id, mur, local: Object.keys(t.modele.annotations!.locaux!)[0]! };
}
const point = (m: Modele, ancre: AncrePoint, nom = "Point", montrer = true) => ok(creerPointVisite(m, ancre, saisie(nom, montrer)));

describe("points de visite", () => {
  const { modele, table, mur, local } = maison();
  const ancreTable = ancreAuPoint(modele, table, v3(3.5, 3.5, 0.02))!;

  it("touche un mur, sa fenêtre ou un objet : l'ancre porte l'identifiant de l'objet", () => {
    expect(ancreAuPoint(modele, mur.occurrence, v3(4.5, 0.1, 1.5))).toEqual({ genre: "mur", id: mur.id, part: 0.75, hauteur: 1.5, cote: "gauche" });
    expect(ancreAuPoint(modele, mur.occurrence, v3(4.5, -0.1, 1.5))).toMatchObject({ cote: "droite" });
    expect(ancreAuPoint(modele, mur.occurrence, v3(1.6, 0.1, 1.4))).toEqual({ genre: "baie", mur: mur.id, id: mur.baies![0]!.id });
    expect(ancreTable).toMatchObject({ genre: "objet", id: table });
    expect(ancreAuPoint(modele, "absent", v3(0, 0, 0))).toBeNull();
  });

  it("lit la place, le local, le niveau et les dimensions dans le dessin", () => {
    let m = point(modele, ancreAuPoint(modele, mur.occurrence, v3(4.5, 0.1, 1.5))!, "Mur").modele;
    m = point(m, { genre: "baie", mur: mur.id, id: mur.baies![0]!.id }, "Fenêtre").modele;
    m = point(m, { genre: "local", id: local }, "Le séjour").modele;
    m = point(m, ancreTable, "Table").modele;
    const [w, f, l, t] = pointsPourClient(m);
    expect(w).toMatchObject({ nature: "point", local: "Séjour", niveau: "RDC", dimensions: { longueur: 6, hauteur: 2.8, epaisseur: 0.2 } });
    expect([w!.position.x, w!.position.y, w!.position.z]).toEqual([expect.closeTo(4.5), expect.closeTo(0.1), expect.closeTo(1.5)]);
    expect(f).toMatchObject({ dimensions: { largeur: 1.2, hauteur: 1.1 }, local: "Séjour" });
    expect(f!.position.x).toBeCloseTo(1.6);
    expect(f!.position.z).toBeCloseTo(1.45);
    expect(l).toMatchObject({ nature: "etape", local: "Séjour", dimensions: { surface: 30 } });
    expect(t!.dimensions).toEqual({});
  });

  it("suit son objet quand il bouge", () => {
    const m = point(modele, ancreTable).modele;
    const avant = pointsPlaces(m)[0]!.place!.position;
    const apres = pointsPlaces(deplacer(m, [table], v3(1, -1, 0)).modele)[0]!.place!.position;
    expect([apres.x - avant.x, apres.y - avant.y]).toEqual([expect.closeTo(1), expect.closeTo(-1)]);
  });

  it("objet supprimé : rien au client, le point reste pour l'auteur, qui peut le rattacher", () => {
    const c = point(modele, ancreTable, "Table");
    const m = effacerEntites(c.modele, [table]).modele;
    expect(pointsPourClient(m)).toEqual([]);
    const [p] = pointsVisiteDe(m);
    expect(objetDuPointPresent(m, p!)).toBe(false);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))!.annotations!.pointsVisite).toEqual(m.annotations!.pointsVisite);
    // Il s'écrit encore, et se rattache seulement à un objet présent.
    expect(modifierPointVisite(m, c.id, { ancre: ancreTable })).toEqual({ ok: false, erreur: "objet" });
    const r = ok(modifierPointVisite(m, c.id, { ancre: { genre: "local", id: local } }));
    expect(pointsPourClient(r.modele).map((x) => x.nom)).toEqual(["Table"]);
  });

  it("fermé au départ : un point non demandé n'est pas dans les données du client", () => {
    const c = ok(creerPointVisite(modele, ancreTable, { nom: "Note interne secrète", texte: "À revoir", lien: "" }));
    expect(c.modele.annotations!.pointsVisite![c.id]!.montrer).toBe(false);
    const m = point(c.modele, { genre: "local", id: local }, "Séjour").modele;
    expect(pointsPourClient(m)).toHaveLength(1);
    const envoi = JSON.stringify(pointsPourClient(m));
    for (const x of ["secrète", "revoir", c.id, table, local, "montrer", "rang"]) expect(envoi).not.toContain(x);
  });

  it("variante : le point d'un objet de l'autre variante ne part pas, son nom non plus", () => {
    const v = ok(creerVariante(modele, "B"));
    const actif = ok(activerVariante(v.modele, v.id)).modele;
    const o = objet(actif, 1, 3, 0.02);
    const avec = suivreVariante(actif, o.modele);
    const m = point(avec, ancreAuPoint(avec, o.id, v3(1.5, 3.5, 0.02))!, "Bar de la variante B").modele;
    expect(pointsPourClient(m).map((x) => x.nom)).toEqual(["Bar de la variante B"]);
    const base = ok(activerVariante(m, null)).modele;
    expect(JSON.stringify(pointsPourClient(base))).toBe("[]");
    expect(objetDuPointPresent(base, pointsVisiteDe(base)[0]!)).toBe(true);
  });

  it("la copie sans position ne porte aucun point", () => {
    const m = point(modele, ancreTable, "Point du dessin").modele;
    expect(JSON.stringify(copieSansPosition(m))).not.toContain("Point du dessin");
  });

  it("rien ne dit où est le projet : textes, lien, nom de la pièce ou du niveau ; l'auteur voit ce qui est retenu", () => {
    const avec = (x: Partial<ReturnType<typeof saisie>>, base = modele) => ok(creerPointVisite(base, ancreTable, { ...saisie("Repère"), ...x })).modele;
    const retenu = (m: Modele, cas: string) => {
      expect(pointsPourClient(m), cas).toEqual([]);
      expect(pointsRefuses(m).map((p) => p.nom), cas).toHaveLength(1);
    };
    // Valeurs fictives.
    for (const texte of ["Coin nord : 12.345678, -9.876543", "Coin nord : ١٢.٣٤٥٦٧٨, -٩.٨٧٦٥٤٣", "Coin nord : 12.345\ufe0f678, -9.876543"]) retenu(avec({ texte }), texte);
    for (const lien of ["https://exemple.com/?q=12.345678%2C-9.876543", "https://exemple.com/?q=12.345678%252C-9.876543", "https://www.google.com/maps/place/x", "https://www.bing.com/maps?x=1", "https://waze.com/ul", "https://yandex.com/maps/1", "https://exemple.com/?a=%FF&q=12.345678%2C-9.876543", "https://exemple.com/?q=12.345678%FF%2C-9.876543", "https://earth.google.com/web/x", "https://cartes.gouv.fr/x", "https://mapy.com/x", "https://bit.ly/x", "https://g.page/x", "https://www.google.com/search?q=x", "https://share.google/x"]) retenu(avec({ lien }), lien);
    for (const lien of ["https://exemple.com/remise?p=10%", "https://chat.com/a", "https://blog.page/x", "https://google.com/intl/fr/about", "https://exemple.com/caf%C3%A9"]) expect(pointsPourClient(avec({ lien })), lien).toHaveLength(1);
    const renomme = (f: (a: { locaux: Record<Id, { nom: string }>; niveaux: Record<Id, { nom: string }> }) => void) => modifierAnnotations(modele, (a) => f(a as never)).modele;
    retenu(avec({}, renomme((a) => { a.locaux[local] = { ...a.locaux[local]!, nom: "Bureau 12.345678, -9.876543" }; })), "nom du local");
    retenu(avec({}, renomme((a) => { for (const id of Object.keys(a.niveaux)) a.niveaux[id] = { ...a.niveaux[id]!, nom: "RDC 12.345678, -9.876543" }; })), "nom du niveau");
    // Contrôle plus strict de l'hôte, qui connaît le lieu.
    const m = avec({ texte: "Vue sur la rue des Exemples" });
    expect(pointsPourClient(m)).toHaveLength(1);
    expect(pointsPourClient(m, (x) => /rue des exemples/i.test(x))).toEqual([]);
    expect(pointsRefuses(m, (x) => /rue des exemples/i.test(x))).toHaveLength(1);
  });

  it("dessin en coordonnées projetées : aucune position ne part", () => {
    const o = objet(modele, 360000, 370000);
    const m = point(o.modele, ancreAuPoint(o.modele, o.id, v3(360000.5, 370000.5, 0))!).modele;
    expect(pointsPourClient(m)).toEqual([]);
    expect(pointsRefuses(m)).toHaveLength(1);
  });

  it("objet masqué ou sous une balise éteinte : son point ne part pas", () => {
    const m = point(modele, ancreTable, "Table").modele;
    const masque = masquerEntites(m, [table]).modele;
    expect(pointsPourClient(masque)).toEqual([]);
    const eteint = {
      ...m,
      racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [table]: { ...m.racine.occurrences[table]!, balise: "b1" } } },
      annotations: { ...m.annotations!, balises: { b1: { id: "b1", nom: "Mobilier", couleur: "#2c2c2c", visible: false } } },
    } as Modele;
    expect(pointsPourClient(eteint)).toEqual([]);
    expect(pointsRefuses(eteint)).toEqual([]);
  });

  it("ordre de l'auteur : monter, descendre, ajouter en fin", () => {
    let m = modele;
    const ids = ["A", "B", "C"].map((n) => { const c = point(m, ancreTable, n); m = c.modele; return c.id; });
    const noms = (x: Modele) => pointsVisiteDe(x).map((p) => p.nom).join("");
    expect(noms(m)).toBe("ABC");
    expect(noms(ok(deplacerPointVisite(m, ids[2]!, -1)).modele)).toBe("ACB");
    expect(noms(ok(deplacerPointVisite(m, ids[0]!, 1)).modele)).toBe("BAC");
    expect(ok(deplacerPointVisite(m, ids[0]!, -1)).modele).toBe(m);
    const sansB = ok(supprimerPointVisite(m, ids[1]!)).modele;
    expect(noms(point(sansB, ancreTable, "D").modele)).toBe("ACD");
  });

  it("liens : https seulement, le site affiché est celui qui s'ouvre", () => {
    expect(siteDuLien("https://exemple.com/a?b=1")).toBe("exemple.com");
    // Un nom qui en imite un autre s'affiche sous sa forme technique.
    expect(siteDuLien("https://ex\u0435mple.com")).toMatch(/^xn--/);
    for (const l of ["http://exemple.com", "javascript:alert(1)", "data:text/html,x", "https://exemple.com@autre.com", "https://exemple.com:8443", "https://localhost", "https://a b.com", "//exemple.com", "https://", "https://192.168.1.1", "https://[::1]", "https://0x7f.1", "https://serveur.local", `https://exemple.com/${"a".repeat(600)}`])
      expect(siteDuLien(l), l).toBeNull();
    expect(creerPointVisite(modele, ancreTable, { ...saisie("x"), lien: "javascript:alert(1)" })).toEqual({ ok: false, erreur: "lien" });
  });

  it("textes bornés et simples ; nombre de points borné", () => {
    expect(creerPointVisite(modele, ancreTable, saisie("  "))).toEqual({ ok: false, erreur: "nom" });
    expect(creerPointVisite(modele, ancreTable, saisie("deux\nlignes"))).toEqual({ ok: false, erreur: "nom" });
    for (const c of ["\u202e", "\u200b", "\u00ad", "\u2060", "\u0007"]) expect(creerPointVisite(modele, ancreTable, saisie(`pi${c}ège`)), c).toEqual({ ok: false, erreur: "nom" });
    expect(creerPointVisite(modele, ancreTable, { ...saisie("x"), texte: "a".repeat(TEXTE_POINT_MAX + 1) })).toEqual({ ok: false, erreur: "texte" });
    // Du code écrit dans un texte reste un texte.
    const c = ok(creerPointVisite(modele, ancreTable, { ...saisie("x"), texte: " <b>gras</b>\r\nsuite " }));
    expect(c.modele.annotations!.pointsVisite![c.id]!.texte).toBe("<b>gras</b>\nsuite");
    let m = modele;
    for (let i = 0; i < POINTS_VISITE_MAX; i++) m = point(m, ancreTable).modele;
    expect(creerPointVisite(m, ancreTable, saisie("x"))).toEqual({ ok: false, erreur: "nombre" });
  });

  it("voyage avec la Planche et ses différences ; une donnée altérée est refusée", () => {
    const c = point(modele, ancreTable);
    const delta = JSON.parse(JSON.stringify(differencePlanche(modele, c.modele)));
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(appliquerDeltaPlanche(modele, delta).annotations?.pointsVisite).toEqual(c.modele.annotations!.pointsVisite);
    const retrait = JSON.parse(JSON.stringify(differencePlanche(c.modele, modele)));
    expect(appliquerDeltaPlanche(c.modele, retrait).annotations?.pointsVisite).toBeUndefined();
    const p = c.modele.annotations!.pointsVisite![c.id]!;
    expect(estPointVisite(c.id, p)).toBe(true);
    for (const x of [{ lien: "http://exemple.com" }, { montrer: "oui" }, { nom: "" }, { texte: 1 }, { rang: 0.5 }, { id: "i999999" }, { extra: 1 }, { ancre: { genre: "objet", id: table } }, { ancre: { genre: "mur", id: mur.id, part: 2, hauteur: 1, cote: "gauche" } }, { ancre: { genre: "autre", id: "x" } }]) {
      const v = { ...p, ...x };
      expect(estPointVisite(c.id, v), JSON.stringify(x)).toBe(false);
      expect(estDeltaPlanche({ annotations: { pointsVisite: { [c.id]: v } } })).toBe(false);
      expect(lireModelePlanche({ ...c.modele, annotations: { ...c.modele.annotations, pointsVisite: { [c.id]: v } } })).toBeNull();
    }
  });
});

describe("Points dans la visite", () => {
  const etage = () => {
    const n = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    let m = n.modele;
    for (const [x, numero] of [[0, "1"], [5, "2"]] as const) {
      const avant = m;
      m = ajouterRectangle(m, v3(x, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
      const l = creerLocal(m, Object.keys(m.racine.faces).find((f) => !avant.racine.faces[f])!, { numero, nom: "Bureau", hauteur: 3 });
      if (!l.ok) throw Error(l.erreur);
      m = l.modele;
    }
    return m;
  };
  const poser = (m: Modele, numero: string, nom: string) => {
    const l = Object.values(m.annotations!.locaux!).find((x) => x.numero === numero)!;
    const r = creerPointVisite(m, { genre: "local", id: l.id }, { nom, texte: "", lien: "", montrer: true });
    if (!r.ok) throw Error(r.erreur);
    return r.modele;
  };

  it("chaque point retrouve sa pièce chez le client, même quand deux pièces portent le même nom", () => {
    const m = poser(poser(etage(), "1", "A"), "2", "B");
    const visite = deriverVisiteClient(m)!;
    const pieces = piecesDesPoints(visite, pointsPourClient(m));
    expect(new Set(pieces.map((p) => p.local))).toEqual(new Set([0, 1]));
    expect(piecesDesPoints(visite, [{ position: v3(2, 2, 1), local: "Absente", niveau: "Rez" }, { position: v3(2, 2, 1), local: "Bureau", niveau: "Ailleurs" }]))
      .toEqual([{ sol: 0, local: null }, { sol: null, local: null }]);
  });

  it("écrire un point laisse le dessin où l'on marche ; toute autre modification le change", () => {
    const m = etage(), avec = poser(m, "1", "A");
    expect(memeDessinAuxPoints(m, avec)).toBe(true);
    expect(memeDessinAuxPoints(avec, m)).toBe(true);
    expect(memeDessinAuxPoints(m, ajouterRectangle(m, v3(0, 9, 0), v3(1, 0, 0), v3(0, 1, 0)).modele)).toBe(false);
    const n = ajouterNiveau(avec, { nom: "R+1", altitude: 3, hauteur: 3 });
    expect(n.ok && memeDessinAuxPoints(avec, n.modele)).toBe(false);
  });

  it("l'auteur voit aussi ses points privés, avec leur pièce", () => {
    const m = etage(), l = Object.values(m.annotations!.locaux!)[0]!;
    const r = creerPointVisite(m, { genre: "local", id: l.id }, { nom: "Privé", texte: "", lien: "" });
    if (!r.ok) throw Error(r.erreur);
    expect(pointsPourClient(r.modele)).toEqual([]);
    expect(pointsAffiches(r.modele)).toMatchObject([{ local: l.id, point: { nom: "Privé", nature: "etape", local: "Bureau", niveau: "Rez" } }]);
  });
});
