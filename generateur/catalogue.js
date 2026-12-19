/* =============================================================================
   ARDOISE — CATALOGUE COMMERCIAL (client du site public)
   =============================================================================

   CE QU'IL FAIT
   -------------
   Un seul objet, `Catalogue`, partagé par index.html, tarifs.html et
   services.html. Il sait trois choses et rien d'autre :

     · lire les offres et les services depuis l'API ;
     · les mettre en forme (prix, économies, plafonds) ;
     · calculer l'estimation d'une campagne de capture.

   POURQUOI LES PRIX SONT DÉJÀ DANS LE HTML
   ----------------------------------------
   Parce qu'un moteur de recherche ne lit pas ce fichier. Les tarifs sont donc
   écrits dans les pages, ET rafraîchis ici au chargement. En cas de baisse de
   prix, le visiteur voit le nouveau tarif immédiatement ; le HTML est
   régénéré ensuite par `scripts/generer-tarifs-statiques.js`, côté serveur, à
   partir de la même API. La page n'invente jamais un chiffre, et si l'API est
   injoignable elle affiche le dernier prix publié plutôt qu'un trou.

   LE CALCUL DE LA CAMPAGNE NE SE FAIT PAS ICI
   -------------------------------------------
   Le simulateur affiche un résultat immédiat pendant la frappe — sans quoi il
   paraît cassé sur une connexion lente — puis le remplace par la réponse du
   serveur. C'est le serveur qui fait foi : c'est lui qui facturera.
   ============================================================================= */

