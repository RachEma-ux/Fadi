import { describe, expect, it } from "vitest";
import { appliquerLot, CLASSES, CONTRAT_COMMANDES, empreinteObjet, m, modeleVide, pt, type Classe, type Commande, type ModeleAtelier, type OccurrenceQuelconque } from "@parcours/atelier-model";
import en from "../../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../../lib/i18n/traduire";
import { memeContenu, SaisieGardee } from "../../../../../lib/saisie-gardee";
import { MODIFICATIONS } from "./index";
import { reprendreDansFiche, repriseDuLot } from "./reprise";
import { Ecriture, essayer, lirePointsColles, lireSaisie, messageLisible, superposer, type Brouillon, type Champ, type Ligne, type Morceau, lignesPerdues } from "./modele";

const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, { requestId: "t", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "t", commands }).etat;
const CSV = (tete: string, l: string) => `${tete};source;edition;page\n${l};Catalogue d'essai;1;p. 1\n`;
/** Témoin synthétique : aucune valeur réelle. */
export function temoin(): ModeleAtelier {
  const carre = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
  return lot(modeleVide(), [
    { type: "niveau.creer", params: { id: "rdc", nom: "Bas", elevation: 0, ordre: 0 } },
    ...["structure", "timber", "sheetmetal", "mep", "mechanical"].map((id) => ({ type: "ontologie.activer", params: { nom: id } })),
    { type: "catalogue.importer", params: { id: "cat-s", nom: "Profilés d'essai", ontologie: "structure", csv: CSV("designation;forme;hauteur_mm;largeur_mm;epaisseur_ame_mm;epaisseur_aile_mm;masse_kg_m", "Essai 200;I;200;100;6;9;22") } },
    { type: "catalogue.importer", params: { id: "cat-b", nom: "Sections d'essai", ontologie: "timber", csv: CSV("designation;largeur_mm;hauteur_mm;essence;classe_resistance", "45x145;45;145;épicéa;C24") } },
    { type: "poteau.creer", params: { id: "po", niveauId: "rdc", nom: "PO", point: pt(0, 0), largeur: m(0.2), profondeur: m(0.2), hauteur: m(3), formeId: "rectangle" } },
    { type: "poutre.creer", params: { id: "p1", niveauId: "rdc", nom: "P-1", a: pt(0, 0), b: pt(6, 0), za: 2.8, section: { forme: "rectangle", largeur: m(0.2), hauteur: m(0.3) }, materiau: "beton" } },
    { type: "poutre.creer", params: { id: "p2", niveauId: "rdc", nom: "P-2", a: pt(0, 2), b: pt(6, 2), za: 2.8, section: { catalogueId: "cat-s", designation: "Essai 200" }, materiau: "acier" } },
    { type: "plaque.creer", params: { id: "pl", niveauId: "rdc", nom: "PL", contour: carre, epaisseur: m(0.02), z: 3, materiau: "acier" } },
    { type: "trame.creer", params: { id: "tr", niveauId: "rdc", nom: "T1", origine: pt(0, 0), angle: { value: 0, unit: "deg" }, files: [{ nom: "A", position: 0 }, { nom: "B", position: 6 }], rangs: [{ nom: "1", position: 0 }] } },
    { type: "assemblageStructurel.creer", params: { id: "as", niveauId: "rdc", nom: "A-1", type: "gousset", elements: ["p1", "po"], position: pt(0, 0), z: 2.8, platine: { largeur: m(0.2), hauteur: m(0.3), epaisseur: m(0.015) }, boulons: { rangees: 2, parRangee: 2, diametre: m(0.016), entraxe: m(0.07), longueur: m(0.06) } } },
    { type: "soudure.creer", params: { id: "so", type: "angle", a: "p1", b: "pl", gorge: m(0.005), longueur: m(0.3), position: pt(0, 0), z: 2.8 } },
    { type: "armature.creer", params: { id: "ar", niveauId: "rdc", nom: "AR", hoteId: "p1", forme: "cadre", diametre: m(0.008), points: carre, z: 0.1, nombre: 4, espacement: m(0.2) } },
    { type: "coulage.creer", params: { id: "co", niveauId: "rdc", nom: "C-1", elements: ["p1"] } },
    { type: "mur.tracer", params: { id: "mu", niveauId: "rdc", a: pt(0, 5), b: pt(5, 5), epaisseur: m(0.2), hauteur: m(3) } },
    { type: "elementBois.creer", params: { id: "eb", niveauId: "rdc", nom: "EB", a: pt(0, 4), b: pt(3, 4), za: 0, section: { catalogueId: "cat-b", designation: "45x145" } } },
    { type: "elementBois.creer", params: { id: "eb2", niveauId: "rdc", nom: "EB2", a: pt(0, 4), b: pt(0, 6), za: 0, section: { largeur: m(0.045), hauteur: m(0.1) } } },
    { type: "ossature.creer", params: { id: "os", niveauId: "rdc", nom: "OS", genre: "mur", hoteId: "mu", position: pt(0, 5), entraxe: m(0.6), sectionMontant: { largeur: m(0.045), hauteur: m(0.145) } } },
    { type: "panneauClt.creer", params: { id: "cl", niveauId: "rdc", nom: "CL", pose: "mur", a: pt(0, 7), b: pt(4, 7), hauteur: m(2.7), epaisseur: m(0.1), couches: 5 } },
    { type: "panneauClt.creer", params: { id: "cl2", niveauId: "rdc", nom: "CL2", pose: "plancher", contour: carre, epaisseur: m(0.1), couches: 5 } },
    { type: "assemblageBois.creer", params: { id: "ab", niveauId: "rdc", nom: "AB", type: "equerre", a: "eb", b: "eb2", position: pt(0, 4), z: 0, quincaillerie: [{ designation: "Équerre", nombre: 2 }], platine: { largeur: m(0.1), hauteur: m(0.1), epaisseur: m(0.002) } } },
    { type: "catalogue.importer", params: { id: "cat-t", nom: "Tubes d'essai", ontologie: "mep", csv: CSV("designation;diametre_exterieur_mm;epaisseur_mm;diametre_nominal;fluide;materiau", "DN 32;42.4;2.6;DN 32;eau;acier") } },
    { type: "specification.definir", params: { id: "sp", nom: "Eau froide", systeme: "tuyau", fluide: "eau froide", materiau: null, catalogueId: null, designations: [], note: null } },
    { type: "segmentReseau.creer", params: { id: "se", niveauId: "rdc", nom: "EF-2", repere: "R1", systeme: "tuyau", sommets: [{ x: 0, y: 12, z: 2 }, { x: 4, y: 12, z: 2 }], section: { forme: "circulaire", diametre: m(0.032), epaisseur: m(0.003) }, materiau: "cuivre", sens: "a-vers-b" } },
    { type: "segmentReseau.creer", params: { id: "se2", niveauId: "rdc", nom: "EF-3", systeme: "tuyau", sommets: [{ x: 0, y: 13, z: 2 }, { x: 4, y: 13, z: 2 }, { x: 4, y: 15, z: 2 }], section: { catalogueId: "cat-t", designation: "DN 32" } } },
    { type: "segmentReseau.creer", params: { id: "ga", niveauId: "rdc", nom: "G-1", systeme: "gaine", sommets: [{ x: 0, y: 14, z: 2 }, { x: 4, y: 14, z: 2 }], section: { forme: "rectangulaire", largeur: m(0.4), hauteur: m(0.2) }, fluide: "air" } },
    { type: "raccordReseau.creer", params: { id: "ra", niveauId: "rdc", nom: "C-1", type: "coude", systeme: "tuyau", position: pt(4.1, 12), z: 2, section: { forme: "circulaire", diametre: m(0.032), epaisseur: m(0.003) }, ports: [{ id: "1", dx: -0.1 }, { id: "2", dy: 0.1, section: { forme: "circulaire", diametre: m(0.025), epaisseur: m(0.002) } }] } },
    { type: "reseau.connecter", params: { a: "se", portA: "b", b: "ra", portB: "1" } },
    { type: "vanne.creer", params: { id: "va", niveauId: "rdc", nom: "V-1", repere: "V1", type: "arret", position: pt(8, 12), z: 2, section: { catalogueId: "cat-t", designation: "DN 32" }, longueur: m(0.12) } },
    { type: "equipementReseau.creer", params: { id: "eq", niveauId: "rdc", nom: "P1", repere: "E1", type: "pompe", categorie: "mouvement", position: pt(10, 12), z: 0, longueur: m(0.5), largeur: m(0.4), hauteur: m(0.6), ports: [{ id: "asp", dx: -0.25, dz: 0.3, sens: "entree", systeme: "tuyau", section: { forme: "circulaire", diametre: m(0.032) }, fluide: "eau" }, { id: "air", dx: 0.25, dz: 0.3, systeme: "gaine", section: { forme: "rectangulaire", largeur: m(0.2), hauteur: m(0.1) } }] } },
    { type: "supportReseau.creer", params: { id: "su", nom: "S-1", porteId: "se", type: "suspente", position: pt(2, 12), z: 2, longueur: m(0.2) } },
    { type: "terrain.creer", params: { id: "te", niveauId: "rdc", nom: "Terrain nord", points: [{ x: 0, y: 20, z: 0 }, { x: 20, y: 20, z: 0.35 }, { x: 20, y: 38, z: 1.1 }, { x: 0, y: 38, z: 0.8 }], epaisseur: m(0.5), source: "Levé d'essai" } },
    { type: "tole.creer", params: { id: "to", niveauId: "rdc", nom: "TO", position: pt(0, 9), longueur: m(0.4), largeur: m(0.25), epaisseur: m(0.002), rayonInterieur: m(0.003), plis: [{ bord: "x1", angle: { value: 90, unit: "deg" }, longueur: m(0.03) }] } },
  ]);
}
const etat = temoin();
const objets = Object.values(etat.objets).filter((o) => MODIFICATIONS[o.classe]);
const obj = (id: string) => etat.objets[id]!;
const ecrire = (o: OccurrenceQuelconque, patch: Brouillon) => {
  const mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat), b = { ...base, ...patch }, e = new Ecriture(b, base);
  mod.ecrire(e, o, etat);
  const cmds: Commande[] = [...(Object.keys(e.params).length ? [{ type: mod.commande, params: { id: o.id, params: e.params } }] : []), ...e.autres];
  return { e, cmds, base, b, apres: () => { const r = essayer(etat, o.id, cmds); if (r.refus !== null) throw new Error(r.refus); return r; } };
};
/** Tous les champs montrés, y compris ceux d'une case cochée ou d'une origine saisie. */
const champs = (o: OccurrenceQuelconque, b: Brouillon): Champ[] => MODIFICATIONS[o.classe]!.sections(b, o, etat).flatMap((s) => s.champs);

