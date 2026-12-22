import { entreeSandbox, outilParId } from "@parcours/sandbox-planche-model";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";
import { memeResume, resumerOptions, type ResumeOptions } from "./resume-options";
import "./tete-options.css";

/** Téléphone debout ou couché : les options se plient. Même condition que `tete-options.css`. */
export const ECRAN_PLIABLE = "(max-width: 760px), (max-height: 500px)";
const media = () => (typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia(ECRAN_PLIABLE));
export const useOptionsPliables = (): boolean =>
  useSyncExternalStore(
    (f) => {
      const m = media();
      m?.addEventListener("change", f);
      return () => m?.removeEventListener("change", f);
    },
    () => media()?.matches ?? false,
    () => false,
  );

/** Choix de la personne, outil par outil, gardé pour la session de la page. */
const choix = new Map<string, boolean>();
const auPoint = new Set<() => void>();
/** Un point vient d'être posé dans la vue : les options dépliées d'office rendent la place au dessin. */
export const signalerPointPose = (): void => {
  for (const f of [...auPoint]) f();
};
export const oublierChoixOptions = (): void => choix.clear();

const VIDE: ResumeOptions = { elements: [], manque: false };

export interface TeteOptionsProps {
  /** Identifiant de l'outil : son icône, son nom et son raccourci. */
  readonly outil: string;
  /** Nom affiché quand il n'est pas celui de l'outil. */
  readonly nom?: string;
  readonly picto?: Parameters<typeof Pictogramme>[0]["picto"];
  readonly raccourci?: string;
  /** Valeur obligatoire manquante que la barre ne marque pas sur un champ (`aria-invalid`). */
  readonly manque?: boolean;
  /** Valeur en cours (distance poussée), dite en premier dans le résumé. */
  readonly mesure?: string;
  /** La tête ne se montre que sur un écran où les options se plient. */
  readonly seulementPliable?: boolean;
  /** Titre de panneau (`h3`) au lieu du nom en gras d'une barre. */
  readonly titrePanneau?: boolean;
}

const BOITES = ".planche-options-outil, .planche-f02, .planche-profiles";

/**
 * Tête commune des options d'un outil : icône et nom, raccourci en info-bulle. Au téléphone, c'est aussi le bouton qui plie
 * sa barre ou son panneau en une ligne de résumé. Règle : pliée à la prise de l'outil, dépliée s'il manque une valeur
 * obligatoire, repliée au premier point posé ; le choix de la personne passe avant et vaut pour la session.
 */
export function TeteOptions({ outil, nom, picto, raccourci, manque = false, mesure = "", seulementPliable = false, titrePanneau = false }: TeteOptionsProps) {
  // Un outil d'extension n'est pas au registre : ses options se nomment « Options de l'outil ».
  const entree = entreeSandbox("outil", outil);
  const connu = outilParId(outil);
  const titre = nom ?? (connu ? nomOutil(connu) : t("planche.options"));
  const dessin = picto ?? entree?.pictogramme;
  const touches = raccourci ?? entree?.raccourci ?? "";
  const bulle = touches ? `${titre} (${afficherRaccourci(touches)})` : titre;
  const Balise = titrePanneau ? "h3" : "b";
  const pliable = useOptionsPliables();
  const ref = useRef<HTMLHeadingElement>(null);
  const [resume, setResume] = useState(VIDE);
  const [ouverte, setOuverte] = useState(true);
  const manqueRef = useRef(false);

  const relever = () => {
    const tete = ref.current;
    const barre = tete?.closest(BOITES);
    if (!tete || !barre) return;
    const lu = resumerOptions(barre, tete, titre, mesure);
    const r = manque ? { ...lu, manque: true } : lu;
    manqueRef.current = r.manque;
    setResume((avant) => (memeResume(avant, r) ? avant : r));
  };
  // Après chaque rendu : les champs de la barre sont ceux que la personne voit.
  useLayoutEffect(relever);
  useLayoutEffect(() => {
    setOuverte(manqueRef.current || (choix.get(outil) ?? false));
    const plier = () => {
      if (!manqueRef.current && choix.get(outil) !== true) setOuverte(false);
    };
    auPoint.add(plier);
    return () => void auPoint.delete(plier);
  }, [outil]);
  useLayoutEffect(() => {
    const barre = ref.current?.closest<HTMLElement>(BOITES);
    if (!barre) return;
    barre.dataset.optionsPliees = pliable && !ouverte ? "oui" : "non";
  }, [pliable, ouverte]);
  // Un champ qui garde sa saisie pour lui ne redessine pas la barre.
  useEffect(() => {
    const barre = ref.current?.closest<HTMLElement>(BOITES);
    barre?.addEventListener("input", relever);
    return () => barre?.removeEventListener("input", relever);
  });

  if (!pliable)
    return (
      <Balise ref={ref} className="planche-options-tete planche-mur-nom" title={bulle} hidden={seulementPliable}>
        {dessin && <Pictogramme picto={dessin} />} <span translate="no">{titre}</span>
      </Balise>
    );
  const basculer = () => {
    choix.set(outil, !ouverte);
    setOuverte(!ouverte);
  };
  return (
    <Balise ref={ref} className="planche-options-tete planche-mur-nom est-pliable">
      <button type="button" aria-expanded={ouverte} title={bulle} onClick={basculer} data-planche-options-plier>
        {dessin && <Pictogramme picto={dessin} />}
        <span className="planche-options-nom" translate="no">{titre}</span>
        <span className="planche-options-resume" data-planche-options-resume>
          {resume.manque && <span className="planche-options-manque"><IconeSandbox nom="constatAttention" /> {t("planche.options.manque")}</span>}
          {!ouverte && resume.elements.map((e, i) => <Fragment key={i}> · <span {...(e.nom ? { translate: "no" as const } : {})}>{e.texte}</span></Fragment>)}
        </span>
        <svg aria-hidden="true" data-tabler="chevron-right" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
      </button>
    </Balise>
  );
}
