/**
 * Choix d'une image pour une matière (famille F12, O71 ; maquette `f12-image-et-balises`, visa du 25.12.2026). Rien n'est
 * proposé : la largeur réelle et la licence sont saisies ; la hauteur suit les proportions de l'image. « Enregistrer » (de
 * la fiche Modifier) dépose l'image et change la matière en un pas ; rien n'est envoyé avant.
 */
import { useEffect, useRef, useState } from "react";
import { BORNES_ORIGINAL_TEXTURE, TEXTE_TEXTURE_MAX, type Materiau, type TextureMatiere, type UniteSaisie } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { ChampUnite } from "./champ-unite";
import { preparerImage, type ImagePreparee, type RefusImage } from "./image-deposee";
import { lireLongueurUnite } from "./panneau-accrochage";
import { poidsOctets } from "./section-texture";

/** Ce que « Enregistrer » dépose : l'image préparée, sa texture et sa source. */
export interface DepotImage {
  readonly preparee: ImagePreparee;
  readonly texture: TextureMatiere;
  readonly source: string;
}

const nombre = (x: number) => x.toLocaleString(NOMBRES);
const UNITE: UniteSaisie = "mm";

/** Phrase d'un refus, avec le nom du fichier choisi. */
export function texteRefusImage(nom: string, r: RefusImage | { readonly refus: "reseau" }): string {
  const max = nombre(BORNES_ORIGINAL_TEXTURE.cote);
  if (r.refus === "cote") return t("planche.textures.refus.cote", { nom, px: nombre(r.px), max });
  if (r.refus === "lourde") return t("planche.textures.refus.lourde", { nom, poids: poidsOctets(r.octets) });
  return t(`planche.textures.refus.${r.refus}`, { nom });
}

export interface ChoixImage {
  readonly preparee: ImagePreparee | null;
  readonly apercu: string | null;
  readonly refus: string | null;
  readonly enLecture: boolean;
  readonly largeur: string;
  readonly licence: string;
  readonly auteur: string;
  readonly source: string;
  readonly saisir: (champ: "largeur" | "licence" | "auteur" | "source", v: string) => void;
  readonly choisir: (f: File) => void;
  readonly retirer: () => void;
  readonly refuser: (texte: string | null) => void;
  /** Hauteur réelle (m) selon l'image ; `null` tant que la largeur n'est pas lisible. */
  readonly hauteur: number | null;
  /** Dépôt complet ; `null` sans image, ou tant que la largeur ou la licence manque. */
  readonly depot: DepotImage | null;
}

/** Image en cours de choix pour une matière : rien n'est gardé après la fermeture de la fiche. */
export function useChoixImage(matiere: Materiau): ChoixImage {
  // La source d'une épaisseur déclarée est montrée : la remplacer reste un choix de la personne.
  const vide = { largeur: "", licence: "", auteur: "", source: matiere.epaisseur !== undefined ? matiere.source ?? "" : "" };
  const [preparee, setPreparee] = useState<ImagePreparee | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [enLecture, setEnLecture] = useState(false);
  const [saisie, setSaisie] = useState(vide);
  const tour = useRef(0);
  useEffect(() => {
    if (!preparee) return setApercu(null);
    const u = URL.createObjectURL(preparee.fichier);
    setApercu(u);
    return () => URL.revokeObjectURL(u);
  }, [preparee]);
  const largeur = lireLongueurUnite(saisie.largeur, UNITE, ",");
  const hauteur = preparee && largeur !== null && largeur > 0 ? (largeur * preparee.hauteurPx) / preparee.largeurPx : null;
  const licence = saisie.licence.trim();
  return {
    preparee,
    apercu,
    refus,
    enLecture,
    ...saisie,
    saisir: (champ, v) => setSaisie((s) => ({ ...s, [champ]: v })),
    choisir: (f) => {
      // Seul le dernier fichier choisi compte ; un refus garde l'image et la saisie d'avant.
      const n = ++tour.current;
      setEnLecture(true);
      setRefus(null);
      void preparerImage(f)
        .catch((): RefusImage => ({ refus: "illisible" }))
        .then((r) => {
          if (n !== tour.current) return;
          setEnLecture(false);
          if ("refus" in r) setRefus(texteRefusImage(f.name, r));
          else setPreparee(r);
        });
    },
    retirer: () => {
      tour.current++;
      setEnLecture(false);
      setPreparee(null);
      setRefus(null);
      setSaisie(vide);
    },
    refuser: setRefus,
    hauteur,
    depot:
      preparee && largeur !== null && hauteur !== null && licence
        ? {
            preparee,
            texture: { empreinte: preparee.empreinte, largeur, hauteur, licence, ...(saisie.auteur.trim() ? { auteur: saisie.auteur.trim() } : {}), largeurPx: preparee.largeurPx, hauteurPx: preparee.hauteurPx, type: preparee.type },
            source: saisie.source.trim(),
          }
        : null,
  };
}

