/* Super Admin — Ardoise Révision · abonnements des comptes personnels et
 * option famille « Révision Plus » (payée par un parent pour son enfant,
 * depuis l'espace famille du site de l'école ; une commission revient à
 * l'école, voir super-admin-vues-revision-commissions.js).
 *
 * Les comptes personnels du portail reviser.html paient par dépôt Mobile Money
 * et recopient la référence du SMS. Le relais rapproche seul les paiements
 * conformes ; arrivent ici ceux qu'aucun automate ne doit trancher : SMS
 * jamais reçu, montant reçu différent du prix, référence déjà utilisée.
 *
 * Même logique que l'écran Renouvellements (super-admin-vues-renouvellements.js),
 * dont il reprend les cartes et le verdict du relais :
 *   · la liste montre ce qu'il faut pour choisir, la fiche tout ce qu'il faut
 *     pour agir ;
 *   · une actualisation ne redessine que les cartes qui ont changé ;
 *   · rien ne bouge pendant qu'une fenêtre est ouverte.
 *
 * Un verdict « danger » ne se valide qu'en cochant « Je valide malgré
 * l'alerte » avec une note motivée : le serveur l'exige et le trace.
 */
(function enregistrerQuandPret() {
  'use strict';
  if (!window.SA || typeof SA.enregistrerVue !== 'function') {
    setTimeout(enregistrerQuandPret, 30);
    return;
  }
  if (SA.vues && SA.vues.has && SA.vues.has('revision-abonnements')) return;

  var ui = SA.ui, esc = SA.esc;
  var NOTE_ALERTE_MIN = 15;

  var LIB = {
    en_attente_paiement: 'Dépôt en attente',
    a_verifier: 'À vérifier',
    active: 'Active',
    refusee: 'Refusée',
    annulee: 'Annulée'
  };
  var TON = { en_attente_paiement: 'neutre', a_verifier: 'attention', active: 'succes', refusee: 'danger', annulee: 'neutre' };

  var ONGLETS = [
    { cle: 'a_traiter', titre: 'À vérifier' },
    { cle: 'en_attente', titre: 'Dépôts attendus' },
    { cle: 'actives', titre: 'Actives' },
    { cle: 'refusees', titre: 'Refusées' },
    { cle: 'tous', titre: 'Toutes' }
  ];

  var RESEAUX = { orange_money: 'Orange Money', airtel_money: 'Airtel Money', mpesa: 'M-Pesa' };

  function montant(v, devise) { return esc(SA.fmt.montant(v, devise)); }

  function dateHeure(v) {
    if (!v) return '—';
    try { return new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (e) { return '—'; }
  }

  function jour(v) {
    if (!v) return '—';
    try { return new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return '—'; }
  }

  function nomCompte(l) {
    var nom = [l.prenom, l.nom].filter(Boolean).join(' ');
    return nom || (l.type === 'famille' ? 'Élève sans nom' : 'Compte sans nom');
  }

  var TYPES = [
    { cle: '', titre: 'Tous les abonnés' },
    { cle: 'compte', titre: 'Comptes personnels' },
    { cle: 'famille', titre: 'Familles (Révision Plus)' }
  ];

  /** Sous le nom : le téléphone d'un compte, l'école et la classe d'un élève. */
  function identite(l) {
    if (l.type === 'famille') {
      return [l.ecole_nom, l.classe_nom, l.matricule].filter(Boolean).join(' · ') || '—';
    }
    return telephone(l.telephone);
  }

  /** 243812345678 → +243 812 345 678 */
  function telephone(t) {
    var s = String(t || '');
    if (/^243\d{9}$/.test(s)) return '+243 ' + s.slice(3, 6) + ' ' + s.slice(6, 9) + ' ' + s.slice(9);
    return s || '—';
  }

  function verdictHTML(v, compact) {
    if (!v) return '';
    var icone = v.gravite === 'succes' ? '✓' : v.gravite === 'danger' ? '⚠' : v.gravite === 'attention' ? '!' : 'i';
    return '<div class="renouv-verdict ton-' + esc(v.gravite || 'info') + (compact ? ' compact' : '') + '">'
      + '<span class="renouv-verdict-icone" aria-hidden="true">' + icone + '</span>'
      + '<div><strong>' + esc(v.titre) + '</strong>'
      + (compact ? '' : '<p>' + esc(v.explication) + '</p>')
      + '</div></div>';
  }

  function empreinteLigne(l) {
    return [l.statut, l.updated_at, l.reference_transaction, l.refuse_motif, l.reception_id,
      l.reception_statut, l.verification ? l.verification.code : ''].join('|');
  }

  /* ==================================================================== FICHE */

  function ouvrirFiche(id, apresAction) {
    var m = SA.modale({
      titre: 'Abonnement Révision',
      sousTitre: 'Chargement…',
      contenu: '<div class="sa-muet">Chargement de la fiche…</div>',
      large: true,
      actions: '<button class="sa-bouton sa-bouton-secondaire" data-fermer>Fermer</button>'
    });
    m.querySelector('[data-fermer]').onclick = function () { m.fermer(); };

    SA.api('/super-admin/revision/souscriptions/' + id).then(function (r) {
      peindreFiche(m, r, apresAction);
    }).catch(function (e) {
      m.querySelector('.sa-modale-corps').innerHTML =
        '<p class="sa-erreur-modale">' + esc(e.message || 'Fiche indisponible.') + '</p>';
    });
  }

  function peindreFiche(m, r, apresAction) {
    var s = r.souscription, u = r.usage || {};
    var decidable = s.statut === 'a_verifier';
    var refusable = decidable || s.statut === 'en_attente_paiement';

    var bloc = function (titre, lignes) {
      return '<section class="sa-fiche-bloc"><h4>' + esc(titre) + '</h4><dl>'
        + lignes.filter(function (x) { return x; }).map(function (x) {
          return '<div><dt>' + esc(x[0]) + '</dt><dd>' + (x[2] ? x[1] : esc(x[1] || '—')) + '</dd></div>';
        }).join('') + '</dl></section>';
    };

    var tel = s.telephone ? '+' + s.telephone : '';
    var actionsTel = tel
      ? ' <span class="sa-fiche-actions"><a class="sa-bouton sa-bouton-petit sa-bouton-secondaire" href="tel:' + esc(tel) + '">Appeler</a>'
        + '<button class="sa-bouton sa-bouton-petit sa-bouton-secondaire" data-copier="' + esc(tel) + '">Copier</button></span>'
      : '';

    var famille = s.type === 'famille', c = r.commission;
    var corps = famille
      ? bloc('Élève (option famille)', [
        ['Nom', nomCompte(s)],
        ['École', s.ecole_nom],
        ['Classe', s.classe_nom],
        s.matricule ? ['Matricule', '<span class="sa-mono">' + esc(s.matricule) + '</span>', true] : null,
        ['30 derniers jours', (u.jours_actifs || 0) + ' jour(s) actif(s) · ' + (u.questions || 0) + ' question(s) · ' + (u.chat_plus || 0) + ' question(s) au chat Plus'],
        c ? ['Commission école', montant(c.montant, c.devise) + ' (' + esc(String(c.taux).replace('.', ',')) + ' %) · '
          + esc(c.statut === 'deduite' ? 'déduite le ' + jour(c.traite_le) : c.statut === 'annulee' ? 'annulée' : 'à déduire'), true]
          : ['Commission école', 'Calculée à l’activation de l’abonnement']
      ])
      : bloc('Compte', [
        ['Nom', nomCompte(s)],
        ['Téléphone', esc(telephone(s.telephone)) + actionsTel, true],
        ['Niveau', s.niveau],
        ['Inscrit le', u.inscrit_le ? jour(u.inscrit_le) : null],
        ['Cours importés', String(u.cours || 0) + ' · ' + (u.chapitres || 0) + ' chapitre(s) utilisé(s)']
      ]);
    corps = corps
      + bloc('Paiement', [
        ['Formule', s.libelle + ' · ' + s.duree_jours + ' jours'],
        ['Montant attendu', '<strong>' + montant(s.montant, s.devise) + '</strong>', true],
        ['Réseau', RESEAUX[s.methode_depot] || s.methode_depot],
        ['Référence', s.reference_transaction
          ? '<span class="sa-mono sa-fiche-ref">' + esc(s.reference_transaction) + '</span>'
            + (s.corrections_reference ? ' <span class="sa-muet">(corrigée ' + s.corrections_reference + ' fois)</span>' : '')
          : '<span class="sa-muet">Pas encore transmise</span>', true],
        ['Choisie le', dateHeure(s.created_at)],
        ['Statut', ui.badge(LIB[s.statut] || s.statut, TON[s.statut] || 'neutre'), true],
        ['Période', s.debut ? jour(s.debut) + ' → ' + jour(s.fin) : null],
        ['Motif de refus', s.refuse_motif],
        ['Décision', s.decide_le ? dateHeure(s.decide_le) + (s.note_interne ? ' — ' + s.note_interne : '') : null]
      ])
      + (s.reception_id
        ? bloc('SMS reçu par le relais', [
          ['Montant reçu', '<strong>' + montant(s.recu_montant, s.recu_devise) + '</strong>', true],
          ['Reçu le', dateHeure(s.reception_recu_at)],
          ['Payeur', s.reception_payeur],
          ['État', s.reception_statut]
        ])
        : '')
      + (r.historique && r.historique.length
        ? '<section class="sa-fiche-bloc"><h4>' + (famille ? 'Autres paiements pour cet élève' : 'Autres paiements de ce compte') + '</h4><ul class="sa-fiche-histo">'
          + r.historique.map(function (h) {
            return '<li>' + esc(jour(h.created_at)) + ' — ' + esc(h.libelle) + ' · ' + montant(h.montant, h.devise)
              + ' · ' + esc(LIB[h.statut] || h.statut)
              + (h.refuse_motif ? ' <span class="sa-muet">(' + esc(h.refuse_motif) + ')</span>' : '')
              + '</li>';
          }).join('') + '</ul></section>'
        : '');

    m.querySelector('.sa-modale-corps').innerHTML = '<div class="sa-fiche">'
      + verdictHTML(s.verification, false) + corps + '</div>';
    var sousTitre = m.querySelector('.sa-modale-sous-titre');
    if (sousTitre) sousTitre.textContent = nomCompte(s) + ' — ' + s.libelle;

    var zone = m.querySelector('.sa-modale-actions');
    if (zone) {
      zone.innerHTML = '<button class="sa-bouton sa-bouton-secondaire" data-fermer>Fermer</button>'
        + (refusable ? '<button class="sa-bouton sa-bouton-danger" data-refuser>Refuser</button>' : '')
        + (decidable ? '<button class="sa-bouton sa-bouton-principal" data-valider>Valider</button>' : '');
    }
    m.querySelectorAll('[data-fermer]').forEach(function (b) { b.onclick = function () { m.fermer(); }; });
    m.querySelectorAll('[data-copier]').forEach(function (b) {
      b.onclick = function () {
        var v = b.dataset.copier;
        var fini = function () { var a = b.textContent; b.textContent = 'Copié ✓'; setTimeout(function () { b.textContent = a; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(fini).catch(function () {});
      };
    });
    var v = m.querySelector('[data-valider]');
    if (v) v.onclick = function () { m.fermer(); modalDecision(s, 'valider', apresAction); };
    var x = m.querySelector('[data-refuser]');
    if (x) x.onclick = function () { m.fermer(); modalDecision(s, 'refuser', apresAction); };
  }

  /* ==================================================== VALIDER / REFUSER */

  function modalDecision(s, mode, apresAction) {
    var validation = mode === 'valider';
    var v = s.verification || null;
    var alerte = validation && v && v.gravite === 'danger';

    var contenu = validation
      ? verdictHTML(v, false)
        + '<p class="sa-texte">Validez seulement après avoir vérifié que le paiement est réellement reçu. '
        + 'L’abonnement démarre aussitôt, ou à la fin de celui en cours.</p>'
        + '<div class="sa-rappel-montant"><span>Montant attendu</span><strong>' + montant(s.montant, s.devise) + '</strong></div>'
        + (alerte
          ? '<label class="renouv-forcer"><input type="checkbox" id="rev-forcer" /> '
            + '<span>Je valide <strong>malgré l’alerte</strong> : j’ai vérifié moi-même que le paiement complet est reçu. '
            + 'Ma décision et ma note seront enregistrées au journal.</span></label>'
          : '')
        + '<label class="sa-champ"><span>Note interne' + (alerte ? ' (obligatoire, ' + NOTE_ALERTE_MIN + ' caractères au moins)' : ' (facultative)')
        + '</span><textarea id="rev-note" rows="2" maxlength="500"'
        + (alerte ? ' placeholder="Ex. Complément reçu en espèces au bureau"' : '') + '></textarea></label>'
      : '<p class="sa-texte">' + (s.type === 'famille'
        ? 'Le motif s’affiche dans l’espace famille, onglet Révision. Le parent pourra choisir une formule et payer à nouveau.'
        : 'Le motif s’affiche sur l’écran d’abonnement du compte. Il pourra choisir une formule et payer à nouveau.') + '</p>'
        + '<label class="sa-champ"><span>Motif</span><textarea id="rev-motif" rows="3" maxlength="300" '
        + 'placeholder="Ex. Aucun dépôt reçu avec cette référence"></textarea></label>';

    var m = SA.modale({
      titre: validation ? 'Activer l’abonnement' : 'Refuser le paiement',
      sousTitre: nomCompte(s) + ' — ' + s.libelle,
      contenu: contenu + '<p data-erreur class="sa-erreur-modale" hidden></p>',
      actions: '<button class="sa-bouton sa-bouton-secondaire" data-annuler>Annuler</button>'
        + '<button class="sa-bouton ' + (validation && !alerte ? 'sa-bouton-principal' : 'sa-bouton-danger') + '" data-ok>'
        + (validation ? (alerte ? 'Activer malgré l’alerte' : 'Activer l’abonnement') : 'Refuser') + '</button>'
    });

    m.querySelector('[data-annuler]').onclick = function () { m.fermer(); };
    m.querySelector('[data-ok]').onclick = async function () {
      var bouton = this, erreur = m.querySelector('[data-erreur]');
      bouton.disabled = true;
      erreur.hidden = true;
      try {
        var body = { confirmation: true }, chemin;
        if (validation) {
          body.note = m.querySelector('#rev-note').value.trim();
          if (alerte) {
            if (!m.querySelector('#rev-forcer').checked) {
              throw new Error('Ce paiement est en alerte. Cochez la case si vous avez vérifié vous-même, sinon refusez-le.');
            }
            if (body.note.length < NOTE_ALERTE_MIN) {
              throw new Error('Expliquez dans la note pourquoi vous validez malgré l’alerte (' + NOTE_ALERTE_MIN + ' caractères au moins).');
            }
            body.forcer_malgre_alerte = true;
          }
          chemin = '/super-admin/revision/souscriptions/' + s.id + '/valider';
        } else {
          body.motif = m.querySelector('#rev-motif').value.trim();
          if (body.motif.length < 3) throw new Error('Indiquez le motif du refus.');
          chemin = '/super-admin/revision/souscriptions/' + s.id + '/refuser';
        }
        var r = await SA.api(chemin, { method: 'POST', body: JSON.stringify(body) });
        m.fermer();
        SA.toast(r.message || 'Paiement mis à jour.', 'succes');
        if (typeof apresAction === 'function') apresAction();
      } catch (e) {
        erreur.hidden = false;
        erreur.textContent = e.message || 'Opération impossible.';
      } finally {
        bouton.disabled = false;
      }
    };
  }

  /* ============================================================== LA VUE */

  SA.enregistrerVue('revision-abonnements', {
    titre: 'Révision · abonnements',
    sousTitre: 'Comptes personnels du portail Révision et option famille « Révision Plus » : paiements que le relais SMS n’a pas rapprochés seul.',

    async rendu(conteneur, params) {
      clearInterval(window.__ardoiseRevisionTimer);

      var filtre = ONGLETS.some(function (o) { return o.cle === params.filtre; }) ? params.filtre : 'a_traiter';
      var recherche = params.q || '';
      var type = TYPES.some(function (t) { return t.cle && t.cle === params.type; }) ? params.type : '';
      function majParams() { SA.majParams({ filtre: filtre, q: recherche || undefined, type: type || undefined }); }
      var lignesAffichees = {};
      var coqueConstruite = false;
      var derniereMaj = null;
      var chargementEnCours = false;
      var minuteurRecherche = null;

      conteneur.innerHTML = ui.squeletteCartes(4) + ui.squelette(4, 64);

      function construireCoque() {
        conteneur.innerHTML =
          '<section class="sa-section"><div class="sa-grille-stats" id="rev-stats"></div></section>'
          + '<section class="sa-section">'
          + '<div style="margin-bottom:10px"><select id="rev-type" aria-label="Type d’abonné">' + TYPES.map(function (t) {
            return '<option value="' + t.cle + '"' + (t.cle === type ? ' selected' : '') + '>' + esc(t.titre) + '</option>';
          }).join('') + '</select></div>'
          + '<div class="sa-barre-filtres renouv-barre">'
          + '<div class="sa-onglets" role="tablist">'
          + ONGLETS.map(function (o) {
            return '<button type="button" class="sa-onglet' + (o.cle === filtre ? ' actif' : '')
              + '" data-onglet="' + o.cle + '" role="tab">' + esc(o.titre) + '</button>';
          }).join('')
          + '</div>'
          + '<input type="search" id="rev-q" placeholder="Nom, téléphone, matricule, école ou référence…" value="' + esc(recherche) + '" />'
          + '<div class="renouv-maj"><span class="sa-muet" id="rev-horloge"></span>'
          + '<button type="button" class="sa-bouton sa-bouton-secondaire sa-bouton-petit" id="rev-actualiser">Actualiser</button></div>'
          + '</div>'
          + '<div class="renouv-liste" id="rev-liste"></div>'
          + '</section>';

        conteneur.querySelectorAll('[data-onglet]').forEach(function (b) {
          b.onclick = function () {
            if (filtre === b.dataset.onglet) return;
            filtre = b.dataset.onglet;
            conteneur.querySelectorAll('[data-onglet]').forEach(function (x) {
              x.classList.toggle('actif', x.dataset.onglet === filtre);
            });
            majParams();
            lignesAffichees = {};
            charger(true);
          };
        });
        conteneur.querySelector('#rev-q').addEventListener('input', function () {
          var champ = this;
          clearTimeout(minuteurRecherche);
          minuteurRecherche = setTimeout(function () {
            recherche = champ.value.trim();
            majParams();
            lignesAffichees = {};
            charger(true);
          }, 350);
        });
        conteneur.querySelector('#rev-type').onchange = function () {
          type = this.value;
          majParams();
          lignesAffichees = {};
          charger(true);
        };
        conteneur.querySelector('#rev-actualiser').onclick = function () { charger(true, this); };
        coqueConstruite = true;
      }

      function carteHTML(l) {
        var refusable = l.statut === 'a_verifier' || l.statut === 'en_attente_paiement';
        return '<div class="renouv-carte-entete">'
          + '<div class="renouv-ecole"><strong>' + esc(nomCompte(l)) + '</strong>'
          + '<span class="' + (l.type === 'famille' ? 'sa-muet' : 'sa-mono sa-muet') + '">' + esc(identite(l)) + '</span></div>'
          + '<span>' + (l.type === 'famille' ? ui.badge('Famille', 'info') + ' ' : '')
          + ui.badge(LIB[l.statut] || l.statut, TON[l.statut] || 'neutre') + '</span>'
          + '</div>'
          + '<div class="renouv-carte-corps">'
          + '<div><small>Formule</small><span>' + esc(l.libelle) + '</span></div>'
          + '<div><small>Montant</small><span class="renouv-montant">' + montant(l.montant, l.devise) + '</span></div>'
          + '<div><small>Réseau</small><span>' + esc(RESEAUX[l.methode_depot] || l.methode_depot || '—') + '</span></div>'
          + '<div><small>Référence</small><span class="sa-mono">' + esc(l.reference_transaction || '—') + '</span></div>'
          + '<div><small>' + (l.statut === 'active' ? 'Jusqu’au' : 'Choisie') + '</small><span>'
          + (l.statut === 'active' ? jour(l.fin) : dateHeure(l.created_at)) + '</span></div>'
          + '</div>'
          + verdictHTML(l.verification, true)
          + '<div class="renouv-carte-actions">'
          + '<button class="sa-bouton sa-bouton-petit sa-bouton-secondaire" data-fiche>Ouvrir la fiche</button>'
          + (refusable ? '<button class="sa-bouton sa-bouton-petit sa-bouton-danger" data-refuser>Refuser</button>' : '')
          + (l.statut === 'a_verifier' ? '<button class="sa-bouton sa-bouton-petit sa-bouton-principal" data-valider>Valider</button>' : '')
          + '</div>';
      }

      function brancherCarte(noeud, l) {
        var apres = function () { charger(true); };
        noeud.querySelector('[data-fiche]').onclick = function () { ouvrirFiche(l.id, apres); };
        var v = noeud.querySelector('[data-valider]');
        if (v) v.onclick = function () { modalDecision(l, 'valider', apres); };
        var x = noeud.querySelector('[data-refuser]');
        if (x) x.onclick = function () { modalDecision(l, 'refuser', apres); };
      }

      function majListe(lignes) {
        var liste = conteneur.querySelector('#rev-liste');
        if (!liste) return;
        if (!lignes.length) {
          var texte = recherche ? 'Aucun paiement ne correspond à cette recherche.'
            : filtre === 'a_traiter' ? 'Rien à vérifier : le relais a rapproché tous les paiements reçus.'
              : 'Aucun paiement dans cette vue.';
          liste.innerHTML = '<div class="renouv-vide sa-muet">' + esc(texte) + '</div>';
          lignesAffichees = {};
          return;
        }
        var vide = liste.querySelector('.renouv-vide');
        if (vide) { vide.remove(); lignesAffichees = {}; }

        var vus = {};
        lignes.forEach(function (l, index) {
          vus[l.id] = true;
          var empreinte = empreinteLigne(l);
          var noeud = liste.querySelector('[data-ligne="' + l.id + '"]');
          if (noeud && lignesAffichees[l.id] === empreinte) return;
          if (!noeud) {
            noeud = document.createElement('article');
            noeud.className = 'renouv-carte';
            noeud.setAttribute('data-ligne', l.id);
            liste.insertBefore(noeud, liste.children[index] || null);
          }
          noeud.innerHTML = carteHTML(l);
          brancherCarte(noeud, l);
          lignesAffichees[l.id] = empreinte;
        });
        Array.prototype.slice.call(liste.querySelectorAll('[data-ligne]')).forEach(function (n) {
          if (!vus[n.getAttribute('data-ligne')]) {
            delete lignesAffichees[n.getAttribute('data-ligne')];
            n.remove();
          }
        });
      }

      function majStats(s) {
        var zone = conteneur.querySelector('#rev-stats');
        if (!zone) return;
        var html = ui.carteStat({ valeur: s.a_verifier || 0, etiquette: 'À vérifier', ton: Number(s.a_verifier) > 0 ? 'attention' : 'neutre' })
          + ui.carteStat({ valeur: s.abonnes || 0, etiquette: 'Abonnés en cours', ton: 'succes' })
          + ui.carteStat({ valeur: esc(SA.fmt.montant(s.encaisse_mois_usd || 0, 'USD')), etiquette: 'Encaissé ce mois', ton: 'info' })
          + ui.carteStat({ valeur: s.comptes || 0, etiquette: 'Comptes personnels',
            detail: s.comptes_mois ? '+' + esc(s.comptes_mois) + ' ce mois' : '', ton: 'neutre' })
          + ui.carteStat({ valeur: s.familles || 0, etiquette: 'Élèves en Révision Plus',
            detail: Number(s.commissions_dues_usd) ? esc(SA.fmt.montant(s.commissions_dues_usd, 'USD')) + ' de commissions à déduire' : '', ton: 'neutre' });
        if (zone.innerHTML !== html) zone.innerHTML = html;
      }

      function majHorloge() {
        var e = conteneur.querySelector('#rev-horloge');
        if (!e || !derniereMaj) return;
        var sec = Math.round((Date.now() - derniereMaj) / 1000);
        e.textContent = sec < 5 ? 'Mis à jour à l’instant'
          : sec < 60 ? 'Mis à jour il y a ' + sec + ' s'
            : 'Mis à jour il y a ' + Math.round(sec / 60) + ' min';
      }

      async function charger(visible, bouton) {
        if (chargementEnCours) return;
        chargementEnCours = true;
        var texte;
        if (bouton) { texte = bouton.textContent; bouton.disabled = true; bouton.textContent = 'Actualisation…'; }
        try {
          var r = await SA.api(SA.url('/super-admin/revision/souscriptions', { filtre: filtre, q: recherche || undefined, type: type || undefined }));
          if (!coqueConstruite) construireCoque();
          majStats(r.stats || {});
          majListe(r.souscriptions || []);
          derniereMaj = Date.now();
          majHorloge();
          if (SA.coque && typeof SA.coque.majCompteurs === 'function' && r.stats) {
            SA.coque.majCompteurs({ revision: { n: Number(r.stats.a_verifier) || 0, ton: 'attention' } });
          }
        } catch (e) {
          if (!coqueConstruite) {
            conteneur.innerHTML = '<div class="renouv-vide sa-muet">' + esc(e.message || 'Impossible de charger les abonnements Révision.') + '</div>';
          } else if (visible) {
            SA.toast(e.message || 'Impossible d’actualiser les abonnements Révision.', 'erreur');
          }
        } finally {
          chargementEnCours = false;
          if (bouton && document.body.contains(bouton)) {
            bouton.disabled = false;
            bouton.textContent = texte || 'Actualiser';
          }
        }
      }

      await charger(true);

      window.__ardoiseRevisionTimer = setInterval(function () {
        if (location.hash.indexOf('#/revision-abonnements') !== 0) {
          clearInterval(window.__ardoiseRevisionTimer);
          return;
        }
        majHorloge();
        if (document.hidden || document.querySelector('.sa-modale')) return;
        if (derniereMaj && Date.now() - derniereMaj < 30000) return;
        charger(false);
      }, 1000);
    }
  });

})();
