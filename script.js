const MODE_TEST = true


// *************************************
// Configuration de l'API et des routes 
// *************************************

const API_URL = '/api'
const ROUTES = {
    produits: '/products',   // "GET" liste des produits
    menus: '/menus',  // "GET" liste des menus
    connexion: '/auth/register',  //"POST" {nom, mdp}
    inscription: '/auth/login',  //"POST" {nom, mdp}
    deconnection: '/auth/logout', //"POST"
    changerMdp: '/auth/changer-pwd', // "POST" {ancienMdp, nouveauMdp}
    commandes: '/orders'    //"POST" {lignes: [{type, id, quantite}]}
}

// Fonction qui normalise les produits / menus pour faire la mise en page
function normaliser(item) {
    return {
        id: item.id,
        nom: item.nom,
        prix: Number(item.prix),
        disponible: Boolean(item.disponible),
        desc: item.description ?? '',

        // Pour le menu : liste les noms des éléments qui le composent.
        contenu: item.contenu ?? item.produit?.map((p) => p.nom ?? p)
    };
}


// *******
// Outils
// *******

const $ = (id) => document.getElementById(id);
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const liste = (reponse) => (Array.isArray(reponse) ? reponse : reponse?.data ?? []);

let timerToast;
function toast(texte) {
    const t = $('toast');
    t.textContent = texte;
    t.classList.add('visible');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visible'), 2500);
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
            credentials: 'include', // A mettre que si l'API utilise les cookies de session
            body: corps ? JSON.stringify(corps) : undefined
        });
    }
    catch {
        throw new Error('Serveur injoignable, réessayer plus tard.');
    }

    let donnees = null;
    try {
        donnees = await reponse.json();
    }
    catch {
        /* Réponse sans contenue*/
    }
    if (!reponse.ok) {
        throw new Error(donnees?.message || `Erreur ${reponse.status}`);
    }
    return donnees;
}

function genererMdp(longeur = 12) {
    const alphabet = 'ABCDEFGHIJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const tirages = new Uint32Array(longeur);
    crypto.getRandomValues(tirages);
    return Array.from(tirages, (n) => alphabet[n % alphabet.length]).join('');
}

// *****
// État
// *****

const catalogue = { produits: [], menus: [] };
let erreurCatalogue = '';
let onglet = 'produits';
let panier = chargerPanier(); // {cle, type, id, nom, prix, qte}
let utilisateur = sessionStorage.getItem('utilisateur');
let nomInscrit = ''; //N Nom du compte qui vient d'être créer
let courant = null; // Article ouvert dans le pop up
let qte = 1;

