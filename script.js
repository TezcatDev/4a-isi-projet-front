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
    $('admin-bar').hidden = !isAdmin;
    afficherCatalogue();
}


// ***********
// Catalogue
// ***********

function creerActionsAdmin(item) {
    const zone = document.createElement('div');
    zone.className = 'admin-actions';

    const ajouter = (texte, classe, action) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-petit' + classe;
        b.textContent = texte;
        b.addEventListener('click', action);
        zone.append(b);
    };
    ajouter('Modifier', '', () => ouvrirFormulaireItem(item));
    ajouter('Stock', '', () => ouvrirStock(item));
    ajouter('Supprimer', ' danger', () => supprimerItem(item));
    return zone;
}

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
    if (isAdmin) {
        conteneur.append(creerActionsAdmin(item));
    }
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
        userId = profil.id;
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
    userId = null;
    isAdmin = false;
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
    majInterface();
}


// ****************************************************
// Administration : produits et menus (créer, modifier, supprimer)
// ****************************************************

$('btn-add-item').addEventListener('click', () => ouvrirFormulaireItem(null));

// Liste des produits (cases à cocher + quantité) pour composer un menu
function construireComposition(item) {
    const existant = new Map((item?.composition ?? []).map((e) => [e.id_product ?? e.id, e.quantity ?? 1]));

    const lignes = catalogue.products.map((p) => {
        const ligne = document.createElement('div');
        ligne.className = 'composition-ligne';

        const etiquette = document.createElement('label');
        const coche = document.createElement('input');
        coche.type = 'checkbox';
        coche.dataset.idProduct = p.id;
        coche.checked = existant.has(p.id);
        etiquette.append(coche, ` ${p.name}`);

        const nb = document.createElement('input');
        nb.type = 'number';
        nb.min = '1';
        nb.value = existant.get(p.id) ?? 1;
        nb.setAttribute('aria-label', `Quantité de ${p.name} dans le menu`);

        ligne.append(etiquette, nb);
        return ligne;
    });

    if (lignes.length === 0) {
        const p = document.createElement('p');
        p.textContent = 'Aucun produit : créez d’abord des produits.';
        $('item-composition-liste').replaceChildren(p);
        return;
    }
    $('item-composition-liste').replaceChildren(...lignes);
}

// Renvoie [{id_product, quantity}] pour les produits cochés
function lireComposition() {
    return [...$('item-composition-liste').querySelectorAll('.composition-ligne')]
        .filter((ligne) => ligne.querySelector('input[type="checkbox"]').checked)
        .map((ligne) => ({
            id_product: Number(ligne.querySelector('input[type="checkbox"]').dataset.idProduct),
            quantity: Math.max(1, Number(ligne.querySelector('input[type="number"]').value) || 1)
        }));
}

function ouvrirFormulaireItem(item) {
    enEdition = item;
    const estMenu = onglet === 'menus';
    $('titre-item').textContent = item
        ? `Modifier « ${item.name} »`
        : (estMenu ? 'Nouveau menu' : 'Nouveau produit');
    $('msg-item').textContent = '';
    $('item-name').value = item?.name ?? '';
    $('item-description').value = item?.description ?? '';
    $('item-price').value = item ? centimesVersEuros(item.price) : '';

    // Quantité et disponibilité : seulement à la création (ensuite, bouton "Stock" de la carte)
    $('item-stock-champs').hidden = Boolean(item);
    $('item-quantity').value = 0;
    $('item-available').checked = true;
    $('item-available-label').hidden = estMenu; // Un menu n'a pas de colonne available

    $('item-composition').hidden = !estMenu;
    if (estMenu) {
        construireComposition(item);
    }
    $('dialog-item').showModal();
    $('item-name').focus();
}

$('form-item').addEventListener('submit', async (e) => {
    e.preventDefault();
    const estMenu = onglet === 'menus';
    const message = $('msg-item');
    const name = $('item-name').value.trim();
    const description = $('item-description').value.trim();
    const price = eurosVersCentimes($('item-price').value);

    if (!name) {
        message.textContent = 'Le nom est obligatoire.';
        return;
    }
    if (price === null) {
        message.textContent = 'Entrez un prix valide, par exemple 6,50.';
        return;
    }

    const corps = { name, description: description || null, price };
    if (estMenu) {
        corps.products = lireComposition();
    }
    if (!enEdition) {
        corps.quantity = Math.max(0, parseInt($('item-quantity').value, 10) || 0);
        if (!estMenu) {
            corps.available = $('item-available').checked;
        }
    }

    const route = routeDe(estMenu ? 'menu' : 'product');
    const bouton = e.submitter;
    if (bouton) {
        bouton.disabled = true;
    }
    message.textContent = '';
    try {
        if (enEdition) {
            await appel(`${route}/${enEdition.id}`, { method: 'PATCH', corps });
        }
        else {
            await appel(route, { method: 'POST', corps });
        }
        $('dialog-item').close();
        toast(enEdition ? 'Modifications enregistrées' : 'Ajouté au catalogue');
        await chargerCatalogue();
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

async function supprimerItem(item) {
    const type = onglet === 'menus' ? 'menu' : 'product';
    if (!confirm(`Supprimer « ${item.name} » ? Cette action est définitive.`)) {
        return;
    }
    try {
        await appel(`${routeDe(type)}/${item.id}`, { method: 'DELETE' });
        // On retire l'article supprimé du panier de cet appareil
        panier = panier.filter((l) => !(l.type === type && l.id === item.id));
        majPanier();
        toast('Supprimé');
        await chargerCatalogue();
    }
    catch (err) {
        toast(err.message);
    }
}

// --- Stock : quantité disponible (et disponibilité pour un produit) ---
function ouvrirStock(item) {
    const type = onglet === 'menus' ? 'menu' : 'product';
    stockCible = { item, type };
    $('titre-stock').textContent = `Stock : ${item.name}`;
    $('msg-stock').textContent = '';
    $('stock-quantity').value = item.stock;
    $('stock-available').checked = item.available;
    $('stock-available-label').hidden = type === 'menu'; // Un menu n'a pas de colonne available
    $('dialog-stock').showModal();
    $('stock-quantity').focus();
}

$('form-stock').addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = $('msg-stock');
    const nb = parseInt($('stock-quantity').value, 10);
    if (!Number.isInteger(nb) || nb < 0) {
        message.textContent = 'Entrez une quantité entière positive ou nulle.';
        return;
    }

    const { item, type } = stockCible;
    const corps = { quantity: nb };
    if (type === 'product') {
        corps.available = $('stock-available').checked;
    }

    const bouton = e.submitter;
    if (bouton) {
        bouton.disabled = true;
    }
    message.textContent = '';
    try {
        await appel(`${routeDe(type)}/${item.id}/stock`, { method: 'PATCH', corps });
        $('dialog-stock').close();
        toast('Stock mis à jour');
        await chargerCatalogue();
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


// ****************************************************
// Administration : comptes utilisateurs (blocage / déblocage)
// ****************************************************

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

async function ouvrirUsers() {
    $('msg-users').textContent = '';
    $('users-liste').replaceChildren();
    $('dialog-users').showModal();
    try {
        usersCache = liste(await appel(ROUTES.users));
        afficherUsers();
    }
    catch (err) {
        $('msg-users').textContent = err.message;
    }
}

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

$('btn-users').addEventListener('click', ouvrirUsers);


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

