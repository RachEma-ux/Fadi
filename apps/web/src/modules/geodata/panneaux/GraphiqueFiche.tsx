/**
 * Vue graphique d'un tableau de ventilation de la fiche territoriale : pyramide des âges (tranches d'âge × Masculin /
 * Féminin) ou barres horizontales (sexe, état matrimonial…), avec un bouton « Tableau » pour revenir aux chiffres.
 * La forme est choisie par le modèle (`formeGraphiqueFiche`) d'après la structure du tableau reçu de la base ; une
 * valeur absente est écrite « Non évaluée », jamais tracée comme zéro.
 */
import { formaterNombre, formeGraphiqueFiche, LIBELLES_MILIEU, LIBELLES_SEXE, maximumColonnes, milieuxGraphique, type Milieu, type TableauGraphiable } from "@parcours/geodata-model";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { GraphiqueSource } from "./source/GraphiqueSource";
import { GraphiqueSvg } from "./TableauDeBord";

const texteValeur = (v: number) => formaterNombre(v) ?? "";
/** Couleur d'une catégorie : jeton de la palette partagée (geodata.css), la même que les tableaux de la fiche. */
const couleurCategorie = (c: string) => `var(--gd-cat-${c})`;

/** Pyramide : hommes à gauche, femmes à droite, tranche la plus âgée en haut ; échelle commune aux deux côtés. */
export function PyramideSvg({ titre, tranches, max, largeurSvg = 560, libelleAbsent = "Non évaluée", libellesDonnees = false, formaterValeur = texteValeur }: {
  titre: string;
  tranches: readonly { libelle: string; masculin: number | null; feminin: number | null }[];
  max: number;
  largeurSvg?: number;
  libelleAbsent?: string;
  libellesDonnees?: boolean;
  formaterValeur?: (valeur: number) => string;
}) {
  const titreId = useId();
  const libelleSvg = libellesDonnees ? { "aria-labelledby": titreId } : { "aria-label": `Pyramide des âges : ${titre}` };
  const texteDonnee = libellesDonnees ? { translate: "no" as const } : {};
  const legende = useRef<HTMLUListElement>(null);
  const [sexesInfobulle, fixerSexesInfobulle] = useState<Pick<typeof LIBELLES_SEXE, "masculin" | "feminin">>(LIBELLES_SEXE);
  useEffect(() => {
    const liste = legende.current;
    if (!libellesDonnees || !liste) return;
    // Reprendre uniquement les termes d'interface déjà traduits dans la légende du graphique.
    const relire = () => {
      const masculin = liste.children[0]?.textContent || LIBELLES_SEXE.masculin;
      const feminin = liste.children[1]?.textContent || LIBELLES_SEXE.feminin;
      fixerSexesInfobulle((avant) => avant.masculin === masculin && avant.feminin === feminin ? avant : { masculin, feminin });
    };
    relire();
    const observeur = new MutationObserver(relire);
    observeur.observe(liste, { subtree: true, characterData: true, childList: true });
    return () => observeur.disconnect();
  }, [libellesDonnees]);

  const hLigne = 18, hBarre = 13, l = largeurSvg, cx = l / 2, demi = 50, marge = 8, texte = 40;
  const larg = cx - demi - marge - texte;
  const h = tranches.length * hLigne + 8;
  const echelle = max > 0 ? max : 1;
  const lignes = [...tranches].reverse();
  const cote = (v: number | null, gauche: boolean, y: number, libelle: string, sexe: "masculin" | "feminin") => {
    const depart = gauche ? cx - demi : cx + demi;
    if (v === null) return <text x={gauche ? depart - 4 : depart + 4} y={y + hBarre - 3} textAnchor={gauche ? "end" : "start"} className="gd-txt gd-txt-nd">{libelleAbsent}</text>;
    const w = Math.max(1, (v / echelle) * larg);
    const valeur = formaterValeur(v);
    const libelleSexe = libellesDonnees ? sexesInfobulle[sexe] : LIBELLES_SEXE[sexe];
    return (
      <g data-gd-pyramide-barre={sexe}>
        <rect x={gauche ? depart - w : depart} y={y} width={w} height={hBarre} rx={2} fill={couleurCategorie(sexe)}><title {...texteDonnee}>{`${libelle} — ${libelleSexe} : ${valeur}`}</title></rect>
        <text x={gauche ? depart - w - 4 : depart + w + 4} y={y + hBarre - 3} textAnchor={gauche ? "end" : "start"} className="gd-txt" {...texteDonnee}>{valeur}</text>
      </g>
    );
  };
  return (
    <figure className="gd-graphique gd-pyramide" data-gd-graphique="pyramide">
      <ul ref={legende} className="gd-legende-graphique gd-legende-pyramide" aria-hidden="true">
        <li><span style={{ background: couleurCategorie("masculin") }} />{LIBELLES_SEXE.masculin}</li>
        <li><span style={{ background: couleurCategorie("feminin") }} />{LIBELLES_SEXE.feminin}</li>
      </ul>
      <svg viewBox={`0 0 ${l} ${h}`} role="img" {...libelleSvg} preserveAspectRatio="xMinYMin meet">
        {libellesDonnees && <title id={titreId} {...texteDonnee}>{titre}</title>}
        {lignes.map((t, i) => {
          const y = 4 + i * hLigne;
          return (
            <g key={t.libelle} data-gd-tranche={t.libelle}>
              {cote(t.masculin, true, y, t.libelle, "masculin")}
              <text x={cx} y={y + hBarre - 3} textAnchor="middle" className="gd-txt gd-txt-libelle" {...{ translate: "no" }}>{t.libelle}</text>
              {cote(t.feminin, false, y, t.libelle, "feminin")}
            </g>
          );
        })}
        <line x1={cx - demi} x2={cx - demi} y1={2} y2={h - 2} className="gd-axe" />
        <line x1={cx + demi} x2={cx + demi} y1={2} y2={h - 2} className="gd-axe" />
      </svg>
    </figure>
  );
}

