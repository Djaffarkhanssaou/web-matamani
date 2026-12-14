// Session stockée dans un cookie chiffré (AES-256-GCM), sans mémoire côté serveur.
// Nécessaire sur Vercel : chaque requête peut être servie par une instance différente,
// une session en mémoire y serait perdue au hasard.
// Même interface que express-session pour le reste du site : req.session.xxx, regenerate, destroy, save.
const crypto = require('crypto');

const TAILLE_MAX = 3800; // Les navigateurs refusent les cookies de plus de 4 Ko

function sessionCookie({ name, secret, maxAge, secure = false, sameSite = 'lax' }) {
  const cle = crypto.createHash('sha256').update(String(secret)).digest();

  const chiffrer = (donnees) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', cle, iv);
    const corps = Buffer.concat([c.update(JSON.stringify(donnees), 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), corps]).toString('base64url');
  };

  const dechiffrer = (valeur) => {
    try {
      const b = Buffer.from(valeur, 'base64url');
      if (b.length < 29) return null;
      const d = crypto.createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      const donnees = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
      if (!donnees || typeof donnees !== 'object' || !(donnees._exp > Date.now())) return null;
      delete donnees._exp;
      return donnees;
    } catch {
      return null; // cookie modifié, ancien secret ou format inconnu : session vide
    }
  };

  const lireCookie = (req) => {
    const entete = req.headers.cookie || '';
    for (const morceau of entete.split(';')) {
      const i = morceau.indexOf('=');
      if (i > 0 && morceau.slice(0, i).trim() === name) return morceau.slice(i + 1).trim();
    }
    return null;
  };

  const attributs = (expire) => [
    'Path=/', 'HttpOnly', `SameSite=${sameSite[0].toUpperCase()}${sameSite.slice(1)}`, secure ? 'Secure' : null,
    expire ? 'Max-Age=0' : `Max-Age=${Math.floor(maxAge / 1000)}`,
  ].filter(Boolean).join('; ');

  const ajouterCookie = (res, valeur) => {
    const existants = res.getHeader('Set-Cookie');
    const liste = existants ? [].concat(existants).filter(c => !c.startsWith(`${name}=`)) : [];
    res.setHeader('Set-Cookie', [...liste, valeur]);
  };

  return (req, res, next) => {
    const brut = lireCookie(req);
    let detruite = false;

    const creer = (donnees) => {
      const s = { ...donnees };
      Object.defineProperties(s, {
        regenerate: { value: (cb) => { req.session = creer({}); if (cb) cb(); } },
        destroy: { value: (cb) => { detruite = true; req.session = creer({}); if (cb) cb(); } },
        save: { value: (cb) => { if (cb) cb(); } },
      });
      return s;
    };
    req.session = creer((brut && dechiffrer(brut)) || {});

    // Le cookie est écrit juste avant l'envoi des en-têtes, avec l'état final de la session
    const writeHead = res.writeHead;
    res.writeHead = function (...args) {
      const vide = Object.keys(req.session).length === 0;
      if (detruite || vide) {
        if (brut) ajouterCookie(res, `${name}=; ${attributs(true)}`);
      } else {
        const valeur = chiffrer({ ...req.session, _exp: Date.now() + maxAge }); // expiration glissante
        if (valeur.length > TAILLE_MAX) console.error(`Session trop volumineuse (${valeur.length} caractères) : non enregistrée`);
        else ajouterCookie(res, `${name}=${valeur}; ${attributs(false)}`);
      }
      return writeHead.apply(this, args);
    };
    next();
  };
}

module.exports = { sessionCookie };
