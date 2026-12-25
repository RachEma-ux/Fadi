import { useEffect, useRef, useState } from "react";
import { canonique, type CatalogueThematiqueLu, type DefinitionDiagramme, type EntreeCatalogue, type SelectionCatalogue, type PreuveCatalogue } from "@parcours/geodata-model";
import { ErreurGeoData, lireCatalogueThematique } from "../client";
import { IconeTabler } from "./IconeTabler";
import "./catalogue-thematique.css";

export interface OptionsCatalogue {
  definition: DefinitionDiagramme | null;
  selection?: SelectionCatalogue;
  lectureSeule?: boolean;
  reserver?: () => (() => void) | undefined;
  utiliser: (preuve: PreuveCatalogue, exacte: DefinitionDiagramme) => Promise<void>;
}

const normaliser = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");

function Fiche({ ligne, choisir, occupe }: { ligne: EntreeCatalogue; choisir: () => void; occupe: boolean }) {
  const p = ligne.disponible ? ligne.preuve : null;
  return <aside>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    {!ligne.disponible && <>
      {ligne.etat !== "producteur-raccorde" && <p>{{"producteur-non-raccorde":"Producteur non raccordé","blocage-qualifie":"Blocage qualifié","import-generique":"Import générique","indisponible":"Source indisponible"}[ligne.etat]}</p>}
      <p>{ligne.motif}</p>
      {ligne.condition !== ligne.motif && <p>{ligne.condition}</p>}
    </>}
    <dl>
      <dt>Version source</dt><dd translate={p ? "no" : undefined}>{p ? p.sources.map(s => s.versionId).join(", ") : "Non évaluée"}</dd>
      <dt>Méthode</dt><dd translate={p ? "no" : undefined}>{p ? [p.methode.id,p.methode.version].join(" ") : "Non évaluée"}</dd>
      <dt>Résultat immuable</dt><dd translate={p ? "no" : undefined}>{p ? [p.resultat.id,p.resultat.version].join(" / ") : "Non évalué"}</dd>
      <dt>Unité</dt><dd translate={p ? "no" : undefined}>{p ? p.unite : "Non évaluée"}</dd>
      <dt>Droits</dt><dd>{p ? "Usages vérifiés" : "Non évalués"}</dd>
    </dl>
    {p?.sources.map(s => <p translate="no" key={s.coucheId}>{s.attribution} ({s.licence})</p>)}
    <button type="button" disabled={!p || occupe} onClick={choisir}>
      <IconeTabler nom="stack-2" /><span>Utiliser ce gabarit</span>
    </button>
  </aside>;
}

export function CatalogueThematique({ definition, selection, lectureSeule, reserver, utiliser }: OptionsCatalogue) {
  const [lecture, recevoir] = useState<CatalogueThematiqueLu>();
  const [erreur, signaler] = useState(false);
  const [absent, constaterAbsent] = useState(false);
  const [occupe, attendre] = useState(false);
  const [recherche, chercher] = useState("");
  const [domaine, filtrer] = useState("");
  const [nom, choisir] = useState("");
  const generation = useRef(0);
  const libelles = useRef(new Map<string,HTMLSpanElement>());
  useEffect(() => {
    const courant = ++generation.current;
    recevoir(undefined);
    signaler(false);
    attendre(false);
    void lireCatalogueThematique(definition, selection).then(c => {
      if (generation.current === courant) recevoir(c);
    }).catch(e => {
      if (generation.current !== courant) return;
      constaterAbsent(e instanceof ErreurGeoData && e.code === "archive");
      signaler(true);
    });
    return () => { generation.current++; };
  }, [definition, selection]);
  if (!lecture) return erreur ? <p role="alert">{absent ? "Le catalogue thématique n’est pas installé sur ce serveur. Demandez à l’administration de Fadi de le charger." : "Référence du catalogue indisponible."}</p> : <p role="status">Chargement du catalogue…</p>;

  const domaines = [...new Set(lecture.familles.map(f => f.domaine))];
  const lignes = lecture.familles.filter(f => (!domaine || f.domaine === domaine) &&
    normaliser(libelles.current.get(f.famille)?.textContent || f.famille).includes(normaliser(recherche)));
  const active = lignes.find(f => f.famille === nom) ?? lignes[0];
  const utiliserChoix = async () => {
    if (!active?.disponible || occupe || lectureSeule) return;
    const liberer = reserver?.();
    if (reserver && !liberer) return;
    const courant = generation.current;
    attendre(true);
    signaler(false);
    try {
      const prochain = await lireCatalogueThematique(definition, selection);
      if (generation.current !== courant) return;
      recevoir(prochain);
      const controle = prochain.familles.find(f => f.famille === active.famille);
      if (!prochain.definition || !lecture.definition || canonique(prochain.definition) !== canonique(lecture.definition) ||
          !controle?.disponible || prochain.empreinte !== lecture.empreinte ||
          canonique(controle.preuve) !== canonique(active.preuve)) {
        signaler(true);
        return;
      }
      await utiliser(controle.preuve, prochain.definition);
    } catch {
      if (generation.current === courant) { recevoir(undefined); signaler(true); }
    } finally {
      liberer?.();
      if (generation.current === courant) attendre(false);
    }
  };
  return <section className="gd-thematique" aria-label="Catalogue thématique">
    <h2>Catalogue thématique</h2>
    <p>Sélectionnez une famille pour consulter les conditions d’activation.</p>
    <div className="gd-thematique-filtres">
      <input disabled={occupe} type="search" aria-label="Rechercher une famille" placeholder="Rechercher une famille"
        value={recherche} onChange={e => chercher(e.target.value)} />
      <select disabled={occupe} aria-label="Domaine" value={domaine} onChange={e => filtrer(e.target.value)}>
        <option value="">Tous les domaines</option>
        {domaines.map(d => <option key={d} value={d}>{d}</option>)}
      </select>
    </div>
    <p role="status"><span>Familles affichées</span> {lignes.length} / {lecture.familles.length} <span>Disponibles</span> {lignes.filter(f => f.disponible).length}</p>
    {erreur && <p role="alert">La preuve a changé. Vérifiez la sélection.</p>}
    {!active && <p>Aucun résultat. Modifiez les filtres.</p>}
    <div className="gd-thematique-grille">
      <div>
        {domaines.map(d => <div key={d} hidden={!lignes.some(f => f.domaine === d)}>
          <h4>{d}</h4>
          {lecture.familles.filter(f => f.domaine === d).map(f => <div key={f.famille} hidden={!lignes.includes(f)}>
            <button type="button" disabled={occupe} aria-pressed={f === active} onClick={() => choisir(f.famille)}>
              <span ref={el => { if (el) libelles.current.set(f.famille,el); else libelles.current.delete(f.famille); }}>{f.famille}</span>
              <small>{f.disponible ? "Disponible" : "Indisponible"}</small>
            </button>
            {f === active && <Fiche ligne={f} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} />}
          </div>)}
        </div>)}
      </div>
      {active && <Fiche ligne={active} choisir={utiliserChoix} occupe={occupe || !!lectureSeule} />}
    </div>
  </section>;
}
