/**
 * Panneau « Bibliothèque d'éléments » (écart 8 de l'audit des extensions, 28.11.2026 ; maquettes
 * `analyses/conformite-extensions/bibliotheque/maquette-bib-1-panneau.png` et `maquette-bib-2-poser.png`). Interface ≠
 * base de données : le panneau ne montre que ce que l'API a rendu ; sans fichier importé, il le dit. « Poser » ne crée
 * rien : il choisit l'outil Mur ou Baie avec les valeurs de l'élément, et la pose se fait dans la vue.
 */
import { useEffect, useMemo, useState } from "react";
import { GENRES_ELEMENT, TYPES_CATALOGUE_BOIS, type ElementBibliotheque, type GenreElement } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { lireBibliothequeBois, type BibliothequeBoisLue, type ElementLu } from "./bibliotheque-client";
import { entreeOutil } from "@parcours/sandbox-planche-model";

export type EtatBibliotheque = { readonly genre: "chargement" } | { readonly genre: "erreur" } | { readonly genre: "lu"; readonly elements: readonly ElementLu[] };

/** Longueur en mètres, deux décimales au moins, trois au plus, virgule décimale (« 0,20 », « 0,125 »). */
export function texteMetres(x: number, separateur: "." | "," = ","): string {
  const arrondi = Math.round(x * 1000) / 1000;
  const [ent, dec = ""] = String(arrondi).split(".");
  return `${ent}${separateur}${dec.padEnd(2, "0")}`;
}

/**
 * Valeur exacte d'un élément pour un champ d'outil (deux décimales au moins, aucune arrondie) : la pose garde la
 * dimension importée telle quelle (0,0125 reste 0,0125) ; seul l'affichage du panneau arrondit (`texteMetres`).
 */
export function texteSaisieMetres(x: number, separateur: "." | "," = ","): string {
  const brut = /e/i.test(String(x)) ? x.toFixed(12).replace(/0+$/, "") : String(x);
  const [ent, dec = ""] = brut.split(".");
  return `${ent}${separateur}${dec.padEnd(2, "0")}`;
}

/** Ligne de dimensions d'un élément, telle que le panneau la montre. */
export function dimensionsElement(e: ElementBibliotheque, separateur: "." | "," = ","): string {
  const m = (x: number) => texteMetres(x, separateur);
  if (e.genre === "mur") return t("planche.bibliotheque.dims.mur", { e: m(e.parametres.epaisseur), h: m(e.parametres.hauteur), ref: t(`planche.bibliotheque.ref.${e.parametres.reference}` as CleMessage) });
  if (e.genre === "equipement") return t("planche.bibliotheque.dims.equipement", { l: m(e.parametres.largeur), p: m(e.parametres.profondeur), h: m(e.parametres.hauteur), n: String(e.parametres.ports.length) });
  if (e.genre === "appareil") return t("planche.bibliotheque.dims.appareil", { genre: t(`planche.reseaux.genre.${e.parametres.appareil}` as CleMessage), l: m(e.parametres.largeur), h: m(e.parametres.hauteur) });
  return t("planche.bibliotheque.dims.baie", { l: m(e.parametres.largeur), h: m(e.parametres.hauteur), a: m(e.parametres.allege), v: t(`planche.bibliotheque.vantaux.${e.parametres.vantaux}` as CleMessage) });
}

