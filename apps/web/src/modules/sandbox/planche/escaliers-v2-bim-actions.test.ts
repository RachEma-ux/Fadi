import { traduireTexteInterface } from "../../../lib/i18n";
import { traduireReponseEscalierPourCarte } from "./escaliers-v2-i18n";
import { describe, expect, it, vi } from "vitest";
import {
  ajouterNiveau, deplacer, exporterIfcStructure, lireIfcStructure, modeleVide, modifierSolFini, poserEscalier,
  v3, type Modele,
} from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, projeterEscalierBimNatif, type CapacitesBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function escalier(): CibleBimEscalier {
  const r1 = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 2.9, hauteur: 3 }));
  const r2 = ok(ajouterNiveau(r1.modele, { nom: "R+2", altitude: 5.9, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(r2.modele, r1.id, 0.03)).modele, r2.id, 0.03)).modele;
  const e = ok(poserEscalier(m, v3(2, 1, 0), v3(2, 5.2, 0), { depart: r1.id, arrivee: r2.id, largeur: 1, contremarches: 16, paillasse: 0.18 }));
  return { planche: "P-01", modele: e.modele, occurrence: e.modele.annotations!.escaliers![e.id]!.occurrence, revision: {}, lecture: false };
}
const serialize = (m: Modele) => JSON.stringify(m);
const generique = (c: CibleBimEscalier): CibleBimEscalier => ({
  ...c, objetV2Identifie: true, modele: { ...c.modele, annotations: { ...c.modele.annotations!, escaliers: {} } },
});
const proposer = () => ({ etat: "a-confirmer" as const, dalle: "d1", escalier: "e1", contour: [v3(0, 0, 3), v3(2, 0, 3), v3(2, 1, 3), v3(0, 1, 3)] });

