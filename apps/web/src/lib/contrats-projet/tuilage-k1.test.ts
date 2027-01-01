import { describe, expect, it } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite } from "@parcours/geodata-model";
import { PLAFOND_POINTS_SURFACE } from "@parcours/geodata-model";
import { depuisDessin, PLAFOND_POINTS_TERRAIN_SITE } from "@parcours/sandbox-planche-model";
import type { DemandeWorker, ReponseWorker } from "../calcul/hote-worker";
import { brancher, type PorteeWorker } from "../calcul/protocole-worker";
import { FORMAT_K1, UNITES_K1, type ContratK1 } from "./contrat-geodata-k1";
import { HoteTuilageK1, type DemandeTuilageK1, type OptionsTuilageK1 } from "./tuilage-k1";
import { preparerTerrainSceneA10, terrainSceneSansRecu } from "./terrain-scene-a10";
import type { RecuTerrainNumeriqueK1 } from "./recu-terrain-k1";
import { TRAITEMENTS_TUILAGE_K1 } from "./tuilage-k1-traitements";

class FilTemoin {
  private readonly events = new EventTarget();
  private readonly demandes: DemandeWorker[] = [];
  private readonly portee: PorteeWorker = {
    onmessage: null,
    postMessage: (message, transfert) => this.reponse(structuredClone(message, transfert ? { transfer: transfert } : undefined)),
  };
  ferme = false;
  constructor() { brancher(this.portee, TRAITEMENTS_TUILAGE_K1); }
  addEventListener(type: string, ecouter: EventListener) { this.events.addEventListener(type, ecouter); }
  postMessage(message: DemandeWorker) { this.demandes.push(structuredClone(message)); }
  terminate() { this.ferme = true; }
  reponse(message: ReponseWorker) { this.events.dispatchEvent(new MessageEvent("message", { data: message })); }
  async traiter() {
    const charge = this.demandes.shift();
    if (!charge || !this.portee.onmessage) throw new Error("Demande B2 manquante");
    await this.portee.onmessage(new MessageEvent("message", { data: charge }));
  }
}

function dossier() {
  const emplacement = { longitude: 6.6323, latitude: 46.5191, nord: 30 };
  const origine = { lon: emplacement.longitude, lat: emplacement.latitude };
  const maintenant = new Date("2026-11-27T10:00:00Z");
  const reference = constituerReferenceSite(assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine },
    maintenant, unites: null, fiche: null, prix: null, terrain: null, services: null,
  }), [], maintenant);
  const envelope = constituerEnveloppeSite(reference);
  if (!envelope.ok) throw new Error(envelope.erreur);
  const site = envelope.enveloppe;
  const source = { versionId: "relief", empreinteVersion: "a".repeat(64), produit: "MNT", systemeVertical: "vertical-test" } as const;
  // Échantillons du plan d'essai C3. Le point zéro du témoin et la lacune restent distincts.
  const profils = Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => {
    const [lon, lat] = depuisDessin(emplacement, x, y);
    const altitude = x === 2 && y === 2 ? null : x === 0 && y === 0 ? 0 : 412 + 0.05 * x - 0.02 * y;
    return { lon, lat, altitude };
  }));
  const contrat: ContratK1 = {
    format: FORMAT_K1, site, contexte: [],
    repere: { origine, nord: emplacement.nord, zero: 0, systemeVertical: source.systemeVertical, crs: "EPSG:4326", axes: "lon-lat", unites: UNITES_K1 },
    terrain: { ...source, profils: profils.map((r) => r.map(({ lon, lat, altitude }) => ({ lon, lat, couverte: altitude !== null }))) },
  };
  const recu: RecuTerrainNumeriqueK1 = { ...source, empreinteSite: site.empreinte, profils };
  const requete: DemandeTuilageK1 = {
    revision: "planche-1", contrat, recu,
    portee: { empreinteSite: site.empreinte, versionsAutorisees: [source] },
    demande: { cellulesParTuile: 4, tuiles: [{ colonne: 0, ligne: 0, pas: 4 }] },
  };
  return { requete, recu };
}

