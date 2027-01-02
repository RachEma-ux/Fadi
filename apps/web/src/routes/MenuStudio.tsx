/**
 * Entrée « Studio » de la barre latérale de Fadi (NAV-001) et son menu dépliable des quatre domaines (REF-01 §02 :
 * « 01 · Dessin et modélisation », « 02 · BIM et coordination », « 03 · Visualisation, rendu et immersion »,
 * « 04 · Documentation, métrés et collaboration » — ni ajout, ni renommage, ni abréviation ; `DOMAINES_STUDIO`).
 *
 * - Ordre du sous-menu (capture de référence du maître d'ouvrage, 26 novembre 2026) : « Console », « 01 » à « 04 », « Choisir
 *   une étude » (document) ; un trait le ferme. L'accueil de Studio (`/studio` : reprise suggérée, choix explicite, nouvelle
 *   étude) reste l'entrée « Studio » elle-même ; il n'a plus de ligne propre dans le sous-menu.
 * - « Console » (`/studio/console` : cinq cartes — « 00 Sandbox » (lien vers le module Sandbox, `/sandbox`) et les outils des quatre
 *   domaines, ouverts SANS charger de projet) ouvre le sous-menu ; surlignée sur toutes ses pages et sur `/sandbox`.
 * - « Choisir une étude » : études du projet affiché, sinon l'accueil.
 * - « Studio » reste un lien vers `/studio` (accueil, jamais de redirection automatique), actif sur toutes les routes
 *   Studio ; son chevron (bouton `aria-expanded`, flèches droite / gauche ; ˅ replié, ˄ déplié) déplie ou replie le
 *   sous-menu, qui se déplie de lui-même en entrant dans Studio. Quand une entrée du sous-menu est marquée, « Studio » ne garde que son trait vert (parent de l'entrée). Barre repliée : chaque entrée montre son numéro, nom exact en infobulle et en nom accessible.
 * - Chaque entrée ouvre l'espace de travail de ce domaine : dans la variante affichée (même adresse, `?domaine=`,
 *   révision et commentaires gardés, sans garde de navigation : on ne quitte pas la variante) ; sinon par l'accueil
 *   (`/studio?domaine=`), qui propose la dernière variante autorisée (suggestion vérifiée par le serveur) et le choix
 *   explicite d'une variante, ouverte ensuite dans ce domaine.
 * - L'entrée du domaine affiché porte `aria-current="page"` (même lecture de l'adresse que l'espace) ; les Planches 2D
 *   et 3D ne sont pas des entrées : elles restent dans la barre du domaine 01.
 *
 * N'importe de Studio que les définitions et le contrat d'adresse (purs, sans moteur) : la barre latérale reste légère.
 */
import { useState, type KeyboardEvent } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Icon } from "../components/Icon";
import { CHEMIN_SANDBOX } from "../modules/sandbox/routes-sandbox";
import { DOMAINES_STUDIO, domaineDeLAdresse, libelleNumeroteDomaine, type DomaineStudio } from "../modules/studio/domaines/definitions";
import { cheminAccueilStudio, cheminConsoleStudio, cheminProjetStudio, cheminVarianteStudio, estRouteConsoleStudio, estRouteStudio, lireRouteStudio } from "../modules/studio/routes-studio";

/** Adresse d'une entrée de domaine et domaine affiché, d'après l'adresse courante. */
export function cibleDomaineStudio(pathname: string, search: string, d: DomaineStudio): { href: string; memeVariante: boolean } {
  const r = lireRouteStudio(pathname, search);
  if (r.vue === "variante") {
    return { href: cheminVarianteStudio(r.projectId, r.studyId, r.variantId, r.revisionId, { commentaires: r.commentaires, domaine: d, planche: d === "dessin" ? r.planche : null }), memeVariante: true };
  }
  return { href: cheminAccueilStudio({ domaine: d }), memeVariante: false };
}

export function domaineAfficheStudio(pathname: string, search: string): DomaineStudio | null {
  const r = lireRouteStudio(pathname, search);
  return r.vue === "variante" ? domaineDeLAdresse(r.domaine, r.commentaires) : null;
}

/** « Choisir une étude » : les études du projet affiché, sinon l'accueil (choix du projet, de l'étude, de la variante). */
export function choixEtudesStudio(pathname: string, search: string): { href: string; courant: boolean } {
  const r = lireRouteStudio(pathname, search);
  if (r.vue === "projet") return { href: cheminProjetStudio(r.projectId), courant: true };
  if (r.vue === "etude" || r.vue === "variante" || r.vue === "comparer") return { href: cheminProjetStudio(r.projectId), courant: false };
  return { href: cheminAccueilStudio(), courant: false };
}

