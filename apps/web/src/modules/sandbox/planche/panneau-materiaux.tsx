/**
 * Panneau « Matériaux » (famille F12, lot 1 ; maquettes `analyses/familles/F12-Matieres/maquettes/f12-lot1a-*.png` à
 * `f12-lot1c-*.png`, validées par Roch le 29.11.2026, point 31) : recherche, tri par nom ou par emploi, compteur
 * d'emploi, menu ⋮ par ligne (Modifier, Sélectionner ses faces, Remplacer par…, Supprimer…), choix au clavier, création.
 * Les calculs viennent du modèle (`matieres.ts`) ; le panneau ne fait que les montrer et rendre les choix.
 */
import { useEffect, useRef, useState } from "react";
import {
  COULEUR_MATERIAU_DEFAUT,
  bilanImportPalette,
  NOM_MATIERE_MAX,
  bilanRemplacement,
  elementsDeMatiere,
  emploiMatieres,
  listerMatieres,
  type ChampsMatiere,
  type Palette,
  type ErreurMatiere,
  type Modele,
  type PorteeRemplacement,
  type TriMatieres,
  type LigneTeintesDuModele,
  type TeinteNuancier,
  type Materiau,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import "./panneau-materiaux.css";
import { PanneauBibliothequeMatieres, type EtatBibliothequeMatieres } from "./panneau-bibliotheque-matieres";
import type { MatiereLue } from "./bibliotheque-matieres-client";
import { EncartTeintesDuModele, PanneauNuanciers, ReferenceNuancierMatiere, type EtatNuanciers } from "./panneau-nuanciers";
import type { TeinteLue } from "./nuanciers-client";
import { SectionTexture, fondVignette } from "./section-texture";
import { BoutonImage, EtatImage, ImageChoisie, SansTexture, useChoixImage, type ChoixImage, type DepotImage } from "./choix-image-matiere";
import { DeclinerColoris, type PropsDeclinerColoris } from "./panneau-coloris";
import { OngletParametrique, type PropsOngletParametrique } from "./panneau-parametrique";

export type OngletMatieres = "modele" | "bibliotheque" | "nuanciers" | "parametrique";

export type EditionMatiere = { readonly genre: "modifier" | "supprimer" | "remplacer" | "coloris"; readonly id: string };

export interface PropsPanneauMateriaux {
  readonly modele: Modele;
  readonly courant: string | null;
  readonly lecture: boolean;
  /** Éléments sélectionnés dans le contexte courant (portée « la sélection » du remplacement). */
  readonly selection: readonly string[];
  readonly dans: string | undefined;
  readonly chemin: readonly string[];
  /** Édition ouverte de l'extérieur (commande « Remplacer une matière ») ; change à chaque demande. */
  readonly demande: EditionMatiere | null;
  readonly onChoisir: (id: string | null) => void;
  readonly onCreer: (nom: string, couleur: string) => void;
  readonly onModifier: (id: string, champs: ChampsMatiere) => ErreurMatiere | null;
  /**
   * (F12, O71) Dépose l'image choisie puis change la matière, champs et texture, en un pas ; rend la phrase du refus, ou
   * `null` si c'est fait ou abandonné (`abandon` : la fiche a été annulée pendant l'envoi).
   */
  readonly onModifierAvecImage: (id: string, champs: ChampsMatiere, depot: DepotImage, abandon: () => boolean) => Promise<{ readonly matiere: ErreurMatiere } | { readonly image: string } | null>;
  readonly onSupprimer: (id: string, report: string | null) => ErreurMatiere | null;
  readonly onRemplacer: (de: string, vers: string | null, portee: PorteeRemplacement) => ErreurMatiere | null;
  readonly onSelectionner: (id: string) => void;
  /**
   * Aperçu d'un remplacement : les éléments concernés du contexte courant sont montrés sélectionnés (bleu) ; null le
   * retire et rend la sélection de départ. `selection` reste la sélection de départ pendant l'aperçu.
   */
  readonly onApercu: (ids: readonly string[] | null) => void;
  /** (F12, lot 2) Onglet montré : matières du modèle ou bibliothèque servie par l'application. */
  readonly onglet: OngletMatieres;
  readonly onOnglet: (o: OngletMatieres) => void;
  readonly bibliotheque: EtatBibliothequeMatieres;
  readonly onAjouterBibliotheque: (x: MatiereLue, peindre: boolean) => void;
  /** (F12, lot 5a) Retire la texture d'une matière, en un pas. */
  readonly onRetirerTexture: (id: string) => void;
  /** Palette lue depuis un fichier, en attente d'accord (bilan montré, rien n'est encore importé). */
  readonly palette: { readonly nom: string; readonly palette: Palette } | null;
  readonly onImporterPalette: () => void;
  readonly onAnnulerPalette: () => void;
  /** (F12, lot 3) Nuanciers chargés par l'administrateur ; teintes du modèle (encart ouvert ou non). */
  readonly nuanciers: EtatNuanciers;
  readonly onCreerDepuisTeinte: (x: TeinteLue, peindre: boolean) => void;
  readonly onAssocier: (id: string, x: TeinteNuancier, prendreTeinte: boolean) => void;
  readonly onRetirerReference: (id: string) => void;
  readonly teintesOuvert: boolean;
  readonly onTeintes: (ouvert: boolean) => void;
  readonly onRemplacerTeintes: (lignes: readonly LigneTeintesDuModele[]) => void;
  readonly onExporterTeintes: (csv: string, nuancier: string) => void;
  /** (F12, lot 7a) Onglet Paramétrique : matière refaite, aperçu, création ; « Modifier les paramètres » d'une matière. */
  readonly parametrique: Omit<PropsOngletParametrique, "modele" | "lecture">;
  readonly onModifierParametres: (id: string) => void;
  /** (F12, lot 7b) « Décliner un coloris » d'une matière texturée : aperçu et création. */
  readonly coloris: Omit<PropsDeclinerColoris, "modele" | "source" | "onFermer">;
}

const DEFAUT = "";

/** Texte d'emploi : « 48 faces · 2 objets », « 1 face », « 0 face » ; (F12, lot 1d) « · 1 couche de type de mur ». */
export function texteEmploi(faces: number, objets: number, couches = 0): string {
  const f = t(faces > 1 ? "planche.matieres.emploi.faces" : "planche.matieres.emploi.face", { n: String(faces) });
  const o = objets > 0 ? `${f} · ${t(objets > 1 ? "planche.matieres.emploi.objets" : "planche.matieres.emploi.objet", { n: String(objets) })}` : f;
  return couches > 0 ? `${o} · ${t(couches > 1 ? "planche.matieres.emploi.couches" : "planche.matieres.emploi.couche", { n: String(couches) })}` : o;
}

export function PanneauMateriaux(p: PropsPanneauMateriaux) {
  const { modele, courant, lecture } = p;
  const [recherche, setRecherche] = useState("");
  const [tri, setTri] = useState<TriMatieres>("emploi");
  const [menu, setMenu] = useState<string | null>(null);
  const [edition, setEdition] = useState<EditionMatiere | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [couleur, setCouleur] = useState("#c8a060");
  const liste = useRef<HTMLUListElement | null>(null);
  const materiaux = listerMatieres(modele, recherche, tri);
  const tous = Object.values(modele.annotations?.materiaux ?? {});
  const emploi = emploiMatieres(modele);
  const nomDe = (id: string | null) => (id === null || id === DEFAUT ? t("planche.materiau.defaut") : modele.annotations?.materiaux[id]?.nom ?? id);
  const ouvrir = (e: EditionMatiere | null) => {
    setEdition(e);
    setMenu(null);
    setErreur(null);
    if (e?.genre !== "remplacer") p.onApercu(null);
  };
  useEffect(() => {
    if (lecture) ouvrir(null);
    else if (p.demande) ouvrir(p.demande);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.demande, lecture]);
  useEffect(() => () => p.onApercu(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Une édition dont la matière a disparu (annulation, autre personne) se ferme.
  const editee = edition ? modele.annotations?.materiaux[edition.id] : undefined;
  useEffect(() => {
    if (edition && !editee) ouvrir(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition, editee]);
  const message = (e: ErreurMatiere | null) => (e ? t(`planche.matieres.erreur.${e}`) : null);

  const surClavier = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter" && e.key !== " ") return;
    const items = [...(liste.current?.querySelectorAll<HTMLLIElement>("li[role=option]") ?? [])];
    if (e.target !== e.currentTarget && !items.includes(e.target as HTMLLIElement)) return;
    const i = items.indexOf(liste.current?.ownerDocument.activeElement as HTMLLIElement);
    e.preventDefault();
    if (e.key === "Enter" || e.key === " ") {
      items[i]?.click();
      return;
    }
    const j = i < 0 ? 0 : (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
    items[j]?.focus();
  };

  const nBibliotheque = p.bibliotheque.genre === "lu" ? p.bibliotheque.matieres.length : null;
  const nNuanciers = p.nuanciers.genre === "lu" ? new Set(p.nuanciers.teintes.map((x) => x.nuancier)).size : null;
  const onglets = (
    <div className="planche-matieres-onglets" role="tablist" aria-label={t("panneau.materiaux")}>
      <button type="button" role="tab" aria-selected={p.onglet === "modele"} onClick={() => p.onOnglet("modele")} data-planche-matieres-onglet="modele">
        {t("planche.matieres.onglet.modele", { n: String(tous.length) })}
      </button>
      <button type="button" role="tab" aria-selected={p.onglet === "bibliotheque"} onClick={() => p.onOnglet("bibliotheque")} data-planche-matieres-onglet="bibliotheque">
        {nBibliotheque === null ? t("planche.matieres.onglet.bibliotheque") : t("planche.matieres.onglet.bibliotheque-n", { n: String(nBibliotheque) })}
      </button>
      <button type="button" role="tab" aria-selected={p.onglet === "nuanciers"} onClick={() => p.onOnglet("nuanciers")} data-planche-matieres-onglet="nuanciers">
        {nNuanciers === null ? t("planche.matieres.onglet.nuanciers") : t("planche.matieres.onglet.nuanciers-n", { n: String(nNuanciers) })}
      </button>
      <button type="button" role="tab" aria-selected={p.onglet === "parametrique"} onClick={() => p.onOnglet("parametrique")} data-planche-matieres-onglet="parametrique">
        {t("planche.matieres.onglet.parametrique")}
      </button>
    </div>
  );
  if (p.onglet === "parametrique")
    return (
      <div className="planche-liste-panneau planche-matieres" data-planche-materiaux data-planche-matieres-onglet-actif="parametrique">
        {onglets}
        <OngletParametrique key={p.parametrique.edition?.jeton ?? "nouvelle"} modele={modele} lecture={lecture} {...p.parametrique} />
      </div>
    );
  if (p.onglet === "nuanciers")
    return (
      <div className="planche-liste-panneau planche-matieres" data-planche-materiaux data-planche-matieres-onglet-actif="nuanciers">
        {onglets}
        <PanneauNuanciers etat={p.nuanciers} modele={modele} lecture={lecture} onCreer={p.onCreerDepuisTeinte} />
      </div>
    );
  if (p.onglet === "bibliotheque")
    return (
      <div className="planche-liste-panneau planche-matieres" data-planche-materiaux data-planche-matieres-onglet-actif="bibliotheque">
        {onglets}
        <PanneauBibliothequeMatieres etat={p.bibliotheque} modele={modele} lecture={lecture} onAjouter={p.onAjouterBibliotheque} />
      </div>
    );

  return (
    <div className="planche-liste-panneau planche-matieres" data-planche-materiaux data-planche-matieres-onglet-actif="modele">
      {onglets}
      <p className="inspecteur-aide" data-planche-matieres-aide>
        {t("planche.matieres.aide", { nom: nomDe(courant) })}
      </p>
      <div className="planche-matieres-outils">
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("planche.matieres.rechercher")} aria-label={t("planche.matieres.rechercher")} data-planche-matieres-recherche />
        <label>
          {t("planche.matieres.trier")}{" "}
          <select value={tri} onChange={(e) => setTri(e.target.value as TriMatieres)} data-planche-matieres-tri>
            <option value="emploi">{t("planche.matieres.tri.emploi")}</option>
            <option value="nom">{t("planche.matieres.tri.nom")}</option>
          </select>
        </label>
      </div>
      {!lecture && edition && editee && edition.genre === "modifier" && (
        <EditeurMatiere key={edition.id} modele={modele} id={edition.id} erreur={erreur} onAnnuler={() => ouvrir(null)} onEnregistrer={(c) => { const e = p.onModifier(edition.id, c); if (e) setErreur(message(e)); else ouvrir(null); }}
          onEnregistrerImage={async (c, depot, abandon) => {
            setErreur(null);
            const r = await p.onModifierAvecImage(edition.id, c, depot, abandon);
            if (abandon()) return null;
            if (!r) ouvrir(null);
            else if ("matiere" in r) setErreur(message(r.matiere));
            else return r.image;
            return null;
          }}
          texture={(choix, occupe) =>
            choix.preparee ? (
              <ImageChoisie choix={choix} garde={!!editee.texture} occupe={occupe} />
            ) : editee.texture ? (
              <SectionTexture modele={modele} matiere={editee} lecture={lecture} onRetirer={() => p.onRetirerTexture(edition.id)}>
                <EtatImage choix={choix} garde />
                <BoutonImage choix={choix} texte={t("planche.textures.autre")} desactive={false} />
              </SectionTexture>
            ) : (
              <SansTexture choix={choix} onBibliotheque={() => p.onOnglet("bibliotheque")} />
            )
          }
        >
          <ReferenceNuancierMatiere modele={modele} id={edition.id} etat={p.nuanciers} onAssocier={(x, prendre) => p.onAssocier(edition.id, x, prendre)} onRetirer={() => p.onRetirerReference(edition.id)} />
          {editee.parametrique && <SectionParametres modele={modele} matiere={editee} lecture={lecture} onModifier={() => p.onModifierParametres(edition.id)} />}
        </EditeurMatiere>
      )}
      {!lecture && edition && editee?.texture && edition.genre === "coloris" && (
        <DeclinerColoris
          key={edition.id}
          modele={modele}
          source={editee}
          {...p.coloris}
          onCreer={(...a) => {
            const e = p.coloris.onCreer(...a);
            if (!e) ouvrir(null);
            return e;
          }}
          onFermer={() => ouvrir(null)}
        />
      )}
      {p.teintesOuvert && <EncartTeintesDuModele modele={modele} etat={p.nuanciers} lecture={lecture} onSelectionner={p.onSelectionner} onRemplacer={p.onRemplacerTeintes} onExporter={p.onExporterTeintes} onFermer={() => p.onTeintes(false)} />}
      {!lecture && edition && editee && edition.genre === "supprimer" && (
        <Suppression key={edition.id} nom={editee.nom} emploi={emploi[edition.id] ?? { faces: 0, objets: 0, couches: 0 }} autres={tous.filter((x) => x.id !== edition.id)} erreur={erreur} onAnnuler={() => ouvrir(null)} onSupprimer={(report) => { const e = p.onSupprimer(edition.id, report); if (e) setErreur(message(e)); else ouvrir(null); }} />
      )}
      {!lecture && edition && editee && edition.genre === "remplacer" && (
        <Remplacement key={edition.id} onApercu={p.onApercu} modele={modele} id={edition.id} nom={editee.nom} autres={tous.filter((x) => x.id !== edition.id)} selection={p.selection} dans={p.dans} chemin={p.chemin} erreur={erreur} onAnnuler={() => ouvrir(null)} onRemplacer={(vers, portee) => { const e = p.onRemplacer(edition.id, vers, portee); if (e) setErreur(message(e)); else ouvrir(null); }} />
      )}
      {!lecture && p.palette && <ImportPalette modele={modele} nom={p.palette.nom} palette={p.palette.palette} onImporter={p.onImporterPalette} onAnnuler={p.onAnnulerPalette} />}
      <div className="planche-matieres-entete" aria-hidden="true">
        <span>{t("planche.matieres.colonne.matiere")}</span>
        <span>{t("planche.matieres.colonne.emploi")}</span>
      </div>
      <ul role="listbox" aria-label={t("panneau.materiaux")} ref={liste} onKeyDown={surClavier}>
        {materiaux.map((m) => {
          const e = emploi[m.id] ?? { faces: 0, objets: 0, couches: 0 };
          return (
            <li key={m.id} role="option" tabIndex={0} aria-selected={courant === m.id} className={courant === m.id ? "est-actif" : undefined} onClick={() => p.onChoisir(m.id)} data-planche-materiau={m.id}>
              <span className={m.texture ? "planche-pastille est-texturee" : "planche-pastille"} style={{ ...fondVignette(modele, m), opacity: m.opacite ?? 1 }} aria-hidden="true" {...(m.texture ? { "data-planche-materiau-texture": m.texture.empreinte } : {})} />
              <span className="planche-matieres-nom">
                <span translate="no">{m.nom}</span>
                {m.nuancier && <small className="planche-nuanciers-ref" data-planche-materiau-reference={m.id}>{m.nuancier.code} · {m.nuancier.nuancier}</small>}
              </span>
              <small className="planche-matieres-emploi" data-planche-materiau-emploi={m.id}>{texteEmploi(e.faces, e.objets, e.couches)}</small>
              <button
                type="button"
                className="planche-matieres-plus"
                aria-label={t("planche.matieres.actions", { nom: m.nom })}
                aria-expanded={menu === m.id}
                data-planche-materiau-menu={m.id}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setMenu(menu === m.id ? null : m.id);
                }}
              >
                ⋮
              </button>
              {menu === m.id && (
                <div className="planche-matieres-menu" role="menu" onClick={(ev) => ev.stopPropagation()}>
                  {!lecture && <button type="button" role="menuitem" data-planche-materiau-action="modifier" onClick={() => ouvrir({ genre: "modifier", id: m.id })}>{t("planche.matieres.modifier")}</button>}
                  <button type="button" role="menuitem" data-planche-materiau-action="selectionner" onClick={() => { setMenu(null); p.onSelectionner(m.id); }}>{t("planche.matieres.selectionner-ses")}</button>
                  {!lecture && m.texture && <button type="button" role="menuitem" data-planche-materiau-action="coloris" onClick={() => ouvrir({ genre: "coloris", id: m.id })}>{t("planche.coloris.menu")}</button>}
                  {!lecture && <button type="button" role="menuitem" data-planche-materiau-action="remplacer" onClick={() => ouvrir({ genre: "remplacer", id: m.id })}>{t("planche.matieres.remplacer-par")}</button>}
                  {!lecture && <button type="button" role="menuitem" data-planche-materiau-action="supprimer" onClick={() => ouvrir({ genre: "supprimer", id: m.id })}>{t("planche.matieres.supprimer")}</button>}
                </div>
              )}
            </li>
          );
        })}
        {recherche.trim() === "" && (
          <li role="option" tabIndex={0} aria-selected={courant === null} className={courant === null ? "est-actif" : undefined} onClick={() => p.onChoisir(null)} data-planche-materiau="">
            <span className="planche-pastille" style={{ background: COULEUR_MATERIAU_DEFAUT }} aria-hidden="true" />
            <span className="planche-matieres-nom">{t("planche.materiau.defaut")}</span>
            <small className="planche-matieres-emploi">{texteEmploi(emploi[DEFAUT]?.faces ?? 0, 0)}</small>
          </li>
        )}
      </ul>
      {tous.length === 0 && <p className="inspecteur-aide">{t("planche.materiau.aucun")}</p>}
      {tous.length > 0 && materiaux.length === 0 && <p className="inspecteur-aide" data-planche-matieres-aucune>{t("planche.matieres.aucune")}</p>}
      {!lecture && (
        <form
          className="planche-matieres-creation"
          onSubmit={(e) => {
            e.preventDefault();
            const n = nom.trim() || `${t("planche.materiau.nouveau")} ${tous.length + 1}`;
            p.onCreer(n, couleur);
            setNom("");
          }}
          data-planche-materiau-creation
        >
          <strong>{t("planche.materiau.nouveau")}</strong>
          <span aria-hidden="true">·</span>
          <label>
            {t("planche.materiau.nom")}
            <input value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" maxLength={NOM_MATIERE_MAX} placeholder="…" data-planche-materiau-nom />
          </label>
          <label>
            {t("planche.materiau.couleur")}
            <input type="color" value={couleur} onChange={(e) => setCouleur(e.target.value)} data-planche-materiau-couleur />
          </label>
          <button type="submit" data-planche-materiau-creer>{t("planche.materiau.creer")}</button>
        </form>
      )}
    </div>
  );
}

function EditeurMatiere({ modele, id, erreur, onAnnuler, onEnregistrer, onEnregistrerImage, texture, children }: {
  modele: Modele;
  id: string;
  erreur: string | null;
  onAnnuler: () => void;
  onEnregistrer: (c: ChampsMatiere) => void;
  /** Rend la phrase d'un refus de l'image, à montrer près d'elle. */
  onEnregistrerImage: (c: ChampsMatiere, depot: DepotImage, abandon: () => boolean) => Promise<string | null>;
  texture: (choix: ChoixImage, occupe: boolean) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const m = modele.annotations!.materiaux[id]!;
  const motifs = Object.values(modele.annotations?.motifs ?? {});
  const [nom, setNom] = useState(m.nom);
  const [couleur, setCouleur] = useState(m.couleur);
  const [motif, setMotif] = useState<string>(m.motif ?? "");
  const [opacite, setOpacite] = useState(String(Math.round((m.opacite ?? 1) * 100)));
  // « Associer et prendre la teinte », Remplacer ou Annuler changent la couleur enregistrée : seul le champ couleur suit,
  // les autres champs en cours de saisie et la section de référence restent tels quels.
  useEffect(() => setCouleur(m.couleur), [m.couleur]);
  const e = emploiMatieres(modele)[id] ?? { faces: 0, objets: 0, couches: 0 };
  const choix = useChoixImage(m);
  const [occupe, setOccupe] = useState(false);
  // « Annuler » pendant l'envoi abandonne le changement ; fermer le panneau ne l'abandonne pas (Enregistrer est demandé).
  const abandonne = useRef(false);
  return (
    <form
      className="planche-matieres-encart"
      data-planche-matieres-modifier={id}
      onSubmit={(ev) => {
        ev.preventDefault();
        const o = Number(opacite.replace(",", "."));
        const champs = { nom, couleur, motif: motif === "" ? null : motif, opacite: Number.isFinite(o) ? o / 100 : Number.NaN };
        if (!choix.preparee) return onEnregistrer(champs);
        if (!choix.depot || occupe) return;
        setOccupe(true);
        choix.refuser(null);
        void onEnregistrerImage(champs, choix.depot, () => abandonne.current).then((refus) => {
          setOccupe(false);
          if (refus) choix.refuser(refus);
        });
      }}
    >
      <h4>{t("planche.matieres.modifier.titre", { nom: m.nom })}</h4>
      <label>
        {t("planche.materiau.nom")} <input value={nom} onChange={(ev) => setNom(ev.target.value)} maxLength={NOM_MATIERE_MAX} autoComplete="off" data-planche-matieres-modifier-nom />
      </label>
      <label>
        {t("planche.materiau.couleur")} <input type="color" value={couleur} onChange={(ev) => setCouleur(ev.target.value)} data-planche-matieres-modifier-couleur /> <code className="planche-matieres-hex">{couleur}</code>
      </label>
      <div className="planche-matieres-rangee">
      <label>
        {t("planche.matieres.hachure")}{" "}
        <select value={motif} onChange={(ev) => setMotif(ev.target.value)} data-planche-matieres-modifier-motif>
          <option value="">{t("planche.matieres.aplat")}</option>
          {motifs.map((x) => (
            <option key={x.id} value={x.id} translate="no">{x.nom}</option>
          ))}
        </select>
      </label>
      <label>
        {t("planche.matieres.opacite")} <input value={opacite} onChange={(ev) => setOpacite(ev.target.value)} inputMode="numeric" size={4} data-planche-matieres-modifier-opacite /> %
      </label>
      </div>
      {children}
      {texture(choix, occupe)}
      {erreur && <p className="planche-erreur" role="alert">{erreur}</p>}
      {occupe && <p role="status" data-planche-texture-depot>{t("planche.textures.depot")}</p>}
      <p className="planche-matieres-valider">
        <button type="submit" className="est-principal" disabled={occupe || choix.enLecture || (!!choix.preparee && !choix.depot)} data-planche-matieres-enregistrer>{t("planche.matieres.enregistrer")}</button>{" "}
        <button type="button" onClick={() => { abandonne.current = true; onAnnuler(); }}>{t("planche.matieres.annuler")}</button>
      </p>
      <p className="inspecteur-aide">{t("planche.matieres.modifier.note", { emploi: texteEmploi(e.faces, e.objets, e.couches) })}</p>
    </form>
  );
}

function ChoixMatiere({ valeur, autres, onChange, attribut }: { valeur: string; autres: readonly { id: string; nom: string }[]; onChange: (v: string) => void; attribut: string }) {
  return (
    <select value={valeur} onChange={(ev) => onChange(ev.target.value)} {...{ [attribut]: "" }}>
      <option value="">{t("planche.materiau.defaut")}</option>
      {autres.map((x) => (
        <option key={x.id} value={x.id} translate="no">{x.nom}</option>
      ))}
    </select>
  );
}

function Suppression({ nom, emploi, autres, erreur, onAnnuler, onSupprimer }: { nom: string; emploi: { faces: number; objets: number; couches: number }; autres: readonly { id: string; nom: string }[]; erreur: string | null; onAnnuler: () => void; onSupprimer: (report: string | null) => void }) {
  const [report, setReport] = useState("");
  const vide = emploi.faces === 0 && emploi.objets === 0 && emploi.couches === 0;
  return (
    <div className="planche-matieres-encart est-danger" data-planche-matieres-supprimer>
      <h4>{t("planche.matieres.supprimer.titre", { nom })}</h4>
      {vide ? (
        <p>{t("planche.matieres.supprimer.rien")}</p>
      ) : (
        <label>
          {t("planche.matieres.supprimer.reporter", { emploi: texteEmploi(emploi.faces, emploi.objets, emploi.couches) })} <ChoixMatiere valeur={report} autres={autres} onChange={setReport} attribut="data-planche-matieres-report" />
        </label>
      )}
      {erreur && <p className="planche-erreur" role="alert">{erreur}</p>}
      <p>
        <button type="button" className="est-danger" onClick={() => onSupprimer(report === "" ? null : report)} data-planche-matieres-confirmer-suppression>{t("planche.matieres.supprimer.bouton")}</button>{" "}
        <button type="button" onClick={onAnnuler}>{t("planche.matieres.annuler")}</button>
      </p>
      <p className="inspecteur-aide">{t("planche.matieres.supprimer.note")}</p>
    </div>
  );
}

function Remplacement(p: { onApercu: (ids: readonly string[] | null) => void; modele: Modele; id: string; nom: string; autres: readonly { id: string; nom: string }[]; selection: readonly string[]; dans: string | undefined; chemin: readonly string[]; erreur: string | null; onAnnuler: () => void; onRemplacer: (vers: string | null, portee: PorteeRemplacement) => void }) {
  const [vers, setVers] = useState(p.autres[0]?.id ?? "");
  const [ou, setOu] = useState<"planche" | "selection">("planche");
  const portee: PorteeRemplacement = ou === "planche" ? { genre: "planche" } : { genre: "selection", dans: p.dans, chemin: p.chemin, ids: p.selection };
  const b = bilanRemplacement(p.modele, p.id, portee);
  const cle = `${ou}|${p.selection.join(",")}`;
  useEffect(() => {
    const ids = elementsDeMatiere(p.modele, p.id, p.dans);
    const dedans = new Set(p.selection);
    p.onApercu(ou === "planche" ? ids : ids.filter((x) => dedans.has(x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, p.id]);
  const total = b.rectos + b.versos + b.objets + b.couches;
  return (
    <div className="planche-matieres-encart" data-planche-matieres-remplacer={p.id}>
      <h4>{t("planche.matieres.remplacer.titre", { nom: p.nom })}</h4>
      <label>
        {t("planche.matieres.remplacer.par")} <span className="planche-pastille" style={{ background: vers === "" ? COULEUR_MATERIAU_DEFAUT : (p.modele.annotations?.materiaux[vers]?.couleur ?? COULEUR_MATERIAU_DEFAUT) }} aria-hidden="true" /> <ChoixMatiere valeur={vers} autres={p.autres} onChange={setVers} attribut="data-planche-matieres-vers" />
      </label>
      <label>
        {t("planche.matieres.remplacer.dans")}{" "}
        <select value={ou} onChange={(ev) => setOu(ev.target.value as "planche" | "selection")} data-planche-matieres-portee>
          <option value="planche">{t("planche.matieres.remplacer.planche")}</option>
          <option value="selection" disabled={p.selection.length === 0}>{t("planche.matieres.remplacer.selection")}</option>
        </select>
      </label>
      <table className="planche-matieres-bilan" data-planche-matieres-bilan>
        <caption>{t("planche.matieres.remplacer.sera")}</caption>
        <tbody>
          <tr><th>{t("planche.matieres.remplacer.rectos")}</th><td>{b.rectos}</td></tr>
          <tr><th>{t("planche.matieres.remplacer.versos")}</th><td>{b.versos}</td></tr>
          <tr><th>{t("planche.matieres.remplacer.objets")}</th><td>{b.objets}</td></tr>
          {b.couches > 0 && <tr data-planche-matieres-bilan-couches={b.couches}><th>{t("planche.matieres.remplacer.couches")}</th><td>{b.couches}</td></tr>}
          {b.definitionsPartagees > 0 && (
            <tr className="est-avertissement"><th>{t("planche.matieres.remplacer.partages")}</th><td>{t("planche.matieres.remplacer.partages.valeur", { definitions: String(b.definitionsPartagees), occurrences: String(b.occurrencesPartagees) })}</td></tr>
          )}
        </tbody>
      </table>
      <p className="inspecteur-aide">{t("planche.matieres.remplacer.apercu")}</p>
      {p.erreur && <p className="planche-erreur" role="alert">{p.erreur}</p>}
      <p>
        <button type="button" className="est-principal" disabled={total === 0} onClick={() => p.onRemplacer(vers === "" ? null : vers, portee)} data-planche-matieres-confirmer-remplacement>{t("planche.matieres.remplacer.bouton")}</button>{" "}
        <button type="button" onClick={p.onAnnuler}>{t("planche.matieres.annuler")}</button>
      </p>
      <p className="inspecteur-aide">{t("planche.matieres.remplacer.note", { nom: p.nom })}</p>
    </div>
  );
}

/**
 * Import d'une palette (F12, lot 2 ; maquette `f12-lot2c-palette.png`) : bilan ligne par ligne avant accord. Même nom et
 * même couleur : déjà dans le modèle ; nom pris avec une autre couleur : ajoutée sous « Nom (2) ». Aucune matière
 * existante n'est modifiée ; la hachure et l'emploi ne voyagent pas avec la palette.
 */
function ImportPalette({ modele, nom, palette, onImporter, onAnnuler }: { modele: Modele; nom: string; palette: Palette; onImporter: () => void; onAnnuler: () => void }) {
  const bilan = bilanImportPalette(modele, palette);
  const n = bilan.filter((l) => l.resultat !== "deja").length;
  return (
    <div className="planche-matieres-encart" data-planche-matieres-palette={n}>
      <h4>{t("planche.matieres.palette.titre", { fichier: nom })}</h4>
      <table className="planche-matieres-bilan">
        <thead>
          <tr><th>{t("planche.matieres.colonne.matiere")}</th><th>{t("planche.matieres.palette.resultat")}</th></tr>
        </thead>
        <tbody>
          {bilan.map((l, i) => (
            <tr key={i} className={l.resultat === "renommee" ? "est-avertissement" : undefined} data-planche-matieres-palette-ligne={l.resultat}>
              <td><span className="planche-pastille" style={{ background: l.couleur }} aria-hidden="true" /> <span translate="no">{l.nom}</span></td>
              <td>{l.resultat === "deja" ? t("planche.matieres.palette.deja") : l.resultat === "ajoutee" ? t("planche.matieres.palette.ajoutee") : t("planche.matieres.palette.renommee", { nom: l.nomFinal })}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="inspecteur-aide">{t("planche.matieres.palette.transporte")}</p>
      <p>
        <button type="button" className="est-principal" disabled={n === 0} onClick={onImporter} data-planche-matieres-palette-importer>{t("planche.matieres.palette.bouton", { n: String(n) })}</button>{" "}
        <button type="button" onClick={onAnnuler} data-planche-matieres-palette-annuler>{t("planche.matieres.annuler")}</button>
      </p>
      <p className="inspecteur-aide">{t("planche.matieres.palette.note")}</p>
    </div>
  );
}

/** (F12, lot 7a) Paramètres gardés sur une matière paramétrique et sa hachure associée (maquette 7c). */
function SectionParametres({ modele, matiere, lecture, onModifier }: { modele: Modele; matiere: Materiau; lecture: boolean; onModifier: () => void }) {
  const x = matiere.parametrique!;
  const mm = (v: number | undefined) => (v === undefined ? "" : String(Math.round(v * 1e6) / 1e3));
  const dims = [x.longueur, x.hauteur, x.largeur].filter((v) => v !== undefined).map(mm).join(" × ");
  const pierre = x.assises ? `${x.assises.map(mm).join(";")} · ${mm(x.longueurMin)}–${mm(x.longueurMax)}` : "";
  const motif = matiere.motif ? modele.annotations?.motifs?.[matiere.motif] : undefined;
  return (
    <section className="planche-parametrique-section" data-planche-materiau-parametres={matiere.id}>
      <h5>{t("planche.parametrique.section")}</h5>
      <p>
        {t(`planche.parametrique.genre.${x.genre}`)} · {t(`planche.parametrique.appareil.${x.appareil}`)} · {dims || pierre} mm · {t("planche.parametrique.resume.joint", { j: mm(x.joint) })} · {t("planche.parametrique.resume.couleurs", { n: String(x.couleurs.length) })}
        {x.couleurs.length > 1 || x.genre === "pierre" || x.appareil === "anglaise" ? ` · ${t("planche.parametrique.resume.graine", { g: String(x.graine) })}` : ""}
      </p>
      {motif && motif.source.genre === "parametrique" && <p className="inspecteur-aide" data-planche-materiau-hachure={motif.id}>{t("planche.parametrique.resume.hachure", { nom: motif.nom, pas: String(x.pasPapier ?? "") })}</p>}
      {!lecture && <button type="button" onClick={onModifier} data-planche-materiau-modifier-parametres={matiere.id}>{t("planche.parametrique.modifier")}</button>}
    </section>
  );
}
