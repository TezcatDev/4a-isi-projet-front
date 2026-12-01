// *************************************
// Configuration de l'API et des routes 
// *************************************

const API_URL = 'http://127.0.0.1:8000';
const ROUTES = {
    products: '/products',          // GET liste, POST créer, PATCH /{id} modifier, DELETE /{id}, PATCH /{id}/stock
    menus: '/menus',                // Mêmes routes que les produits (PAS ENCORE CRÉÉES côté API)
    connexion: '/auth/login',       // POST {username, password} -> {access_token, token_type}
    inscription: '/auth/register',  // POST {username} -> {user, generated_password}
    changerMdp: '/auth/change-pw',  // POST {old_password, new_password} -> 204
    me: '/me',                      // GET -> {id, username, is_admin, is_blocked}
    users: '/users',                // GET liste, PATCH /{id}/block {is_blocked} (PAS ENCORE CRÉÉES côté API)
    orders: '/orders'               // POST commande (PAS ENCORE CRÉÉE côté API)
}

const MDP_LONGUEUR_MIN = 8;

// *******
// Outils
// *******

const $ = (id) => document.getElementById(id);

//Permet d'afficher un toast pendant 2.5s
let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
}

// Messages d'erreur de l'API traduits pour l'utilisateur
const TRADUCTIONS = {
    'Username/pw unacceptable': 'Nom d’utilisateur ou mot de passe incorrect.',
    'This account is blocked': 'Ce compte est bloqué.',
    'Username already taken': 'Ce nom d’utilisateur est déjà pris.',
    'Wrong current password': 'Le mot de passe actuel est incorrect.'
};

// Transforme les erreurs de l'api en texte lisible pour l'utilisateur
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
        // Token expiré ou invalide : on déconnecte
        if (reponse.status === 401 && token && route !== ROUTES.connexion) {
            finSession();
            throw new Error('Session expirée, reconnectez-vous.');
        }
        throw new Error(messageErreur(donnees, reponse.status));
    }
    return donnees;
}

// Copie un texte dans le presse-papier 
async function copierTexte(texte, conteneur) {
    try {
        await navigator.clipboard.writeText(texte);
        return true;
    }
    catch {
        const zone = document.createElement('textarea');
        zone.value = texte;
        zone.style.position = 'fixed';
        zone.style.opacity = '0';
        conteneur.append(zone);
        zone.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        }
        catch {
            ok = false;
        }
        zone.remove();
        return ok;
    }
}

// L'API n'indique pas si le mot de passe est encore temporaire.
// En attendant, le navigateur retient les comptes créés ici dont le mot de passe n'a pas été changé.
const CLE_COMPTES_A_CHANGER = 'comptesMdpTemporaire';

// Récupère le comptes qui sont dans le navigateur 
function comptesAChanger() {
    try {
        return JSON.parse(localStorage.getItem(CLE_COMPTES_A_CHANGER)) || []; //Transforme le texte en tableau
    }
    catch {
        return [];
    }
}

//Enregistre la liste comptes dans le stockage local du navigateur
function enregistrerComptesAChanger(comptes) {
    try {
        localStorage.setItem(CLE_COMPTES_A_CHANGER, JSON.stringify(comptes));
    }
    catch {
        /* stockage indisponible */
    }
}

// Ajoute le nom dans la liste des comptes qui doivent changer leur mots de passe
function memoriserMdpTemporaire(name) {
    const comptes = comptesAChanger();
    if (!comptes.includes(name)) {
        comptes.push(name);
        enregistrerComptesAChanger(comptes);
    }
}

//Efface le nom d'un compte puis réecrit la liste 
function oublierMdpTemporaire(name) {
    enregistrerComptesAChanger(comptesAChanger().filter((c) => c !== name));
}

let userName = sessionStorage.getItem('userName');
let registeredName = '';

function afficherZone(id) {
    document.querySelectorAll('.auth-panel').forEach((zone) => {
        zone.hidden = zone.id !== id;
    });
}

function connecter(name, token) {
    userName = name;
    sessionStorage.setItem('userName', name);
    if (token) {
        sessionStorage.setItem('token', token);
    }
}

// Récupère le profil avec la route /me
async function chargerProfil() {
    const profil = await appel(ROUTES.me);
    userName = profil.username;
    sessionStorage.setItem('userName', userName);
    return profil;
}

// Pas de route de déconnexion côté API : on efface simplement les données côté page
function finSession() {
    userName = null;
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
    afficherZone('zone-connexion');
    toast('Vous êtes déconnecté');
}

