/**
 * Famille F21, lot 4 (validation n° 112) : panneaux solaires calepinés sur un pan, obstacles évités, rangées sur toiture
 * plate espacées d'après le soleil de midi du solstice d'hiver ; pose en un pas (composant, balise, niveau).
 */
import { describe, expect, it } from "vitest";
import { type Modele, appliquer, creerGroupeDepuisFaces, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { type SaisiePanneaux, NOM_BALISE_SOLAIRE, apercuPanneaux, baliseSolaire, panAuPoint, poserPanneaux } from "./panneaux-solaires.js";
import { geometrieToiture, poserToiture } from "./toitures.js";
import { type Vec3, v3 } from "./vecteur.js";
import { clic, partie, saisie as saisieMesures, touche } from "./outils/essais-formes.js";
import { ERREUR_SOLAIRE_SANS_PAN, MOTIFS_ERREUR_SOLAIRE, machinePanneauxSolaires, type EtatSolaire } from "./outils/panneaux-solaires.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (l: number, p: number, z = 0) => [v3(0, 0, z), v3(l, 0, z), v3(l, p, z), v3(0, p, z)];
const tan30 = Math.tan((30 * Math.PI) / 180);

function toiture(type: "plate" | "monopente" | "deux-pans", l = 10, p = 6): { m: Modele; t: string; n: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Combles", altitude: 6, hauteur: 3 }));
  const r = ok(poserToiture(a.modele, rect(l, p), { type, pente: type === "plate" ? null : 30, epaisseur: 0.2, decalage: 0 }, a.modele.annotations!.niveaux![a.id]!, 0));
  return { m: r.modele, t: r.id, n: a.id };
}

const saisie = (t: string, x: Partial<SaisiePanneaux> = {}): SaisiePanneaux => ({ toiture: t, pan: 0, largeur: 1, longueur: 1.5, orientation: "portrait", marge: 0.3, joint: 0.02, recul: 0.2, fixations: 4, inclinaison: null, ...x });

/** Boîte fermée (six faces) posée comme objet de la racine. */
function boite(m: Modele, min: Vec3, max: Vec3): { m: Modele; id: string } {
  const [x0, y0, z0, x1, y1, z1] = [min.x, min.y, min.z, max.x, max.y, max.z];
  const P = (x: number, y: number, z: number) => v3(x, y, z);
  const faces = [
    [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)],
    [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
    [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)],
    [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
    [P(x1, y1, z0), P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1)],
    [P(x0, y1, z0), P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1)],
  ].map((f) => [f]);
  const g = creerGroupeDepuisFaces(m, faces, { nom: "Cheminée" });
  return { m: g.modele, id: g.occurrence };
}

const emplacement = (m: Modele, latitude: number, nord = 0) => modifierAnnotations(m, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude, longitude: 7.4, nord } })).modele;

