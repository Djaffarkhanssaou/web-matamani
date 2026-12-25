const router = require('express').Router();
const { api, page, action, expirer } = require('../middleware/api');
const { requireRestaurant, exigerDroit, exigerProprietaire, peut, accueil } = require('../middleware/auth');
const { verifierCsrf, retour } = require('../middleware/securite');
const upload = require('../middleware/upload');
const recu = require('../middleware/recu');
const journal = require('../middleware/journal');

router.use(requireRestaurant);

// Mot de passe provisoire : le choisir avant toute autre page
router.use((req, res, next) => (req.session.user.mot_de_passe_provisoire && !['/mon-compte', '/mot-de-passe'].includes(req.path)
  ? res.redirect('/restaurant/mon-compte') : next()));

// Droits du personnel, page par page
[['/dashboard', 'tableau_bord'], ['/commandes', 'commandes.voir'], ['/reservations', 'reservations'], ['/menus', 'plats.voir'],
  ['/tables', 'tables'], ['/equipe', 'equipe'], ['/clients', 'clients'], ['/reclamations', 'reclamations'], ['/statistiques', 'ventes'],
  ['/evenements', 'evenements'], ['/promotions', 'promotions'], ['/publicites', 'publicites'],
].forEach(([chemin, droit]) => router.use(chemin, exigerDroit(droit)));
router.use(['/personnel', '/parametres', '/abonnement', '/journal'], exigerProprietaire);

// Serveurs à qui transmettre une commande : demandés seulement si le poste gère les commandes
const lireEquipe = (req) => (peut(req.session.user, 'equipe', 'commandes.gerer')
  ? api.get(req, '/restaurants/mon-restaurant/equipe') : Promise.resolve({ data: [] }));

const id = (req, cle = 'id') => parseInt(req.params[cle], 10) || 0;
const CATEGORIES = ['Plats', 'Entrées', 'Boissons', 'Desserts', 'Accompagnements', 'Snacks', 'Pizza'];
const STATUTS_COMMANDE = ['en_preparation', 'confirmee', 'prete', 'en_route', 'servie', 'livree', 'annulee'];

// ── Tableau de bord ───────────────────────────────────────────────────────
router.get('/dashboard', page('restaurant/dashboard', async (req) => {
  const [s, c, r, e] = await Promise.all([
    api.get(req, '/restaurants/mon-restaurant/stats'),
    api.get(req, '/commandes/restaurant', { limit: 8 }),
    api.get(req, '/reservations/restaurant', { limit: 6 }),
    api.get(req, '/restaurants/mon-restaurant/equipe'),
  ]);
  const equipe = e.data || [];
  return {
    title: 'Tableau de bord', page: 'dashboard', stats: s.data || {}, commandes: c.data || [],
    reservations: r.data || [], aValider: equipe.filter(m => m.statut === 'en_attente'),
  };
}));

// ── Commandes ─────────────────────────────────────────────────────────────
router.get('/commandes', page('restaurant/commandes', async (req) => {
  const { statut, type } = req.query;
  const [c, e] = await Promise.all([
    api.get(req, '/commandes/restaurant', { statut: statut || undefined, type: type || undefined, limit: 150 }),
    lireEquipe(req),
  ]);
  return {
    title: 'Commandes', page: 'commandes', commandes: c.data || [], filterStatut: statut || 'toutes', filterType: type || 'tous',
    serveurs: (e.data || []).filter(m => m.role === 'serveur' && m.statut === 'actif'),
  };
}));

// Détail utilisé par la fenêtre de commande (fetch)
router.get('/commandes/:id/recu', recu((n) => `/commandes/${n}/recu`, '/restaurant/commandes'));
router.get('/journal', journal('restaurant/journal', '/restaurants/mon-restaurant/journal', '/restaurant/journal'));
router.get('/commandes/:id/detail', async (req, res) => {
  const [c, e] = await Promise.all([
    api.get(req, `/commandes/${id(req)}`),
    lireEquipe(req),
  ]);
  if (req.sessionExpiree) return res.status(401).json({ success: false, message: 'Session expirée' });
  if (!c.success) return res.status(c.status).json(c);
  return res.json({
    success: true,
    commande: c.data.commande,
    serveurs: (e.data || []).filter(m => m.role === 'serveur' && m.statut === 'actif')
      .map(m => ({ id: m.id, nom: m.nom, avatar: m.avatar, commandes_en_cours: m.commandes_en_cours })),
  });
});

