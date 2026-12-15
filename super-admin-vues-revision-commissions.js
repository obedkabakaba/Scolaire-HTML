/* Super Admin — Ardoise Révision · commissions des écoles (option famille).
 *
 * Quand un parent paie « Révision Plus » pour son enfant depuis l'espace
 * famille, l'école reçoit une commission : un pourcentage du paiement, réglé
 * dans configuration_plateforme (revision_commission_ecole_pct, 20 % par
 * défaut). Une ligne « due » naît à l'activation de l'abonnement.
 *
 * Ici : ce qui est dû à chaque école, et le bouton qui marque ces commissions
 * « déduites » une fois retirées de la facture de l'école. La déduction
 * elle-même se fait à la main sur la facture ; le serveur trace l'opération
 * au journal (revision.commissions_deduites).
 */
(function enregistrerQuandPret() {
  'use strict';
  if (!window.SA || typeof SA.enregistrerVue !== 'function') {
    setTimeout(enregistrerQuandPret, 30);
    return;
  }
  if (SA.vues && SA.vues.has && SA.vues.has('revision-commissions')) return;

  var ui = SA.ui, esc = SA.esc;
  var STATUTS = [
    { cle: 'due', titre: 'À déduire' },
    { cle: 'deduite', titre: 'Déduites' },
    { cle: 'annulee', titre: 'Annulées' },
    { cle: 'tous', titre: 'Toutes' }
  ];
  var LIB = { due: ['À déduire', 'attention'], deduite: ['Déduite', 'succes'], annulee: ['Annulée', 'neutre'] };

  function montant(v, devise) { return esc(SA.fmt.montant(Number(v) || 0, devise || 'USD')); }
  function jour(v) {
    if (!v) return '—';
    try { return new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return '—'; }
  }

  function modalDeduire(e, apres) {
    var m = SA.modale({
      titre: 'Marquer les commissions déduites',
      sousTitre: e.nom,
      contenu: '<p class="sa-texte">Confirmez seulement après avoir retiré ce montant de la facture de l’école. '
        + 'Toutes ses commissions « à déduire » passeront à « déduite » ; l’opération est enregistrée au journal.</p>'
        + '<div class="sa-rappel-montant"><span>Commission à déduire</span><strong>' + montant(e.commission, e.devise) + '</strong></div>'
        + '<label class="sa-champ"><span>Note (facultative)</span><textarea id="com-note" rows="2" maxlength="300" '
        + 'placeholder="Ex. Déduit de la facture de janvier"></textarea></label>'
        + '<p data-erreur class="sa-erreur-modale" hidden></p>',
      actions: '<button class="sa-bouton sa-bouton-secondaire" data-annuler>Annuler</button>'
        + '<button class="sa-bouton sa-bouton-principal" data-ok>Marquer déduites</button>'
    });
    m.querySelector('[data-annuler]').onclick = function () { m.fermer(); };
    m.querySelector('[data-ok]').onclick = async function () {
      var bouton = this, erreur = m.querySelector('[data-erreur]');
      bouton.disabled = true;
      erreur.hidden = true;
      try {
        var r = await SA.api('/super-admin/revision/commissions/ecoles/' + e.id + '/deduire', {
          method: 'POST',
          body: JSON.stringify({ confirmation: true, note: m.querySelector('#com-note').value.trim() })
        });
        m.fermer();
        SA.toast(r.message || 'Commissions marquées déduites.', 'succes');
        apres();
      } catch (err) {
        erreur.hidden = false;
        erreur.textContent = err.message || 'Opération impossible.';
      } finally {
        bouton.disabled = false;
      }
    };
  }

  SA.enregistrerVue('revision-commissions', {
    titre: 'Révision · commissions des écoles',
    sousTitre: 'Part de l’école sur les abonnements « Révision Plus » payés par les familles, à déduire de sa facture.',

    async rendu(conteneur, params) {
      var statut = STATUTS.some(function (s) { return s.cle === params.statut; }) ? params.statut : 'due';

      async function charger() {
        conteneur.innerHTML = ui.squeletteCartes(3) + ui.squelette(4, 48);
        var d;
        try {
          d = await SA.api(SA.url('/super-admin/revision/commissions', { statut: statut }));
        } catch (e) {
          conteneur.innerHTML = '<div class="renouv-vide sa-muet">' + esc(e.message || 'Impossible de charger les commissions.') + '</div>';
          return;
        }
        var ecoles = d.ecoles || [], lignes = d.lignes || [];
        var total = ecoles.reduce(function (t, e) { return t + Number(e.commission || 0); }, 0);
        var encaisse = ecoles.reduce(function (t, e) { return t + Number(e.encaisse || 0); }, 0);
        var devise = ecoles.length ? ecoles[0].devise : 'USD';

        var stats = ui.carteStat({ valeur: montant(total, devise), etiquette: statut === 'due' ? 'Commissions à déduire' : 'Commissions',
          detail: ecoles.length + ' école(s)', ton: statut === 'due' && total > 0 ? 'attention' : 'neutre' })
          + ui.carteStat({ valeur: montant(encaisse, devise), etiquette: 'Payé par les familles', detail: lignes.length + ' abonnement(s)', ton: 'info' })
          + ui.carteStat({ valeur: esc(String(d.taux).replace('.', ',')) + ' %', etiquette: 'Taux de commission',
            detail: 'Réglage revision_commission_ecole_pct', ton: 'neutre' });

        var tableEcoles = ui.tableau({
          vide: statut === 'due' ? 'Aucune commission à déduire' : 'Aucune commission',
          videDetail: 'Une commission naît quand un abonnement Révision Plus payé par une famille est activé.',
          lignes: ecoles,
          colonnes: [
            { titre: 'École', cle: 'nom', rendu: function (e) { return '<strong>' + esc(e.nom) + '</strong> <span class="sa-muet">' + esc(e.code || '') + '</span>'; } },
            { titre: 'Abonnements', cle: 'abonnements', classe: 'sa-nombre', rendu: function (e) { return esc(String(e.abonnements)); } },
            { titre: 'Payé par les familles', cle: 'encaisse', classe: 'sa-nombre', rendu: function (e) { return montant(e.encaisse, e.devise); } },
            { titre: 'Commission', cle: 'commission', classe: 'sa-nombre', rendu: function (e) { return '<strong>' + montant(e.commission, e.devise) + '</strong>'; } },
            { titre: 'Dernière', cle: 'derniere', rendu: function (e) { return esc(jour(e.derniere)); } },
            { titre: '', cle: 'id', rendu: function (e) {
              return statut === 'due' ? '<button class="sa-bouton sa-bouton-petit sa-bouton-principal" data-deduire="' + esc(e.id) + '">Marquer déduites</button>' : '';
            } }
          ]
        });

        var tableLignes = ui.tableau({
          vide: 'Aucune ligne',
          videDetail: '',
          lignes: lignes,
          colonnes: [
            { titre: 'Date', cle: 'created_at', rendu: function (l) { return esc(jour(l.created_at)); } },
            { titre: 'École', cle: 'ecole_nom', rendu: function (l) { return esc(l.ecole_nom); } },
            { titre: 'Élève', cle: 'eleve', rendu: function (l) { return esc(l.eleve || '—') + (l.matricule ? ' <span class="sa-muet sa-mono">' + esc(l.matricule) + '</span>' : ''); } },
            { titre: 'Formule', cle: 'formule', rendu: function (l) { return esc(l.formule); } },
            { titre: 'Payé', cle: 'montant_base', classe: 'sa-nombre', rendu: function (l) { return montant(l.montant_base, l.devise); } },
            { titre: 'Commission', cle: 'montant', classe: 'sa-nombre', rendu: function (l) {
              return montant(l.montant, l.devise) + '<div class="sa-muet">' + esc(String(l.taux).replace('.', ',')) + ' %</div>';
            } },
            { titre: 'Statut', cle: 'statut', rendu: function (l) {
              var s = LIB[l.statut] || [l.statut, 'neutre'];
              return ui.badge(s[0], s[1]) + (l.traite_le ? '<div class="sa-muet">' + esc(jour(l.traite_le)) + (l.note ? ' — ' + esc(l.note) : '') + '</div>' : '');
            } }
          ]
        });

        conteneur.innerHTML =
          '<section class="sa-section"><div class="sa-grille-stats">' + stats + '</div>'
          + '<p class="sa-muet" style="margin:8px 0 0">Le taux se règle dans la configuration de la plateforme ; il s’applique aux abonnements activés ensuite. '
          + 'Le taux et la déduction sur facture restent à valider avec les écoles pilotes.</p></section>'
          + '<section class="sa-section"><div class="sa-barre-filtres"><div class="sa-onglets" role="tablist">'
          + STATUTS.map(function (s) {
            return '<button type="button" class="sa-onglet' + (s.cle === statut ? ' actif' : '') + '" data-statut="' + s.cle + '" role="tab">' + esc(s.titre) + '</button>';
          }).join('')
          + '</div></div>'
          + '<h2 class="sa-section-titre">Par école</h2>' + tableEcoles + '</section>'
          + '<section class="sa-section"><h2 class="sa-section-titre">Détail</h2>' + tableLignes + '</section>';

        conteneur.querySelectorAll('[data-statut]').forEach(function (b) {
          b.onclick = function () {
            if (statut === b.dataset.statut) return;
            statut = b.dataset.statut;
            SA.majParams({ statut: statut === 'due' ? undefined : statut });
            charger();
          };
        });
        conteneur.querySelectorAll('[data-deduire]').forEach(function (b) {
          b.onclick = function () {
            var e = ecoles.find(function (x) { return x.id === b.dataset.deduire; });
            if (e) modalDeduire(e, charger);
          };
        });
      }

      await charger();
    }
  });
})();
