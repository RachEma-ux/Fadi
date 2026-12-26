/**
 * Liste « Mes scènes » organisée (famille F14, lot 1 ; maquettes `analyses/familles/F14-Scenes/maquettes/f14-lot1-*.png`,
 * validées par Roch le 29.11.2026, point 36) : dossiers repliables (un seul niveau), poignée pour glisser, menu ⋯ d'une
 * ligne (Renommer, Dupliquer, Ranger dans…, Monter, Descendre, Supprimer), renommage dans la ligne. Sur téléphone, pas de
 * poignée : le menu s'ouvre en bas de l'écran avec Monter et Descendre. Les opérations viennent de `scenes-liste.ts`.
 */
import { listeScenes, type CibleListe, type DossierScenes, type ElementListeScenes, type Id, type Modele, type Scene } from "@parcours/sandbox-planche-model";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./liste-scenes.css";
import { LotScenes, type ActionsLotsScenes } from "./lot-scenes-ui";

/** Élément en cours de renommage dans la ligne. */
export type EditionListe = CibleListe | null;

export interface ActionsListeScenes {
  lots?: ActionsLotsScenes;
  vignettes?: { readonly urls: ReadonlyMap<Id,string>; readonly attente?: ReadonlySet<Id>; readonly montrer?: (id: Id, visible: boolean) => void; readonly recalculer: () => void };

  appliquer: (s: Scene) => void;
  renommer: (cible: CibleListe, nom: string) => void;
  dupliquer: (id: Id) => void;
  supprimer: (id: Id) => void;
  creerDossier: () => void;
  supprimerDossier: (id: Id) => void;
  deplacer: (cible: CibleListe, dossier: Id | null, index: number) => void;
  decaler: (cible: CibleListe, sens: -1 | 1) => void;
}

interface Ligne {
  readonly cible: CibleListe;
  readonly dossier: Id | null;
  readonly index: number;
  readonly scene?: Scene;
  readonly dossierScenes?: DossierScenes;
  readonly nombre?: number;
}

const memeCible = (a: CibleListe | null, b: CibleListe) => !!a && a.genre === b.genre && a.id === b.id;
const cle = (c: CibleListe) => `${c.genre}:${c.id}`;

/** Lignes affichées : premier niveau, et le contenu des dossiers dépliés, avec leur place dans leur conteneur. */
function lignes(elements: readonly ElementListeScenes[], replies: ReadonlySet<Id>): Ligne[] {
  return elements.flatMap((e, i): Ligne[] => {
    if (e.genre === "scene") return [{ cible: { genre: "scene", id: e.scene.id }, dossier: null, index: i, scene: e.scene }];
    const tete: Ligne = { cible: { genre: "dossier", id: e.dossier.id }, dossier: null, index: i, dossierScenes: e.dossier, nombre: e.scenes.length };
    return replies.has(e.dossier.id) ? [tete] : [tete, ...e.scenes.map((s, j): Ligne => ({ cible: { genre: "scene", id: s.id }, dossier: e.dossier.id, index: j, scene: s }))];
  });
}