describe("Objet Escalier BIM : raccord carte Planche", () => {
  it("ne met aucune action factice dans la carte d'un objet générique identifié et ne lance aucun effet", async () => {
    const c = generique(escalier());
    const cadrer = vi.fn(() => true);
    const i = vi.fn();
    const t = vi.fn(proposer);
    const s = preparerActionsBimEscalier(c, () => c, { cadrerDansVueNative: cadrer, proposerTremie: t, exporterIfcNatifProuve: i })!;
    const traduire = (texte: string) => traduireTexteInterface(texte, "en");
    expect(s.carte.titre).toBe("Objet Escalier BIM");
    expect(await traduire(s.carte.titre)).toBe("BIM stair object");
    expect(await Promise.all(s.carte.commandes.map((x) => traduire(x.libelle)))).toEqual([
      "3D model", "Plans and sections", "Quantities", "Stairwell openings", "IFC/JSON", "Checks",
    ]);
    expect(await Promise.all(s.carte.commandes.filter((b) => "motif" in b).map((b) => traduire(b.motif)))).toEqual([
      "Geometry measurements are unavailable.", "Geometry measurements are unavailable.",
      "Native stairwell opening unavailable.", "No verified export available.", "No checks available.",
    ]);
    expect(s.carte.commandes).toHaveLength(6);
    expect(s.carte.commandes.filter((b) => "action" in b).map((b) => b.id)).toEqual(["modele-3d"]);
    expect(s.carte.commandes.slice(1).every((b) => "motif" in b && !!b.motif)).toBe(true);
    expect(cadrer).not.toHaveBeenCalled();
    expect(s.executer("bim-modele-3d")).toEqual({ etat: "effectuee" });
    expect(cadrer).toHaveBeenCalledExactlyOnceWith(c.occurrence);
    expect(s.executer("bim-tremies")).toMatchObject({ etat: "refusee" });
    expect(s.executer("bim-ifc-json")).toMatchObject({ etat: "refusee" });
    expect(t).not.toHaveBeenCalled();
    expect(i).not.toHaveBeenCalled();
  });

  it("rend le plan et la coupe longitudinale de la géométrie native, sans déduire la verticale de nouvelles cotes de niveaux", () => {
    const c = escalier();
    const source = serialize(c.modele);
    const p = projeterEscalierBimNatif(c.modele, c.occurrence)!;
    expect(p.unite).toBe("m");
    expect(p.empreinte).toHaveLength(4);
    expect(p.aireEmpriseM2).toBeCloseTo(4.2, 7);
    const pts = p.coupeLongitudinale.flat();
    expect(pts.length).toBeGreaterThan(20);
    expect(Math.min(...pts.map(([s]) => s))).toBeCloseTo(0, 7);
    expect(Math.max(...pts.map(([s]) => s))).toBeCloseTo(4.2, 7);
    expect(Math.min(...pts.map(([, z]) => z))).toBeCloseTo(2.93, 7);
    expect(Math.max(...pts.map(([, z]) => z))).toBeCloseTo(2.93 + 15 * 3 / 16, 7);
    const esc = Object.values(c.modele.annotations!.escaliers!)[0]!;
    const apres = ok(modifierSolFini(c.modele, esc.arrivee, 0.5)).modele;
    expect(projeterEscalierBimNatif(apres, c.occurrence)).toEqual(p);
    const decalage = deplacer(c.modele, [c.occurrence], v3(1, 0, 0)).modele;
    expect(projeterEscalierBimNatif(decalage, c.occurrence)).toBeNull();
    const s = preparerActionsBimEscalier(c, () => c, {})!;
    expect(s.executer("bim-plans-coupes")).toEqual({ etat: "plans-coupes", donnees: p });
    expect(serialize(c.modele)).toBe(source);
  });

  it("lit quantitatifs et contrôles seulement sur la cible à jour ; aucun résultat si capacité absente", () => {
    const c = escalier();
    let courant = c;
    const q = vi.fn(() => ({ volume: { etat: "mesuree", valeur: 1, unite: "m³" } }));
    const k = vi.fn(() => ({ reglementaire: { etat: "non-evaluee" } }));
    const s = preparerActionsBimEscalier(c, () => courant, { quantifier: q, controler: k })!;
    expect(q).not.toHaveBeenCalled();
    expect(k).not.toHaveBeenCalled();
    expect(s.executer("bim-quantitatifs")).toMatchObject({ etat: "quantitatifs", donnees: { volume: { valeur: 1 } } });
    expect(s.executer("bim-controles")).toMatchObject({ etat: "controles", donnees: { reglementaire: { etat: "non-evaluee" } } });
    courant = { ...c, revision: {} };
    expect(s.executer("bim-quantitatifs")).toStrictEqual({ etat: "refusee", raison: "perimee" });
    courant = { ...c, planche: "P-02" };
    expect(s.executer("bim-quantitatifs")).toStrictEqual({ etat: "refusee", raison: "perimee" });
    expect(q).toHaveBeenCalledTimes(1);
  });

  it("trémie : sépare calcul, confirmation native et écriture ; aucun rejeu/refus ni révision changée ne perce", async () => {
    const c = escalier();
    let courant = c;
    const percer = vi.fn(() => true);
    const demander = vi.fn<NonNullable<CapacitesBimEscalier["demanderConfirmationPercement"]>>().mockResolvedValue(false);
    const s = preparerActionsBimEscalier(c, () => courant, { proposerTremie: proposer, demanderConfirmationPercement: demander, percerTremieNativement: percer })!;
    expect((await s.confirmerTremie())).toMatchObject({ etat: "refusee" });
    expect(s.executer("bim-tremies")).toMatchObject({ etat: "tremie", confirmable: true });
    expect(demander).not.toHaveBeenCalled();
    expect(percer).not.toHaveBeenCalled();
    expect(await s.confirmerTremie()).toMatchObject({ etat: "refusee", raison: "non-confirmee" });
    expect(percer).not.toHaveBeenCalled();
    demander.mockImplementationOnce(async () => { courant = { ...c, lecture: true }; return true; });
    s.executer("bim-tremies");
    expect(await s.confirmerTremie()).toMatchObject({ raison: "lecture-seule" });
    expect(percer).not.toHaveBeenCalled();
    courant = c;
    demander.mockImplementationOnce(async () => { courant = { ...c, revision: {} }; return true; });
    s.executer("bim-tremies");
    expect(await s.confirmerTremie()).toMatchObject({ raison: "perimee" });
    expect(percer).not.toHaveBeenCalled();
    courant = c;
    demander.mockResolvedValue(true);
    s.executer("bim-tremies");
    expect(await s.confirmerTremie()).toStrictEqual({ etat: "effectuee" });
    expect(await s.confirmerTremie()).toMatchObject({ etat: "refusee" });
    expect(percer).toHaveBeenCalledTimes(1);
  });

  it("export : JSON v2 et preuve IFC native distincts ; le dialogue n'est jamais lancé par construire ou ouvrir le choix", async () => {
    const c = escalier();
    const n = exporterIfcStructure(c.modele, { schema: "IFC4", georef: false, nom: "E-01", maintenant: new Date("2026-12-04"), reference: null });
    const stair = lireIfcStructure(n.contenu).objets[0]!;
    const natif = vi.fn(() => ({ ok: true as const, export: n, preuve: { classe: "IfcStair" as const, globalId: stair.globalId, triangles: stair.triangles.length / 3 } }));
    const sauver = vi.fn().mockResolvedValue(true);
    const doc = { format: "fadi-escalier/2", id: "E-01", parametres: { type: "droit", H: 3, n: 16, g: 0.28, w: 1, portee: "" }, implantation: { origine: [2, 1, 2.93], orientationDeg: 90 } };
    const j = vi.fn(() => ({ ok: true as const, contenu: JSON.stringify(doc) }));
    const relireJsonV2 = vi.fn((contenu: string) => contenu === JSON.stringify(doc));
    const s = preparerActionsBimEscalier(c, () => c, { exporterJsonV2: j, relireJsonV2, exporterIfcNatifProuve: natif, enregistrerFichierConfirme: sauver })!;
    expect(await s.exporter("ifc")).toMatchObject({ etat: "refusee" });
    expect(s.executer("bim-ifc-json")).toStrictEqual({ etat: "choix-export", formats: ["json", "ifc"] });
    expect(natif).not.toHaveBeenCalled();
    expect(sauver).not.toHaveBeenCalled();
    expect(await s.exporter("ifc")).toStrictEqual({ etat: "effectuee" });
    expect(sauver).toHaveBeenCalledExactlyOnceWith({ nom: "E-01.ifc", contenu: n.contenu });
    const g = generique(c);
    const q = preparerActionsBimEscalier(g, () => g, { exporterJsonV2: j, relireJsonV2, exporterIfcNatifProuve: natif, enregistrerFichierConfirme: sauver })!;
    expect(q.executer("bim-ifc-json")).toStrictEqual({ etat: "choix-export", formats: ["json"] });
    expect(await q.exporter("ifc")).toMatchObject({ etat: "refusee" });
    expect(await q.exporter("json")).toStrictEqual({ etat: "effectuee" });
    expect(natif).toHaveBeenCalledTimes(1);
    expect(sauver).toHaveBeenLastCalledWith({ nom: "escalier-v2.json", contenu: j().contenu });
    natif.mockReturnValueOnce({ ...natif(), export: { ...n, contenu: "ISO-10303-21; ceci n’est pas un véritable IFC" } });
    s.executer("bim-ifc-json");
    expect(await s.exporter("ifc")).toMatchObject({ etat: "refusee", raison: "echec" });
    expect(sauver).toHaveBeenCalledTimes(2);
    j.mockReturnValueOnce({ ok: true, contenu: '{"format":"fadi-escalier/2"}' });
    s.executer("bim-ifc-json");
    expect(await s.exporter("json")).toMatchObject({ etat: "refusee", raison: "echec" });
    expect(relireJsonV2).toHaveBeenCalledTimes(2);
    expect(sauver).toHaveBeenCalledTimes(2);
  });
});

it("traduit les confirmations D via le catalogue et ne change ni le nom du fichier ni une réponse de succès", async () => {
  const tr = (texte: string) => traduireTexteInterface(texte, "en");
  expect(await tr("Percer la dalle d’arrivée (d42).")).toBe("Cut the landing slab (d42).");
  expect(await tr("Télécharger escalier-v2.json uniquement sur cet appareil.")).toBe("Download escalier-v2.json to this device only.");
  expect(await tr("Modifier le droit natif sélectionné")).toBe("Edit selected native straight stair");
  expect(await tr("Hauteur de la volée posée")).toBe("Rise of the placed flight");
  const refus = { ok:false as const, erreur:"edition_native_indisponible", detail:"Confirmez la modification de l’objet." };
  expect(await traduireReponseEscalierPourCarte(refus, "fr")).toBe(refus);
  expect(await traduireReponseEscalierPourCarte(refus, "en")).toEqual({ ...refus, detail:"Confirm the change to the object." });
  const succes = { ok:true as const, resultat:{ nom:"Étage" } };
  expect(await traduireReponseEscalierPourCarte(succes, "en")).toBe(succes);
});