router.post('/commandes/:id/statut', action(
  (req) => STATUTS_COMMANDE.includes(req.body.statut)
    ? api.put(req, `/commandes/${id(req)}/statut`, { statut: req.body.statut })
    : { success: false, message: 'Statut invalide' },
  (req) => req.body.retour === 'dashboard' ? '/restaurant/dashboard' : '/restaurant/commandes'));
router.post('/commandes/:id/accepter', action((req) => api.put(req, `/commandes/${id(req)}/statut`, { statut: 'confirmee' }), '/restaurant/commandes'));
router.post('/commandes/:id/refuser', action((req) => api.put(req, `/commandes/${id(req)}/statut`, { statut: 'annulee' }), '/restaurant/commandes'));
router.post('/commandes/:id/envoyer-serveur', action(
  (req) => api.put(req, `/commandes/${id(req)}/envoyer-serveur`, { serveur_id: parseInt(req.body.serveur_id, 10) || 0 }),
  '/restaurant/commandes'));

// ── Réservations ──────────────────────────────────────────────────────────
router.get('/reservations', page('restaurant/reservations', async (req) => {
  const { statut, type } = req.query;
  const r = await api.get(req, '/reservations/restaurant', { statut: statut || undefined, type: type || undefined });
  return { title: 'Réservations', page: 'reservations', reservations: r.data || [], filterStatut: statut || 'toutes', filterType: type || 'tous' };
}));
router.post('/reservations/:id/confirmer', action((req) => api.put(req, `/reservations/${id(req)}/statut`, { statut: 'confirmee' }), '/restaurant/reservations'));
router.post('/reservations/:id/refuser', action((req) => api.put(req, `/reservations/${id(req)}/statut`, { statut: 'annulee' }), '/restaurant/reservations'));
router.post('/reservations/:id/terminer', action((req) => api.put(req, `/reservations/${id(req)}/statut`, { statut: 'terminee' }), '/restaurant/reservations'));

// ── Menus ─────────────────────────────────────────────────────────────────
router.get('/menus', page('restaurant/menus', async (req) => {
  const m = await api.get(req, '/restaurants/mon-restaurant/menus');
  return { title: 'Menus & plats', page: 'menus', menus: m.data || [], categories: CATEGORIES, filtre: req.query.categorie || '' };
}));
router.post('/menus', upload.single('image'), verifierCsrf, action((req) => {
  const { nom, description, categorie, prix } = req.body;
  return api.post(req, '/restaurants/mon-restaurant/menus', { nom, description, categorie, prix }, { image: req.file });
}, '/restaurant/menus'));
router.post('/menus/:id/modifier', upload.single('image'), verifierCsrf, action((req) => {
  const { nom, description, categorie, prix } = req.body;
  return api.put(req, `/restaurants/mon-restaurant/menus/${id(req)}`, { nom, description, categorie, prix }, { image: req.file });
}, '/restaurant/menus'));
router.post('/menus/:id/disponibilite', action((req) => api.put(req, `/restaurant/menus/${id(req)}/disponibilite`,
  { statut: req.body.statut === 'inactif' ? 'inactif' : 'actif', raison: req.body.raison }), '/restaurant/menus'));
router.post('/menus/:id/supprimer', action((req) => api.delete(req, `/restaurants/mon-restaurant/menus/${id(req)}`), '/restaurant/menus'));

// ── Tables ────────────────────────────────────────────────────────────────
router.get('/tables', page('restaurant/tables', async (req) => {
  const t = await api.get(req, '/restaurants/mon-restaurant/tables');
  return { title: 'Plan de salle', page: 'tables', tables: t.data || [] };
}));
router.post('/tables', action((req) => api.post(req, '/restaurants/mon-restaurant/tables', { numero: req.body.numero, capacite: req.body.capacite }), '/restaurant/tables'));
router.post('/tables/:id/statut', action((req) => api.put(req, `/restaurants/mon-restaurant/tables/${id(req)}/statut`, { statut: req.body.statut }), '/restaurant/tables'));
router.post('/tables/:id/supprimer', action((req) => api.delete(req, `/restaurants/mon-restaurant/tables/${id(req)}`), '/restaurant/tables'));

// ── Équipe (serveurs et livreurs) ─────────────────────────────────────────
router.get('/equipe', page('restaurant/equipe', async (req) => {
  const vide = Promise.resolve({ data: [] }), proprio = req.session.user.role === 'restaurant';
  const [e, p, t] = await Promise.all([
    api.get(req, '/restaurants/mon-restaurant/equipe'),
    proprio ? api.get(req, '/restaurants/mon-restaurant/personnel') : vide,
    proprio ? api.get(req, '/restaurants/mon-restaurant/postes') : vide,
  ]);
  return { title: 'Mon équipe', page: 'equipe', equipe: e.data || [], personnel: p.data || [], postes: t.data || [] };
}));

