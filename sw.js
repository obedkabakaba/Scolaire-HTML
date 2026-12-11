/* Ardoise — Service worker sécurisé
   Les ressources statiques restent disponibles hors ligne.
   Les réponses API authentifiées NE SONT PLUS mises en cache tant qu'un cache
   partitionné par utilisateur + école n'a pas été conçu et testé. */

/* VERSION DU CACHE — à incrémenter à CHAQUE changement d'actif statique.
   -----------------------------------------------------------------------
   `activate` supprime tout cache dont le nom ne commence pas par VERSION.
   Sans cet incrément, un téléphone où Ardoise est déjà installée continuerait
   de servir les anciennes ressources depuis CacheStorage.

   v54 : charge le parcours corrigé des écoles sans abonnement actif.
   v55 : un seul écran de blocage, opaque, application réellement masquée —
         sans cet incrément, les téléphones déjà installés continueraient de
         servir depuis le cache les `session.js` et `ui.js` qui superposaient
         deux voiles floutés, c'est-à-dire précisément le défaut corrigé.
   v56 : une mise à jour ne peut plus laisser un téléphone sans rien.

   CE QUE v56 CORRIGE, ET POURQUOI ÇA COMPTE ICI
   -----------------------------------------------------------------------
   `activate` supprimait l'ancien cache DÈS que le nouveau était déclaré
   installé — or `install` ignore volontairement les ressources qu'il n'a pas
   pu télécharger (`catch` par fichier). Sur une connexion d'école, quelques
   fichiers manquent presque toujours. L'ancien cache parti, ces fichiers-là
   n'existaient plus nulle part, et `fetch` renvoyait alors une réponse 503
   VIDE : page sans style, sans script — ou entièrement blanche.

   Autrement dit, chaque incrément de version faisait courir ce risque à
   toutes les écoles, et il grandissait avec la qualité du réseau. Deux
   garde-fous : on ne supprime l'ancien cache que si le nouveau est COMPLET,
   et un fichier introuvable est cherché dans les caches précédents avant
   qu'on abandonne.
   v57 : suppression d'offre — l'écran Super Admin ne contredit plus la base.
         `super-admin-vues-offres.js` ne figure pas dans la coquille ci-dessous,
         mais toute réponse valide est mise en cache à la première visite puis
         servie AVANT le réseau : sans incrément, le correctif n'atteindrait
         jamais un navigateur ayant déjà ouvert cet écran.
   v58 : le garde-fou descend dans `super-admin-noyau.js`, qui figure, lui,
         dans la coquille précachée — il serait servi depuis le cache pendant
         des semaines sans cet incrément.
   v59 : la connexion constate elle-même un accès bloqué quand le serveur ne
         l'annonce pas encore, et `cachePuisReseauLocal` relit à nouveau le
         réseau derrière un fichier servi depuis le cache — sans cela, un
         fichier corrigé n'atteignait le téléphone qu'au prochain incrément.
   v60 : la page Abonnements pose un délai sur son chargement. Sans lui, une
         requête partie vers un serveur endormi n'aboutissait jamais et la page
         restait sur « Chargement… », sans bouton ni message.
   v61 : quand aucune offre n'est proposable, la page le dit et donne un humain
         à joindre, au lieu d'un bouton qui ouvre une étape vide.
   v62 : le calendrier accepte trente-cinq types d'événements au lieu de sept,
         et les lit dans `evenements-types.js` — un fichier NOUVEAU, absent de
         la coquille d'un téléphone déjà installé. Sans cet incrément, il ne
         serait jamais téléchargé : le menu « Type » resterait vide et le
         formulaire d'ajout d'événement inutilisable sur ces appareils.
   v63 : `messages.html` gagne le canal WhatsApp. Ce fichier fait partie de la
         coquille : sans cet incrément, un téléphone où Ardoise est déjà
         installée continuerait d'afficher un formulaire à deux canaux, et son
         directeur conclurait que la fonctionnalité annoncée n'existe pas.
   v65 : le centre Support et ses styles entrent dans la coquille. La mise à
         jour corrige ses formulaires, ses erreurs réseau et ses conversations
         sans jamais mettre en cache les réponses authentifiées de l'API.
   v66 : le Support charge directement la base du thème et possède une coque
         de secours ; ce changement doit remplacer immédiatement l'ancienne
         page brute encore présente dans certains caches PWA.
   v67 : Abonnements reçoit le même garde-fou visuel et entre explicitement
         dans la coquille précachée afin que son écran de renouvellement ne
         puisse plus rester avec un rail incomplet après une mise à jour.
   v68 : recharge ui.css pour afficher le coin supérieur gauche arrondi du
         panneau principal sur les applications déjà installées.
   v69 : l'arrondi intérieur suit le rail déployé ou replié et reste visible
         pendant le défilement du contenu. Terranga (clé interne yohali) et son
         alias Kivu conservent leur apparence d'origine, sans cet ajout. */
