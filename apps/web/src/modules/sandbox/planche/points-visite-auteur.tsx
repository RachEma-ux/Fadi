/**
 * Points et textes de la visite, côté auteur (lot 7b ; maquette `lot-7b-points-v1.png`, vues 4 et 5) : liste rangée par
 * l'auteur, fiche d'un point, choix de l'objet dans la vue. Rien n'est montré aux clients tant que l'auteur ne le demande pas.
 *
 * Le panneau écrit dans le dessin par `appliquer` (un pas d'historique) ; l'hôte sait seul ce qui est touché dans la vue.
 */
import {
  NOM_POINT_MAX, TEXTE_POINT_MAX, creerPointVisite, deplacerPointVisite, locauxTries, modifierPointVisite, mursDuModele, objetDuPointPresent,
  pointsPlaces, pointsRefuses, pointsVisiteDe, supprimerPointVisite,
  type AncrePoint, type ControleLieu, type ErreurPoint, type Id, type Modele, type PointVisite, type ResultatPoint,
} from "@parcours/sandbox-planche-model";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { nomOperation, type NomOperation } from "./operations-langue";
import "./points-visite-ecran.css";
import "./points-visite-auteur.css";

const picto = (nom: string) => <Pictogramme picto={{ nom, source: "tabler", teinte: "camera" }} />;

/** Nom de l'objet d'un point, tel qu'il se lit dans la Planche ; sans nom, son genre (jamais un identifiant). */
export function nomDeLAncre(m: Modele, a: AncrePoint): string {
  if (a.genre === "local") {
    const l = m.annotations?.locaux?.[a.id];
    return (l && `${l.numero} ${l.nom}`.trim()) || t("planche.visite.points.sans-nom-local");
  }
  if (a.genre === "baie") return t("planche.visite.points.sans-nom-baie");
  const occurrence = a.genre === "mur" ? mursDuModele(m).find((w) => w.id === a.id)?.occurrence : a.id;
  const o = occurrence ? m.racine.occurrences[occurrence] : undefined;
  return o?.nom || (o && m.definitions[o.definition]?.nom) || t(`planche.visite.points.sans-nom-${a.genre}`);
}

/** Range un point devant ou derrière son voisin de la même liste (points ou étapes), en un seul pas. */
export function rangerPoint(m: Modele, id: Id, sens: -1 | 1): Modele {
  const etape = (p: PointVisite) => p.ancre.genre === "local";
  const place = (x: Modele) => {
    const tous = pointsVisiteDe(x);
    const p = tous.find((q) => q.id === id);
    return p ? tous.filter((q) => etape(q) === etape(p)).indexOf(p) : -1;
  };
  const depart = place(m);
  let r = m;
  while (place(r) === depart) {
    const suivant = deplacerPointVisite(r, id, sens);
    if (!suivant.ok || suivant.modele === r) return m;
    r = suivant.modele;
  }
  return r;
}

/** Suppression en deux touches : la première demande, la seconde supprime ; quitter le bouton annule la demande. */
function Supprimer({ avecIcone, onSupprimer }: { readonly avecIcone?: boolean; readonly onSupprimer: () => void }) {
  const [demande, setDemande] = useState(false);
  return (
    <button type="button" data-visite-auteur-supprimer={demande ? "confirmer" : ""} onBlur={() => setDemande(false)} onClick={(e) => (demande && e.detail < 2 ? onSupprimer() : setDemande(true))}>
      {avecIcone && picto("trash")}{t(demande ? "planche.visite.points.confirmer" : "planche.visite.points.supprimer")}
    </button>
  );
}

interface Fiche {
  readonly id: Id | null;
  readonly ancre: AncrePoint;
  readonly nom: string;
  readonly texte: string;
  readonly lien: string;
  readonly montrer: boolean;
}