function banc(lireRecu?: OptionsTuilageK1["lireRecu"]) {
  const fils: FilTemoin[] = [];
  let revision = "planche-1";
  const hote = new HoteTuilageK1({
    delaiMs: 5_000,
    revisionCourante: () => revision,
    workerDisponible: () => true,
    creerWorker: () => {
      const fil = new FilTemoin();
      fils.push(fil);
      return fil as unknown as Worker;
    },
    ...(lireRecu ? { lireRecu } : {}),
  });
  return { hote, fils, changerRevision: (nouvelle: string) => { revision = nouvelle; } };
}

const lireTemoin: NonNullable<OptionsTuilageK1["lireRecu"]> = (v) => v as RecuTerrainNumeriqueK1 | null;
const nonEvalue = (motif: string) => ({ etat: "non-evalue", valeur: null, motif });

describe("A10 · hôte B2 du tuilage K1", () => {
  it("attend le lecteur GeoData et refuse l'édition ou le système vertical substitués", async () => {
    const { requete, recu } = dossier();
    const sansLecteur = banc();
    const avecLecteur = banc(lireTemoin);
    const attendu = nonEvalue("version-numerique-non-attestee");
    expect(await sansLecteur.hote.calculer(requete)).toEqual(attendu);
    for (const invalide of [null, { ...recu, empreinteVersion: "autre" },
      { ...recu, systemeVertical: "autre" }, { ...recu, empreinteSite: "autre" }]) {
      expect(await avecLecteur.hote.calculer({ ...requete, recu: invalide })).toEqual(attendu);
    }
    expect(sansLecteur.fils).toHaveLength(0);
    expect(avecLecteur.fils).toHaveLength(0);
  });

  it("transfère le maillage du Worker avec le zéro et la lacune attestés", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    try {
      const avant = JSON.stringify(recu);
      const resultat = hote.calculer(requete);
      await fils[0]!.traiter();
      const lu = await resultat;
      expect(lu.etat).toBe("evalue");
      const t = lu.valeur?.tuiles[0];
      expect(lu.valeur?.revision).toBe(requete.revision);
      expect(t?.positions).toBeInstanceOf(Float64Array);
      expect(t?.indices).toBeInstanceOf(Uint32Array);
      const i = t?.echantillons.indexOf(0) ?? -1;
      expect(i).toBeGreaterThanOrEqual(0);
      expect(t?.positions[3 * i + 2]).toBe(0);
      expect(t?.echantillons.includes(12)).toBe(false);
      expect(JSON.stringify(recu)).toBe(avant);
    } finally {
      hote.arreter();
    }
  });

  it("refuse la substitution d'une position ou d'une altitude dans une lacune", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    try {
      const lacune = recu.profils.map((r, y) => r.map((q, x) => x === 2 && y === 2 ? { ...q, altitude: 0 } : q));
      const place = recu.profils.map((r, i) => i === 0 ? [...r].reverse() : r);
      for (const profils of [lacune, place]) {
        const attente = hote.calculer({ ...requete, recu: { ...recu, profils } });
        await fils[0]!.traiter();
        expect(await attente).toEqual(nonEvalue("recu-incompatible"));
      }
    } finally {
      hote.arreter();
    }
  });

  it("contrôle le plafond de points C3 avant d'ouvrir le Worker", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    const profils = recu.profils.map((r, i) => i === 0 ? Array.from({ length: PLAFOND_POINTS_TERRAIN_SITE + 1 }, () => r[0]!) : r);
    expect(await hote.calculer({ ...requete, recu: { ...recu, profils } })).toEqual(nonEvalue("plafond-points"));
    expect(fils).toHaveLength(0);
  });

  it("rejette un résultat périmé et laisse intact un travail courant face à une demande déjà périmée", async () => {
    const { requete } = dossier();
    const { hote, fils, changerRevision } = banc(lireTemoin);
    try {
      const ancienne = hote.calculer(requete);
      changerRevision("planche-2");
      await fils[0]!.traiter();
      expect(await ancienne).toEqual(nonEvalue("revision-perimee"));
      const courante = hote.calculer({ ...requete, revision: "planche-2" });
      expect(await hote.calculer(requete)).toEqual(nonEvalue("revision-perimee"));
      expect(fils[0]?.ferme).toBe(false);
      await fils[0]!.traiter();
      expect((await courante).etat).toBe("evalue");
    } finally {
      hote.arreter();
    }
  });

  it("arrête une demande remplacée ou annulée et écarte les réponses du Worker fermé", async () => {
    const { requete } = dossier();
    const { hote, fils } = banc(lireTemoin);
    try {
      const premiere = hote.calculer(requete);
      const nouvelle = hote.calculer(requete);
      expect(await premiere).toEqual(nonEvalue("annulee"));
      expect(fils[0]?.ferme).toBe(true);
      await fils[0]!.traiter();
      await fils[1]!.traiter();
      expect((await nouvelle).etat).toBe("evalue");
      const arret = new AbortController();
      const annulee = hote.calculer(requete, arret.signal);
      arret.abort();
      expect(await annulee).toEqual(nonEvalue("annulee"));
      expect(fils[1]?.ferme).toBe(true);
    } finally {
      hote.arreter();
    }
  });
});