// ── Comptes du personnel (propriétaire) ───────────────────────────────────
const PERSONNEL = '/restaurants/mon-restaurant/personnel';
router.get('/personnel', (req, res) => res.redirect('/restaurant/equipe'));
router.post('/personnel', action((req) => {
  const { nom, poste, nom_utilisateur, telephone, email, mot_de_passe } = req.body;
  return api.post(req, PERSONNEL, { nom, poste, nom_utilisateur, telephone, email, mot_de_passe });
}, '/restaurant/equipe'));
router.post('/personnel/:id/poste', action((req) => api.put(req, `${PERSONNEL}/${id(req)}/poste`, { poste: req.body.poste }), '/restaurant/equipe'));
router.post('/personnel/:id/statut', action((req) => api.put(req, `${PERSONNEL}/${id(req)}/statut`,
  { statut: req.body.statut === 'suspendu' ? 'suspendu' : 'actif' }), '/restaurant/equipe'));
router.post('/personnel/:id/mot-de-passe', action((req) => api.put(req, `${PERSONNEL}/${id(req)}/mot-de-passe`, { mot_de_passe: req.body.mot_de_passe }), '/restaurant/equipe'));
router.post('/personnel/:id/supprimer', action((req) => api.delete(req, `${PERSONNEL}/${id(req)}`), '/restaurant/equipe'));
router.get('/livreurs', (req, res) => res.redirect('/restaurant/equipe'));
router.post('/equipe/:id/statut', action((req) => api.put(req, `/restaurants/mon-restaurant/equipe/${id(req)}/statut`,
  { statut: req.body.statut === 'suspendu' ? 'suspendu' : 'actif' }), (req) => req.body.retour === 'dashboard' ? '/restaurant/dashboard' : '/restaurant/equipe'));

// ── Clients ───────────────────────────────────────────────────────────────
router.get('/clients', page('restaurant/clients', async (req) => {
  const c = await api.get(req, '/restaurants/mon-restaurant/clients');
  return { title: 'Clients', page: 'clients', clients: c.data || [] };
}));

// ── Réclamations ──────────────────────────────────────────────────────────
router.get('/reclamations', page('restaurant/reclamations', async (req) => {
  const r = await api.get(req, '/reclamations/restaurant');
  return { title: 'Réclamations', page: 'reclamations', reclamations: r.data || [] };
}));
router.post('/reclamations/:id/repondre', action((req) => api.put(req, `/reclamations/restaurant/${id(req)}/repondre`,
  { reponse: req.body.reponse, statut: req.body.statut }), '/restaurant/reclamations'));

// ── Statistiques ──────────────────────────────────────────────────────────
router.get('/statistiques', page('restaurant/statistiques', async (req) => {
  const s = await api.get(req, '/restaurants/mon-restaurant/stats');
  return { title: 'Statistiques', page: 'statistiques', stats: s.data || {} };
}));

// ── Événements ────────────────────────────────────────────────────────────
router.get('/evenements', page('restaurant/evenements', async (req) => {
  const r = await api.get(req, '/evenements/restaurant/mes-evenements');
  return { title: 'Événements', page: 'evenements', evenements: r.data || [], types: ['brunch', 'soiree', 'match', 'buffet', 'concert', 'autre'] };
}));
router.post('/evenements', upload.single('image'), verifierCsrf, action((req) => {
  const { type, titre, description, date_evenement, heure_debut, heure_fin, prix_entree, capacite_max } = req.body;
  return api.post(req, '/evenements/restaurant',
    { type, titre, description, date_evenement, heure_debut, heure_fin, prix_entree, capacite_max }, { image: req.file });
}, '/restaurant/evenements'));
router.post('/evenements/:id/publier', action((req) => api.put(req, `/evenements/restaurant/${id(req)}/publier`, { publie: req.body.publie === '1' }), '/restaurant/evenements'));
router.post('/evenements/:id/supprimer', action((req) => api.delete(req, `/evenements/restaurant/${id(req)}`), '/restaurant/evenements'));

