function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

const emailLabel = document.getElementById("emailLabel");
const codeInput = document.getElementById("code");
const message = document.getElementById("message");
const verifyBtn = document.getElementById("verifyBtn");
const resendLink = document.getElementById("resendLink");

const params = new URLSearchParams(window.location.search);
const email = (params.get("email") || localStorage.getItem("pending_email") || "").trim();

let cooldownTimer = null;

if (email) {
  emailLabel.textContent = email;
  localStorage.setItem("pending_email", email);
  startCooldown(60);
} else {
  showMessage("We lost track of which email to verify. Sign up again or sign in.", "error");
  verifyBtn.disabled = true;
  codeInput.disabled = true;
}

function showMessage(text, kind) {
  message.textContent = text;
  message.className = "msg" + (kind ? " " + kind : "");
}

function startCooldown(seconds) {
  let left = seconds;
  clearInterval(cooldownTimer);
  resendLink.classList.add("disabled");
  resendLink.textContent = `Send a new code in ${left}s`;

  cooldownTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(cooldownTimer);
      resendLink.classList.remove("disabled");
      resendLink.textContent = "Send a new code";
      return;
    }
    resendLink.textContent = `Send a new code in ${left}s`;
  }, 1000);
}

async function handleVerify(event) {
  event.preventDefault();

  const code = codeInput.value.replace(/\D/g, "").trim();
  if (code.length !== 6) {
    showMessage("The code is 6 digits. Check the email again.", "error");
    codeInput.focus();
    return;
  }

  verifyBtn.disabled = true;
  verifyBtn.textContent = "Checking...";
  showMessage("");

  try {
    const formData = new FormData();
    formData.append("user_email", email);
    formData.append("code", code);

    const response = await fetch(getBackendUrl("auth/verify_email.php"), {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (data.success) {
      localStorage.setItem("email", email);
      localStorage.setItem("name", data.user_name || "");
      localStorage.setItem("type", data.user_type || "student");
      localStorage.removeItem("pending_email");
      showMessage("Verified! Taking you in...", "ok");
      verifyBtn.textContent = "Verified";
      window.location.href = "../home.html";
      return;
    }

    showMessage(data.message || "That code did not work.", "error");
  } catch (error) {
    console.error("Verify error:", error);
    showMessage("Cannot reach the server. Try again in a moment.", "error");
  } finally {
    verifyBtn.disabled = false;
    if (verifyBtn.textContent === "Checking...") {
      verifyBtn.textContent = "Verify my email";
    }
  }
}

async function handleResend(event) {
  event.preventDefault();

  showMessage("Sending a new code...");

  try {
    const formData = new FormData();
    formData.append("user_email", email);

    const response = await fetch(getBackendUrl("auth/resend_code.php"), {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (data.success) {
      showMessage(data.message || "A new code is on its way.", "ok");
      codeInput.value = "";
      codeInput.focus();
      startCooldown(60);
    } else {
      showMessage(data.message || "Could not send a new code.", "error");
    }
  } catch (error) {
    console.error("Resend error:", error);
    showMessage("Cannot reach the server. Try again in a moment.", "error");
  }
}

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
});
