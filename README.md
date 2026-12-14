# MATAMANI Web

Espace web des restaurants et de l'administration MATAMANI (Express + EJS).
Le site ne contient aucune base de données : toutes les données passent par l'API MATAMANI.

## Lancer en local

```bash
npm install
cp .env.example .env   # puis remplir API_URL, WS_URL et SESSION_SECRET
npm start              # http://localhost:3000
```

L'API doit tourner (par défaut sur `http://localhost:4000`).

## Déployer sur Vercel

Vercel détecte Express automatiquement (`server.js`) : aucune configuration n'est nécessaire.
Les fichiers de `public/` sont servis par le CDN de Vercel.

1. Importer ce dépôt sur https://vercel.com/new (ou `vercel` puis `vercel --prod` en ligne de commande).
2. Dans **Settings → Environment Variables**, ajouter :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `API_URL` | adresse publique de l'API, en HTTPS, terminée par `/api` |
| `WS_URL` | adresse temps réel de l'API, en `wss://…/ws` |
| `API_PUBLIC_URL` | adresse de l'API pour les images (facultatif : `API_URL` sans `/api`) |
| `SESSION_SECRET` | 48 octets aléatoires : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CONTACT_EMAIL` | adresse de contact affichée dans les pages légales |
| `LEGAL_SOCIETE` | nom de la société (pages légales) |

3. Redéployer après avoir ajouté les variables.

Côté API, ajouter l'adresse du site Vercel dans `CORS_ORIGINS`.

### Particularités liées à Vercel

- **Sessions** : stockées dans un cookie chiffré (`middleware/session.js`), car chaque requête peut être
  servie par une instance différente. Changer `SESSION_SECRET` déconnecte tout le monde.
  À la déconnexion, l'API invalide le jeton : une copie de l'ancien cookie ne permet plus d'accéder au site.
- **Images envoyées** : 4 Mo maximum (Vercel limite le corps d'une requête à 4,5 Mo).
- **Temps réel** (`/evenements`) : les connexions longues sont coupées par Vercel au bout d'un moment ;
  le navigateur se reconnecte automatiquement.

## Pages publiques

Exigées par Google Play et l'App Store, à indiquer dans les fiches des applications :

- `/confidentialite` : politique de confidentialité
- `/conditions` : conditions d'utilisation
- `/suppression-compte` : suppression du compte
