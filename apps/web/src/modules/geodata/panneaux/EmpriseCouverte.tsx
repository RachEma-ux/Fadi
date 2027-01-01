/**
 * LIV-004 · écran « Emprise couverte » du responsable de publication, ouvert depuis ☰ › Administration GeoData : dire où la
 * source d'une couche déjà publiée renseigne vraiment, et sur quoi cela se fonde. Une version sans déclaration reste
 * « non évaluée » ; une déclaration ne se fait qu'une fois. Le contour vient d'une zone enregistrée du compte (dessinée ou
 * importée dans « Études ») : rien n'est déduit de l'étendue des objets.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, type VersionAdministree, type ZoneRecue } from "../client";
import { useSaisieGardee } from "../../../lib/use-saisie-gardee";
import { IconeTabler } from "./IconeTabler";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const jour = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "fr-FR", { timeZone: "Europe/Zurich", day: "numeric", month: "short", year: "numeric" }) : "");
const km2 = (m2: number | null) => (m2 === null ? "aire non évaluée" : `${(m2 / 1e6).toLocaleString("fr-FR", { maximumSignificantDigits: 3 })} km²`);
const surface = (z: ZoneRecue) => z.nature === "zone" && (z.geometrie.type === "Polygon" || z.geometrie.type === "MultiPolygon");

const nombre = (n: number) => n.toLocaleString("fr-FR");
const degres = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 4 });

type Bornes = readonly [number, number, number, number];
/**
 * Tracé du contour choisi, nord en haut, avec l'étendue des couches de la source en pointillé : une zone prise pour une
 * autre se voit avant une déclaration définitive. Aucun fond de carte, aucune requête.
 */
function Apercu({ zone, etendue }: { zone: ZoneRecue; etendue: Bornes | null }) {
  const polygones = (zone.geometrie.type === "Polygon" ? [zone.geometrie.coordinates] : zone.geometrie.coordinates) as [number, number][][][];
  let [o, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of polygones.flat(2)) { o = Math.min(o, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y); }
  const b: Bornes = [o, s, e, n];
  const vue = etendue ? [Math.min(o, etendue[0]), Math.min(s, etendue[1]), Math.max(e, etendue[2]), Math.max(n, etendue[3])] as const : b;
  const k = Math.max(Math.cos(((vue[1] + vue[3]) / 2) * Math.PI / 180), 0.01);
  const w = (vue[2] - vue[0]) * k, h = vue[3] - vue[1], marge = Math.max(w, h) * 0.06 || 1e-6;
  const p = ([x, y]: readonly [number, number]) => `${(x - vue[0]) * k},${vue[3] - y}`;
  const trace = (points: readonly (readonly [number, number])[]) => `M${points.map(p).join("L")}Z`;
  return (
    <figure className="gd-emprise-apercu" data-emprise-apercu>
      <svg viewBox={`${-marge} ${-marge} ${w + 2 * marge} ${h + 2 * marge}`} role="img" aria-label="Contour choisi, nord en haut">
        <path className="gd-emprise-contour" d={polygones.flat().map(trace).join("")} />
        {etendue && <path className="gd-emprise-source" d={trace([[etendue[0], etendue[1]], [etendue[2], etendue[1]], [etendue[2], etendue[3]], [etendue[0], etendue[3]]])} />}
      </svg>
      <figcaption className="gd-discret">
        <span>{etendue ? "Contour choisi, nord en haut ; en pointillé, l’étendue des couches de la source." : "Contour choisi, nord en haut."}</span>{" "}
        <span>{`Ouest ${degres(b[0])}°, est ${degres(b[2])}°, sud ${degres(b[1])}°, nord ${degres(b[3])}°.`}</span>
      </figcaption>
    </figure>
  );
}

