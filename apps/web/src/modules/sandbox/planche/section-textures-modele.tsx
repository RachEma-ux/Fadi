/**
 * Section « Textures » d'Info modèle (famille F12, lot 6, mission M7 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot6a` à `6d`, validées par le coordinateur le 6.12.2026). Une ligne par
 * image employée par une matière : poids de la copie gardée dans la Planche, faces, état (copie entière, réduite, servie
 * par le serveur, manquante). « Réduire » une copie aux niveaux des dérivés du lot 5c, en un pas ; « Revenir à
 * l'original » plus tard. Relevé des textures manquantes avant un partage ou un export : il prévient, il ne bloque rien.
 * Interface ≠ base de données : aucune image n'est fournie ici, tout vient des matières et du serveur.
 */
import { SectionPliable } from "./section-pliable";
import { useEffect, useMemo, useState } from "react";
import {
  IMAGES_TEXTURES_MAX_PLANCHE,
  cleImageTexture,
  emploiMatieres,
  niveauxReduction,
  octetsDataUri,
  poidsImagesTextures,
  releveTextures,
  type Id,
  type Modele,
  type ReductionTexture,
  type TextureDuModele,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { imageTextureBibliotheque } from "./bibliotheque-matieres-client";
import { imageCssTexture } from "./section-texture";
import { lireTexture } from "./textures-client";

/** Octets en Ko ou Mo (virgule décimale). */
export function poids(octets: number): string {
  return octets >= 1024 * 1024 ? `${(octets / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}

/** Pixels « 2 048 × 1 024 px », espace fine des milliers. */
const px = (l: number, h: number) => `${l.toLocaleString("fr-CH").replace(/[’']/g, " ")} × ${h.toLocaleString("fr-CH").replace(/[’']/g, " ")} px`;

/** État d'une texture sans copie dans la Planche, d'après le serveur. */
export type EtatServeur = "verification" | "servie" | "manquante" | "non-verifiee";

/**
 * Le serveur connaît-il cette image (texture rangée au lot 5c, ou image de la bibliothèque des lots 2 et 5a) ? `null` hors
 * ligne : non vérifiée.
 */
export async function etatServeurTexture(empreinte: string): Promise<Exclude<EtatServeur, "verification">> {
  if (await lireTexture(empreinte)) return "servie";
  if (await imageTextureBibliotheque(empreinte)) return "servie";
  return typeof navigator !== "undefined" && navigator.onLine === false ? "non-verifiee" : "manquante";
}

/** États du serveur pour les textures sans copie du modèle (relus quand la liste change). */
export function useEtatsServeur(lignes: readonly TextureDuModele[]): Readonly<Record<string, EtatServeur>> {
  const sansCopie = lignes.filter((l) => !l.copie).map((l) => l.empreinte).join(",");
  const [etats, setEtats] = useState<Record<string, EtatServeur>>({});
  useEffect(() => {
    let vivant = true;
    const liste = sansCopie ? sansCopie.split(",") : [];
    setEtats(Object.fromEntries(liste.map((e) => [e, "verification" as const])));
    for (const e of liste)
      void etatServeurTexture(e).then((x) => {
        if (vivant) setEtats((avant) => ({ ...avant, [e]: x }));
      });
    return () => {
      vivant = false;
    };
  }, [sansCopie]);
  return etats;
}

/** Image réduite dans ce navigateur : même type que l'original, plus grand côté ramené au niveau choisi. */
export async function reduireImage(image: string, largeurPx: number, hauteurPx: number): Promise<string | null> {
  const type = /^data:(image\/(?:png|jpeg));/.exec(image)?.[1];
  if (!type) return null;
  try {
    const img = new Image();
    img.src = image;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = largeurPx;
    c.height = hauteurPx;
    const g = c.getContext("2d");
    if (!g) return null;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, largeurPx, hauteurPx);
    const r = c.toDataURL(type);
    return r.startsWith(`data:${type};`) ? r : null;
  } catch {
    return null;
  }
}

interface Proposition {
  readonly niveau: string;
  readonly pixels: ReductionTexture;
  readonly image: string | null;
}

export function SectionTexturesModele({
  modele,
  lecture,
  onReduire,
  onRevenir,
  onSelectionnerMatieres,
}: {
  modele: Modele;
  lecture: boolean;
  onReduire: (empreinte: string, image: string, pixels: ReductionTexture) => void;
  onRevenir: (empreinte: string) => void;
  /** Sélectionne les éléments de toutes les matières qui emploient l'image. */
  onSelectionnerMatieres: (ids: readonly Id[], empreinte: string) => void;
}) {
  const lignes = useMemo(() => releveTextures(modele, emploiMatieres(modele)), [modele]);
  const etats = useEtatsServeur(lignes);
  const [reduction, setReduction] = useState<{ readonly empreinte: string; readonly propositions: readonly Proposition[]; readonly choisi: number } | null>(null);
  const total = poidsImagesTextures(modele);
  // Le budget se compte en caractères de data URI (lot 5a) : la jauge le montre en octets décodés, comme les lignes.
  const octetsTotal = Object.values(modele.annotations?.textures ?? {}).reduce((s, x) => s + octetsDataUri(x.image), 0);
  const budget = Math.floor((IMAGES_TEXTURES_MAX_PLANCHE * 3) / 4);
  const ouvrirReduction = (l: TextureDuModele) => {
    const img = modele.annotations?.textures?.[cleImageTexture(l.empreinte)];
    if (!img) return;
    const niveaux = niveauxReduction(l.texture, img);
    setReduction({ empreinte: l.empreinte, propositions: niveaux.map((n) => ({ niveau: n.niveau, pixels: { largeurPx: n.largeurPx, hauteurPx: n.hauteurPx }, image: null })), choisi: 0 });
    // Poids calculés dans ce navigateur avant l'accord.
    niveaux.forEach((n, i) => {
      void reduireImage(img.image, n.largeurPx, n.hauteurPx).then((image) =>
        setReduction((r) => (r && r.empreinte === l.empreinte ? { ...r, propositions: r.propositions.map((p, j) => (j === i ? { ...p, image } : p)) } : r)),
      );
    });
  };
  if (lignes.length === 0) {
    return (
      <SectionPliable nom="textures" titre={t("planche.section.textures.titre")} resume={t("planche.section.textures.aucune")}>
        <p className="inspecteur-aide" data-planche-textures-modele="0">{t("planche.textures-modele.aucune")}</p>
      </SectionPliable>
    );
  }
  const etatDe = (l: TextureDuModele): { cle: string; classe: string; aide?: string } => {
    if (l.copie?.reduction) return { cle: "reduite", classe: "planche-textures-etat-reduite", aide: t("planche.textures-modele.etat.reduite", { px: String(Math.max(l.copie.reduction.largeurPx, l.copie.reduction.hauteurPx)) }) };
    if (l.copie) return { cle: "entiere", classe: "planche-textures-etat-ok" };
    const e = etats[l.empreinte] ?? "verification";
    return { cle: e, classe: e === "manquante" ? "planche-info-cote-alerte" : e === "servie" ? "planche-textures-etat-ok" : "" };
  };
  const choisie = reduction ? lignes.find((l) => l.empreinte === reduction.empreinte) : undefined;
  const manquantes = lignes.filter((l) => etatDe(l).cle === "manquante").length;
  return (
    <SectionPliable nom="textures" titre={t("planche.section.textures.titre")} alerte={manquantes > 0}
      resume={manquantes > 0 ? t(manquantes === 1 ? "planche.section.textures.manquante" : "planche.section.textures.manquantes", { n: String(manquantes) }) : t(lignes.length === 1 ? "planche.section.textures.un" : "planche.section.textures", { n: String(lignes.length) })}>
      <p data-planche-textures-jauge={total}>
        {t("planche.textures-modele.jauge", { poids: poids(octetsTotal), budget: poids(budget) })}
      </p>
      <span className="planche-textures-jauge" role="meter" aria-valuemin={0} aria-valuemax={IMAGES_TEXTURES_MAX_PLANCHE} aria-valuenow={total} aria-label={t("planche.textures-modele.jauge-nom")}>
        <i style={{ width: `${Math.min(100, (total / IMAGES_TEXTURES_MAX_PLANCHE) * 100)}%` }} />
      </span>
      <table className="planche-textures-modele" data-planche-textures-modele={lignes.length}>
        <thead>
          <tr>
            <th aria-label={t("planche.textures.titre")} />
            <th>{t("planche.textures-modele.col.matiere")}</th>
            <th>{t("planche.textures-modele.col.copie")}</th>
            <th>{t("planche.textures-modele.col.faces")}</th>
            <th>{t("planche.textures-modele.col.etat")}</th>
            <th aria-label={t("planche.textures-modele.col.actions")} />
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const e = etatDe(l);
            const x = l.texture;
            return (
              <tr key={l.empreinte} data-planche-texture-ligne={l.empreinte} data-planche-texture-etat={e.cle}>
                <td className={e.cle === "manquante" ? "planche-info-cote-alerte" : undefined}>
                  {/* Manquante : cadre pointillé barré (maquette 6a) ; sinon l'image sur la couleur de la matière. */}
                  <span
                    className={`planche-textures-vignette planche-textures-vignette-ligne${e.cle === "manquante" ? " planche-textures-vignette-manquante" : ""}`}
                    style={e.cle === "manquante" ? undefined : { backgroundColor: l.matieres[0]!.couleur, backgroundImage: imageCssTexture(modele, x) }}
                    role="img"
                    aria-label={t("planche.textures.vignette", { nom: l.matieres[0]!.nom })}
                  />
                </td>
                <td>
                  <b>{l.matieres.map((m) => m.nom).join(", ")}</b>
                  <small className="planche-textures-modele-detail">{px(x.largeurPx, x.hauteurPx)} · {x.type === "image/png" ? "PNG" : "JPEG"}</small>
                </td>
                <td data-planche-texture-copie={l.copie?.octets ?? ""}>{l.copie ? poids(l.copie.octets) : "—"}</td>
                <td>{l.faces + l.objets}</td>
                <td className={e.classe}>
                  {t(`planche.textures-modele.etat.${e.cle}` as "planche.textures-modele.etat.entiere", e.cle === "reduite" && l.copie?.reduction ? { px: String(Math.max(l.copie.reduction.largeurPx, l.copie.reduction.hauteurPx)) } : {})}
                  {!l.copie && e.cle === "servie" && <small className="planche-textures-modele-detail">{t("planche.textures-modele.etat.servie-aide")}</small>}
                  {e.cle === "manquante" && <small className="planche-textures-modele-detail">{t("planche.textures-modele.etat.manquante-aide")}</small>}
                </td>
                <td>
                  {!lecture && l.copie && !l.copie.reduction && niveauxReduction(x, modele.annotations?.textures?.[cleImageTexture(l.empreinte)]).length > 0 && (
                    <button type="button" onClick={() => ouvrirReduction(l)} data-planche-texture-reduire={l.empreinte}>{t("planche.textures-modele.reduire")}</button>
                  )}
                  {!lecture && l.copie?.reduction && (
                    <button type="button" onClick={() => onRevenir(l.empreinte)} data-planche-texture-original={l.empreinte}>{t("planche.textures-modele.original")}</button>
                  )}
                  {e.cle === "manquante" && (
                    <button type="button" onClick={() => onSelectionnerMatieres(l.matieres.map((x) => x.id), l.empreinte)} data-planche-texture-selectionner={l.empreinte}>{t("planche.textures-modele.selectionner")}</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {reduction && choisie && choisie.copie && (
        <div className="planche-textures-reduire" role="group" aria-label={t("planche.textures-modele.reduire-titre", { nom: choisie.matieres[0]!.nom })} data-planche-textures-reduire={reduction.empreinte}>
          <p>
            <b>{t("planche.textures-modele.reduire-titre", { nom: choisie.matieres[0]!.nom })}</b>
          </p>
          <p>{t("planche.textures-modele.reduire-image", { px: px(choisie.texture.largeurPx, choisie.texture.hauteurPx), poids: poids(choisie.copie.octets) })}</p>
          <div className="planche-debit-barre" role="radiogroup" aria-label={t("planche.textures-modele.reduire-cote")}>
            {reduction.propositions.map((p, i) => (
              <button
                key={p.niveau}
                type="button"
                role="radio"
                aria-checked={reduction.choisi === i}
                className={reduction.choisi === i ? "est-actif" : ""}
                onClick={() => setReduction({ ...reduction, choisi: i })}
                data-planche-textures-niveau={p.niveau}
              >
                {t("planche.textures-modele.niveau", { px: String(Math.max(p.pixels.largeurPx, p.pixels.hauteurPx)), poids: p.image ? poids(octetsDataUri(p.image)) : "…" })}
              </button>
            ))}
          </div>
          <p className="inspecteur-aide">{t("planche.textures-modele.reduire-note")}</p>
          <div className="planche-debit-barre">
            <button
              type="button"
              className="planche-bouton-principal"
              disabled={!reduction.propositions[reduction.choisi]?.image}
              onClick={() => {
                const p = reduction.propositions[reduction.choisi];
                if (p?.image) onReduire(reduction.empreinte, p.image, p.pixels);
                setReduction(null);
              }}
              data-planche-textures-reduire-ok
            >
              {t("planche.textures-modele.reduire")}
            </button>
            <button type="button" onClick={() => setReduction(null)}>{t("planche.textures-modele.fermer")}</button>
          </div>
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.textures-modele.note")}</p>
    </SectionPliable>
  );
}

/**
 * Relevé avant un partage (lien de consultation) ou un export du fichier .planche : textures manquantes et, à l'export,
 * textures sans copie dans le fichier. Il prévient, il ne bloque rien.
 */
export function AvisTexturesManquantes({ modele, genre, onVoir }: { modele: Modele; genre: "partage" | "export"; onVoir?: () => void }) {
  const lignes = useMemo(() => releveTextures(modele, emploiMatieres(modele)), [modele]);
  const etats = useEtatsServeur(lignes);
  const manquantes = lignes.filter((l) => !l.copie && etats[l.empreinte] === "manquante");
  const sansCopie = genre === "export" ? lignes.filter((l) => !l.copie && etats[l.empreinte] === "servie") : [];
  const nom = (l: TextureDuModele) => t("planche.textures-modele.avis.nom", { nom: l.matieres[0]!.nom, faces: String(l.faces + l.objets) });
  if (manquantes.length === 0 && sansCopie.length === 0) return null;
  return (
    <div data-planche-textures-avis={genre}>
      {sansCopie.length > 0 && (
        <p className="planche-textures-avis" data-planche-textures-sans-copie={sansCopie.length}>
          <b>{t("planche.textures-modele.avis.sans-copie", { n: String(sansCopie.length) })}</b> {sansCopie.map(nom).join(", ")}. {t("planche.textures-modele.avis.sans-copie-aide")}
        </p>
      )}
      {manquantes.length > 0 && (
        <p className="planche-textures-avis planche-info-cote-alerte" data-planche-textures-manquantes={manquantes.length}>
          <b>{t("planche.textures-modele.avis.manquantes", { n: String(manquantes.length) })}</b> {manquantes.map(nom).join(", ")}. {t(genre === "partage" ? "planche.textures-modele.avis.partage-aide" : "planche.textures-modele.avis.export-aide")}
          {onVoir && genre === "partage" && (
            <>
              {" "}
              <button type="button" onClick={onVoir} data-planche-textures-voir>{t("planche.textures-modele.avis.voir")}</button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