describe("panneaux solaires sur un pan en pente", () => {
  it("calepinage portrait depuis l'égout : nombre, surface, fixations, coins sur le dessus du pan", () => {
    const { m, t } = toiture("monopente");
    const ap = apercuPanneaux(m, saisie(t));
    if (typeof ap === "string") throw new Error(ap);
    // Le long de l'égout : 10 m - 2 × 0,30 → 9 panneaux de 1 m (joints 0,02) ; dans la pente : 6 / cos 30° = 6,93 m → 4 rangs.
    expect(ap.type).toBe("pente");
    expect(ap.pente).toBeCloseTo(30, 6);
    expect(ap.panneaux.length).toBe(36);
    expect(ap.surface).toBeCloseTo(54, 9);
    expect(ap.fixations).toBe(144);
    expect(ap.retires.length).toBe(0);
    for (const coins of ap.panneaux) for (const c of coins) expect(c.z).toBeCloseTo(6 + 0.2 + tan30 * c.y, 6);
    // Bord bas du premier rang à 0,30 de l'égout (longueur vraie dans la pente), côté le long de l'égout de 1 m.
    const [a, b, , d] = ap.panneaux[0]!;
    expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeCloseTo(1, 9);
    expect(Math.hypot(d.x - a.x, d.y - a.y, d.z - a.z)).toBeCloseTo(1.5, 9);
    expect(a.y / Math.cos(Math.PI / 6)).toBeCloseTo(0.3, 6);
  });

  it("paysage : la largeur suit la pente", () => {
    const { m, t } = toiture("monopente");
    const ap = apercuPanneaux(m, saisie(t, { orientation: "paysage" }));
    if (typeof ap === "string") throw new Error(ap);
    // 10 - 0,6 → 6 panneaux de 1,5 m ; 6,93 - 0,6 → 6 rangs de 1 m.
    expect(ap.panneaux.length).toBe(36);
    const [a, b] = ap.panneaux[0]!;
    expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeCloseTo(1.5, 9);
  });

  it("une cheminée qui traverse le pan retire les panneaux que touche sa boîte élargie du recul", () => {
    const { m: m0, t } = toiture("monopente");
    const { m, id } = boite(m0, v3(4.6, 2, 5), v3(5.4, 2.8, 10));
    const ap = apercuPanneaux(m, saisie(t));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.obstacles).toEqual([id]);
    expect(ap.retires.length).toBeGreaterThan(0);
    expect(ap.panneaux.length + ap.retires.length).toBe(36);
    // Un objet sous le toit (un mur sous l'égout) ne gêne pas.
    const sous = boite(m0, v3(0, 0, 0), v3(10, 0.2, 6));
    const ap2 = apercuPanneaux(sous.m, saisie(t));
    if (typeof ap2 === "string") throw new Error(ap2);
    expect(ap2.retires.length).toBe(0);
  });

  it("une cheminée d'une variante cachée ne retire aucun panneau (X-372)", () => {
    const { m: m0, t } = toiture("monopente");
    const enA = ok(creerVariante(m0, "A")).modele, { m, id } = boite(enA, v3(4.6, 2, 5), v3(5.4, 2.8, 10));
    const suivi = suivreVariante(enA, m), enBase = ok(activerVariante(suivi, null)).modele, enB = ok(creerVariante(enBase, "B")).modele;
    const lire = (x: Modele) => { const ap = apercuPanneaux(x, saisie(t)); if (typeof ap === "string") throw new Error(ap); return [ap.obstacles, ap.panneaux.length]; };
    expect(lire(suivi)[0]).toEqual([id]);
    expect(lire(enBase)).toEqual([[], 36]);
    expect(lire(enB)).toEqual([[], 36]);
  });

  it("refus motivés : format, marge, fixations, toiture introuvable, pan absent, rien ne tient", () => {
    const { m, t } = toiture("monopente");
    expect(apercuPanneaux(m, saisie(t, { largeur: null }))).toBe("format");
    expect(apercuPanneaux(m, saisie(t, { marge: -1 }))).toBe("marge");
    expect(apercuPanneaux(m, saisie(t, { joint: null }))).toBe("joint");
    expect(apercuPanneaux(m, saisie(t, { recul: null }))).toBe("recul");
    expect(apercuPanneaux(m, saisie(t, { fixations: 2.5 }))).toBe("fixations");
    expect(apercuPanneaux(m, saisie("t999"))).toBe("toiture");
    expect(apercuPanneaux(m, saisie(t, { pan: 3 }))).toBe("pan");
    expect(apercuPanneaux(m, saisie(t, { largeur: 20 }))).toBe("vide");
  });

  it("deux pans : le clic désigne le pan sous le point ; hors toiture, rien", () => {
    const { m, t } = toiture("deux-pans");
    const tt = m.annotations!.toitures![t]!;
    const g = geometrieToiture(tt.contour, tt.type, tt.pente, tt.egout)!;
    const z = (x: number, y: number) => 6 + 0.2 + g.hauteur({ x, y });
    const bas = panAuPoint(m, v3(5, 1, z(5, 1)));
    const haut = panAuPoint(m, v3(5, 5, z(5, 5)));
    expect(bas?.toiture).toBe(t);
    expect(haut?.toiture).toBe(t);
    expect(bas!.pan).not.toBe(haut!.pan);
    expect(panAuPoint(m, v3(20, 1, 6.2))).toBeNull();
    // Chaque pan se calepine de son égout vers le faîtage.
    for (const pan of [bas!.pan, haut!.pan]) {
      const ap = apercuPanneaux(m, saisie(t, { pan }));
      if (typeof ap === "string") throw new Error(ap);
      expect(ap.panneaux.length).toBeGreaterThan(0);
      for (const coins of ap.panneaux) for (const c of coins) expect(c.z).toBeCloseTo(z(c.x, c.y), 6);
    }
  });
});

