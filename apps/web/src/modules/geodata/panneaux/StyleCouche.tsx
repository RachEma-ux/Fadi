/**
 * Style d'une couche : trait et hachures (GEO-048), styles gardés par le compte (GEO-050) et styles partagés (GEO-051).
 * Un style naît privé ; le partage est un geste de son auteur, après avoir lu ce qui part. L'auteur d'un style partagé n'est
 * jamais indiqué. Fadi ne fournit aucun style.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { EPAISSEUR_TRAIT_MAX, MOTIFS_HACHURES, type CoucheComposee, type DessinCouche, type MotifHachures, type StyleEnregistre } from "@parcours/geodata-model";
import { api, ErreurGeoData, type StyleRecu, type StylesRecus } from "../client";
import { styleAGarder } from "../composition-ops";
import { heureSuisse } from "../contexte-osm-ops";
import { EchantillonStyle } from "./EchantillonStyle";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

const LIBELLES_MOTIF: Record<MotifHachures | "", string> = { "": "Aucune", obliques: "Obliques", croisees: "Croisées", points: "Points" };
const NOMBRE_PX = (e: number) => String(e).replace(".", ",");
const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

function resumeDessin(d: DessinCouche | undefined): string {
  if (!d) return "Dessin d'origine";
  const trait = d.epaisseur === 0 ? "Sans trait" : d.epaisseur !== undefined ? `Trait de ${NOMBRE_PX(d.epaisseur)} px` : d.trait ? "Couleur du trait choisie" : "Trait d'origine";
  return d.hachures ? `${trait}, hachures : ${LIBELLES_MOTIF[d.hachures].toLowerCase()}` : trait;
}

export function TraitHachures(p: { couche: CoucheComposee; geometrie: string | null; coloree: boolean; onDessin(d: DessinCouche | undefined): void }) {
  const { dessin } = p.couche;
  const nom = useId();
  const ligne = p.geometrie === "ligne", surface = p.geometrie === "polygone" || p.geometrie === "mixte";
  const couleur = p.couche.style.mode === "simple" ? p.couche.style.couleur : "#2b8cbe";
  const changer = (d: Partial<Record<keyof DessinCouche, unknown>>) => p.onDessin({ ...dessin, ...d } as DessinCouche);
  return (
    <details className="gd-section-style" data-gd-trait={p.couche.coucheId}>
      <SommairePliable icone="vector" titre={surface ? "Trait et hachures" : "Trait"} resume={resumeDessin(dessin)} />
      <div className="gd-jeu-rangee">
        {!ligne && <label className="gd-champ">Couleur du trait<input type="color" value={dessin?.trait ?? couleur} onChange={(e) => changer({ trait: e.target.value })} data-gd-trait-couleur /></label>}
        <label className="gd-champ">{dessin?.epaisseur === undefined ? "Épaisseur : d'origine" : `Épaisseur : ${NOMBRE_PX(dessin.epaisseur)} px`}
          <input type="range" min={0} max={EPAISSEUR_TRAIT_MAX} step={0.5} value={dessin?.epaisseur ?? (ligne ? 2 : 1)} onChange={(e) => changer({ epaisseur: Number(e.target.value) })} data-gd-trait-epaisseur /></label>
      </div>
      {surface && (
        <fieldset className="gd-motifs"><legend>Hachures</legend>
          {(["", ...MOTIFS_HACHURES] as const).map((m) => (
            <label key={m}>
              <input type="radio" name={nom} checked={(dessin?.hachures ?? "") === m} onChange={() => changer({ hachures: m || undefined })} data-gd-hachures-choix={m || "aucune"} />
              <EchantillonStyle couleur={couleur} opacite={p.couche.opacite} dessin={{ ...(dessin?.trait ? { trait: dessin.trait } : {}), ...(m ? { hachures: m } : {}) }} largeur={48} hauteur={34} />
              <span>{LIBELLES_MOTIF[m]}</span>
            </label>
          ))}
        </fieldset>
      )}
      {surface && <p className="gd-discret">{p.coloree ? "Un indicateur colore cette couche : ses hachures sont réservées aux valeurs absentes, les vôtres reviendront ensuite." : "Les hachures prennent la couleur du trait."}</p>}
      <button type="button" className="gd-action-style" disabled={!dessin} onClick={() => p.onDessin(undefined)} data-gd-trait-origine><IconeTabler nom="arrow-back-up" />Revenir au dessin d'origine</button>
    </details>
  );
}

export const adresseStyle = (id: string) => `${window.location.origin}${window.location.pathname}?style=${encodeURIComponent(id)}`;

/** Galerie des styles du compte et des styles partagés : recherche et tri au serveur, version et date toujours dites. */
export function GalerieStyles(p: { couche: CoucheComposee; onAppliquer(s: StyleEnregistre): void; onAnnonce(m: string): void }) {
  const [ouverte, setOuverte] = useState(false);
  const [liste, setListe] = useState<StylesRecus | null>(null);
  const [q, setQ] = useState("");
  const [tri, setTri] = useState<"recents" | "nom">("recents");
  const [partages, setPartages] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const demande = useRef(0);
  const lire = useCallback(async () => {
    const n = ++demande.current;
    try { const r = await api.styles(q.trim(), tri); if (n === demande.current) { setListe(r); setErreur(null); } }
    catch (e) { if (n === demande.current) setErreur(messageDe(e)); }
  }, [q, tri]);
  // Une frappe relit la liste après un court repos ; la dernière demande l'emporte.
  useEffect(() => {
    if (!ouverte) return;
    const t = setTimeout(() => void lire(), liste ? 200 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouverte, lire]);
  useEffect(() => () => { demande.current++; }, []);
  const agir = async (f: () => Promise<string>) => {
    setOccupe(true);
    try { const m = await f(); await lire(); p.onAnnonce(m); return true; }
    catch (e) { await lire(); setErreur(messageDe(e)); return false; }
    finally { setOccupe(false); }
  };
  const aGarder = styleAGarder(p.couche);
  const montres = liste ? (partages ? liste.partages : liste.miens) : [];
  const chercher = q.trim() !== "";
  return (
    <details className="gd-section-style" onToggle={(e) => setOuverte(e.currentTarget.open)} data-gd-styles>
      <SommairePliable icone="bookmarks" titre="Styles enregistrés" resume="Garder un style et l'appliquer à d'autres couches" />
      {saisie === null
        ? <button type="button" className="gd-action-style" disabled={!aGarder} onClick={() => setSaisie("")} data-gd-style-garder><IconeTabler nom="bookmark-plus" />Enregistrer le style de cette couche</button>
        : (
          <form className="gd-formulaire" data-gd-style-saisie onSubmit={(e) => {
            e.preventDefault();
            if (!aGarder || !saisie.trim()) return;
            void agir(async () => { await api.creerStyle(saisie.trim(), aGarder); return "Style enregistré, visible de vous seul."; }).then((ok) => { if (ok) { setSaisie(null); setPartages(false); } });
          }}>
            <label className="gd-champ">Nom du style<input autoFocus value={saisie} maxLength={80} required onChange={(e) => setSaisie(e.target.value)} data-gd-style-nom /></label>
            <div className="gd-actions"><button type="button" onClick={() => setSaisie(null)}>Fermer</button><button type="submit" disabled={occupe || !aGarder || !saisie.trim()} data-gd-style-valider>Enregistrer</button></div>
          </form>
        )}
      {!aGarder && <p className="gd-discret">Seule une couche en couleur unie donne un style : une couleur par entité ou par classe dépend de ses données.</p>}
      <div className="gd-jeu-rangee">
        <label className="gd-champ">Rechercher un style<input type="search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} data-gd-style-recherche /></label>
        <label className="gd-champ">Trier par<span className="gd-choix-style"><select value={tri} onChange={(e) => setTri(e.target.value as typeof tri)} data-gd-style-tri>
          <option value="recents">Plus récents</option><option value="nom">Nom</option>
        </select><IconeTabler nom="chevron-down" /></span></label>
      </div>
      <div role="group" aria-label="Styles affichés" className="gd-actions">
        <button type="button" aria-pressed={!partages} onClick={() => setPartages(false)} data-gd-styles-miens>{`Les miens (${liste?.miens.length ?? 0})`}</button>
        <button type="button" aria-pressed={partages} onClick={() => setPartages(true)} data-gd-styles-partages>{liste?.partagesCoupes ? `Partagés (plus de ${liste.limite})` : `Partagés (${liste?.partages.length ?? 0})`}</button>
      </div>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {!liste && !erreur && <p role="status">Lecture des styles…</p>}
      {liste && !montres.length && <p className="gd-etat">{chercher ? "Aucun style ne porte ce nom." : partages ? "Aucun autre compte ne partage de style." : "Aucun style enregistré."}</p>}
      {partages && liste?.partagesCoupes && <p className="gd-etat">{`Seuls ${liste.limite} styles sont montrés : cherchez les autres par leur nom.`}</p>}
      <ul className="gd-liste">
        {montres.map((s) => <CarteStyle key={`${s.id}:${s.revision}`} s={s} moderation={liste?.moderation === true} occupe={occupe} agir={agir} onAppliquer={() => { p.onAppliquer(s.style); p.onAnnonce("Style appliqué à la couche."); }} onAnnonce={p.onAnnonce} />)}
      </ul>
      <p className="gd-discret">Fadi ne fournit aucun style : ceux-ci viennent des comptes de la plateforme.</p>
    </details>
  );
}

function CarteStyle({ s, moderation, occupe, agir, onAppliquer, onAnnonce }: { s: StyleRecu; moderation: boolean; occupe: boolean; agir(f: () => Promise<string>): Promise<boolean>; onAppliquer(): void; onAnnonce(m: string): void }) {
  const [mode, setMode] = useState<"" | "nom" | "partage" | "suppression" | "retrait" | "lien">("");
  const [nom, setNom] = useState(s.nom);
  const origine = useRef<HTMLDivElement>(null);
  const fermer = () => { setMode(""); requestAnimationFrame(() => origine.current?.querySelector("button")?.focus()); };
  const partager = (partage: boolean) => agir(async () => {
    await api.modifierStyle(s.id, { revisionAttendue: s.revision, partage });
    return partage ? "Style partagé avec les comptes de la plateforme." : "Partage arrêté : ce style n'est plus visible que de vous.";
  });
  return (
    <li className="gd-carte-couche" data-gd-style={s.id} data-gd-style-revision={s.revision}>
      <div className="gd-ligne-style">
        <EchantillonStyle couleur={s.style.couleur} opacite={s.style.opacite} dessin={s.style.dessin} />
        <div>
          <strong translate="no">{s.nom}</strong>
          <p className="gd-discret">{`Révision ${s.revision} · modifiée le ${heureSuisse(s.modifieLe)}`}</p>
          <p className="gd-discret" data-gd-style-visibilite>{!s.mien ? "Partagé par un autre compte" : s.partageLe ? `Partagé depuis le ${heureSuisse(s.partageLe)}` : "Visible de vous seul"}</p>
          {s.retireLe && <p className="gd-discret" data-gd-style-retire>Un administrateur a retiré ce partage : ce style ne se partage plus.</p>}
        </div>
      </div>
      {mode === "" && (
        <div className="gd-actions" ref={origine}>
          <button type="button" className="gd-action-style" onClick={onAppliquer} data-gd-style-appliquer><IconeTabler nom="check" />Appliquer</button>
          {s.mien ? <>
            <button type="button" className="gd-action-style" disabled={occupe} onClick={() => setMode("nom")} data-gd-style-renommer><IconeTabler nom="pencil" />Renommer</button>
            {s.partageLe
              ? <button type="button" className="gd-action-style" disabled={occupe} onClick={() => void partager(false)} data-gd-style-arreter><IconeTabler nom="lock" />Ne plus partager</button>
              : !s.retireLe && <button type="button" className="gd-action-style" disabled={occupe} onClick={() => setMode("partage")} data-gd-style-partager><IconeTabler nom="world" />Partager…</button>}
            <button type="button" className="gd-action-style" disabled={occupe} onClick={() => setMode("suppression")} data-gd-style-supprimer><IconeTabler nom="trash" />Supprimer</button>
          </> : <button type="button" className="gd-action-style" disabled={occupe} data-gd-style-copier
            onClick={() => void agir(async () => { await api.creerStyle(s.nom, s.style); return "Style copié dans les vôtres, visible de vous seul."; })}><IconeTabler nom="bookmark-plus" />Copier dans les miens</button>}
          {!s.mien && moderation && <button type="button" className="gd-action-style" disabled={occupe} onClick={() => setMode("retrait")} data-gd-style-retirer><IconeTabler nom="lock" />Retirer du partage…</button>}
          {s.partageLe && <button type="button" className="gd-action-style" data-gd-style-lien onClick={() => {
            navigator.clipboard?.writeText(adresseStyle(s.id)).then(() => onAnnonce("Lien du style copié."), () => setMode("lien")) ?? setMode("lien");
          }}><IconeTabler nom="link" />Copier le lien</button>}
        </div>
      )}
      {mode !== "" && (
        <div className="gd-formulaire" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); fermer(); } }}>
          {mode === "nom" && (
            <form onSubmit={(e) => { e.preventDefault(); void agir(async () => { await api.modifierStyle(s.id, { revisionAttendue: s.revision, nom: nom.trim() }); return "Style renommé."; }); }}>
              <label className="gd-champ">Nom du style<input autoFocus value={nom} maxLength={80} required onChange={(e) => setNom(e.target.value)} data-gd-style-nom /></label>
              {s.partageLe && <p className="gd-discret">Ce style est partagé : son nom est lu par tous les comptes. N'y mettez ni nom de personne, ni adresse.</p>}
              <div className="gd-actions"><button type="button" onClick={fermer}>Fermer</button><button type="submit" disabled={occupe || !nom.trim()} data-gd-style-valider>Valider le nom</button></div>
            </form>
          )}
          {mode === "partage" && <div role="group" aria-label="Partager ce style ?" data-gd-style-accord>
            <p><strong>Partager ce style ?</strong></p>
            <p className="gd-discret">Tous les comptes de cette plateforme pourront le voir, l'appliquer et le copier, avec vos modifications suivantes.</p>
            <p className="gd-discret"><strong>Part :</strong> <span>le nom que vous avez tapé, les couleurs, le trait, les hachures et l'opacité.</span></p>
            <p className="gd-alerte">Le nom est lu par tous : n'y mettez ni nom de personne, ni adresse.</p>
            <p className="gd-discret"><strong>Ne part pas :</strong> <span>la couche, ses données, vos cartes, leurs miniatures et votre nom.</span></p>
            <p className="gd-discret">Vous pouvez arrêter le partage à tout moment. Une carte qui l'a déjà appliqué, ou un compte qui l'a copié, garde ses couleurs.</p>
            <div className="gd-actions"><button type="button" autoFocus onClick={fermer}>Ne pas partager</button><button type="button" disabled={occupe} onClick={() => void partager(true)} data-gd-style-partager-oui>Partager ce style</button></div>
          </div>}
          {mode === "suppression" && <>
            <p role="alert">{s.partageLe ? "Supprimer ce style ? Les autres comptes ne le verront plus. Les cartes qui l'ont appliqué gardent leurs couleurs." : "Supprimer ce style ? Les cartes qui l'ont appliqué gardent leurs couleurs."}</p>
            <div className="gd-actions"><button type="button" autoFocus onClick={fermer}>Garder le style</button><button type="button" disabled={occupe} data-gd-style-supprimer-oui
              onClick={() => void agir(async () => { await api.supprimerStyle(s.id); return "Style supprimé."; })}>Supprimer le style</button></div>
          </>}
          {mode === "retrait" && <>
            <p role="alert">Retirer ce style du partage ? Aucun autre compte ne le verra plus et il ne pourra plus être partagé. Son auteur le garde et lit qu'un administrateur l'a retiré. Les cartes qui l'ont appliqué gardent leurs couleurs.</p>
            <div className="gd-actions"><button type="button" autoFocus onClick={fermer}>Laisser partagé</button><button type="button" disabled={occupe} data-gd-style-retirer-oui
              onClick={() => void agir(async () => { await api.retirerPartageStyle(s.id); return "Style retiré du partage."; })}>Retirer du partage</button></div>
          </>}
          {mode === "lien" && <>
            <label className="gd-champ">Lien du style<input readOnly value={adresseStyle(s.id)} onFocus={(e) => e.target.select()} autoFocus translate="no" /></label>
            <div className="gd-actions"><button type="button" onClick={fermer}>Fermer</button></div>
          </>}
        </div>
      )}
    </li>
  );
}

