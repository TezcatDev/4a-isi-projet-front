// *****
// État
// *****

const catalogue = { products: [], menus: [] };
const erreurs = { products: '', menus: '' };
let catalogueCharge = false;
let onglet = 'products';
let panier = chargerPanier();
let userName = sessionStorage.getItem('userName');
let isAdmin = false;
let courant = null;
let quantity = 1;

// **********
// Catalogue
// **********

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
    if ($('button-add-item')) {
        $('btn-add-item').textContent = onglet === 'products' ? 'Ajouter un produit' : 'Ajouter un menu';
    }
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
    sauverPanier(panier);
    const nb = panier.reduce((s, l) => s + l.quantity, 0);
    $('badge-panier').textContent = nb;
}

// *************************************
// Session utilisée par le catalogue
// *************************************

// Met à jour tout ce qui dépend de la connexion et du rôle admin
function majInterface() {
    $('btn-connexion').textContent = 'Connexion / Compte';
    $('btn-users').hidden = !isAdmin;
    $('btn-admin').hidden = !isAdmin;
    afficherCatalogue();
}

// Récupère le profil (dont le rôle admin) avec la route /me
async function chargerProfil() {
    if (!sessionStorage.getItem('token')) {
        userName = null;
        isAdmin = false;
        majInterface();
        return;
    }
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
    effacerSessionStorage();
    majInterface();
}

// **********
// Démarrage
// **********

initialiserDialogues();
majInterface();
majPanier();
chargerCatalogue();
chargerProfil()
