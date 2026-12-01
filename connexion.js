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

// **********************
// Navigation et session
// **********************

function afficherZone(id) {
    document.querySelectorAll('.auth-panel').forEach((zone) => {
        zone.hidden = zone.id !== id;
    });
}

// Pas de route de déconnexion côté API : on efface simplement les données côté page
function finSession() {
    userName = null;
    effacerSessionStorage();
    afficherZone('zone-connexion');
    toast('Vous êtes déconnecté');
}

// Récupère le profil avec la route /me
async function chargerProfil() {
    const profil = await appel(ROUTES.me);
    userName = profil.username;
    sessionStorage.setItem('userName', userName);
    return profil;
}

function connecter(name, token) {
    userName = name;
    sessionStorage.setItem('userName', name);
    if (token) {
        sessionStorage.setItem('token', token);
    }
}

function afficherCompteConnecte() {
    $('nom-connecte').textContent = `Vous êtes connecté en tant que ${userName}.`;
    afficherZone('zone-connecte');
}

// **********
// Connexion 
// **********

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


// ***********
//Inscription
// ***********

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

// ***************************
// Changement de mot de passe
// ***************************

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

// **********
// Demarrage
// **********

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