/* v97 : page Abonnement — scène de vérification du paiement et ticket de dépôt. */
/* v98 : session.js — bandeau du mode « Voir comme » du Super Admin. */
/* v99 : Super Admin — neuf écrans en double fusionnés dans l'écran qui faisait la même chose (redirections), erreurs expliquées en clair, Assistant IA unique. */
/* v100 : Super Admin — une seule boîte « Confirmez votre mot de passe » pour toutes les actions sensibles (super-admin-noyau.js). */
/* v101 : scène de génération des PDF (generation-scene.js/.css), studio de bulletins et plan d'évaluation. */
/* v102 : studio — reconstruction d'un bulletin photographié (studio-reconstruction.js). */
/* v105 : coque mobile « application native » (mobile.css/js) — barre de navigation sous l'encoche, onglets en verre liquide (iOS) ou Material 3 (Android), menu en feuille, tableaux en listes ; Fluide : navigation de la console opaque. */
/* v106 : session.js et remontee-erreurs.js — une animation de changement de page annulée n'est plus signalée comme erreur. */
/* v107 : notifications sur l'appareil (Web Push) — notifications-push.js, icône de barre d'état icone-badge-96.png, réception et toucher des notifications dans ce fichier. */
/* v108 : finitions mobiles — « Tous les menus » / « Tous les écrans » ouvrent la feuille de menu sur téléphone, avatar avec nom réel (plus de « ? »), changement de thème plus fluide, lanceur de bureau redessiné. */
/* v109 : la feuille Google Fonts ne bloque plus l'affichage (media="print" puis "all" au chargement) — quand fonts.googleapis.com traînait, toutes les pages restaient blanches et chargeaient sans fin. */
/* v126 : Ardoise Révision — page revision.html ; ui.js ajoute l'entrée « Révision » au menu quand le module est ouvert pour l'école. */
/* v127 : Ardoise Révision phase 2 — portail reviser.html (élèves et comptes libres) ; fiches et résumé dans revision.html ; lien depuis connexion.html. */
/* v128 : Super Admin — écran « Révision · comptes personnels » (super-admin-vues-revision.js) : paiements à vérifier, verdict du relais, validation et refus. */
/* v129 : Ardoise Révision phase 3 — reviser.html (signaler une question, carte mentale, chat sur le cours), signalements dans revision.html, volet « Révision » de l'espace famille (site-ecole.js), écran Super Admin « Révision · mesure du pilote » (super-admin-vues-revision-mesure.js). */
/* v130 : Ardoise Révision, fin de phase 3 et début de phase 4 — option famille « Révision Plus » payée par Mobile Money dans l'espace famille (site-ecole.js), défis entre camarades dans reviser.html, compteur Révision Plus de la Direction (revision.html), écrans Super Admin abonnements familles et « Révision · commissions des écoles » (super-admin-vues-revision-commissions.js). */
/* v131 : paiement en ligne des abonnements (SasPay) — carte « Payer en ligne » et retour de la page de paiement (abonnements.html, abonnements-page.js, support-abonnements.css). */
const VERSION='ardoise-v131';
/* v111 : apparences qui tiennent au retour arrière (theme.js, toutes les pages) et toutes les apparences dans l'espace des centres (theme-variables.css) ; plus de « flash » du menu au chargement (mobile.js) ; mêmes onglets sur toutes les pages, icône « ? » du didacticiel dans la barre haute ; écran de vérification de l'essai sans défilement. */
/* v110 : espace des centres de formation — rail commun (.barre-laterale), coque mobile, didacticiel et accueil chargés depuis centre-formation.js ; archives, clients entreprises, comptes du personnel, documents ; offres Tremplin / Envol / Horizon ; Super Admin : catalogue des services. */
/* v96 : publication des résultats (publication-resultats.js, précaché) dans Bulletins ; vidéo de présentation et lien Instagram sur le site public. */
/* v95 : choix « Animations et effets » dans Mon profil et dans l'Apparence du Super Admin — theme.js (ArdoiseAnimations), theme-base.css, theme-signatures.js/.css, amorçage des pages (attribut data-animations posé avant le premier affichage). */
/* v94 : deux nouvelles apparences, Pro (theme-pro.css) et Savane (theme-savane.css), nouvelles et précachées ; leurs scènes et widgets dans theme-signatures.js/.css et leurs fiches dans theme.js. */
/* v93 : signatures des apparences (theme-signatures.js/.css, nouveaux, précachés) — récit, scène, widget et gestes propres à chaque apparence, animation d'accueil de première connexion, déconnexion de secours ; Fluide passe au verre liquide (theme-fluide.css/.js) ; rails d'Orbite, Vibra et Fluide bornés à la hauteur de l'écran (theme.css) ; rail Super Admin défilant (super-admin-coque.css/.js). */
/* v92 : Super Admin — domaine « Communications » (boîte de réception, préférences de notification e-mail / WhatsApp), cloche dans la barre haute et bouton « Rédiger avec l'IA » sur chaque zone de message (super-admin-vues-communications.js et super-admin-communications.css, précachés ; super-admin.html modifié). */
/* v91 : case d'accord obligatoire sur la politique de confidentialité (inscription, essai, contact, « Écrivez-nous » — catalogue.js, site.css) et politique mise à jour (confidentialite.html). */
/* v90 : espace partenaire refondu (espace-apporteur.html/.css/.js : inscription confirmée par e-mail, prospects, gains, kit de partage, messagerie) et nouvelle rubrique « Messagerie » des apporteurs dans super-admin.html (précaché). */
/* v89 : Super Admin — QR code à l'activation de la double authentification, choix du canal (notification / e-mail) des annonces et bilan réel des e-mails, note de session courte sur l'écran de connexion. */
/* v88 : Super Admin — double authentification (connexion en deux étapes, écran « Sécurité du compte »), actions groupées sur les écoles, journal des actions Super Admin ; connexion.html renvoie un compte protégé vers l'espace Super Admin. */
/* v87 : espace Super Admin réorganisé en domaines — nouvelle coque (super-admin-coque.js/.css, précachées), tour de contrôle, menu, noyau et thème modifiés : sans incrément, un navigateur déjà installé garderait l'ancien menu. */
/* v86 : connexion.html — code école facultatif, pré-remplissage depuis l'essai et l'e-mail de bienvenue. */
/* v85 : espace Super Admin — programme des apporteurs d'affaires (nouveau menu dans super-admin.html, précaché) et portail espace-apporteur.html. */
/* v83 : force la diffusion du correctif du chargement du tableau de bord directeur et évite qu'une ancienne coque PWA conserve les scripts précédents. */
/* v82 : recharge le didacticiel et l'écran Cours, pour appliquer le barème automatique 2× et le lien de correction direct. */
/* v81 : recharge theme.css pour afficher la déconnexion dans toutes les apparences. */
/* v80 : coque mobile opaque et mieux séparée du contenu, notamment pour Fluide. */
/* v78 : Fluide, panneaux de verre et raccourcis contextuels. */
/* v77 : Orbite garde son rail vertical après une ancienne position haut/bas. */
/* v76 : Orbite Aube, rail flottant et agenda lumineux. */
/* v75 : Nexus, carte contextuelle et commandes rapides. */
/* v74 : Récré, papier crème et dessins de cahier pour chaque rubrique. */
/* v73 : contraste WCAG de la bannière d’abonnement du Directeur. */
/* v72 : nouveaux noms d’apparence — Perspective devient Yohali, l’ancien Yohali devient Terranga. */
/* v71 : Perspective, illustrations architecturales et papeterie par rubrique. */
/* v70 : Élan, navigation horizontale et illustrations locales par rubrique. */
const CACHE_COQUILLE=`${VERSION}-coquille`;
const COQUILLE=[
  'theme-pro.css',
  'theme-savane.css',
  'theme-signatures.css',
  'theme-signatures.js',
  'theme-vibra.css',
  'theme-vibra.js',
  'public/vibra/campus.webp',
  'public/vibra/symbole.svg',
  'public/vibra/people.svg',
  'public/vibra/pen.svg',
  'public/vibra/card.svg',
  'public/vibra/send.svg',
  'theme-fluide.css',
  'theme-fluide.js',
  'public/fluide/card.svg',
  'public/fluide/pen.svg',
  'public/fluide/people.svg',
  'public/fluide/send.svg',
  'public/fluide/vague.svg',

  'theme-orbite.css',
  'theme-orbite.js',
  'public/orbite/horizon.svg',
  'public/orbite/symbole.svg',
  'theme-nexus.css',
  'theme-nexus.js',
  'public/nexus/reseau.svg',
  'theme-recre.css',
  'theme-recre.js',
  'public/recre/abonnement.svg',
  'public/recre/accueil.webp',
  'public/recre/agenda.svg',
  'public/recre/aide.svg',
  'public/recre/annee.svg',
  'public/recre/annuel.svg',
  'public/recre/archives.svg',
  'public/recre/bulletin.svg',
  'public/recre/cahier.svg',
  'public/recre/classe.svg',
  'public/recre/comptabilite.svg',
  'public/recre/discipline.svg',
  'public/recre/dossiers.svg',
  'public/recre/eleves.svg',
  'public/recre/equipe.svg',
  'public/recre/horaire.svg',
  'public/recre/inscriptions.svg',
  'public/recre/journal.svg',
  'public/recre/livres.svg',
  'public/recre/messages.svg',
  'public/recre/modeles.svg',
  'public/recre/notes.svg',
  'public/recre/orientation.svg',
  'public/recre/paiements.svg',
  'public/recre/pilotage.svg',
  'public/recre/presences.svg',
  'public/recre/profil.svg',
  'public/recre/rapports.svg',
  'public/recre/reglages.svg',
  'public/recre/repechage.svg',
  'public/recre/site.svg',
  'theme-perspective.css',
  'theme-perspective.js',
  'public/perspective/abonnement.svg',
  'public/perspective/accueil.webp',
  'public/perspective/agenda.svg',
  'public/perspective/aide.svg',
  'public/perspective/annee.svg',
  'public/perspective/annuel.svg',
  'public/perspective/archives.svg',
  'public/perspective/bulletin.svg',
  'public/perspective/cahier.svg',
  'public/perspective/classe.svg',
  'public/perspective/comptabilite.svg',
  'public/perspective/discipline.svg',
  'public/perspective/dossiers.svg',
  'public/perspective/eleves.svg',
  'public/perspective/equipe.svg',
  'public/perspective/horaire.svg',
  'public/perspective/inscriptions.svg',
  'public/perspective/journal.svg',
  'public/perspective/livres.svg',
  'public/perspective/messages.svg',
  'public/perspective/modeles.svg',
  'public/perspective/notes.svg',
  'public/perspective/orientation.svg',
  'public/perspective/paiements.svg',
  'public/perspective/pilotage.svg',
  'public/perspective/presences.svg',
  'public/perspective/profil.svg',
  'public/perspective/rapports.svg',
  'public/perspective/reglages.svg',
  'public/perspective/repechage.svg',
  'public/perspective/site.svg',
  'theme-elan.css',
  'theme-elan.js',
  'public/elan/abonnement.svg',
  'public/elan/accueil.webp',
  'public/elan/agenda.svg',
  'public/elan/aide.svg',
  'public/elan/annee.svg',
  'public/elan/annuel.svg',
  'public/elan/archives.svg',
  'public/elan/bulletin.svg',
  'public/elan/cahier.svg',
  'public/elan/classe.svg',
  'public/elan/comptabilite.svg',
  'public/elan/discipline.svg',
  'public/elan/dossiers.svg',
  'public/elan/eleves.svg',
  'public/elan/equipe.svg',
  'public/elan/horaire.svg',
  'public/elan/inscriptions.svg',
  'public/elan/journal.svg',
  'public/elan/livres.svg',
  'public/elan/messages.svg',
  'public/elan/modeles.svg',
  'public/elan/notes.svg',
  'public/elan/orientation.svg',
  'public/elan/paiements.svg',
  'public/elan/pilotage.svg',
  'public/elan/presences.svg',
  'public/elan/profil.svg',
  'public/elan/rapports.svg',
  'public/elan/reglages.svg',
  'public/elan/repechage.svg',
  'public/elan/site.svg',
  './','connexion.html','changer-mot-de-passe.html','dashboard-directeur.html',
  'espace-professeur.html','espace-titulaire.html','espace-secretaire.html',
  'presences.html','emploi-du-temps.html','notes.html','bulletins.html',
  'bulletin-annuel.html','cours-classe-titulaire.html','eleves.html','inscriptions.html',
  'orientation.html','classes.html','utilisateurs.html','annee-scolaire.html',
  'frais-scolaires.html','comptabilite.html','repechage.html','calendrier.html',
  'journal.html','parametres.html','generateur-modeles.html','revision.html','reviser.html',
  'apercu-bulletin-primaire.html','apercu-bulletin-secondaire.html',
  'apercu-bulletin-terminale.html','apercu-bulletin-semestre.html',
  'mon-profil.html','messages.html','site-public.html','discipline.html','cours.html',
  'abonnements.html','support.html','support-page.js','support-abonnements.css',
  'archives.html','rapports.html','super-admin.html','theme.css','theme-base.css','ui.css','mobile.css',
  'mobile.js','notifications-push.js','icone-badge-96.png','theme.js','ui.js','session.js','abonnements-page.js','paiement-scene.js','paiement-scene.css','generation-scene.js','generation-scene.css','studio-bulletins.js','studio-bulletins.css','studio-reconstruction.js','plan-evaluation.js','plan-evaluation.css','publication-resultats.js','acces-presences.js','filtre-cycle.js',
  'evenements-types.js',
  'hors-ligne.js','didacticiel.js','didacticiel.css','super-admin-styles.css',
  'super-admin-noyau.js','super-admin-coque.js','super-admin-coque.css','super-admin-vues-pilotage.js','super-admin-vues-ecoles.js',
  'super-admin-vues-explorer.js','super-admin-vues-systeme.js','super-admin-vues-centres.js',
  'super-admin-vues-communications.js','super-admin-communications.css','manifest.json',
  'icone-192.png','icone-384.png','icone-512.png','icone-ios-180.png',
  'icone-maskable-192.png','icone-maskable-512.png','manifest.webmanifest'
];

