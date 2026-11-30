// *************************************
// Configuration de l'API et des routes
// *************************************

const API_URL = 'http://127.0.0.1:8000';
const ROUTES = {
    products: '/products',          // GET liste, POST créer, PATCH /{id} modifier, DELETE /{id}, PATCH /{id}/stock
    menus: '/menus'                 // Mêmes routes que les produits (PAS ENCORE CRÉÉES côté API)
};

const routeDe = (type) => (type === 'menu' ? ROUTES.menus : ROUTES.products);

// *************************************
// Outils repris du script du catalogue
// *************************************

const $ = (id) => document.getElementById(id);
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []);
const formatPrice = (centimes) => EUR.format(centimes / 100);
const eurosVersCentimes = (texte) => {
    const propre = String(texte).trim().replace(',', '.');
    if (propre === '') return null;
    const valeur = Number(propre);
    if (!Number.isFinite(valeur) || valeur < 0) return null;
    return Math.round(valeur * 100);
};
const centimesVersEuros = (centimes) => (centimes / 100).toFixed(2).replace('.', ',');

let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
}

function messageErreur(donnees, statut) {
    const detail = donnees?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length) return detail.map((d) => d.msg).join(' ');
    return donnees?.message || `Erreur ${statut}`;
}

// Appel générique à l'API et renvoie du JSON ou lève une erreur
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

// *************************************
// État et normalisation du catalogue
// *************************************

const catalogue = { products: [], menus: [] };
let onglet = 'products';
let enEdition = null;
let stockCible = null;
let isAdmin = false;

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

const commandable = (item) => item.available && item.stock > 0;

function libelleStatut(item) {
    if (!item.available) return 'Indisponible';
    return item.stock > 0 ? 'Disponible' : 'Rupture de stock';
}

// *************************************
// Affichage des produits et des menus
// *************************************

function creerCarte(item) {
    const conteneur = document.createElement('div');
    conteneur.className = 'carte-conteneur';

    const carte = document.createElement('div');
    carte.className = 'carte' + (commandable(item) ? '' : ' unavailable');

    const titre = document.createElement('h3');
    titre.textContent = item.name;
    const description = document.createElement('p');
    description.textContent = item.description;
    const stock = document.createElement('span');
    stock.className = 'stock';
    stock.textContent = `Stock : ${item.stock}`;
    const pied = document.createElement('div');
    pied.className = 'pied';
    const prix = document.createElement('span');
    prix.textContent = formatPrice(item.price);
    const statut = document.createElement('span');
    statut.className = 'statut';
    statut.textContent = libelleStatut(item);
    pied.append(prix, statut);
    carte.append(titre, description, stock, pied);

    const actions = document.createElement('div');
    actions.className = 'admin-actions';
    const ajouter = (texte, classe, action) => {
        const bouton = document.createElement('button');
        bouton.type = 'button';
        bouton.className = 'btn-petit' + classe;
        bouton.textContent = texte;
        bouton.addEventListener('click', action);
        actions.append(bouton);
    };
    ajouter('Modifier', '', () => ouvrirFormulaireItem(item));
    ajouter('Stock', '', () => ouvrirStock(item));
    ajouter('Supprimer', ' danger', () => supprimerItem(item));

    conteneur.append(carte, actions);
    return conteneur;
}

function afficherCatalogue() {
    $('btn-add-item').textContent = onglet === 'products' ? 'Ajouter un produit' : 'Ajouter un menu';
    const zone = $('catalogue');
    if (!catalogue[onglet].length) {
        const p = document.createElement('p');
        p.textContent = `Aucun ${onglet === 'products' ? 'produit' : 'menu'} pour le moment.`;
        zone.replaceChildren(p);
        return;
    }
    zone.replaceChildren(...catalogue[onglet].map(creerCarte));
}