function chargerPanier() {
    try {
        return JSON.parse(localStorage.getItem('panier')) || [];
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


// ***********
// Catalogue
// ***********

function creerCarte(item) {
    const carte = document.createElement('button');
    carte.type = 'button';
    carte.className = 'carte' + (item.disponible ? '' : ' indispo');

    const titre = document.createElement('h3');
    titre.textContent = item.nom;
    const desc = document.createElement('p');
    desc.textContent = item.desc;
    const pied = document.createElement('div');
    pied.className = 'pied';
    const prix = document.createElement('span');
    prix.textContent = EUR.format(item.prix);
    const statut = document.createElement('span');
    statut.className = 'statut';
    statut.textContent = item.disponible ? 'Disponible' : "Indisponible";
    pied.append(prix, statut);

    carte.append(titre, desc, pied);
    carte.addEventListener('click', () => ouvrirArticle(item));
    return carte;
}

function afficherCatalogue() {
    const zone = $('catalogue');
    if (erreurCatalogue) {
        const p = document.createElement('p');
        p.textContent = erreurCatalogue;
        zone.replaceChildren(p);
        return;
    }
    zone.replaceChildren(...catalogue[onglet].map(creerCarte));
}

async function chargerCatalogue() {
    try {
        const [produits, menus] = await Promise.all([appel(ROUTES.produits), appel(ROUTES.menus)]);
        catalogue.produits = liste(produits).map(normaliser);
        catalogue.menus = liste(menus).map(normaliser);
        erreurCatalogue = '';
    }
    catch (err) {
        erreurCatalogue = `Impossible de charger le catalogue : ${err.message}`;
    }
    if (MODE_TEST) {
        const produitsTest = [
            { id: 1, nom: 'Burger classique', prix: 6.5, description: 'Steak, cheddar, salade.', disponible: true },
            { id: 2, nom: 'Frites', prix: 2.5, description: 'Portion de frites.', disponible: true },
            { id: 3, nom: 'Salade césar', prix: 6, description: 'Poulet, parmesan.', disponible: false }
        ];
        const menusTest = [
            { id: 1, nom: 'Menu Burger', prix: 9, description: 'Burger, frites et boisson.', disponible: true, contenu: ['Burger classique', 'Frites', 'Boisson'] },
            { id: 2, nom: 'Menu Salade', prix: 8.5, description: 'Salade, dessert et boisson.', disponible: false, contenu: ['Salade césar', 'Brownie', 'Boisson'] }
        ];
        catalogue.produits = produitsTest.map(normaliser);
        catalogue.menus = menusTest.map(normaliser);
        erreurCatalogue = '';
        afficherCatalogue();
        return;
    }
    afficherCatalogue();
}

function chargerOnglet(nom) {
    onglet = nom;
    $('onglet-produits').setAttribute('aria-selected', String(nom === "produits"));
    $('onglet-menus').setAttribute('aria-selected', String(nom === 'menus'));
    afficherCatalogue();
}

$('onglet-produits').addEventListener('click', () => chargerOnglet('produits'));
$('onglet-menus').addEventListener('click', () => chargerOnglet('menus'));


// **********************************
// Pop up articles (Ajout au panier)
// **********************************

function majArticles() {
    $('qte').textContent = qte;
    $('total').textContent = EUR.format(courant.prix * qte);
}

function ouvrirArticle(item) {
    courant = { ...item, type: onglet === 'produits' ? 'produit' : 'menu' };
    qte = 1;
    $('titre-commande').textContent = item.nom;
    $('desc-commande').textContent = item.desc;

    const contenu = $('contenu-commande');
    contenu.replaceChildren();
    if (item.contenu?.length) {
        item.contenu.forEach((c) => {
            const li = document.createElement('li');
            li.textContent = c;
            contenu.appendChild(li);
        });
        contenu.hidden = false;
    }
    else {
        contenu.hidden = true;
    }

    $('btn-ajouter').disabled = !item.disponible;
    $('msg-commande').textContent = item.disponible ? '' : "Cet article n'est pas disponible pour le moment.";
    majArticles();
    $('dialog-commande').showModal();
}

$('moins').addEventListener('click', () => {
    if (qte > 1) {
        qte--;
        majArticles();
    }
});

$('plus').addEventListener('click', () => {
    if (qte < 20) {
        qte++;
        majArticles();
    }
});

$('form-commande').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!courant || !courant.disponible) {
        return;
    };

    // Clé = type + id, les id peuvent être identique entre un produit et un menu
    const cle = `${courant.type}-${courant.id}`;
    const ligne = panier.find((l) => l.cle === cle);
    if (ligne) {
        ligne.qte += qte;
    }
    else {
        panier.push({ cle, type: courant.type, id: courant.id, nom: courant.nom, prix: courant.prix, qte });
    }
    $('dialog-commande').close();
    majPanier();
    toast(`${courant.nom} ajouté au panier`);
});


// *******
// Panier
// *******