describe("A10 · entrée de relief commune", () => {
  it("distingue le site absent de la version non attestée et ne prépare aucun relief dans ces états", async () => {
    expect(terrainSceneSansRecu(false)).toEqual({ etat: "site-non-renseigne", tuiles: null, positionnement: null });
    const { requete } = dossier();
    const { hote, fils } = banc();
    const r = await preparerTerrainSceneA10(hote, requete, { domaineQualifie: null }, null);
    expect(r.etat).toBe("version-numerique-non-attestee");
    expect(r.tuiles).toBe(null);
    expect(fils).toHaveLength(0);
  });

  it("affiche une version non attestée quand le reçu de même identité n'a pas de profils", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    for (const profils of [undefined, []]) {
      const sansProfils = { ...requete, recu: { ...recu, profils } };
      const r = await preparerTerrainSceneA10(hote, sansProfils, { domaineQualifie: null }, null);
      expect(r.etat).toBe("version-numerique-non-attestee");
      expect(r.tuiles).toBe(null);
    }
    expect(fils).toHaveLength(0);
  });

  it("affiche une version non attestée quand une coordonnée du reçu diverge", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    try {
      const profils = recu.profils.map((rang, i) =>
        i === 0 ? [...rang].reverse() : rang);
      const attente = preparerTerrainSceneA10(hote, { ...requete, recu: { ...recu, profils } }, { domaineQualifie: null }, null);
      await fils[0]!.traiter();
      const r = await attente;
      expect(r.etat).toBe("version-numerique-non-attestee");
      expect(r.tuiles).toBe(null);
    } finally {
      hote.arreter();
    }
  });

  it("relie l'état indisponible à l'absence du terrain dans K1", async () => {
    const { requete } = dossier();
    const { hote, fils } = banc();
    const contrat = { ...(requete.contrat as ContratK1), terrain: null };
    const r = await preparerTerrainSceneA10(hote, { ...requete, contrat }, { domaineQualifie: null }, null);
    if (r.etat !== "relief-indisponible") throw new Error(r.etat);
    expect(r.motif).toBe("terrain-absent");
    expect(r.tuiles).toBe(null);
    expect(fils).toHaveLength(0);
  });

  it("conserve le tuilage attesté et refuse des métadonnées d'une autre version", async () => {
    const { requete, recu } = dossier();
    const { hote, fils } = banc(lireTemoin);
    try {
      const qualification = {
        empreinteSite: recu.empreinteSite, versionId: recu.versionId, empreinteVersion: recu.empreinteVersion,
        source: "Terrain témoin", couverture: null, pasNatifMetres: null, precisionMetres: null, attribution: null,
      };
      for (const preuve of [qualification, { ...qualification, versionId: "autre" }]) {
        const attente = preparerTerrainSceneA10(hote, requete, { domaineQualifie: null }, preuve);
        await fils[0]!.traiter();
        const r = await attente;
        if (r.etat !== "evalue") throw new Error(r.etat);
        expect(r.tuiles[0]?.indices.length).toBeGreaterThan(0);
        expect(r.qualification).toEqual(preuve === qualification ? qualification : null);
        expect(r.positionnement?.etat).toBe("non-evalue");
      }
    } finally {
      hote.arreter();
    }
  });
});

it("SRC-4e : la surface lue par Source tient le même plafond de points que le relief de la Planche (SD-7)", () => {
  expect(PLAFOND_POINTS_SURFACE).toBe(PLAFOND_POINTS_TERRAIN_SITE);
});