async function chargerCatalogue() {
    $('message-page').textContent = 'Chargement du catalogue…';
    const resultats = await Promise.allSettled([
        appel(ROUTES.products),
        appel(ROUTES.menus)
    ]);
    const noms = ['products', 'menus'];
    resultats.forEach((resultat, index) => {
        if (resultat.status === 'fulfilled') {
            catalogue[noms[index]] = liste(resultat.value).map(normaliser);
        } else {
            catalogue[noms[index]] = [];
            if (noms[index] === onglet) $('message-page').textContent = resultat.reason.message;
        }
    });
    if (resultats.every((r) => r.status === 'fulfilled')) $('message-page').textContent = '';
    else if (resultats[noms.indexOf(onglet)].status === 'fulfilled') {
        $('message-page').textContent = 'Une des listes n’a pas pu être chargée.';
    }
    afficherCatalogue();
}

// *************************************
// Administration : création et édition
// *************************************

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
    $('item-stock-champs').hidden = Boolean(item);
    $('item-quantity').value = 0;
    $('item-available').checked = true;
    $('item-available-label').hidden = estMenu;
    $('item-composition').hidden = !estMenu;
    if (estMenu) construireComposition(item);
    $('dialog-item').showModal();
    $('item-name').focus();
}

$('btn-add-item').addEventListener('click', () => ouvrirFormulaireItem(null));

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
    if (estMenu) corps.products = lireComposition();
    if (!enEdition) {
        corps.quantity = Math.max(0, parseInt($('item-quantity').value, 10) || 0);
        if (!estMenu) corps.available = $('item-available').checked;
    }

    const route = routeDe(estMenu ? 'menu' : 'product');
    const bouton = e.submitter;
    if (bouton) bouton.disabled = true;
    message.textContent = '';
    try {
        if (enEdition) {
            await appel(`${route}/${enEdition.id}`, { method: 'PATCH', corps });
        } else {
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
        if (bouton) bouton.disabled = false;
    }
});

async function supprimerItem(item) {
    const type = onglet === 'menus' ? 'menu' : 'product';
    if (!confirm(`Supprimer « ${item.name} » ? Cette action est définitive.`)) return;
    try {
        await appel(`${routeDe(type)}/${item.id}`, { method: 'DELETE' });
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
    $('stock-available-label').hidden = type === 'menu';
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
    if (type === 'product') corps.available = $('stock-available').checked;

    const bouton = e.submitter;
    if (bouton) bouton.disabled = true;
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
        if (bouton) bouton.disabled = false;
    }
});

// *********************************
// Navigation et comportement commun
// *********************************

$('onglet-products').addEventListener('click', () => changerOnglet('products'));
$('onglet-menus').addEventListener('click', () => changerOnglet('menus'));

function changerOnglet(nom) {
    onglet = nom;
    $('onglet-products').setAttribute('aria-selected', String(nom === 'products'));
    $('onglet-menus').setAttribute('aria-selected', String(nom === 'menus'));
    afficherCatalogue();
}

document.querySelectorAll('[data-fermer]').forEach((b) => {
    b.addEventListener('click', () => b.closest('dialog').close());
});
document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
        if (e.target === d && !d.hasAttribute('data-obligatoire')) d.close();
    });
});

// *************************************
// Vérification de la session administrateur
// *************************************

async function verifierAdmin() {
    if (!sessionStorage.getItem('token')) {
        $('message-page').textContent = 'Connectez-vous avec un compte administrateur pour accéder à cette page.';
        $('btn-add-item').disabled = true;
        return false;
    }
    try {
        const profil = await appel('/me');
        isAdmin = Boolean(profil.is_admin);
        if (!isAdmin) {
            $('message-page').textContent = 'Accès réservé aux administrateurs.';
            $('btn-add-item').disabled = true;
            return false;
        }
        return true;
    }
    catch (err) {
        $('message-page').textContent = err.message;
        $('btn-add-item').disabled = true;
        return false;
    }
}

async function demarrer() {
    const autorise = await verifierAdmin();
    if (autorise) await chargerCatalogue();
}
demarrer();
