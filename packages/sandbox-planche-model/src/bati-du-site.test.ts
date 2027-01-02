/** GEO-007 et GEO-034 : bâti du site masqué dans une variante, ponts à leur hauteur. Données fictives, en mer. */
import { describe, expect, it } from "vitest";
import { CONTACT_BATI_SITE, batiDuSite, chargerContexteSite, emprisesSeCoupent, masquerBatiDuSite, reafficherBatiDuSite } from "./bati-du-site.js";
import { etatAbords, modeleAvecAbords } from "./abords-presentation.js";
import { type ContexteLu, axesDuContexte, contexteSiteDe, estPont } from "./contexte-site.js";
import { type Modele, contexte, modeleVide, transformer, verrouillerOccurrences } from "./geometrie-libre.js";
import { contourCadastralLocal, examinerLimite, tracerLimite } from "./planche-c3-parcelle.js";
import { depuisDessin } from "./terrain-site.js";
import { activerVariante, apercuRetenir, creerVariante, entitesCachees, modeleDeVariante, retenirVariante, suivreVariante, supprimerVariante, variantesDuModele } from "./variantes.js";

const E = { latitude: 40, longitude: -30, nord: 0 };
const BASE = { e: 1000, n: 2000, systeme: "EPSG:2154", rotation: 0 };
const rect = (x: number, y: number, l: number, p: number): [number, number][] => [[x, y], [x + l, y], [x + l, y + p], [x, y + p]];
const geo = (pts: readonly [number, number][]) => pts.map(([x, y]) => depuisDessin(E, x, y));
const bat = (code: string, r: [number, number][], proprietes: Record<string, string> = {}) =>
  ({ code, nom: null, geometrie: { type: "Polygon", coordinates: [geo([...r, r[0]!])] }, proprietes: { building: "yes", ...proprietes } });
const voie = (code: string, pts: [number, number][], proprietes: Record<string, string> = {}) =>
  ({ code, nom: null, geometrie: { type: "LineString", coordinates: geo(pts) }, proprietes: { highway: "residential", ...proprietes } });
const lu = (objets: ContexteLu["objets"], coucheId = "c"): ContexteLu =>
  ({ coucheId, versionId: "v1", titre: "Témoin", source: "Témoin", libelle: "témoin", licence: "ODbL 1.0", attribution: "© témoin", emprise: [-30.01, 39.99, -29.99, 40.01], objets });

/** Site de 20 m par 20 m, de (0, 0) à (20, 20). */
const limite = (m: Modele) => tracerLimite(m, { parcelNumber: "Essai", crs: BASE.systeme, units: "m", vertices: rect(1000, 2000, 20, 20), officialArea: null }, BASE, "Limite")!.modele;
const BATIS = [bat("dehors", rect(40, 0, 8, 8), { height: "6" }), bat("cheval", rect(-4, 5, 8, 6), { height: "9" }), bat("dedans", rect(8, 8, 4, 4)), bat("mitoyen", rect(20, 5, 6, 6))];
const VOIES = [voie("rue", [[-50, -10], [50, -10]])];
const poser = (m: Modele, batis = BATIS) => { const r = chargerContexteSite(m, E, lu(VOIES), 300, "Contexte", lu(batis, "b")); if (!r.ok) throw new Error(r.erreur); return r; };
const depart = () => { const r = poser(limite(modeleVide())); const v = creerVariante(r.modele, "A"); if (!v.ok) throw new Error(v.erreur); return { base: r.occurrence, m: v.modele, a: v.id }; };
const masquer = (m: Modele, v: string) => { const r = masquerBatiDuSite(m, v); if (!r.ok) throw new Error(r.erreur); return r; };
const vus = (m: Modele) => { const h = entitesCachees(m); return Object.values(m.racine.occurrences).filter((o) => o.donnees?.["contexte-site"] && !h.has(o.id)); };
const aretes = (m: Modele, occurrence: string) => Object.keys(contexte(m, occurrence).aretes).length;

