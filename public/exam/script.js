function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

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

document.addEventListener("DOMContentLoaded", function () {
  const urlParams = new URLSearchParams(window.location.search);
  const quizCode = urlParams.get("code");

  // If we found a code in the URL, fill the quiz code field
  if (quizCode) {
    const quizCodeInput = document.getElementById("quizCode");
    if (quizCodeInput) {
      quizCodeInput.value = quizCode;

      // Optional: Auto-focus on the start button for better UX
      const startBtn = document.getElementById("startQuizBtn");
      if (startBtn) {
        startBtn.focus();
      }
    }
  }
});

const userEmail = localStorage.getItem("email");
const userType = localStorage.getItem("type");

if (!userEmail) {
  alert("Please login to access this page");
  window.location.href = "../login/";
}

// Update UI based on user
const authBtn = document.getElementById("authBtn");
const userEmailSpan = document.getElementById("userEmail");
const userName = localStorage.getItem("name");

if (userEmail) {
  const shortEmail =
    userEmail.length > 15 ? userEmail.substring(0, 15) + "..." : userEmail;
  userEmailSpan.textContent = shortEmail;
  authBtn.innerHTML = ` <span class="user-email">Logout (${userName})</span>`;
  authBtn.onclick = function () {
    localStorage.removeItem("email");
    localStorage.removeItem("userType");
    window.location.href = "../welcome/";
  };
} else {
  authBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign in';
  authBtn.onclick = function () {
    window.location.href = "../welcome/";
  };
}

// Initialize based on user type
const tutorView = document.getElementById("tutorView");
const studentView = document.getElementById("studentView");

if (userType === "tutor") {
  tutorView.classList.remove("hidden");
} else {
  studentView.classList.remove("hidden");
}

// Tutor functionality
let quizData = {
  title: "",
  courseCode: "",
  timeLimit: 0,
  passingScore: 0,
  questions: [],
  totalPoints: 0,
};

// Tutor Initial Card
document
  .getElementById("tutorContinueBtn")
  .addEventListener("click", function () {
    quizData.title = document.getElementById("quizTitle").value;
    quizData.courseCode = document.getElementById("courseCode").value;
    quizData.timeLimit = parseInt(document.getElementById("timeLimit").value);
    quizData.passingScore = parseInt(
      document.getElementById("passingScore").value
    );

    if (quizData.title && quizData.timeLimit && quizData.passingScore) {
      document.getElementById("tutorInitialCard").classList.add("hidden");
      document
        .getElementById("questionCreationCard")
        .classList.remove("hidden");
    } else {
      alert("Please fill all fields");
    }
  });

// Answer management
function addAnswerField() {
  const answerContainer = document.getElementById("answerContainer");
  const answerCount = answerContainer.children.length;

  if (answerCount >= 4) {
    alert("Maximum 4 answers allowed");
    return;
  }

  const newAnswer = document.createElement("div");
  newAnswer.className = "answer-row";
  newAnswer.innerHTML = `
        <input type="text" class="answerInput" placeholder="Answer ${
          answerCount + 1
        }" required>
        <input type="radio" name="correctAnswer" value="${answerCount}">
        <label>Correct</label>
        <button class="danger" onclick="removeAnswer(this)"><i class="fas fa-trash"></i></button>
      `;
  answerContainer.appendChild(newAnswer);
}

function removeAnswer(button) {
  const answerContainer = document.getElementById("answerContainer");
  if (answerContainer.children.length <= 2) {
    alert("Minimum 2 answers required");
    return;
  }
  button.parentElement.remove();

  // Reindex radio buttons
  const radioButtons = document.querySelectorAll('input[name="correctAnswer"]');
  radioButtons.forEach((radio, index) => {
    radio.value = index;
  });
}

