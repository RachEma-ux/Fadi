/**
 * Adaptation 3 de l'outil Parcelle (T11-5), appliquée par `extract-parcelle.mjs` :
 * la clé MapTiler restreinte fournie par la plateforme (`GET /geodata/api/cle-maptiler`, posée par l'admin)
 * connecte le fond satellite d'abord ; la clé personnelle mémorisée sur l'appareil reste le repli.
 *
 * - la clé fournie est gardée en mémoire de la page seulement : jamais écrite dans `localStorage`, et elle
 *   n'efface ni ne remplace une clé personnelle mémorisée ;
 * - la boîte « Connecter le satellite » ne préremplit pas le champ avec la clé fournie ;
 * - l'usage « parcelle » est déclaré au serveur, qui le vérifie et journalise la remise (revue de A, P1) ;
 * - revue de A (P2) : à la déconnexion du compte (signal de l'application dans cet onglet, ou changement de compte vu
 *   dans le stockage depuis un autre onglet), la connexion satellite est coupée sans écrire ni effacer de clé, et une
 *   lecture en vol ne se rebranche jamais ; le repli relit la clé mémorisée au moment même, jamais une copie ancienne.
 *
 * Chaque remplacement doit trouver son point d'ancrage exactement une fois, sinon l'extraction échoue.
 */
export const REMPLACEMENTS_CLE_FOURNIE = [
  [
    "const KEY_STORAGE='parcelle-maptiler-key-v1';",
    "const KEY_STORAGE='parcelle-maptiler-key-v1';\n" +
      "  // T11-5 : clé MapTiler restreinte fournie par la plateforme (posée par l'admin), gardée en mémoire seulement.\n" +
      "  const CLE_FOURNIE_URL='/geodata/api/cle-maptiler';let cleFournie=false;",
  ],
  ["async function connectSatellite(key,remember){", "async function connectSatellite(key,remember,fournie=false,lectureSeule=false){"],
  ["activeTile=layer;activeKey=key;layer.addTo(map);", "activeTile=layer;activeKey=key;cleFournie=!!fournie;layer.addTo(map);"],
  [
    "      try{if(remember)localStorage.setItem(KEY_STORAGE,key);else localStorage.removeItem(KEY_STORAGE);}catch{toast('Connexion active. La mémorisation sur cet appareil est indisponible.');}\n" +
      "      $('remember-key').checked=remember;$('satellite-dialog').close();",
    "      // La clé fournie n'est jamais écrite sur l'appareil et ne remplace pas une clé personnelle mémorisée.\n" +
      "      if(!fournie&&!lectureSeule){try{if(remember)localStorage.setItem(KEY_STORAGE,key);else localStorage.removeItem(KEY_STORAGE);}catch{toast('Connexion active. La mémorisation sur cet appareil est indisponible.');}\n" +
      "      $('remember-key').checked=remember;}$('satellite-dialog').close();",
  ],
  [
    "function showSatelliteDialog(){if(activeKey)$('api-key').value=activeKey;",
    "function showSatelliteDialog(){if(activeKey&&!cleFournie)$('api-key').value=activeKey;",
  ],
  ["activeTile=null;activeKey='';roadsView?.forget();", "activeTile=null;activeKey='';cleFournie=false;roadsView?.forget();"],
  [
    "  function registerTools(){",
    "  // Revue de A (P2) : déconnexion du compte (signal de l'application dans cet onglet, ou changement de compte vu dans\n" +
      "  // le stockage depuis un autre onglet) : la connexion satellite est coupée sans écrire ni effacer de clé, et une\n" +
      "  // lecture en vol ne se rebranche jamais.\n" +
      "  let oubliCompte=0;\n" +
      "  function oublierConnexionCompte(){oubliCompte++;connectionSeq++;if(activeTile)map.removeLayer(activeTile);activeTile=null;activeKey='';cleFournie=false;roadsView?.forget();syncRoads();$('api-key').value='';$('remember-key').checked=false;$('disconnect').hidden=true;$('maptiler-logo').hidden=true;$('connect-prompt').hidden=false;$('connect-button').disabled=false;$('key-message').textContent='';setSatelliteStatus('À connecter');$('map-notice').textContent='Tracé seul · aucune image satellite chargée';$('map-notice').classList.remove('problem');}\n" +
      "  try{if(parent!==window)parent.addEventListener('fadi-oubli-compte',oublierConnexionCompte);}catch{}\n" +
      "  const compteDe=v=>{try{return JSON.parse(v||'null')?.id??null;}catch{return null;}};\n" +
      "  window.addEventListener('storage',e=>{if(e.key===null||(e.key==='fadi.lastUser'&&compteDe(e.oldValue)!==compteDe(e.newValue)))oublierConnexionCompte();});\n" +
      "  function registerTools(){",
  ],
  [
    "    if(remembered){$('remember-key').checked=true;$('api-key').value=remembered;connectSatellite(remembered,true).catch(e=>{$('key-message').textContent=e.message;setSatelliteStatus('À reconnecter');$('map-notice').textContent=e.message;$('map-notice').classList.add('problem');});}",
    "    // T11-5 : la clé fournie par la plateforme d'abord (usage « parcelle » déclaré) ; la clé personnelle mémorisée en repli.\n" +
      "    // Revue de A (P2) : le repli relit la clé mémorisée au moment même, en lecture seule (rien n'est réécrit), et rien\n" +
      "    // ne se rebranche après une déconnexion.\n" +
      "    const oubliDepart=oubliCompte;\n" +
      "    const connecterMemorisee=()=>{if(oubliDepart!==oubliCompte||activeKey)return;let memorisee='';try{memorisee=localStorage.getItem(KEY_STORAGE)||'';}catch{}if(!memorisee)return;$('remember-key').checked=true;$('api-key').value=memorisee;connectSatellite(memorisee,true,false,true).catch(e=>{$('key-message').textContent=e.message;setSatelliteStatus('À reconnecter');$('map-notice').textContent=e.message;$('map-notice').classList.add('problem');});};\n" +
      "    fetch(CLE_FOURNIE_URL+'?usage=parcelle',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>typeof j?.cle==='string'?j.cle:'').catch(()=>'')\n" +
      "      .then(cle=>cle&&oubliDepart===oubliCompte&&!activeKey?connectSatellite(cle,false,true).catch(()=>{$('key-message').textContent='';}):null).then(()=>{if(!cleFournie)connecterMemorisee();});",
  ],
];

/** Applique l'adaptation 3 ; lève une erreur si un point d'ancrage est absent ou multiple. */
export function adapterCleFournie(doc) {
  let out = doc;
  for (const [ancre, remplacement] of REMPLACEMENTS_CLE_FOURNIE) {
    if (out.split(ancre).length !== 2) throw new Error(`clé fournie : point d'ancrage absent ou multiple (${ancre.slice(0, 50)}…)`);
    out = out.replace(ancre, () => remplacement);
  }
  return out;
}
