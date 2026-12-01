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

// Route de la ressource selon le type : 'product' ou 'menu'
const routeDe = (type) => (type === 'menu' ? ROUTES.menus : ROUTES.products);

// Fonction qui normalise les produits / menus (tables Product et Menu) pour faire la mise en page
function normaliser(item) {
    return {
        id: item.id,
        name: item.name,
        description: item.description ?? '',

        // price est un int en base : ce sont des CENTIMES (650 = 6,50 €)
        price: Number(item.price),

        // Colonne quantity de la BDD : stock disponible. Nommé "stock" ici pour ne pas
        // le confondre avec la quantité choisie par le client (variable quantity)
        stock: Number(item.quantity ?? 0),

        // Product a une colonne available. Menu n'en a pas : on considère alors qu'il est disponible
        available: item.available !== false,

        // Pour un menu : produits qui le composent (table menu_product) -> [{id_product, quantity}]
        composition: item.products ?? []
    };
}

// Un article peut être commandé s'il est disponible ET s'il reste du stock
const commandable = (item) => item.available && item.stock > 0;

function libelleStatut(item) {
    if (!item.available) {
        return 'Indisponible';
    }
    return item.stock > 0 ? 'Disponible' : 'Rupture de stock';
}

// Texte d'une ligne de la composition d'un menu, par exemple "2 × Frites"
function libelleComposition(entree) {
    if (typeof entree === 'string') {
        return entree;
    }
    const id = entree.id_product ?? entree.id;
    const produit = catalogue.products.find((p) => p.id === id);
    const productName = entree.name ?? produit?.name ?? `Produit ${id}`;
    const nb = entree.quantity ?? 1;
    return nb > 1 ? `${nb} × ${productName}` : productName;
}


// *******
// Outils
// *******

const $ = (id) => document.getElementById(id);
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []);

// Prix : l'API travaille en centimes, l'affichage en euros
const formatPrice = (centimes) => EUR.format(centimes / 100);

// "6,50" -> 650. Renvoie null si la valeur n'est pas valide
function eurosVersCentimes(texte) {
    const propre = String(texte).trim().replace(',', '.');
    if (propre === '') {
        return null;
    }
    const valeur = Number(propre);
    if (!Number.isFinite(valeur) || valeur < 0) {
        return null;
    }
    return Math.round(valeur * 100);
}

// 650 -> "6,50"
const centimesVersEuros = (centimes) => (centimes / 100).toFixed(2).replace('.', ',');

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

// Copie un texte dans le presse-papier (avec une solution de secours si l'API du navigateur est refusée)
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
        conteneur.append(zone); // Dans le pop up : le reste de la page est bloqué tant qu'il est ouvert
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

// *****
// État
// *****

const catalogue = { products: [], menus: [] };
const erreurs = { products: '', menus: '' };
let catalogueCharge = false;
let onglet = 'products';
let panier = chargerPanier(); // {cle, type ('product' ou 'menu'), id, name, price, stock, quantity}
let userName = sessionStorage.getItem('userName');
let userId = null;
let isAdmin = false; // Renseigné par la route /me
let registeredName = ''; // Nom du compte qui vient d'être créé
let courant = null; // Article ouvert dans le pop up
let quantity = 1; // Quantité choisie dans le pop up
let enEdition = null; // Article en cours de modification (null = création)
let stockCible = null; // {item, type} : article dont on modifie le stock
let usersCache = []; // Liste des comptes (admin)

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

function sauverPanier() {
    try {
        localStorage.setItem('panier', JSON.stringify(panier));
    }
    catch {
        /* stockage indisponible */
    }
}

// Met à jour tout ce qui dépend de la connexion et du rôle admin
function majInterface() {
    $('btn-connexion').textContent = 'Connexion / Compte';
    $('btn-users').hidden = !isAdmin;
    $('btn-admin').hidden = !isAdmin;
    afficherCatalogue();
}


// ***********
// Catalogue
// ***********

function creerCarte(item) {
    const conteneur = document.createElement('div');
    conteneur.className = 'carte-conteneur';

    const carte = document.createElement('button');
    carte.type = 'button';
    carte.className = 'carte' + (commandable(item) ? '' : ' unavailable');

    const titre = document.createElement('h3');
    titre.textContent = item.name;
    const description = document.createElement('p');
    description.textContent = item.description;
    const pied = document.createElement('div');
    pied.className = 'pied';
    const price = document.createElement('span');
    price.textContent = formatPrice(item.price);
    const statut = document.createElement('span');
    statut.className = 'statut';
    statut.textContent = libelleStatut(item);
    pied.append(price, statut);

    carte.append(titre, description);
    if (isAdmin) {
        const stock = document.createElement('span');
        stock.className = 'stock';
        stock.textContent = `Stock : ${item.stock}`;
        carte.append(stock);
    }
    carte.append(pied);
    carte.addEventListener('click', () => ouvrirArticle(item));

    conteneur.append(carte);
    return conteneur;
}

function afficherCatalogue() {
    $('btn-add-item').textContent = onglet === 'products' ? 'Ajouter un produit' : 'Ajouter un menu';

    const zone = $('catalogue');
    const message = (texte) => {
        const p = document.createElement('p');
        p.textContent = texte;
        zone.replaceChildren(p);
    };

    if (!catalogueCharge) {
        message('Chargement du catalogue…');
        return;
    }
    const noms = onglet === 'products' ? 'produits' : 'menus';
    if (erreurs[onglet]) {
        message(`Impossible de charger les ${noms} : ${erreurs[onglet]}`);
        return;
    }
    if (catalogue[onglet].length === 0) {
        message(`Aucun ${onglet === 'products' ? 'produit' : 'menu'} pour le moment.`);
        return;
    }
    zone.replaceChildren(...catalogue[onglet].map(creerCarte));
}

