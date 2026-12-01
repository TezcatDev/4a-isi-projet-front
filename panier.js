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
const QUANTITE_MAX = 20; // Maximum par article dans le panier (limité aussi par le stock)

const $ = (id) => document.getElementById(id);
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []);

// Prix : l'API travaille en centimes, l'affichage en euros
const formatPrice = (centimes) => EUR.format(centimes / 100);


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

let panier = chargerPanier(); // {cle, type ('product' ou 'menu'), id, name, price, stock, quantity}
let userName = sessionStorage.getItem('userName');

// Charge et filtre le panier enregistré sans le stockage
function chargerPanier() {
    try {
        const sauvegarde = JSON.parse(localStorage.getItem('panier')) || [];
        // On ignore un ancien panier enregistré avec d'anciens noms de champs
        return sauvegarde.filter((l) => 'name' in l && 'price' in l && 'quantity' in l && 'stock' in l);
    }
    catch {
        return [];
    }
}

// Sauvegarde le panier dans le stockage local sans planter si le stockage est indisponible 
function sauverPanier() {
    try {
        localStorage.setItem('panier', JSON.stringify(panier));
    }
    catch {
        /* stockage indisponible */
    }
}

// *******
// Panier
// *******

// Sauvegarde la panier, maj du badge, le total et l'affichage des lignes de paniers
function majPanierPage() {
    sauverPanier();
    const nb = panier.reduce((s, l) => s + l.quantity, 0);
    const total = panier.reduce((s, l) => s + l.quantity * l.price, 0); // en centimes
    $('badge-panier').textContent = nb;

    // Panier vide : on montre le message. Panier rempli : on montre la liste, le total et les boutons.
    const vide = panier.length === 0;
    $('panier-vide').hidden = !vide;
    $('list-panier').hidden = vide;
    $('panier-total-ligne').hidden = vide;
    $('panier-actions').hidden = vide;
    $('panier-total').textContent = formatPrice(total);

    $('list-panier').replaceChildren(...panier.map((l) => {
        const li = document.createElement('li');
        li.className = 'ligne-panier';
        li.innerHTML = `
        <div><div class="name"></div><div class="type"></div></div>
        <div class="quantity-ctrl">
            <button type="button" data-action="moins" aria-label="Diminuer la quantité">&minus;</button>
            <output></output>
            <button type="button" data-action="plus" aria-label="Augmenter la quantité">+</button>
        </div>
        <div class="price"></div>
        `;
        li.querySelector('.name').textContent = l.name;
        li.querySelector('.type').textContent = l.type === 'menu' ? 'Menu' : 'Produit';
        li.querySelector('output').textContent = l.quantity;
        li.querySelector('.price').textContent = formatPrice(l.quantity * l.price);
        li.querySelectorAll('button').forEach((b) => {
            b.dataset.cle = l.cle;
        });
        return li;
    }));
}

$('list-panier').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-action]');
    if (!b) {
        return;
    }
    const ligne = panier.find((l) => l.cle === b.dataset.cle);
    if (!ligne) {
        return;
    }
    if (b.dataset.action === 'plus' && ligne.quantity >= Math.min(QUANTITE_MAX, ligne.stock)) {
        toast(`Stock limité : ${Math.min(QUANTITE_MAX, ligne.stock)} maximum`);
        return;
    }
    ligne.quantity += b.dataset.action === 'plus' ? 1 : -1;
    if (ligne.quantity <= 0) {
        panier = panier.filter((l) => l !== ligne);
    }
    majPanierPage();
});

$('btn-vider').addEventListener('click', () => {
    panier = [];
    majPanierPage();
});

$('btn-valider').addEventListener('click', async () => {
    if (!userName) {
        toast('Connectez-vous depuis le catalogue pour valider votre commande');
        return;
    }

    const bouton = $('btn-valider');
    bouton.disabled = true;
    try {
        // On envoie seulement l'id et la quantité (tables orders_product et orders_menu),
        // le serveur recalcule les prix lui même
        await appel(ROUTES.orders, {
            method: 'POST',
            corps: {
                products: panier.filter((l) => l.type === 'product').map((l) => ({ id_product: l.id, quantity: l.quantity })),
                menus: panier.filter((l) => l.type === 'menu').map((l) => ({ id_menu: l.id, quantity: l.quantity }))
            }
        });
        panier = [];
        majPanierPage();
        toast('Commande envoyée, merci !');
    }
    catch (err) {
        toast(err.message);
    }
    finally {
        bouton.disabled = false;
    }
});

// Sur cette page, la déconnexion ne dépend pas des fenêtres du catalogue.
// Efface les infos de session en mémoire et dans sessionStorage
function finSession() {
    userName = null;
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
}

majPanierPage();
