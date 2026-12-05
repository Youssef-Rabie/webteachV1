// Check authentication status on page load
document.addEventListener("DOMContentLoaded", function () {
  checkAuthStatus();
  setupEventListeners();
});

// Mobile menu toggle
const hamburger = document.querySelector(".hamburger");
const lef = document.querySelector(".lef");

hamburger.addEventListener("click", () => {
  lef.classList.toggle("active");
  hamburger.innerHTML = lef.classList.contains("active")
    ? '<i class="fas fa-times"></i>'
    : '<i class="fas fa-bars"></i>';
});

// Close menu when clicking on a link
document.querySelectorAll(".lef a").forEach((link) => {
  link.addEventListener("click", () => {
    lef.classList.remove("active");
    hamburger.innerHTML = '<i class="fas fa-bars"></i>';
  });
});

// Check authentication status
function checkAuthStatus() {
  const authButton = document.getElementById("authButton");
  const userEmail = localStorage.getItem("email");
  const userName = localStorage.getItem("name");

  if (userEmail) {
    authButton.textContent = "Logout (" + userName + ")";
    authButton.setAttribute("data-status", "logged-in");
  } else {
    authButton.textContent = "Login";
    authButton.setAttribute("data-status", "logged-out");
  }
}

// Handle authentication button click
function handleAuthClick() {
  const authButton = document.getElementById("authButton");
  const status = authButton.getAttribute("data-status");

  if (status === "logged-in") {
    // Logout action
    fetch("/api/auth/logout", { method: "POST", keepalive: true });
    localStorage.removeItem("email");
    authButton.textContent = "Login";
    authButton.setAttribute("data-status", "logged-out");
    alert("You have been logged out successfully.");
    window.location.href = "/welcome/"; // Redirect to welcome page
  } else {
    // Login action - redirect to login page
    window.location.href = "/login/";
  }
}

// Navigate to different pages
function navigateTo(page) {
  window.location.href = page;
}

// Setup all event listeners
function setupEventListeners() {
  // Auth button
  document
    .getElementById("authButton")
    .addEventListener("click", handleAuthClick);

  // Navigation links
  document
    .getElementById("classesLink")
    .addEventListener("click", () => navigateTo("/classes/"));
  document
    .getElementById("examLink")
    .addEventListener("click", () => navigateTo("/exam/"));
  document
    .getElementById("meetingLink")
    .addEventListener("click", () => navigateTo("/meetingroom/"));

  // Buttons in main content
  document
    .getElementById("classesBtn")
    .addEventListener("click", () => navigateTo("/classes/"));
  document
    .getElementById("meetingBtn")
    .addEventListener("click", () => navigateTo("/meetingroom/"));
  document
    .getElementById("meetingBtn2")
    .addEventListener("click", () => navigateTo("/meetingroom/"));
  document
    .getElementById("examBtn")
    .addEventListener("click", () => navigateTo("/exam/"));

  // Footer links
  document
    .getElementById("footerClassesLink")
    .addEventListener("click", () => navigateTo("/classes/"));
  document
    .getElementById("footerExamLink")
    .addEventListener("click", () => navigateTo("/exam/"));
  document
    .getElementById("footerMeetingLink")
    .addEventListener("click", () => navigateTo("/meetingroom/"));
}