describe("panneaux solaires sur une toiture plate", () => {
  it("sans Emplacement ni inclinaison : refus, rien n'est supposé", () => {
    const { m, t } = toiture("plate", 12, 9.5);
    expect(apercuPanneaux(m, saisie(t, { inclinaison: 30 }))).toBe("emplacement");
    expect(apercuPanneaux(emplacement(m, 46.95), saisie(t, { inclinaison: null }))).toBe("inclinaison");
    expect(apercuPanneaux(emplacement(m, 46.95), saisie(t, { inclinaison: 90 }))).toBe("inclinaison");
  });

  it("rangées vers le sud, entraxe d'après le soleil de midi du 21 décembre (maquette 4b)", () => {
    const { m: m0, t } = toiture("plate", 12, 9.5);
    const m = emplacement(m0, 46.95, 0);
    const ap = apercuPanneaux(m, saisie(t, { largeur: 1.13, longueur: 1.72, orientation: "paysage", marge: 0.5, inclinaison: 30 }));
    if (typeof ap === "string") throw new Error(ap);
    // Midi solaire au solstice d'hiver, à la main : 90° − latitude − obliquité (23,44°).
    const h = 90 - 46.95 - 23.44;
    expect(ap.rangees!.soleil).toBeCloseTo(h, 1);
    const profondeur = 1.13 * Math.cos(Math.PI / 6);
    // L'écartement suit exactement la hauteur de soleil rendue, elle-même contrôlée ci-dessus.
    const libre = (1.13 * 0.5) / Math.tan((ap.rangees!.soleil * Math.PI) / 180);
    expect(ap.type).toBe("plate");
    expect(ap.rangees!.jour).toBe("21-decembre");
    expect(ap.rangees!.entraxe).toBeCloseTo(profondeur + libre, 9);
    expect(ap.rangees!.libre).toBeCloseTo(libre, 9);
    expect(ap.rangees!.entraxe).toBeCloseTo(2.56, 1);
    // 12 - 1 → 6 panneaux de 1,72 par rangée ; 3 rangées dans 9,5 m (maquette : 18 panneaux).
    expect(ap.rangees!.nombre).toBe(3);
    expect(ap.panneaux.length).toBe(18);
    // Bord bas au sud (y plus petit), bord haut levé de 1,13 × sin 30°.
    const [a, , c, d] = ap.panneaux[0]!;
    expect(a.z).toBeCloseTo(6.2, 9);
    expect(d.z).toBeCloseTo(6.2 + 0.565, 9);
    expect(d.y - a.y).toBeCloseTo(profondeur, 9);
    expect(c.z).toBeCloseTo(d.z, 9);
  });

  it("hémisphère sud : rangées vers le nord, soleil du 21 juin", () => {
    const { m: m0, t } = toiture("plate", 12, 9.5);
    const ap = apercuPanneaux(emplacement(m0, -33.9, 0), saisie(t, { largeur: 1.13, longueur: 1.72, orientation: "paysage", marge: 0.5, inclinaison: 20 }));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.rangees!.jour).toBe("21-juin");
    const [a, , , d] = ap.panneaux[0]!;
    expect(d.y).toBeLessThan(a.y);
    expect(d.z).toBeGreaterThan(a.z);
  });
});

