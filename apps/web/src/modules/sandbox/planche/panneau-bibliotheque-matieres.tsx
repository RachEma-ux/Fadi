/**
 * Onglet « Bibliothèque » du panneau Matériaux (famille F12, lot 2, validation #93 du 4.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot2a-bibliotheque.png` et `f12-lot2d-telephone.png`). Interface ≠ base
 * de données : l'onglet ne montre que ce que l'API a rendu (ou la dernière copie gardée hors ligne) ; sans fichier
 * importé, il le dit. Les catégories viennent du fichier. « Ajouter au modèle » copie la matière avec sa provenance ;
 * « Ajouter et peindre » la choisit aussi pour le Pot de peinture.
 */
import { useMemo, useState } from "react";
import { categoriesMatieres, matiereIssueDe, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { adresseTexture, type MatiereLue } from "./bibliotheque-matieres-client";
import { contenuSurface, jourLu } from "./section-surface";
import { tailleTexture } from "./section-texture";

export type EtatBibliothequeMatieres = { readonly genre: "chargement" } | { readonly genre: "erreur" } | { readonly genre: "lu"; readonly matieres: readonly MatiereLue[]; readonly horsLigne: boolean };

const normaliser = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const TOUTES = "";

/** Épaisseur en mètres, virgule décimale, sans zéro inutile (« 0,022 »). */
const metres = (x: number) => String(Math.round(x * 10000) / 10000).replace(".", ",");
const date = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
};

