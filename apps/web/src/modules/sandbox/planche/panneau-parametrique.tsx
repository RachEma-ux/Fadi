/**
 * (F12, lot 7a) Onglet « Paramétrique » du panneau Matériaux (maquettes `f12-lot7a` à `f12-lot7e`, validées le 6.12.2026) :
 * genre, appareil, dimensions et joint saisis en mm, couleurs des éléments et du joint, graine du hasard, hachure de coupe
 * associée (pas des assises sur le plan, mm papier). Aucune valeur n'est proposée : un champ vide reste vide. L'image est
 * fabriquée ici, montrée en vignette et sur les faces sélectionnées (aperçu) ; rien n'entre dans le modèle avant l'accord.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useMemo, useState } from "react";
import {
  APPAREILS_PARAMETRIQUES,
  COULEURS_MAX_PARAMETRIQUE,
  GENRES_PARAMETRIQUES,
  controlerParametres,
  motifParametrique,
  type AppareilParametrique,
  type ErreurParametres,
  type GenreParametrique,
  type ImageFabriquee,
  type Modele,
  type ParametresMatiere,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { fabriquerImage } from "./parametrique-image";

/** Saisie de l'onglet : textes tels que tapés (mm), jamais complétés. */
export interface SaisieParametrique {
  readonly genre: GenreParametrique;
  readonly appareil: AppareilParametrique;
  readonly longueur: string;
  readonly hauteur: string;
  readonly largeur: string;
  readonly joint: string;
  readonly decalage: string;
  readonly angle: string;
  readonly assises: string;
  readonly longueurMin: string;
  readonly longueurMax: string;
  readonly couleurs: readonly string[];
  readonly couleurJoint: string;
  readonly graine: string;
  readonly hachure: boolean;
  readonly pasPapier: string;
  readonly nom: string;
}

export const saisieVide = (): SaisieParametrique => ({ genre: "brique", appareil: "panneresse", longueur: "", hauteur: "", largeur: "", joint: "", decalage: "", angle: "", assises: "", longueurMin: "", longueurMax: "", couleurs: [""], couleurJoint: "", graine: "", hachure: false, pasPapier: "", nom: "" });

const mm = (x: number | undefined) => (x === undefined ? "" : String(Math.round(x * 1e6) / 1e3));
/** Saisie reprise d'une matière paramétrique (« Modifier les paramètres »). */
export function saisieDepuis(p: ParametresMatiere, nom: string): SaisieParametrique {
  return {
    genre: p.genre, appareil: p.appareil, longueur: mm(p.longueur), hauteur: mm(p.hauteur), largeur: mm(p.largeur), joint: mm(p.joint),
    decalage: p.decalage ? `${p.decalage.n}/${p.decalage.d}` : "", angle: p.angle === undefined ? "" : String(p.angle),
    assises: (p.assises ?? []).map((x) => mm(x)).join(";"), longueurMin: mm(p.longueurMin), longueurMax: mm(p.longueurMax),
    couleurs: [...p.couleurs], couleurJoint: p.couleurJoint, graine: String(p.graine), hachure: p.pasPapier !== undefined, pasPapier: p.pasPapier === undefined ? "" : String(p.pasPapier), nom,
  };
}

const nombre = (s: string): number | undefined => {
  const x = Number(s.trim().replace(",", "."));
  return s.trim() === "" || !Number.isFinite(x) ? undefined : x;
};
const metres = (s: string) => {
  const x = nombre(s);
  return x === undefined ? undefined : x / 1000;
};
/** La graine ne sert que si le hasard intervient (plusieurs couleurs, joints ou hauteurs tirés). */
export const graineUtile = (s: Pick<SaisieParametrique, "appareil" | "couleurs">) => s.couleurs.length > 1 || s.appareil === "anglaise" || s.appareil === "assises-reglees" || s.appareil === "assises-irregulieres";