export function PanneauPointsVisite({ modele, lecture, localCourant, ditLeLieu, appliquer, viser, onFermer }: {
  readonly modele: Modele;
  readonly lecture: boolean;
  /** Pièce où se trouve l'auteur : proposée d'abord pour un texte d'étape. */
  readonly localCourant: Id | null;
  /** Le contrôle qu'applique le lien client : un point retenu là-bas est annoncé ici. */
  readonly ditLeLieu: ControleLieu;
  readonly appliquer: (modele: Modele, libelle: NomOperation) => void;
  /** Attend un objet touché dans la vue ; `null` si le signal l'interrompt. */
  readonly viser: (signal: AbortSignal) => Promise<AncrePoint | null>;
  readonly onFermer: () => void;
}) {
  const titre = useId();
  const racine = useRef<HTMLElement>(null);
  const [onglet, setOnglet] = useState<"points" | "etapes">("points");
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [erreur, setErreur] = useState<ErreurPoint | null>(null);
  const [visee, setVisee] = useState<AbortController | null>(null);
  useEffect(() => () => visee?.abort(), [visee]);
  const etat = visee ? "visee" : fiche ? "fiche" : "liste";
  useEffect(() => racine.current?.querySelector<HTMLElement>("[data-foyer]")?.focus({ preventScroll: true }), [etat]);

  const places = pointsPlaces(modele);
  const etapes = places.filter((x) => x.point.ancre.genre === "local");
  const points = places.filter((x) => x.point.ancre.genre !== "local");
  const refuses = new Set(pointsRefuses(modele, ditLeLieu).map((p) => p.id));
  const sansTexte = locauxTries(modele).filter((l) => !etapes.some((x) => x.point.ancre.id === l.id));

  const rendre = (r: ResultatPoint, libelle: NomOperation): boolean => {
    setErreur(r.ok ? null : r.erreur);
    if (r.ok && r.modele !== modele) appliquer(r.modele, libelle);
    return r.ok;
  };
  const choisir = async (suite: (a: AncrePoint) => void) => {
    const c = new AbortController();
    setErreur(null);
    setVisee(c);
    const a = await viser(c.signal);
    if (c.signal.aborted) return;
    setVisee(null);
    if (a) suite(a);
  };
  const ouvrir = (p: PointVisite) => {
    setErreur(null);
    setFiche({ id: p.id, ancre: p.ancre, nom: p.nom, texte: p.texte, lien: p.lien, montrer: p.montrer });
  };
  const nouvelle = (ancre: AncrePoint) => {
    const l = ancre.genre === "local" ? modele.annotations?.locaux?.[ancre.id] : undefined;
    setFiche({ id: null, ancre, nom: l?.nom.slice(0, NOM_POINT_MAX) ?? "", texte: "", lien: "", montrer: false });
  };
  /** Le texte déjà écrit reste ; le nom suit la pièce tant que l'auteur ne l'a pas changé. */
  const changerPiece = (id: Id) => {
    const nom = (local: Id) => modele.annotations?.locaux?.[local]?.nom.slice(0, NOM_POINT_MAX) ?? "";
    setFiche((f) => f && { ...f, ancre: { genre: "local", id }, nom: f.nom === nom(f.ancre.id) ? nom(id) : f.nom });
  };
  const ajouter = () => {
    if (onglet === "points") return void choisir(nouvelle);
    const l = sansTexte.find((x) => x.id === localCourant) ?? sansTexte[0];
    if (l) nouvelle({ genre: "local", id: l.id });
  };
  const enregistrer = () => {
    if (!fiche) return;
    const { id, ancre, ...saisie } = fiche;
    const r = id ? modifierPointVisite(modele, id, saisie) : creerPointVisite(modele, ancre, saisie);
    if (rendre(r, nomOperation(id ? "planche.visite.points.modifier" : ancre.genre === "local" ? "planche.visite.points.ajouter-etape" : "planche.visite.points.ajouter-point", { nom: fiche.nom.trim() }))) setFiche(null);
  };
  const reculer = () => {
    setErreur(null);
    if (visee) return visee.abort(), setVisee(null);
    if (fiche) return setFiche(null);
    onFermer();
  };

  const saisie = useRef<{ id: Id; y: number } | null>(null);
  const foyer = useRef<Element | null>(null);
  useEffect(() => {
    if (foyer.current instanceof HTMLElement && foyer.current !== document.activeElement) foyer.current.focus();
    foyer.current = null;
  }, [modele]);
  const ranger = (id: Id, sens: -1 | 1) => {
    const r = rangerPoint(modele, id, sens);
    if (r === modele) return;
    // La ligne change de place dans la page et perdrait le foyer.
    foyer.current = document.activeElement;
    appliquer(r, nomOperation("planche.visite.points.titre"));
  };
  const poignee = (p: PointVisite) => (
    <button type="button" className="visite-auteur-poignee" translate="no" aria-label={t("planche.visite.points.deplacer", { nom: p.nom })} title={t("planche.visite.points.deplacer", { nom: p.nom })}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        e.stopPropagation();
        ranger(p.id, e.key === "ArrowUp" ? -1 : 1);
      }}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        saisie.current = { id: p.id, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const s = saisie.current;
        const ligne = e.currentTarget.closest("li");
        if (!s || !ligne) return;
        const ecart = e.clientY - s.y;
        const voisin = ecart < 0 ? ligne.previousElementSibling : ligne.nextElementSibling;
        if (!voisin || Math.abs(ecart) < voisin.getBoundingClientRect().height * 0.6) return;
        saisie.current = { id: s.id, y: s.y + Math.sign(ecart) * voisin.getBoundingClientRect().height };
        ranger(s.id, ecart < 0 ? -1 : 1);
      }}
      onPointerUp={() => { saisie.current = null; }} onPointerCancel={() => { saisie.current = null; }}>
      {picto("grip-vertical")}
    </button>
  );

  const pas = (p: PointVisite, sens: -1 | 1, auBout: boolean) => {
    const nom = t(sens < 0 ? "planche.visite.points.monter" : "planche.visite.points.descendre", { nom: p.nom });
    return <button type="button" className="visite-auteur-rond" translate="no" aria-label={nom} title={nom} aria-disabled={auBout} data-visite-auteur-pas={sens} onClick={auBout ? undefined : () => ranger(p.id, sens)}>{picto(sens < 0 ? "arrow-up" : "arrow-down")}</button>;
  };

  const liste = onglet === "points" ? points : etapes;
  const alerte = erreur && <p role="alert" className="visite-auteur-erreur" data-visite-auteur-erreur={erreur}>{t(`planche.visite.points.erreur-${erreur}`)}</p>;
  const cadre = (contenu: React.ReactNode, nom: string, fermer: string) => (
    <section ref={racine} className="visite-fiche visite-auteur" data-visite-auteur={etat} data-ton="sombre" aria-labelledby={titre}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        reculer();
      }}>
      <header>
        <h3 id={titre}>{nom}</h3>
        <button type="button" data-foyer={etat === "fiche" ? undefined : ""} aria-label={fermer} title={fermer} onClick={reculer}>{picto("x")}</button>
      </header>
      {contenu}
    </section>
  );

  if (visee) return cadre(<p role="status">{t("planche.visite.points.viser")}</p>, t(fiche?.id ? "planche.visite.points.rattacher" : "planche.visite.points.nouveau-point"), t("planche.visite.points.annuler"));

  if (fiche) {
    const etape = fiche.ancre.genre === "local";
    const champ = (c: "nom" | "texte" | "lien") => ({
      value: fiche[c],
      onChange: (e: { target: { value: string } }) => setFiche({ ...fiche, [c]: e.target.value }),
      "data-visite-auteur-champ": c,
      "aria-invalid": erreur === c || undefined,
    });
    return cadre(
      <>
        <div className="visite-fiche-corps">
          {etape && !fiche.id ? (
            <label>{t("planche.visite.points.piece")}
              <select value={fiche.ancre.id} onChange={(e) => changerPiece(e.target.value)} data-visite-auteur-champ="piece">
                {sansTexte.map((l) => <option key={l.id} value={l.id} translate="no">{`${l.numero} ${l.nom}`.trim()}</option>)}
              </select>
            </label>
          ) : (
            <p className="visite-auteur-objet">{picto("link")}<span><b translate="no">{nomDeLAncre(modele, fiche.ancre)}</b>{!etape && <small>{t("planche.visite.points.suit")}</small>}</span></p>
          )}
          <label>{t("planche.visite.points.champ-nom")}<input data-foyer="" maxLength={NOM_POINT_MAX} {...champ("nom")} /></label>
          <label>{t("planche.visite.points.champ-texte")}<textarea rows={4} maxLength={TEXTE_POINT_MAX} {...champ("texte")} /></label>
          {!etape && <label>{t("planche.visite.points.champ-lien")}<input type="url" inputMode="url" placeholder="https://" {...champ("lien")} /></label>}
          <label className="visite-auteur-case">
            <input type="checkbox" checked={fiche.montrer} onChange={(e) => setFiche({ ...fiche, montrer: e.target.checked })} data-visite-auteur-champ="montrer" />
            <span>{t("planche.visite.points.montrer")}<small>{t("planche.visite.points.montrer-aide")}</small></span>
          </label>
          {alerte}
        </div>
        <footer>
          {fiche.id && <Supprimer avecIcone onSupprimer={() => { if (rendre(supprimerPointVisite(modele, fiche.id!), nomOperation("planche.visite.points.supprimer"))) setFiche(null); }} />}
          <button type="button" className="est-principal" data-visite-auteur-enregistrer="" onClick={enregistrer}>{picto("check")}{t("planche.visite.points.enregistrer")}</button>
        </footer>
      </>,
      fiche.id ? t("planche.visite.points.modifier", { nom: "" }).replace(/\s*:\s*$/, "") : t(etape ? "planche.visite.points.nouvelle-etape" : "planche.visite.points.nouveau-point"),
      t("planche.visite.points.annuler"),
    );
  }

  return cadre(
    <>
      <div className="visite-auteur-onglets" role="group" aria-labelledby={titre}>
        {(["points", "etapes"] as const).map((o) => (
          <button key={o} type="button" aria-pressed={o === onglet} data-visite-auteur-onglet={o} onClick={() => { setOnglet(o); setErreur(null); }}>
            {t(`planche.visite.points.onglet-${o}`, { n: String((o === "points" ? points : etapes).length) })}
          </button>
        ))}
      </div>
      <div className="visite-fiche-corps">
        {liste.length === 0 && <p>{t(onglet === "points" ? "planche.visite.points.aucun-point" : "planche.visite.points.aucune-etape")}</p>}
        <ul>
          {liste.map(({ point: p, place }, rang) => {
            const present = objetDuPointPresent(modele, p);
            const retenu = !present ? "disparu" : refuses.has(p.id) ? "situe" : p.montrer && !place ? "masque" : null;
            const niveau = place?.niveau ? modele.annotations?.niveaux?.[place.niveau]?.nom : null;
            return (
              <li key={p.id} data-visite-auteur-point={p.id} data-alerte={retenu ?? undefined}>
                {lecture ? null : present ? poignee(p) : <span className="visite-auteur-alerte">{picto("alert-triangle")}</span>}
                <div>
                  <b translate="no">{p.nom}</b>
                  <small>
                    {retenu ? <>{present && <span className="visite-auteur-signe">{picto("alert-triangle")}</span>}{t(`planche.visite.points.${retenu}`)}</>
                      : <>{niveau && <><span translate="no">{niveau}</span> · </>}{t(p.montrer ? "planche.visite.points.visible" : "planche.visite.points.prive")}</>}
                  </small>
                  {!present && !lecture && (
                    <span className="visite-auteur-duo">
                      {onglet === "points" && <button type="button" onClick={() => void choisir((ancre) => rendre(modifierPointVisite(modele, p.id, { ancre }), nomOperation("planche.visite.points.rattacher")))}>{t("planche.visite.points.rattacher")}</button>}
                      <Supprimer onSupprimer={() => rendre(supprimerPointVisite(modele, p.id), nomOperation("planche.visite.points.supprimer"))} />
                    </span>
                  )}
                </div>
                {present && !lecture && liste.length > 1 && <>{pas(p, -1, rang === 0)}{pas(p, 1, rang === liste.length - 1)}</>}
                {present && !lecture && <button type="button" className="visite-auteur-rond" translate="no" aria-label={t("planche.visite.points.modifier", { nom: p.nom })} title={t("planche.visite.points.modifier", { nom: p.nom })} onClick={() => ouvrir(p)}>{picto("pencil")}</button>}
              </li>
            );
          })}
        </ul>
        {alerte}
      </div>
      {!lecture && (
        <footer>
          <button type="button" className="est-principal" data-visite-auteur-ajouter="" disabled={onglet === "etapes" && !sansTexte.length} onClick={ajouter}>
            {picto("plus")}{t(onglet === "points" ? "planche.visite.points.ajouter-point" : "planche.visite.points.ajouter-etape")}
          </button>
        </footer>
      )}
    </>,
    t("planche.visite.points.titre"),
    t("planche.visite.points.fermer-panneau"),
  );
}