describe("GEO-007 · emprises", () => {
  it("une surface commune compte ; un bord ou un angle commun ne compte pas", () => {
    const site = [rect(0, 0, 20, 20)];
    for (const [r, attendu] of [[rect(-4, 5, 8, 6), true], [rect(8, 8, 4, 4), true], [rect(-5, -5, 40, 40), true], [rect(0, 0, 20, 20), true], [rect(5, -5, 4, 40), true],
      [rect(20, 5, 6, 6), false], [rect(20, 0, 20, 20), false], [rect(20, 20, 5, 5), false], [rect(40, 0, 5, 5), false], [rect(20 - CONTACT_BATI_SITE / 2, 5, 6, 6), false], [rect(19.9, 5, 6, 6), true]] as const) {
      expect([r, emprisesSeCoupent([r], site), emprisesSeCoupent(site, [r])]).toEqual([r, attendu, attendu]);
    }
  });
  it("détecte la composante d’un MultiPolygon qui coïncide avec le site, dans les deux ordres", () => {
    const site = [rect(0, 0, 20, 20)];
    const bati = [rect(-60, -40, 10, 12), site[0]!];
    expect([emprisesSeCoupent(bati, site), emprisesSeCoupent(site, bati)]).toEqual([true, true]);
  });

  it("la même parcelle garde sa surface commune avec ou sans un sommet collinéaire", () => {
    const sans = rect(1000, 2000, 2, 0.06);
    const avec: [number, number][] = [sans[0]!, sans[1]!, [1002, 2000.03], sans[2]!, sans[3]!];
    const local = (vertices: [number, number][], rotation: number) => {
      const limite = examinerLimite({ parcelNumber: "Essai", crs: BASE.systeme, units: "m", vertices, officialArea: null });
      if (!limite) throw new Error("Contour cadastral témoin refusé.");
      expect(limite.contour).toHaveLength(vertices.length);
      const anneau = contourCadastralLocal(limite.contour, { ...BASE, rotation }).map(({ x, y }) => [x, y] as const);
      return [anneau];
    };
    for (const rotation of [0, 30]) {
      const bati = local(avec, rotation);
      for (const parcelle of [local(sans, rotation), local(avec, rotation)]) {
        expect([emprisesSeCoupent(bati, parcelle), emprisesSeCoupent(parcelle, bati)]).toEqual([true, true]);
      }
    }
  });

  it("un site entouré par une cour n'est pas sous le bâtiment", () => {
    expect(emprisesSeCoupent([rect(-20, -20, 60, 60), rect(-1, -1, 22, 22)], [rect(0, 0, 20, 20)])).toBe(false);
    expect(emprisesSeCoupent([rect(-20, -20, 60, 60), rect(5, 5, 3, 3)], [rect(0, 0, 20, 20)])).toBe(true);
  });
});

