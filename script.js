// *************************************
// Configuration de l'API et des routes
// **************************************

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
const QUANTITE_MAX = 20; // Maximum par article dans le panier (limité aussi par le stock)

// Messages d'erreur de l'API (en anglais) traduits pour l'utilisateur
const TRADUCTIONS = {
    'Username/pw unacceptable': 'Nom d’utilisateur ou mot de passe incorrect.',
    'This account is blocked': 'Ce compte est bloqué.',
    'Username already taken': 'Ce nom d’utilisateur est déjà pris.',
    'Wrong current password': 'Le mot de passe actuel est incorrect.'
};

// ***********************************
// Outils d'affichage et de formatage
// ***********************************

const $ = (id) => document.getElementById(id); // Créer un raccourci pour ne pas écrire à chaque fois : document.getElementById
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }); // Formate le nombre en euro 
const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []); //Normalise un tableau a partir d'une reponse de l'API
const formatPrice = (centimes) => EUR.format(centimes / 100);
const routeDe = (type) => (type === 'menu' ? ROUTES.menus : ROUTES.products);
const commandable = (item) => item.available && item.stock > 0; // Indique si un article est diponible ou non

//Renvoie l'état de l'article (dispo, pas dispo)
function libelleStatut(item) {
    if (!item.available) return 'Indisponible';
    return item.stock > 0 ? 'Disponible' : 'Rupture de stock';
}

//Fonction qui convertit un prix en euro en centimes
function eurosVersCentimes(texte) {
    const propre = String(texte).trim().replace(',', '.');
    if (propre === '') return null;
    const valeur = Number(propre);
    if (!Number.isFinite(valeur) || valeur < 0) return null;
    return Math.round(valeur * 100);
}

const centimesVersEuros = (centimes) => (centimes / 100).toFixed(2).replace('.', ',');

//Normalise les produits pour les mettre dans les cartes
function normaliser(item) {
    return {
        id: item.id,
        name: item.name,
        description: item.description ?? '',
        price: Number(item.price),
        stock: Number(item.quantity ?? 0),
        available: item.available !== false,
        composition: item.products ?? []
    };
}

// Affiche un toast qui reste 2.5s
let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
}

//Copie le texte dans le presse papier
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

function initialiserDialogues() {
    document.querySelectorAll('[data-fermer]').forEach((b) => {
        b.addEventListener('click', () => b.closest('dialog').close());
    });

    document.querySelectorAll('[data-vers]').forEach((b) => {
        b.addEventListener('click', () => {
            b.closest('dialog').close();
            $(b.dataset.vers).showModal();
        });
    });

    document.querySelectorAll('dialog').forEach((d) => {
        d.addEventListener('click', (e) => {
            if (e.target === d && !d.hasAttribute('data-obligatoire')) {
                d.close();
            }
        });
    });
}

// *******************************
// Session, stockage et appels API
// *******************************

//Renvoie le message d'erreur de l'API et le traduit pour l'utilisateur
function messageErreur(donnees, statut) {
    const detail = donnees?.detail;
    if (typeof detail === 'string') return TRADUCTIONS[detail] ?? detail;
    if (Array.isArray(detail) && detail.length) return detail.map((d) => d.msg).join(' ');
    return donnees?.message || `Erreur ${statut}`;
}

// Efface le stockage de la seesion
function effacerSessionStorage() {
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
}

// Simplifie les appels vers l'API
async function appel(route, { method = 'GET', corps } = {}) {
    const entetes = { 'Content-type': 'application/json' };
    const token = sessionStorage.getItem('token');
    if (token) entetes.Authorization = `Bearer ${token}`;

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
        if (reponse.status === 401 && token && route !== ROUTES.connexion) {
            if (typeof finSession === 'function') finSession();
            else effacerSessionStorage();
            throw new Error('Session expirée, reconnectez-vous.');
        }
        throw new Error(messageErreur(donnees, reponse.status));
    }
    return donnees;
}

async function recupererProfil() {
    if (!sessionStorage.getItem('token')) return null;
    try {
        return await appel(ROUTES.me);
    }
    catch {
        return null;
    }
}

//Récupère le panier enregistré dans le stockage local et l'affiche sous forme de tableau 
function chargerPanier() {
    try {
        const sauvegarde = JSON.parse(localStorage.getItem('panier')) || [];
        return sauvegarde.filter((l) => 'name' in l && 'price' in l && 'quantity' in l && 'stock' in l);
    }
    catch {
        return [];
    }
}

//Enregistre le panier dans le stockage local en le convertissant en JSON
function sauverPanier(panier) {
    try {
        localStorage.setItem('panier', JSON.stringify(panier));
    }
    catch {
        /* stockage indisponible */
    }
}
