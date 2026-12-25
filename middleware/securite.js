const crypto = require('crypto');

const comparer = (a, b) => {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

const erreurCsrf = () => {
  const e = new Error('Jeton CSRF invalide');
  e.code = 'EBADCSRFTOKEN';
  return e;
};

// Protection CSRF par jeton de session (synchronizer token).
// Les formulaires avec image (multipart) sont vérifiés après lecture du corps, via verifierCsrf :
// seules les routes ci-dessous, qui appellent verifierCsrf, acceptent ce format. Partout ailleurs il est refusé,
// sinon il suffirait d'envoyer un formulaire multipart pour éviter le contrôle.
const ROUTES_MULTIPART = /^\/(auth\/register|admin\/publicites|restaurant\/(menus(\/\d+\/modifier)?|evenements|publicites|parametres))$/;

const csrf = (req, res, next) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  res.locals.csrf = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.is('multipart/form-data') && ROUTES_MULTIPART.test(req.path)) return next();
  const recu = req.body?._csrf || req.headers['x-csrf-token'];
  return comparer(recu, req.session.csrf) ? next() : next(erreurCsrf());
};

const verifierCsrf = (req, res, next) => {
  const recu = req.body?._csrf || req.headers['x-csrf-token'];
  return comparer(recu, req.session.csrf) ? next() : next(erreurCsrf());
};

// Redirection vers la page précédente, uniquement si elle appartient au site
const retour = (req, res, defaut) => {
  const ref = req.get('Referer') || '';
  const origine = `${req.protocol}://${req.get('host')}`;
  return res.redirect(ref.startsWith(origine + '/') ? ref.slice(origine.length) : defaut);
};

module.exports = { csrf, verifierCsrf, retour };