export function PanneauBibliothequeMatieres({ etat, modele, lecture, onAjouter }: { etat: EtatBibliothequeMatieres; modele: Modele; lecture: boolean; onAjouter: (x: MatiereLue, peindre: boolean) => void }) {
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState(TOUTES);
  const [choisie, setChoisie] = useState<string | null>(null);
  const matieres = etat.genre === "lu" ? etat.matieres : [];
  const categories = useMemo(() => categoriesMatieres(matieres), [matieres]);
  const filtrees = useMemo(() => {
    const q = normaliser(recherche.trim());
    return matieres.filter((x) => (categorie === TOUTES || x.categorie === categorie) && (!q || normaliser(`${x.nom} ${x.categorie} ${x.source}`).includes(q)));
  }, [matieres, recherche, categorie]);
  const fiche = matieres.find((x) => x.id === choisie) ?? null;
  const dansModele = (id: string) => !!matiereIssueDe(modele, id);
  return (
    <div className="planche-matieres-bibliotheque" data-planche-matieres-bibliotheque={etat.genre}>
      {etat.genre === "chargement" && <p className="inspecteur-aide">{t("planche.matieres.bibliotheque.chargement")}</p>}
      {etat.genre === "erreur" && <p className="planche-message" role="alert" data-planche-matieres-bibliotheque-erreur>{t("planche.matieres.bibliotheque.erreur")}</p>}
      {etat.genre === "lu" && matieres.length === 0 && <p className="inspecteur-aide" data-planche-matieres-bibliotheque-vide>{t("planche.matieres.bibliotheque.vide")}</p>}
      {matieres.length > 0 && (
        <>
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("planche.matieres.bibliotheque.rechercher")} aria-label={t("planche.matieres.bibliotheque.rechercher")} data-planche-matieres-bibliotheque-recherche />
          <div className="planche-matieres-puces" role="group" aria-label={t("planche.matieres.bibliotheque.categories")}>
            <button type="button" aria-pressed={categorie === TOUTES} onClick={() => setCategorie(TOUTES)} data-planche-matieres-categorie="">
              {t("planche.matieres.bibliotheque.toutes")}
            </button>
            {categories.map((c) => (
              <button key={c.nom} type="button" aria-pressed={categorie === c.nom} onClick={() => setCategorie(c.nom)} data-planche-matieres-categorie={c.nom}>
                <span translate="no">{c.nom}</span> ({c.n})
              </button>
            ))}
          </div>
          <ul className="planche-matieres-grille" role="listbox" aria-label={t("planche.matieres.bibliotheque")}>
            {filtrees.map((x) => (
              <li key={x.id} role="option" tabIndex={0} aria-selected={choisie === x.id} className={choisie === x.id ? "est-actif" : undefined} onClick={() => setChoisie(x.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChoisie(x.id); } }} data-planche-matieres-vignette={x.id}>
                <span
                  className="planche-matieres-vignette-couleur"
                  style={x.texture ? { backgroundColor: x.couleur, backgroundImage: `url("${adresseTexture(x.texture.empreinte)}")`, backgroundSize: "cover", backgroundPosition: "center", opacity: x.opacite ?? 1 } : { background: x.couleur, opacity: x.opacite ?? 1 }}
                  aria-hidden="true"
                  {...(x.texture ? { "data-planche-matieres-vignette-texture": x.texture.empreinte } : {})}
                />
                <b translate="no">{x.nom}</b>
                <small translate="no">{x.categorie}</small>
                {dansModele(x.id) && <small className="planche-matieres-dans" data-planche-matieres-dans-modele={x.id}><IconeSandbox nom="coche" /> {t("planche.matieres.bibliotheque.dans-modele")}</small>}
              </li>
            ))}
          </ul>
          {filtrees.length === 0 && <p className="inspecteur-aide">{t("planche.matieres.aucune")}</p>}
          {fiche && (
            <div className="planche-matieres-encart" data-planche-matieres-fiche={fiche.id}>
              <p>
                <b translate="no">{fiche.nom}</b> · <span translate="no">{fiche.categorie}</span> · {t("planche.materiau.couleur")} <span className="planche-pastille" style={{ background: fiche.couleur }} aria-hidden="true" /> <code>{fiche.couleur}</code>
                {fiche.opacite !== undefined && <> · {t("planche.matieres.opacite")} {Math.round(fiche.opacite * 100)} %</>}
                {fiche.epaisseur !== undefined && <> · {t("planche.matieres.bibliotheque.epaisseur", { e: metres(fiche.epaisseur) })}</>}
              </p>
              {fiche.texture && (
                <p data-planche-matieres-fiche-texture>
                  {t("planche.textures.titre")} {tailleTexture(fiche.texture)} · {t("planche.textures.licence")} <span translate="no">{fiche.texture.licence}</span>
                  {fiche.texture.auteur && <> · {t("planche.textures.auteur", { auteur: fiche.texture.auteur })}</>}
                </p>
              )}
              {fiche.surface && <p data-planche-matieres-fiche-surface>{contenuSurface(fiche.surface)}</p>}
              <p className="inspecteur-aide" data-planche-matieres-fiche-source>
                {t("planche.matieres.bibliotheque.source", { source: fiche.source, version: String(fiche.version) })}
                {fiche.lueLe && <> · {t("planche.surface.lue-le", { date: jourLu(fiche.lueLe) })}</>}
                {fiche.fichier && <> · {t("planche.matieres.bibliotheque.fichier", { fichier: fiche.fichier.nom, date: date(fiche.fichier.importeLe) })}</>}
              </p>
              {!lecture && (
                <p className="planche-matieres-fiche-actions">
                  <button type="button" className="est-principal" onClick={() => onAjouter(fiche, false)} data-planche-matieres-ajouter>{t("planche.matieres.bibliotheque.ajouter")}</button>
                  <button type="button" onClick={() => onAjouter(fiche, true)} data-planche-matieres-ajouter-peindre>{t("planche.matieres.bibliotheque.ajouter-peindre")}</button>
                </p>
              )}
              <p className="inspecteur-aide">{t("planche.matieres.bibliotheque.copie")}</p>
            </div>
          )}
          <p className="inspecteur-aide" data-planche-matieres-bibliotheque-note>
            {t("planche.matieres.bibliotheque.note")}
            {etat.genre === "lu" && etat.horsLigne && <> {t("planche.matieres.bibliotheque.hors-ligne")}</>}
          </p>
        </>
      )}
    </div>
  );
}
