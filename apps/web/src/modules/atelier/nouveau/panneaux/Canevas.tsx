/**
 * Disposition « Canevas » (D-156, ergonomie de référence SketchUp pour le Web) : le dessin occupe toute la zone,
 * outils et panneaux flottent par-dessus sans jamais le redimensionner. Les cinq repères de l'Atelier (UX1) restent
 * présents en permanence : la colonne d'icônes de droite ouvre chacun dans un panneau flottant exclusif (un seul à
 * la fois). Rien n'est dupliqué : navigateur, inspecteur, modifications et versions sont les panneaux existants.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { etatUi, type EtatUi, type PanneauFlottant } from "../etat-ui";
import { OUTILS_PAR_ID, type Outil } from "../outils";
import { libelleTouche, raccourciDe } from "../raccourcis";
import { t } from "../messages";
import { IconeAtelier, IconeOutil } from "../../icones/Icone";

/** Panneaux proposés dans la colonne, dans l'ordre (étiquette, pictogramme, raccourci d'accessibilité). */
export const PANNEAUX_CANEVAS: { id: PanneauFlottant; libelle: string; picto: ReactNode }[] = [
  { id: "instructeur", libelle: t("panneau.instructeur"), picto: <IconeAtelier nom="instructeur" taille={20} /> },
  { id: "entite", libelle: t("panneau.entite"), picto: <IconeAtelier nom="entite" taille={20} /> },
  { id: "outliner", libelle: t("panneau.outliner"), picto: <IconeAtelier nom="navigateur" taille={20} /> },
  { id: "modifications", libelle: t("panneau.modifications"), picto: <IconeAtelier nom="modifications" taille={20} /> },
  { id: "versions", libelle: t("panneau.versions"), picto: <IconeAtelier nom="versions" taille={20} /> },
  { id: "affichage", libelle: t("panneau.affichage"), picto: <IconeAtelier nom="affichage" taille={20} /> },
  { id: "materiaux", libelle: t("panneau.materiaux"), picto: <IconeAtelier nom="materiaux" taille={20} /> },
  { id: "modele", libelle: t("panneau.modele"), picto: <IconeAtelier nom="modele" taille={20} /> },
  { id: "navigation", libelle: t("panneau.navigation"), picto: <IconeAtelier nom="navigation" taille={20} /> },
  { id: "raccourcis", libelle: t("panneau.raccourcis"), picto: <IconeAtelier nom="raccourcis" taille={20} /> },
];

/** Accès de la colonne vers les réglages de la vue 3D (scènes = vues 3D enregistrées D-053, styles par classe D-135). */
export const ACCES_3D: { id: string; libelle: string; aide: string; picto: ReactNode; selecteur: string }[] = [
  { id: "scenes", libelle: t("panneau.scenes"), aide: t("panneau.scenes.aide"), picto: <IconeAtelier nom="scenes" taille={20} />, selecteur: "[data-vues-3d]" },
  { id: "styles", libelle: t("panneau.styles"), aide: t("panneau.styles.aide"), picto: <IconeAtelier nom="styles" taille={20} />, selecteur: "[data-styles-classes]" },
];

/** Passe en 3D puis déplie le réglage demandé (la vue 3D se charge à la demande : on l'attend jusqu'à 5 s). */
export function ouvrirDans3D(selecteur: string): void {
  etatUi.set({ mode: "3d", panneauFlottant: null });
  const debut = performance.now();
  const essayer = () => {
    const d = document.querySelector<HTMLDetailsElement>(selecteur);
    if (d) {
      d.open = true;
      d.querySelector<HTMLElement>("summary")?.focus();
      return;
    }
    if (performance.now() - debut < 5000) window.setTimeout(essayer, 100);
  };
  essayer();
}