// Les produits et les menus se chargent séparément : une erreur sur l'un n'empêche pas l'autre
async function chargerCatalogue() {
    const [produits, menus] = await Promise.allSettled([appel(ROUTES.products), appel(ROUTES.menus)]);

    catalogue.products = produits.status === 'fulfilled' ? liste(produits.value).map(normaliser) : [];
    erreurs.products = produits.status === 'rejected' ? produits.reason.message : '';
    catalogue.menus = menus.status === 'fulfilled' ? liste(menus.value).map(normaliser) : [];
    erreurs.menus = menus.status === 'rejected' ? menus.reason.message : '';

    catalogueCharge = true;
    afficherCatalogue();
}

function chargerOnglet(nomOnglet) {
    onglet = nomOnglet;
    $('onglet-products').setAttribute('aria-selected', String(nomOnglet === 'products'));
    $('onglet-menus').setAttribute('aria-selected', String(nomOnglet === 'menus'));
    afficherCatalogue();
}

$('onglet-products').addEventListener('click', () => chargerOnglet('products'));
$('onglet-menus').addEventListener('click', () => chargerOnglet('menus'));


// **********************************
// Pop up articles (Ajout au panier)
// **********************************

// Met a jour la qauntité affichée dans le pop up d'ajout au panier 
function majArticles() {
    $('quantity').textContent = quantity;
    $('total').textContent = formatPrice(courant.price * quantity);
}

function ouvrirArticle(item) {
    courant = { ...item, type: onglet === 'products' ? 'product' : 'menu' };
    quantity = 1;
    $('titre-order').textContent = item.name;
    $('description-order').textContent = item.description;

    const contenu = $('contenu-order');
    contenu.replaceChildren();
    if (item.composition.length) {
        item.composition.forEach((entree) => {
            const li = document.createElement('li');
            li.textContent = libelleComposition(entree);
            contenu.appendChild(li);
        });
        contenu.hidden = false;
    }
    else {
        contenu.hidden = true;
    }

    const ok = commandable(item);
    $('btn-ajouter').disabled = !ok;
    if (ok) {
        $('msg-order').textContent = '';
    }
    else {
        $('msg-order').textContent = item.available
            ? 'Cet article est en rupture de stock.'
            : 'Cet article n’est pas disponible pour le moment.';
    }
    majArticles();
    $('dialog-order').showModal();
}

$('moins').addEventListener('click', () => {
    if (quantity > 1) {
        quantity--;
        majArticles();
    }
});

$('plus').addEventListener('click', () => {
    if (quantity < Math.min(QUANTITE_MAX, courant.stock)) {
        quantity++;
        majArticles();
    }
});

$('form-order').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!courant || !commandable(courant)) {
        return;
    }

    // Clé = type + id, les id peuvent être identique entre un produit et un menu
    const cle = `${courant.type}-${courant.id}`;
    const max = Math.min(QUANTITE_MAX, courant.stock);
    const ligne = panier.find((l) => l.cle === cle);
    if (ligne) {
        if (ligne.quantity + quantity > max) {
            toast(`Stock limité : ${max} maximum`);
        }
        ligne.quantity = Math.min(ligne.quantity + quantity, max);
        ligne.stock = courant.stock;
    }
    else {
        panier.push({ cle, type: courant.type, id: courant.id, name: courant.name, price: courant.price, stock: courant.stock, quantity });
    }
    $('dialog-order').close();
    majPanier();
    toast(`${courant.name} ajouté au panier`);
});


// *******
// Panier
// *******

//Sauvegarde le panier et met a jour le compteur d'articles affichés
function majPanier() {
    sauverPanier();
    const nb = panier.reduce((s, l) => s + l.quantity, 0);
    $('badge-panier').textContent = nb;
}

// *************************************
// Session utilisée par le catalogue
// *************************************

// Récupère le profil (dont le rôle admin) avec la route /me
async function chargerProfil() {
    try {
        const profil = await appel(ROUTES.me);
        userName = profil.username;
        isAdmin = Boolean(profil.is_admin);
        sessionStorage.setItem('userName', userName);
    }
    catch {
        /* Si la session est expirée, appel() a déjà déconnecté l'utilisateur */
    }
    majInterface();
}

// Pas de route de déconnexion côté API : on efface simplement les données côté page
function finSession() {
    userName = null;
    isAdmin = false;
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
    majInterface();
}


// *********************************
// Comportement communs des pop up 
// *********************************

document.querySelectorAll('[data-fermer]').forEach((b) => {
    b.addEventListener('click', () => {
        b.closest('dialog').close();
    });
});

document.querySelectorAll('[data-vers]').forEach((b) => {
    b.addEventListener('click', () => {
        b.closest('dialog').close();
        $(b.dataset.vers).showModal();
    });
});

// Clic sur le fond sombre ferme le pop up (sauf ceux marqués data-obligatoire)
document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
        if (e.target === d && !d.hasAttribute('data-obligatoire')) {
            d.close();
        }
    });
});


// **********
// Démarrage
// **********

majInterface();
majPanier();
chargerCatalogue();

// Si une session existe déjà : on récupère le profil (rôle admin)
if (sessionStorage.getItem('token')) {
    chargerProfil();
}