/** Bouton qui ouvre le sélecteur de fichier du système. */
export function BoutonImage({ choix, texte, desactive }: { choix: ChoixImage; texte: string; desactive: boolean }) {
  const champ = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <button type="button" disabled={desactive || choix.enLecture} onClick={() => champ.current?.click()} data-planche-texture-choisir>{texte}</button>
      <input
        ref={champ}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        data-planche-texture-fichier
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) choix.choisir(f);
        }}
      />
    </>
  );
}

/** Refus ou lecture en cours ; quand la matière a déjà une texture, un refus dit qu'elle est gardée. */
export function EtatImage({ choix, garde }: { choix: ChoixImage; garde: boolean }) {
  if (choix.enLecture) return <p role="status" data-planche-texture-lecture>{t("planche.textures.lecture")}</p>;
  if (!choix.refus) return null;
  return <p className="planche-textures-refus" role="alert" data-planche-texture-refus>{choix.refus}{garde ? ` ${t("planche.textures.gardee")}` : ""}</p>;
}

/** Matière sans texture : choisir une image, ou aller à la Bibliothèque. */
export function SansTexture({ choix, onBibliotheque }: { choix: ChoixImage; onBibliotheque: () => void }) {
  return (
    <section className="planche-textures-section" data-planche-texture-aucune>
      <h5>{t("planche.textures.titre")}</h5>
      {choix.refus || choix.enLecture ? <EtatImage choix={choix} garde={false} /> : <p className="inspecteur-aide">{t("planche.textures.aucune")}</p>}
      <div className="planche-textures-actions">
        <BoutonImage choix={choix} texte={t(choix.refus ? "planche.textures.choisir-autre" : "planche.textures.choisir")} desactive={false} />
        <button type="button" onClick={onBibliotheque} data-planche-texture-bibliotheque>{t("planche.textures.ouvrir-bibliotheque")}</button>
      </div>
      <p className="inspecteur-aide">{t("planche.textures.bornes")}</p>
    </section>
  );
}

/** Image choisie : vignette, taille réelle, licence, auteur et source. */
export function ImageChoisie({ choix, garde, occupe }: { choix: ChoixImage; garde: boolean; occupe: boolean }) {
  const x = choix.preparee;
  if (!x) return null;
  const texte = (champ: "licence" | "auteur" | "source", requis = false) => (
    <label className="planche-textures-champ">
      {t(`planche.textures.champ.${champ}`)}
      <input value={choix[champ]} disabled={occupe} required={requis} maxLength={TEXTE_TEXTURE_MAX} autoComplete="off" onChange={(e) => choix.saisir(champ, e.target.value)} {...{ [`data-planche-texture-champ-${champ}`]: "" }} />
    </label>
  );
  return (
    <section className="planche-textures-section" data-planche-texture-choisie>
      <h5>{t("planche.textures.titre")}</h5>
      <div className="planche-textures-choisie">
        {choix.apercu && <img src={choix.apercu} alt="" data-planche-texture-apercu />}
        <div>
          <b translate="no">{x.nom}</b>
          <small data-planche-texture-image-choisie>{nombre(x.largeurPx)} × {nombre(x.hauteurPx)} px, {poidsOctets(x.fichier.size)}, {x.type === "image/png" ? "PNG" : "JPEG"}</small>
        </div>
      </div>
      <EtatImage choix={choix} garde={garde} />
      <div className="planche-textures-saisie">
        <label className="planche-textures-champ">
          {t("planche.textures.champ.largeur")}
          <ChampUnite unite="mm" value={choix.largeur} disabled={occupe} required inputMode="decimal" maxLength={32} autoComplete="off" onChange={(e) => choix.saisir("largeur", e.target.value)} data-planche-texture-champ-largeur />
        </label>
        <div className="planche-textures-champ">
          <span>{t("planche.textures.champ.hauteur")}</span>
          <output data-planche-texture-hauteur>{choix.hauteur === null ? t("planche.textures.non-evaluee") : t("planche.textures.selon-image", { h: (choix.hauteur * 1000).toLocaleString(NOMBRES, { maximumFractionDigits: 1 }) })}</output>
        </div>
        <div className="est-large">{texte("licence", true)}</div>
        {texte("auteur")}
        {texte("source")}
      </div>
      {!choix.depot && <p className="inspecteur-aide" data-planche-texture-a-completer>{t("planche.textures.a-completer")}</p>}
      <div className="planche-textures-actions">
        <BoutonImage choix={choix} texte={t("planche.textures.autre")} desactive={occupe} />
        <button type="button" disabled={occupe} onClick={choix.retirer} data-planche-texture-retirer-image>{t("planche.textures.retirer-image")}</button>
      </div>
    </section>
  );
}