function clearQuestion() {
  document.getElementById("questionText").value = "";
  document.getElementById("questionPoints").value = 1;

  const answerContainer = document.getElementById("answerContainer");
  answerContainer.innerHTML = `
        <div class="answer-row">
          <input type="text" class="answerInput" placeholder="Answer 1" required>
          <input type="radio" name="correctAnswer" value="0" checked>
          <label>Correct</label>
          <button class="danger" onclick="removeAnswer(this)"><i class="fas fa-trash"></i></button>
        </div>
        <div class="answer-row">
          <input type="text" class="answerInput" placeholder="Answer 2" required>
          <input type="radio" name="correctAnswer" value="1">
          <label>Correct</label>
          <button class="danger" onclick="removeAnswer(this)"><i class="fas fa-trash"></i></button>
        </div>
      `;
}

function addQuestion() {
  const questionText = document.getElementById("questionText").value;
  const points = document.getElementById("questionPoints").value;
  const answerInputs = document.querySelectorAll(".answerInput");
  const correctAnswer = document.querySelector(
    'input[name="correctAnswer"]:checked'
  ).value;

  if (!questionText || answerInputs.length < 2) {
    alert("Please enter question text and at least 2 answers");
    return;
  }

  // Check for duplicate answers
  const answers = [];
  const answerValues = new Set();
  let hasDuplicates = false;

  answerInputs.forEach((input) => {
    const value = input.value.trim();
    if (!value) {
      alert("Please fill all answer fields");
      hasDuplicates = true; // This will exit the function
      return;
    }
    if (answerValues.has(value)) {
      alert("Answers must be unique for each question");
      hasDuplicates = true;
      return;
    }
    answerValues.add(value);
    answers.push(value);
  });

  if (hasDuplicates) return;

  const questionPoints = parseInt(points) || 1;

  const question = {
    question_title: questionText,
    points: questionPoints,
    answers: answers.map((answer, index) => ({
      answer_title: answer,
      is_correct: index === parseInt(correctAnswer),
    })),
  };

  quizData.questions.push(question);
  quizData.totalPoints += questionPoints;
  updateQuestionsPreview();
  updateTotalPoints();
  clearQuestion();
}

function updateQuestionsPreview() {
  const preview = document.getElementById("questionsPreview");
  preview.innerHTML = "";

  quizData.questions.forEach((q, qIndex) => {
    const questionDiv = document.createElement("div");
    questionDiv.className = "question";

    const answersHtml = q.answers
      .map(
        (a) => `
          <li${a.is_correct ? ' style="color:green;font-weight:bold;"' : ""}>
            ${a.answer_title} ${a.is_correct ? "(Correct)" : ""}
          </li>
        `
      )
      .join("");

    questionDiv.innerHTML = `
          <p>${qIndex + 1}. ${q.question_title} (${q.points} points)</p>
          <ul>${answersHtml}</ul>
          <button class="danger" onclick="removeQuestion(${qIndex})">
            <i class="fas fa-trash"></i> Remove
          </button>
        `;
    preview.appendChild(questionDiv);
  });
}

function updateTotalPoints() {
  document.getElementById(
    "totalPointsDisplay"
  ).textContent = `Total Points: ${quizData.totalPoints}`;
}

function removeQuestion(index) {
  quizData.totalPoints -= quizData.questions[index].points;
  quizData.questions.splice(index, 1);
  updateQuestionsPreview();
  updateTotalPoints();
}

function createQuiz() {
  if (quizData.questions.length === 0) {
    alert("Please add at least one question");
    return;
  }

  const quizPayload = {
    quiz_title: quizData.title,
    quiz_courseCode: quizData.courseCode,
    quiz_passingPercantage: quizData.passingScore,
    quiz_totalPoints: quizData.totalPoints,
    quiz_timeLimit: quizData.timeLimit,
    quiz_questions: quizData.questions,
    user_email: userEmail,
  };

  console.log("Creating quiz with data:", quizPayload);

  fetch(getBackendUrl("exam/create_quiz.php"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(quizPayload),
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      return response.json();
    })
    .then((data) => {
      if (data.success) {
        document.getElementById("generatedQuizCode").textContent =
          data.quiz_code;
        document.getElementById("quizCreatedModal").style.display = "flex";
      } else {
        alert("Error creating quiz: " + (data.message || "Unknown error"));
      }
    })
    .catch((error) => {
      console.error("Error:", error);
      alert("Failed to create quiz. Please try again.");
    });
}