function majPanier() {
    sauverPanier();
    const nb = panier.reduce((s, l) => s + l.qte, 0);
    const total = panier.reduce((s, l) => s + l.qte * l.prix, 0)
    $('badge-panier').textContent = nb;

    const vide = panier.length === 0;
    $('panier-vide').hidden = !vide;
    $('list-panier').hidden = vide;
    $('panier-total-ligne').hidden = vide;
    $('panier-actions').hidden = vide;
    $('panier-total').textContent = EUR.format(total);

    $('list-panier').replaceChildren(...panier.map((l) => {
        const li = document.createElement('li');
        li.className = 'ligne-panier';
        li.innerHTML = `
        <div><div class = "nom"></div><div class = "type"></div></div>
        <div class = "qte-ctrl">
            <button type = "button" data-action="moins" aria-label="Diminuer la quatité">&minus;</button>
            <output></output>
            <button type = "button" data-action ="plus" aria-label="Augmenter la quantité">+</button>
            </div>
            <div class = "prix"></div>
        `;
        li.querySelector('.nom').textContent = l.nom;
        li.querySelector('.type').textContent = l.type === 'menu' ? 'Menu' : 'Produit';
        li.querySelector('output').textContent = l.qte;
        li.querySelector('.prix').textContent = EUR.format(l.qte * l.prix);
        li.querySelectorAll('button').forEach((b) => {
            b.dataset.cle = l.cle;
        })
        return li;
    })
    )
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
    ligne.qte += b.dataset.action === 'plus' ? 1 : -1;
    if (ligne.qte <= 0) {
        panier = panier.filter((l) => l !== ligne)
    }
    majPanier();
})

$('btn-panier').addEventListener('click', () => {
    $('dialog-panier').showModal();
})

$('btn-vider').addEventListener('click', () => {
    panier = [];
    majPanier();
})

$('btn-valider').addEventListener('click', async () => {
    if (!utilisateur) {
        $('dialog-panier').close();
        $('dialog-connexion').showModal();
        toast('Connecter vous pour valider votre commande');
        return;
    }

    const bouton = $('btn-valider');
    bouton.disabled = true;
    try {
        // On envoie que le type, id et la quantité, le serveur recalcule les prix lui même
        await appel(ROUTES.commandes, {
            method: "POST",
            corps: { lignes: panier.map((l) => ({ type: l.type, id: l.id, quantite: l.qte })) }
        });
        panier = [];
        majPanier();
        $('dialog-panier').close();
        toast('Commande envoyée, merci !');
    }
    catch (err) {
        toast(err.message);
    }
    finally {
        bouton.disabled = false;
    }
})

// ****************************************
// Authentification ( Login et Connexion)
// ****************************************

function majBoutonConnexion() {
    $('btn-connexion').textContent = utilisateur ? `Déconnexion (${utilisateur})` : 'Connexion';
}

function connecter(nom, token) {
    utilisateur = nom;
    sessionStorage.setItem('utilisateur', nom);
    if (token) {
        sessionStorage.setItem('token', token);
    }
    majBoutonConnexion()
}

async function deconnecter() {
    try {
        await appel(ROUTES.deconnection, {
            method: 'POST'
        })
    }
    catch {
        /* On déconnecte quand même coté page */
    }
    utilisateur = null;
    sessionStorage.removeItem('utilisateur');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('doitChangerMdp');
    $('dialog-mdp').close();
    majBoutonConnexion();
    toast('Vous êtes déconnecté');
}

$('btn-connexion').addEventListener('click', () => {
    if (utilisateur) {
        deconnecter();
    }
    else {
        $('dialog-connexion').showModal();
    }
})

function gererConnexion({ formId, nomId, mpdId, msgId, route }) {
    $(formId).addEventListener('submit', async (e) => {
        e.preventDefault();
        const nom = $(nomId).value.trim();
        const mdp = $(mpdId).value;
        const message = $(msgId);
        if (!nom || !mdp) {
            message.textContent = "Renseignez le nom d'utilisateur et le mot de passe.";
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
                corps: { nom, mdp }
            });
            $(formId).reset();
            $(formId).closest('dialog').close();
            connecter(reponse?.nom ?? nom, reponse?.token);

            if (reponse?.doitChnagerMdp) {
                sessionStorage.setItem('doitChangerMdp', '1');
                ouvrirChangementMdp();
            }
            else {
                toast('Connexion réussie');
            }
        }
        catch (err) {
            message.textContext = err.message;
        }
        finally {
            if (bouton) {
                bouton.disabled = false;
            }
        }
    })
}

