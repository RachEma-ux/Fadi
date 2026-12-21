import { describe, expect, it, vi } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, lireDroits, type VersionLue } from "@parcours/geodata-model";
import { depuisDessin } from "@parcours/sandbox-planche-model";
import type { DemandeWorker } from "../calcul/hote-worker";
import { brancher, type PorteeWorker } from "../calcul/protocole-worker";
import { LectureTerrainK1, listerCandidatsTerrainK1, type DemandeLectureTerrainK1 } from "./lecture-terrain-k1";
import { TRAITEMENTS_TUILAGE_K1, type ChargeTuilageK1 } from "./tuilage-k1-traitements";

const siteId = "11c603ba-48bf-491f-8dbf-98ecc4580ce1";
const emplacement = { longitude: 6.6323, latitude: 46.5191123456789, nord: 0 };
const origine = [emplacement.longitude, emplacement.latitude] as const;
const droits = lireDroits({ consultation: "autorise", calcul: "autorise" });
const datum = { statut: "declaree", code: "EPSG:5728", libelle: "Datum témoin", origine: "documentation", source: "fixture" };
const candidat = { versionId: "terrain-temoin", empreinteVersion: "a".repeat(64), produit: "MNT", systemeVertical: datum.code, titre: "Dérivé témoin" } as const;
const source = {
  versionId: candidat.versionId, produit: candidat.produit, referenceVerticale: datum, titre: candidat.titre,
  pas: { metres: 1 }, precisionDeclaree: { verticaleM: 0.2 }, attribution: "Source synthétique",
};
type Point = DemandeLectureTerrainK1["grille"]["rangs"][number][number];

function dossier(largeur = 5, hauteur = 5, maintenant = new Date("2026-12-21T15:00:00Z")) {
  const contexte: VersionLue = {
    id: "contexte-temoin", libelle: "Contexte témoin", empreinte: "b".repeat(64), periode: null, publieeLe: null,
    licence: "Licence témoin", attribution: "Source témoin", urlSource: null, precision: null, privee: false,
    source: { id: "source-temoin", titre: "Source témoin", producteur: "Témoin", couverture: "" },
    droits: lireDroits({ consultation: "autorise", partage: "autorise", export: "autorise" }),
  };
  const reference = constituerReferenceSite(assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: origine[0], lat: origine[1] }, rayonM: 200 },
    maintenant, unites: null, fiche: null, prix: null, terrain: null,
    services: { ok: true, valeur: [{ coucheId: "couche-temoin", accessible: true, titre: "Services", nombre: 0, plusProche: null, version: contexte }] },
  }), [], maintenant);
  const enveloppe = constituerEnveloppeSite(reference);
  if (!enveloppe.ok) throw new Error(enveloppe.erreur);
  const reponseSite = {
    etat: "evalue", revision: 1, enveloppe: enveloppe.enveloppe,
    portee: { empreinteSite: enveloppe.enveloppe.empreinte, versionsAutorisees: [{ versionId: contexte.id, empreinteVersion: contexte.empreinte }] },
  };
  const rangs = Array.from({ length: hauteur }, (_, y) => Array.from({ length: largeur }, (_, x) => depuisDessin(emplacement, x, y)));
  const requete: DemandeLectureTerrainK1 = {
    revision: "document-temoin-1", site: { id: siteId, revision: 1, reference: JSON.stringify(reference, null, 2) },
    repere: { nord: 0, zero: 0, systemeVertical: datum.libelle },
    grille: { origine, rangs }, candidat,
    tuilage: { cellulesParTuile: 4, tuiles: [{ colonne: 0, ligne: 0, pas: 1 }] },
  };
  return { requete, reponseSite, reference, trou: rangs[1]![1]!, hors: rangs[hauteur - 1]![largeur - 1]!, zero: rangs[0]![0]! };
}

function egalPoint(a: Point, b: Point) { return a[0] === b[0] && a[1] === b[1]; }

type CorpsLot = { versionId: string; empreinte: string; produit: string; rangs: readonly (readonly Point[])[] };
type ReponseGrille = ReturnType<typeof reponseGrille>;

function reponseGrille(lot: CorpsLot, exemple: ReturnType<typeof dossier>) {
  const rangs = lot.rangs.map(rang => rang.map(([lon, lat]) => {
    const motif = egalPoint([lon, lat], exemple.trou) ? "sans-donnee-sur-derive"
      : egalPoint([lon, lat], exemple.hors) ? "hors-emprise-declaree" : null;
    return {
      lon, lat, altitude: motif === null ? (egalPoint([lon, lat], exemple.zero) ? 0 : 1) : null, motif,
    };
  }));
  return { rangs, recu: { versionId: candidat.versionId, empreinte: candidat.empreinteVersion, produit: candidat.produit,
    droits, referenceVerticale: datum }, source };
}

