const API_URL = "http://localhost:8000";

document.addEventListener("DOMContentLoaded", () => {
    const productButton = document.getElementById("button-product-consult");

    productButton.addEventListener("click", () => {
        window.location.href = "products.html";
    })
})

const loginModal = document.getElementById("login-modal");
const registerModal = document.getElementById("register-modal");

const btnLogin = document.getElementById("button-login");
const closeLogin = document.getElementById("close-login");
const closeRegister = document.getElementById("close-register");
const linkToRegister = document.getElementById("link-to-register");
const registerForm = document.getElementById("register-form");
const registerError = document.getElementById("register-error");
const registerResult = document.getElementById("register-result");
const generatedPassword = document.getElementById("generated-password");

btnLogin.addEventListener("click", () =>{
    loginModal.showModal();
})

closeLogin.addEventListener("click", () =>{
    loginModal.close();
})

closeRegister.addEventListener("click", () =>{
    registerModal.close();
})

linkToRegister.addEventListener("click", (e) => {
    e.preventDefault();
    loginModal.close();
    registerModal.showModal();
})


document.getElementById("close-register-result").addEventListener("click", () => {
    registerModal.close();
});


function showGeneratedPassword(password) {
    registerForm.hidden = true;
    generatedPassword.textContent = password;
    registerResult.hidden = false;
};


registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    registerError.textContent = "";

    const username = document.getElementById("reg-username").value.trim();
    if (username.length < 3) {
        registerError.textContent = "Le nom d'utilisateur doit faire au moins 3 caractères.";
        return;
    }

    try {
        const response = await fetch(API_URL + "/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: username }),
        });

        if (response.status === 409) {
            registerError.textContent = "Ce nom d'utilisateur est déjà pris.";
            return;
        }
        if (!response.ok) {
            registerError.textContent = "Erreur " + response.status;
            return;
        }

        const data = await response.json();
        showGeneratedPassword(data.generated_password);
    } catch (err) {
        registerError.textContent = "Impossible de joindre le serveur.";
    }
});


linkToRegister.addEventListener("click", (e) => {
    e.preventDefault();
    loginModal.close();
    registerForm.reset();
    registerForm.hidden = false;
    registerResult.hidden = true;
    registerError.textContent = "";
    registerModal.showModal();
});
