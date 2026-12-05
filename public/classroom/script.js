let isInitialized = false;
let currentCourseCode = "";

function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

document.addEventListener("DOMContentLoaded", () => {
  if (isInitialized) return;
  isInitialized = true;

  const urlParams = new URLSearchParams(window.location.search);
  currentCourseCode = urlParams.get("code");

  if (!currentCourseCode) {
    console.error("Course code is missing from URL");
    showError("Course code is missing");
    return;
  }

  // Initialize with the course code
  init(currentCourseCode);
});


// Initialize the page
async function init(courseCode) {
  console.log("Initializing with course code:", courseCode);
  const userEmail = localStorage.getItem("email");
  if (!userEmail) {
    alert("You need to login first");
    window.location.href = "../login/";
    return;
  }
  checkAuth();
  await fetchCourseData(courseCode);

  // Setup event listeners for modals
  setupModals();
}

// Setup modal event listeners
function setupModals() {
  // File upload modal
  document.getElementById("addFileBtn").addEventListener("click", () => {
    openModal("fileModal");
  });

  // Meeting creation modal
  document.getElementById("addMeetingBtn").addEventListener("click", () => {
    openModal("meetingModal");
  });

  // Form submissions
  document
    .getElementById("fileForm")
    .addEventListener("submit", handleFileUpload);
  document
    .getElementById("meetingForm")
    .addEventListener("submit", handleMeetingCreation);
}

// Handle file upload
// Replace your existing handleFileUpload function with this:

async function handleFileUpload(e) {
  e.preventDefault();

  const title = document.getElementById("fileTitle").value;
  const description = document.getElementById("fileDescription").value;
  const fileInput = document.getElementById("fileUpload");
  const userEmail = localStorage.getItem("email");

  if (!fileInput.files.length) {
    alert("Please select a file to upload");
    return;
  }

  if (!userEmail) {
    alert("You must be logged in to upload files");
    return;
  }

  const formData = new FormData();
  formData.append("file_courseCode", currentCourseCode);
  formData.append("file_title", title);
  formData.append("user_email", userEmail);
  formData.append("file_subTitle", description);
  formData.append("uploaded_file", fileInput.files[0]);

  try {
    // Show loading state
    const submitBtn = document.querySelector('#fileForm button[type="submit"]');
    const originalBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Uploading...";

    const response = await fetch(getBackendUrl("classroom/add_file.php"), {
      method: "POST",
      body: formData,
      // Don't set Content-Type header - let the browser set it with boundary
    });

    const data = await response.json();

    if (data.success) {
      alert(data.message || "File uploaded successfully!");
      closeModal("fileModal");
      // Refresh files list
      await fetchCourseData(currentCourseCode);
    } else {
      throw new Error(data.message || "Failed to upload file");
    }
  } catch (error) {
    console.error("Error uploading file:", error);
    alert(error.message || "Failed to upload file. Please try again.");
  } finally {
    // Reset button state
    const submitBtn = document.querySelector('#fileForm button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalBtnText;
    }
  }
}
function generateSessionCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 9; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
    if (i === 2 || i === 5) result += "-";
  }
  return result;
}

