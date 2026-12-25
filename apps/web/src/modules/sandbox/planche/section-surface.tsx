/**
 * Section « Rugosité et relief » de la fiche Modifier d'une matière (FAB-176, visa du 25.12.2026), pliée par défaut, sous la
 * section Texture. La valeur saisie et les retraits partent avec « Enregistrer », en un pas. Rien n'est proposé : sans
 * valeur ni image, la matière est « non évaluée » et reste mate dans la présentation.
 */
import { useState } from "react";
import { estRugosite, IMAGES_MATIERE, nombreImagesSurface, SENS_RELIEF, type CleImageSurface, type Materiau, type SensRelief, type SurfaceMatiere } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { lireNombre } from "./BarreReperes";
import { adresseTexture } from "./bibliotheque-matieres-client";
import { SectionPliable } from "./section-pliable";
import { tailleTexture } from "./section-texture";
import { adresseDerive } from "./textures-client";

const nombre = (x: number) => x.toLocaleString(NOMBRES, { maximumFractionDigits: 2 });

/** Jour de lecture à la source (AAAA-MM-JJ), écrit comme la date du fichier : « 25.12.2026 ». */
export const jourLu = (jour: string): string => jour.split("-").map(Number).reverse().join(".");

/** « Rugosité 0,4 », « 3 images » ou « Non évalué ». */
export function resumeSurface(s: SurfaceMatiere | undefined): string {
  const n = nombreImagesSurface(s);
  const valeur = s?.rugosite !== undefined && !s.imageRugosite ? t("planche.surface.rugosite-valeur", { v: nombre(s.rugosite) }) : "";
  const images = n ? t(n > 1 ? "planche.surface.images" : "planche.surface.image", { n: String(n) }) : "";
  const metal = s?.metal && !s.imageMetal ? t("planche.surface.imageMetal") : "";
  return [valeur, images, metal].filter(Boolean).join(" · ") || t("planche.surface.non-evalue");
}

/** Ce qu'une matière de la Bibliothèque déclare, en un mot par donnée (« Rugosité, relief ») ; vide sans rien. */
export function contenuSurface(s: SurfaceMatiere | undefined): string {
  const mots = [
    ...(s?.rugosite !== undefined || s?.imageRugosite ? [t("planche.surface.imageRugosite")] : []),
    ...(s?.imageRelief ? [t("planche.surface.relief")] : []),
    ...(s?.imageCreux ? [t("planche.surface.imageCreux")] : []),
    ...(s?.metal || s?.imageMetal ? [t("planche.surface.imageMetal")] : []),
  ];
  return mots.map((m, i) => (i ? m.toLowerCase() : m)).join(", ");
}

export interface SaisieSurface {
  readonly rugosite: string;
  readonly surface: SurfaceMatiere;
  readonly changer: (rugosite: string, surface: SurfaceMatiere) => void;
  /** Surface à enregistrer ; `null` = aucune ; « illisible » si la valeur n'est pas un nombre de 0 à 1. */
  readonly lue: SurfaceMatiere | null | "illisible";
}

/** Saisie en cours : rien n'est écrit avant « Enregistrer ». */
export function useSaisieSurface(matiere: Materiau): SaisieSurface {
  const [saisie, setSaisie] = useState({ rugosite: matiere.surface?.rugosite === undefined ? "" : nombre(matiere.surface.rugosite), surface: matiere.surface ?? {} });
  const { rugosite: _, ...images } = saisie.surface;
  const v = lireNombre(saisie.rugosite);
  // Une valeur non retouchée garde toutes ses décimales.
  const avant = matiere.surface?.rugosite;
  const valeur = avant !== undefined && saisie.rugosite === nombre(avant) ? avant : v;
  const lue = saisie.rugosite.trim() === "" ? images : estRugosite(valeur) ? { ...images, rugosite: valeur } : "illisible";
  return { ...saisie, changer: (rugosite, surface) => setSaisie({ rugosite, surface }), lue: lue === "illisible" || Object.keys(lue).length ? lue : null };
}

export function SectionSurface({ matiere, saisie }: { matiere: Materiau; saisie: SaisieSurface }) {
  const { rugosite, surface, changer } = saisie;
  const retirer = (k: CleImageSurface) => {
    const { [k]: _, ...reste } = surface;
    const { sensRelief: _s, ...sansSens } = reste;
    const { metal: _m, ...sansMetal } = reste;
    changer(rugosite, k === "imageRelief" ? sansSens : k === "imageMetal" ? sansMetal : reste);
  };
  const resume = saisie.lue === "illisible" ? t("planche.matieres.erreur.surface") : resumeSurface(saisie.lue ?? undefined);
  return (
    <SectionPliable nom="matiere-surface" titre={t("planche.surface.titre")} resume={resume} alerte={saisie.lue === "illisible"}>
      <div className="planche-surface" data-planche-surface={matiere.id}>
        {IMAGES_MATIERE.map((k) => {
          const image = surface[k];
          // Le métal ne se saisit pas : il n'est montré que si un fichier importé l'a déclaré.
          if (k === "imageMetal" && !image && surface.metal === undefined) return null;
          return (
            <div key={k} className="planche-surface-champ" data-planche-surface-champ={k}>
              <div className="planche-surface-tete">
                {image && <span className="planche-surface-vignette" style={{ backgroundImage: `url("${adresseDerive(image.empreinte, "vignette", "webp")}"), url("${adresseTexture(image.empreinte)}")` }} aria-hidden="true" />}
                <div>
                  <b>{t(`planche.surface.${k}`)}</b>
                  {image ? <small>{nombre(image.largeurPx)} × {nombre(image.hauteurPx)} px</small> : k === "imageMetal" ? <small>{nombre(surface.metal!)}</small> : !(k === "imageRugosite" && rugosite.trim()) && <small>{t("planche.surface.non-evalue")}</small>}
                </div>
              </div>
              {k === "imageRugosite" && !image && (
                <>
                  <label>
                    {t("planche.surface.valeur")} <input value={rugosite} onChange={(e) => changer(e.target.value, surface)} inputMode="decimal" size={5} autoComplete="off" aria-invalid={saisie.lue === "illisible"} data-planche-surface-rugosite />
                  </label>
                  <p className="inspecteur-aide">{t("planche.surface.aide")}</p>
                </>
              )}
              {k === "imageRelief" && image && (
                <label>
                  {t("planche.surface.sens")}{" "}
                  <select value={surface.sensRelief} onChange={(e) => changer(rugosite, { ...surface, sensRelief: e.target.value as SensRelief })} data-planche-surface-sens>
                    {SENS_RELIEF.map((s) => <option key={s} value={s}>{t(`planche.surface.sens.${s}`)}</option>)}
                  </select>
                </label>
              )}
              {(image || k === "imageMetal") && <button type="button" onClick={() => retirer(k)} data-planche-surface-retirer={k}>{t("planche.surface.retirer")}</button>}
            </div>
          );
        })}
        <p className="inspecteur-aide">{matiere.texture ? t("planche.surface.taille", { taille: tailleTexture(matiere.texture) }) : t("planche.surface.sans-texture")}</p>
        {matiere.lueLe && <p className="inspecteur-aide" data-planche-surface-lue>{t("planche.surface.lue-le", { date: jourLu(matiere.lueLe) })}</p>}
        <p className="inspecteur-aide">{t("planche.surface.note")}</p>
      </div>
    </SectionPliable>
  );
}
