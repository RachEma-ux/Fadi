/** Famille F04, lot 0 — volume composé (booléen qui garde ses sources) avec le vrai moteur manifold-3d (Node, WASM). */
import { describe, expect, it } from "vitest";
import {
  aretesDernierResultat,
  cheminVolumeOuvert,
  machineParId,
  sourcesAffichees,
  ajouterRectangle,
  appliquerDeltaPlanche,
  composerVolume,
  deplacer,
  eclater,
  modifierDefinition,
  originesLibres,
  originesObjet,
  differencePlanche,
  ErreurVolume,
  estSolide,
  fermerVolume,
  finaliserVolume,
  grouper,
  lireModelePlanche,
  modeleVide,
  MOTIF_RETOUCHE_VOLUME,
  ouvrirVolume,
  pousserTirer,
  recalculerVolume,
  preparerEditionSourceVolume,
  preparerRecalculVolume,
  facesRecalculVolume,
  maillagesPlanche,
  volumeDuMaillage,
  IDENTITE,
  volume,
  volumeDe,
  verrouillerOccurrences,
  type Modele,
} from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";

const v3 = (x: number, y: number, z: number) => ({ x, y, z });
/** Boîte 2 × 2 × 1,5 dont le coin est en (dx ; 0 ; 0), groupée seule. */
function boite(m: Modele, dx: number) {
  const r = ajouterRectangle(m, v3(dx, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const face = Object.values(r.racine.faces).find((f) => f.exterieur.every((s) => r.racine.sommets[s]!.position.x >= dx - 1e-9 && r.racine.sommets[s]!.position.x <= dx + 2 + 1e-9))!;
  const b = pousserTirer(r, face.id, 1.5).modele;
  const dedans = (s: string) => b.racine.sommets[s]!.position.x >= dx - 1e-9 && b.racine.sommets[s]!.position.x <= dx + 2 + 1e-9;
  const faces = Object.values(b.racine.faces).filter((f) => f.exterieur.every(dedans)).map((f) => f.id);
  const aretes = Object.values(b.racine.aretes).filter((a) => dedans(a.a) && dedans(a.b)).map((a) => a.id);
  return grouper(b, [...faces, ...aretes], { nom: `Boîte ${dx}` });
}

/** Deux boîtes chevauchées de 1 m ; `a` (outil) retiré de `b` (existant) : 6 − 3 = 3 m³. */
async function soustraction() {
  const moteur = await chargerBooleens();
  const a = boite(modeleVide(), 0);
  const b = boite(a.modele, 1);
  const r = composerVolume(b.modele, moteur, "soustraction", a.occurrence, b.occurrence);
  return { moteur, r, a: a.occurrence, b: b.occurrence };
}

describe("F04 lot 0 — volume composé", () => {
  it("composer : même résultat que l'outil Soustraction, sources gardées, base = solide existant, un seul objet posé", async () => {
    const { r, a, b } = await soustraction();
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([r.occurrence]);
    expect(estSolide(r.modele, r.occurrence)).toBe(true);
    expect(volume(r.modele, r.occurrence)).toBeCloseTo(3, 9);
    const v = volumeDe(r.modele, r.occurrence)!.volume;
    expect(v.ouvert).toBe(false);
    expect(v.sources.map((s) => [s.operation, s.active])).toEqual([["union", true], ["soustraction", true]]);
    // Les deux définitions sources sont gardées, bien que plus posées nulle part.
    for (const s of v.sources) expect(r.modele.definitions[s.definition]).toBeDefined();
    expect(r.modele.racine.occurrences[a]).toBeUndefined();
    expect(r.modele.racine.occurrences[b]).toBeUndefined();
  });

  it("l'origine d'une source (terrain, fichier IFC) suit le résultat, finalisé, éclaté, relu et transmis", async () => {
    const moteur = await chargerBooleens();
    const a = boite(modeleVide(), 0), b = boite(a.modele, 1);
    const m = modifierDefinition(b.modele, a.definition, { donnees: { ifc: { classe: "IfcGeographicElement" } } } as never).modele;
    const r = composerVolume(m, moteur, "union", a.occurrence, b.occurrence);
    const f = finaliserVolume(r.modele, r.occurrence), o = f.racine.occurrences[r.occurrence]!;
    const attendue = [{ classes: ["IfcGeographicElement"] }];
    expect(originesObjet(o, f.definitions[o.definition], new Set())).toEqual(attendue);
    const e = eclater(f, r.occurrence).modele;
    expect(originesLibres(e, null)).toEqual(attendue);
    expect(originesLibres(appliquerDeltaPlanche(f, differencePlanche(f, e)!), null)).toEqual(attendue);
    expect(originesLibres(lireModelePlanche(JSON.parse(JSON.stringify(e)))!, null)).toEqual(attendue);
  });

  it("ouvrir, déplacer le volume retiré, fermer : le résultat est recalculé (le trou a bougé)", async () => {
    const { moteur, r } = await soustraction();
    const o = ouvrirVolume(r.modele, r.occurrence);
    const v = volumeDe(o, r.occurrence)!.volume;
    expect(v.ouvert).toBe(true);
    const retire = v.sources[1]!.id;
    // Volume retiré poussé de 0,5 m vers −x : il ne recoupe plus que 0,5 m de la base → 6 − 1,5 = 4,5 m³.
    const d = deplacer(o, [retire], v3(-0.5, 0, 0), { dans: r.occurrence }).modele;
    const f = fermerVolume(d, moteur, r.occurrence);
    expect(f.ok).toBe(true);
    expect(volume(f.modele, r.occurrence)).toBeCloseTo(4.5, 9);
    const apres = volumeDe(f.modele, r.occurrence)!.volume;
    expect(apres.ouvert).toBe(false);
    expect(apres.resultat).toBeUndefined();
    expect(Object.keys(f.modele.definitions)).not.toContain(v.resultat);
  });

  it("désactiver une opération (liste) : le résultat redevient la base seule ; la réactiver la rétablit", async () => {
    const { moteur, r } = await soustraction();
    const v = volumeDe(r.modele, r.occurrence)!.volume;
    const off = recalculerVolume(r.modele, moteur, r.occurrence, v.sources.map((s, i) => (i === 1 ? { ...s, active: false } : s)));
    expect(off.ok).toBe(true);
    expect(volume(off.modele, r.occurrence)).toBeCloseTo(6, 9);
    const on = recalculerVolume(off.modele, moteur, r.occurrence, v.sources);
    expect(volume(on.modele, r.occurrence)).toBeCloseTo(3, 9);
  });

  it("recalcul qui échoue (volumes disjoints en intersection) : dernier résultat gardé, motif noté, rien d'autre ne change", async () => {
    const { moteur, r } = await soustraction();
    const d = volumeDe(r.modele, r.occurrence)!;
    const sources = d.volume.sources.map((s, i) => (i === 1 ? { ...s, operation: "intersection" as const, transformation: [1, 0, 0, 50, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } : s));
    const k = recalculerVolume(r.modele, moteur, r.occurrence, sources);
    expect(k.ok).toBe(false);
    expect(k.motif).toMatch(/vide/);
    expect(volume(k.modele, r.occurrence)).toBeCloseTo(3, 9);
    expect(volumeDe(k.modele, r.occurrence)!.volume.motif).toBe(k.motif);
  });

  it("retouche directe du résultat refusée (décision de Roch) ; une fois ouvert, les sources se modifient", async () => {
    const { r } = await soustraction();
    const faceResultat = Object.keys(volumeDe(r.modele, r.occurrence)!.definition.contenu.faces)[0]!;
    expect(() => pousserTirer(r.modele, faceResultat, 0.2, { dans: r.occurrence })).toThrow(MOTIF_RETOUCHE_VOLUME);
    const o = ouvrirVolume(r.modele, r.occurrence);
    expect(() => deplacer(o, [volumeDe(o, r.occurrence)!.volume.sources[0]!.id], v3(0, 0, 1), { dans: r.occurrence })).not.toThrow();
  });

  it("les sources survivent aux opérations ordinaires du modèle (purge des définitions non posées)", async () => {
    const { r } = await soustraction();
    const m = ajouterRectangle(r.modele, v3(10, 10, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    for (const s of volumeDe(m, r.occurrence)!.volume.sources) expect(m.definitions[s.definition]).toBeDefined();
  });

  it("finaliser : groupe ordinaire du même volume, sources retirées du modèle", async () => {
    const { r } = await soustraction();
    const sources = volumeDe(r.modele, r.occurrence)!.volume.sources.map((s) => s.definition);
    const f = finaliserVolume(r.modele, r.occurrence);
    expect(volumeDe(f, r.occurrence)).toBeNull();
    expect(volume(f, r.occurrence)).toBeCloseTo(3, 9);
    for (const s of sources) expect(f.definitions[s]).toBeUndefined();
    expect(() => pousserTirer(f, Object.keys(f.definitions[f.racine.occurrences[r.occurrence]!.definition]!.contenu.faces)[0]!, 0.1, { dans: r.occurrence })).not.toThrow();
  });

  it("imbrication : un volume composé est la source d'un autre ; un volume qui se contient est refusé à la lecture", async () => {
    const { moteur, r } = await soustraction();
    const c = boite(r.modele, 5);
    const n = composerVolume(c.modele, moteur, "union", r.occurrence, c.occurrence);
    expect(volume(n.modele, n.occurrence)).toBeCloseTo(3 + 6, 9);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(n.modele)))).not.toBeNull();
    const d = volumeDe(n.modele, n.occurrence)!.definition;
    const boucle = JSON.parse(JSON.stringify(n.modele)) as Modele;
    (boucle.definitions[d.id]!.volumeCompose!.sources[0] as { definition: string }).definition = d.id;
    expect(lireModelePlanche(boucle)).toBeNull();
  });

  it("enregistrement et dessin à plusieurs : relu à l'identique, transmis par delta ; forme reçue jugée", async () => {
    const { r } = await soustraction();
    const lu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
    expect(lu).not.toBeNull();
    expect(volumeDe(lu!, r.occurrence)!.volume.sources).toHaveLength(2);
    const delta = differencePlanche(modeleVide(), r.modele)!;
    expect(JSON.stringify(appliquerDeltaPlanche(modeleVide(), delta))).toBe(JSON.stringify(r.modele));
    const mal = JSON.parse(JSON.stringify(r.modele)) as Modele;
    (mal.definitions[volumeDe(r.modele, r.occurrence)!.definition.id]!.volumeCompose!.sources[0] as { operation: string }).operation = "fusion";
    expect(lireModelePlanche(mal)).toBeNull();
  });

  /** Seconde occurrence du même volume (copie posée à 10 m), comme le fait l'outil Copier : définition partagée. */
  const copie = (m: Modele, occ: string, id: string): Modele => ({
    ...m,
    racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...m.racine.occurrences[occ]!, id, transformation: [1, 0, 0, 10, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } } },
  });
  const idsOccurrences = (m: Modele): string[] => [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].flatMap((c) => Object.keys(c.occurrences));

  it("relecture Codex : ouvrir ou finaliser une copie ne touche pas l'autre (volume rendu privé, sources comprises)", async () => {
    const { moteur, r } = await soustraction();
    const m = copie(r.modele, r.occurrence, "o9000");
    const o = ouvrirVolume(m, r.occurrence);
    expect(volumeDe(o, "o9000")!.volume.ouvert).toBe(false);
    expect(volume(o, "o9000")).toBeCloseTo(3, 9);
    expect(volumeDe(o, r.occurrence)!.definition.id).not.toBe(volumeDe(o, "o9000")!.definition.id);
    const autres = new Set(volumeDe(o, "o9000")!.volume.sources.map((s) => s.definition));
    for (const s of volumeDe(o, r.occurrence)!.volume.sources) expect(autres.has(s.definition)).toBe(false);
    const d = deplacer(o, [volumeDe(o, r.occurrence)!.volume.sources[1]!.id], v3(-0.5, 0, 0), { dans: r.occurrence }).modele;
    const f = fermerVolume(d, moteur, r.occurrence);
    expect(volume(f.modele, r.occurrence)).toBeCloseTo(4.5, 9);
    expect(volume(f.modele, "o9000")).toBeCloseTo(3, 9);
    const fin = finaliserVolume(m, "o9000");
    expect(volumeDe(fin, r.occurrence)).not.toBeNull();
    expect(volumeDe(fin, "o9000")).toBeNull();
    const off = recalculerVolume(m, moteur, "o9000", volumeDe(m, "o9000")!.volume.sources.map((s, i) => (i === 1 ? { ...s, active: false } : s)));
    expect(volume(off.modele, "o9000")).toBeCloseTo(6, 9);
    expect(volume(off.modele, r.occurrence)).toBeCloseTo(3, 9);
  });

  it("relecture Codex : une copie imbriquée reçoit des identifiants neufs ; ouvrir les deux ne duplique aucun identifiant", async () => {
    const { moteur, r } = await soustraction();
    const m = copie(r.modele, r.occurrence, "o9000");
    const c = boite(m, 20);
    const n = composerVolume(c.modele, moteur, "union", "o9000", c.occurrence);
    const interne = volumeDe(n.modele, n.occurrence)!.volume.sources[0]!;
    const imbrique = n.modele.definitions[interne.definition]!.volumeCompose!;
    const original = volumeDe(n.modele, r.occurrence)!.volume;
    expect(imbrique.sources.map((s) => s.id)).not.toEqual(original.sources.map((s) => s.id));
    const o1 = ouvrirVolume(n.modele, r.occurrence);
    const o2 = ouvrirVolume(o1, n.occurrence);
    const o3 = ouvrirVolume({ ...o2 }, Object.keys(o2.definitions[volumeDe(o2, n.occurrence)!.definition.id]!.contenu.occurrences)[0]!);
    const ids = idsOccurrences(o3);
    expect(new Set(ids).size).toBe(ids.length);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(o3)))).not.toBeNull();
  });

  it("refus motivés : même objet, objet non solide", async () => {
    const moteur = await chargerBooleens();
    const a = boite(modeleVide(), 0);
    expect(() => composerVolume(a.modele, moteur, "union", a.occurrence, a.occurrence)).toThrow(ErreurVolume);
    const plat = grouper(ajouterRectangle(a.modele, v3(5, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele, [], { nom: "vide" });
    expect(() => composerVolume(plat.modele, moteur, "union", a.occurrence, plat.occurrence)).toThrow(/pas un solide/);
  });
});