self.addEventListener('install',(event)=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_COQUILLE);
    await Promise.all(COQUILLE.map(async(p)=>{try{await cache.add(new Request(p,{cache:'reload'}));}catch(e){console.warn('[SW] ressource ignorée',p);}}));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',(event)=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_COQUILLE);

    /* On ne jette l'ancien cache QUE si le nouveau tient debout tout seul.
       Sinon on le garde : servir un fichier de la version précédente est un
       inconvénient, ne rien servir du tout est une panne. Le cache neuf se
       complétera de lui-même à la première visite en réseau correct — chaque
       réponse valide y est déposée par `cachePuisReseauLocal`. */
    const manquants=(await Promise.all(
      COQUILLE.map(async(p)=>(await cache.match(p))?null:p))).filter(Boolean);

    if(manquants.length){
      console.warn('[SW] installation incomplète ('+manquants.length+' ressource(s)) :'
        +' cache précédent conservé.');
    }else{
      const noms=await caches.keys();
      await Promise.all(noms.filter((n)=>!n.startsWith(VERSION)).map((n)=>caches.delete(n)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message',(event)=>{
  if(event.data==='ardoise:activer-maintenant')self.skipWaiting();
  if(event.data==='ardoise:purger-donnees'){
    event.waitUntil(caches.keys().then((noms)=>Promise.all(noms.filter((n)=>n!==CACHE_COQUILLE).map((n)=>caches.delete(n)))));
  }
});

/* ---------------------------------------------------------------------------
   NOTIFICATIONS SUR L'APPAREIL (Web Push)
   Le serveur (utils/push.service.js) dépose un message chiffré chez le
   fabricant du navigateur ; il arrive ici, même application fermée.
   Contenu : { titre, corps, lien, tag, date }.
   --------------------------------------------------------------------------- */
self.addEventListener('push',(event)=>{
  let d={};
  try{d=event.data?event.data.json():{};}catch(e){d={corps:event.data?event.data.text():''};}
  event.waitUntil(self.registration.showNotification(d.titre||'Ardoise',{
    body:d.corps||'',
    icon:'icone-192.png',
    // Barre d'état d'Android : une silhouette blanche, pas l'icône en couleur.
    badge:'icone-badge-96.png',
    tag:d.tag||undefined,
    renotify:!!d.tag,
    timestamp:d.date||Date.now(),
    lang:'fr',
    data:{lien:d.lien||'messages.html'}
  }));
});

/* Un toucher ouvre l'écran annoncé : dans une fenêtre d'Ardoise déjà ouverte
   si possible, sinon dans une nouvelle. Le lien reste dans la plateforme. */
self.addEventListener('notificationclick',(event)=>{
  event.notification.close();
  let cible=new URL('messages.html',self.registration.scope).href;
  try{
    const u=new URL((event.notification.data&&event.notification.data.lien)||'messages.html',self.registration.scope);
    if(u.origin===self.location.origin)cible=u.href;
  }catch(e){}
  event.waitUntil((async()=>{
    const fenetres=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const f of fenetres){if(f.url===cible&&'focus' in f)return f.focus();}
    for(const f of fenetres){
      if('focus' in f&&'navigate' in f){try{await f.focus();return await f.navigate(cible);}catch(e){}}
    }
    return self.clients.openWindow(cible);
  })());
});