export function ColonnePanneaux({ ui, alertes, panneaux = PANNEAUX_CANEVAS }: { ui: EtatUi; alertes: number; panneaux?: { id: PanneauFlottant; libelle: string; picto: ReactNode }[] }) {
  return (
    <nav className="canevas-colonne" aria-label={t("canevas.panneaux")} data-canevas-colonne>
      {panneaux.map((p) => (
        <button key={p.id} type="button" className="canevas-icone" aria-pressed={ui.panneauFlottant === p.id} data-panneau-icone={p.id} onClick={() => etatUi.basculerPanneau(p.id)} title={p.libelle}>
          <span aria-hidden="true" className="canevas-picto">{p.picto}</span>
          <span className="canevas-etiquette">{p.libelle}</span>
          {p.id === "modifications" && alertes > 0 && <span className="pastille">{alertes}</span>}
        </button>
      ))}
      {ACCES_3D.map((a) => (
        <button key={a.id} type="button" className="canevas-icone" data-acces-3d={a.id} onClick={() => ouvrirDans3D(a.selecteur)} title={a.aide}>
          <span aria-hidden="true" className="canevas-picto">{a.picto}</span>
          <span className="canevas-etiquette">{a.libelle}</span>
        </button>
      ))}
    </nav>
  );
}

/** Cadre d'un panneau flottant (titre, contenu défilant, poignée de repli). À l'ouverture, le focus va au panneau ;
 * Échap ou × le ferment et rendent le focus à son icône (clavier, D-161). */
export function CadrePanneau({ id, titre, children }: { id: PanneauFlottant; titre: string; children: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const fermer = () => {
    etatUi.set({ panneauFlottant: null });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-panneau-icone="${id}"]`)?.focus());
  };
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="canevas-panneau"
      id={`canevas-panneau-${id}`}
      aria-label={titre}
      data-panneau-flottant={id}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        fermer();
      }}
    >
      <header className="canevas-panneau-tete">
        <h3>{titre}</h3>
        <button type="button" className="canevas-fermer" onClick={fermer} aria-label={t("panneau.fermer", { titre })}><IconeAtelier nom="fermer" /></button>
      </header>
      <div className="canevas-panneau-corps">{children}</div>
      <button type="button" className="canevas-poignee" onClick={fermer} aria-label={t("panneau.replier", { titre })} />
    </section>
  );
}

/** Étapes d'une opération tirées de l'aide de l'outil (phrases séparées par « ; » ou « . »). */
export function etapesOutil(o: Outil): string[] {
  return o.aide
    .split(/\s*;\s*|\.\s+/)
    .map((x) => x.trim().replace(/\.$/, ""))
    .filter(Boolean)
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1));
}

/** Instructeur (D-156) : l'outil actif expliqué — description, opération en étapes, astuces. */
export function Instructeur({ ui }: { ui: EtatUi }) {
  const o = OUTILS_PAR_ID[ui.outil];
  if (!o) return <p className="inspecteur-aide">Aucun outil actif.</p>;
  const touche = libelleTouche(raccourciDe(o, ui.raccourcis));
  return (
    <div className="instructeur" data-instructeur={o.id}>
      <p className="instructeur-outil">
        <span aria-hidden="true" className="canevas-picto"><IconeOutil id={o.id} taille={20} /></span> <strong>{o.libelle}</strong>
      </p>
      <h4>Opération</h4>
      <ol>{etapesOutil(o).map((e, i) => <li key={i}>{e}</li>)}</ol>
      <h4>Astuces</h4>
      <ul>
        <li>Exemple : {o.exemple}</li>
        {touche && <li>Raccourci : <kbd>{touche}</kbd></li>}
        <li>Valeur exacte : tapez-la pendant le tracé dans le champ Mesures (longueur, « dx;dy », facteur ou angle), puis Entrée.</li>
        <li>Échap : annule le tracé en cours, puis revient à l'outil précédent.</li>
        {o.condition && <li>Disponible {o.condition === "niveau" ? "quand un niveau est actif" : o.condition === "selection" ? "avec une sélection" : o.condition === "selection-mur" ? "avec un mur sélectionné" : "avec une ligne sélectionnée"}.</li>}
      </ul>
    </div>
  );
}