const simple = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Declaration({ version, zones, onDeclaree }: { version: VersionAdministree; zones: readonly ZoneRecue[]; onDeclaree(): void }) {
  const [zoneId, setZoneId] = useState("");
  // Texte en cours gardé quand le panneau est fermé puis rouvert : rien n'est encore au serveur, d'où la valeur vide.
  const { etat, controle } = useSaisieGardee("", { cle: `geodata-emprise-couverte-${version.id}` });
  const base = etat.saisie;
  const [confirmer, setConfirmer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const zone = zones.find((z) => z.id === zoneId);
  const pret = !!zone && base.trim().length >= 3;

  async function declarer(e: FormEvent) {
    e.preventDefault();
    if (!zone || !pret || envoi) return;
    if (!confirmer) return setConfirmer(true);
    setEnvoi(true);
    setErreur(null);
    try {
      await api.declarerEmprise(version.id, { geometrie: zone.geometrie, base: base.trim() });
      controle.taper("");
      onDeclaree();
    } catch (x) {
      setErreur(message(x));
      setConfirmer(false);
    } finally {
      setEnvoi(false);
    }
  }
  if (!zones.length) return <p role="status">Aucune zone enregistrée. Dessinez ou importez d’abord le contour couvert dans « Études », puis revenez ici.</p>;
  return (
    <form className="gd-gabarit-formulaire" onSubmit={(e) => void declarer(e)} data-emprise-formulaire>
      <label>Contour couvert : une de vos zones
        <select value={zoneId} onChange={(e) => { setZoneId(e.target.value); setConfirmer(false); }} data-emprise-zone>
          <option value="">Choisir une zone</option>
          {zones.map((z) => <option key={z.id} value={z.id} translate="no">{`${z.nom} · ${km2(z.aireM2)}`}</option>)}
        </select>
      </label>
      {zone && <Apercu zone={zone} etendue={version.etendue} />}
      <label>Sur quoi se fonde cette emprise
        <textarea rows={3} value={base} maxLength={500} placeholder="Ex. : notice du producteur, page 4" onChange={(e) => { controle.taper(e.target.value); setConfirmer(false); }} data-emprise-base />
      </label>
      <p className="gd-discret">Ce texte sera lisible par toute personne qui consulte la source : ni note interne, ni adresse. Une copie du contour est fixée dans la version ; votre zone reste privée.</p>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {confirmer && zone && <p role="status" data-emprise-confirmation><strong>Cette déclaration est définitive.</strong> <span>Pour la changer, il faudra publier une nouvelle version de la source.</span></p>}
      <div className="gd-actions">
        <button type="submit" disabled={!pret || envoi} data-emprise-declarer><IconeTabler nom="check" /> {confirmer ? "Déclarer définitivement" : "Déclarer l’emprise"}</button>
        {confirmer && <button type="button" onClick={() => setConfirmer(false)}><IconeTabler nom="x" /> Annuler</button>}
      </div>
    </form>
  );
}

export function EmpriseCouverte({ onFermer }: { onFermer(): void }) {
  const [lu, setLu] = useState<{ total: number; versions: readonly VersionAdministree[]; zones: readonly ZoneRecue[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  // L'avis est en tête d'une longue liste : il est amené à l'écran, la version déclarée a quitté sa place.
  const lieuAvis = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (avis) lieuAvis.current?.scrollIntoView({ block: "center" }); }, [avis]);
  const charger = useCallback(async () => {
    try {
      const [v, z] = await Promise.all([api.versionsPubliees(), api.zones()]);
      setLu({ total: v.total, versions: [...v.versions].sort((a, b) => a.source.titre.localeCompare(b.source.titre, "fr")), zones: z.zones.filter(surface) });
      setErreur(null);
    } catch (e) {
      setErreur(message(e));
    }
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  const [recherche, setRecherche] = useState("");
  const toutes = lu?.versions ?? [], cherche = simple(recherche.trim());
  const vues = toutes.filter((v) => !cherche || simple([v.source.titre, v.libelle, v.source.producteur, v.source.id].join(" ")).includes(cherche));
  const sans = vues.filter((v) => !v.empriseCouverte), avec = vues.filter((v) => v.empriseCouverte);
  /** Sources de même nom : le producteur les distingue, sinon la fin de leur identifiant. */
  const distinction = (v: VersionAdministree) => {
    const autres = toutes.filter((x) => x.source.id !== v.source.id && x.source.titre === v.source.titre);
    if (!autres.length) return null;
    return autres.some((x) => x.source.producteur === v.source.producteur) ? `${v.source.producteur} · ${v.source.id.slice(-8)}` : v.source.producteur;
  };
  const titre = (v: VersionAdministree) => (
    <span className="gd-jeu-texte"><span className="gd-jeu-titre" translate="no">{v.source.titre}</span>{distinction(v) && <span className="gd-discret" translate="no" data-emprise-distinction>{distinction(v)}</span>}<span className="gd-discret"><span translate="no">{v.libelle}</span> · <span>{`publiée le ${jour(v.publieeLe)}`}</span> · <span>{v.couches > 1 ? `${v.couches} couches` : `${v.couches} couche`}</span></span></span>
  );
  return (
    <section className="gd-ecran-gabarits" role="dialog" aria-modal="false" aria-labelledby="gd-emprise-titre" data-gd-emprise-couverte>
      <div className="gd-gabarits-entete">
        <h2 id="gd-emprise-titre"><IconeTabler nom="map-2" /> Emprise couverte</h2>
        <button type="button" onClick={onFermer} data-emprise-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé au responsable de publication. L’emprise couverte dit où la source renseigne vraiment : sans elle, Studio 05 laisse la couverture « non évaluée ». Elle se déclare une seule fois par version publiée.</p>
      {avis && <p ref={lieuAvis} role="status" data-emprise-avis>{avis}</p>}
      {erreur && <div role="alert" className="gd-alerte"><p>{erreur}</p><button type="button" onClick={() => void charger()}>Réessayer</button></div>}
      {!lu && !erreur && <p role="status">Chargement…</p>}
      {lu && (
        <>
          {toutes.length > 10 && (
            <label className="gd-emprise-recherche">Rechercher une source
              <input type="search" value={recherche} maxLength={120} onChange={(e) => setRecherche(e.target.value)} data-emprise-recherche />
            </label>
          )}
          {lu.total > toutes.length && <p role="status" className="gd-alerte" data-emprise-incomplete>{`Liste incomplète : ${nombre(toutes.length)} versions publiées affichées sur ${nombre(lu.total)}. Celles sans emprise déclarée passent en premier ; la recherche ne porte que sur les versions affichées.`}</p>}
          {cherche !== "" && !vues.length && <p role="status">Aucune source ne correspond à cette recherche.</p>}
          <h3>{`À déclarer (${sans.length})`}</h3>
          {cherche !== "" && !sans.length && <p className="gd-discret">Aucune source à déclarer.</p>}
          {!cherche && !sans.length && <p className="gd-discret">Toutes les versions publiées ont une emprise déclarée.</p>}
          <ul className="gd-liste gd-gabarits">
            {sans.map((v) => (
              <li key={v.id} className="gd-carte-couche" data-emprise-version={v.id}>
                <details>
                  <summary className="gd-jeu-sommaire"><span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>{titre(v)}</summary>
                  <Declaration version={v} zones={lu.zones} onDeclaree={() => { setAvis(`Emprise déclarée pour « ${v.source.titre} ». Dans Studio 05, recalculez les comparaisons déjà enregistrées pour qu’elle soit prise en compte.`); void charger(); }} />
                </details>
              </li>
            ))}
          </ul>
          {avec.length > 0 && (
            <>
              <h3>{`Déjà déclarées (${avec.length})`}</h3>
              <ul className="gd-liste gd-gabarits">
                {avec.map((v) => <li key={v.id} className="gd-carte-couche" data-emprise-declaree={v.id}>{titre(v)}<p><span>Fondée sur :</span> <span translate="no">{v.empriseCouverte!.base}</span></p><p className="gd-discret"><span>{`Déclarée le ${jour(v.empriseCouverte!.declareeLe)}`}</span> · <span>{km2(v.empriseCouverte!.aireM2)}</span></p></li>)}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