// Handle meeting creation
async function handleMeetingCreation(e) {
  e.preventDefault();

  const title = document.getElementById("meetingTitle").value;
  const sessionCode = generateSessionCode();

  try {
    // Prepare form data
    const formData = new FormData();
    formData.append("course_code", currentCourseCode);
    formData.append("meeting_title", title);
    formData.append("meeting_id", sessionCode);
    formData.append("user_email", localStorage.getItem("email") || "");

    // Call the API to create meeting
    const response = await fetch(getBackendUrl("classroom/create_meeting.php"), {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.success) {
      // Show success alert with session code
      document.getElementById("sessionCode").textContent = data.lecture_code;
      showAlert();

      closeModal("meetingModal");
      // Refresh lectures
      await fetchCourseData(currentCourseCode);
    } else {
      throw new Error(data.message || "Failed to create meeting");
    }
  } catch (error) {
    console.error("Error creating meeting:", error);
    alert("Failed to create meeting. Please try again.");
  }
}

// View lecture stats
let engagementChart = null; // Global chart instance

function viewLectureStats(lecture) {
  if (!lecture) return;

  openModal("statsModal");

  const focused = lecture.focused_students || 0;
  const away = lecture.away_students || 0;
  const happy = lecture.happy_students || 0;
  const other = lecture.other_emotion_students || 0;
  const total = focused + away + happy + other || 1; // Avoid division by zero

  document.getElementById("statsTitle").textContent = `${
    lecture.lecture_title || "Lecture Engagement Stats"
  }`;

  document.getElementById("focusedCount").textContent = focused;
  document.getElementById("awayCount").textContent = away;
  document.getElementById("happyCount").textContent = happy;
  document.getElementById("otherCount").textContent = other;

  document.getElementById("focusedPercent").textContent = `${Math.round(
    (focused / total) * 100
  )}%`;
  document.getElementById("awayPercent").textContent = `${Math.round(
    (away / total) * 100
  )}%`;
  document.getElementById("happyPercent").textContent = `${Math.round(
    (happy / total) * 100
  )}%`;
  document.getElementById("otherPercent").textContent = `${Math.round(
    (other / total) * 100
  )}%`;

  // Destroy previous chart if exists
  if (engagementChart) {
    engagementChart.destroy();
  }

  // Prepare data array
  const chartData = [focused, away, happy, other];

  // If all values are zero, show a full grey circle
  const isEmpty = chartData.every((val) => val === 0);

  const ctx = document.getElementById("engagementChart").getContext("2d");
  engagementChart = new Chart(ctx, {
    type: "pie",
    data: {
      labels: isEmpty ? ["No Data"] : ["Focused", "Away", "Happy", "Other"],
      datasets: [
        {
          data: isEmpty ? [1] : chartData,
          backgroundColor: isEmpty
            ? ["#bdc3c7"]
            : [
                "#27ae60", // Focused - green
                "#e74c3c", // Away - red
                "#3498db", // Happy - blue
                "#9b59b6", // Other - purple
              ],
          borderColor: "#ffffff",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            color: "#333",
            font: {
              size: 14,
            },
          },
        },
        tooltip: {
          callbacks: {
            label: function (context) {
              if (isEmpty) {
                return "No Data";
              }
              const label = context.label || "";
              const value = context.parsed || 0;
              const percent = total ? ((value / total) * 100).toFixed(1) : 0;
              return `${label}: ${value} (${percent}%)`;
            },
          },
        },
      },
    },
  });
}

// Copy session code to clipboard
function copySessionCode() {
  const code = document.getElementById("sessionCode").textContent;
  navigator.clipboard
    .writeText(code)
    .then(() => {
      alert("Session code copied to clipboard!");
    })
    .catch((err) => {
      console.error("Failed to copy:", err);
      alert("Failed to copy code. Please try again.");
    });
}

// Share session code
function shareSessionCode() {
  const code = document.getElementById("sessionCode").textContent;
  const title =
    document.getElementById("meetingTitle").value || "Video Conference Session";

  if (navigator.share) {
    navigator
      .share({
        title: title,
        text: `Join my video conference session using code: ${code}`,
      })
      .catch((err) => {
        console.error("Error sharing:", err);
      });
  } else {
    // Fallback for browsers that don't support Web Share API
    const shareUrl = `${window.location.origin}/meeting.html?code=${code}`;
    navigator.clipboard
      .writeText(shareUrl)
      .then(() => {
        alert("Meeting link copied to clipboard!");
      })
      .catch((err) => {
        console.error("Failed to copy link:", err);
        alert("Failed to share. Please copy the code manually.");
      });
  }
}

