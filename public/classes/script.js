document.addEventListener("DOMContentLoaded", () => {
  initUserUI();
  displayClasses();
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

// ======= Modal Control ======= //
function toggleModal(id, show) {
  document.getElementById(id).style.display = show ? "flex" : "none";
}

function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

// ======= Class Actions ======= //
async function createClass() {
  const className = document.getElementById("className").value.trim();
  const classCode = document.getElementById("classCode").value.trim();
  const adminEmail = localStorage.getItem("email");
  const adminName = localStorage.getItem("name");

  if (!className || !classCode) {
    alert("Please fill all fields");
    return;
  }

  try {
    const success = await createApi(
      adminEmail,
      adminName,
      className,
      classCode
    );
    if (success) {
      closeModal();
      displayClasses();
    }
  } catch (error) {
    console.error("Error creating class:", error);
    alert("Failed to create class");
  }
}

async function joinClass() {
  const classCode = document.getElementById("joinClassCode").value.trim();
  const userEmail = localStorage.getItem("email");

  if (!classCode) {
    alert("Please enter a class code");
    return;
  }

  try {
    const success = await joinApi(userEmail, classCode);
    if (success) {
      closeJoinModal();
      displayClasses();
    }
  } catch (error) {
    console.error("Error joining class:", error);
    alert("Failed to join class");
  }
}

async function deleteClass(courseId) {
  if (!confirm("Are you sure you want to delete this class?")) return;

  try {
    const success = await deleteApi(courseId);
    if (success) {
      displayClasses();
    }
  } catch (error) {
    console.error("Error deleting class:", error);
    alert("Failed to delete class");
  }
}

// ======= Display Classes ======= //
async function displayClasses() {
  const classContainer = document.getElementById("classContainer");
  classContainer.innerHTML =
    '<div class="loading"><div class="loading-spinner"></div></div>';

  const userEmail = localStorage.getItem("email");
  const userType = localStorage.getItem("type");

  if (!userEmail) {
    alert("Please sign in to view classes");
    window.location.href = "../login/";
    return;
  }

  try {
    const formData = new FormData();
    formData.append("user_email", userEmail);

    const response = await fetch(getBackendUrl("classes/fetch_classes.php"), {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data = await response.json();

    if (!data?.success) {
      classContainer.innerHTML = `<div class="empty-state">${
        data?.message || "No classes found"
      }</div>`;
      return;
    }

    if (data.courses.length === 0) {
      classContainer.innerHTML = `
                        <div class="empty-state">
                            <h3>No classes yet</h3>
                            <p>${
                              userType === "tutor"
                                ? "Create your first class"
                                : "Join a class to get started"
                            }</p>
                        </div>
                    `;
      return;
    }

    classContainer.innerHTML = "";
    data.courses.forEach((course) => {
      const card = document.createElement("div");
      card.className = "class-card";
      const isTutor = userType === "tutor";

      card.innerHTML = `
                        ${
                          isTutor
                            ? '<button class="delete-btn" onclick="event.stopPropagation(); deleteClass(' +
                              course.course_id +
                              ')"><i class="fas fa-trash"></i></button>'
                            : ""
                        }
                        <h3>${course.course_title}</h3>
                        <p><i class="fas fa-code"></i> Code: ${
                          course.course_code
                        }</p>
                        <p><i class="fas fa-user"></i> Instructor: ${
                          course.course_adminName
                        }</p>
                        <p><i class="fas fa-calendar"></i> Created: ${new Date(
                          course.course_dateCreated
                        ).toLocaleDateString()}</p>
                    `;

      card.addEventListener("click", () => {
        window.location.href = `../classroom/index.html?code=${encodeURIComponent(
          course.course_code
        )}`;
      });

      classContainer.appendChild(card);
    });
  } catch (error) {
    console.error("Error fetching classes:", error);
    classContainer.innerHTML =
      '<div class="empty-state">Failed to load classes. Please try again.</div>';
  }
}

// ======= API Helpers ======= //
async function createApi(email, name, title, code) {
  const formData = new FormData();
  formData.append("tutor_name", name);
  formData.append("tutor_email", email);
  formData.append("class_title", title);
  formData.append("class_code", code);

  const response = await fetch(getBackendUrl("classes/create_class.php"), {
    method: "POST",
    body: formData,
  });

  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    console.error("Invalid JSON from create class API:", error, text);
  }

  alert(data?.message || "Class created successfully");
  return data?.success;
}

async function joinApi(email, code) {
  const formData = new FormData();
  formData.append("user_email", email);
  formData.append("course_code", code);

  const response = await fetch(getBackendUrl("classes/join_class.php"), {
    method: "POST",
    body: formData,
  });

  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    console.error("Invalid JSON from join class API:", error, text);
  }

  alert(data?.message || "Join request submitted");
  return data?.success;
}

async function deleteApi(courseId, email) {
  const userEmail = localStorage.getItem("email");
  const formData = new FormData();
  formData.append("course_id", courseId);
  formData.append("user_email", userEmail);

  const response = await fetch(getBackendUrl("classes/delete_class.php"), {
    method: "POST",
    body: formData,
  });

  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    console.error("Invalid JSON from delete class API:", error, text);
  }

  alert(data?.message || "Class deleted successfully");
  return data?.success;
}

// ======= UI Auth Control ======= //
function initUserUI() {
  const email = localStorage.getItem("email");
  const type = localStorage.getItem("type");
  const goToPage = document.getElementById("goToPage");
  const addBtn = document.getElementById("add-class-btn");
  const joinBtn = document.getElementById("join-class-btn");
  const userName = localStorage.getItem("name");

  if (!email) {
    goToPage.textContent = "Sign In";
    goToPage.onclick = () => (window.location.href = "../login/");
  } else {
    goToPage.textContent = "Logout (" + userName + ")";
    goToPage.onclick = () => {
      fetch("/api/auth/logout", { method: "POST", keepalive: true });
      localStorage.clear();
      window.location.href = "../welcome/";
    };
  }

  // Show/hide buttons based on user type
  if (type === "student") {
    addBtn.style.display = "none";
  } else {
    joinBtn.style.display = "none";
  }
}

// ======= Modal Toggle Functions ======= //
function openModal() {
  document.getElementById("className").value = "";
  document.getElementById("classCode").value = "";
  toggleModal("classModal", true);
}

function closeModal() {
  toggleModal("classModal", false);
}

function openJoinModal() {
  document.getElementById("joinClassCode").value = "";
  toggleModal("joinModal", true);
}

function closeJoinModal() {
  toggleModal("joinModal", false);
}
