/**
 * Section « Texture » de l'encart Modifier d'une matière (famille F12, lot 4 ; maquette F12.4a validée par Roch le
 * 5.12.2026). L'image choisie est rangée telle quelle par le serveur (empreinte SHA-256) ; la personne déclare sa taille
 * réelle, sa rotation, sa source et sa licence ; « Poser la texture » l'écrit dans la matière (annulable). Rien n'est
 * fourni par Fadi : sans image, la matière reste une couleur. Les dérivés (vignette, 1K, 2K, 4K ; WebP, KTX2) sont des
 * tâches du Compute Engine ; ce navigateur produit les WebP manquants en repli.
 */
import { useEffect, useState } from "react";
import { BORNES_TEXTURE, LICENCES_TEXTURE, ROTATIONS_TEXTURE, TYPES_IMAGE_TEXTURE, hauteurProportionnelle, tachesDerives, type ErreurTexture, type LicenceTexture, type Modele, type PixelsTexture, type RotationTexture } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { adresseDerive, deposerDerive, deposerImage, lireOriginal, lireTexture, type TextureLue } from "./textures-client";
import { produireManquants } from "./producteur-derives";

export type ResultatPoseTexture = ErreurTexture | "absente" | null;

interface ImageChoisie {
  readonly empreinte: string;
  readonly nom: string;
  readonly pixels: PixelsTexture;
}

const mm = (m: number): string => String(Math.round(m * 10000) / 10);
const metres = (s: string): number => {
  const v = Number(s.trim().replace(",", "."));
  return s.trim() === "" || !Number.isFinite(v) ? Number.NaN : v / 1000;
};

/** Dérivés prêts / attendus (WebP et KTX2), pour l'état montré sous l'image. */
export function bilanDerives(lue: TextureLue): { readonly prets: number; readonly total: number } {
  const total = tachesDerives(lue.empreinte, lue.pixels).length;
  return { prets: lue.derives.filter((d) => d.etat === "pret").length, total };
}

