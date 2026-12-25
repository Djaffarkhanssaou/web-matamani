(function () {
  'use strict';

  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  var API_MEDIA = document.body.getAttribute('data-media') || '';

  // ── Utilitaires ───────────────────────────────────────────────────────
  function el(tag, attrs, enfants) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    (enfants || []).forEach(function (e) { if (e) n.appendChild(typeof e === 'string' ? document.createTextNode(e) : e); });
    return n;
  }
  function fcfa(n) { return Number(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0') + ' FCFA'; }
  function dateFr(d) {
    var x = new Date(d);
    return isNaN(x) ? '' : x.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function media(chemin) { return !chemin ? '' : /^https?:\/\//.test(chemin) ? chemin : API_MEDIA + chemin; }
  function initiales(nom) { return String(nom || '?').split(/\s+/).map(function (m) { return m[0]; }).join('').slice(0, 2).toUpperCase(); }
  function avatar(src, nom, classe) {
    if (src) return el('img', { class: 'avatar ' + (classe || ''), src: media(src), alt: '' });
    return el('span', { class: 'avatar ' + (classe || ''), text: initiales(nom) });
  }

  function envoyer(url, donnees) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(donnees || {}),
    }).then(function (r) {
      return r.json().catch(function () { return { success: false, message: 'Réponse invalide' }; }).then(function (j) {
        if (r.status === 401) { window.location.href = '/auth/login'; }
        return j;
      });
    });
  }

  // ── Messages flash ────────────────────────────────────────────────────
  document.querySelectorAll('.alert').forEach(function (a) {
    setTimeout(function () { a.style.opacity = '0'; setTimeout(function () { a.remove(); }, 400); }, 6000);
  });

  // ── Menu mobile ───────────────────────────────────────────────────────
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-menu]')) { document.body.classList.toggle('menu-ouvert'); return; }
    if (document.body.classList.contains('menu-ouvert') && !e.target.closest('#sidebar')) document.body.classList.remove('menu-ouvert');
  });

  // Document de livreur qui n'est pas une image (PDF) : on affiche un lien à la place de l'aperçu
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.hasAttribute('data-doc')) return;
    var d = document.createElement('div');
    d.textContent = 'Document PDF : cliquez pour l’ouvrir';
    d.style.cssText = 'padding:70px 12px;text-align:center;font-size:13px';
    img.replaceWith(d);
  }, true);

  // ── Fenêtres modales ──────────────────────────────────────────────────
  function ouvrir(id) { var m = document.getElementById(id); if (m) { m.classList.add('ouvert'); var f = m.querySelector('input:not([type=hidden]),select,textarea'); if (f) setTimeout(function () { f.focus(); }, 50); } return m; }
  function fermer(m) { if (m) m.classList.remove('ouvert'); }
  window.matamaniModal = { ouvrir: ouvrir, fermer: fermer };

  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-open]');
    if (o) { e.preventDefault(); remplir(o); ouvrir(o.getAttribute('data-open')); return; }
    if (e.target.closest('[data-close]')) { fermer(e.target.closest('.modal')); return; }
    if (e.target.classList.contains('modal')) fermer(e.target);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') document.querySelectorAll('.modal.ouvert').forEach(fermer); });

  // Préremplit un formulaire d'édition : data-valeurs='{"nom":"..."}' data-action="/url"
  function remplir(bouton) {
    var valeurs = bouton.getAttribute('data-valeurs');
    var modal = document.getElementById(bouton.getAttribute('data-open'));
    if (!modal) return;
    var form = modal.querySelector('form');
    if (form && bouton.getAttribute('data-action')) form.setAttribute('action', bouton.getAttribute('data-action'));
    if (!valeurs || !form) return;
    try {
      var v = JSON.parse(valeurs);
      Object.keys(v).forEach(function (k) {
        var champ = form.elements[k];
        if (champ && champ.type !== 'file') champ.value = v[k] === null || v[k] === undefined ? '' : v[k];
        var cible = modal.querySelector('[data-texte="' + k + '"]');
        if (cible) cible.textContent = v[k] || '';
      });
    } catch (err) { /* valeurs ignorées */ }
  }

  // ── Confirmation avant envoi ──────────────────────────────────────────
  var formAConfirmer = null;
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.getAttribute('data-confirm') || f.dataset.confirme === '1') return;
    e.preventDefault();
    formAConfirmer = f;
    var m = document.getElementById('modal-confirm');
    if (!m) { if (window.confirm(f.getAttribute('data-confirm'))) { f.dataset.confirme = '1'; f.submit(); } return; }
    document.getElementById('modal-confirm-texte').textContent = f.getAttribute('data-confirm');
    ouvrir('modal-confirm');
  });
  var ok = document.getElementById('modal-confirm-ok');
  if (ok) ok.addEventListener('click', function () {
    if (!formAConfirmer) return;
    formAConfirmer.dataset.confirme = '1';
    fermer(document.getElementById('modal-confirm'));
    formAConfirmer.submit();
  });

  // Empêche le double envoi d'un formulaire
  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return;
    var b = e.target.querySelector('button[type=submit]');
    if (b) setTimeout(function () { b.disabled = true; }, 0);
  });

  // Envoi automatique à la sélection (listes déroulantes de statut)
  document.addEventListener('change', function (e) {
    if (e.target.matches('[data-auto-submit]') && e.target.form) e.target.form.submit();
  });

  // Position GPS du restaurant (page Paramètres)
  document.querySelectorAll('[data-geoloc]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!navigator.geolocation) { toast('Position indisponible', 'Votre navigateur ne permet pas la géolocalisation', 'rouge'); return; }
      b.disabled = true;
      navigator.geolocation.getCurrentPosition(function (p) {
        var f = b.closest('form');
        f.elements.latitude.value = p.coords.latitude.toFixed(6);
        f.elements.longitude.value = p.coords.longitude.toFixed(6);
        b.disabled = false;
        toast('Position récupérée', 'Pensez à enregistrer', 'vert');
      }, function () { b.disabled = false; toast('Position refusée', 'Autorisez la localisation dans votre navigateur', 'rouge'); }, { enableHighAccuracy: true, timeout: 10000 });
    });
  });

  document.querySelectorAll('[data-imprimer]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });

  // Prix estimé d'une publicité : tarif par jour × nombre de jours (l'API refait le calcul)
  document.querySelectorAll('[data-tarif-jour]').forEach(function (zone) {
    var f = zone.closest('form'), tarif = Number(zone.getAttribute('data-tarif-jour'));
    f.addEventListener('change', function () {
      var jours = Math.round((Date.parse(f.elements.date_fin.value) - Date.parse(f.elements.date_debut.value)) / 86400000) + 1;
      if (tarif && jours > 0) zone.textContent = jours + (jours > 1 ? ' jours' : ' jour') + ' : ' + fcfa(jours * tarif);
    });
  });

  // ── Mot de passe visible / masqué ─────────────────────────────────────
  document.querySelectorAll('[data-toggle-mdp]').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = document.getElementById(b.getAttribute('data-toggle-mdp'));
      i.type = i.type === 'password' ? 'text' : 'password';
    });
  });

  // ── Aperçu des images choisies ────────────────────────────────────────
  document.querySelectorAll('.fichier input[type=file]').forEach(function (input) {
    input.addEventListener('change', function () {
      var zone = input.closest('.fichier');
      var f = input.files && input.files[0];
      var nom = zone.querySelector('[data-fichier-nom]');
      var img = zone.querySelector('[data-apercu]');
      if (!f) return;
      if (f.size > 4 * 1024 * 1024) { toast('Image trop lourde', '4 Mo maximum', 'rouge'); input.value = ''; return; }
      if (nom) nom.textContent = f.name;
      if (img) { img.src = URL.createObjectURL(f); img.hidden = false; }
    });
  });

  // ── Filtre instantané des tableaux ────────────────────────────────────
  document.querySelectorAll('[data-filtre]').forEach(function (input) {
    var cible = document.getElementById(input.getAttribute('data-filtre'));
    if (!cible) return;
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      cible.querySelectorAll('[data-ligne]').forEach(function (l) {
        l.style.display = !q || l.textContent.toLowerCase().indexOf(q) !== -1 ? '' : 'none';
      });
    });
  });

  // ── Notifications visuelles ───────────────────────────────────────────
  var ICONES = { vert: 't-vert', orange: 't-orange', bleu: 't-bleu', rouge: 't-rouge', violet: 't-violet' };
  function toast(titre, texte, couleur, surClic) {
    var zone = document.getElementById('toasts');
    if (!zone) return;
    var t = el('div', { class: 'toast', role: 'status' }, [
      el('span', { class: 'toast-ic ' + (ICONES[couleur] || 't-vert'), text: '●' }),
      el('div', {}, [el('b', { text: titre }), el('span', { text: texte || '' })]),
      el('button', { type: 'button', 'aria-label': 'Fermer', text: '×', onclick: function (ev) { ev.stopPropagation(); t.remove(); } }),
    ]);
    if (surClic) { t.style.cursor = 'pointer'; t.addEventListener('click', surClic); }
    zone.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 9000);
  }
  window.matamaniToast = toast;

  // Son court généré (aucun fichier audio nécessaire)
  var audio = null;
  document.addEventListener('click', function () {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
  }, { once: true });
  function sonner() {
    if (!audio || audio.state === 'suspended') return;
    [0, 0.18].forEach(function (decalage, i) {
      var o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = i ? 1046 : 784;
      g.gain.setValueAtTime(0.0001, audio.currentTime + decalage);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + decalage + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + decalage + 0.35);
      o.connect(g); g.connect(audio.destination);
      o.start(audio.currentTime + decalage); o.stop(audio.currentTime + decalage + 0.4);
    });
  }

  function notifierBureau(titre, texte, surClic) {
    if (!('Notification' in window) || document.visibilityState === 'visible') return;
    if (Notification.permission === 'granted') {
      try {
        var n = new Notification(titre, { body: texte, icon: '/img/favicon.svg' });
        n.onclick = function () { window.focus(); n.close(); if (surClic) surClic(); };
      } catch (e) { /* non disponible */ }
    }
  }
  document.addEventListener('click', function () {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }, { once: true });

  function incrementer(id) {
    var b = document.getElementById(id);
    if (!b) return;
    b.textContent = String((parseInt(b.textContent, 10) || 0) + 1);
    b.hidden = false;
  }
  function bandeau(texte) {
    var b = document.getElementById('bandeau-nouveau');
    if (!b) return;
    document.getElementById('bandeau-texte').textContent = texte;
    b.classList.add('visible');
  }

  // ── Notifications : cloche, liste et alertes ──────────────────────────
  // Chaque alerte vient d'une notification enregistrée par l'API. Elle arrive en direct ou, si la connexion
  // est coupée, à la relecture suivante : une commande reçue entre deux pages n'est donc pas manquée.
  var LIBELLE_TYPE = { sur_place: 'Sur place', livraison: 'Livraison', a_emporter: 'À emporter' };
  var RELECTURE = 30000;
  var page = document.body.getAttribute('data-page');
  var espace = document.body.getAttribute('data-espace');
  var cloche = document.getElementById('cloche');
  var panneau = document.getElementById('panneau-notifs');
  var notifs = [];
  var cleVue = 'matamani-notif-' + document.body.getAttribute('data-utilisateur');
  function lireVue() { try { return parseInt(sessionStorage.getItem(cleVue), 10); } catch (e) { return NaN; } }
  var derniereVue = lireVue();
  function retenirVue(id) {
    if (derniereVue >= id) return;
    derniereVue = id;
    try { sessionStorage.setItem(cleVue, String(id)); } catch (e) { /* stockage bloqué */ }
  }

  function genre(n) {
    if (n.ref_type === 'reclamation') return 'reclamation';
    if (n.ref_type === 'reservation') return 'reservation';
    if (n.ref_type === 'commande' && /^nouvelle commande/i.test(n.titre)) return 'commande';
    return 'autre';
  }

  // « Nouvelle commande · Livraison » → « Nouvelle commande #12 · Livraison »
  function titreNotif(n) { return genre(n) === 'commande' ? n.titre.replace(/^nouvelle commande/i, '$& #' + n.ref_id) : n.titre; }

  function ouvrirNotif(n) {
    if (!n.lue) { n.lue = 1; envoyer('/notifications/' + n.id + '/lue'); afficherNotifs(); }
    if (panneau) basculerPanneau(false);
    var admin = espace === 'admin';
    if (n.ref_type === 'commande') {
      if (admin) window.location.href = '/admin/commandes/' + n.ref_id; else ouvrirCommande(n.ref_id);
    } else if (n.ref_type === 'reservation' && !admin) window.location.href = '/restaurant/reservations';
    else if (n.ref_type === 'reclamation') window.location.href = admin ? '/admin/reclamations' : '/restaurant/reclamations';
    else if (n.ref_type === 'utilisateur') window.location.href = admin ? '/admin/livreurs' : '/restaurant/equipe';
  }

  function annoncer(n) {
    var g = genre(n);
    var couleur = { commande: 'orange', reservation: 'bleu', reclamation: 'rouge' }[g] || (/annul|refus/i.test(n.titre) ? 'rouge' : 'violet');
    var titre = titreNotif(n);
    toast(titre, n.message, couleur, function () { ouvrirNotif(n); });
    notifierBureau(titre, n.message, function () { ouvrirNotif(n); });
    if (g === 'autre') return;
    sonner();
    incrementer({ commande: 'badge-commandes', reservation: 'badge-reservations', reclamation: 'badge-reclamations' }[g]);
    if (g === 'commande' && (page === 'commandes' || page === 'dashboard')) bandeau('Nouvelle commande #' + n.ref_id + ' reçue');
    if (g === 'reservation' && (page === 'reservations' || page === 'dashboard')) bandeau('Du nouveau dans les réservations');
  }

  function afficherNotifs(total) {
    if (!cloche) return;
    var nonLues = total === undefined ? notifs.filter(function (n) { return !n.lue; }).length : Number(total);
    var nb = document.getElementById('cloche-nb');
    nb.textContent = nonLues > 99 ? '99+' : String(nonLues);
    nb.hidden = !nonLues;
    cloche.setAttribute('aria-label', nonLues ? 'Notifications, ' + nonLues + ' non lues' : 'Notifications');
    document.getElementById('notifs-lire').hidden = !nonLues;
    var liste = document.getElementById('notifs-liste');
    liste.textContent = '';
    if (!notifs.length) liste.appendChild(el('p', { class: 'panneau-vide', text: 'Aucune notification pour le moment' }));
    notifs.forEach(function (n) {
      liste.appendChild(el('button', { type: 'button', class: 'notif' + (n.lue ? '' : ' non-lue'), onclick: function () { ouvrirNotif(n); } }, [
        el('b', { text: titreNotif(n) }), el('span', { text: n.message || '' }), el('time', { text: dateFr(n.created_at) }),
      ]));
    });
  }

  function chargerNotifs() {
    return fetch('/notifications', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) {
        if (!r || !r.success || !r.data) return;
        notifs = r.data.notifications || [];
        afficherNotifs(r.data.nonLues);
        var max = notifs.reduce(function (m, n) { return Math.max(m, n.id); }, 0);
        // Première page de la session : le compteur suffit, les anciennes notifications ne sont pas réannoncées
        if (!isNaN(derniereVue)) {
          notifs.filter(function (n) { return n.id > derniereVue && !n.lue; }).slice(0, 3).reverse().forEach(annoncer);
        }
        if (isNaN(derniereVue)) derniereVue = -1;
        retenirVue(max);
      }).catch(function () { /* nouvel essai à la prochaine relecture */ });
  }

  function basculerPanneau(ouvert) {
    panneau.hidden = !ouvert;
    cloche.setAttribute('aria-expanded', String(ouvert));
  }

  if (cloche) {
    cloche.addEventListener('click', function () { basculerPanneau(panneau.hidden); });
    document.addEventListener('click', function (e) { if (!panneau.hidden && !e.target.closest('.cloche-zone')) basculerPanneau(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panneau.hidden) { basculerPanneau(false); cloche.focus(); } });
    document.getElementById('notifs-lire').addEventListener('click', function () {
      envoyer('/notifications/lire').then(function (r) {
        if (!r.success) return;
        notifs.forEach(function (n) { n.lue = 1; });
        afficherNotifs();
      });
    });
    chargerNotifs();
    setInterval(chargerNotifs, RELECTURE);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') chargerNotifs(); });
  }

  // ── Flux en direct (SSE relayé par le serveur web) ────────────────────
  if (document.body.getAttribute('data-live') === '1' && window.EventSource) {
    var source = new EventSource('/evenements');
    var live = document.getElementById('live');
    source.addEventListener('etat', function (e) {
      var d = JSON.parse(e.data);
      if (live) live.classList.toggle('on', !!d.connecte);
    });
    source.onerror = function () { if (live) live.classList.remove('on'); };
    source.addEventListener('message', function (e) {
      var m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.type === 'NEW_NOTIFICATION') chargerNotifs();
      else if (m.type === 'COMMANDE_STATUT_UPDATE' && page === 'commandes') {
        var badge = document.querySelector('[data-statut-commande="' + m.commande_id + '"]');
        if (badge) bandeau('La commande #' + m.commande_id + ' a changé de statut');
      }
    });
  }

  // ── Détail d'une commande (espace restaurant) ─────────────────────────
  var STATUTS = {
    en_preparation: ['À accepter', 'b-alerte'], confirmee: ['Acceptée', 'b-info'], prete: ['Prête', 'b-succes'], en_route: ['En route', 'b-violet'],
    servie: ['Servie', 'b-succes'], livree: ['Terminée', 'b-succes'], annulee: ['Annulée', 'b-danger'],
  };

  function bloc(lbl, val) { return el('div', { class: 'info-bloc' }, [el('div', { class: 'lbl', text: lbl }), el('div', { class: 'val', text: val || '—' })]); }

  function boutonAction(libelle, classe, statut, id, confirmation) {
    return el('button', {
      type: 'button', class: 'btn ' + classe, text: libelle,
      onclick: function (ev) {
        if (confirmation && !window.confirm(confirmation)) return;
        ev.target.disabled = true;
        envoyer('/restaurant/commandes/' + id + '/statut', { statut: statut }).then(function (r) {
          toast(r.success ? 'Commande mise à jour' : 'Action impossible', r.message, r.success ? 'vert' : 'rouge');
          if (r.success) setTimeout(function () { window.location.reload(); }, 700); else ev.target.disabled = false;
        });
      },
    });
  }

  function ouvrirCommande(id) {
    var modal = document.getElementById('modal-commande');
    if (!modal) { window.location.href = '/restaurant/commandes'; return; }
    var corps = modal.querySelector('.modal-bd');
    var pied = modal.querySelector('.modal-ft');
    var titre = modal.querySelector('[data-titre]');
    corps.textContent = 'Chargement…';
    pied.textContent = '';
    titre.textContent = 'Commande #' + id;
    ouvrir('modal-commande');

    fetch('/restaurant/commandes/' + id + '/detail', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { if (r.status === 401) window.location.href = '/auth/login'; return r.json(); })
      .then(function (d) {
        corps.textContent = '';
        if (!d.success) { corps.appendChild(el('p', { class: 'muted', text: d.message || 'Commande introuvable' })); return; }
        var c = d.commande;
        var st = STATUTS[c.statut] || [c.statut, 'b-gris'];
        titre.textContent = 'Commande #' + c.id + ' · ' + (LIBELLE_TYPE[c.type] || c.type);

        var tel = c.client_telephone ? el('a', { class: 'btn btn-vert btn-sm', href: 'tel:' + c.client_telephone.replace(/\s+/g, ''), text: 'Appeler ' + c.client_telephone }) : null;
        corps.appendChild(el('div', { class: 'cmd-client' }, [
          avatar(c.client_avatar, c.client_nom, 'xl'),
          el('div', { style: 'flex:1;min-width:0' }, [
            el('div', { class: 'nom', text: c.client_nom }),
            el('div', { class: 'muted', text: 'Commandé le ' + dateFr(c.created_at) }),
            el('div', { style: 'margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [el('span', { class: 'badge ' + st[1], text: st[0] }), tel]),
          ]),
        ]));

        var infos = el('div', { class: 'cmd-infos' });
        if (c.type === 'sur_place') infos.appendChild(bloc('Table', c.table_numero || 'Non précisée'));
        if (c.type === 'livraison' && c.adresse) infos.appendChild(bloc('Adresse', c.adresse));
        infos.appendChild(bloc('Paiement', { especes: 'Espèces', mobile_money: 'Mobile money', carte: 'Carte' }[c.mode_paiement] || c.mode_paiement));
        if (c.serveur_nom) infos.appendChild(bloc('Serveur', c.serveur_nom));
        if (c.statut === 'annulee' && c.annulee_par) infos.appendChild(bloc('Annulée par', { client: 'Le client', restaurant: 'Le restaurant', admin: 'MATAMANI' }[c.annulee_par]));
        if (c.type === 'livraison' && c.statut === 'confirmee') infos.appendChild(bloc('Livreur', 'En attente d\'un livreur'));
        if (c.livreur_nom) infos.appendChild(bloc('Livreur', c.livreur_nom + (c.livreur_telephone ? ' · ' + c.livreur_telephone : '')));
        corps.appendChild(infos);

        var lignes = el('div', { class: 'lignes' });
        (c.items || []).forEach(function (i) {
          lignes.appendChild(el('div', { class: 'ligne' }, [
            el('div', {}, [el('span', { class: 'qte', text: i.quantite + '×' }), el('span', { class: 'fw-6', text: i.nom })]),
            el('span', { class: 'num', text: fcfa(i.prix * i.quantite) }),
          ]));
        });
        if (c.reduction > 0) lignes.appendChild(el('div', { class: 'ligne' }, [el('span', { class: 'muted', text: 'Réduction' }), el('span', { class: 'num', text: '− ' + fcfa(c.reduction) })]));
        if (c.frais_livraison > 0) lignes.appendChild(el('div', { class: 'ligne' }, [el('span', { class: 'muted', text: 'Frais de livraison' }), el('span', { class: 'num', text: fcfa(c.frais_livraison) })]));
        lignes.appendChild(el('div', { class: 'ligne total' }, [el('span', { text: 'Total' }), el('span', { class: 'num', text: fcfa(c.montant_total) })]));
        corps.appendChild(lignes);
        if (c.note_client) corps.appendChild(el('div', { class: 'note-client', text: 'Note du client : ' + c.note_client }));

        var cloturee = c.statut === 'livree' || c.statut === 'annulee';
        // Selon le poste : gérer la commande, seulement la signaler prête, ou la consulter (l'API contrôle aussi)
        var droit = document.body.getAttribute('data-commandes');
        var gerer = droit === 'gerer';

        // Envoi au serveur (commandes sur place)
        if (gerer && c.type === 'sur_place' && !cloturee) {
          var zone = el('div', { class: 'envoi-serveur' }, [el('h4', { text: c.serveur_nom ? 'Transmise à ' + c.serveur_nom + ' — changer de serveur' : 'Transmettre au serveur' })]);
          if (!d.serveurs.length) {
            zone.appendChild(el('p', { class: 'muted', text: 'Aucun serveur actif. Validez vos serveurs dans « Mon équipe ».' }));
          } else {
            var liste = el('div', { class: 'serveurs-liste' });
            d.serveurs.forEach(function (s, idx) {
              liste.appendChild(el('label', { class: 'serveur-choix' }, [
                el('input', { type: 'radio', name: 'serveur', value: s.id, checked: (c.serveur_id === s.id || (!c.serveur_id && idx === 0)) ? 'checked' : null }),
                avatar(s.avatar, s.nom, 'rond'),
                el('div', {}, [el('div', { class: 'nom', text: s.nom }), el('div', { class: 'sous', text: (s.commandes_en_cours || 0) + ' en cours' })]),
              ]));
            });
            zone.appendChild(liste);
            zone.appendChild(el('button', {
              type: 'button', class: 'btn btn-primary', text: 'Envoyer au serveur',
              onclick: function (ev) {
                var choix = zone.querySelector('input[name=serveur]:checked');
                if (!choix) return;
                ev.target.disabled = true;
                envoyer('/restaurant/commandes/' + c.id + '/envoyer-serveur', { serveur_id: choix.value }).then(function (r) {
                  toast(r.success ? 'Commande transmise' : 'Envoi impossible', r.message, r.success ? 'vert' : 'rouge');
                  if (r.success) setTimeout(function () { window.location.reload(); }, 700); else ev.target.disabled = false;
                });
              },
            }));
          }
          corps.appendChild(zone);
        }

        pied.appendChild(el('button', { type: 'button', class: 'btn btn-ghost', 'data-close': '', text: 'Fermer' }));
        if (c.statut !== 'annulee') pied.appendChild(el('a', { class: 'btn btn-ghost', href: '/restaurant/commandes/' + c.id + '/recu', text: c.statut === 'livree' ? 'Reçu' : 'Bon de commande' }));
        if (droit === 'prete' && c.type === 'a_emporter' && c.statut === 'confirmee') pied.appendChild(boutonAction('Prête : prévenir le client', 'btn-primary', 'prete', c.id));
        if (gerer && !cloturee) {
          if (c.statut === 'en_preparation') {
            pied.appendChild(boutonAction('Refuser', 'btn-danger', 'annulee', c.id));
            if (c.type !== 'sur_place') pied.appendChild(boutonAction('Accepter', 'btn-vert', 'confirmee', c.id));
            // Sans serveur dans l'équipe, le restaurant sert lui-même
            else if (!d.serveurs.length) pied.appendChild(boutonAction('Accepter sans serveur', 'btn-vert', 'confirmee', c.id));
          } else if (c.statut !== 'servie') {
            pied.appendChild(boutonAction('Annuler la commande', 'btn-danger', 'annulee', c.id, 'Annuler la commande #' + c.id + ' ? Le client sera prévenu.'));
          }
          if (c.statut === 'en_route') pied.appendChild(boutonAction('Changer de livreur', 'btn-ghost', 'confirmee', c.id, 'Reprendre cette livraison à ' + (c.livreur_nom || 'ce livreur') + ' et la proposer aux autres livreurs ?'));
          if (c.type === 'a_emporter' && c.statut === 'confirmee') pied.appendChild(boutonAction('Prête : prévenir le client', 'btn-primary', 'prete', c.id));
          if (c.type === 'a_emporter' && ['confirmee', 'prete'].indexOf(c.statut) !== -1) pied.appendChild(boutonAction('Remise au client', 'btn-vert', 'livree', c.id));
          if (c.type === 'sur_place' && c.statut === 'confirmee' && !c.serveur_id) pied.appendChild(boutonAction('Servie', 'btn-primary', 'servie', c.id));
          if (c.type === 'sur_place' && ['confirmee', 'servie'].indexOf(c.statut) !== -1) pied.appendChild(boutonAction('Clôturer', 'btn-vert', 'livree', c.id));
        }
      })
      .catch(function () { corps.textContent = 'Impossible de charger la commande.'; });
  }
  window.ouvrirCommande = ouvrirCommande;

  document.addEventListener('click', function (e) {
    var cible = e.target.closest('[data-commande]');
    if (!cible || e.target.closest('form') || e.target.closest('a[href^="tel:"]')) return;
    e.preventDefault();
    ouvrirCommande(cible.getAttribute('data-commande'));
  });
})();
