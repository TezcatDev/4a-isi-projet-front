let panier = chargerPanier(); // {cle, type ('product' ou 'menu'), id, name, price, stock, quantity}
let userName = sessionStorage.getItem('userName');


// *******
// Panier
// *******

// Sauvegarde la panier, maj du badge, le total et l'affichage des lignes de paniers
function majPanierPage() {
    sauverPanier(panier);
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

majPanierPage();