// ── Promotions ────────────────────────────────────────────────────────────
router.get('/promotions', page('restaurant/promotions', async (req) => {
  const [p, m] = await Promise.all([api.get(req, '/promotions/restaurant'), api.get(req, '/restaurants/mon-restaurant/menus')]);
  return { title: 'Promotions', page: 'promotions', promotions: p.data || [], menus: m.data || [] };
}));
router.post('/promotions', action((req) => {
  const { titre, description, type, valeur, code_promo, menu_id, commande_min, date_debut, date_fin, limite_utilisations } = req.body;
  return api.post(req, '/promotions/restaurant', { titre, description, type, valeur, code_promo, menu_id, commande_min, date_debut, date_fin, limite_utilisations });
}, '/restaurant/promotions'));
router.post('/promotions/:id/statut', action((req) => api.put(req, `/promotions/restaurant/${id(req)}/statut`, { statut: req.body.statut }), '/restaurant/promotions'));
router.post('/promotions/:id/supprimer', action((req) => api.delete(req, `/promotions/restaurant/${id(req)}`), '/restaurant/promotions'));

// ── Publicités ────────────────────────────────────────────────────────────
router.get('/publicites', page('restaurant/publicites', async (req) => {
  const [p, t] = await Promise.all([api.get(req, '/restaurants/mon-restaurant/publicites'), api.get(req, '/restaurants/mon-restaurant/publicites/tarifs')]);
  return { title: 'Publicités', page: 'publicites', publicites: p.data || [], tarif: t.data?.publicite_jour || 0 };
}));
router.post('/publicites', upload.single('image'), verifierCsrf, action((req) => {
  const { annonceur, type, titre, description, date_debut, date_fin } = req.body;
  return api.post(req, '/restaurants/mon-restaurant/publicites', { annonceur, type, titre, description, date_debut, date_fin }, { image: req.file });
}, '/restaurant/publicites'));
router.get('/publicites/recus/:id', recu((n) => `/restaurants/mon-restaurant/paiements/${n}/recu`, '/restaurant/publicites'));
router.get('/abonnement/recus/:id', recu((n) => `/restaurants/mon-restaurant/paiements/${n}/recu`, '/restaurant/abonnement'));
router.post('/publicites/:id/supprimer', action((req) => api.delete(req, `/restaurants/mon-restaurant/publicites/${id(req)}`), '/restaurant/publicites'));

// ── Paramètres et abonnement ──────────────────────────────────────────────
router.get('/parametres', page('restaurant/parametres', async (req) => {
  const r = await api.get(req, '/restaurants/mon-restaurant');
  return { title: 'Paramètres', page: 'parametres', restaurant: r.data || {} };
}));
router.post('/parametres', upload.single('logo'), verifierCsrf, action((req) => {
  const { nom, description, adresse, telephone, email, latitude, longitude } = req.body;
  const donnees = { nom, description, adresse, telephone, email };
  if (latitude && longitude) Object.assign(donnees, { latitude, longitude });
  return api.put(req, '/restaurants/mon-restaurant', donnees, { logo: req.file });
}, '/restaurant/parametres'));
router.get('/mon-compte', (req, res) => res.render('restaurant/mon-compte', { title: 'Mon compte', page: 'mon-compte' }));
router.post('/mot-de-passe', async (req, res, next) => {
  const defaut = req.session.user.role === 'personnel' ? '/restaurant/mon-compte' : '/restaurant/parametres';
  try {
    const { ancien, nouveau, confirmation } = req.body;
    if (nouveau !== confirmation) { req.flash('error', 'Les deux nouveaux mots de passe sont différents'); return retour(req, res, defaut); }
    const r = await api.put(req, '/auth/password', { ancien_mot_de_passe: ancien, nouveau_mot_de_passe: nouveau });
    if (req.sessionExpiree) return expirer(req, res);
    const premiere = r.success && req.session.user.mot_de_passe_provisoire;
    if (r.success) {
      req.session.token = r.data.token;
      req.session.user = { ...req.session.user, mot_de_passe_provisoire: false };
    }
    req.flash(r.success ? 'success' : 'error', r.message);
    return premiere ? res.redirect(accueil(req.session.user)) : retour(req, res, defaut);
  } catch (e) { return next(e); }
});
router.get('/abonnement', page('restaurant/abonnement', async (req) => {
  const [r, p, t] = await Promise.all([api.get(req, '/restaurants/mon-restaurant'), api.get(req, '/restaurants/mon-restaurant/paiements'), api.get(req, '/restaurants/mon-restaurant/publicites/tarifs')]);
  return { title: 'Abonnement', page: 'abonnement', restaurant: r.data || {}, paiements: (p.data || []).filter(x => x.type === 'abonnement'), tarif: t.data?.premium_mois || 0 };
}));

module.exports = router;