describe("modifier un objet posé (O62)", () => {
  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : rien de changé, rien d'envoyé ; chaque clé montrée existe dans le brouillon", (id) => {
    const { cmds, base } = ecrire(obj(id), {});
    expect(cmds).toEqual([]);
    for (const c of champs(obj(id), base)) expect(base[c.cle], c.cle).not.toBeUndefined();
  });

  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : chaque champ vidé est enregistré vide ou retient l'application avec son motif", (id) => {
    const o = obj(id), mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
    for (const c of champs(o, base)) {
      if ((c.genre !== "texte" && c.genre !== "nombre") || !base[c.cle]) continue;
      const r = ecrire(o, { [c.cle]: "" });
      if (r.e.erreurs[c.cle]) { expect(r.e.erreurs[c.cle], c.cle).toMatch(/\S/); continue; }
      const lu = mod.lire(r.apres().objet, etat);
      expect(lu[c.cle], `${c.cle} ne doit recevoir aucune valeur inventée`).toBe("");
    }
  });

  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : un nombre changé est relu tel quel, les autres paramètres ne bougent pas", (id) => {
    const o = obj(id), mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
    for (const c of champs(o, base)) {
      if (c.genre !== "nombre" || !base[c.cle]) continue;
      const v = String(Number(String(base[c.cle]).replace(",", ".")) + 1);
      const r = ecrire(o, { [c.cle]: v });
      if (Object.keys(r.e.erreurs).length) continue; // hors des bornes de la classe : le motif est montré
      const lu = mod.lire(r.apres().objet, etat);
      for (const k of Object.keys(base)) if (k === c.cle) expect(lu[k], k).toBe(v.replace(".", ",")); else if (!k.startsWith(`${c.cle.split(".")[0]}.`)) expect(lu[k], k).toEqual(base[k]);
    }
  });

  it("une valeur exacte non touchée n'est jamais arrondie par l'écran", () => {
    const e2 = lot(etat, [{ type: "poutre.modifier", params: { id: "p1", params: { section: { forme: "rectangle", largeur: m(0.123456789), hauteur: m(0.3) } } } }]);
    const o = e2.objets["p1"]!, mod = MODIFICATIONS.poutre!, base = mod.lire(o, e2), e = new Ecriture({ ...base, "section.hauteur": "360" }, base);
    mod.ecrire(e, o, e2);
    expect(e.params["section"]).toEqual({ forme: "rectangle", largeur: m(0.123456789), hauteur: m(0.36) });
  });

  it("section de catalogue : sa masse et sa source partent avec les dimensions saisies, et c'est dit avant", () => {
    const o = obj("p2"), r = ecrire(o, { "section.origine": "saisie", "section.designation": "" });
    const p = r.apres().objet as typeof o & { params: { section: { profil: unknown; masseLineique: unknown } } };
    expect([p.params.section.profil, p.params.section.masseLineique]).toEqual([null, null]);
    expect(MODIFICATIONS.poutre!.avertissements!((...d) => r.e.change(...d), o, etat, r.b).map((a) => a.titre)).toContain("La section quitte son catalogue");
    expect(ecrire(o, { "section.origine": "cat-s", "section.designation": "" }).e.erreurs["section.designation"]).toBeTruthy();
  });

  it("avertissement : seulement si la saisie touche les objets liés, qui sont nommés", () => {
    const av = (patch: Brouillon) => { const r = ecrire(obj("p1"), patch); return MODIFICATIONS.poutre!.avertissements!((...d) => r.e.change(...d), obj("p1"), etat, r.b); };
    expect(av({ nom: "P-9" })).toEqual([]);
    expect(av({ "section.hauteur": "360" })[0]!.liens.map((l) => l.objetId).sort()).toEqual(["ar", "as", "co", "so"]);
  });

  it("tôle : deux plis sur le même bord, angle nul ou facteur K sans source sont refusés avec leur motif", () => {
    const plis = MODIFICATIONS.tole!.lire(obj("to"), etat)["plis"] as readonly Ligne[];
    const r = ecrire(obj("to"), { plis: [...plis, { _id: "n1", bord: "x1", angle: "0", longueur: "", rayon: "" }], "pliage.origine": "k", "pliage.k": "0,4" });
    expect(Object.keys(r.e.erreurs).sort()).toEqual(["pliage.source", "plis.n1.angle", "plis.n1.bord", "plis.n1.longueur"]);
    const ok = ecrire(obj("to"), { plis: [], "pliage.origine": "" }).apres().objet as { params: { plis: unknown[] } };
    expect(ok.params.plis).toEqual([]);
  });

  it("coulage : un élément pris à un autre coulage le quitte", () => {
    const e2 = lot(etat, [{ type: "coulage.creer", params: { id: "co2", niveauId: "rdc", nom: "C-2", elements: [] } }]);
    const o = e2.objets["co2"]!, mod = MODIFICATIONS.coulage!, base = mod.lire(o, e2), e = new Ecriture({ ...base, elements: ["p1"] }, base);
    mod.ecrire(e, o, e2);
    const r = essayer(e2, "co2", e.autres);
    expect((r.etat!.objets["co"] as { params: { elements: string[] } }).params.elements).toEqual([]);
  });

  it("un objet changé ailleurs pendant la saisie : rien d'écrasé, le conflit est nommé, les autres champs suivent", () => {
    const base: Brouillon = { nom: "A", h: "300", l: "200" };
    expect(superposer({ ...base, h: "360" }, base, { nom: "A", h: "400", l: "250" })).toEqual({ affiche: { nom: "A", h: "360", l: "250" }, ailleurs: ["h", "l"], conflits: ["h"] });
    expect(superposer({ ...base, h: "360" }, base, { ...base, h: "360" }).conflits).toEqual([]);
  });

  it("lot en conflit repris dans la fiche : mes champs reviennent, ceux de l'autre membre restent", () => {
    const o = obj("p1"), r = ecrire(o, { "section.hauteur": "360" });
    const lot1 = { lus: { p1: empreinteObjet(etat, "p1") }, enveloppe: { requestId: "x", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "x", commands: r.cmds } };
    const autre = lot(etat, [{ type: "poutre.modifier", params: { id: "p1", params: { section: { forme: "rectangle", largeur: m(0.25), hauteur: m(0.4) } } } }]);
    const reprise = repriseDuLot(autre, lot1)!;
    const vue = superposer(reprise.saisie, reprise.base, MODIFICATIONS.poutre!.lire(autre.objets["p1"]!, autre));
    expect([vue.affiche["section.hauteur"], vue.affiche["section.largeur"], vue.conflits]).toEqual(["360", "250", ["section.hauteur"]]);
    expect(repriseDuLot(autre, { ...lot1, lus: undefined })).toBeNull();
    expect(reprendreDansFiche("essai", autre, lot1)).toBe("p1");
    expect(reprendreDansFiche("essai", autre, lot1), "une saisie qui attend n'est pas remplacée").toBeNull();
  });

  it("liste changée des deux côtés : seules les lignes de l'autre membre comptent comme perdues", () => {
    const [p, q, r, ajout] = [1, 2, 3, 4].map((x) => ({ cle: String(x), x: String(x) }));
    expect(lignesPerdues([p, { ...q, x: "9" }, r], [p, q, r], [p, q, { ...r, x: "7" }, ajout])).toBe(2);
    expect(lignesPerdues([p, q], [p, q, r], [p, q])).toBe(0);
  });

  it("la saisie gardée reconnaît le modèle qu'elle vient d'écrire et suit ensuite une annulation", async () => {
    const o = obj("p1"), mod = MODIFICATIONS.poutre!, r = ecrire(o, { "section.hauteur": "0,36 m" }), attendu = mod.lire(r.apres().objet, etat);
    const s = new SaisieGardee<Brouillon>(r.base, memeContenu);
    s.taper(r.b);
    await s.soumettre(attendu, async () => attendu);
    expect([s.etat().saisie["section.hauteur"], s.propre()]).toEqual(["360", true]);
    s.recevoir(attendu); s.recevoir(r.base);
    expect([s.etat().saisie["section.hauteur"], s.etat().autre]).toEqual(["300", null]);
  });

  it("réseau de catalogue : renommer garde la source et le diamètre nominal ; des dimensions saisies les retirent", () => {
    const profil = (o: OccurrenceQuelconque) => (o.params as { profil: { designation: string; diametreNominal: string } | null }).profil;
    for (const id of ["se2", "va"]) {
      expect(profil(ecrire(obj(id), { nom: "Autre" }).apres().objet), id).toEqual(profil(obj(id)));
      expect(profil(obj(id))!.diametreNominal).toBe("DN 32");
      const r = ecrire(obj(id), { "section.origine": "circulaire", "section.designation": "" });
      expect(profil(r.apres().objet)).toBeNull();
      expect((r.apres().objet.params as { section: unknown }).section).toEqual((obj(id).params as { section: unknown }).section);
      expect(MODIFICATIONS[obj(id).classe]!.avertissements!((...d) => r.e.change(...d), obj(id), etat, r.b).map((a) => a.titre)).toContain("La section quitte son catalogue");
    }
  });

  it("réseau : un fluide vidé reste non évalué, ou prend la valeur déclarée par la spécification choisie", () => {
    const fluide = (id: string, patch: Brouillon) => (ecrire(obj(id), patch).apres().objet.params as { fluide: string | null }).fluide;
    expect(fluide("ga", { fluide: "" })).toBeNull();
    expect(fluide("se2", { fluide: "" })).toBeNull();
    expect(fluide("se", { specificationId: "sp" })).toBe("eau froide");
  });

  it("réseau : raccordements nommés, tuyau rectangulaire, épaisseur, port en double ou manquant refusés avec leur motif", () => {
    const av = (patch: Brouillon) => { const r = ecrire(obj("se"), patch); return MODIFICATIONS["segment-reseau"]!.avertissements!((...d) => r.e.change(...d), obj("se"), etat, r.b); };
    expect(av({ nom: "EF" })).toEqual([]);
    expect(av({ "section.diametre": "40" }).map((a) => a.liens.map((l) => l.objetId))).toEqual([["ra"], ["su"]]);
    expect(Object.keys(ecrire(obj("ga"), { systeme: "tuyau" }).e.erreurs)).toEqual(["section.origine"]);
    expect(Object.keys(ecrire(obj("se"), { "section.epaisseur": "16" }).e.erreurs)).toEqual(["section.epaisseur"]);
    expect(Object.keys(ecrire(obj("ra"), { type: "te" }).e.erreurs)).toEqual(["ports"]);
    expect(Object.keys(ecrire(obj("ra"), { type: "manchon" }).e.erreurs)).toEqual([]);
    const ports = MODIFICATIONS["equipement-reseau"]!.lire(obj("eq"), etat)["ports"] as readonly Ligne[];
    expect(Object.keys(ecrire(obj("eq"), { ports: [...ports, { ...ports[0]!, _id: "n1", systeme: "", forme: "" }] }).e.erreurs).sort()).toEqual(["ports.n1.forme", "ports.n1.id", "ports.n1.systeme"]);
    expect(Object.keys(ecrire(obj("su"), { longueur: "" }).e.erreurs)).toEqual(["longueur"]);
    expect(ecrire(obj("su"), { type: "collier", longueur: "" }).apres().objet.params).toMatchObject({ longueur: null });
  });

  it("raccord : ses ports suivent son système", () => {
    const p = ecrire(obj("ra"), { systeme: "conduit" }).apres().objet.params as { ports: { systeme: string }[] };
    expect(p.ports.map((x) => x.systeme)).toEqual(["conduit", "conduit"]);
  });

  it("terrain : points collés lus d'un bloc ou refusés à la ligne fautive, deux points au même endroit refusés", () => {
    expect(lirePointsColles("1,5 ; 2 ; 3\n\n4\t5\t6,25\n7 8 9")).toEqual({ points: [{ x: "1,5", y: "2", z: "3" }, { x: "4", y: "5", z: "6,25" }, { x: "7", y: "8", z: "9" }] });
    expect(lirePointsColles("1 ; 2 ; 3\n4 ; 5")).toEqual({ ligne: 2 });
    const pts = MODIFICATIONS.terrain!.lire(obj("te"), etat)["points"] as readonly Ligne[];
    expect(Object.keys(ecrire(obj("te"), { points: [...pts, { _id: "n1", x: "0", y: "20", z: "5" }] }).e.erreurs)).toEqual(["points"]);
    const apres = ecrire(obj("te"), { points: [...pts, { _id: "n1", x: "10", y: "29", z: "0,62" }] }).apres();
    expect(MODIFICATIONS.terrain!.resultats!(apres.objet, etat).map((r) => r.valeur)).toEqual(["4", "0,62 m"]);
  });

  it("nombres : unité acceptée dans un champ en millimètres, texte refusé", () => {
    expect([lireSaisie("360", 1000, true), lireSaisie("0,36 m", 1000, true), lireSaisie("36 cm", 1000, true), lireSaisie("abc", 1000, true)]).toEqual([0.36, 0.36, 0.36, null]);
  });
  it("un message de refus ne montre aucun identifiant technique", () => {
    expect(messageLisible(etat, "commands[0].elements : po (poteau) : matériau béton non déclaré")).toBe("« PO » (poteau) : matériau béton non déclaré");
  });
});