/** Paramètres tirés de la saisie (les champs inutiles à l'appareil sont omis) et la première erreur. */
export function parametresDe(s: SaisieParametrique): { readonly p: ParametresMatiere; readonly erreur: ErreurParametres | null } {
  const dec = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(s.decalage);
  const assises = s.assises.split(";").map((x) => metres(x));
  const p: ParametresMatiere = {
    genre: s.genre, appareil: s.appareil,
    ...(s.genre !== "pierre" ? { longueur: metres(s.longueur)! } : {}),
    ...(s.genre !== "pierre" && s.appareil !== "hexagone" ? { hauteur: metres(s.hauteur)! } : {}),
    ...(s.appareil === "anglais" || s.appareil === "flamand" || s.appareil === "boutisse" ? { largeur: metres(s.largeur)! } : {}),
    joint: metres(s.joint)!,
    ...(s.appareil === "decale" ? { decalage: dec ? { n: Number(dec[1]), d: Number(dec[2]) } : { n: 0, d: 0 } } : {}),
    ...(s.appareil === "hongrie" ? { angle: nombre(s.angle)! } : {}),
    ...(s.genre === "pierre" ? { assises: assises.some((x) => x === undefined) ? [] : (assises as number[]), longueurMin: metres(s.longueurMin)!, longueurMax: metres(s.longueurMax)! } : {}),
    couleurs: s.couleurs.map((c) => c.trim().toLowerCase()),
    couleurJoint: s.couleurJoint.trim().toLowerCase(),
    graine: graineUtile(s) ? (nombre(s.graine) ?? -1) : 0,
    ...(s.hachure ? { pasPapier: nombre(s.pasPapier) ?? 0 } : {}),
  };
  return { p, erreur: controlerParametres(p) };
}

export interface PropsOngletParametrique {
  readonly modele: Modele;
  readonly lecture: boolean;
  /** Matière refaite (« Modifier les paramètres ») ; `null` : nouvelle matière. */
  readonly edition: { readonly id: string; readonly jeton: number } | null;
  readonly selectionFaces: number;
  /** Image fabriquée pour l'aperçu (vue et vignette), ou `null` quand la saisie n'est pas complète. */
  readonly onApercu: (x: { readonly p: ParametresMatiere; readonly image: ImageFabriquee; readonly nom: string } | null) => void;
  /** Crée (ou refait) la matière ; `peindre` : l'applique aussi aux faces sélectionnées. Rend un message d'erreur ou `null`. */
  readonly onCreer: (nom: string, p: ParametresMatiere, image: ImageFabriquee, peindre: boolean) => string | null;
  readonly onFermer: () => void;
}

const RE_COULEUR = /^#[0-9a-fA-F]{6}$/;

