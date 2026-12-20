// Chargé par la recette dans une page isolée, jamais par l'application.
import { Mesh, type Scene } from "three";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite } from "@parcours/geodata-model";
import { depuisDessin } from "@parcours/sandbox-planche-model";
import { FORMAT_K1, UNITES_K1, type ContratK1 } from "../src/lib/contrats-projet/contrat-geodata-k1";
import { preparerTerrainSceneA10 } from "../src/lib/contrats-projet/terrain-scene-a10";
import { HoteTuilageK1, type DemandeTuilageK1 } from "../src/lib/contrats-projet/tuilage-k1";
import type { RecuTerrainNumeriqueK1 } from "../src/lib/contrats-projet/tuilage-k1-traitements";
import { Scene3D } from "../src/modules/atelier/nouveau/vue3d/scene3d";
import { NAVIGATION_DEFAUT } from "../src/modules/sandbox/etat-ui";
import { VuePlanche } from "../src/modules/sandbox/planche/vue-planche";

function donneesTemoin(): { requete: DemandeTuilageK1; recu: RecuTerrainNumeriqueK1 } {
  const emplacement = { longitude: 6.6323, latitude: 46.5191, nord: 30 };
  const origine = { lon: emplacement.longitude, lat: emplacement.latitude };
  const maintenant = new Date("2026-11-27T10:00:00Z");
  const lecture = assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine },
    maintenant, unites: null, fiche: null, prix: null, terrain: null, services: null,
  });
  const enveloppe = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
  if (!enveloppe.ok) throw new Error(enveloppe.erreur);
  const site = enveloppe.enveloppe;
  const source = { versionId: "temoin-a10", empreinteVersion: "a".repeat(64), produit: "MNT", systemeVertical: "vertical-temoin" } as const;
  const profils = [0, 1].map((y) => [0, 1].map((x) => {
    const [lon, lat] = depuisDessin(emplacement, x, y);
    return { lon, lat, altitude: x + y };
  }));
  const contrat: ContratK1 = {
    format: FORMAT_K1, site, contexte: [],
    repere: { origine, nord: emplacement.nord, zero: 0, systemeVertical: source.systemeVertical, crs: "EPSG:4326", axes: "lon-lat", unites: UNITES_K1 },
    terrain: { ...source, profils: profils.map((rang) => rang.map(({ lon, lat }) => ({ lon, lat, couverte: true }))) },
  };
  const recu: RecuTerrainNumeriqueK1 = { ...source, empreinteSite: site.empreinte, profils };
  return {
    recu,
    requete: {
      revision: "scene-a10", contrat, recu,
      portee: { empreinteSite: site.empreinte, versionsAutorisees: [source] },
      demande: { cellulesParTuile: 1, tuiles: [{ colonne: 0, ligne: 0, pas: 1 }] },
    },
  };
}

async function observerRemplacement(travailleur: string) {
  const { requete, recu } = donneesTemoin();
  const urlWorker = URL.createObjectURL(new Blob([travailleur], { type: "text/javascript" }));
  const hote = new HoteTuilageK1({
    delaiMs: 30000, revisionCourante: () => requete.revision,
    creerWorker: () => new Worker(urlWorker, { type: "module" }),
    lireRecu: (brut) => brut as RecuTerrainNumeriqueK1,
  });
  const zone = document.createElement("div");
  const toile = document.createElement("canvas");
  zone.style.width = "420px";
  zone.style.height = "320px";
  document.body.append(zone, toile);
  const planche = new VuePlanche(zone, {
    evenement: () => {},
    outilCamera: () => null,
    navigation: () => NAVIGATION_DEFAUT,
  });
  const atelier = new Scene3D(toile);
  try {
    const moteurAtelier = await atelier.initialiser(false);
    atelier.redimensionner(420, 320);
    // Observation des scènes effectives, confinée au banc. Aucun point d'entrée de test dans l'application.
    const scenes: Scene[] = [Reflect.get(planche, "scene") as Scene, atelier.scene];
    const bases = scenes.map((scene) => new Set(scene.children));
    const reliefs = () => scenes.map((scene, i) =>
      scene.children.filter((o): o is Mesh => o instanceof Mesh && !bases[i]!.has(o)));

    const evaluation = await preparerTerrainSceneA10(hote, requete, { domaineQualifie: null }, null);
    if (evaluation.etat !== "evalue") throw new Error(evaluation.etat);
    planche.poserRelief(evaluation.tuiles);
    atelier.poserRelief(evaluation.tuiles);
    const poses = reliefs();
    let geometriesLiberees = 0;
    for (const mesh of poses.flat()) {
      mesh.geometry.addEventListener("dispose", () => { geometriesLiberees++; });
    }
    const installes = poses.map((groupe) => groupe.length);
    const indices = poses.map((groupe) => groupe[0]?.geometry.getIndex()?.count ?? 0);

    // La même version avec les coordonnées d'un profil inversées est rejetée par le Worker.
    const profils = recu.profils.map((rang, i) => i === 0 ? [...rang].reverse() : rang);
    const refus = await preparerTerrainSceneA10(hote, { ...requete, recu: { ...recu, profils } }, { domaineQualifie: null }, null);
    planche.poserRelief(refus.tuiles);
    atelier.poserRelief(refus.tuiles);
    return {
      moteurAtelier, installes, indices, etat: refus.etat, geometriesLiberees,
      restants: reliefs().map((groupe) => groupe.length),
      retires: poses.flat().every((mesh) => mesh.parent === null),
    };
  } finally {
    atelier.liberer();
    planche.detruire();
    hote.arreter();
    URL.revokeObjectURL(urlWorker);
    zone.remove();
    toile.remove();
  }
}

Object.assign(window, { observerRemplacementA10: observerRemplacement });