function reseau(exemple: ReturnType<typeof dossier>, options: {
  lireSite?: (numero: number) => Response;
  lireGrille?: (corps: CorpsLot, signal: AbortSignal | null | undefined) => Promise<Response> | Response;
} = {}) {
  const corpsGrilles: string[] = [];
  const demandesSite: unknown[] = [];
  const espion = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    expect(init?.credentials).toBe("include");
    if (url === `/geodata/api/sites/${siteId}/enveloppe`) {
      expect(init?.method).toBe("POST");
      demandesSite.push(JSON.parse(String(init.body)));
      return options.lireSite?.(demandesSite.length) ?? Response.json(exemple.reponseSite);
    }
    if (url === "/geodata/api/terrain/grille-attestee") {
      expect(init?.method).toBe("POST");
      const corps = String(init?.body);
      corpsGrilles.push(corps);
      const lot: CorpsLot = JSON.parse(corps);
      return options.lireGrille?.(lot, init?.signal) ?? Response.json(reponseGrille(lot, exemple));
    }
    throw Error("Route GeoData inattendue");
  });

  return { espion, demandesSite, corpsGrilles };
}

function banc(requete: DemandeLectureTerrainK1) {
  let revision = requete.revision;
  const charges: ChargeTuilageK1[] = [];
  const lecture = new LectureTerrainK1({
    delaiMs: 5_000, revisionCourante: () => revision, workerDisponible: () => true,
    creerWorker: () => {
      const evenements = new EventTarget();
      const portee: PorteeWorker = {
        onmessage: null,
        postMessage: (data, transfert) => evenements.dispatchEvent(new MessageEvent("message", {
          data: structuredClone(data, transfert ? { transfer: transfert } : undefined),
        })),
      };
      brancher(portee, TRAITEMENTS_TUILAGE_K1);
      return {
        addEventListener: evenements.addEventListener.bind(evenements),
        postMessage: (message: DemandeWorker) => {
          const data = structuredClone(message);
          charges.push(data.charge as ChargeTuilageK1);
          void portee.onmessage?.(new MessageEvent("message", { data }));
        },
        terminate: () => { portee.onmessage = null; },
      } as unknown as Worker;
    },
  });
  return { lecture, charges, changerRevision: (v: string) => { revision = v; } };
}

function differe<T>() {
  let resoudre!: (v: T) => void;
  const promesse = new Promise<T>(r => { resoudre = r; });
  return { promesse, resoudre };
}