export function ListeMesScenes({ modele, lecture, active, edition, onEdition, actions, exclues, onCocher }: { modele: Modele; lecture: boolean; active: Id | null; edition: EditionListe; onEdition: (e: EditionListe) => void; actions: ActionsListeScenes; exclues?: ReadonlySet<Id>; onCocher?: (id: Id, coche: boolean) => void }) {
  const elements = listeScenes(modele);
  const [grille,setGrille] = useState(false);
  const [replies, setReplies] = useState<ReadonlySet<Id>>(new Set());
  const [menu, setMenu] = useState<{ cible: CibleListe; page: "actions" | "ranger" } | null>(null);
  const [tenu, setTenu] = useState<CibleListe | null>(null);
  const [depot, setDepot] = useState<{ cle: string; ou: "avant" | "apres" | "dans" } | null>(null);
  // Un renommage lancé au clavier (Maj+M, R ou D) sur une scène d'un dossier replié rouvre ce dossier : le champ doit se voir.
  const dossierEdite = edition?.genre === "scene" ? (modele.annotations?.scenes?.[edition.id]?.dossier ?? null) : null;
  useEffect(() => {
    if (dossierEdite && replies.has(dossierEdite)) setReplies((r) => new Set([...r].filter((id) => id !== dossierEdite)));
  }, [dossierEdite, replies]);
  const lignesAffichees = lignes(elements, replies);
  // Seules les lignes à l'écran demandent leur vignette ; les autres la demandent en y arrivant.
  const arbre = useRef<HTMLUListElement | null>(null);
  const montrer = actions.vignettes?.montrer;
  const scenesAffichees = JSON.stringify(lignesAffichees.flatMap((l) => (l.scene ? [l.scene.id] : [])));
  useEffect(() => {
    if (!montrer || !arbre.current) return;
    const idDe = (e: Element) => (e as HTMLElement).dataset["plancheScene"]!;
    const observateur = new IntersectionObserver((entrees) => entrees.forEach((e) => montrer(idDe(e.target), e.isIntersecting)));
    const suivies = [...arbre.current.querySelectorAll("li[data-planche-scene]")];
    suivies.forEach((e) => observateur.observe(e));
    return () => {
      observateur.disconnect();
      suivies.filter((e) => !e.isConnected).forEach((e) => montrer(idDe(e), false));
    };
  }, [montrer, scenesAffichees]);
  const dossiers = elements.flatMap((e) => (e.genre === "dossier" ? [e.dossier] : []));
  const basculer = (id: Id) => setReplies((r) => {
    const n = new Set(r);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  // Dépôt d'une ligne glissée : avant ou après une ligne de son conteneur, ou dans un dossier (en fin de dossier).
  const ouDeposer = (l: Ligne, e: DragEvent<HTMLLIElement>): "avant" | "apres" | "dans" | null => {
    if (!tenu || memeCible(tenu, l.cible)) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / Math.max(1, r.height);
    if (tenu.genre === "dossier" && l.dossier !== null) return null;
    if (l.cible.genre === "dossier" && tenu.genre === "scene" && y > 0.25 && y < 0.75) return "dans";
    return y < 0.5 ? "avant" : "apres";
  };
  const deposer = (l: Ligne, ou: "avant" | "apres" | "dans") => {
    if (!tenu) return;
    if (ou === "dans") return actions.deplacer(tenu, l.cible.id, Number.MAX_SAFE_INTEGER);
    const source = lignesAffichees.find((x) => memeCible(tenu, x.cible));
    let index = l.index + (ou === "apres" ? 1 : 0);
    // Dans le même conteneur, la ligne tenue est d'abord retirée : les rangs qui la suivent reculent d'un cran.
    if (source && source.dossier === l.dossier && source.index < index) index -= 1;
    actions.deplacer(tenu, l.dossier, index);
  };

  const ligneMenu = menu ? lignesAffichees.find((l) => memeCible(menu.cible, l.cible)) ?? null : null;
  const nomMenu = ligneMenu?.scene?.nom ?? ligneMenu?.dossierScenes?.nom ?? "";
  const fermerMenu = () => setMenu(null);
  const conteneurMenu = ligneMenu ? (ligneMenu.dossier === null ? elements.length : (elements.find((e) => e.genre === "dossier" && e.dossier.id === ligneMenu.dossier) as { scenes: readonly Scene[] } | undefined)?.scenes.length ?? 0) : 0;

  return (
    <div className="planche-liste-scenes" data-planche-liste-scenes data-planche-scene-grille={grille ? "oui" : "non"}>
      <div className="barre-groupe">
        <button type="button" disabled={lecture} onClick={actions.creerDossier} data-planche-scene-dossier-nouveau>
          <IconeSandbox nom="dossierNouveau" /> {t("planche.scenes.dossier.nouveau")}
        </button>
        {actions.vignettes && <>
          <button type="button" disabled={!Object.keys(modele.annotations?.scenes ?? {}).length}
            onClick={actions.vignettes.recalculer} data-planche-scene-vignettes-actualiser>
            {t("planche.scene.recalculer-vignettes-scenes")}
          </button>
          <button type="button" className="planche-liste-scenes-grille-mobile" aria-pressed={grille}
            onClick={()=>setGrille(v=>!v)}>{t("planche.scene.vignettes-grille")}</button>
        </>}

      </div>
      {!lecture && actions.lots && <LotScenes modele={modele} active={active} actions={actions.lots} />}
      {elements.length === 0 && <p className="inspecteur-aide">{t("planche.scenes.aucune")}</p>}
      <ul ref={arbre} className="planche-liste-panneau planche-liste-scenes-arbre">
        {lignesAffichees.map((l) => {
          const k = cle(l.cible);
          const enEdition = memeCible(edition, l.cible);
          const nom = l.scene?.nom ?? l.dossierScenes?.nom ?? "";
          const image = l.scene ? actions.vignettes?.urls.get(l.scene.id) : undefined;

          const classes = ["planche-liste-scenes-ligne", l.dossier !== null ? "est-dans-dossier" : "", l.cible.genre === "dossier" ? "est-dossier" : "", l.scene && active === l.scene.id ? "est-actif" : "", memeCible(tenu, l.cible) ? "est-tenu" : "", depot?.cle === k ? `depot-${depot.ou}` : ""].filter(Boolean).join(" ");
          return (
            <li
              key={k}
              className={classes}
              data-planche-scene={l.scene?.id}
              data-planche-scene-dossier={l.dossierScenes?.id}
              draggable={!lecture && !enEdition}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", k);
                setTenu(l.cible);
              }}
              onDragEnd={() => {
                setTenu(null);
                setDepot(null);
              }}
              onDragOver={(e) => {
                const ou = ouDeposer(l, e);
                if (!ou) return;
                e.preventDefault();
                if (depot?.cle !== k || depot.ou !== ou) setDepot({ cle: k, ou });
              }}
              onDragLeave={() => depot?.cle === k && setDepot(null)}
              onDrop={(e) => {
                const ou = ouDeposer(l, e);
                e.preventDefault();
                if (ou) deposer(l, ou);
                setTenu(null);
                setDepot(null);
              }}
            >
              {!lecture && (
                <span className="planche-liste-scenes-poignee" aria-hidden="true" title={t("planche.scenes.glisser")}>
                  <IconeSandbox nom="poignee" />
                </span>
              )}
              {l.scene && onCocher && <input type="checkbox" checked={!exclues?.has(l.scene.id)} onChange={(e) => onCocher(l.cible.id, e.target.checked)} aria-label={t("planche.f17.serie.cocher", { nom: l.scene.nom })} data-planche-scene-cochee={l.scene.id} />}
              {enEdition ? (
                <ChampNom
                  valeur={nom}
                  etiquette={t(l.cible.genre === "scene" ? "planche.scenes.nom-scene" : "planche.scenes.dossier.nom")}
                  onValider={(v) => {
                    onEdition(null);
                    if (v.trim() && v.trim() !== nom) actions.renommer(l.cible, v);
                  }}
                  onAnnuler={() => onEdition(null)}
                />
              ) : l.scene ? (
                <button type="button" className="planche-ligne-choix" onClick={() => actions.appliquer(l.scene!)} data-planche-scene-choisir={l.scene.id}>
                  {image && <img src={image} alt="" width={80} height={45} loading="lazy" decoding="async"
                    draggable={false} className="planche-liste-scenes-vignette" data-planche-scene-vignette={l.scene.id} />}
                  {!image && actions.vignettes?.attente?.has(l.scene.id) && <span className="planche-liste-scenes-attente" aria-hidden="true"
                    title={t("planche.scenes.vignette-attente")} data-planche-scene-vignette-attente={l.scene.id} />}
                  <span className="planche-liste-scenes-nom" translate="no">{l.scene.nom}</span>{" "}
                  <span className="inspecteur-aide planche-liste-scenes-detail">
                    {l.scene.projection === "parallele" ? t("planche.scene.parallele") : `${Math.round(l.scene.champDeVision)}°${l.scene.verticales ? ` · ${t("planche.scene.verticales")}` : ""}`}
                    {l.scene.projection === "parallele" && l.scene.echelle ? ` · 1:${l.scene.echelle}` : ""}
                    {l.scene.repere ? ` · ${t("planche.scenes.repere")}` : ""}
                    {onCocher && l.scene.soleil ? ` · ${t("planche.f17.serie.soleil-garde")}` : ""}
                  </span>
                </button>
              ) : (
                <button type="button" className="planche-ligne-choix planche-liste-scenes-dossier" aria-expanded={!replies.has(l.cible.id)} onClick={() => basculer(l.cible.id)} data-planche-scene-dossier-basculer={l.cible.id}>
                  <IconeSandbox nom={replies.has(l.cible.id) ? "sousMenu" : "menu"} />
                  <IconeSandbox nom="typeGroupe" />
                  <span className="planche-liste-scenes-nom">{nom}</span> <span className="inspecteur-aide">({l.nombre})</span>
                </button>
              )}
              {!lecture && !enEdition && (
                <button
                  type="button"
                  className={`canevas-icone${memeCible(menu?.cible ?? null, l.cible) ? " est-ouvert" : ""}`}
                  aria-label={t(l.cible.genre === "scene" ? "planche.scenes.actions" : "planche.scenes.dossier.actions")}
                  title={t(l.cible.genre === "scene" ? "planche.scenes.actions" : "planche.scenes.dossier.actions")}
                  aria-haspopup="menu"
                  aria-expanded={memeCible(menu?.cible ?? null, l.cible)}
                  onClick={() => setMenu(memeCible(menu?.cible ?? null, l.cible) ? null : { cible: l.cible, page: "actions" })}
                  data-planche-scene-menu={k}
                >
                  <IconeSandbox nom="ligneActions" />
                </button>
              )}
              {menu && memeCible(menu.cible, l.cible) && ligneMenu && (
                <MenuLigne
                  titre={nomMenu}
                  page={menu.page}
                  ligne={ligneMenu}
                  dossiers={dossiers}
                  dernier={ligneMenu.index >= conteneurMenu - 1}
                  onPage={(page) => setMenu({ cible: l.cible, page })}
                  onFermer={fermerMenu}
                  actions={actions}
                  onRenommer={() => {
                    fermerMenu();
                    onEdition(l.cible);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MenuLigne({ titre, page, ligne, dossiers, dernier, onPage, onFermer, actions, onRenommer }: {
  titre: string;
  page: "actions" | "ranger";
  ligne: Ligne;
  dossiers: readonly DossierScenes[];
  dernier: boolean;
  onPage: (p: "actions" | "ranger") => void;
  onFermer: () => void;
  actions: ActionsListeScenes;
  onRenommer: () => void;
}) {
  const premier = useRef<HTMLButtonElement | null>(null);
  useEffect(() => premier.current?.focus(), [page]);
  const faire = (fn: () => void) => () => {
    onFermer();
    fn();
  };
  const scene = ligne.cible.genre === "scene";
  return (
    <>
      <div className="planche-liste-scenes-voile" onPointerDown={onFermer} aria-hidden="true" />
      <div
        className="planche-liste-scenes-menu"
        role="menu"
        aria-label={titre}
        data-planche-scene-menu-ouvert
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onFermer();
          }
        }}
      >
        <div className="planche-liste-scenes-menu-titre">{titre}</div>
        {page === "actions" ? (
          <>
            <button type="button" role="menuitem" ref={premier} onClick={onRenommer} data-planche-scene-action="renommer">
              <IconeSandbox nom="menuRenommer" /> <span>{t("planche.scenes.renommer")}</span>
              {scene && <kbd>Maj+M, R</kbd>}
            </button>
            {scene && (
              <button type="button" role="menuitem" onClick={faire(() => actions.dupliquer(ligne.cible.id))} data-planche-scene-action="dupliquer">
                <IconeSandbox nom="dupliquer" /> <span>{t("planche.scenes.dupliquer")}</span>
                <kbd>Maj+M, D</kbd>
              </button>
            )}
            {scene && (
              <button type="button" role="menuitem" disabled={dossiers.length === 0 && ligne.dossier === null} onClick={() => onPage("ranger")} data-planche-scene-action="ranger">
                <IconeSandbox nom="typeGroupe" /> <span>{t("planche.scenes.ranger")}</span>
              </button>
            )}
            <hr />
            <button type="button" role="menuitem" disabled={ligne.index === 0} onClick={faire(() => actions.decaler(ligne.cible, -1))} data-planche-scene-action="monter">
              <IconeSandbox nom="monter" /> <span>{t("planche.scenes.monter")}</span>
            </button>
            <button type="button" role="menuitem" disabled={dernier} onClick={faire(() => actions.decaler(ligne.cible, 1))} data-planche-scene-action="descendre">
              <IconeSandbox nom="descendre" /> <span>{t("planche.scenes.descendre")}</span>
            </button>
            <hr />
            <button type="button" role="menuitem" className="est-danger" onClick={faire(() => (scene ? actions.supprimer(ligne.cible.id) : actions.supprimerDossier(ligne.cible.id)))} data-planche-scene-action="supprimer">
              <IconeSandbox nom="menuSupprimer" /> <span>{t(scene ? "planche.scenes.supprimer-court" : "planche.scenes.dossier.supprimer")}</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" role="menuitem" ref={premier} disabled={ligne.dossier === null} onClick={faire(() => actions.deplacer(ligne.cible, null, Number.MAX_SAFE_INTEGER))} data-planche-scene-ranger="hors">
              <span>{t("planche.scenes.hors-dossier")}</span>
            </button>
            {dossiers.map((d) => (
              <button key={d.id} type="button" role="menuitem" disabled={ligne.dossier === d.id} onClick={faire(() => actions.deplacer(ligne.cible, d.id, Number.MAX_SAFE_INTEGER))} data-planche-scene-ranger={d.id}>
                <IconeSandbox nom="typeGroupe" /> <span translate="no">{d.nom}</span>
              </button>
            ))}
            <hr />
            <button type="button" role="menuitem" onClick={() => onPage("actions")}>
              <IconeSandbox nom="menuRetour" /> <span>{t("planche.scenes.retour")}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** Nom saisi dans la ligne : Entrée ou sortie du champ valident, Échap annule. */
function ChampNom({ valeur, etiquette, onValider, onAnnuler }: { valeur: string; etiquette: string; onValider: (v: string) => void; onAnnuler: () => void }) {
  const [texte, setTexte] = useState(valeur);
  const champ = useRef<HTMLInputElement | null>(null);
  const fini = useRef(false);
  useEffect(() => {
    // Lancé au clavier, la section « Mes scènes » peut être encore pliée : un champ replié ne prend pas le curseur.
    const pliee = champ.current?.closest<HTMLDetailsElement>("details:not([open])");
    if (pliee) pliee.open = true;
    champ.current?.focus();
    champ.current?.select();
  }, []);
  const valider = () => {
    if (fini.current) return;
    fini.current = true;
    onValider(texte);
  };
  return (
    <input
      ref={champ}
      className="planche-liste-scenes-champ"
      value={texte}
      aria-label={etiquette}
      maxLength={120}
      onChange={(e) => setTexte(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          valider();
        } else if (e.key === "Escape") {
          e.preventDefault();
          fini.current = true;
          onAnnuler();
        }
      }}
      onBlur={valider}
      data-planche-scene-champ-nom
    />
  );
}

/** Avertissement avant de supprimer une scène qu'une fenêtre de vue d'une feuille utilise (maquette f14-lot1-d). */
export function DialogueSupprimerScene({ nom, feuilles, onSupprimer, onAnnuler }: { nom: string; feuilles: readonly { numero: string; nom: string }[]; onSupprimer: () => void; onAnnuler: () => void }) {
  const annuler = useRef<HTMLButtonElement | null>(null);
  useEffect(() => annuler.current?.focus(), []);
  const liste = feuilles.map((f) => t("planche.scenes.supprimer.feuille", { numero: f.numero, nom: f.nom })).join(", ");
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onAnnuler()}>
      <div
        className="planche-recherche planche-dialogue planche-liste-scenes-alerte"
        role="alertdialog"
        aria-modal="true"
        aria-label={t("planche.scenes.supprimer.titre", { nom })}
        data-planche-scene-supprimer-alerte
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
      >
        <h3>{t("planche.scenes.supprimer.titre", { nom })}</h3>
        <p>{t(feuilles.length > 1 ? "planche.scenes.supprimer.utilisee-plusieurs" : "planche.scenes.supprimer.utilisee", { feuilles: liste })}</p>
        <p className="inspecteur-aide">{t("planche.scenes.supprimer.consequence")}</p>
        <div className="planche-dialogue-actions">
          <button type="button" ref={annuler} className="secondary" onClick={onAnnuler} data-planche-scene-supprimer-annuler>{t("planche.scenes.supprimer.annuler")}</button>
          <button type="button" className="est-danger" onClick={onSupprimer} data-planche-scene-supprimer-confirmer>{t("planche.scenes.supprimer.confirmer")}</button>
        </div>
      </div>
    </div>
  );
}