(function (global) {
  'use strict';

  var API = (global.API_BASE_URL || 'https://scolaire-saas-backend.onrender.com')
              .replace(/\/+$/, '');

  var etat = { offres: null, services: null };

  /* ------------------------------------------------------------- Formatage */

  /**
   * Un montant, tel qu'on l'écrit sur une facture.
   *
   * Espace insécable avant le symbole et séparateur de milliers à la
   * française : « 1 110 $ », jamais « 1110$ ». Sur une grille où figurent
   * 190, 570 et 1 110, l'œil doit distinguer les ordres de grandeur d'un
   * coup — c'est précisément là que le directeur compare.
   */
  function montant(valeur, devise) {
    if (valeur === null || valeur === undefined || isNaN(valeur)) return '—';
    var n = Number(valeur);
    var entier = Math.round(n) === n;
    var texte = entier
      ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F')
      : n.toFixed(2).replace('.', ',');
    return texte + '\u00A0' + (devise === 'USD' || !devise ? '$' : devise);
  }

  /** Un plafond. `null` veut dire « sans limite », pas « inconnu ». */
  function plafond(valeur) {
    if (valeur === null || valeur === undefined) return 'Sans limite';
    return String(valeur).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
  }

  /* ---------------------------------------------------------------- Réseau */

  function recuperer(chemin) {
    return fetch(API + chemin, { headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
  }

  /**
   * Charge les offres. Échoue en silence : la page garde ses prix publiés.
   *
   * Un bandeau « impossible de charger les tarifs » sur une page de vente
   * ferait fuir un visiteur pour un incident qui ne le concerne pas, alors
   * que les prix affichés sont exacts dans l'immense majorité des cas.
   */
  function chargerOffres() {
    if (etat.offres) return Promise.resolve(etat.offres);
    // Les offres des écoles, puis celles des centres de formation (cartes
    // « Formation » de /tarifs/). Le vocabulaire reste celui des écoles : le
    // comparatif des écoles ne doit pas se remplir de lignes de centres.
    return Promise.all([
      recuperer('/catalogue/offres'),
      recuperer('/catalogue/offres?type=centre_formation').catch(function () { return null; })
    ]).then(function (r) {
      var d = r[0];
      var vus = {};
      (d.offres || []).forEach(function (o) { vus[o.code] = true; });
      if (r[1] && r[1].type === 'centre_formation') (r[1].offres || []).forEach(function (o) { if (!vus[o.code]) d.offres.push(o); });
      etat.offres = d; return d;
    }).catch(function () { return null; });
  }

  function chargerServices() {
    if (etat.services) return Promise.resolve(etat.services);
    return recuperer('/catalogue/services')
      .then(function (d) { etat.services = d; return d; })
      .catch(function () { return null; });
  }

  /* -------------------------------------------------- Sélecteur de période */

  /**
   * Branche le sélecteur Mensuel / Semestriel / Annuel sur les cartes.
   *
   * Chaque carte porte ses trois prix en attributs `data-` écrits dans le
   * HTML : basculer de période ne demande donc aucun appel réseau, et
   * fonctionne même si l'API n'a pas répondu. Le rafraîchissement par l'API,
   * quand il arrive, réécrit ces mêmes attributs.
   */
  function brancherSelecteurPeriode(racine) {
    racine = racine || document;
    var boutons = racine.querySelectorAll('[data-periode]');
    var note = racine.querySelector('[data-note-periode]');

    /*
     * Pas de sélecteur sur toutes les pages.
     * ---------------------------------------------------------------------
     * Depuis le passage à un site multi-pages, la page d'accueil affiche
     * quatre cartes d'offres SANS le sélecteur Mensuel / Semestriel / Annuel :
     * elle donne un aperçu, le choix de périodicité se fait sur /tarifs/.
     *
     * Renvoyer ici, comme le faisait la version précédente, laissait ces
     * cartes hors du rafraîchissement : `rafraichirTarifs` réécrivait bien
     * leurs attributs `data-` depuis l'API, mais personne ne les repeignait,
     * et un changement de prix restait invisible sur la page la plus vue du
     * site. On continue donc, en neutralisant simplement ce qui suppose un
     * sélecteur.
     */

    /* Comment nommer la période sous le prix principal. */
    var SUFFIXE = { mensuel: '/ mois', semestriel: '/ semestre', annuel: '/ an' };

    function appliquer(periode) {
      boutons.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.periode === periode));
      });

      racine.querySelectorAll('[data-offre]').forEach(function (carte) {
        var total = carte.dataset['prix' + majuscule(periode)];
        var parMois = carte.dataset['mois' + majuscule(periode)];
        var eco = carte.dataset['eco' + majuscule(periode)];
        var pct = carte.dataset['pct' + majuscule(periode)];
        var devise = carte.dataset.devise || 'USD';

        var elPrix = carte.querySelector('[data-prix]');
        var elParMois = carte.querySelector('[data-par-mois]');
        var elFact = carte.querySelector('[data-facturation]');
        var elEco = carte.querySelector('[data-economie]');

        /* LE PRIX PRINCIPAL EST LE MONTANT RÉELLEMENT PAYÉ.
           -----------------------------------------------------------------
           La version précédente affichait toujours l'équivalent MENSUEL
           (`parMois || total`), quelle que soit la période choisie. Un
           visiteur qui sélectionnait « Annuel » lisait donc « 25 $ » en gros
           et découvrait 300 $ au paiement.

           Ce n'était pas seulement trompeur : c'était illisible. Le prix le
           plus visible de la page n'était un montant facturable dans aucune
           des trois périodicités sauf la mensuelle.

           Désormais le grand chiffre est le total de la période, suivi de
           « / an » ou « / semestre », et l'équivalent mensuel passe en
           mention secondaire — utile pour comparer, jamais confondu avec ce
           qu'on va payer. */
        if (elPrix) {
          elPrix.innerHTML = '<span class="devise">' + (devise === 'USD' ? '$' : devise)
            + '</span>' + Number(total).toLocaleString('fr-FR')
            + '<span class="periode-prix">' + SUFFIXE[periode] + '</span>';
        }

        if (elParMois) {
          if (periode === 'mensuel') {
            // Répéter « par mois » sous « 30 $ / mois » n'apprend rien.
            elParMois.textContent = 'Sans engagement.';
          } else {
            elParMois.textContent = 'soit ' + montant(parMois, devise) + ' par mois';
          }
        }

        if (elFact) {
          elFact.textContent = periode === 'mensuel'
            ? 'Facturé ' + montant(total, devise) + ' chaque mois.'
            : 'Facturé ' + montant(total, devise) + ' en une fois, '
              + (periode === 'semestriel' ? 'tous les six mois.' : 'une fois par an.');
        }

        if (elEco) {
          if (Number(eco) > 0) {
            elEco.hidden = false;
            elEco.textContent = 'Vous économisez ' + montant(eco, devise)
              + ' (' + pct + '\u00A0%)';
          } else {
            elEco.hidden = true;
          }
        }
      });

      if (note) {
        note.textContent = periode === 'mensuel'
          ? 'Sans engagement : vous pouvez arrêter, changer d\u2019offre ou passer au semestriel à tout moment.'
          : periode === 'semestriel'
            ? 'Réglé en une fois pour six mois. Le montant économisé est calculé par rapport au tarif mensuel.'
            : 'Réglé en une fois pour douze mois. Le montant économisé est calculé par rapport au tarif mensuel.';
      }

      // Seule une page qui PROPOSE le choix a le droit de le mémoriser.
      if (boutons.length) {
        try { global.localStorage.setItem('ardoise.periode', periode); } catch (e) { /* mode privé */ }
      }
    }

    boutons.forEach(function (b) {
      b.addEventListener('click', function () { appliquer(b.dataset.periode); });
    });

    /* ANNUEL PAR DÉFAUT.
       -------------------------------------------------------------------
       C'est la périodicité la plus avantageuse pour l'école — deux mois
       offerts — et celle qui donne à Ardoise un engagement lisible. Ouvrir
       sur « Mensuel » montrait d'abord le tarif le plus cher à l'année, ce
       qui n'arrange personne.

       Un choix déjà fait par le visiteur reste prioritaire : `localStorage`
       l'emporte, et c'est le bon ordre — la valeur par défaut ne doit
       s'appliquer qu'à ceux qui n'ont rien décidé. */
    var memorisee = null;
    try { memorisee = global.localStorage.getItem('ardoise.periode'); } catch (e) { /* */ }
    var valides = ['mensuel', 'semestriel', 'annuel'];
    appliquer(valides.indexOf(memorisee) !== -1 ? memorisee : 'annuel');

    return appliquer;
  }

  function majuscule(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ------------------------------------------------- Offres dépubliées */

  /**
   * Retire de la page ce que le Super Admin a dépublié.
   *
   * POURQUOI CE N'EST PAS OPTIONNEL
   * -------------------------------
   * Les cartes d'offres sont écrites dans le HTML (voir l'en-tête de ce
   * fichier). `rafraichirTarifs` en réécrivait les prix et ne faisait rien
   * d'autre : une offre désactivée ou retirée du site disparaissait bien de
   * l'API — donc de `/catalogue/offres` — mais sa carte restait affichée, avec
   * son dernier prix connu et son bouton « Demander cette offre ». Depuis
   * l'espace Super Admin, la bascule « Visible publiquement » paraissait donc
   * sans effet : elle en avait un, personne ne pouvait le voir.
   *
   * Trois endroits à traiter, parce que ce sont les trois où une offre
   * apparaît nommément : les cartes de /tarifs/ et de l'accueil, les colonnes
   * du tableau comparatif, et la liste déroulante du formulaire de contact.
   *
   * PRUDENCE VOLONTAIRE : on ne retire quelque chose que si l'API a répondu ET
   * a renvoyé au moins une offre. Une API injoignable, ou momentanément vide,
   * ne doit pas vider la page des tarifs — c'est la seule panne qui coûterait
   * plus cher que le bug qu'on corrige ici.
   */
  function appliquerDepublications(racine, offres) {
    if (!offres || !offres.length) return;

    var publies = {};
    offres.forEach(function (o) { if (o.code) publies[o.code] = true; });

    var doc = racine || document;
    masquerCartes(doc, publies);
    masquerColonnesComparatif(doc, publies);
    nettoyerListeDeroulante(doc, publies);
  }

  /** Les cartes d'offre, sur /tarifs/ comme sur l'accueil. */
  function masquerCartes(doc, publies) {
    var grilles = [];

    doc.querySelectorAll('[data-offre]').forEach(function (carte) {
      var retiree = !publies[carte.dataset.offre];
      // `hidden` seul ne suffit pas : la règle `.offre { display: … }` de la
      // feuille de style l'emporte sur le style par défaut du navigateur.
      carte.hidden = retiree;
      carte.style.display = retiree ? 'none' : '';
      if (retiree) carte.setAttribute('data-depubliee', 'oui');
      else carte.removeAttribute('data-depubliee');

      if (carte.parentNode && grilles.indexOf(carte.parentNode) === -1) grilles.push(carte.parentNode);
    });

    /* La grille est figée à quatre colonnes. Masquer une carte sans le dire à
       la feuille de style laisserait les trois autres serrées à gauche, avec
       un vide à droite exactement là où l'offre retirée se trouvait — ce qui
       se lit comme une page cassée plutôt que comme une offre en moins. */
    grilles.forEach(function (grille) {
      var visibles = 0;
      for (var i = 0; i < grille.children.length; i++) {
        var enfant = grille.children[i];
        if (enfant.hasAttribute('data-offre') && !enfant.hidden) visibles++;
      }
      grille.setAttribute('data-visibles', String(visibles));
    });
  }

  /**
   * Les colonnes du tableau comparatif.
   *
   * Le code de chaque offre se lit dans l'en-tête, qui pointe déjà vers
   * `/tarifs/#<code>`. Aucun attribut à ajouter au HTML : la page dit déjà
   * quelle colonne parle de quelle offre.
   *
   * Les lignes de groupe portent un `colspan` qui couvre tout le tableau ; il
   * faut le réduire d'autant, sinon le titre de groupe déborde d'une cellule
   * et décale visuellement toute la section.
   */
  function masquerColonnesComparatif(doc, publies) {
    doc.querySelectorAll('table.comparatif').forEach(function (table) {
      var entetes = table.querySelectorAll('thead th');
      var aRetirer = [];

      for (var i = 0; i < entetes.length; i++) {
        var lien = entetes[i].querySelector('a[href*="/tarifs/#"]');
        if (!lien) continue;
        var code = lien.getAttribute('href').split('#')[1];
        if (code && !publies[code]) aRetirer.push(i);
      }
      if (!aRetirer.length) return;

      table.querySelectorAll('tr').forEach(function (ligne) {
        var cellules = ligne.children;
        var groupe = cellules.length === 1 && cellules[0].hasAttribute('colspan');

        if (groupe) {
          /* Le colspan d'origine est mémorisé au premier passage : le déduire
             de la valeur courante ferait rétrécir la ligne un peu plus à
             chaque appel, et un second rafraîchissement suffirait à décaler
             tout le tableau. */
          if (!cellules[0].hasAttribute('data-colspan-origine')) {
            cellules[0].setAttribute('data-colspan-origine', cellules[0].getAttribute('colspan') || '1');
          }
          var origine = Number(cellules[0].getAttribute('data-colspan-origine'));
          cellules[0].setAttribute('colspan', String(Math.max(1, origine - aRetirer.length)));
          return;
        }
        aRetirer.forEach(function (index) {
          if (cellules[index]) {
            cellules[index].hidden = true;
            cellules[index].style.display = 'none';
          }
        });
      });
    });
  }

  /** La liste « Offre envisagée » du formulaire de contact. */
  function nettoyerListeDeroulante(doc, publies) {
    var select = doc.querySelector('#offre_envisagee');
    if (!select) return;

    [].slice.call(select.options).forEach(function (option) {
      if (!option.value || publies[option.value]) return;
      if (option.selected) select.value = '';
      option.parentNode.removeChild(option);
    });
  }

  /**
   * Réécrit les attributs de prix des cartes à partir de l'API, puis
   * réapplique la période affichée. Rien ne bouge si l'API n'a pas répondu.
   *
   * Retire aussi les offres dépubliées : un prix juste sur une offre qui n'est
   * plus vendue reste une offre qui n'est plus vendue.
   */
  function rafraichirTarifs(racine, reappliquer) {
    return chargerOffres().then(function (donnees) {
      if (!donnees || !donnees.offres) return;
      appliquerDepublications(racine, donnees.offres);
      (racine || document).querySelectorAll('[data-offre]').forEach(function (carte) {
        var offre = donnees.offres.find(function (o) { return o.code === carte.dataset.offre; });
        if (!offre) return;
        carte.dataset.devise = offre.devise;
        ['mensuel', 'semestriel', 'annuel'].forEach(function (p) {
          var t = offre.tarifs[p];
          if (!t) return;
          carte.dataset['prix' + majuscule(p)] = t.total;
          carte.dataset['mois' + majuscule(p)] = t.par_mois;
          carte.dataset['eco' + majuscule(p)] = t.economie;
          carte.dataset['pct' + majuscule(p)] = t.economie_pourcentage;
        });
      });
      if (typeof reappliquer === 'function') {
        var actif = (racine || document).querySelector('[data-periode][aria-pressed="true"]');
        reappliquer(actif ? actif.dataset.periode : 'annuel');
      }
    });
  }

  /* ------------------------------------------------------------ Simulateur */

  /**
   * Simulateur de campagne de capture.
   *
   * Il porte son propre tarif de repli en `data-prix-unitaire`, écrit dans le
   * HTML depuis la base : le curseur répond instantanément même hors ligne.
   * Le serveur est ensuite interrogé, en le laissant décider — c'est lui qui
   * connaît le minimum facturable et les éventuelles règles à venir.
   */
  function brancherSimulateur(racine) {
    var bloc = (racine || document).querySelector('[data-simulateur-capture]');
    if (!bloc) return;

    var nombre = bloc.querySelector('[data-nb-eleves]');
    var curseur = bloc.querySelector('[data-curseur-eleves]');
    var sortie = bloc.querySelector('[data-montant-capture]');
    var detail = bloc.querySelector('[data-detail-capture]');
    var prixUnitaire = Number(bloc.dataset.prixUnitaire || 0.5);
    var devise = bloc.dataset.devise || 'USD';
    var minutier = null;

    function afficher(valeur) {
      var n = Math.max(0, Math.floor(Number(valeur) || 0));
      if (nombre && document.activeElement !== nombre) nombre.value = n;
      if (curseur && document.activeElement !== curseur) curseur.value = Math.min(n, Number(curseur.max));

      sortie.textContent = montant(n * prixUnitaire, devise);
      detail.textContent = n === 0
        ? 'Indiquez le nombre d\u2019élèves à saisir.'
        : plafond(n) + ' élèves × ' + montant(prixUnitaire, devise) + ' par élève';

      clearTimeout(minutier);
      if (n <= 0) return;
      minutier = setTimeout(function () { confirmerAupresDuServeur(n); }, 450);
    }

    function confirmerAupresDuServeur(n) {
      recuperer('/catalogue/estimation?service=campagne_capture&quantite=' + n)
        .then(function (r) {
          sortie.textContent = montant(r.montant_total, r.devise);
          var texte = plafond(r.quantite) + ' élèves × ' + montant(r.prix_unitaire, r.devise)
                    + ' par élève';
          if (r.minimum_applique) {
            texte += ' — minimum facturé : ' + plafond(r.minimum_applique) + ' élèves';
          }
          detail.textContent = texte;
        })
        .catch(function () { /* l'estimation locale reste affichée */ });
    }

    if (nombre)  nombre.addEventListener('input', function () { afficher(nombre.value); });
    if (curseur) curseur.addEventListener('input', function () { afficher(curseur.value); });
    afficher(nombre ? nombre.value : 300);
  }

  /* ------------------------------------- Accord sur la confidentialité

     Inscription, essai, demande d'accompagnement et « Écrivez-nous » portent
     une case « J'accepte la politique de confidentialité ». L'attribut
     `required` ne joue pas : ces formulaires sont en `novalidate` pour parler
     avec nos propres mots. La vérification est donc faite ici, avant tout
     envoi — et refaite par le serveur, qui refuse une demande sans accord.

     La version est celle de la politique affichée (« Dernière mise à jour ») :
     à changer en même temps que confidentialite.html. */

  var VERSION_CONFIDENTIALITE = '2026-10';
  var MESSAGE_ACCORD = 'Cochez la case d\u2019accord sur la politique de confidentialité pour continuer.';

  function accordConfidentialite(form, donnees) {
    var c = form.querySelector('input[name="consentement"]');
    if (!c) return true;
    if (!c.checked) { c.focus(); return false; }
    donnees.consentement = true;
    donnees.version_confidentialite = VERSION_CONFIDENTIALITE;
    return true;
  }

  /* ------------------------------------------------- Formulaire de contact */

  function brancherFormulaireContact(racine) {
    var form = (racine || document).querySelector('[data-formulaire-accompagnement]');
    if (!form) return;
    var retour = form.querySelector('[data-retour]');
    var bouton = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var donnees = Object.fromEntries(new FormData(form).entries());
      donnees.services_souhaites = Array.from(
        form.querySelectorAll('input[name="services_souhaites"]:checked')
      ).map(function (c) { return c.value; });
      delete donnees['services_souhaites[]'];

      if (!accordConfidentialite(form, donnees)) {
        retour.hidden = false;
        retour.className = 'message-retour erreur';
        retour.textContent = MESSAGE_ACCORD;
        return;
      }

      bouton.disabled = true;
      var texteInitial = bouton.textContent;
      bouton.textContent = 'Envoi…';
      retour.hidden = true;

      fetch(API + '/catalogue/demande-accompagnement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(donnees)
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          retour.hidden = false;
          retour.className = 'message-retour ' + (res.ok ? 'succes' : 'erreur');
          retour.textContent = res.d.message
            || (res.ok ? 'Demande envoyée.' : 'Votre demande n\u2019a pas pu être envoyée.');
          if (res.ok) form.reset();
        })
        .catch(function () {
          retour.hidden = false;
          retour.className = 'message-retour erreur';
          retour.textContent = 'Connexion impossible. Vérifiez votre réseau et réessayez.';
        })
        .finally(function () {
          bouton.disabled = false;
          bouton.textContent = texteInitial;
        });
    });
  }

  /* --------------------------------------------- Formulaire « Écrivez-nous »

     POURQUOI UN SECOND BRANCHEMENT PLUTÔT QU'UN CHAMP DE PLUS

     `brancherFormulaireContact` envoie tout ce que porte le formulaire vers
     `/catalogue/demande-accompagnement`, qui range la ligne comme un PROSPECT.
     Réutiliser cette fonction pour « Écrivez-nous » aurait déposé chaque
     parent et chaque professeur dans la file de rappel commercial, où le
     message serait resté à côté d'écoles à rappeler sous 48 heures. Deux
     intentions différentes, deux points d'entrée, une seule file filtrable
     côté Super Admin. */

  function brancherFormulaireMessage(racine) {
    var form = (racine || document).querySelector('[data-formulaire-message]');
    if (!form) return;
    var retour = form.querySelector('[data-retour]');
    var bouton = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var donnees = Object.fromEntries(new FormData(form).entries());

      /* Le serveur refuse déjà un message sans coordonnée, mais il répond
         après un aller-retour réseau — long sur une connexion d'école. On dit
         la même chose tout de suite, avec les mêmes mots. */
      if (!String(donnees.contact_email || '').trim()
          && !String(donnees.contact_telephone || '').trim()) {
        retour.hidden = false;
        retour.className = 'message-retour erreur';
        retour.textContent = 'Indiquez au moins une adresse e-mail ou un numéro '
          + 'de téléphone, sinon nous ne pourrons pas vous répondre.';
        return;
      }
      if (!accordConfidentialite(form, donnees)) {
        retour.hidden = false;
        retour.className = 'message-retour erreur';
        retour.textContent = MESSAGE_ACCORD;
        return;
      }

      bouton.disabled = true;
      var texteInitial = bouton.textContent;
      bouton.textContent = 'Envoi…';
      retour.hidden = true;

      fetch(API + '/catalogue/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(donnees)
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          retour.hidden = false;
          retour.className = 'message-retour ' + (res.ok ? 'succes' : 'erreur');
          retour.textContent = res.d.message
            || (res.ok ? 'Message envoyé.' : 'Votre message n\u2019a pas pu être envoyé.');
          if (res.ok) form.reset();
        })
        .catch(function () {
          retour.hidden = false;
          retour.className = 'message-retour erreur';
          retour.textContent = 'Connexion impossible. Vous pouvez aussi nous écrire '
            + 'sur WhatsApp au 0855 035 693.';
        })
        .finally(function () {
          bouton.disabled = false;
          bouton.textContent = texteInitial;
        });
    });
  }

  /* ---------------------------------------------------- Essai gratuit */

  /**
   * La page /essai/ : réglages affichés, puis création de l'espace.
   *
   * NI LA DURÉE NI L'OFFRE NE SONT ÉCRITES DANS LA PAGE.
   * ---------------------------------------------------------------------
   * Le HTML porte « 7 jours » et « Prime » comme valeurs publiées, et cette
   * fonction les remplace par ce que dit le serveur. Passer l'essai à 14
   * jours ou à Pilote depuis le Super Admin change donc la page publique
   * sans toucher au dépôt — c'est la même règle de source de vérité unique
   * que pour les prix.
   *
   * Si l'API ne répond pas, la page garde ses valeurs publiées plutôt que
   * d'afficher un trou : elles sont exactes dans l'immense majorité des cas.
   */
  /* -----------------------------------------------------------------------
     L'ÉCRAN DE VÉRIFICATION — ouvert depuis le lien de l'e-mail.
     Rien d'autre à l'écran : pas de présentation à faire défiler, pas de
     formulaire. On confirme l'adresse, on montre les identifiants et le
     bouton « Me connecter », en haut de la page, du premier coup d'œil.
     ----------------------------------------------------------------------- */
  function ecranVerification(zone, jeton) {
    var doc = global.document;
    var racine = doc.documentElement;
    racine.classList.add('ard-mode-verification');
    if (!doc.getElementById('ard-style-verification')) {
      var st = doc.createElement('style');
      st.id = 'ard-style-verification';
      st.textContent =
        'html.ard-mode-verification main > *:not(.ard-verif-zone){display:none!important}' +
        'html.ard-mode-verification main{min-height:70vh}' +
        '.ard-verif-zone{padding:clamp(24px,6vh,64px) 16px 48px}' +
        '.ard-verif{max-width:520px;margin:0 auto;background:var(--surface,#fff);border:1px solid var(--bordure,#e4dfcf);border-radius:20px;padding:clamp(22px,5vw,36px);box-shadow:0 18px 48px rgba(31,43,36,.10);text-align:center}' +
        '.ard-verif h1{font-size:clamp(1.5rem,5vw,2rem);margin:10px 0 8px}' +
        '.ard-verif p{color:var(--texte-att,#6b7269);margin:0 0 14px}' +
        '.ard-verif .ard-verif-icone{width:64px;height:64px;border-radius:50%;margin:0 auto;display:grid;place-items:center;font-size:30px;background:#eef6ef}' +
        '.ard-verif.erreur .ard-verif-icone{background:#fbeeec}' +
        '.ard-verif-ident{text-align:left;background:var(--craie,#f6f2e7);border-radius:14px;padding:14px 16px;margin:16px 0;font-size:.95rem;line-height:1.7}' +
        '.ard-verif-ident div{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}' +
        '.ard-verif-ident span{color:var(--texte-att,#6b7269)}' +
        '.ard-verif-ident strong{word-break:break-all}' +
        '.ard-verif .bouton{display:block;width:100%;margin-top:6px;font-size:1.05rem;padding:14px 18px}' +
        '.ard-verif-roue{width:38px;height:38px;margin:8px auto;border:3px solid #e4dfcf;border-top-color:#c98a3e;border-radius:50%;animation:ard-verif-tourne .8s linear infinite}' +
        '@keyframes ard-verif-tourne{to{transform:rotate(360deg)}}';
      doc.head.appendChild(st);
    }
    var main = doc.querySelector('main') || doc.body;
    var section = doc.createElement('section');
    section.className = 'ard-verif-zone';
    main.insertBefore(section, main.firstChild);
    zone.hidden = true;
    global.scrollTo(0, 0);
    section.innerHTML = '<div class="ard-verif"><div class="ard-verif-roue" aria-hidden="true"></div><h1>Activation de votre espace…</h1><p>Nous confirmons votre adresse e-mail.</p></div>';
    var carte = section.firstChild;

    // Un lien refusé propose les deux issues : refaire la demande (nouveau
    // lien) ou se connecter si l'espace existe déjà.
    function echec(texte, action) {
      carte.className = 'ard-verif erreur';
      carte.innerHTML = '<div class="ard-verif-icone" aria-hidden="true">!</div><h1>Validation impossible</h1>';
      var p = doc.createElement('p'); p.textContent = texte; carte.appendChild(p);
      if (action) { var pa = doc.createElement('p'); pa.textContent = action; carte.appendChild(pa); }
      var refaire = doc.createElement('a'); refaire.className = 'bouton ocre'; refaire.href = '/essai/'; refaire.textContent = "Refaire ma demande d'essai";
      carte.appendChild(refaire);
      var a = doc.createElement('a'); a.className = 'bouton secondaire'; a.href = '/connexion.html'; a.textContent = 'Aller à la page de connexion';
      carte.appendChild(a);
    }

    fetch(API + '/demonstration/verifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton: jeton })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        var d = res.d || {};
        if (!res.ok) { echec(d.message || "La validation n'a pas pu être terminée.", d.action); return; }
        var dejaPret = d.code === 'espace_deja_pret';
        if (d.code !== 'demonstration_activee' && !dejaPret) {
          carte.innerHTML = '<div class="ard-verif-icone" aria-hidden="true">✓</div><h1>Adresse confirmée</h1>';
          var p0 = doc.createElement('p'); p0.textContent = d.message || 'Adresse confirmée.'; carte.appendChild(p0);
          return;
        }
        var email = (d.connexion || {}).email || '';
        var lien = '/connexion.html?nouveau=1&email=' + encodeURIComponent(email)
          + (d.code_ecole ? '&code=' + encodeURIComponent(d.code_ecole) : '');
        carte.innerHTML = '<div class="ard-verif-icone" aria-hidden="true">🎉</div><h1>'
          + (dejaPret ? 'Votre espace est déjà prêt' : 'Votre espace est prêt') + '</h1>';
        var p1 = doc.createElement('p');
        p1.textContent = d.message || 'Votre essai Ardoise est actif.';
        carte.appendChild(p1);
        var ident = doc.createElement('div');
        ident.className = 'ard-verif-ident';
        [['Identifiant', email], [d.code_ecole ? 'Code' : '', d.code_ecole], ['Mot de passe', 'celui que vous avez choisi']].forEach(function (l) {
          if (!l[0] || !l[1]) return;
          var ligne = doc.createElement('div');
          var a = doc.createElement('span'); a.textContent = l[0];
          var b = doc.createElement('strong'); b.textContent = l[1];
          ligne.appendChild(a); ligne.appendChild(b); ident.appendChild(ligne);
        });
        carte.appendChild(ident);
        var bouton = doc.createElement('a');
        bouton.className = 'bouton ocre';
        bouton.href = lien;
        bouton.textContent = 'Me connecter maintenant';
        carte.appendChild(bouton);
        var note = doc.createElement('p');
        note.style.cssText = 'margin-top:14px;font-size:.88rem';
        note.textContent = 'Ces informations vous ont aussi été envoyées par e-mail.';
        carte.appendChild(note);
        try { bouton.focus({ preventScroll: true }); } catch (e) { /* ancien navigateur */ }
      })
      .catch(function () { echec('Connexion impossible. Ouvrez de nouveau le lien reçu par e-mail.'); })
      .finally(function () {
        try {
          var url = new URL(global.location.href);
          url.searchParams.delete('verification');
          global.history.replaceState({}, '', url.pathname + url.search + url.hash);
        } catch (_) { /* navigateur ancien : sans conséquence */ }
      });
  }

  function brancherEssai(racine) {
    var doc = racine || document;
    var form = doc.querySelector('[data-formulaire-demo]');
    if (!form) return;

    var retour = form.querySelector('[data-retour]');
    var bouton = form.querySelector('button[type="submit"]');
    var banniereFermee = doc.querySelector('[data-demo-fermee]');
    var retourVerification = doc.querySelector('[data-retour-verification]');

    recuperer('/demonstration/reglages')
      .then(function (r) {
        if (!r) return;
        if (r.duree_jours) {
          doc.querySelectorAll('[data-duree-demo]').forEach(function (e) {
            e.textContent = r.duree_jours;
          });
        }
        if (r.offre && r.offre.nom) {
          // « Ardoise Prime » → « Prime » : le nom de marque est déjà partout
          // sur la page, le répéter dans chaque phrase l'alourdit.
          var court = r.offre.nom.replace(/^Ardoise\s+/i, '');
          var courtCentre = r.offre_centre && r.offre_centre.nom ? r.offre_centre.nom.replace(/^Ardoise\s+/i, '') : null;
          var choixCentre = doc.querySelector('input[name="type_structure"][value="centre_formation"]');
          doc.querySelectorAll('[data-offre-demo-nom]').forEach(function (e) {
            // La page bascule entre école et centre : chaque nom est gardé sur l'élément.
            e.setAttribute('data-nom-ecole', court);
            if (courtCentre) e.setAttribute('data-nom-centre', courtCentre);
            e.textContent = choixCentre && choixCentre.checked && courtCentre ? courtCentre : court;
          });
        }
        if (r.ouverte === false) {
          if (banniereFermee) banniereFermee.hidden = false;
          form.hidden = true;
        }
      })
      .catch(function () { /* la page garde ses valeurs publiées */ });

    function afficher(classe, texte, lien) {
      retour.hidden = false;
      retour.className = 'message-retour ' + classe;
      retour.innerHTML = '';
      retour.appendChild(document.createTextNode(texte));
      if (lien) {
        retour.appendChild(document.createTextNode(' '));
        var a = document.createElement('a');
        a.href = lien.href;
        a.textContent = lien.texte;
        retour.appendChild(a);
      }
      // Le message peut être hors écran sur mobile, sous le bouton : sans ce
      // défilement, un refus passe pour un bouton qui ne fait rien.
      retour.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    var jetonVerification = new URLSearchParams(global.location.search).get('verification');
    if (jetonVerification) {
      form.hidden = true;
      if (retourVerification) ecranVerification(retourVerification, jetonVerification);
      return;
    }

    brancherCodeReferencement(form);

    form.addEventListener('submit', function (e) {
      e.preventDefault();

      var donnees = Object.fromEntries(new FormData(form).entries());
      if (!String(donnees.code_referencement || '').trim()) delete donnees.code_referencement;
      if (!accordConfidentialite(form, donnees)) {
        afficher('erreur', MESSAGE_ACCORD, { href: '/confidentialite.html', texte: 'Lire la politique' });
        return;
      }

      bouton.disabled = true;
      var texteInitial = bouton.textContent;
      bouton.textContent = 'Envoi du lien de validation…';
      retour.hidden = true;

      fetch(API + '/demonstration/demander', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(donnees)
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (res.ok) {
            afficher('succes', res.d.message);
            form.reset();
            return;
          }

          // Un compte ou un établissement déjà connu n'est pas une erreur :
          // c'est quelqu'un qui devrait se connecter. On le lui dit, et on
          // lui donne le lien plutôt que de le laisser recommencer.
          var lien = null;
          if (res.d.code === 'compte_existant') {
            lien = { href: '/connexion.html', texte: 'Se connecter' };
          } else if (res.d.code === 'ecole_existante' || res.d.code === 'demo_fermee') {
            lien = { href: '/contact/', texte: 'Nous contacter' };
          }
          afficher('erreur',
            (res.d.message || "Votre espace n'a pas pu être créé.")
            + (res.d.action ? ' ' + res.d.action : ''), lien);
        })
        .catch(function () {
          afficher('erreur',
            'Connexion impossible. Vérifiez votre réseau et réessayez.');
        })
        .finally(function () {
          bouton.disabled = false;
          bouton.textContent = texteInitial;
        });
    });
  }

  /* ------------------------------------------- Code d'apporteur d'affaires

     Le lien partagé par un apporteur est `/essai/?ref=CODE`. Le code est
     recopié dans le champ et gardé 30 jours sur l'appareil : l'école qui
     découvre Ardoise par ce lien et revient s'inscrire une semaine plus tard
     ne perd pas la trace de la personne qui la lui a présentée.

     Ce code ne décide de rien : le serveur le vérifie, et l'attribution de
     l'école à l'apporteur reste soumise à la validation de l'équipe Ardoise. */

  var CLE_REF = 'ardoise.ref';

  function brancherCodeReferencement(form) {
    var champ = form.querySelector('[name="code_referencement"]');
    if (!champ) return;
    var retour = form.querySelector('[data-code-retour]');
    var texteAide = retour ? retour.textContent : '';

    var depuisLien = new URLSearchParams(global.location.search).get('ref');
    if (depuisLien) compterVisite(depuisLien);
    try {
      if (depuisLien) {
        localStorage.setItem(CLE_REF, JSON.stringify({ code: depuisLien, le: Date.now() }));
      } else {
        var memo = JSON.parse(localStorage.getItem(CLE_REF) || 'null');
        if (memo && Date.now() - memo.le < 30 * 24 * 3600 * 1000) depuisLien = memo.code;
      }
    } catch (e) { /* stockage indisponible : le lien suffit */ }
    if (depuisLien && !champ.value) champ.value = String(depuisLien).toUpperCase().slice(0, 32);

    var minuteur = null;
    function verifier() {
      var code = champ.value.trim().toUpperCase();
      if (!retour) return;
      if (!code) { retour.textContent = texteAide; return; }
      if (!/^[A-Z0-9-]{4,32}$/.test(code)) { retour.textContent = 'Ce code ne semble pas valide.'; return; }
      recuperer('/apporteurs/codes/' + encodeURIComponent(code)).then(function (r) {
        if (!r) return;
        retour.textContent = r.valide
          ? 'Code reconnu' + (r.partenariat ? ' — ' + r.partenariat : '') + '.'
          : "Code non reconnu : vérifiez-le auprès de la personne qui vous l'a donné, ou laissez le champ vide.";
      }).catch(function () { retour.textContent = texteAide; });
    }
    champ.addEventListener('input', function () { clearTimeout(minuteur); minuteur = setTimeout(verifier, 500); });
    if (champ.value) verifier();
  }

  /* Une visite par onglet : le partenaire voit combien de personnes ont ouvert
     son lien. Le serveur ne garde qu'une empreinte par visiteur et par jour,
     jamais l'adresse IP. Silencieux en cas d'échec. */
  function compterVisite(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(c)) return;
    try {
      if (sessionStorage.getItem('ardoise.ref.visite') === c) return;
      sessionStorage.setItem('ardoise.ref.visite', c);
    } catch (e) { /* stockage indisponible : on compte quand même */ }
    try {
      fetch(API + '/apporteurs/codes/' + encodeURIComponent(c) + '/visite', { method: 'POST', keepalive: true })
        .catch(function () {});
    } catch (e) { /* navigateur ancien : sans conséquence */ }
  }

  /* ---------------------------------- Inscription « Devenir apporteur »

     Un branchement à part, comme « Écrivez-nous » : l'inscription crée un
     espace partenaire qui ne s'ouvre qu'une fois l'adresse confirmée par le
     lien reçu par e-mail. Aucun droit financier : une commission exige
     toujours une attribution validée par l'équipe. */

  function brancherFormulaireApporteur(racine) {
    var form = (racine || document).querySelector('[data-formulaire-apporteur]');
    if (!form) return;
    var retour = form.querySelector('[data-retour]');
    var bouton = form.querySelector('button[type="submit"]');

    function dire(classe, texte) {
      retour.hidden = false;
      retour.className = 'message-retour ' + classe;
      retour.textContent = texte;
      retour.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var donnees = Object.fromEntries(new FormData(form).entries());
      donnees.profils_souhaites = Array.from(
        form.querySelectorAll('input[name="profils_souhaites"]:checked')
      ).map(function (c) { return c.value; });
      donnees.consentement = !!form.querySelector('input[name="consentement"]:checked');

      if (String(donnees.mot_de_passe || '').length < 8) {
        dire('erreur', 'Choisissez un mot de passe de 8 caractères au moins.');
        return;
      }
      if (!donnees.consentement) {
        dire('erreur', 'Cochez la case d\u2019accord pour créer votre espace.');
        return;
      }

      bouton.disabled = true;
      var texteInitial = bouton.textContent;
      bouton.textContent = 'Création de votre espace…';
      retour.hidden = true;

      fetch(API + '/apporteurs/inscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(donnees)
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          dire(res.ok ? 'succes' : 'erreur', res.d.message
            || (res.ok ? 'Vérifiez votre boîte de réception pour confirmer votre adresse.'
              : 'Votre espace n\u2019a pas pu être créé.'));
          if (res.ok) form.reset();
          // Un espace existe déjà avec cette adresse : on mène à la connexion.
          if (!res.ok && res.d.code === 'COMPTE_EXISTANT') {
            var lien = document.createElement('a');
            lien.href = '/espace-apporteur.html';
            lien.className = 'lien-fleche';
            lien.textContent = 'Se connecter à mon espace';
            retour.appendChild(document.createTextNode(' '));
            retour.appendChild(lien);
          }
        })
        .catch(function () {
          dire('erreur', 'Connexion impossible. Vérifiez votre réseau et réessayez.');
        })
        .finally(function () {
          bouton.disabled = false;
          bouton.textContent = texteInitial;
        });
    });
  }

  /* ------------------------------------------------------ Bascule de thème */

  function adapterIllustrations(sombre) {
    document.querySelectorAll('[data-src-clair][data-src-sombre]').forEach(function (image) {
      var source = sombre ? image.dataset.srcSombre : image.dataset.srcClair;
      if (source && image.getAttribute('src') !== source) image.setAttribute('src', source);
    });
  }

  function brancherTheme() {
    var bouton = document.querySelector('[data-bascule-theme]');
    var racine = document.documentElement;
    var memorise = null;
    try { memorise = localStorage.getItem('ardoise.theme'); } catch (e) { /* */ }
    if (memorise) racine.setAttribute('data-theme', memorise);
    if (!bouton) return;

    function etiqueter() {
      var sombre = racine.getAttribute('data-theme') === 'sombre'
        || (!racine.getAttribute('data-theme')
            && global.matchMedia('(prefers-color-scheme: dark)').matches);
      adapterIllustrations(sombre);
      bouton.textContent = sombre ? '☀' : '☾';
      bouton.setAttribute('aria-label',
        sombre ? 'Passer en mode clair' : 'Passer en mode sombre');
    }

    bouton.addEventListener('click', function () {
      var sombre = racine.getAttribute('data-theme') === 'sombre'
        || (!racine.getAttribute('data-theme')
            && global.matchMedia('(prefers-color-scheme: dark)').matches);
      var suivant = sombre ? 'clair' : 'sombre';
      racine.setAttribute('data-theme', suivant);
      try { localStorage.setItem('ardoise.theme', suivant); } catch (e) { /* */ }
      etiqueter();
    });
    etiqueter();

    var preferenceSysteme = global.matchMedia('(prefers-color-scheme: dark)');
    if (preferenceSysteme.addEventListener) {
      preferenceSysteme.addEventListener('change', function (evenement) {
        if (!racine.getAttribute('data-theme')) adapterIllustrations(evenement.matches);
      });
    }

    /* La source suit aussi tout changement de thème déclenché ailleurs que
       par ce bouton (préférence restaurée, autre commande ou futur réglage). */
    new MutationObserver(function () {
      var sombre = racine.getAttribute('data-theme') === 'sombre'
        || (!racine.getAttribute('data-theme') && preferenceSysteme.matches);
      adapterIllustrations(sombre);
    }).observe(racine, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /* ------------------------------------------------------------ Démarrage */

  function demarrer() {
    brancherTheme();
    var reappliquer = brancherSelecteurPeriode(document);
    rafraichirTarifs(document, reappliquer);
    brancherSimulateur(document);
    brancherFormulaireContact(document);
    brancherFormulaireMessage(document);
    brancherFormulaireApporteur(document);
    brancherEssai(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', demarrer);
  } else {
    demarrer();
  }

  global.Catalogue = {
    montant: montant,
    plafond: plafond,
    chargerOffres: chargerOffres,
    chargerServices: chargerServices,
    rafraichirTarifs: rafraichirTarifs
  };
})(window);
