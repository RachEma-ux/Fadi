/**
 * Section « Texture » de la fiche Modifier d'une matière (famille F12, lot 5a, validation 111 ; maquette
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5a-matiere-texturee.png`). Montre ce que la matière porte : vignette,
 * taille réelle lue dans le fichier, pixels, poids et genre de l'image, licence, provenance, empreinte ; « Retirer la
 * texture » en un pas. Interface ≠ base de données : rien n'est fourni ici, tout vient de la matière et de son image.
 */
import { colorisNeutre, filtreCssColoris, imageDeTexture, type Materiau, type Modele, type TextureMatiere } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { adresseTexture } from "./bibliotheque-matieres-client";
import { adresseDerive } from "./textures-client";

/** Millimètres entiers, espace fine des milliers (« 1 200 »). */
const mm = (m: number) => Math.round(m * 1000).toLocaleString("fr-CH").replace(/[’']/g, " ");

/** Poids en Ko ou Mo. */
export const poidsOctets = (octets: number): string => (octets >= 1024 * 1024 ? `${(octets / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(octets / 1024))} Ko`);

/** Poids d'une image en data URI (octets décodés), en Ko ou Mo. */
export function poidsImage(dataUri: string): string {
  const b64 = dataUri.slice(dataUri.indexOf(",") + 1);
  const octets = Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
  return poidsOctets(octets);
}

/**
 * (F12, lot 5c) Image CSS d'une texture : la copie de la Planche, sinon la vignette servie par le serveur, avec l'image de
 * la bibliothèque en repli (une couche d'image illisible ne s'affiche pas, la suivante la remplace).
 */
export function imageCssTexture(modele: Modele, x: TextureMatiere): string {
  const img = imageDeTexture(modele, x);
  return img ? `url("${img}")` : `url("${adresseDerive(x.empreinte, "vignette", "webp")}"), url("${adresseTexture(x.empreinte)}")`;
}

/** Fond CSS d'une vignette de matière : l'image de sa texture sur sa couleur, ou la couleur seule. */
export function fondVignette(modele: Modele, x: Pick<Materiau, "couleur" | "texture" | "coloris">): React.CSSProperties {
  // (F12, lot 7b) Coloris : l'image partagée passe par le filtre CSS des réglages (le fond part de la couleur d'origine).
  const c = x.texture && x.coloris && !colorisNeutre(x.coloris) ? x.coloris : null;
  if (!x.texture) return { background: x.couleur };
  return { backgroundColor: c ? c.couleurOrigine : x.couleur, backgroundImage: imageCssTexture(modele, x.texture), backgroundSize: "cover", backgroundPosition: "center", ...(c ? { filter: filtreCssColoris(c) } : {}) };
}

export const tailleTexture = (x: TextureMatiere): string => `${mm(x.largeur)} × ${mm(x.hauteur)} mm`;

export function SectionTexture({ modele, matiere, lecture, onRetirer, children }: { modele: Modele; matiere: Materiau; lecture: boolean; onRetirer: () => void; children?: React.ReactNode }) {
  const x = matiere.texture;
  if (!x) return null;
  const img = imageDeTexture(modele, x);
  return (
    <section className="planche-textures-section" data-planche-texture={matiere.id}>
      <h5>{t("planche.textures.titre")}</h5>
      <span className="planche-textures-vignette" style={{ ...fondVignette(modele, matiere), backgroundSize: undefined, backgroundPosition: undefined }} role="img" aria-label={t("planche.textures.vignette", { nom: matiere.nom })} data-planche-texture-vignette {...(img ? {} : { "data-planche-texture-servie": "" })} />
      <dl className="planche-textures-fiche">
        <dt>{t("planche.textures.taille")}</dt>
        <dd data-planche-texture-taille><b>{tailleTexture(x)}</b> {matiere.bibliotheque ? <small>{t("planche.textures.taille-lue")}</small> : !matiere.parametrique && <small>{t("planche.textures.taille-saisie")}</small>}</dd>
        <dt>{t("planche.textures.image")}</dt>
        <dd data-planche-texture-image>{x.largeurPx} × {x.hauteurPx} px{img ? ` · ${poidsImage(img)}` : ""} · {x.type === "image/png" ? "PNG" : "JPEG"}</dd>
        <dt>{t("planche.textures.licence")}</dt>
        <dd data-planche-texture-licence>{x.licence}</dd>
        <dt>{t("planche.textures.provenance")}</dt>
        <dd data-planche-texture-provenance>
          {matiere.bibliotheque ? t("planche.textures.provenance-bibliotheque", { id: matiere.bibliotheque.id, version: String(matiere.bibliotheque.version) }) : t("planche.textures.provenance-modele")}
          {x.auteur && <> · {t("planche.textures.auteur", { auteur: x.auteur })}</>}
          {matiere.source && <> · {matiere.source}</>}
        </dd>
        <dt>{t("planche.textures.empreinte")}</dt>
        <dd><small data-planche-texture-empreinte={x.empreinte}>sha-256 {x.empreinte.slice(0, 4)}…{x.empreinte.slice(-4)} {t("planche.textures.empreinte-note")}</small></dd>
      </dl>
      {!lecture && (
        <div className="planche-textures-actions">
          {children}
          <button type="button" onClick={onRetirer} data-planche-texture-retirer>{t("planche.textures.retirer")}</button>
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.textures.note")}</p>
    </section>
  );
}
