// Le personnel d'un restaurant (rôle « personnel ») utilise le même espace que le propriétaire, limité aux droits de
// son poste. Ces contrôles choisissent les pages affichées ; c'est l'API qui refuse réellement les actions interdites.
const proprietaire = (user) => !!user && user.role === 'restaurant';
const peut = (user, ...droits) =>
  proprietaire(user) || (!!user && user.role === 'personnel' && droits.some(d => (user.droits || []).includes(d)));

// Première page de chacun après la connexion
const accueil = (user) => {
  if (!user) return '/auth/login';
  if (user.role === 'admin') return '/admin/dashboard';
  if (peut(user, 'tableau_bord')) return '/restaurant/dashboard';
  if (peut(user, 'commandes.gerer', 'commandes.prete')) return '/restaurant/commandes';
  if (peut(user, 'ventes')) return '/restaurant/statistiques';
  if (peut(user, 'plats.voir')) return '/restaurant/menus';
  return '/restaurant/mon-compte';
};

const refuser = (res) => res.status(403).render('erreur', { title: 'Accès refusé', code: 403, message: "Vous n'avez pas accès à cette page." });

const exigerRole = (...roles) => (req, res, next) => {
  if (!req.session.user || !req.session.token) return res.redirect('/auth/login');
  if (!roles.includes(req.session.user.role)) return refuser(res);
  return next();
};

exports.peut = peut;
exports.proprietaire = proprietaire;
exports.accueil = accueil;
exports.requireAuth = (req, res, next) => (req.session.user && req.session.token ? next() : res.redirect('/auth/login'));
exports.requireAdmin = exigerRole('admin');
exports.requireRestaurant = exigerRole('restaurant', 'personnel');
exports.exigerDroit = (...droits) => (req, res, next) => (peut(req.session.user, ...droits) ? next() : refuser(res));
exports.exigerProprietaire = (req, res, next) => (proprietaire(req.session.user) ? next() : refuser(res));
exports.redirectIfLoggedIn = (req, res, next) => (req.session.user ? res.redirect(accueil(req.session.user)) : next());