// Modal functions
function copyQuizCode() {
  const code = document.getElementById("generatedQuizCode").textContent;
  navigator.clipboard.writeText(code).then(() => {
    const copyBtn = document.querySelector(".copy-btn");
    copyBtn.innerHTML = '<i class="fas fa-check"></i> Copied!';
    setTimeout(() => {
      copyBtn.innerHTML = '<i class="fas fa-copy"></i> Copy';
    }, 2000);
  });
}

function shareQuizCode() {
  const code = document.getElementById("generatedQuizCode").textContent;
  const text = `Join my quiz using this code: ${code}`;

  if (navigator.share) {
    navigator
      .share({
        title: "Quiz Invitation",
        text: text,
        url: window.location.href,
      })
      .catch((err) => {
        console.log("Error sharing:", err);
      });
  } else {
    const shareUrl = `mailto:?subject=Quiz Invitation&body=${encodeURIComponent(
      text
    )}`;
    window.open(shareUrl, "_blank");
  }
}

function closeModal() {
  document.getElementById("quizCreatedModal").style.display = "none";

  quizData = {
    title: "",
    timeLimit: 0,
    passingScore: 0,
    questions: [],
    totalPoints: 0,
  };
  document.getElementById("tutorInitialCard").classList.remove("hidden");
  document.getElementById("questionCreationCard").classList.add("hidden");
  document.getElementById("quizTitle").value = "";
  document.getElementById("courseCode").value = "";
  document.getElementById("timeLimit").value = "";
  document.getElementById("passingScore").value = "";
  document.getElementById("questionsPreview").innerHTML = "";
  document.getElementById("totalPointsDisplay").textContent = "Total Points: 0";
}

// Student functionality
let quizTimer;
let timeRemaining;
let currentQuiz = {};

document.getElementById("startQuizBtn").addEventListener("click", function () {
  const quizCode = document.getElementById("quizCode").value;

  if (!quizCode) {
    alert("Please enter quiz code");
    return;
  }

  attemptQuiz(quizCode);
});
let currentAttemptId = null; // Add this at the top with your other variables

