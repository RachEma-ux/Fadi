import { donneesPourImpression, encombrementImpression, epaisseursImpression, type CibleImpression, type Modele, type Triplet } from "@parcours/sandbox-planche-model";

export interface DemandeImpression {
  readonly modele: Modele;
  readonly cibles: "tout" | readonly CibleImpression[];
  readonly plateauMm: Triplet;
  readonly echelle: number;
  readonly seuilMm: number;
}

function calculerImpression(a: DemandeImpression, signaler: (phase: "maillage" | "rayons") => void) {
  signaler("maillage");
  const donnees = donneesPourImpression(a.modele, a.cibles);
  const { maillages } = donnees;
  const encombrement = encombrementImpression(maillages, a.plateauMm, a.echelle);
  signaler("rayons");
  const parois = encombrement.ok ? epaisseursImpression(maillages, a.echelle, a.seuilMm) : null;
  return { ...donnees, encombrement, parois };
}

export type ReponseImpression =
  | { readonly genre: "maillage" | "rayons" }
  | { readonly genre: "fini"; readonly rapport: ReturnType<typeof calculerImpression> };

self.onmessage = (e: MessageEvent<DemandeImpression>) => {
  const rapport = calculerImpression(e.data, (genre) => self.postMessage({ genre } satisfies ReponseImpression));
  self.postMessage({ genre: "fini", rapport } satisfies ReponseImpression);
};