describe("pose des panneaux", () => {
  it("un pas : une définition, une occurrence par panneau, balise « Solaire », niveau de la toiture", () => {
    const { m, t, n } = toiture("monopente");
    const r = ok(poserPanneaux(m, saisie(t), "#f59e0b"));
    expect(r.occurrences.length).toBe(36);
    const b = baliseSolaire(r.modele)!;
    expect(r.modele.annotations!.balises![b]!.nom).toBe(NOM_BALISE_SOLAIRE);
    expect(r.modele.definitions[r.definition]!.nom).toBe("Panneau solaire 1 x 1,5");
    for (const id of r.occurrences) {
      const o = r.modele.racine.occurrences[id]!;
      expect(o.definition).toBe(r.definition);
      expect(o.balise).toBe(b);
      expect(o.niveau).toBe(n);
    }
    // L'occurrence place le rectangle de la définition sur les coins de l'aperçu.
    const o = r.modele.racine.occurrences[r.occurrences[5]!]!;
    const [a, , c] = r.apercu.panneaux[5]!;
    const p0 = appliquer(o.transformation, v3(0, 0, 0));
    const p2 = appliquer(o.transformation, v3(1, 1.5, 0));
    expect(p0.x).toBeCloseTo(a.x, 9);
    expect(p0.z).toBeCloseTo(a.z, 9);
    expect(p2.x).toBeCloseTo(c.x, 9);
    expect(p2.z).toBeCloseTo(c.z, 9);
    // Les panneaux posés ne sont pas des obstacles pour un second calepinage ; la balise est reprise.
    const ap = apercuPanneaux(r.modele, saisie(t));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.retires.length).toBe(0);
    const r2 = ok(poserPanneaux(r.modele, saisie(t), "#f59e0b"));
    expect(Object.values(r2.modele.annotations!.balises!).filter((x) => x.nom === NOM_BALISE_SOLAIRE).length).toBe(1);
  });

  it("refus : rien n'est écrit", () => {
    const { m, t } = toiture("monopente");
    expect(poserPanneaux(m, saisie(t, { fixations: null }), "#f59e0b")).toEqual({ ok: false, erreur: "fixations" });
  });
});

describe("Outil Panneaux solaires (F21, lot 4)", () => {
  const remplir = (q: ReturnType<typeof partie<EtatSolaire>>, champs: Record<string, string>) => {
    for (const [k, v] of Object.entries(champs)) {
      const t = machinePanneauxSolaires.configurer!(q.etat, k, v, q.ctx());
      q.etat = t.etat;
    }
    return q;
  };
  const avec = (m: Modele) => {
    const q = partie<EtatSolaire>(machinePanneauxSolaires, m, ",");
    const base = q.ctx;
    q.ctx = () => ({ ...base(), parametresSolaire: { couleurBalise: "#f59e0b" } });
    return q;
  };

  it("clic sur le pan, champs du panneau, « largeur ; longueur » au champ Mesures, Entrée : tout le calepinage en un pas", () => {
    const { m, t } = toiture("monopente");
    const q = remplir(avec(m).jouer(clic(5, 3)), { marge: "0,30", joint: "0,02", recul: "0,20", fixations: "4" });
    expect(q.etat.toiture).toBe(t);
    // Champs incomplets : aperçu refusé, rien posé.
    expect(q.vue().erreur).toBe(MOTIFS_ERREUR_SOLAIRE.format);
    q.jouer(saisieMesures("1 ; 1,5"), touche("Entree"));
    expect(q.operations).toEqual(["Panneaux solaires"]);
    const b = baliseSolaire(q.modele)!;
    expect(Object.values(q.modele.racine.occurrences).filter((o) => o.balise === b).length).toBe(36);
    expect(q.etat.toiture).toBeNull();
  });

  it("Tab passe en paysage ; clic hors toiture : refus nommé ; champ illisible : refus nommé", () => {
    const { m } = toiture("monopente");
    expect(avec(m).jouer(touche("Tab")).etat.orientation).toBe("paysage");
    expect(avec(m).jouer(clic(30, 30)).etat.erreur).toBe(ERREUR_SOLAIRE_SANS_PAN);
    expect(remplir(avec(m), { fixations: "2,5" }).etat.erreur).toBe(MOTIFS_ERREUR_SOLAIRE.fixations);
    expect(remplir(avec(m), { inclinaison: "95" }).etat.erreur).toBe(MOTIFS_ERREUR_SOLAIRE.inclinaison);
  });

  it("aperçu : panneaux en faces et contours bleus, panneaux retirés en pointillé", () => {
    const { m: m0, t } = toiture("monopente");
    const { m } = boite(m0, v3(4.6, 2, 5), v3(5.4, 2.8, 10));
    const q = remplir(avec(m).jouer(clic(2, 1)), { largeur: "1", longueur: "1,5", marge: "0,30", joint: "0,02", recul: "0,20", fixations: "4" });
    expect(q.etat.toiture).toBe(t);
    const v = q.vue();
    expect(v.erreur).toBeNull();
    expect(v.apercu.faces.length).toBeGreaterThan(0);
    expect(v.apercu.pointilles!.length).toBeGreaterThan(0);
    expect(v.apercu.faces.length + v.apercu.pointilles!.length).toBe(36);
  });
});