gererConnexion({ formId: 'form-connexion', nomId: 'connexion-nom', mpdId: 'connexion-mdp', msgId: 'msg-connexion', route: ROUTES.connexion });

$('form-inscription').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nom = $('inscription-nom').value.trim();
    const message = $('msg-incription');
    if (!nom) {
        message.textContent = "Renseignez le nom d'utilisateur";
        return;
    }

    const bouton = e.submitter;
    if (bouton) {
        bouton.disabled = true;
    }

    message.textContent = '';
    try {
        const mdp = genererMdp();
        const reponse = await appel(ROUTES.inscription, {
            method: 'POST',
            corps: { nom, mdp }
        });

        $('mdp-genere').textContent = reponse?.mdpTemporaire ?? mdp;
        nomInscrit = nom;
        $('form-inscription').reset();
        $('form-inscription').hidden = true;
        $('inscription-resultat').hidden = false;
    }
    catch (err) {
        message.textContent = err.message;
    }
    finally {
        if (bouton) {
            bouton.disabled = false;
        }
    }
})

$('btn-copier-mdp').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText($('mdp-genere').textContent);
        toast('Mot de passe copié');
    }
    catch {
        toast('Copie impossible, notez le mot de passe à la main');
    }
})

$('btn-aller-connexion').addEventListener('click', () => {
    $('dialog-inscription').close();
    $('connexion-nom').value = nomInscrit;
    $('dialog-connexion').showModal();
    $('connexion-mdp').focus();
})

$('dialog-inscription').addEventListener('close', () => {
    $('form-inscription').hidden = false;
    $('inscription-resultat').hidden = true;
    $('mdp-genere').textContent = '';
    $('msg-inscription').textContent = '';
})

function ouvrirChangementMdp() {
    const dialogue = $('dialog-mdp');
    if (!dialogue.open) {
        dialogue.showModal();
    }
}

$('dialog-mdp').addEventListener('cancel', (e) => {
    e.preventDefault()
})

$('dialog-mdp').addEventListener('close', () => {
    if (utilisateur && sessionStorage.getItem('doitChangerMdp') === '1') {
        ouvrirChangementMdp();
    }
})

$('btn-mdp-deconnexion').addEventListener('click', () => {
    deconnecter();
})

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
        message.textContent = `Le mot de passe doit faire au moins ${MDP_LONGUEUR_MIN} caractères.`;
        return;
    }
    if (nouveau !== confirmation) {
        message.textContent = 'La confirmation ne correspond pas au nouveau mot de passe';
        return;
    }
    if (nouveau === ancien) {
        message.textContent = 'Le mot de passe doit être différent du mot de passe temporaire';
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
            corps: { ancienMdp: ancien, nouveauMdp: nouveau }
        })
        sessionStorage.removeItem('doitChangerMdp');
        $('form-mdp').reset();
        $('dialog-mdp').close();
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
})

// *********************************
// Comportement communs des pop up 
// *********************************

document.querySelectorAll('[data-fermer]').forEach((b) => {
    b.addEventListener('click', () => {
        b.closest('dialog').close();
    })
})

document.querySelectorAll('[data-vers]').forEach((b) => {
    b.addEventListener('click', () => {
        b.closest('dialog').close();
        $(b.dataset.vers).showModal();
    })
})

// CLic sur le fond sombre ferme le pop up
document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
        if (e.target === d && !d.hasAttribute('data-obligatoire')) {
            d.close();
        }
    })
})



// **********
// Démarrage
// **********

majBoutonConnexion();
majPanier();
chargerCatalogue();
if (utilisateur && sessionStorage.getItem('doitChangerMdp') === '1') {
    ouvrirChangementMdp();
}