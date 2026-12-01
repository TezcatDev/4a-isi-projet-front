// *************************************
// Administration : comptes utilisateurs
// *************************************

let userName = sessionStorage.getItem('userName');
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
    effacerSessionStorage();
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
        const action = bloquer ? 'block' : 'unblock';
        await appel(`${ROUTES.users}/${u.id}/${action}`, { method: 'POST' });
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