describe("contour tracé à la souris", () => {
  it("un contour juste à quelques microns près garde toutes ses colonnes", () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "T", altitude: 0, hauteur: 3 }));
    const c = [v3(13.9999993, -0.0000028, 0), v3(26.0000023, -0.0000028, 0), v3(26.0000023, 9.5000022, 0), v3(13.9999981, 9.5000022, 0)];
    const r = ok(poserToiture(a.modele, c, { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, null, 2));
    const ap = apercuPanneaux(emplacement(r.modele, 46.95), saisie(r.id, { largeur: 1.13, longueur: 1.72, orientation: "paysage", marge: 0.5, inclinaison: 30 }));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.panneaux.length).toBe(18);
  });
});

describe("empreinte entière du panneau (relecture #703)", () => {
  const plate = (contour: readonly Vec3[]) => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "T", altitude: 0, hauteur: 3 }));
    const r = ok(poserToiture(a.modele, contour, { type: "plate", pente: null, epaisseur: 0.2, decalage: 0 }, null, 0));
    return { m: emplacement(r.modele, 46.95), t: r.id };
  };

  it("toiture plate en U : aucun panneau ne traverse l'échancrure", () => {
    const u = [[0, 0], [6, 0], [6, 6], [4, 6], [4, 2], [2, 2], [2, 6], [0, 6]].map(([x, y]) => v3(x!, y!, 0));
    const { m, t } = plate(u);
    for (const orientation of ["portrait", "paysage"] as const) {
      const ap = apercuPanneaux(m, saisie(t, { largeur: 5, longueur: 1, orientation, marge: 0.2, joint: 0.1, inclinaison: 0 }));
      if (typeof ap === "string") continue;
      for (const coins of ap.panneaux) {
        const xs = coins.map((c) => c.x);
        const ys = coins.map((c) => c.y);
        const [x0, x1, y1] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
        // L'échancrure est x ∈ ]2 ; 4[, y > 2 : un panneau qui y entre la recouvre.
        expect(x1 > 2 + 1e-9 && x0 < 4 - 1e-9 && y1 > 2 + 1e-9).toBe(false);
      }
    }
  });

  it("marge nulle : les panneaux posés au ras du contour sont gardés", () => {
    const deux = plate(rect(2, 2));
    const ap = apercuPanneaux(deux.m, saisie(deux.t, { largeur: 1, longueur: 1, marge: 0, joint: 0, inclinaison: 0 }));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.panneaux.length).toBe(4);
    const un = plate(rect(1, 1));
    const ap1 = apercuPanneaux(un.m, saisie(un.t, { largeur: 1, longueur: 1, marge: 0, joint: 0, inclinaison: 0 }));
    if (typeof ap1 === "string") throw new Error(ap1);
    expect(ap1.panneaux.length).toBe(1);
  });
});

describe("champs du panneau en mètres (relecture #703)", () => {
  it("projet en centimètres : « 1 » au champ largeur vaut 1 m", () => {
    const { m } = toiture("monopente");
    const mc = modifierAnnotations(m, (a) => void (a.reglages = { ...a.reglages!, uniteSaisie: "cm" })).modele;
    const q = partie<EtatSolaire>(machinePanneauxSolaires, mc, ",");
    const e = machinePanneauxSolaires.configurer!(q.etat, "largeur", "1", q.ctx()).etat;
    expect(e.largeur).toBe(1);
    expect(machinePanneauxSolaires.configurer!(q.etat, "marge", "0,30", q.ctx()).etat.marge).toBeCloseTo(0.3, 9);
  });
});
