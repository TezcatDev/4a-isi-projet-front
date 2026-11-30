// *************************************
// Configuration de l'API et des routes
// *************************************

const API_URL = 'http://127.0.0.1:8000';
const ROUTES = {
    orders: '/orders'               // POST commande (PAS ENCORE CRÉÉE côté API)
};

const $ = (id) => document.getElementById(id);
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const formatPrice = (centimes) => EUR.format(centimes / 100);

let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
}

// Messages d'erreur de l'API.
function messageErreur(donnees, statut) {
    const detail = donnees?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length) return detail.map((d) => d.msg).join(' ');
    return donnees?.message || `Erreur ${statut}`;
}

// Appel générique à l'API et renvoie du JSON ou lève une erreur.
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
        if (reponse.status === 401 && token) {
            sessionStorage.removeItem('token');
            sessionStorage.removeItem('userName');
            sessionStorage.removeItem('doitChangerMdp');
            throw new Error('Session expirée, reconnectez-vous.');
        }
        throw new Error(messageErreur(donnees, reponse.status));
    }
    return donnees;
}

function chargerPanier() {
    try {
        const sauvegarde = JSON.parse(localStorage.getItem('panier')) || [];
        return sauvegarde.filter((l) => 'name' in l && 'price' in l && 'quantity' in l && 'stock' in l);
    }
    catch {
        return [];
    }
}

function sauverPanier(panier) {
    try {
        localStorage.setItem('panier', JSON.stringify(panier));
    }
    catch {
        /* stockage indisponible */
    }
}

let panier = chargerPanier();

function afficherCommande() {
    const vide = panier.length === 0;
    $('commande-vide').hidden = !vide;
    $('commande-liste').hidden = vide;
    $('commande-total-ligne').hidden = vide;
    $('btn-confirmer').disabled = vide || !sessionStorage.getItem('token');

    const total = panier.reduce((s, l) => s + l.quantity * l.price, 0);
    $('commande-total').textContent = formatPrice(total);

    $('commande-liste').replaceChildren(...panier.map((l) => {
        const li = document.createElement('li');
        li.className = 'ligne-panier';

        const nom = document.createElement('div');
        nom.className = 'name';
        nom.textContent = l.name;

        const type = document.createElement('div');
        type.className = 'type';
        type.textContent = l.type === 'menu' ? 'Menu' : 'Produit';

        const quantite = document.createElement('div');
        quantite.className = 'quantity-ctrl';
        quantite.textContent = `Quantité : ${l.quantity}`;

        const prix = document.createElement('div');
        prix.className = 'price';
        prix.textContent = formatPrice(l.quantity * l.price);

        li.append(nom, type, quantite, prix);
        return li;
    }));
}

$('btn-confirmer').addEventListener('click', async () => {
    if (!sessionStorage.getItem('token')) {
        $('msg-commande').textContent = 'Connectez-vous pour valider votre commande.';
        return;
    }
    if (panier.length === 0) {
        $('msg-commande').textContent = 'Votre panier est vide.';
        return;
    }

    const bouton = $('btn-confirmer');
    bouton.disabled = true;
    $('msg-commande').textContent = '';
    try {
        // On envoie seulement l'id et la quantité : le serveur recalcule les prix lui-même.
        await appel(ROUTES.orders, {
            method: 'POST',
            corps: {
                products: panier.filter((l) => l.type === 'product').map((l) => ({ id_product: l.id, quantity: l.quantity })),
                menus: panier.filter((l) => l.type === 'menu').map((l) => ({ id_menu: l.id, quantity: l.quantity }))
            }
        });
        panier = [];
        sauverPanier(panier);
        afficherCommande();
        toast('Commande envoyée, merci !');
        $('msg-commande').textContent = 'Votre commande a bien été envoyée.';
    }
    catch (err) {
        $('msg-commande').textContent = err.message;
    }
    finally {
        bouton.disabled = panier.length === 0 || !sessionStorage.getItem('token');
    }
});

if (!sessionStorage.getItem('token')) {
    $('msg-commande').textContent = 'Vous devez être connecté pour confirmer votre commande.';
}
afficherCommande();