describe("GEO-007 · masquer, réafficher, revenir au départ", () => {
  it("compte, masque dans la seule variante et laisse la base entière", () => {
    const { m, a, base } = depart();
    expect(batiDuSite(m, a)).toEqual({ etat: "evalue", limites: ["Essai"], batiments: 4, coupent: ["cheval", "dedans"], masques: 0 });
    const r = masquer(m, a);
    expect(r.masques).toBe(2);
    expect(batiDuSite(r.modele, a)).toMatchObject({ batiments: 4, coupent: ["cheval", "dedans"], masques: 2 });
    const [vu, ...autres] = vus(r.modele);
    expect(autres).toEqual([]);
    expect(vu!.verrouille).toBe(true);
    // Voie, bâtiment de 6 m (12 arêtes) et emprise mitoyenne (4).
    expect(aretes(r.modele, vu!.id)).toBe(1 + 12 + 4);
    // Le contexte de départ n'a pas changé d'une arête, et il revient avec la base.
    expect(r.modele.racine.occurrences[base]).toEqual(m.racine.occurrences[base]);
    const retour = activerVariante(r.modele, null);
    expect(retour.ok && vus(retour.modele).map((o) => o.id)).toEqual([base]);
    expect(aretes(r.modele, base)).toBe(1 + 12 + 12 + 4 + 4);
  });
  it("réafficher ramène exactement ce qui était là", () => {
    const { m, a, base } = depart();
    const r = reafficherBatiDuSite(masquer(m, a).modele, a);
    expect(vus(r).map((o) => o.id)).toEqual([base]);
    expect(variantesDuModele(r)).toEqual(variantesDuModele(m));
    expect(Object.keys(r.racine.occurrences)).toEqual(Object.keys(m.racine.occurrences));
  });
  it("vaut dans le modèle compté de la variante, pas dans celui de la base", () => {
    const { m, a, base } = depart();
    const r = masquer(m, a).modele;
    const de = (v: string | null) => Object.values(modeleDeVariante(r, v).racine.occurrences).filter((o) => o.donnees?.["contexte-site"]).map((o) => o.id);
    expect(de(null)).toEqual([base]);
    expect(de(a)).toHaveLength(1);
    expect(de(a)).not.toContain(base);
  });
  it("retenir la variante n'efface pas le bâti masqué ; la supprimer non plus", () => {
    const { m, a, base } = depart();
    const r = masquer(m, a).modele;
    expect(apercuRetenir(r, a)).toEqual({ ajoutees: 0, effaces: 0, batiments: 2 });
    for (const x of [retenirVariante(r, a), supprimerVariante(r, a)]) expect(x.ok && vus(x.modele).map((o) => o.id)).toEqual([base]);
  });
  it("une variante tirée de l'active garde le masquage, et le défait seule", () => {
    const { m, a } = depart();
    const b = creerVariante(masquer(m, a).modele, "B");
    if (!b.ok) throw new Error(b.erreur);
    expect(batiDuSite(b.modele, b.id).masques).toBe(2);
    expect(vus(b.modele)).toHaveLength(1);
    const defait = reafficherBatiDuSite(b.modele, b.id);
    expect([batiDuSite(defait, b.id).masques, batiDuSite(defait, a).masques]).toEqual([0, 2]);
  });
  it("la présentation montre les voisins restants, sans ceux que la variante masque, et tous dans la base", () => {
    const { m, a } = depart();
    const r = masquer(m, a).modele;
    const montres = (x: Modele) => { const v = etatAbords(x).voisins!; return [v.enVolume + v.auSol, v.aRecharger]; };
    const tous = montres(m)[0]!;
    for (const x of [r, modeleDeVariante(r, a)]) {
      expect(montres(x)).toEqual([tous - 2, 0]);
      const avec = modeleAvecAbords(x, { terrain: false, voisins: true });
      const groupe = Object.values(avec.racine.occurrences).find((o) => (o.donnees?.["site"] as { abords?: string } | undefined)?.abords === "voisins")!;
      expect(Object.keys(contexte(avec, groupe.id).occurrences)).toHaveLength(tous - 2);
    }
    expect(montres(modeleDeVariante(r, null))).toEqual([tous, 0]);
  });
  it("suit la place du contexte déplacé", () => {
    const { m, a, base } = depart();
    const M = [1, 0, 0, 30, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const deplace = verrouillerOccurrences(transformer(verrouillerOccurrences(m, [base], false).modele, [base], M).modele, [base], true).modele;
    expect(batiDuSite(deplace, a)).toMatchObject({ coupent: [] });
    expect(masquerBatiDuSite(deplace, a)).toEqual({ ok: false, erreur: "aucun" });
  });
  it("dit pourquoi rien n'est évalué", () => {
    const motif = (m: Modele) => { const r = batiDuSite(m, null); return r.etat === "non-evalue" ? r.motif : null; };
    expect(motif(limite(modeleVide()))).toBe("sans-contexte");
    const seul = chargerContexteSite(limite(modeleVide()), E, lu(VOIES), 300, "Voirie");
    expect(seul.ok && motif(seul.modele)).toBe("sans-bati");
    expect(motif(poser(modeleVide()).modele)).toBe("sans-limite");
    const { m, base } = depart();
    const o = m.racine.occurrences[base]!;
    const { traces: _t, ...ancien } = contexteSiteDe(m)!.info;
    expect(motif({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [base]: { ...o, donnees: { "contexte-site": ancien } as never } } } })).toBe("a-recharger");
    expect(masquerBatiDuSite(m, "absente")).toEqual({ ok: false, erreur: "base" });
  });
});