function attemptQuiz(quizCode) {
  const formData = new URLSearchParams();
  formData.append("quiz_code", quizCode);
  formData.append("user_email", userEmail);

  fetch(getBackendUrl("exam/attempt_quiz.php"), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData,
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then((data) => {
      console.log("API Response:", data); // Debug log

      if (data.success && data.quiz_title) {
        // Check for success and quiz_title
        currentQuiz = {
          quiz_code: data.quiz_id, // Note: Your response uses quiz_id, not quiz_code
          quiz_title: data.quiz_title,
          quiz_courseCode: data.quiz_courseCode,
          quiz_passingPercantage: data.quiz_passingPercantage,
          quiz_totalPoints: data.quiz_totalPoints,
          quiz_timeLimit: data.quiz_timeLimit,
          quiz_questions: data.quiz_questions,
          time_left: data.time_left,
        };
        currentAttemptId = data.attempt_id;
        startQuiz(currentQuiz);
      } else {
        throw new Error(data.message || "Invalid quiz data received");
      }
    })
    .catch((error) => {
      console.error("Error fetching quiz:", error);
      alert(
        error.message ||
          "Failed to load quiz. Please check the quiz code and try again."
      );
    });
}
function startQuiz(quizData) {
  // Safety checks
  if (!quizData || !quizData.quiz_title) {
    console.error("Invalid quiz data:", quizData);
    alert("Error: Invalid quiz data received");
    return;
  }

  document.getElementById("studentInitialCard").classList.add("hidden");
  document.getElementById("quizTakingCard").classList.remove("hidden");

  // Display quiz info
  document.getElementById("quizTitleDisplay").textContent = quizData.quiz_title;
  document.getElementById(
    "timeLeft"
  ).textContent = `Time Limit: ${quizData.quiz_timeLimit} minutes`;

  const quizQuestionsDiv = document.getElementById("quizQuestions");
  quizQuestionsDiv.innerHTML = "";

  // Check if questions exist
  if (!quizData.quiz_questions || !Array.isArray(quizData.quiz_questions)) {
    quizQuestionsDiv.innerHTML = "<p>No questions found in this quiz.</p>";
    return;
  }

  // Render questions
  quizData.quiz_questions.forEach((q, qIndex) => {
    const questionDiv = document.createElement("div");
    questionDiv.className = "question";

    // Shuffle answers to randomize order
    const shuffledAnswers = [...q.answers].sort(() => Math.random() - 0.5);

    let answersHtml = "";
    shuffledAnswers.forEach((answer, aIndex) => {
      answersHtml += `
        <label>
          <input type="radio" name="q${qIndex}" value="${answer.answer_id}">
          ${answer.answer_title}
        </label>
      `;
    });

    questionDiv.innerHTML = `
      <p>${qIndex + 1}. ${q.question_title} (${q.points} points)</p>
      ${answersHtml}
    `;
    quizQuestionsDiv.appendChild(questionDiv);
  });

  // Start timer
  timeRemaining = quizData.time_left * 60;
  updateTimerDisplay();
  quizTimer = setInterval(() => {
    timeRemaining--;
    updateTimerDisplay();
    if (timeRemaining <= 0) {
      clearInterval(quizTimer);
      submitQuiz();
    }
  }, 1000);
}
function updateTimerDisplay() {
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  document.getElementById(
    "timeLeft"
  ).textContent = `Time Remaining: ${minutes}:${
    seconds < 10 ? "0" : ""
  }${seconds}`;
}

function submitQuiz() {
  clearInterval(quizTimer);

  // The server grades the quiz: we only send which answer was picked for each question.
  const picked = {};
  currentQuiz.quiz_questions.forEach((q, qIndex) => {
    const selected = document.querySelector(`input[name="q${qIndex}"]:checked`);
    if (selected) {
      picked[q.question_id] = parseInt(selected.value, 10);
    }
  });

  const formData = new URLSearchParams();
  formData.append("attempt_id", currentAttemptId);
  formData.append("answers", JSON.stringify(picked));

  fetch(getBackendUrl("exam/submit_quiz.php"), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData,
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then((data) => {
      if (data.success) {
        const score = data.score;
        const totalPoints = data.total_points;
        const percentage = totalPoints ? Math.round((score / totalPoints) * 100) : 0;
        const passed = percentage >= currentQuiz.quiz_passingPercantage;
        alert(
          `Quiz submitted successfully!\n\nScore: ${score}/${totalPoints} (${percentage}%)\n` +
            `Passing: ${currentQuiz.quiz_passingPercantage}%\n` +
            `Status: ${passed ? "PASSED" : "FAILED"}`
        );
      } else {
        // Handle specific error cases
        if (data.message.includes("already completed")) {
          alert(
            "Quiz submission failed: You have already completed this quiz."
          );
        } else if (data.message.includes("Time limit")) {
          alert("Quiz submission failed: Time limit has passed for this quiz.");
        } else {
          alert("Quiz submission failed: " + (data.message || "Unknown error"));
        }
      }
    })
    .catch((error) => {
      console.error("Error submitting quiz:", error);
      alert(
        "Quiz submission error: " + (error.message || "Please try again later.")
      );
    })
    .finally(() => {
      // Reset student view
      document.getElementById("studentInitialCard").classList.remove("hidden");
      document.getElementById("quizTakingCard").classList.add("hidden");
      document.getElementById("quizCode").value = "";
      currentAttemptId = null;
    });
}
// Prevent decimal input in passing score field
document.getElementById("passingScore").addEventListener("input", function (e) {
  this.value = this.value.replace(/[^0-9]/g, "");
  if (parseInt(this.value) > 100) {
    this.value = "100";
  }
});
