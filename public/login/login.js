function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();

  // Validate inputs
  if (!email) {
    alert("Please enter email");
    return false;
  }

  if (!password) {
    alert("Please enter password");
    return false;
  }

  await authApi(email, password);
}

async function authApi(userEmail, userPassword) {
  try {
    const formData = new FormData();
    formData.append("email", userEmail);
    formData.append("password", userPassword);

    const response = await fetch(getBackendUrl("auth/login.php"), {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      // If response is not OK, show error message
      throw new Error(data.message || "Login failed");
    }

    if (data.success) {
      localStorage.setItem("name", data.user_name);
      localStorage.setItem("type", data.user_type);
      localStorage.setItem("email", userEmail);
      alert("Welcome " + userEmail);
      window.location.href = "../home.html";
    } else if (data.needs_verification) {
      // The account exists but the email was never verified
      localStorage.setItem("pending_email", data.user_email || userEmail);
      alert(data.message || "Verify your email first.");
      window.location.href = "../verify/index.html";
    } else {
      // Login failed (server returned success: false)
      alert(data.message || "Login failed");
    }
  } catch (error) {
    console.error("Error:", error);
    alert(error.message || "An error occurred during login");
  }
}