describe("GEO-007 · contexte rechargé", () => {
  it("depuis la base : chaque variante qui masquait recompte sur le bâti relu", () => {
    const { m, a } = depart();
    const base = activerVariante(masquer(m, a).modele, null);
    if (!base.ok) throw new Error();
    const r = poser(base.modele, [...BATIS, bat("nouveau", rect(2, 15, 3, 3))]).modele;
    expect(batiDuSite(r, a)).toMatchObject({ batiments: 5, masques: 3 });
    expect(Object.values(r.racine.occurrences).filter((o) => o.donnees?.["contexte-site"])).toHaveLength(2);
  });
  it("depuis la variante : la base garde le sien", () => {
    const { m, a, base } = depart();
    const avant = masquer(m, a).modele;
    const r = suivreVariante(avant, poser(avant, BATIS.slice(0, 2)).modele);
    expect(vus(r)).toHaveLength(1);
    expect(batiDuSite(r, a)).toMatchObject({ batiments: 2, masques: 1 });
    const retour = activerVariante(r, null);
    expect(retour.ok && vus(retour.modele).map((o) => o.id)).toEqual([base]);
  });
});

describe("GEO-034 · ponts", () => {
  const pont = voie("pont", [[0, -20], [0, 20]], { bridge: "yes" });
  const sous = (p: Record<string, string>, code = "sous") => voie(code, [[-30, 0], [30, 0]], { pont: "non", ...p });
  const hauteur = (objets: ContexteLu["objets"]) => { const r = axesDuContexte(E, objets); return r.ponts.etat === "evalue" ? r.ponts.ponts.find((p) => p.code === "pont")!.hauteur : null; };
  it("est posé à la hauteur libre relevée sur la voie franchie, qui reste au sol", () => {
    const r = axesDuContexte(E, [pont, sous({ "maxheight:physical": "4.8 m" })]);
    expect(r.ponts).toEqual({ etat: "evalue", ponts: [{ code: "pont", hauteur: { etat: "evaluee", metres: 4.8, propriete: "maxheight:physical", ecrit: "4.8 m", voie: "sous" } }], voiesMuettes: 0 });
    expect(r.segments.map(([a, b]) => [a.z, b.z])).toEqual([[4.8, 4.8], [0, 4.8], [0, 4.8], [0, 0]]);
  });
  it("sans hauteur libre : tirets à plat, non évaluée ; height, layer et maxheight ne la remplacent pas", () => {
    const r = axesDuContexte(E, [voie("pont", [[0, -20], [0, 20]], { bridge: "yes", height: "12", layer: "2" }), sous({ maxheight: "4.5" })]);
    expect(r.ponts).toMatchObject({ ponts: [{ hauteur: { etat: "non-evaluee", motif: "absente" } }] });
    const t = r.segments.slice(0, -1);
    expect(t.length).toBeGreaterThan(5);
    expect(t.every(([a, b]) => a.z === 0 && b.z === 0)).toBe(true);
    expect([t[0]![0].y, t[t.length - 1]![1].y].map((y) => Math.round(y * 100) / 100)).toEqual([-20, 20]);
    expect(t.reduce((s, [a, b]) => s + b.y - a.y, 0)).toBeLessThan(39);
  });
  it("illisible, ambiguë ou relevée dans un tunnel : non évaluée", () => {
    expect(hauteur([pont, sous({ "maxheight:physical": "14'6\"" })])).toEqual({ etat: "non-evaluee", motif: "illisible" });
    expect(hauteur([pont, sous({ "maxheight:physical": "4.8" }), voie("autre", [[-30, 5], [30, 5]], { "maxheight:physical": "5" })])).toEqual({ etat: "non-evaluee", motif: "ambigue" });
    expect(hauteur([pont, sous({ "maxheight:physical": "4.8" }), voie("pont2", [[9, -20], [9, 20]], { bridge: "yes" })])).toEqual({ etat: "non-evaluee", motif: "ambigue" });
    expect(hauteur([pont, sous({ "maxheight:physical": "4.8", tunnel: "yes" })])).toEqual({ etat: "non-evaluee", motif: "absente" });
    // La voie touche le bout du pont sans passer dessous.
    expect(hauteur([pont, voie("acces", [[0, 20], [30, 20]], { "maxheight:physical": "4.8" })])).toEqual({ etat: "non-evaluee", motif: "absente" });
  });
  it("une couche qui ne dit pas ses ponts n'en annonce pas zéro", () => {
    expect(axesDuContexte(E, VOIES).ponts).toEqual({ etat: "non-evalue" });
    expect(axesDuContexte(E, [...VOIES, sous({})]).ponts).toEqual({ etat: "evalue", ponts: [], voiesMuettes: 1 });
    expect([{ bridge: "no" }, { bridge: "viaduct" }, { pont: "oui" }, {}].map(estPont)).toEqual([false, true, true, null]);
  });
});