/** Style ouvert par un lien : seulement ce style, à appliquer à une couche ou à copier. Arrêté ou privé : rien n'en est dit. */
export function StyleDuLien(p: { id: string; couches: readonly { id: string; titre: string }[]; onAppliquer(coucheId: string, s: StyleEnregistre): void; onAnnonce(m: string): void; onFermer(): void }) {
  const [style, setStyle] = useState<StyleRecu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [relisible, setRelisible] = useState(false);
  const [choix, setChoix] = useState("");
  const [copie, setCopie] = useState(false);
  const [relance, setRelance] = useState(0);
  useEffect(() => {
    let vivant = true;
    api.style(p.id).then((s) => { if (vivant) setStyle(s); }, (e: unknown) => {
      if (!vivant) return;
      const absent = e instanceof ErreurGeoData && e.statut === 404;
      setErreur(absent ? "Ce style n'existe pas ou n'est plus partagé." : messageDe(e));
      setRelisible(!absent);
    });
    return () => { vivant = false; };
  }, [p.id, relance]);
  const cible = p.couches.find((c) => c.id === choix)?.id ?? p.couches[0]?.id;
  return (
    <section className="gd-formulaire" aria-label="Style reçu par un lien" data-gd-style-lien-ouvert>
      <h3>Style reçu par un lien</h3>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {erreur && !style && relisible && <button type="button" className="gd-action-style" data-gd-style-lien-relire
        onClick={() => { setErreur(null); setRelance((n) => n + 1); }}><IconeTabler nom="rotate-clockwise" />Réessayer</button>}
      {!style && !erreur && <p role="status">Lecture du style…</p>}
      {style && <>
        <div className="gd-ligne-style"><EchantillonStyle couleur={style.style.couleur} opacite={style.style.opacite} dessin={style.style.dessin} /><div><strong translate="no">{style.nom}</strong>
          <p className="gd-discret">{`Révision ${style.revision} · modifiée le ${heureSuisse(style.modifieLe)}`}</p></div></div>
        {cible
          ? <label className="gd-champ">Appliquer à la couche<select value={cible} onChange={(e) => setChoix(e.target.value)}>{p.couches.map((c) => <option key={c.id} value={c.id} translate="no">{c.titre}</option>)}</select></label>
          : <p className="gd-discret">Ajoutez une couche depuis le Catalogue pour l'appliquer.</p>}
        <div className="gd-actions">
          <button type="button" className="gd-action-style" disabled={!cible} onClick={() => { p.onAppliquer(cible!, style.style); p.onAnnonce("Style appliqué à la couche."); }} data-gd-lien-appliquer><IconeTabler nom="check" />Appliquer</button>
          {!style.mien && <button type="button" className="gd-action-style" disabled={copie} data-gd-lien-copier
            onClick={() => { setCopie(true); api.creerStyle(style.nom, style.style).then(() => p.onAnnonce("Style copié dans les vôtres, visible de vous seul."), (e) => { setCopie(false); setErreur(messageDe(e)); }); }}><IconeTabler nom="bookmark-plus" />Copier dans les miens</button>}
        </div>
      </>}
      <button type="button" className="gd-action-style" onClick={p.onFermer}><IconeTabler nom="x" />Fermer</button>
    </section>
  );
}
