/**
 * Adaptation 6 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : un projet sans parcelle s'ouvre vide.
 *
 * Le prototype partait de l'exemple « Lot 118 · El Mansouria » (source S01) et l'enregistrait lui-même dans tout projet
 * sans parcelle. Désormais :
 *
 * - l'ouverture n'écrit rien : « Aucune parcelle », avec « Importer » et « Ouvrir l'exemple » ;
 * - l'exemple s'affiche hors du projet, marqué comme tel ; seul « Enregistrer dans le projet » l'y fait entrer ;
 * - sans parcelle ouverte, un réglage d'affichage ou un choix de référentiel ne crée pas de parcelle : il faut une saisie ;
 * - la localisation lue à l'ouverture est affichée, jamais enregistrée ; celle d'une autre parcelle est écartée ;
 * - un exemple modifié n'est jamais fermé ni remplacé sans avertissement ; des bornes posées par l'agent le quittent ;
 * - une parcelle déjà enregistrée, l'exemple compris, s'ouvre comme avant.
 */
const STYLE = `<style id="depart-vide-style">
.depart-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;pointer-events:auto}
.map-empty .depart-actions .button{padding:10px 14px}
.map-empty .depart-actions svg{width:20px;height:20px;color:inherit}
.exemple-bandeau{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 24px;border-bottom:1px solid var(--line);background:#fff}
.exemple-bandeau p{flex:1 1 220px;margin:0;font-size:14px;line-height:1.4}
</style>

`;

const BANDEAU =
  '<div id="exemple-bandeau" class="exemple-bandeau" role="status" hidden><p><strong>Exemple</strong> · affiché seulement, absent du projet</p>' +
  '<button class="button primary" id="exemple-enregistrer">Enregistrer dans le projet</button><button class="button ghost" id="exemple-fermer">Fermer l’exemple</button></div>';

const ACTIONS =
  '<div class="depart-actions" id="depart-actions" hidden><button class="button ghost" id="depart-importer"><svg><use href="#i-upload"/></svg>Importer</button>' +
  '<button class="button ghost" id="depart-exemple">Ouvrir l’exemple</button></div>';