async function reseauPuisCacheLocal(req){
  const cache=await caches.open(CACHE_COQUILLE);
  try{const r=await fetch(req);if(r&&r.ok)cache.put(req,r.clone());return r;}
  // `caches.match` cherche dans TOUS les caches, y compris celui d'une version
  // précédente resté en place faute d'installation complète.
  catch(e){const c=(await cache.match(req))||(await caches.match(req));if(c)return c;throw e;}
}
async function cachePuisReseauLocal(req){
  const cache=await caches.open(CACHE_COQUILLE);
  const c=await cache.match(req);
  if(c){
    /* On sert le cache ET on rafraîchit derrière. Sans cette relecture, un
       fichier n'était plus jamais remis à jour à l'intérieur d'une même
       version : la correction d'un script n'atteignait le téléphone qu'au
       prochain incrément de VERSION. Le `catch` est vide à dessein — un
       rafraîchissement raté ne doit rien changer à la page déjà servie. */
    fetch(req).then((r)=>{if(r&&r.ok)cache.put(req,r.clone());}).catch(()=>{});
    return c;
  }
  try{
    const r=await fetch(req);
    if(r&&r.ok)cache.put(req,r.clone());
    return r;
  }catch(e){
    /* DERNIER RECOURS AVANT LE VIDE. Un fichier absent du cache neuf et
       injoignable par le réseau existe peut-être encore dans le cache d'hier.
       Servir un `ui.js` d'hier n'est pas idéal ; renvoyer une réponse vide à
       la place d'une feuille de style ou d'un script donne une page blanche,
       et c'est bien pire. */
    const ancien=await caches.match(req);
    if(ancien)return ancien;
    throw e;
  }
}

self.addEventListener('fetch',(event)=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.protocol!=='http:'&&url.protocol!=='https:')return;

  /* SÉCURITÉ MULTI-TENANT : toute requête cross-origin est potentiellement une
     réponse de l'API Render. On la laisse au réseau et on ne la stocke jamais.
     Ainsi A ne peut pas laisser dans CacheStorage une réponse que B lirait
     ensuite hors ligne sur le même appareil. */
  if(url.origin!==self.location.origin){
    event.respondWith(fetch(req).catch(()=>new Response(JSON.stringify({
      message:'Cette donnée nécessite une connexion. Aucune copie d’une autre session n’est servie.',
      hors_ligne:true
    }),{status:503,headers:{'Content-Type':'application/json','X-Ardoise-Cache':'desactive-donnees'}})));
    return;
  }

  if(req.mode==='navigate'){
    event.respondWith(reseauPuisCacheLocal(req).catch(async()=>{
      const cache=await caches.open(CACHE_COQUILLE);
      return (await cache.match(req))||(await cache.match('connexion.html'))||new Response('Hors ligne',{status:503});
    }));
    return;
  }

  event.respondWith(cachePuisReseauLocal(req).catch(()=>new Response('',{status:503,statusText:'Hors ligne'})));
});