describe("modifier un objet posé : anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  /** Une phrase d'interface restée en français : ni traduite, ni identique dans les deux langues au dictionnaire. */
  const connu = (cle: string) => (en as Record<string, string>)[cle] !== undefined;
  const manque = (texte: string) => /[A-Za-zÀ-ÿ]{3}/.test(texte) && t.traduire(texte) === texte && !connu(texte) && !connu(texte.replace(/\d+/, "{0}"));
  const interfaceDe = (m: Morceau) => (typeof m === "string" ? [m] : []);
  it("chaque titre, champ, résumé, motif, avertissement et résultat a sa traduction", () => {
    const textes = new Set<string>();
    for (const o of objets) {
      const mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
      textes.add(CLASSES[o.classe as Classe].libelle);
      const vide: Brouillon = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof v === "string" && !k.endsWith("origine") && !["type", "forme", "role", "materiau", "a", "b", "hoteId", "section.forme"].includes(k) ? "" : v]));
      const saisi: Brouillon = Object.fromEntries(Object.entries({ ...vide, ...(o.classe === "ossature" ? { "lisse.propre": true } : {}) }).map(([k, v]) => [k, k.endsWith("origine") ? (o.classe === "tole" ? "k" : "saisie") : v]));
      const lignes: Brouillon = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Array.isArray(v) && typeof v[0] === "object" ? [] : v]));
      for (const b of [base, vide, saisi, lignes]) {
        const e = new Ecriture(b, base);
        mod.ecrire(e, o, etat);
        for (const x of Object.values(e.erreurs)) textes.add(x);
        for (const a of mod.avertissements?.(() => true, o, etat, b) ?? []) { textes.add(a.titre); textes.add(a.texte); }
        for (const s of mod.sections(b, o, etat)) {
          textes.add(s.titre);
          for (const x of s.resume.flatMap(interfaceDe)) textes.add(x);
          const suite = (c: Champ): void => {
            textes.add(c.libelle);
            if (c.aide) textes.add(c.aide);
            if (c.genre === "choix") for (const x of c.options) if (!x.donnee) textes.add(x.libelle);
            if (c.genre === "liste") { textes.add(c.ajouter); textes.add(`${c.ligne} 1`); c.colonnes.forEach(suite); }
            if (c.genre === "objets") textes.add(c.ajouter);
          };
          s.champs.forEach(suite);
        }
      }
      for (const r of mod.resultats?.(o, etat) ?? []) { textes.add(r.libelle); if (!r.donnee) textes.add(r.valeur); }
    }
    expect([...textes].filter(manque)).toEqual([]);
  });
});