// Show session alert
function showAlert() {
  document.getElementById("sessionAlert").style.display = "block";
}

// Hide session alert
function hideAlert() {
  document.getElementById("sessionAlert").style.display = "none";
}

// Open modal
function openModal(modalId) {
  document.getElementById(modalId).style.display = "flex";
}

// Close modal
function closeModal(modalId) {
  document.getElementById(modalId).style.display = "none";
  // Reset form if it exists
  const form = document.querySelector(`#${modalId} form`);
  if (form) {
    form.reset();
  }
}

// DOM Elements
const authBtn = document.getElementById("authBtn");
const studentsCard = document.getElementById("studentsCard");
const addFileBtn = document.getElementById("addFileBtn");
const addMeetingBtn = document.getElementById("addMeetingBtn");
const courseTitle = document.getElementById("courseTitle");
const courseMeta = document.getElementById("courseMeta");
const studentCount = document.getElementById("studentCount");
const lectureCount = document.getElementById("lectureCount");
const fileCount = document.getElementById("fileCount");

// API URL
const API_URL = getBackendUrl("classroom/fetch_class_data.php");

// Check authentication state
function checkAuth() {
  const userName = localStorage.getItem("name");
  const userEmail = localStorage.getItem("email");
  const userType = localStorage.getItem("type");

  if (userEmail) {
    authBtn.textContent = `Logout (${userName})`;
    authBtn.className = "auth-btn logout-btn";
    authBtn.onclick = logout;
  
    if (userType === "tutor") {
      addFileBtn.style.display = "flex";
      addMeetingBtn.style.display = "flex";
      studentsCard.style.display = "flex";
    } else {
      studentsCard.style.display = "none";
      addFileBtn.style.display = "none";
      addMeetingBtn.style.display = "none";
    }
  } else {
    authBtn.textContent = "Sign In";
    authBtn.className = "auth-btn signin-btn";
    authBtn.onclick = () => (window.location.href = "../login/");
    addFileBtn.style.display = "none";
    addMeetingBtn.style.display = "none";
  }
}
// Logout function
function logout() {
  fetch("/api/auth/logout", { method: "POST", keepalive: true });
  localStorage.clear();
  window.location.href = "../welcome/";
}

