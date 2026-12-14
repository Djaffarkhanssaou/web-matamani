const exigerRole = (role) => (req, res, next) => {
  if (!req.session.user || !req.session.token) return res.redirect('/auth/login');
  if (req.session.user.role !== role) return res.status(403).render('erreur', { title: 'Accès refusé', code: 403, message: "Vous n'avez pas accès à cette page." });
  return next();
};

exports.requireAuth = (req, res, next) => (req.session.user && req.session.token ? next() : res.redirect('/auth/login'));
exports.requireAdmin = exigerRole('admin');
exports.requireRestaurant = exigerRole('restaurant');
exports.redirectIfLoggedIn = (req, res, next) => {
  if (req.session.user) return res.redirect(req.session.user.role === 'admin' ? '/admin/dashboard' : '/restaurant/dashboard');
  return next();
};
