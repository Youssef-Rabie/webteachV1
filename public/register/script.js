function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

async function handleSignUp(event) {
  event.preventDefault();
  const name = document.getElementById("name").value.trim();
  const date = document.getElementById("date").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();
  const confirmPassword = document
    .getElementById("confirmPassword")
    .value.trim();
  const typeInput = document.querySelector('input[name="user_role"]:checked');

  if (!typeInput) {
    alert("Please select your role.");
    return;
  }

  const type = typeInput.value;

  if (password !== confirmPassword) {
    alert("Password's Mismatch");
    return;
  }
  const isValidLength = password.length >= 8;
  const hasCapitalOrSymbol = /[A-Z!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
  if (!isValidLength || !hasCapitalOrSymbol) {
  event.preventDefault();
  alert("Password must be at least 8 characters long and contain at least one uppercase letter or special character.");
  return;
}

  await authApi(name, email, password, date, type);
}

async function authApi(userName, userEmail, userPassword, userDate, userType) {
  const formData = new FormData();
  formData.append("user_name", userName);
  formData.append("user_date", userDate);
  formData.append("user_email", userEmail);
  formData.append("user_password", userPassword);
  formData.append("user_type", userType);

  try {
    const controller = new AbortController(); // Timeout support
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

    const response = await fetch(getBackendUrl("auth/register.php"), {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    clearTimeout(timeoutId); // Stop timeout if fetch succeeded

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Server error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    console.log("Response:", data);

    if (data.success && data.needs_verification) {
      // The account is created but locked until the emailed code is entered
      localStorage.setItem("pending_email", data.user_email || userEmail);
      alert(data.message || "We sent you a verification code.");
      window.location.href = "../verify/index.html";
    } else if (data.success) {
      localStorage.setItem("email", userEmail);
      localStorage.setItem("name", userName);
      localStorage.setItem("type", userType);
      alert("Welcome " + userEmail);
      window.location.href = "../home.html";
    } else if (data.needs_verification) {
      localStorage.setItem("pending_email", data.user_email || userEmail);
      alert(data.message || "We sent you a verification code.");
      window.location.href = "../verify/index.html";
    } else {
      alert(data.message || "Signup failed.");
    }
  } catch (error) {
    console.error("Fetch Error:", error);

    if (error.name === "AbortError") {
      alert("Request timed out. Please try again.");
    } else if (error.message.includes("Failed to fetch")) {
      alert(
        "Cannot connect to the server. Please check your network or server IP."
      );
    } else {
      alert(error.message || "An error occurred during registration");
    }
  }
}
