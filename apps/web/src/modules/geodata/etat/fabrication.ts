import { memeComposition, type Composition } from "@parcours/geodata-model";
import type { CarteRecue } from "../client";

type Mode = "laser" | "impression";
type Motif = "site" | "droits" | "echelle" | "profil" | "raccord" | "contours" | "terrain"
  | "couverture" | "controle" | "plateau" | "epaisseurs";
type Controle = { readonly ok: false; readonly motif: Motif } | {
  readonly ok: true; readonly empreinteSite: string; readonly mode: Mode; readonly echelle: number;
  readonly source: { readonly versionId: string }; readonly dimensionsMm: readonly number[];
  readonly contours?: { readonly exterieurs: number; readonly interieurs: number };
};

/** Vue en lecture seule fournie par l'hôte pour une composition figée. */
export interface BilanFabrication {
  readonly carteId: string;
  readonly revision: number;
  readonly composition: Composition;
  readonly site: { readonly nom: string; readonly empreinte: string } | null;
  readonly laser?: Controle;
  readonly impression?: Controle;
  readonly profil?: string;
  readonly produit?: "MNT" | "MNS";
  readonly systemeVertical?: string;
  readonly plateauMm?: readonly number[];
}

export function bilanCourant(bilan: BilanFabrication | undefined, carte: Pick<CarteRecue, "id" | "revision" | "composition"> | null,
  affichee: Composition, enregistree: boolean): BilanFabrication | null {
  if (!bilan || !carte || !enregistree || bilan.carteId !== carte.id || bilan.revision !== carte.revision
    || !memeComposition(bilan.composition, carte.composition) || !memeComposition(bilan.composition, affichee)) return null;
  return bilan;
}

export function controleCourant(bilan: BilanFabrication | null, mode: Mode): Controle {
  if (!bilan?.site?.empreinte) return { ok: false, motif: "site" };
  const c = bilan[mode];
  if (!c) return { ok: false, motif: "raccord" };
  if (!c.ok) return c;
  if (c.mode !== mode || c.empreinteSite !== bilan.site.empreinte || !c.source.versionId
    || !Number.isFinite(c.echelle) || c.echelle <= 0 || c.dimensionsMm.length !== (mode === "laser" ? 2 : 3)
    || !Array.from(c.dimensionsMm).every(x => Number.isFinite(x) && x > 0)) return { ok: false, motif: "controle" };
  return c;
}