export const REMPLACEMENTS_DEPART_VIDE = [
  ['<style id="site-info-style">', `${STYLE}<style id="site-info-style">`],

  // Gestionnaire de fichiers : aucune parcelle créée à l'ouverture, exemple tenu hors du projet.
  [
    "    const status=(text,error=false)=>options.onStatus(text,error);",
    "    // Saisie de la parcelle, sans les réglages d'affichage ni, tant qu'aucune borne n'est saisie, le référentiel choisi ;\n" +
      "    // `depart` est celle de l'outil vide.\n" +
      "    const saisie=()=>{const {display,crs,...reste}=options.capture();return JSON.stringify(reste.points.some(p=>String(p.x).trim()!==''||String(p.y).trim()!=='')?{crs,...reste}:reste);};\n" +
      "    let exemple=false,exempleOuvert='',depart=saisie();\n" +
      "    const status=(text,error=false)=>options.onStatus(text,error);",
  ],
  ["active={...file};edits=0;saved=0;ready=true;preReadyChanged=false;options.onLoad(data,file.id);", "active={...file};exemple=false;edits=0;saved=0;ready=true;preReadyChanged=false;options.onLoad(data,file.id);"],
  [
    "      active=null;edits=0;saved=0;ready=true;preReadyChanged=false;\n      options.onLoad(options.emptyData(),'');lastSignature=JSON.stringify(options.capture());list();",
    "      active=null;exemple=false;edits=0;saved=0;ready=true;preReadyChanged=false;\n      options.onLoad(options.emptyData(),'');lastSignature=JSON.stringify(options.capture());depart=saisie();list();",
  ],
  [
    "if(signature===lastSignature)return;lastSignature=signature;",
    "if(signature===lastSignature)return;lastSignature=signature;\n      if(exemple||!active&&!preReadyChanged&&edits===saved&&saisie()===depart)return;",
  ],
  ["else if(!files.length&&result.initialized&&!preReadyChanged&&options.emptyData){clearActive();}", "else if(!files.length&&!preReadyChanged&&options.emptyData){clearActive();}"],
  [
    "    async function remove(id){",
    "    async function ouvrirExemple(data){return operation(async()=>{\n" +
      "      if(!ready)throw new Error('Ouvrez d’abord vos fichiers avec Réessayer.');\n" +
      "      if(garderExemple())return null;await flush();active=null;exemple=true;edits=0;saved=0;\n" +
      "      options.onLoad(data,'');lastSignature=JSON.stringify(options.capture());exempleOuvert=saisie();list();status('Exemple affiché, non enregistré dans le projet.');\n" +
      "    });}\n" +
      "    async function fermerExemple(){if(exemple)return operation(async()=>{if(!garderExemple())clearActive();});}\n" +
      "    async function remove(id){",
  ],
  ["isDirty:()=>preReadyChanged||saved<edits,", "isDirty:()=>preReadyChanged||saved<edits||exempleModifie(),quitterExemple,ouvrirExemple,fermerExemple,exempleOuvert:()=>exemple,"],

  // Localisation reçue après un changement de parcelle : elle décrit la précédente, elle est écartée.
  [
    "(j.features?.[0]);siteInfoSet(info);",
    "(j.features?.[0]),ici=parcelCenterWgs84();if(ici?.lng!==c.lng||ici?.lat!==c.lat){if(ici)$('site-info-status').textContent='Parcelle modifiée pendant la recherche : relancez-la.';return;}siteInfoSet(info);",
  ],
  // La commune trouvée à l'ouverture est affichée ; elle n'entre dans la parcelle que sur « Actualiser », « Collecter »
  // ou « Reporter ». Au chargement, le champ affiché décrit encore la parcelle précédente : il n'est pas repris.
  ["async function refreshSiteInfo(){", "async function refreshSiteInfo(geste){"],
  [
    "'Centre calculé ; aucune adresse MapTiler trouvée.';if(info.commune&&",
    "'Centre calculé ; aucune adresse MapTiler trouvée.';if(geste&&info.commune&&",
  ],
  ["    const commune=document.getElementById('site-info-commune')?.value?.trim();if(!d.commune&&commune)d.commune=commune;\n", ""],

  // État de départ de l'outil : aucune borne, aucune source.
  [
    "let rows=structuredClone(G.EXAMPLE.points), parcelName=G.EXAMPLE.name, selected=0, result=null, sourceExample=true;",
    "let rows=F.blank('','EPSG:26191').points, parcelName='', selected=0, result=null, sourceExample=false;",
  ],
  ["let provenance={kind:'example',filename:'',entry:'',feature:'',edited:false};", "let provenance={kind:'manual',filename:'',entry:'',feature:'',edited:false};"],
  ["let projectionWarning='Zone Nord proposée pour le Lot 118, à confirmer.';", "let projectionWarning='Conversion indicative ; vérifiez la zone Lambert et le référentiel du relevé.';"],
  ['<div id="map-source" class="map-source" role="status">Source : exemple du dossier S01</div>', `<div id="map-source" class="map-source" role="status">Source : non évaluée</div>${BANDEAU}`],
  ["    $('map-source').textContent=sourceText();", "    $('map-source').textContent=projetVide()?'Source : non évaluée':sourceText();"],
  ["<span>Ajoutez au moins trois bornes dans le tableau.</span></div>", `<span>Ajoutez au moins trois bornes dans le tableau.</span>${ACTIONS}</div>`],
  [
    "$('map-empty').querySelector('strong').textContent=blank?'Nouvelle parcelle':",
    "const sansParcelle=blank&&projetVide();$('export-open').disabled=sansParcelle;$('depart-actions').hidden=!sansParcelle||!fileManager?.isReady();\n" +
      "      if(sansParcelle){\n" +
      "        const pret=fileManager?.isReady();$('map-empty').querySelector('strong').textContent=pret?'Aucune parcelle':'Ouverture de vos parcelles…';\n" +
      "        $('map-empty').querySelector('span').textContent=pret?'Importez un contour, saisissez ses bornes ou ouvrez l’exemple.':'';return false;\n" +
      "      }\n" +
      "      $('map-empty').querySelector('strong').textContent=blank?'Nouvelle parcelle':",
  ],
  [
    "  function setFileStatus(text,error){",
    "  function projetVide(){return !fileManager?.isReady()||!fileManager.count()&&!fileManager.exempleOuvert()&&rows.every(p=>String(p.x).trim()===''&&String(p.y).trim()==='');}\n" +
      "  function setFileStatus(text,error){",
  ],
  ["onList(files,id){parcelListView.load(files,id);$('save-file').disabled=!id;},", "onList(files,id){parcelListView.load(files,id);$('save-file').disabled=!id;$('exemple-bandeau').hidden=!fileManager.exempleOuvert();},"],
  [
    "  $('retry-save').addEventListener('click',",
    "  $('depart-importer').addEventListener('click',()=>$('import-open').click());\n" +
      "  $('depart-exemple').addEventListener('click',()=>fileManager.ouvrirExemple({...G.EXAMPLE,points:structuredClone(G.EXAMPLE.points),source:'manual',provenance:{kind:'fictif'}}).catch(e=>toast(e.message)));\n" +
      "  $('exemple-fermer').addEventListener('click',()=>fileManager.fermerExemple().catch(e=>toast(e.message)));\n" +
      "  $('exemple-enregistrer').addEventListener('click',()=>fileManager.newFile(captureFile(),{exemplePris:true}).then(file=>{if(file)toast('Exemple enregistré dans le projet.');}).catch(e=>toast(e.message)));\n" +
      "  $('retry-save').addEventListener('click',",
  ],

  // X-268 : exemple modifié jamais perdu sans avertissement ; des bornes posées par l'agent ne sont plus l'exemple.
  [
    "    const list=()=>options.onList(",
    "    // Exemple modifié, absent du projet : prévenir avant tout geste qui le remplace (`true` : la personne le garde).\n    const exempleModifie=()=>exemple&&saisie()!==exempleOuvert,garderExemple=()=>exempleModifie()&&!options.confirmerPerte();\n    // Bornes remplacées par l'agent : ce n'est plus l'exemple, la saisie suit le circuit ordinaire.\n    const quitterExemple=()=>{if(exemple){exemple=false;list();}};\n    const list=()=>options.onList(",
  ],
  [
    "await flush();if(id===active?.id){list();return;}",
    "if(garderExemple()){list();return;}\n      await flush();if(id===active?.id){list();return;}",
  ],
  [
    "async function newFile(data){",
    "async function newFile(data,{exemplePris=false}={}){",
  ],
  [
    "await flush();const file=await put(globalThis.crypto.randomUUID(),data,0);remember(file);adopt(file,data);return file;",
    "if(!exemplePris&&garderExemple())return null;\n      await flush();const file=await put(globalThis.crypto.randomUUID(),data,0);remember(file);adopt(file,data);return file;",
  ],
  [
    "    restoreFile(snapshot);fileManager?.changed();\n  }\n  function designAutoDefaults",
    "    restoreFile(snapshot);fileManager?.quitterExemple();fileManager?.changed();\n  }\n  function designAutoDefaults",
  ],
  [
    "if(!created)throw new Error('Une opération est en cours. Réessayez dans un instant.');",
    "if(!created)throw new Error(created===null?'Import arrêté : l’exemple modifié reste affiché.':'Une opération est en cours. Réessayez dans un instant.');",
  ],
  [
    "      emptyData:()=>F.blank('','EPSG:26191'),",
    "      confirmerPerte:()=>confirm('L’exemple modifié n’est pas enregistré dans le projet. Continuer et perdre vos modifications ?'),\n      emptyData:()=>F.blank('','EPSG:26191'),",
  ],
];

export function adapterDepartVide(doc) {
  let out = doc;
  for (const [ancre, remplacement] of REMPLACEMENTS_DEPART_VIDE) {
    if (out.split(ancre).length !== 2) throw new Error(`départ vide : point d'ancrage absent ou multiple (${ancre.slice(0, 60)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  return out;
}
