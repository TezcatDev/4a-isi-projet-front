# 4a-isi-projet-front

Application web de **menu à la semaine avec système de réservation** réalisée pour le BDE dans le cadre d'un projet 4A d'ISI. CE dépot contient de le **front end** développé en **HTML / CSS / JavaScript**, conçu de manière accessible (ARIA) et connecté a l'API backend.

L'ensemble des autres dépots du projet est disponible sur Github:

* Back-end (API python / FastAPI): https://github.com/TezcatDev/4a-isi-projet-back
* Base de données (Schéma & scripts) : https://github.com/TezcatDev/4a-isi-projet-db

## Lancer le front

Assurez vous d'abord que le **back-end** est bien lancé (par default sur `http://localhost:3000/api`)

```bash
# Option 1 : Avec l'extension live Server sur VS Code 

# Option 2 : Vie un serveur local Python
python -m http.server 8000
```

Ouvrez ensuite  votre navigateur a l'adresse indiquée (ex : `http://127.0.01:5500` ou `http://localhost:8000`).

## Convention de commits (Gitmoji)

| 🎉 | `:tada:` | Début du projet / premier commit |
| ✨ | `:sparkles:` | Nouvelle fonctionnalité (page, modal, panier...) |
| 🐛 | `:bug:` | Correction de bug |
| 🚑 | `:ambulance:` | Correctif urgent |
| ♻️ | `:recycle:` | Refactorisation (même comportement, code plus propre) |
| 🎨 | `:art:` | Structure ou formatage du code |
| 📝 | `:memo:` | Documentation (README, commentaires) |
| ♿️ | `:wheelchair:` | Accessibilité (attributs ARIA, navigation clavier) |
| 🔒 | `:lock:` | Sécurité (gestion connexion / inscription) |
| ✅ | `:white_check_mark:` | Ajout ou mise à jour de tests |
| 🔧 | `:wrench:` | Configuration (URL API, etc.) |
| ➕ | `:heavy_plus_sign:` | Ajout d'une dépendance ou ressource |
| ⬆️ | `:arrow_up:` | Mise à jour d'une dépendance |
| 🔥 | `:fire:` | Suppression de code ou de fichiers |
| 🚚 | `:truck:` | Déplacement ou renommage de fichiers |
| 🙈 | `:see_no_evil:` | Modification du `.gitignore` |
| 💄 | `:lipstick:` | Style / interface (CSS, responsive, animations) |
| 🚧 | `:construction:` | Travail en cours |
| 🔀 | `:twisted_rightwards_arrows:` | Fusion de branches |