// Fetch course data from API
async function fetchCourseData(courseCode) {
  if (!courseCode) {
    console.error("fetchCourseData called without courseCode");
    return;
  }

  try {
    console.log("Fetching data for course:", courseCode);
    const userEmail = localStorage.getItem("email");
    const formData = new FormData();
    formData.append("course_code", courseCode);
    formData.append("user_email", userEmail);

    const response = await fetch(API_URL, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log("API Response:", data);

    if (data.success) {
      renderCourseInfo(data.data.course);
      renderStudents(data.data.enrolments);
      renderLectures(data.data.lectures);
      renderFiles(data.data.files);
      renderQuizzes(data.data.quizzes); // Add this line
    } else {
      throw new Error(data.message || "API returned unsuccessful");
    }
  } catch (error) {
    console.error("Error fetching course data:", error);
    showError("Failed to load course data. Please try again later.");
  }
}
// Render course information
function renderCourseInfo(course) {
  courseTitle.textContent = course.course_title;
  courseMeta.textContent = `Course Code: ${course.course_code} • Tutor: ${
    course.course_adminName
  } • Date Created: ${course.course_dateCreated.split(" ")[0]}`;
}

// Render students table
function renderStudents(students) {
  const tbody = document.querySelector("#studentsTable tbody");
  const loading =
    document.querySelector("#studentsTable").previousElementSibling;

  tbody.innerHTML = "";

  students.forEach((student) => {
    const row = document.createElement("tr");
    row.innerHTML = `
                    <td>${student.user_name || "N/A"}</td>
                    <td>${student.user_email}</td>
                    <td>${formatDate(student.enrolment_dateCreated)}</td>
                    <td><span class="status-badge ${
                      student.enrolment_status === "accepted"
                        ? "active"
                        : "inactive"
                    }">${student.enrolment_status}</span></td>
                      <td>
                  <button class="btn btn-success btn-sm" onclick='joinMeeting(${JSON.stringify(
                  student.user_email
                )})'>
                    View Results
                </button>
            </td>
                `;
    tbody.appendChild(row);
  });

  studentCount.textContent = students.length;

  // Hide loading and show table
  loading.style.display = "none";
  document.getElementById("studentsTable").style.display = "table";
}

// Render lectures table
function renderLectures(lectures) {
  const tbody = document.querySelector("#lecturesTable tbody");
  const loading =
    document.querySelector("#lecturesTable").previousElementSibling;

  tbody.innerHTML = "";

  lectures.forEach((lecture) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${lecture.lecture_title || "Untitled Lecture"}</td>
            <td>${lecture.lecture_code || "N/A"}</td>
            <td>${formatDate(lecture.lecture_dateCreated)}</td>
            <td>${formatDate(lecture.lecture_dateEnded)}</td>
            <td><span class="status-badge ${
              lecture.lecture_status === "enabled" ? "active" : "inactive"
            }">${
      lecture.lecture_status === "enabled" ? "active" : "ended"
    }</span></td>
            <td>
                <button class="btn btn-success btn-sm" onclick='viewLectureStats(${JSON.stringify(
                  lecture
                )})'>
                    View Stats
                </button>
                   <button class="btn btn-info btn-sm" onclick='joinMeeting(${JSON.stringify(
                  lecture.lecture_code
                )})'>
                    Join Meeting
                </button>
            </td>
        `;
    tbody.appendChild(row);
  });

  lectureCount.textContent = lectures.length;

  loading.style.display = "none";
  document.getElementById("lecturesTable").style.display = "table";
}

// Render files table
function renderFiles(files) {
  const tbody = document.querySelector("#filesTable tbody");
  const loading = document.querySelector("#filesTable").previousElementSibling;

  tbody.innerHTML = "";

  files.forEach((file) => {
    const row = document.createElement("tr");
    row.innerHTML = `
                    <td>${file.file_title || "Untitled File"}</td>
                    <td>${file.file_subTitle || "No description"}</td>
                    <td>${
                      file.file_path.substring(
                        file.file_path.lastIndexOf(".") + 1
                      ) || "Undefined"
                    }</td>
                    <td>${formatDate(file.file_dateCreated)}</td>
                    <td> <span class="status-badge active">active</span></td>
                    <td>
                        <button class="btn btn-primary btn-sm" onclick="downloadFile('${
                          file.file_path
                        }')">
                            <i class="fas fa-download"></i> Download
                        </button>
                        ${
                          localStorage.getItem("type") === "tutor"
                            ? `<button class="btn btn-danger btn-sm" onclick="deleteFile('${file.file_id}')">
                            <i class="fas fa-trash"></i> Delete
                          </button>`
                            : ""
                        }
                    </td>
                `;
    tbody.appendChild(row);
  });

  fileCount.textContent = files.length;

  // Hide loading and show table
  loading.style.display = "none";
  document.getElementById("filesTable").style.display = "table";
}

// Format date
function formatDate(dateString) {
  if (!dateString) return "N/A";

  // Try to parse different date formats
  const dateFormats = [
    "yyyy-MM-dd h:mm a",
    "yyyy-MM-dd HH:mm:ss",
    "yyyy-MM-dd",
  ];

  for (const format of dateFormats) {
    try {
      return new Date(dateString).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (e) {
      continue;
    }
  }

  return dateString; // Return original if parsing fails
}
function joinMeeting(lectureCode) {
 const  meetingUrl=  '../meetingroom/?code='+lectureCode;
  console.log('Opening URL:',meetingUrl); // Add this to debug
  window.open(meetingUrl, "_blank");
}
// Download file
function downloadFile(fileUrl) {
  // In a real app, this would trigger a download
  window.open(fileUrl, "_blank");
}

// Delete file (simulated)
async function deleteFile(fileId) {
  const userEmail = localStorage.getItem("email");

  if (!userEmail) {
    alert("You must be logged in to delete files");
    return;
  }

  if (!confirm("Are you sure you want to delete this file?")) {
    return;
  }

  try {
    // Show loading state
    const deleteButtons = document.querySelectorAll(
      `button[onclick*="${fileId}"]`
    );
    deleteButtons.forEach((btn) => {
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Deleting...';
    });

    const formData = new FormData();
    formData.append("file_id", fileId);
    formData.append("user_email", userEmail);

    const response = await fetch(getBackendUrl("classroom/add_file.php"), {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (data.success) {
      alert(data.message || "File deleted successfully!");
      // Refresh files list
      await fetchCourseData(currentCourseCode);
    } else {
      throw new Error(data.message || "Failed to delete file");
    }
  } catch (error) {
    console.error("Error deleting file:", error);
    alert(error.message || "Failed to delete file. Please try again.");
  } finally {
    // Reset button states
    const deleteButtons = document.querySelectorAll(
      `button[onclick*="deleteFile"]`
    );
    deleteButtons.forEach((btn) => {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-trash"></i> Delete';
    });
  }
}
// Render quizzes table
function renderQuizzes(quizzes) {
  const tbody = document.querySelector("#quizzesTable tbody");
  const loading =
    document.querySelector("#quizzesTable").previousElementSibling;
  const isTutor = localStorage.getItem("type") === "tutor";

  tbody.innerHTML = "";

  quizzes.forEach((quiz) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${quiz.quiz_title || "Untitled Quiz"}</td>
            <td>${quiz.quiz_totalPoints || "0"}</td>
            <td>${quiz.quiz_passingPercantage || "0"}%</td>
            <td>${quiz.quiz_timeLimit || "0"} min</td>
            <td>${formatDate(quiz.quiz_createdAt)}</td>
            <td>
                ${
                  isTutor
                    ? `<span class="status-badge active">active</span>`
                    : quiz.attempted === "yes"
                    ? `<span class="status-badge ${
                        quiz.score >= quiz.quiz_passingPercantage
                          ? "active"
                          : "inactive"
                      }">
                        ${quiz.score}/${quiz.quiz_totalPoints}
                    </span>`
                    : '<span class="status-badge inactive">Not Attempted</span>'
                }
            </td>
            <td>
                ${
                  isTutor
                    ? `<button class="btn btn-danger btn-sm" onclick="deleteQuiz('${quiz.quiz_id}')">
                        <i class="fas fa-trash"></i> Delete
                    </button>`
                    : `<button class="btn btn-primary btn-sm" onclick="attemptQuiz('${
                        quiz.quiz_code
                      }')">
                        <i class="fas fa-pencil-alt"></i> ${
                          quiz.attempted === "yes" ? "Attempted" : "Attempt"
                        }
                    </button>`
                }
            </td>
        `;
    tbody.appendChild(row);
  });

  quizCount.textContent = quizzes.length;

  // Hide loading and show table
  loading.style.display = "none";
  document.getElementById("quizzesTable").style.display = "table";
} // Delete quiz (for tutors)
// Delete quiz function
async function deleteQuiz(quizId) {
  const userEmail = localStorage.getItem("email");

  if (!userEmail) {
    alert("You must be logged in to delete quizzes");
    return;
  }

  if (
    !confirm(
      "Are you sure you want to delete this quiz? All associated questions and student attempts will be permanently deleted."
    )
  ) {
    return;
  }

  try {
    // Show loading state
    const deleteButtons = document.querySelectorAll(
      `button[onclick*="deleteQuiz('${quizId}')"]`
    );
    deleteButtons.forEach((btn) => {
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Deleting...';
    });

    // Prepare form data
    const formData = new FormData();
    formData.append("quiz_id", quizId);
    formData.append("user_email", userEmail);

    // Call the delete API endpoint
    const response = await fetch(getBackendUrl("classroom/delete_quiz.php"), {
      method: "POST",
      body: formData,
    });

    // Check if response is OK
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.success) {
      // Show success message
      alert("Quiz deleted successfully!");

      // Refresh the quizzes list
      await fetchCourseData(currentCourseCode);
    } else {
      throw new Error(data.message || "Failed to delete quiz");
    }
  } catch (error) {
    console.error("Error deleting quiz:", error);
    alert(error.message || "Failed to delete quiz. Please try again.");
  } finally {
    // Reset button states
    const deleteButtons = document.querySelectorAll(
      `button[onclick*="deleteQuiz('${quizId}')"]`
    );
    deleteButtons.forEach((btn) => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-trash"></i> Delete';
      }
    });
  }
}
function renderStudents(students) {
  const tbody = document.querySelector("#studentsTable tbody");
  const loading =
    document.querySelector("#studentsTable").previousElementSibling;

  tbody.innerHTML = "";

  students.forEach((student) => {
    const row = document.createElement("tr");
    row.innerHTML = `
                    <td>${student.user_name || "N/A"}</td>
                    <td>${student.user_email}</td>
                    <td>${formatDate(student.enrolment_dateCreated)}</td>
                    <td><span class="status-badge ${
                      student.enrolment_status === "accepted"
                        ? "active"
                        : "inactive"
                    }">${student.enrolment_status}</span></td>
                    <td>
                      <button class="btn btn-success btn-sm" onclick='viewResults(${JSON.stringify(
                        student
                      )})'>
                        View Results
                      </button>
                    </td>
                `;
    tbody.appendChild(row);
  });

  studentCount.textContent = students.length;

  // Hide loading and show table
  loading.style.display = "none";
  document.getElementById("studentsTable").style.display = "table";
}
function viewResults(student) {
  const modal = document.getElementById('quizResultsModal');
  const title = document.getElementById('quizResultsTitle');
  const tbody = document.getElementById('quizResultsBody');
  const noResults = document.getElementById('noQuizResults');
  
  // Clear previous results
  tbody.innerHTML = '';
  
  // Set modal title with student name
  title.innerHTML = `<i class="fas fa-poll"></i> Quiz Results: ${student.user_name}`;
  
  // Check if student has quiz attempts
  if (student.quiz_attempts && student.quiz_attempts.length > 0) {
    noResults.style.display = 'none';
    
    // Add each quiz attempt to the table
    student.quiz_attempts.forEach(attempt => {
      const row = document.createElement('tr');
      const isPassed = attempt.score >= ((attempt.passing_percentage/100) * attempt.total_points); // Default to 50% if not specified
      
      row.innerHTML = `
        <td>${attempt.quiz_title || 'Untitled Quiz'}</td>
        <td>${attempt.score}/${attempt.total_points || 'N/A'}</td>
        <td>${formatDate(attempt.completed_at)}</td>
        <td>
          <span class="status-badge ${isPassed ? 'active' : 'inactive'}">
            ${isPassed ? 'Passed' : 'Failed'}
          </span>
        </td>
      `;
      tbody.appendChild(row);
    });
  } else {
    noResults.style.display = 'block';
  }
  
  openModal('quizResultsModal');
}
function attemptQuiz(quizCode) {
  console.log(quizCode);
  window.open(`../exam/index.html?code=${quizCode}`, "_blank");
}
function showError(message) {
  const errorDiv = document.createElement("div");
  errorDiv.className = "error-message";
  errorDiv.style.color = "#e74c3c";
  errorDiv.style.padding = "20px";
  errorDiv.style.textAlign = "center";
  errorDiv.textContent = message;

  document.querySelector(".container").prepend(errorDiv);
}