const normaliser = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function PanneauBibliotheque({ etat, lecture, onPoser }: { etat: EtatBibliotheque; lecture: boolean; onPoser: (e: ElementLu) => void }) {
  const [recherche, setRecherche] = useState("");
  const [voirBois, setVoirBois] = useState(false);
  const [bois, setBois] = useState<BibliothequeBoisLue | null>(null);
  const [boisCharge, setBoisCharge] = useState(false);
  useEffect(() => {
    if (!voirBois) return;
    const ctrl = new AbortController();
    setBoisCharge(false);
    void lireBibliothequeBois(ctrl.signal).then(v => {
      if (ctrl.signal.aborted) return;
      setBois(v); setBoisCharge(true);
    });
    return () => ctrl.abort();
  }, [voirBois]);
  const elements = etat.genre === "lu" ? etat.elements : [];
  const filtres = useMemo(() => {
    const q = normaliser(recherche.trim());
    return q ? elements.filter((e) => normaliser(`${e.nom} ${e.id} ${e.source}`).includes(q)) : elements;
  }, [elements, recherche]);
  const groupes = GENRES_ELEMENT.map((g) => [g, filtres.filter((e) => e.genre === g)] as const).filter(([, l]) => l.length > 0);
  const fichiers = [...new Map(elements.filter((e) => e.fichier).map((e) => [e.fichier!.id, e.fichier!])).values()];
  const picto = (g: GenreElement) => g === "equipement" ? ({ source: "tabler", nom: "components", teinte: "objets" } as const) : entreeOutil(g === "mur" ? "mur" : g === "appareil" ? "appareil-electrique" : "baie").pictogramme;
  return (
    <div className="planche-controle planche-bibliotheque" data-planche-bibliotheque={etat.genre}>
      <details open={voirBois} onToggle={e => setVoirBois(e.currentTarget.open)} data-planche-bibliotheque-bois>
        <summary>{t("extensions.bois.titre")}</summary>
        {!boisCharge && <p className="inspecteur-aide">{t("planche.bibliotheque.chargement")}</p>}
        {boisCharge && !bois?.catalogue.length && <p className="inspecteur-aide">{t("planche.caisson.non-evalue")}</p>}
        {TYPES_CATALOGUE_BOIS.map(g => {
          const lignes = bois?.catalogue.filter(e=>e.genre === g) ?? [];
          return lignes.length > 0 && <section key={g} data-planche-bois-groupe={g}>
            <h4>{t(`planche.caisson.catalogue.${g}`)}</h4>
            <ul>{lignes.map(e=><li key={`${e.id}@${e.version}`} data-planche-bois-reference={`${e.id}@${e.version}`}>
              <b translate="no">{e.nom} · {e.reference} · v{e.version}</b>
              <small translate="no"> {t("planche.bibliotheque.source", { source:e.source })}</small>
            </li>)}</ul>
          </section>;
        })}
        {!!bois?.variantes.length && <section data-planche-bois-variantes>
          <h4>{t("extensions.bois.variantes")}</h4>
          <ul>{bois.variantes.map(v=><li key={`${v.id}@${v.version}`}><b translate="no">{v.nom} · v{v.version}</b>
            <small translate="no"> · {v.source} · {Object.values(v.options).map(o=>`${o.id}@${o.version}`).join(", ")}</small></li>)}</ul>
        </section>}
      </details>
      {etat.genre === "chargement" && <p className="inspecteur-aide">{t("planche.bibliotheque.chargement")}</p>}
      {etat.genre === "erreur" && <p className="planche-message" role="alert" data-planche-bibliotheque-erreur>{t("planche.bibliotheque.erreur")}</p>}
      {etat.genre === "lu" && elements.length === 0 && <p className="inspecteur-aide" data-planche-bibliotheque-vide>{t("planche.bibliotheque.vide")}</p>}
      {elements.length > 0 && (
        <>
          <input
            type="search"
            className="planche-bibliotheque-recherche"
            value={recherche}
            placeholder={t("planche.bibliotheque.rechercher")}
            aria-label={t("planche.bibliotheque.rechercher")}
            onChange={(e) => setRecherche(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            data-planche-bibliotheque-recherche
          />
          {groupes.length === 0 && <p className="inspecteur-aide">{t("planche.bibliotheque.aucun-resultat")}</p>}
          {groupes.map(([g, liste]) => (
            <section key={g} data-planche-bibliotheque-groupe={g}>
              <h4 className="planche-bibliotheque-groupe">
                {t(`planche.bibliotheque.groupe.${g}` as CleMessage)} <span>({liste.length})</span>
              </h4>
              <ul className="planche-bibliotheque-liste">
                {liste.map((e) => (
                  <li key={e.id} data-planche-bibliotheque-element={e.id}>
                    <span className="planche-bibliotheque-picto" aria-hidden="true"><Pictogramme picto={picto(e.genre)} /></span>
                    <span className="planche-bibliotheque-nom">
                      <b translate="no">{e.nom}</b> <span className="planche-bibliotheque-version">v{e.version}</span>
                    </span>
                    <button type="button" className="button-secondary" disabled={lecture || e.genre === "equipement"} aria-label={t("planche.bibliotheque.poser-element", { nom: e.nom })} onClick={() => onPoser(e)} data-planche-bibliotheque-poser={e.id}>
                      {t("planche.bibliotheque.poser")}
                    </button>
                    <span className="planche-bibliotheque-detail">
                      {dimensionsElement(e)}
                      <br />
                      <small translate="no">{t("planche.bibliotheque.source", { source: e.source })}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="inspecteur-aide" data-planche-bibliotheque-bilan>
            {fichiers.length === 1
              ? t("planche.bibliotheque.bilan-fichier", { n: String(elements.length), fichier: fichiers[0]!.nom, date: new Date(fichiers[0]!.importeLe).toLocaleDateString("fr-CH") })
              : t("planche.bibliotheque.bilan", { n: String(elements.length) })}
          </p>
        </>
      )}
    </div>
  );
}