describe("F04 lot 1 — volumes modifiables (case dans la vue, ouverture, sortie)", () => {
  const clic = (x: number) => ({ genre: "clic" as const, rayon: { origine: v3(x, 1, 10), direction: v3(0, 0, -1) }, tolerance: 0.01 });
  async function deuxBoites() {
    const moteur = await chargerBooleens();
    const a = boite(modeleVide(), 0);
    const b = boite(a.modele, 1);
    return { moteur, m: b.modele };
  }
  const ctx = (m: Modele, moteur: Awaited<ReturnType<typeof chargerBooleens>>, volumesModifiables: boolean) => ({ modele: m, selection: [], separateurDecimal: "," as const, booleens: moteur, ...(volumesModifiables ? { volumesModifiables } : {}) });

  it("case cochée : la Soustraction pose un volume composé (sources gardées) ; la consigne le dit", async () => {
    const { moteur, m } = await deuxBoites();
    const machine = machineParId("soustraction")!;
    const c = ctx(m, moteur, true);
    expect(machine.vue(machine.initial(), c).consigne).toBe("Sélectionnez le premier solide. Les volumes resteront modifiables.");
    const t1 = machine.traiter(machine.initial(), clic(0.5), c);
    expect(machine.vue(t1.etat, c).consigne).toBe("Sélectionnez le deuxième solide. Les volumes resteront modifiables.");
    const t2 = machine.traiter(t1.etat, clic(2.5), c);
    const occ = t2.selection![0]!;
    expect(Object.keys(t2.modele!.racine.occurrences)).toEqual([occ]);
    expect(volume(t2.modele!, occ)).toBeCloseTo(3, 9);
    expect(sourcesAffichees(t2.modele!, occ).map((s) => s.role)).toEqual(["base", "soustraction"]);
    expect(sourcesAffichees(t2.modele!, occ).map((s) => s.nom)).toEqual(["Boîte 1", "Boîte 0"]);
  });

  it("case décochée (par défaut) : la Soustraction agit comme avant, rien ne change", async () => {
    const { moteur, m } = await deuxBoites();
    const machine = machineParId("soustraction")!;
    const c = ctx(m, moteur, false);
    expect(machine.vue(machine.initial(), c).consigne).toBe("Sélectionnez le premier solide.");
    const t2 = machine.traiter(machine.traiter(machine.initial(), clic(0.5), c).etat, clic(2.5), c);
    const occ = t2.selection![0]!;
    expect(volume(t2.modele!, occ)).toBeCloseTo(3, 9);
    expect(volumeDe(t2.modele!, occ)).toBeNull();
  });

  it("Union et Intersection offrent la case ; Découpe et Scission l'ignorent", async () => {
    const { moteur, m } = await deuxBoites();
    for (const [id, attendu] of [["union", 9], ["intersection", 3]] as const) {
      const machine = machineParId(id)!;
      const c = ctx(m, moteur, true);
      const t2 = machine.traiter(machine.traiter(machine.initial(), clic(0.5), c).etat, clic(2.5), c);
      expect(volume(t2.modele!, t2.selection![0]!)).toBeCloseTo(attendu, 9);
      expect(volumeDe(t2.modele!, t2.selection![0]!)).not.toBeNull();
    }
    const decoupe = machineParId("ajuster")!;
    expect(decoupe.vue(decoupe.initial(), ctx(m, moteur, true)).consigne).toBe("Sélectionnez le premier solide.");
  });

  it("Pousser/Tirer sur une face du résultat (volume fermé) : refus motivé, le volume est choisi pour Ouvrir ou Finaliser", async () => {
    const { r } = await soustraction();
    const machine = machineParId("pousser-tirer")!;
    const c = { modele: r.modele, selection: [], separateurDecimal: "," as const };
    const t1 = machine.traiter(machine.initial(), { genre: "clic", rayon: { origine: v3(2.5, 1, 10), direction: v3(0, 0, -1) }, tolerance: 0.01 }, c);
    expect(machine.vue(t1.etat, c).erreur).toBe(MOTIF_RETOUCHE_VOLUME);
    expect(t1.selection).toEqual([r.occurrence]);
    expect(t1.modele).toBeUndefined();
  });

  it("relecture Codex : un volume verrouillé n'offre aucun recours ; Ouvrir et Finaliser respectent le verrou", async () => {
    const { r } = await soustraction();
    const m = verrouillerOccurrences(r.modele, [r.occurrence], true).modele;
    expect(() => ouvrirVolume(m, r.occurrence)).toThrow(ErreurVolume);
    expect(() => ouvrirVolume(m, r.occurrence)).toThrow("Cet objet est verrouillé.");
    expect(() => finaliserVolume(m, r.occurrence)).toThrow("Cet objet est verrouillé.");
    const machine = machineParId("pousser-tirer")!;
    const c = { modele: m, selection: [], separateurDecimal: "," as const };
    const t1 = machine.traiter(machine.initial(), { genre: "clic", rayon: { origine: v3(2.5, 1, 10), direction: v3(0, 0, -1) }, tolerance: 0.01 }, c);
    expect(machine.vue(t1.etat, c).erreur).not.toBe(MOTIF_RETOUCHE_VOLUME);
    expect(t1.selection ?? []).toEqual([]);
    expect(t1.modele).toBeUndefined();
    // Déverrouillé, tout redevient possible.
    const libre = verrouillerOccurrences(m, [r.occurrence], false).modele;
    expect(volumeDe(ouvrirVolume(libre, r.occurrence), r.occurrence)?.volume.ouvert).toBe(true);
    expect(volumeDe(finaliserVolume(libre, r.occurrence), r.occurrence)).toBeNull();
  });

  it("ouvert : chemin retrouvé après annulation, dernier résultat tracé estompé (arêtes monde), sources listées", async () => {
    const { r } = await soustraction();
    expect(cheminVolumeOuvert(r.modele)).toBeNull();
    expect(aretesDernierResultat(r.modele, [r.occurrence])).toEqual([]);
    const ouvert = ouvrirVolume(r.modele, r.occurrence);
    expect(cheminVolumeOuvert(ouvert)).toEqual([r.occurrence]);
    const fantome = aretesDernierResultat(ouvert, [r.occurrence]);
    expect(fantome.length).toBeGreaterThanOrEqual(12);
    // Le résultat (2 × 2 × 1,5 privé du recouvrement) tient dans la boîte de la base, x ∈ [2 ; 3].
    for (const [a, b] of fantome) for (const p of [a, b]) expect(p.x).toBeGreaterThan(2 - 1e-6);
  });
});