export function MenuStudio({ surNavigation }: { surNavigation?: () => void }) {
  const { pathname, search } = useLocation();
  // Le Sandbox (`/sandbox`) s'ouvre depuis la carte « 00 » de la Console : menu déplié et « Console » marqué, comme avant le lot 1.
  const surSandbox = pathname === CHEMIN_SANDBOX;
  const dansStudio = estRouteStudio(pathname) || surSandbox;
  const surConsole = estRouteConsoleStudio(pathname) || surSandbox;
  const [ouvert, setOuvert] = useState(dansStudio);
  // La barre latérale reste montée d'une page à l'autre : le sous-menu se déplie à chaque ENTRÉE dans Studio, puis le
  // chevron reste libre (replié à la main, il le reste tant qu'on ne quitte pas Studio).
  const [etaitDansStudio, setEtaitDansStudio] = useState(dansStudio);
  if (etaitDansStudio !== dansStudio) {
    setEtaitDansStudio(dansStudio);
    if (dansStudio) setOuvert(true);
  }
  const affiche = domaineAfficheStudio(pathname, search);
  const etudes = choixEtudesStudio(pathname, search);
  const touches = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" && !ouvert) { e.preventDefault(); setOuvert(true); }
    if (e.key === "ArrowLeft" && ouvert) { e.preventDefault(); setOuvert(false); }
  };
  return <div className="sidebar-studio" data-studio-menu-lateral data-ouvert={ouvert ? "" : undefined}>
    <div className="sidebar-studio-tete">
      <NavLink to="/studio" className={({ isActive }) => isActive || surSandbox ? "active" : undefined} title="Studio" aria-label="Studio" data-nav-studio onClick={surNavigation}><Icon name="studio" /><span className="sidebar-label">Studio</span></NavLink>
      <button type="button" className="sidebar-studio-bascule" aria-expanded={ouvert} aria-controls="studio-menu-domaines" onClick={() => setOuvert((o) => !o)} onKeyDown={touches}
        aria-label={ouvert ? "Replier les domaines du Studio" : "Déplier les domaines du Studio"} title={ouvert ? "Replier les domaines du Studio" : "Déplier les domaines du Studio"} data-studio-menu-lateral-bascule>
        <Icon name="chevron-down" size={14} />
      </button>
    </div>
    {/* Sous-menu (capture de référence du 26 novembre 2026) : « Console », les quatre domaines numérotés, puis « Choisir une
        étude » ; un trait le sépare des entrées suivantes. L'accueil de Studio reste l'entrée « Studio » elle-même (`/studio`). */}
    <div id="studio-menu-domaines" className="sidebar-studio-sous-menu" hidden={!ouvert}>
    {/* « Console » est aussi le nom anglais : le dictionnaire traduit ailleurs ce mot en « Bracket » (support des réseaux), d'où
        translate="no". Lien simple (pas NavLink) : son état actif suit `surConsole`, qui couvre aussi `/sandbox`. */}
    <ul className="sidebar-studio-entrees" aria-label="Accès Studio">
      <li><Link to={cheminConsoleStudio()} className={surConsole ? "active" : undefined} aria-current={surConsole ? "page" : undefined}
        title="Console" aria-label="Console" translate="no" data-studio-menu-console onClick={surNavigation}><Icon name="console" size={18} /><span className="sidebar-label">Console</span></Link></li>
      {DOMAINES_STUDIO.map((d) => {
        const { href, memeVariante } = cibleDomaineStudio(pathname, search, d.id);
        const nom = libelleNumeroteDomaine(d);
        return <li key={d.id}>
          <Link to={href} aria-current={affiche === d.id ? "page" : undefined} title={nom} aria-label={nom} data-studio-menu-domaine={d.id}
            data-studio-sans-garde={memeVariante ? "" : undefined} onClick={surNavigation}>
            <span className="sidebar-studio-numero" aria-hidden="true">{d.numero}</span><span className="sidebar-label">{d.libelleFR}</span>
          </Link>
        </li>;
      })}
      <li><Link to={etudes.href} aria-current={etudes.courant ? "page" : undefined} title="Choisir une étude" aria-label="Choisir une étude" data-studio-menu-etudes onClick={surNavigation}>
        <Icon name="file" size={18} /><span className="sidebar-label">Choisir une étude</span></Link></li>
    </ul>
    </div>
  </div>;
}
