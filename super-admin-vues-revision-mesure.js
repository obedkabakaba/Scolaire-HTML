/* Super Admin — Ardoise Révision · mesure du pilote (phase 3).
 *
 * Les indicateurs que le cahier des charges demande de suivre dès le pilote,
 * lus en base par GET /super-admin/revision/mesure :
 *   · part des élèves actifs au moins 3 jours sur les 7 derniers (la porte qui
 *     décide si l'on vend à toutes les écoles) ;
 *   · coût d'IA réel du mois, par chapitre décompté et par élève actif
 *     (ia_consommation, usages revision_*) ;
 *   · questions retirées par les enseignants, signalements des élèves ;
 *   · comptes personnels : inscrits, actifs, passage à une formule payante.
 * Lecture seule : rien ne se modifie ici.
 */
(function enregistrerQuandPret() {
  'use strict';
  if (!window.SA || typeof SA.enregistrerVue !== 'function') {
    setTimeout(enregistrerQuandPret, 30);
    return;
  }
  if (SA.vues && SA.vues.has && SA.vues.has('revision-mesure')) return;

  var ui = SA.ui, esc = SA.esc;
  var PORTE = { atteinte: ['Porte atteinte', 'succes'], en_dessous: ['Sous la porte', 'attention'], sans_donnees: ['Pas encore de cours publié', 'neutre'] };
  var USAGES = {
    revision_lecture: 'Lecture des pages scannées',
    revision_sujets: 'Découpage en sujets',
    revision_quiz: 'Banque de questions',
    revision_fiches: 'Fiches',
    revision_resume: 'Résumé',
    revision_chat: 'Chat sur le cours'
  };

  function pourcent(v) { return v === null || v === undefined ? '—' : esc(String(v).replace('.', ',')) + ' %'; }
  function dollars(v, precision) {
    if (v === null || v === undefined) return '—';
    var n = Number(v);
    return esc(n.toLocaleString('fr-FR', { minimumFractionDigits: precision || 2, maximumFractionDigits: precision || 4 })) + ' $';
  }
  function nombre(v) { return esc(SA.fmt.nombre(Number(v) || 0)); }

  SA.enregistrerVue('revision-mesure', {
    titre: 'Révision · mesure du pilote',
    sousTitre: 'Élèves actifs, coût réel de l’IA, qualité des questions : les indicateurs qui décident de la vente à toutes les écoles.',

    async rendu(conteneur) {
      conteneur.innerHTML = ui.squeletteCartes(4) + ui.squelette(5, 48);
      var d;
      try {
        d = await SA.api('/super-admin/revision/mesure');
      } catch (e) {
        conteneur.innerHTML = '<div class="renouv-vide sa-muet">' + esc(e.message || 'Impossible de charger la mesure du pilote.') + '</div>';
        return;
      }
      var t = d.total || {};
      var c = d.comptes || {};
      var seuil = d.seuil_actifs_3j;

      var stats = ui.carteStat({
        valeur: pourcent(t.taux_actifs_3j), etiquette: 'Élèves actifs 3 j / 7',
        detail: nombre(t.actifs_3j) + ' sur ' + nombre(t.eligibles) + ' élève(s) · porte : ' + esc(seuil) + ' %',
        ton: t.porte === 'atteinte' ? 'succes' : (t.porte === 'en_dessous' ? 'attention' : 'neutre')
      })
        + ui.carteStat({ valeur: dollars(t.cout_mois_usd, 2), etiquette: 'Coût d’IA du mois (écoles)',
          detail: 'par chapitre : ' + dollars(t.cout_par_chapitre_usd) + ' · par élève actif : ' + dollars(t.cout_par_actif_usd), ton: 'info' })
        + ui.carteStat({ valeur: pourcent(t.taux_questions_retirees), etiquette: 'Questions retirées',
          detail: nombre(t.questions_retirees) + ' retirée(s), ' + nombre(t.questions_validees) + ' validée(s)',
          ton: Number(t.taux_questions_retirees) > 20 ? 'attention' : 'neutre' })
        + ui.carteStat({ valeur: nombre(t.signalements_ouverts), etiquette: 'Signalements à trancher',
          detail: nombre(t.chat_mois) + ' question(s) au chat ce mois', ton: Number(t.signalements_ouverts) ? 'attention' : 'neutre' });

      var ecoles = ui.tableau({
        vide: 'Aucune école n’utilise encore Ardoise Révision',
        videDetail: 'Les écoles apparaissent dès qu’un enseignant publie un cours.',
        lignes: d.ecoles || [],
        colonnes: [
          { titre: 'École', cle: 'nom', rendu: function (l) {
            return '<strong>' + esc(l.nom) + '</strong> <span class="sa-muet">' + esc(l.code || '') + '</span>'
              + (l.mode_test ? ' ' + ui.badge('test', 'neutre') : '');
          } },
          { titre: 'Porte', cle: 'porte', rendu: function (l) { var p = PORTE[l.porte] || PORTE.sans_donnees; return ui.badge(p[0], p[1]); } },
          { titre: 'Actifs 3 j / 7', cle: 'taux_actifs_3j', classe: 'sa-nombre', rendu: function (l) {
            return pourcent(l.taux_actifs_3j) + '<div class="sa-muet">' + nombre(l.actifs_3j) + ' / ' + nombre(l.eligibles) + '</div>';
          } },
          { titre: 'Actifs 7 j', cle: 'actifs_7j', classe: 'sa-nombre', rendu: function (l) { return nombre(l.actifs_7j); } },
          { titre: 'Cours publiés', cle: 'cours_publies', classe: 'sa-nombre', rendu: function (l) {
            return nombre(l.cours_publies) + '<div class="sa-muet">' + nombre(l.chapitres_mois) + ' chap. ce mois</div>';
          } },
          { titre: 'Questions retirées', cle: 'taux_questions_retirees', classe: 'sa-nombre', rendu: function (l) {
            return pourcent(l.taux_questions_retirees) + '<div class="sa-muet">' + nombre(l.questions_retirees) + ' / ' + nombre(Number(l.questions_retirees) + Number(l.questions_validees)) + '</div>';
          } },
          { titre: 'Signalements', cle: 'signalements', classe: 'sa-nombre', rendu: function (l) {
            return nombre(l.signalements) + (l.signalements_ouverts ? '<div class="sa-muet">' + nombre(l.signalements_ouverts) + ' ouvert(s)</div>' : '');
          } },
          { titre: 'Chat (mois)', cle: 'chat_mois', classe: 'sa-nombre', rendu: function (l) { return nombre(l.chat_mois); } },
          { titre: 'Révision Plus', cle: 'familles_plus', classe: 'sa-nombre', rendu: function (l) {
            return nombre(l.familles_plus) + (Number(l.commission_due) ? '<div class="sa-muet">' + dollars(l.commission_due, 2) + ' à déduire</div>' : '');
          } },
          { titre: 'Coût IA (mois)', cle: 'cout_mois_usd', classe: 'sa-nombre', rendu: function (l) {
            return dollars(l.cout_mois_usd, 2) + '<div class="sa-muet">' + dollars(l.cout_par_chapitre_usd) + ' / chap.</div>';
          } }
        ]
      });

      var comptes = ui.carteStat({ valeur: nombre(c.inscrits), etiquette: 'Comptes personnels', detail: nombre(c.actifs_7j) + ' actif(s) sur 7 jours', ton: 'neutre' })
        + ui.carteStat({ valeur: pourcent(c.taux_conversion), etiquette: 'Passage à une formule payante',
          detail: nombre(c.deja_payants) + ' compte(s) ont payé · ' + nombre(c.abonnes) + ' abonné(s) en cours', ton: 'info' })
        + ui.carteStat({ valeur: dollars(c.cout_mois_usd, 2), etiquette: 'Coût d’IA du mois (comptes)',
          detail: nombre(c.cours) + ' cours importés · ' + nombre(c.chat_mois) + ' question(s) au chat', ton: 'info' })
        + ui.carteStat({ valeur: pourcent(c.taux_questions_retirees), etiquette: 'Questions retirées (comptes)',
          detail: nombre(c.questions_retirees) + ' retirée(s) par leurs auteurs', ton: 'neutre' });

      var usages = ui.tableau({
        vide: 'Aucun appel d’IA de la Révision ce mois-ci',
        videDetail: '',
        lignes: d.usages || [],
        colonnes: [
          { titre: 'Usage', cle: 'usage_code', rendu: function (u) { return esc(USAGES[u.usage_code] || u.usage_code) + ' <span class="sa-muet">' + esc(u.usage_code) + '</span>'; } },
          { titre: 'Appels', cle: 'appels', classe: 'sa-nombre', rendu: function (u) { return nombre(u.appels) + (u.echecs ? '<div class="sa-muet">' + nombre(u.echecs) + ' échec(s)</div>' : ''); } },
          { titre: 'Jetons envoyés', cle: 'jetons_entree', classe: 'sa-nombre', rendu: function (u) { return nombre(u.jetons_entree); } },
          { titre: 'Jetons reçus', cle: 'jetons_sortie', classe: 'sa-nombre', rendu: function (u) { return nombre(u.jetons_sortie); } },
          { titre: 'Coût', cle: 'usd', classe: 'sa-nombre', rendu: function (u) { return dollars(u.usd, 2); } }
        ]
      });

      conteneur.innerHTML =
        '<section class="sa-section"><div class="sa-grille-stats">' + stats + '</div>'
        + '<p class="sa-muet" style="margin:8px 0 0">Actif : au moins une question ou une fiche dans la journée (heure de Kinshasa). Éligibles : élèves des classes qui ont au moins un cours publié. Le seuil de ' + esc(seuil) + ' % reprend le cahier des charges, à confirmer.</p></section>'
        + '<section class="sa-section"><h2 class="sa-section-titre">Écoles</h2>' + ecoles + '</section>'
        + '<section class="sa-section"><h2 class="sa-section-titre">Comptes personnels</h2><div class="sa-grille-stats">' + comptes + '</div></section>'
        + '<section class="sa-section"><h2 class="sa-section-titre">Coût d’IA par usage, ce mois-ci</h2>' + usages
        + '<p class="sa-muet" style="margin:8px 0 0">Coûts estimés à l’appel (ia_consommation). Le modèle de chaque usage se règle dans IA → Routage.</p></section>';
    }
  });
})();