export function SectionTexture({ modele, id, onPoser }: { modele: Modele; id: string; onPoser: (brut: unknown | null) => ResultatPoseTexture }) {
  const m = modele.annotations?.materiaux[id];
  const tx = m?.texture;
  const [image, setImage] = useState<ImageChoisie | null>(tx ? { empreinte: tx.image, nom: tx.nomFichier, pixels: tx.pixels } : null);
  const [lue, setLue] = useState<TextureLue | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [largeur, setLargeur] = useState(tx ? mm(tx.largeur) : "");
  const [hauteur, setHauteur] = useState(tx ? mm(tx.hauteur) : "");
  const [lier, setLier] = useState(tx ? Math.abs(hauteurProportionnelle(tx.largeur, tx.pixels) - tx.hauteur) < 1e-6 : true);
  const [rotation, setRotation] = useState<RotationTexture>(tx?.rotation ?? 0);
  const [source, setSource] = useState(tx?.source ?? "");
  const [licence, setLicence] = useState<LicenceTexture | "">(tx?.licence ?? "");
  const [precision, setPrecision] = useState(tx?.precisionLicence ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // État des dérivés de l'image citée (lu au serveur ; hors ligne, la couleur reste le repli).
  useEffect(() => {
    if (!image) return setLue(null);
    let vivant = true;
    void lireTexture(image.empreinte).then((x) => vivant && setLue(x));
    return () => {
      vivant = false;
    };
  }, [image]);
  useEffect(() => () => {
    if (apercu) URL.revokeObjectURL(apercu);
  }, [apercu]);

  const hauteurLiee = (l: string, px: PixelsTexture | undefined = image?.pixels) => {
    const v = metres(l);
    return px && v > 0 ? mm(hauteurProportionnelle(v, px)) : "";
  };

  const choisir = async (f: File | undefined) => {
    if (!f) return;
    setErreur(null);
    setNote(null);
    setEnvoi(true);
    const r = await deposerImage(f);
    setEnvoi(false);
    if ("refus" in r) return setErreur(t(`planche.textures.refus.${r.refus}` as CleMessage, { cote: String(BORNES_TEXTURE.cote), mo: String(BORNES_TEXTURE.octets / 1024 / 1024) }));
    setApercu(URL.createObjectURL(f));
    setImage({ empreinte: r.empreinte, nom: r.nom || f.name, pixels: r.pixels });
    setLue(r);
    if (lier) setHauteur(hauteurLiee(largeur, r.pixels));
    // Repli du Compute Engine : ce navigateur produit les WebP manquants, puis relit l'état.
    void produireManquants(r, { lireOriginal, deposer: (e, x, o, p) => deposerDerive(e, x.niveau, x.format, o, p) }).then(async (n) => {
      if (n > 0) {
        const x = await lireTexture(r.empreinte);
        if (x) setLue(x);
      }
    });
  };

  const poser = () => {
    if (!image) return;
    const brut = { image: image.empreinte, nomFichier: image.nom, pixels: image.pixels, largeur: metres(largeur), hauteur: metres(hauteur), rotation, source, licence, ...(licence === "autre" ? { precisionLicence: precision } : {}) };
    const e = onPoser(brut);
    setErreur(e ? t(`planche.textures.erreur.${e}` as CleMessage) : null);
    setNote(e ? null : t("planche.textures.posee"));
  };

  if (!m) return null;
  const vignette = lue?.derives.some((d) => d.niveau === "vignette" && d.format === "webp" && d.etat === "pret") ? adresseDerive(lue.empreinte, "vignette", "webp") : null;
  const bilan = lue ? bilanDerives(lue) : null;
  return (
    <fieldset className="planche-textures" data-planche-matieres-texture={id}>
      <legend>
        <b>{t("planche.textures.titre")}</b> <span className="inspecteur-aide">{t("planche.textures.facultative")}</span>
      </legend>
      <div className="planche-textures-image">
        <span className="planche-textures-apercu" style={{ background: m.couleur }} aria-hidden="true">
          {(apercu ?? vignette) && <img src={apercu ?? vignette ?? undefined} alt="" />}
        </span>
        <div>
          {image ? (
            <p data-planche-texture-fichier>
              <b>{image.nom}</b> · {t("planche.textures.pixels", { l: String(image.pixels.largeur), h: String(image.pixels.hauteur) })}
            </p>
          ) : (
            <p className="inspecteur-aide">{t("planche.textures.aucune")}</p>
          )}
          <label className="planche-textures-choisir">
            {envoi ? t("planche.textures.envoi") : t(image ? "planche.textures.changer" : "planche.textures.choisir")}
            <input type="file" accept={TYPES_IMAGE_TEXTURE.join(",")} disabled={envoi} onChange={(e) => void choisir(e.target.files?.[0])} data-planche-texture-choisir />
          </label>
          {bilan && (
            <p className="inspecteur-aide" data-planche-texture-derives>
              {t("planche.textures.derives", { prets: String(bilan.prets), total: String(bilan.total) })}
            </p>
          )}
        </div>
      </div>
      {image && (
        <>
          <div className="planche-matieres-rangee">
            <label>
              {t("planche.textures.largeur")} <input value={largeur} onChange={(e) => { setLargeur(e.target.value); if (lier) setHauteur(hauteurLiee(e.target.value)); }} inputMode="decimal" size={6} data-planche-texture-largeur /> mm
            </label>
            <label>
              {t("planche.textures.hauteur")} <input value={hauteur} onChange={(e) => setHauteur(e.target.value)} disabled={lier} inputMode="decimal" size={6} data-planche-texture-hauteur /> mm
            </label>
            <label>
              <input type="checkbox" checked={lier} onChange={(e) => { setLier(e.target.checked); if (e.target.checked) setHauteur(hauteurLiee(largeur)); }} data-planche-texture-lier /> {t("planche.textures.lier")}
            </label>
          </div>
          <div className="planche-matieres-rangee" role="radiogroup" aria-label={t("planche.textures.rotation")}>
            <span>{t("planche.textures.rotation")}</span>
            {ROTATIONS_TEXTURE.map((r) => (
              <label key={r}>
                <input type="radio" name={`texture-rotation-${id}`} checked={rotation === r} onChange={() => setRotation(r)} data-planche-texture-rotation={r} /> {r}°
              </label>
            ))}
          </div>
          <label>
            {t("planche.textures.source")} <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={BORNES_TEXTURE.source} placeholder={t("planche.textures.source.aide")} autoComplete="off" data-planche-texture-source />
          </label>
          <div className="planche-matieres-rangee">
            <label>
              {t("planche.textures.licence")}{" "}
              <select value={licence} onChange={(e) => setLicence(e.target.value as LicenceTexture | "")} data-planche-texture-licence>
                <option value="">{t("planche.textures.licence.choisir")}</option>
                {LICENCES_TEXTURE.map((l) => (
                  <option key={l} value={l}>{t(`planche.textures.licence.${l}` as CleMessage)}</option>
                ))}
              </select>
            </label>
            {licence === "autre" && (
              <label>
                {t("planche.textures.precision")} <input value={precision} onChange={(e) => setPrecision(e.target.value)} maxLength={BORNES_TEXTURE.precision} autoComplete="off" data-planche-texture-precision />
              </label>
            )}
          </div>
          {erreur && <p className="planche-erreur" role="alert">{erreur}</p>}
          {note && <p className="inspecteur-aide" role="status">{note}</p>}
          <p>
            <button type="button" onClick={poser} data-planche-texture-poser>{t("planche.textures.poser")}</button>{" "}
            {tx && <button type="button" onClick={() => { const e = onPoser(null); if (!e) { setImage(null); setApercu(null); setNote(t("planche.textures.retiree")); } }} data-planche-texture-retirer>{t("planche.textures.retirer")}</button>}
          </p>
        </>
      )}
      {!image && erreur && <p className="planche-erreur" role="alert">{erreur}</p>}
      <p className="inspecteur-aide">{t("planche.textures.note")}</p>
    </fieldset>
  );
}
