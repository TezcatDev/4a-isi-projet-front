// *************************************
// Configuration de l'API et des routes 
// *************************************

const API_URL = 'http://127.0.0.1:8000';
const ROUTES = {
    me: '/me',                      // GET -> {id, username, is_admin, is_blocked}
    users: '/users'                 // GET liste, PATCH /{id}/block {is_blocked} (PAS ENCORE CRÉÉES côté API)
}

const MDP_LONGUEUR_MIN = 8;

// *******
// Outils
// *******

const $ = (id) => document.getElementById(id);

let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
}

// Messages d'erreur de l'API (en anglais) traduits pour l'utilisateur
const TRADUCTIONS = {
    'Username/pw unacceptable': 'Nom d’utilisateur ou mot de passe incorrect.',
    'This account is blocked': 'Ce compte est bloqué.',
    'Username already taken': 'Ce nom d’utilisateur est déjà pris.',
    'Wrong current password': 'Le mot de passe actuel est incorrect.'
};

// FastAPI renvoie les erreurs dans "detail" : un texte, ou une liste pour les erreurs de validation (422)
function messageErreur(donnees, statut) {
    const detail = donnees?.detail;
    if (typeof detail === 'string') {
        return TRADUCTIONS[detail] ?? detail;
    }
    if (Array.isArray(detail) && detail.length) {
        return detail.map((d) => d.msg).join(' ');
    }
    return donnees?.message || `Erreur ${statut}`;
}

// Appel générique à l'API et renvoie du JSON ou lève une erreur
async function appel(route, { method = 'GET', corps } = {}) {
    const entetes = { 'Content-type': 'application/json' };
    const token = sessionStorage.getItem('token');
    if (token) {
        entetes.Authorization = `Bearer ${token}`;
    }

    let reponse;
    try {
        reponse = await fetch(API_URL + route, {
            method,
            headers: entetes,
            body: corps ? JSON.stringify(corps) : undefined
        });
    }
    catch {
        throw new Error('Serveur injoignable, réessayez plus tard.');
    }

    let donnees = null;
    try {
        donnees = await reponse.json();
    }
    catch {
        /* Réponse sans contenu (par exemple 204) */
    }
    if (!reponse.ok) {
        // Token expiré ou invalide : on déconnecte (sauf pour la connexion elle-même)
        if (reponse.status === 401 && token && route !== ROUTES.connexion) {
            finSession();
            throw new Error('Session expirée, reconnectez-vous.');
        }
        throw new Error(messageErreur(donnees, reponse.status));
    }
    return donnees;
}

// *************************************
// Administration : comptes utilisateurs
// *************************************

const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []);

let userId = null;
let usersCache = [];

// Récupère le profil (dont le rôle admin) avec la route /me
async function chargerProfil() {
    try {
        const profil = await appel(ROUTES.me);
        userName = profil.username;
        userId = profil.id;
        if (!profil.is_admin) {
            document.querySelector('.auth-panel').innerHTML = '<h2>Accès réservé aux administrateurs.</h2><p><a href="index.html">Retour au catalogue</a></p>';
            return false;
        }
        return true;
    }
    catch (err) {
        $('msg-users').textContent = err.message;
        return false;
    }
}

// Pas de route de déconnexion côté API : on efface simplement les informations locales.
function finSession() {
    userName = null;
    userId = null;
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
}

// ****************************************************
// Administration : comptes utilisateurs (blocage / déblocage)
// ****************************************************

// Affiche les comptes utilisateurs avec un bouton bloqué/débloqué
function afficherUsers() {
    if (usersCache.length === 0) {
        const p = document.createElement('p');
        p.textContent = 'Aucun compte.';
        $('users-liste').replaceChildren(p);
        return;
    }

    $('users-liste').replaceChildren(...usersCache.map((u) => {
        const li = document.createElement('li');
        li.className = 'user-ligne';

        const info = document.createElement('div');
        const nom = document.createElement('span');
        nom.className = 'user-name';
        nom.textContent = u.username;
        info.append(nom);
        if (u.is_admin) {
            const e = document.createElement('span');
            e.className = 'etiquette';
            e.textContent = 'Admin';
            info.append(e);
        }
        if (u.is_blocked) {
            const e = document.createElement('span');
            e.className = 'etiquette bloque';
            e.textContent = 'Bloqué';
            info.append(e);
        }

        const bouton = document.createElement('button');
        bouton.type = 'button';
        bouton.className = 'btn-petit' + (u.is_blocked ? '' : ' danger');
        bouton.textContent = u.is_blocked ? 'Débloquer' : 'Bloquer';
        bouton.disabled = u.id === userId; // On ne peut pas bloquer son propre compte
        bouton.addEventListener('click', () => changerBlocage(u));

        li.append(info, bouton);
        return li;
    }));
}

// Charge la liste des utilisateur et l'affiche
async function ouvrirUsers() {
    $('msg-users').textContent = '';
    $('users-liste').replaceChildren();
    try {
        usersCache = liste(await appel(ROUTES.users));
        afficherUsers();
    }
    catch (err) {
        $('msg-users').textContent = err.message;
    }
}

// Bloque/débloque un compte utilisateur et met a jour l'affichage
async function changerBlocage(u) {
    const bloquer = !u.is_blocked;
    if (bloquer && !confirm(`Bloquer le compte « ${u.username} » ? Il ne pourra plus se connecter.`)) {
        return;
    }
    try {
        await appel(`${ROUTES.users}/${u.id}/block`, { method: 'PATCH', corps: { is_blocked: bloquer } });
        u.is_blocked = bloquer;
        $('msg-users').textContent = '';
        afficherUsers();
        toast(bloquer ? `${u.username} est bloqué` : `${u.username} est débloqué`);
    }
    catch (err) {
        $('msg-users').textContent = err.message;
    }
}

// **********
// Démarrage
// **********

if (!sessionStorage.getItem('token')) {
    $('msg-users').textContent = 'Connectez-vous avec un compte administrateur.';
}
else {
    chargerProfil().then((admin) => {
        if (admin) {
            ouvrirUsers();
        }
    });
}