describe("K1-M2b · lecture GeoData et raccord au Worker B2", () => {
  it("revalide le site, rend le zéro et conserve les deux motifs de lacune hors du reçu du Worker", async () => {
    const exemple = dossier();
    const { lecture, charges } = banc(exemple.requete);
    const { espion, demandesSite, corpsGrilles } = reseau(exemple);
    try {
      const r = await lecture.charger(exemple.requete);
      expect(demandesSite).toEqual([
        { revision: 1, reference: exemple.reference },
        { revision: 1, reference: exemple.reference },
      ]);
      expect(corpsGrilles.map(c => JSON.parse(c))).toEqual([{ versionId: candidat.versionId, empreinte: candidat.empreinteVersion, produit: candidat.produit, rangs: exemple.requete.grille.rangs }]);
      expect(charges).toHaveLength(1);
      const charge = charges[0]!;
      expect(charge.repere.nord).toBe(0);
      expect(charge.repere.systemeVertical).toBe(candidat.systemeVertical);
      expect(charge.terrain.profils[1]?.[1]).toMatchObject({ couverte: false });
      expect(charge.recu.profils[1]?.[1]).toEqual({ lon: exemple.trou[0], lat: exemple.trou[1], altitude: null });
      expect(charge.recu.profils[4]?.[4]).toEqual({ lon: exemple.hors[0], lat: exemple.hors[1], altitude: null });
      expect(charge.recu.profils[0]?.[0]?.altitude).toBe(0);
      expect(charge.recu.empreinteSite).toBe(exemple.reponseSite.enveloppe.empreinte);
      expect(r).toMatchObject({ ok: true, scene: { etat: "evalue", qualification: { attribution: source.attribution } } });
      if (!r.ok || r.scene.etat !== "evalue") throw Error("Relief attendu");
      expect(r.motifsParPoint[0]?.[0]).toBeNull();
      expect(r.motifsParPoint[1]?.[1]).toBe("sans-donnee-sur-derive");
      expect(r.motifsParPoint[4]?.[4]).toBe("hors-emprise-declaree");
      expect(r.scene.positionnement).toMatchObject({ etat: "non-evalue", motif: "points-controle-absents" });
      const tuile = r.scene.tuiles[0]!;
      const i = tuile.echantillons.indexOf(0);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(tuile.positions[3 * i + 2]).toBe(0);
      expect(tuile.echantillons.includes(6)).toBe(false);
      expect(tuile.echantillons.includes(24)).toBe(false);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("refuse un contexte GeoData absent de la portée avant la première lecture du terrain", async () => {
    const exemple = dossier();
    const { lecture, charges } = banc(exemple.requete);
    const { espion, corpsGrilles } = reseau(exemple, {
      lireSite: () => Response.json({ ...exemple.reponseSite, portee: { ...exemple.reponseSite.portee, versionsAutorisees: [] } }),
    });
    try {
      expect(await lecture.charger(exemple.requete)).toEqual({ ok: false, motif: "version-inaccessible" });
      expect(corpsGrilles).toHaveLength(0);
      expect(charges).toHaveLength(0);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("écarte la copie altérée et une référence serveur substituée pour le même site", async () => {
    const exemple = dossier();
    const autre = dossier(5, 5, new Date("2026-12-21T15:05:00Z"));
    const { lecture, charges } = banc(exemple.requete);
    const { espion, demandesSite, corpsGrilles } = reseau(exemple, { lireSite: () => Response.json(autre.reponseSite) });
    try {
      const site = { ...exemple.requete.site, reference: { ...exemple.reference, constitueeLe: autre.reference.constitueeLe } };
      expect(await lecture.charger({ ...exemple.requete, site })).toEqual({ ok: false, motif: "reference-invalide" });
      expect(demandesSite).toHaveLength(0);
      expect(await lecture.charger(exemple.requete)).toEqual({ ok: false, motif: "reference-substituee" });
      expect(demandesSite).toHaveLength(1);
      expect(corpsGrilles).toHaveLength(0);
      expect(charges).toHaveLength(0);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("découpe 40 000 points aux deux limites et reconstitue les rangées même larges", async () => {
    const exemple = dossier(20_000, 2);
    const { lecture, charges } = banc(exemple.requete);
    const { espion, corpsGrilles } = reseau(exemple);
    try {
      const resultat = await lecture.charger(exemple.requete);
      if (!resultat.ok) throw Error(resultat.motif);
      expect(corpsGrilles.length).toBeGreaterThan(4);
      for (const corps of corpsGrilles) {
        const lu: CorpsLot = JSON.parse(corps);
        expect(new TextEncoder().encode(corps).length).toBeLessThanOrEqual(256 * 1024);
        expect(lu.rangs.flat().length).toBeLessThanOrEqual(10_000);
      }
      const profils = charges[0]!.recu.profils;
      expect(profils.map(rang => rang.length)).toEqual([20_000, 20_000]);
      // Vérifie toutes les coordonnées dans l'ordre par comparaison numérique, sans recopier la grille pour le comparateur de tests.
      profils.forEach((rang, y) => {
        const attendu = exemple.requete.grille.rangs[y]!;
        const divergence = rang.findIndex(({ lon, lat }, x) => !Object.is(lon, attendu[x]![0]) || !Object.is(lat, attendu[x]![1]));
        expect(divergence, "premier échantillon différent au rang " + y).toBe(-1);
      });
      expect(resultat.motifsParPoint.map(rang => rang.length)).toEqual([20_000, 20_000]);
      expect(resultat.motifsParPoint[1]?.[1]).toBe("sans-donnee-sur-derive");
      expect(resultat.motifsParPoint[1]?.[19_999]).toBe("hors-emprise-declaree");
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("écarte un reçu substitué, un droit retiré, un datum différent et des points déplacés", async () => {
    const exemple = dossier();
    const cas: readonly [(r: ReponseGrille) => object, string][] = [
      [r => ({ ...r, recu: { ...r.recu, empreinte: "b".repeat(64) } }), "recu-incompatible"],
      [r => ({ ...r, recu: { ...r.recu, produit: "MNS" } }), "recu-incompatible"],
      [r => ({ ...r, recu: { ...r.recu, droits: { ...droits, calcul: "refuse" } } }), "recu-incompatible"],
      [r => ({ ...r, recu: { ...r.recu, referenceVerticale: { ...datum, code: "EPSG:3855" } } }), "datum-different"],
      [r => ({ ...r, rangs: [...r.rangs].reverse() }), "recu-incompatible"],
      [r => ({ ...r, rangs: r.rangs.map(rang => rang.map(p => p.altitude === null ? { ...p, motif: null } : p)) }), "recu-incompatible"],
      [r => ({ ...r, rangs: r.rangs.map(rang => rang.map(p => p.altitude === 0 ? { ...p, motif: "hors-emprise-declaree" } : p)) }), "recu-incompatible"],
    ];
    for (const [modifier, motif] of cas) {
      const { lecture, charges } = banc(exemple.requete);
      const { espion } = reseau(exemple, { lireGrille: lot => Response.json(modifier(reponseGrille(lot, exemple))) });
      try {
        expect(await lecture.charger(exemple.requete)).toEqual({ ok: false, motif });
        expect(charges).toHaveLength(0);
      } finally {
        lecture.arreter();
        espion.mockRestore();
      }
    }
  });

  it("refuse un repère incomplet ou une enveloppe qui change lors de la relecture", async () => {
    const exemple = dossier();
    const { lecture, charges } = banc(exemple.requete);
    const { espion, demandesSite } = reseau(exemple, {
      lireSite: i => i === 1 ? Response.json(exemple.reponseSite) : Response.json({ etat: "non-evalue", motif: "revision-perimee" }, { status: 409 }),
    });
    try {
      expect(await lecture.charger({ ...exemple.requete, repere: { ...exemple.requete.repere, nord: null } }))
        .toEqual({ ok: false, motif: "nord-non-declare" });
      expect(await lecture.charger({ ...exemple.requete, repere: { ...exemple.requete.repere, zero: null } }))
        .toEqual({ ok: false, motif: "zero-vertical-non-declare" });
      expect(demandesSite).toHaveLength(0);
      expect(await lecture.charger(exemple.requete)).toEqual({ ok: false, motif: "reponse-serveur", serveur: { statut: 409, code: "revision-perimee" } });
      expect(charges).toHaveLength(0);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("écarte une demande née périmée et annule une lecture en vol si la révision a changé", async () => {
    const exemple = dossier();
    const { lecture, charges, changerRevision } = banc(exemple.requete);
    const entree = differe<CorpsLot>();
    const livraison = differe<Response>();
    const { espion, demandesSite } = reseau(exemple, { lireGrille: lot => { entree.resoudre(lot); return livraison.promesse; } });
    try {
      const attendue = lecture.charger(exemple.requete);
      const corps = await entree.promesse;
      expect(await lecture.charger({ ...exemple.requete, revision: "revision-ancienne" }))
        .toEqual({ ok: false, motif: "revision-perimee" });
      changerRevision("document-temoin-2");
      livraison.resoudre(Response.json(reponseGrille(corps, exemple)));
      expect(await attendue).toEqual({ ok: false, motif: "revision-perimee" });
      expect(demandesSite).toHaveLength(1);
      expect(charges).toHaveLength(0);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("annule le transport de la lecture remplacée et conserve la lecture courante", async () => {
    const exemple = dossier();
    const { lecture, charges } = banc(exemple.requete);
    const arrivee = differe<AbortSignal>();
    let lectures = 0;
    const { espion } = reseau(exemple, {
      lireGrille: (lot, signal) => {
        if (++lectures > 1) return Response.json(reponseGrille(lot, exemple));
        if (!signal) throw Error("Signal attendu");
        return new Promise<Response>((_repondre, rejeter) => {
          signal.addEventListener("abort", () => rejeter(signal.reason), { once: true });
          arrivee.resoudre(signal);
        });
      },
    });
    try {
      const ancienne = lecture.charger(exemple.requete);
      const signal = await arrivee.promesse;
      const courante = lecture.charger(exemple.requete);
      expect(signal.aborted).toBe(true);
      expect(await ancienne).toEqual({ ok: false, motif: "annulee" });
      expect(await courante).toMatchObject({ ok: true, scene: { etat: "evalue" } });
      expect(charges).toHaveLength(1);
    } finally {
      lecture.arreter();
      espion.mockRestore();
    }
  });

  it("garde le choix explicite parmi les candidats compatibles du catalogue", async () => {
    const admissible = { ...source, candidatLectureAttestee: { etat: "eligible", empreinte: candidat.empreinteVersion }, droits };
    const espion = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ jeux: [
      admissible,
      { ...admissible, versionId: "autre-version-calculee-interdite", droits: { ...droits, calcul: "refuse" } },
      { ...admissible, versionId: "autre-produit", produit: "MNS" },
      { ...admissible, versionId: "altitude-distante", candidatLectureAttestee: { etat: "non-evalue", motif: "source-distante" } },
    ] }));
    try {
      expect(await listerCandidatsTerrainK1([6, 46, 7, 47], "MNT")).toEqual({ ok: true, candidats: [candidat] });
      expect(espion.mock.calls[0]?.[0]).toBe("/geodata/api/terrain/jeux?ouest=6&sud=46&est=7&nord=47&produit=MNT");
    } finally {
      espion.mockRestore();
    }
  });
});