// --- Connexion ---
// Envoie les données du formulaire au serveur pour connecter l'utilisateur, affiche la bonne page et gère le changement de mot de passe au besoin
function gererConnexion({ formId, nameId, passwordId, msgId, route }) {
    $(formId).addEventListener('submit', async (e) => {
        e.preventDefault(); //bloque le comportemet "normal du navigateur à la soumission du formulaire"
        const name = $(nameId).value.trim();
        const password = $(passwordId).value;
        const message = $(msgId);
        if (!name || !password) {
            message.textContent = 'Renseignez le nom d’utilisateur et le mot de passe.';
            return;
        }

        const bouton = e.submitter;
        if (bouton) {
            bouton.disabled = true;
        }
        message.textContent = '';
        try {
            const reponse = await appel(route, {
                method: 'POST',
                corps: { username: name, password }
            });
            $(formId).reset();
            connecter(name, reponse?.access_token);
            await chargerProfil();

            // Première connexion : l'API peut l'indiquer (must_change_password), sinon on se base sur ce navigateur
            if (reponse?.must_change_password || comptesAChanger().includes(name)) {
                sessionStorage.setItem('doitChangerMdp', '1');
                afficherZone('zone-mdp');
            }
            else {
                $('nom-connecte').textContent = `Vous êtes connecté en tant que ${userName}.`;
                afficherZone('zone-connecte');
                toast('Connexion réussie');
            }
        }
        catch (err) {
            message.textContent = err.message;
        }
        finally {
            if (bouton) {
                bouton.disabled = false;
            }
        }
    });
}

gererConnexion({ formId: 'form-connexion', nameId: 'connexion-name', passwordId: 'connexion-mdp', msgId: 'msg-connexion', route: ROUTES.connexion });

// --- Inscription : le serveur génère le mot de passe (generated_password) et on l'affiche une seule fois ---
// Gère l'inscription de l'utilisateur et affiche le mdp temporaire
$('form-inscription').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('inscription-name').value.trim();
    const message = $('msg-inscription');
    if (!name) {
        message.textContent = 'Renseignez le nom d’utilisateur.';
        return;
    }

    const bouton = e.submitter;
    if (bouton) {
        bouton.disabled = true;
    }

    message.textContent = '';
    try {
        const reponse = await appel(ROUTES.inscription, {
            method: 'POST',
            corps: { username: name }
        });

        $('mdp-genere').textContent = reponse.generated_password;
        registeredName = name;
        memoriserMdpTemporaire(name);
        $('form-inscription').reset();
        afficherZone('inscription-resultat');
    }
    catch (err) {
        message.textContent = err.message;
    }
    finally {
        if (bouton) {
            bouton.disabled = false;
        }
    }
});

$('btn-copier-mdp').addEventListener('click', async () => {
    const ok = await copierTexte($('mdp-genere').textContent, $('inscription-resultat'));
    toast(ok ? 'Mot de passe copié' : 'Copie impossible, notez le mot de passe à la main');
});

$('btn-aller-connexion').addEventListener('click', () => {
    $('connexion-name').value = registeredName;
    afficherZone('zone-connexion');
    $('connexion-mdp').focus();
});

$('btn-vers-inscription').addEventListener('click', () => {
    afficherZone('zone-inscription');
});

$('btn-vers-connexion').addEventListener('click', () => {
    afficherZone('zone-connexion');
});

// --- Changement de mot de passe (obligatoire à la première connexion) ---
$('form-mdp').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ancien = $('mdp-ancien').value;
    const nouveau = $('mdp-nouveau').value;
    const confirmation = $('mdp-confirmation').value;
    const message = $('msg-mdp');

    if (!ancien || !nouveau || !confirmation) {
        message.textContent = 'Remplissez tous les champs.';
        return;
    }
    if (nouveau.length < MDP_LONGUEUR_MIN) {
        message.textContent = `Le nouveau mot de passe doit faire au moins ${MDP_LONGUEUR_MIN} caractères.`;
        return;
    }
    if (nouveau !== confirmation) {
        message.textContent = 'La confirmation ne correspond pas au nouveau mot de passe.';
        return;
    }
    if (nouveau === ancien) {
        message.textContent = 'Le nouveau mot de passe doit être différent du mot de passe temporaire.';
        return;
    }

    const bouton = e.submitter;
    if (bouton) {
        bouton.disabled = true;
    }
    message.textContent = '';
    try {
        await appel(ROUTES.changerMdp, {
            method: 'POST',
            corps: { old_password: ancien, new_password: nouveau }
        });
        oublierMdpTemporaire(userName);
        sessionStorage.removeItem('doitChangerMdp');
        $('form-mdp').reset();
        $('nom-connecte').textContent = `Vous êtes connecté en tant que ${userName}.`;
        afficherZone('zone-connecte');
        toast('Mot de passe modifié');
    }
    catch (err) {
        message.textContent = err.message;
    }
    finally {
        if (bouton) {
            bouton.disabled = false;
        }
    }
});

$('btn-mdp-deconnexion').addEventListener('click', finSession);
$('btn-deconnexion').addEventListener('click', finSession);

// Si une session existe déjà, on vérifie le profil avant d'afficher l'état du compte.
if (sessionStorage.getItem('token')) {
    chargerProfil().then(() => {
        if (sessionStorage.getItem('doitChangerMdp') === '1') {
            afficherZone('zone-mdp');
        }
        else {
            $('nom-connecte').textContent = `Vous êtes connecté en tant que ${userName}.`;
            afficherZone('zone-connecte');
        }
    }).catch(() => {
        afficherZone('zone-connexion');
    });
}