describe("F04.2–4 — liste et travail préparé",()=>{
  it("applique l’ordre natif (soustraction puis union ≠ union puis soustraction) ; l’export lit le résultat",async()=>{
    const {moteur,r}=await soustraction();
    const c=boite(r.modele,.5);
    const volume0=volumeDe(r.modele,r.occurrence)!.volume;
    const { [c.occurrence]:_reserve, ...visibles }=c.modele.racine.occurrences;
    void _reserve;
    const m={...c.modele,racine:{...c.modele.racine,occurrences:visibles}};
    const liste=[...volume0.sources,{id:c.occurrence,definition:c.definition,transformation:IDENTITE,operation:"union",active:true} as const];
    const a=recalculerVolume(m,moteur,r.occurrence,liste);
    const geste=preparerEditionSourceVolume(liste,{type:"deplacer",id:c.occurrence,sens:-1});
    if(!geste.ok)throw Error(geste.motif);
    const b=recalculerVolume(m,moteur,r.occurrence,geste.sources);
    expect(a.ok&&b.ok).toBe(true);
    expect(volume(a.modele,r.occurrence)).toBeCloseTo(7.5,8);
    expect(volume(b.modele,r.occurrence)).toBeCloseTo(3,8);
    for(const x of [a,b]){
      const geometrie=maillagesPlanche(x.modele);
      expect(geometrie).toHaveLength(1);
      expect(Math.abs(volumeDuMaillage(geometrie[0]!))).toBeCloseTo(volume(x.modele,r.occurrence)!,8);
    }
  });

  it("un composant partagé est recalculé une seule fois ; un verrou sur une autre pose bloque",async()=>{
    const {moteur,r}=await soustraction();
    const v=volumeDe(r.modele,r.occurrence)!;
    const orig=r.modele.racine.occurrences[r.occurrence]!;
    const clone={...orig,id:"o-temoin-copie"};
    const m:Modele={...r.modele,definitions:{...r.modele.definitions,[v.definition.id]:{...v.definition,genre:"composant"}},
      racine:{...r.modele.racine,occurrences:{...r.modele.racine.occurrences,[clone.id]:clone}}};
    const sources=v.volume.sources.map((s,i)=>i===0?s:{...s,active:false});
    const p=preparerRecalculVolume(m,r.occurrence,sources,{composantPartage:true});
    expect(p.modele).toBe(m);
    expect(facesRecalculVolume(p.travail,1024)).toBe(6);
    expect(p.travail.modele.definitions[v.definition.id]).toBeUndefined();
    const pose=recalculerVolume(m,moteur,r.occurrence,sources,{composantPartage:true});
    expect(pose.ok).toBe(true);
    expect(pose.modele.racine.occurrences[r.occurrence]?.definition).toBe(clone.definition);
    expect(pose.modele.racine.occurrences[clone.id]?.definition).toBe(clone.definition);
    expect(volume(pose.modele,r.occurrence)).toBeCloseTo(6,8);
    expect(volume(pose.modele,clone.id)).toBeCloseTo(6,8);
    const verrou=verrouillerOccurrences(m,[clone.id],true).modele;
    expect(()=>preparerRecalculVolume(verrou,r.occurrence,sources,{composantPartage:true})).toThrow(/verrouillé/);
  });
});