/**
 * Bloc d'un tableau de ventilation : graphique par défaut quand il apporte quelque chose, bouton « Tableau » pour
 * consulter les chiffres (et « Graphique » pour revenir). Le tableau reste dans la page (masqué à l'écran en vue
 * graphique) : l'impression de la fiche et la lecture d'écran gardent les chiffres.
 */
export function VentilationAvecGraphique({ t, titre, tableau }: { t: TableauGraphiable; titre: string; tableau: ReactNode }) {
  const milieux = milieuxGraphique(t);
  const [vue, setVue] = useState<"graphique" | "tableau">("graphique");
  const [choix, setChoix] = useState<Milieu | null>(null);
  const milieu = choix && milieux.includes(choix) ? choix : milieux[0];
  const forme = milieu ? formeGraphiqueFiche(t, milieu) : null;
  if (!forme) return <>{tableau}</>;
  const libelleColonne = (k: number) => { const c = t.colonnes[k]!; return c.sexe === "ensemble" ? LIBELLES_MILIEU[c.milieu] : LIBELLES_SEXE[c.sexe]; };
  const valeur = (l: TableauGraphiable["lignes"][number], k: number) => l.cellules[k]?.valeur ?? null;
  const enGraphique = vue === "graphique";
  return (
    <div className="gd-ventilation-vues" data-gd-vue-fiche={vue}>
      <div className="gd-ventilation-outils gd-ecran-seulement">
        {enGraphique && <p className="gd-graphique-titre" translate="no">{titre}</p>}
        {enGraphique && milieux.length > 1 && (
          <div className="gd-segments" role="group" aria-label="Milieu du graphique">
            {milieux.map((m) => <button key={m} type="button" aria-pressed={m === milieu} onClick={() => setChoix(m)} data-gd-milieu-graphique={m}>{LIBELLES_MILIEU[m]}</button>)}
          </div>
        )}
        <button type="button" className="gd-bascule-vue" onClick={() => setVue(enGraphique ? "tableau" : "graphique")} data-gd-bascule-vue>
          {enGraphique ? "Tableau" : "Graphique"}
        </button>
      </div>
      {enGraphique && (
        <div className="gd-ecran-seulement" data-gd-graphique-fiche={forme.type}>
          <GraphiqueSource>{(largeurSvg) => (forme.type === "pyramide"
            ? <PyramideSvg titre={titre} largeurSvg={largeurSvg} max={maximumColonnes(t, [forme.masculin, forme.feminin])}
                tranches={t.lignes.map((l) => ({ libelle: l.modalite ?? "", masculin: valeur(l, forme.masculin), feminin: valeur(l, forme.feminin) }))} />
            : <GraphiqueSvg type="barres-horizontales" titre={titre} largeurSvg={largeurSvg} decimales={null} colonnes={forme.series.map(libelleColonne)}
                lignes={t.lignes.map((l) => ({ libelle: l.modalite ?? "", valeurs: forme.series.map((k) => valeur(l, k)) }))} />)}</GraphiqueSource>
        </div>
      )}
      <div className={enGraphique ? "gd-vue-masquee" : undefined}>{tableau}</div>
    </div>
  );
}