export function OngletParametrique({ modele, lecture, edition, selectionFaces, onApercu, onCreer, onFermer }: PropsOngletParametrique) {
  const editee = edition ? modele.annotations?.materiaux[edition.id] : undefined;
  const [s, setS] = useState<SaisieParametrique>(() => (editee?.parametrique ? saisieDepuis(editee.parametrique, editee.nom) : saisieVide()));
  // L'image fabriquée est rangée avec les paramètres dont elle sort (relecture Codex de #728) : pendant que la saisie
  // change, l'ancienne image ne vaut plus et ni la vignette ni « Créer » ne l'emploient.
  const [fabriquee, setFabriquee] = useState<{ readonly cle: string; readonly img: ImageFabriquee | null } | null>(null);
  const [erreurCreation, setErreurCreation] = useState<string | null>(null);
  // Une nouvelle demande « Modifier les paramètres » reprend la saisie de la matière.
  useEffect(() => {
    if (editee?.parametrique) setS(saisieDepuis(editee.parametrique, editee.nom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition?.jeton]);
  const { p, erreur } = useMemo(() => parametresDe(s), [s]);
  const motif = erreur === null ? motifParametrique(p) : null;
  const cle = JSON.stringify(p);
  const image = erreur === null && fabriquee?.cle === cle ? fabriquee.img : null;
  // Image fabriquée après un temps de repos de la saisie ; l'aperçu suit.
  useEffect(() => {
    let vivant = true;
    // L’aperçu dans la scène est indépendant de la vignette : retirer aussi la matière de l’ancienne saisie.
    onApercu(null);
    if (erreur !== null) {
      setFabriquee(null);
      return;
    }
    const pour = cle;
    const minuterie = window.setTimeout(() => {
      void fabriquerImage(p).then((img) => {
        if (!vivant) return;
        setFabriquee({ cle: pour, img });
        onApercu(img ? { p, image: img, nom: s.nom } : null);
      });
    }, 200);
    return () => {
      vivant = false;
      window.clearTimeout(minuterie);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, erreur]);
  useEffect(() => () => onApercu(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const maj = (c: Partial<SaisieParametrique>) => {
    setErreurCreation(null);
    setS((x) => ({ ...x, ...c }));
  };
  const champ = (cle: "longueur" | "hauteur" | "largeur" | "joint" | "decalage" | "angle" | "assises" | "longueurMin" | "longueurMax" | "graine" | "pasPapier", libelle: string, unite: string, large = false) => (
    <label className="planche-parametrique-champ">
      {libelle}
      <ChampNombre inputMode={cle === "decalage" || cle === "assises" ? "text" : "decimal"} className={large ? "large" : undefined} value={s[cle]} disabled={lecture} onChange={(e) => maj({ [cle]: e.target.value } as Partial<SaisieParametrique>)} data-planche-parametrique-champ={cle} aria-invalid={erreur === cle || (cle === "longueurMin" && erreur === "bornes") || (cle === "pasPapier" && erreur === "pas-papier") || undefined} />
      {unite && <span>{unite}</span>}
    </label>
  );
  const couleur = (v: string, set: (c: string) => void, attr: Record<string, string>) => (
    <span className="planche-parametrique-couleur">
      <input type="color" value={RE_COULEUR.test(v) ? v.toLowerCase() : "#000000"} disabled={lecture} onChange={(e) => set(e.target.value)} aria-label={t("planche.parametrique.couleur.choisir")} {...attr} />
      <input className="code" value={v} placeholder="#rrggbb" disabled={lecture} onChange={(e) => set(e.target.value)} aria-label={t("planche.parametrique.couleur.code")} {...Object.fromEntries(Object.entries(attr).map(([k, x]) => [`${k}-code`, x]))} />
    </span>
  );
  const g = s.genre, a = s.appareil;
  const mmTxt = "mm";
  const creer = (peindre: boolean) => {
    if (!image || erreur !== null) return;
    setErreurCreation(onCreer(s.nom, p, image, peindre));
  };
  const blocage = erreur !== null ? t(`planche.parametrique.erreur.${erreur}`) : !s.nom.trim() ? t("planche.parametrique.erreur.nom") : null;
  return (
    <div className="planche-parametrique" data-planche-parametrique={edition ? "modifier" : "nouvelle"}>
      <h4>{edition && editee ? t("planche.parametrique.titre-modifier", { nom: editee.nom }) : t("planche.parametrique.titre")}</h4>
      <div className="planche-parametrique-ligne" role="radiogroup" aria-label={t("planche.parametrique.genre")}>
        <span>{t("planche.parametrique.genre")}</span>
        {GENRES_PARAMETRIQUES.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={g === x} disabled={lecture} onClick={() => maj({ genre: x, appareil: APPAREILS_PARAMETRIQUES[x][0] })} data-planche-parametrique-genre={x}>
            {t(`planche.parametrique.genre.${x}`)}
          </button>
        ))}
      </div>
      <div className="planche-parametrique-ligne" role="radiogroup" aria-label={t("planche.parametrique.appareil")}>
        <span>{t("planche.parametrique.appareil")}</span>
        {APPAREILS_PARAMETRIQUES[g].map((x) => (
          <button key={x} type="button" role="radio" aria-checked={a === x} disabled={lecture} onClick={() => maj({ appareil: x })} data-planche-parametrique-appareil={x}>
            {t(`planche.parametrique.appareil.${x}`)}
          </button>
        ))}
      </div>
      <div className="planche-parametrique-ligne">
        {g !== "pierre" && champ("longueur", t(a === "hexagone" ? "planche.parametrique.cote" : "planche.parametrique.longueur"), mmTxt)}
        {g !== "pierre" && a !== "hexagone" && champ("hauteur", t(g === "brique" ? "planche.parametrique.hauteur" : "planche.parametrique.largeur-lame"), mmTxt)}
        {(a === "anglais" || a === "flamand" || a === "boutisse") && champ("largeur", t("planche.parametrique.largeur"), t("planche.parametrique.largeur.unite"))}
        {g === "pierre" && champ("assises", t("planche.parametrique.assises"), mmTxt, true)}
        {g === "pierre" && champ("longueurMin", t("planche.parametrique.longueur-de"), mmTxt)}
        {g === "pierre" && champ("longueurMax", t("planche.parametrique.longueur-a"), mmTxt)}
        {champ("joint", t("planche.parametrique.joint"), mmTxt)}
        {a === "decale" && champ("decalage", t("planche.parametrique.decalage"), "")}
        {a === "hongrie" && champ("angle", t("planche.parametrique.angle"), "°")}
      </div>
      <div className="planche-parametrique-ligne" data-planche-parametrique-couleurs={s.couleurs.length}>
        <span>{t(`planche.parametrique.couleurs.${g}`)}</span>
        {s.couleurs.map((c, i) => (
          <span key={i} className="planche-parametrique-couleur-item">
            {couleur(c, (v) => maj({ couleurs: s.couleurs.map((x, k) => (k === i ? v : x)) }), { "data-planche-parametrique-couleur": String(i) })}
            {s.couleurs.length > 1 && !lecture && (
              <button type="button" className="moins" onClick={() => maj({ couleurs: s.couleurs.filter((_x, k) => k !== i) })} aria-label={t("planche.parametrique.couleur.retirer")} data-planche-parametrique-couleur-retirer={i}><IconeSandbox nom="fermer" /></button>
            )}
          </span>
        ))}
        {!lecture && s.couleurs.length < COULEURS_MAX_PARAMETRIQUE && (
          <button type="button" onClick={() => maj({ couleurs: [...s.couleurs, ""] })} aria-label={t("planche.parametrique.couleur.ajouter")} data-planche-parametrique-couleur-ajouter><IconeSandbox nom="couleurAjouter" /></button>
        )}
        {graineUtile(s) && champ("graine", t("planche.parametrique.graine"), "")}
      </div>
      <div className="planche-parametrique-ligne">
        <span>{t("planche.parametrique.couleur-joint")}</span>
        {couleur(s.couleurJoint, (v) => maj({ couleurJoint: v }), { "data-planche-parametrique-joint": "1" })}
      </div>
      <div className="planche-parametrique-apercu">
        {image ? (
          <span className="planche-parametrique-vignette" style={{ backgroundImage: `url("${image.image}")` }} role="img" aria-label={t("planche.parametrique.vignette")} data-planche-parametrique-vignette={`${image.largeurPx}x${image.hauteurPx}`} />
        ) : (
          <span className="planche-parametrique-vignette vide" data-planche-parametrique-vignette="" />
        )}
        <div>
          {motif && image ? (
            <>
              <b data-planche-parametrique-motif={`${Math.round(motif.largeur * 1000)}x${Math.round(motif.hauteur * 1000)}`}>{t("planche.parametrique.motif", { l: mm(motif.largeur), h: mm(motif.hauteur) })}</b>{" "}
              <small>{t("planche.parametrique.motif-aide")}</small>
              <br />
              {t("planche.parametrique.image", { l: String(image.largeurPx), h: String(image.hauteurPx) })} <small>{t("planche.parametrique.image-aide")}</small>
            </>
          ) : (
            <small data-planche-parametrique-attente>{blocage}</small>
          )}
          <label className="planche-parametrique-case">
            <input type="checkbox" checked={s.hachure} disabled={lecture} onChange={(e) => maj({ hachure: e.target.checked })} data-planche-parametrique-hachure />
            {t("planche.parametrique.hachure")}
          </label>
          {s.hachure && champ("pasPapier", t("planche.parametrique.pas-papier"), t("planche.parametrique.pas-papier.unite"))}
          <label className="planche-parametrique-champ">
            {t("planche.parametrique.nom")}
            <input className="nom" value={s.nom} disabled={lecture} maxLength={80} onChange={(e) => maj({ nom: e.target.value })} data-planche-parametrique-nom />
          </label>
        </div>
      </div>
      {erreurCreation && <p className="planche-parametrique-erreur" role="alert" data-planche-parametrique-erreur>{erreurCreation}</p>}
      {!lecture && (
        <div className="planche-parametrique-actions">
          <button type="button" className="primaire" disabled={!image || !!blocage} onClick={() => creer(false)} data-planche-parametrique-creer>
            {t(edition ? "planche.parametrique.enregistrer" : "planche.parametrique.creer")}
          </button>
          {!edition && (
            <button type="button" disabled={!image || !!blocage || selectionFaces === 0} onClick={() => creer(true)} data-planche-parametrique-appliquer title={selectionFaces === 0 ? t("planche.parametrique.appliquer.aucune") : undefined}>
              {t("planche.parametrique.appliquer")}
            </button>
          )}
          <button type="button" onClick={onFermer} data-planche-parametrique-fermer>{t("planche.parametrique.fermer")}</button>
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.parametrique.aide")}</p>
    </div>
  );
}
