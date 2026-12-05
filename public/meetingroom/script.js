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

function getBackendUrl(endpoint) {
  return "/api/" + String(endpoint).replace(/\.php$/, "");
}

// Global variables
 tutorEmail = '';
const attachedTracks = new Set();
const participantEmotionTrackers = {};
const participantEmotionStates = {}; // Track current emotion for each participant
let emotionDetectionModelsLoaded = false;
let currentRoom = null;
let activeSpeakerId = null;
let emotionCounts = {
  focused: 0,
  happy: 0,
  sad: 0,
  angry: 0,
  surprised: 0,
  disgusted: 0,
  confused: 0,
  fearful: 0,
  bored: 0,
  away: 0,
  distracted: 0,
};

// DOM elements
const meetingContainer = document.getElementById("meetingContainer");
const videoContainerWrapper = document.getElementById("videoContainerWrapper");
const tutorVideo = document.getElementById("tutorVideo");
const studentCarousel = document.getElementById("studentCarousel");
const meetingIdInput = document.getElementById("meetingId");
const emotionLoader = document.getElementById("emotion-loader");
const toggleCameraBtn = document.getElementById("toggleCameraBtn");
const toggleMicBtn = document.getElementById("toggleMicBtn");
const participantCountElement = document.getElementById("participantCount");
const authButton = document.getElementById("goToPage");
const authStateSpan = document.getElementById("authState");
const analyticsPanel = document.getElementById("analyticsPanel");
const screenShareVideo = document.getElementById("screenShareVideo");
const stageElement = document.getElementById("stage");
const raiseHandBtn = document.getElementById("raiseHandBtn");
const meetingSettings = document.getElementById("meetingSettings");
const allowCameraOffCheckbox = document.getElementById("allowStudentCameraOff");

let studentsCanTurnCameraOff = true;
let handRaised = false;

function isTutorUser() {
  return !!tutorEmail && localStorage.getItem("email") === tutorEmail;
}

function sendDataMessage(payload) {
  if (currentRoom && typeof currentRoom.publishData === "function") {
    currentRoom.publishData(payload);
  }
}

// Emotion counter elements
const focusedCountElement = document.getElementById("focusedCount");
const happyCountElement = document.getElementById("happyCount");
const sadCountElement = document.getElementById("sadCount");
const angryCountElement = document.getElementById("angryCount");
const surprisedCountElement = document.getElementById("surprisedCount");
const confusedCountElement = document.getElementById("confusedCount");
const distractedCountElement = document.getElementById("distractedCount");
const awayCountElement = document.getElementById("awayCount");
const engagementPercentageElement = document.getElementById(
  "engagementPercentage"
);

// Initialize when DOM is loaded
document.addEventListener("DOMContentLoaded", async () => {
  updateAuthButton();
  loadEmotionModels().catch(console.error);
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("code")) {
    document.getElementById("kkk").focus();
    meetingIdInput.value = urlParams.get("code");
  }

  document.getElementById("analyticsPanel").style.display = "none";
});

// Auth button functions
function updateAuthButton() {
  const userEmail = localStorage.getItem("email");
  const userName = localStorage.getItem("name");
  if (userEmail) {
    authButton.innerHTML = '<i class="fas fa-sign-out-alt"></i> Logout';
    authButton.textContent = "Logout (" + userName + ")";
    authButton.onclick = logout;
  } else {
    authButton.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In';
    authButton.onclick = goToLogin;
  }
}

function logout() {
  fetch("/api/auth/logout", { method: "POST", keepalive: true });
  localStorage.clear();
  window.location.href = "../welcome/";
}

function goToLogin() {
  window.location.href = "../login/";
}

// Show/hide call controls
function showCallControls(show) {
  const buttonContainer = document.querySelector(".button-container");
  buttonContainer.style.display = show ? "flex" : "none";
  
  // If showing controls, also update which controls are visible based on user type
  if (show) {
    updateControlsBasedOnUserType();
  }
}

// Main meeting functions
async function joinMeeting() {
  const meetingId = meetingIdInput.value;
  const userEmail = localStorage.getItem("email");

  if (!meetingId) {
    alert("Please enter both meeting ID and class code");
    return;
  }

  try {
    const formData = new FormData();
    formData.append("meeting_id", meetingId);
    formData.append("user_email", userEmail);

    const response = await fetch(
      getBackendUrl("meetingroom/join_meeting.php"),
      {
        method: "POST",
        body: formData,
      }
    );

    const data = await response.json();

    if (data.success) {
      tutorEmail = data.tutor_email;
      await startVideoSession(meetingId);
      if (localStorage.getItem("type") === "tutor") {
        analyticsPanel.style.display = "block";
        fullscreenBtn.style.display = "none";
      }
      meetingContainer.style.display = "none";
      videoContainerWrapper.style.display = "block";
    } else {
      alert(data.message || "Failed to join meeting");
    }
  } catch (err) {
    console.error("API Error:", err);
    alert("Unable to join meeting. Please try again later.");
  }
}

async function startVideoSession(meetingId) {
  try {
    showCallControls(true);
    ensureAudioContext();
    emotionLoader.style.display = "block";

    const userName =
      localStorage.getItem("name") + "||" + localStorage.getItem("email");
    const response = await fetch(
      `${getBackendUrl("livekit/token.php")}?identity=${userName}&room=${meetingId}`
    );
    const data = await response.json();

    window.__LK_URL = data.url;

    if (!data.token) {
      throw new Error("Failed to get access token");
    }

    currentRoom = await Twilio.Video.connect(data.token, {
      name: meetingId,
      audio: true,
      video: { width: 640 },
    });

    console.log(`Connected to Room: ${currentRoom.name}`);

    // Handle local participant
    currentRoom.localParticipant.videoTracks.forEach((publication) => {
      if (publication.track) {
        attachLocalVideo(publication.track);
      }
    });

    // Handle existing participants
    currentRoom.participants.forEach((participant) => {
      setupParticipant(participant);
    });

    // Set up event listeners for room
    currentRoom.on("participantConnected", (participant) => {
      setupParticipant(participant);
      updateParticipantCount();

      // A newcomer needs the current camera policy
      if (isTutorUser() && allowCameraOffCheckbox) {
        sendDataMessage({
          type: "camera-policy",
          allowCameraOff: allowCameraOffCheckbox.checked,
        });
      }
    });

    currentRoom.on("dataReceived", (msg) => handleDataMessage(msg));

    currentRoom.on("participantDisconnected", (participant) => {
      removeParticipant(participant.identity);
      updateParticipantCount();
      updateEmotionCount(participant.identity, null); // Remove from counts
    });

    currentRoom.on("disconnected", () => {
      cleanupSession();
    });

    // Update UI
    updateButtonStates();
    updateParticipantCount();
    updateControlsBasedOnUserType(); // Add this line to update controls based on user type
    emotionLoader.style.display = "none";
  } catch (error) {
    showCallControls(false);
    console.error("Error joining room:", error);
    emotionLoader.style.display = "none";
    alert(
      "Could not connect to video session. Please check your permissions and devices."
    );
  }
}
function setupParticipant(participant) {
  const participantEmail = participant.identity.split("||")[1];
  const isTutor = participantEmail === tutorEmail;
  const isLocalParticipant = participantEmail === localStorage.getItem("email");

  participant.tracks.forEach((publication) => {
    if (publication.track && !isLocalParticipant) {
      onTrackSubscribed(publication.track, participant.identity);
    }
  });

  participant.on('trackPublished', (publication) => {
    if (publication.track && !isLocalParticipant) {
      onTrackSubscribed(publication.track, participant.identity);
    }

    publication.on('subscribed', (track) => {
      if (!isLocalParticipant) {
        onTrackSubscribed(track, participant.identity);
      }
    });
  });

  participant.on("trackSubscribed", (track) => {
    if (!isLocalParticipant) {
      onTrackSubscribed(track, participant.identity);
    }
  });

  participant.on("trackUnsubscribed", (track) => {
    removeTrack(track, participant.identity);
  });

  // Optional: Network quality indicator
  participant.on("networkQualityLevelChanged", (qualityLevel) => {
    const wrapper = document.querySelector(
      `[data-participant-id="${sanitizeId(participant.identity)}"]`
    );
    if (wrapper) {
      wrapper.style.border =
        qualityLevel === 1
          ? "2px solid #2ecc71"
          : qualityLevel === 2
          ? "2px solid #f39c12"
          : "2px solid #e74c3c";
    }
  });

  participant.on("dominantSpeakerChanged", (isDominant) => {
    if (isDominant) {
      setActiveSpeaker(participant);
    }
  });

  setupAudioLevelIndicator(participant);
}

function setActiveSpeaker(participant) {
  if (activeSpeakerId === participant.sid) return;

  // Remove previous active speaker highlight
  if (activeSpeakerId) {
    const prevActive = document.querySelector(
      `[data-participant-id="${activeSpeakerId}"]`
    );
    if (prevActive) {
      prevActive.classList.remove("active-speaker");
    }
  }

  // Set new active speaker
  activeSpeakerId = participant.sid;
  const activeElement = document.querySelector(
    `[data-participant-id="${sanitizeId(participant.identity)}"]`
  );
  if (activeElement) {
    activeElement.classList.add("active-speaker");
  }
}

function setupAudioLevelIndicator(participant) {
  const audioLevelInterval = setInterval(() => {
    if (participant.audioTrack) {
      const wrapper = document.querySelector(
        `[data-participant-id="${sanitizeId(participant.identity)}"]`
      );
      if (wrapper) {
        const audioLevel = participant.audioTrack.getVolumeLevel();
        let indicator = wrapper.querySelector(".audio-level");

        if (!indicator) {
          indicator = document.createElement("div");
          indicator.className = "audio-level";
          wrapper.appendChild(indicator);
        }

        indicator.style.height = `${Math.max(5, audioLevel * 50)}px`;
      }
    }
  }, 100);

  participant.on("disconnected", () => {
    clearInterval(audioLevelInterval);
  });
}

function attachLocalVideo(track) {
  const participantId = sanitizeId(
    localStorage.getItem("name") + "||" + localStorage.getItem("email")
  );

  if (isTutorUser()) {
    // The tutor's own camera is the main video
    tutorVideo.srcObject = new MediaStream([track.mediaStreamTrack]);
    tutorVideo.play().catch(console.error);

    if (!participantEmotionTrackers[participantId]) {
      startEmotionDetection(tutorVideo, participantId);
    }
  } else {
    // A student sees their own tile, without an emotion label
    createParticipantVideoElement(track, participantId);
  }
}

function attachTutorVideo(track) {
  tutorVideo.srcObject = new MediaStream([track.mediaStreamTrack]);
  tutorVideo.play().catch(console.error);
  
  // Start emotion detection for tutor
  const participantId = sanitizeId(`Tutor||${tutorEmail}`);
  if (!participantEmotionTrackers[participantId]) {
    startEmotionDetection(tutorVideo, participantId);
  }
}

function onTrackSubscribed(track, participantIdentity) {
  const participantEmail = participantIdentity.split("||")[1];
  const isTutor = participantEmail === tutorEmail;
 if (track.kind === "audio") {
    const audioElement = document.createElement("audio");
    audioElement.autoplay = true;
    audioElement.playsInline = true;
    track.attach(audioElement);

    const wrapper = document.querySelector(`[data-participant-id="${sanitizeId(participantIdentity)}"]`);
    if (wrapper) wrapper.appendChild(audioElement);
    else document.body.appendChild(audioElement); // fallback
  }
 else if (track.kind === "video") {
    // A screen share always goes on the big stage, whoever shares it
    if (track.screenShare) {
      showRemoteScreenShare(track);
      return;
    }

    if (isTutor) {
      // The tutor's camera is the main video for everyone
      tutorVideo.srcObject = new MediaStream([track.mediaStreamTrack]);
      tutorVideo.play().catch(console.error);

      const tutorParticipantId = sanitizeId(participantIdentity);
      if (isTutorUser() && !participantEmotionTrackers[tutorParticipantId]) {
        startEmotionDetection(tutorVideo, tutorParticipantId);
      }
      return;
    }

    // Students only ever see the tutor, never the other students
    if (!isTutorUser()) return;

    createParticipantVideoElement(track, participantIdentity);
  }
}

function createParticipantVideoElement(videoElementOrTrack, participantIdentity) {
  const participantId = sanitizeId(participantIdentity);

  // Create wrapper for the video element
  const wrapper = document.createElement("div");
  wrapper.className = "participant-wrapper";
  wrapper.dataset.participantId = participantId;

  let video;
  // If passed a track, attach it
  if (typeof videoElementOrTrack.attach === "function") {
    video = videoElementOrTrack.attach();
  } else {
    video = videoElementOrTrack; // If it's already attached
  }

  video.id = `video-${participantId}`;
  video.autoplay = true;
  video.playsInline = true;
  video.className = "participant-video";

  const identityEmail = participantIdentity.split("||")[1];
  const isSelf = identityEmail === localStorage.getItem("email");

  const nameLabel = document.createElement("div");
  nameLabel.className = "participant-name";
  nameLabel.textContent = participantIdentity.split("||")[0];

  // Shown instead of the video when the camera is off
  const avatar = document.createElement("div");
  avatar.className = "participant-avatar";
  avatar.textContent = (participantIdentity.split("||")[0] || "?")
    .trim()
    .charAt(0);

  const handBadge = document.createElement("div");
  handBadge.className = "hand-badge";
  handBadge.textContent = "\u270b";

  wrapper.appendChild(video);
  wrapper.appendChild(avatar);
  wrapper.appendChild(nameLabel);
  wrapper.appendChild(handBadge);

  // A student never sees their own emotion, so no label and no detection
  if (!isSelf) {
    const emotionDisplay = document.createElement("div");
    emotionDisplay.className = "participant-emotion away";
    emotionDisplay.id = `emotion-${participantId}`;
    emotionDisplay.textContent = "Away from meeting";
    wrapper.appendChild(emotionDisplay);
  }

  // Ensure the student videos are appended to the carousel
  const studentCarousel = document.getElementById("studentCarousel");
  if (studentCarousel) {
    studentCarousel.appendChild(wrapper);
    console.log(`Student video element appended for ${participantIdentity}`);
  } else {
    console.error("Student carousel element not found.");
  }

  // Emotion detection (never on your own tile)
  if (!isSelf) {
    startEmotionDetection(video, participantId);

    participantEmotionTrackers[participantId] = {
      videoElement: video,
      intervalId: null,
    };

    participantEmotionStates[participantId] = "away";
    updateEmotionCount(participantId, "away");
  }
}

function startEmotionDetection(videoElement, participantId) {
  const emotionStateHistory = {};
  let lastKnownFacePosition = null;

  const checkModelsAndStart = async () => {
    if (!emotionDetectionModelsLoaded) {
      await loadEmotionModels();
    }

    const options = new faceapi.TinyFaceDetectorOptions({
      inputSize: 320,
      scoreThreshold: 0.7,
    });

    const intervalId = setInterval(async () => {
      try {
        if (videoElement.readyState !== 4) return;

        const emotionElement = document.getElementById(
          `emotion-${participantId}`
        );
        if (!emotionElement) return;

        // Use last known position if available
        const detections = lastKnownFacePosition
          ? await faceapi
              .detectAllFaces(videoElement, options)
              .withFaceExpressions()
          : await faceapi
              .detectAllFaces(videoElement, options)
              .withFaceExpressions();

        if (detections.length > 0) {
          lastKnownFacePosition = detections[0].box;
          const expressions = detections[0].expressions;
          const topExpression = getTopEmotion(expressions);
          const emotionType = formatEmotionText(topExpression);

          // Initialize history if needed
          if (!emotionStateHistory[participantId]) {
            emotionStateHistory[participantId] = {
              current: emotionType,
              lastSeen: Date.now(),
              confidence: 0,
            };
          }

          // Only update if we have consistent detection
          emotionStateHistory[participantId].confidence++;

          if (emotionStateHistory[participantId].confidence > 2) {
            emotionElement.textContent = emotionType;
            emotionElement.className = "participant-emotion";
            emotionStateHistory[participantId].current = emotionType;
            emotionStateHistory[participantId].lastSeen = Date.now();

            // Update emotion counts
            updateEmotionCount(participantId, emotionType.toLowerCase());

            // Only send emotion data if this is the local participant (main video)
            const isTutor = localStorage.getItem("type") === "tutor";
            const userEmail = participantId.split("||")[1];
            if (isTutor) {
              await sendEmotionData({
                lecture_code: currentRoom?.name,
                user_email: userEmail,
                emotion_type: emotionType,
              });
            }
          }
        } else {
          lastKnownFacePosition = null;
          // Only show "Away" if no detection for >5 seconds
          if (
            emotionStateHistory[participantId] &&
            Date.now() - emotionStateHistory[participantId].lastSeen > 5000
          ) {
            emotionElement.textContent = "Away from meeting";
            emotionElement.className = "participant-emotion away";
            emotionStateHistory[participantId].confidence = 0;
            updateEmotionCount(participantId, "away");

            const isTutor = localStorage.getItem("type") === "tutor";
            const userEmail = participantId.split("||")[1];
            if (isTutor) {
              await sendEmotionData({
                lecture_code: currentRoom?.name,
                user_email: userEmail,
                emotion_type: "away",
              });
            }
          }
        }
      } catch (error) {
        console.error(`Emotion detection error for ${participantId}:`, error);
      }
    }, 2000); // Increased interval

    participantEmotionTrackers[participantId] = {
      videoElement,
      intervalId,
    };
  };

  checkModelsAndStart().catch(console.error);
}

// Update emotion counts and UI
function updateEmotionCount(participantId, newEmotion) {
  // Only update if user is tutor
  if (localStorage.getItem("type") !== "tutor") return;

  const oldEmotion = participantEmotionStates[participantId];

  // Decrement old emotion count if it exists
  if (oldEmotion && emotionCounts[oldEmotion] > 0) {
    emotionCounts[oldEmotion]--;
  }

  // Increment new emotion count if it exists
  if (newEmotion && emotionCounts[newEmotion] !== undefined) {
    emotionCounts[newEmotion]++;
  }

  // Update participant's current emotion state
  if (newEmotion) {
    participantEmotionStates[participantId] = newEmotion;
  } else {
    // Participant disconnected, remove from tracking
    delete participantEmotionStates[participantId];
  }

  // Update UI
  updateEmotionCountUI();
}

// Update the emotion counters in the UI
function updateEmotionCountUI() {
  focusedCountElement.textContent = emotionCounts.focused;
  happyCountElement.textContent = emotionCounts.happy;
  sadCountElement.textContent = emotionCounts.sad;
  angryCountElement.textContent = emotionCounts.angry;
  surprisedCountElement.textContent = emotionCounts.surprised;
  confusedCountElement.textContent = emotionCounts.confused;
  distractedCountElement.textContent = emotionCounts.distracted;
  awayCountElement.textContent = emotionCounts.away;

  // Calculate engagement percentage (focused + happy + surprised are considered engaged)
  const totalParticipants = Object.keys(participantEmotionStates).length;
  const engagedParticipants =
    emotionCounts.focused + emotionCounts.happy + emotionCounts.surprised;
  const engagementPercentage =
    totalParticipants > 0
      ? Math.round((engagedParticipants / totalParticipants) * 100)
      : 0;

  engagementPercentageElement.textContent = `${engagementPercentage}%`;

  // Color based on engagement level
  if (engagementPercentage >= 70) {
    engagementPercentageElement.style.color = "#2ecc71";
  } else if (engagementPercentage >= 40) {
    engagementPercentageElement.style.color = "#f39c12";
  } else {
    engagementPercentageElement.style.color = "#e74c3c";
  }
}

// Helper function to send emotion data to API
async function sendEmotionData(data) {
  const formData = new FormData();
  formData.append("lecture_code", data["lecture_code"]);
  formData.append("user_email", data["user_email"]);
  formData.append("emotion_type", data["emotion_type"]);

  try {
    const response = await fetch(
      getBackendUrl("meetingroom/save_emotions.php"),
      {
        method: "POST",
        body: formData,
      }
    );

    const result = await response.json();

    if (!result.success) {
      console.error("Failed to save emotion data:", result.message);
    } else if (result.success) {
      console.log("sent");
      console.log(data["emotion_type"]);
    }
  } catch (error) {
    console.error("Error sending emotion data:", error);
  }
}

function removeTrack(track, participantIdentity) {
  const participantId = sanitizeId(participantIdentity);

  if (track && track.screenShare) {
    // Never detach the stage element itself, only clear it
    try {
      if (typeof track.detach === "function") track.detach();
    } catch (e) {}
    hideScreenShare();
    return;
  }

  // Detach and remove all DOM elements attached to this track
  const elements = track.detach();
  elements.forEach((el) => {
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  });

  attachedTracks.delete(track.id);

  // Clean up emotion detection
  if (participantEmotionTrackers[participantId]) {
    clearInterval(participantEmotionTrackers[participantId].intervalId);
    delete participantEmotionTrackers[participantId];
  }
}

function removeParticipant(participantIdentity) {
  const participantId = sanitizeId(participantIdentity);
  const wrapper = document.querySelector(
    `[data-participant-id="${participantId}"]`
  );

  if (wrapper) {
    wrapper.remove();
  }

  // Clean up emotion detection
  if (participantEmotionTrackers[participantId]) {
    clearInterval(participantEmotionTrackers[participantId].intervalId);
    delete participantEmotionTrackers[participantId];
  }

  // Clean up active speaker if needed
  if (activeSpeakerId === participantId) {
    activeSpeakerId = null;
  }

  // Remove from emotion counts
  updateEmotionCount(participantId, null);
}

function updateParticipantCount() {
  // Students don't see how many people are in the meeting
  if (!isTutorUser()) {
    participantCountElement.style.display = "none";
    return;
  }
  const count = currentRoom ? currentRoom.participants.size : 0;
  participantCountElement.textContent = `${count} participant${
    count !== 1 ? "s" : ""
  }`;
}

// Utility functions
async function loadEmotionModels() {
  if (emotionDetectionModelsLoaded) return;

  const MODEL_URL = "models";
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
  ]);

  emotionDetectionModelsLoaded = true;
  console.log("Emotion detection models loaded");
}

function getTopEmotion(expressions) {
  const sorted = Object.entries(expressions).sort((a, b) => b[1] - a[1]);
  return sorted[0][0];
}

function formatEmotionText(emotion) {
  const focusedEmotions = [
    "neutral",
    "happy",
    "sad",
    "shocked",
    "angry",
    "surprised",
    "disgusted",
    "bored",
    "confused",
    "fearful",
  ];
  return emotion == "neutral"
    ? "Focused"
    : !focusedEmotions.includes(emotion.toLowerCase())
    ? "Distracted"
    : capitalize(emotion);
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function sanitizeId(str) {
  return str.replace(/\s+/g, "-").toLowerCase();
}

function ensureAudioContext() {
  if (typeof AudioContext !== "undefined") {
    const audioContext = new AudioContext();
    if (audioContext.state === "suspended") {
      document.body.addEventListener(
        "click",
        () => {
          audioContext.resume().then(() => {
            console.log("Audio context resumed");
          });
        },
        { once: true }
      );
    }
  }
}

// Control functions
function updateButtonStates() {
  if (!currentRoom) return;

  // Update camera button (ignore the screen-share track)
  const videoPublications = Array.from(
    currentRoom.localParticipant.videoTracks.values()
  );
  const cameraPublication = videoPublications.find(
    (publication) => publication.track && !publication.track.screenShare
  );
  const videoEnabled = !!(
    cameraPublication && cameraPublication.track.isEnabled
  );
  toggleCameraBtn.innerHTML = videoEnabled
    ? '<i class="fas fa-video"></i>'
    : '<i class="fas fa-video-slash"></i>';
  toggleCameraBtn.classList.toggle("disabled", !videoEnabled);

  // Update mic button
  const audioEnabled =
    currentRoom.localParticipant.audioTracks.size > 0 &&
    Array.from(currentRoom.localParticipant.audioTracks.values())[0].track
      .isEnabled;
  toggleMicBtn.innerHTML = audioEnabled
    ? '<i class="fas fa-microphone"></i>'
    : '<i class="fas fa-microphone-slash"></i>';
  toggleMicBtn.classList.toggle("audio-active", audioEnabled);
  toggleMicBtn.classList.toggle("disabled", !audioEnabled);
}

function toggleCamera() {
  if (!currentRoom) return;

  // The tutor can lock cameras on
  if (!isTutorUser() && !studentsCanTurnCameraOff) {
    alert("The tutor turned camera muting off in this meeting.");
    return;
  }

  let enabled = true;
  currentRoom.localParticipant.videoTracks.forEach((publication) => {
    if (publication.track && !publication.track.screenShare) {
      const newState = !publication.track.isEnabled;
      publication.track.enable(newState);
      enabled = newState;
      updateButtonStates();
    }
  });

  // Tell the tutor so the tile can show the name instead
  sendDataMessage({ type: "camera-state", on: enabled });
}

function toggleMic() {
  if (!currentRoom) return;

  currentRoom.localParticipant.audioTracks.forEach((publication) => {
    if (publication.track) {
      const newState = !publication.track.isEnabled;
      publication.track.enable(newState);
      updateButtonStates();

      // Ensure audio context is resumed
      if (newState) {
        ensureAudioContext();
      }
    }
  });
}

async function shareScreen() {
  if (!currentRoom) return;

  try {
    const screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
    });
    const screenTrack = screenStream.getVideoTracks()[0];

    // The camera stays published: screen + camera + teaching at the same time
    const screenPublication = await currentRoom.localParticipant.publishTrack(
      screenTrack
    );

    showLocalScreenShare(screenTrack);
    updateButtonStates();

    screenTrack.onended = async () => {
      try {
        await currentRoom.localParticipant.unpublishTrack(
          screenPublication && screenPublication.track
            ? screenPublication.track
            : screenTrack
        );
        screenTrack.stop();
      } catch (e) {
        console.error("Error stopping screen share:", e);
      }
      hideScreenShare();
      updateButtonStates();
    };
  } catch (error) {
    console.error("Error sharing screen:", error);
    if (error && error.name !== "NotAllowedError") {
      alert("Error sharing screen. Please try again.");
    }
  }
}

function showLocalScreenShare(screenTrack) {
  screenShareVideo.srcObject = new MediaStream([screenTrack]);
  screenShareVideo.play().catch(console.error);
  setSharingMode(true);
}

function showRemoteScreenShare(track) {
  if (typeof track.attach === "function") {
    track.attach(screenShareVideo);
  } else {
    screenShareVideo.srcObject = new MediaStream([track.mediaStreamTrack]);
  }
  screenShareVideo.play().catch(console.error);
  setSharingMode(true);
}

function setSharingMode(on) {
  if (!stageElement) return;
  stageElement.classList.toggle("sharing", on);
}

function hideScreenShare() {
  if (screenShareVideo) {
    screenShareVideo.srcObject = null;
  }
  setSharingMode(false);
}

// Small JSON messages between participants (camera policy, camera state, hand)
function handleDataMessage(msg) {
  let data = null;
  try {
    data = JSON.parse(msg.text);
  } catch (e) {
    return;
  }
  if (!data || !data.type) return;

  const senderId = sanitizeId(msg.participantIdentity || "");
  const wrapper = document.querySelector(
    `[data-participant-id="${senderId}"]`
  );

  if (data.type === "camera-policy") {
    applyCameraPolicy(!!data.allowCameraOff);
  } else if (data.type === "camera-state") {
    if (wrapper) wrapper.classList.toggle("camera-off", !data.on);
  } else if (data.type === "raise-hand") {
    if (wrapper) wrapper.classList.toggle("hand-raised", !!data.raised);
  }
}

function applyCameraPolicy(allow) {
  studentsCanTurnCameraOff = allow;

  // The tutor's own controls are not affected
  if (isTutorUser()) return;

  toggleCameraBtn.classList.toggle("locked", !allow);
  toggleCameraBtn.title = allow ? "" : "The tutor locked the cameras on";

  if (!allow) {
    // Turn the camera back on if it was off
    if (currentRoom) {
      currentRoom.localParticipant.videoTracks.forEach((publication) => {
        if (
          publication.track &&
          !publication.track.screenShare &&
          !publication.track.isEnabled
        ) {
          publication.track.enable(true);
        }
      });
    }
    updateButtonStates();
    sendDataMessage({ type: "camera-state", on: true });
  }
}

function onCameraPolicyChange() {
  if (!allowCameraOffCheckbox) return;
  sendDataMessage({
    type: "camera-policy",
    allowCameraOff: allowCameraOffCheckbox.checked,
  });
}

function toggleRaiseHand() {
  handRaised = !handRaised;

  if (raiseHandBtn) {
    raiseHandBtn.classList.toggle("raised", handRaised);
    raiseHandBtn.title = handRaised ? "Lower your hand" : "Raise your hand";
  }

  sendDataMessage({ type: "raise-hand", raised: handRaised });
}

function updateControlsBasedOnUserType() {
  const shareScreenBtn = document.getElementById("shareScreenBtn");
  const tutor = isTutorUser();

  // Everyone can share their screen now
  if (shareScreenBtn) shareScreenBtn.style.display = "flex";

  // Raise hand is for students, meeting settings for the tutor
  if (raiseHandBtn) raiseHandBtn.style.display = tutor ? "none" : "flex";
  if (meetingSettings) meetingSettings.style.display = tutor ? "block" : "none";
  if (!tutor) participantCountElement.style.display = "none";
}

async function leaveMeeting() {
  // Get the lecture code and user email from wherever they're stored
  const lectureCode = currentRoom?.name || getCurrentLectureCode(); // Adjust based on your implementation
  const userEmail = localStorage.getItem("email") || "";
  try {
    // Call the API to end the meeting
    const response = await fetch(
      getBackendUrl("meetingroom/end_meeting.php"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          lecture_code: lectureCode,
          user_email: userEmail,
        }),
      }
    );

    const data = await response.json();

    if (!data.success) {
      console.error("Failed to end meeting on server:", data.message);
      // Optionally show error to user
    }

    // Proceed with disconnecting from the room
    if (currentRoom) {
      currentRoom.disconnect();
    } else {
      cleanupSession();
    }
    if (localStorage.getItem("type") === "tutor") {
      fetch(
        `${getBackendUrl("livekit/end.php")}?room=${lectureCode}`
      );
    }
    // Optional: Show success message
    console.log("Meeting ended successfully:", data.message);
  } catch (error) {
    console.error("Error ending meeting:", error);
    // Even if API fails, still try to disconnect locally
    if (currentRoom) {
      currentRoom.disconnect();
    } else {
      cleanupSession();
    }
  }
}

function cleanupSession() {
  showCallControls(false);

  // Clear all intervals
  Object.values(participantEmotionTrackers).forEach((tracker) => {
    if (tracker.intervalId) {
      clearInterval(tracker.intervalId);
    }
  });

  // Reset state
  attachedTracks.clear();
  currentRoom = null;
  activeSpeakerId = null;

  // Clear video elements
  tutorVideo.srcObject = null;
  hideScreenShare();
  studentCarousel.innerHTML = "";

  // Reset hand and camera policy
  handRaised = false;
  if (raiseHandBtn) raiseHandBtn.classList.remove("raised");
  if (allowCameraOffCheckbox) allowCameraOffCheckbox.checked = true;
  studentsCanTurnCameraOff = true;

  // Show meeting container again
  meetingContainer.style.display = "block";
  videoContainerWrapper.style.display = "none";

  // Reset buttons
  toggleCameraBtn.innerHTML = '<i class="fas fa-video"></i>';
  toggleCameraBtn.classList.remove("disabled");
  toggleMicBtn.innerHTML = '<i class="fas fa-microphone"></i>';
  toggleMicBtn.classList.remove("disabled");
  toggleMicBtn.classList.add("audio-active");

  // Reset participant count
  participantCountElement.textContent = "0 participants";

  // Reset emotion counts
  if (localStorage.getItem("type") === "tutor") {
    emotionCounts = {
      focused: 0,
      happy: 0,
      sad: 0,
      angry: 0,
      surprised: 0,
      disgusted: 0,
      confused: 0,
      fearful: 0,
      bored: 0,
      away: 0,
      distracted: 0,
    };
    updateEmotionCountUI();
  }
}
function toggleFullscreen(videoId) {
  const videoElement = document.getElementById(videoId);

  if (!document.fullscreenElement) {
    if (videoElement.requestFullscreen) {
      videoElement.requestFullscreen();
    } else if (videoElement.webkitRequestFullscreen) {
      videoElement.webkitRequestFullscreen(); // Safari
    } else if (videoElement.msRequestFullscreen) {
      videoElement.msRequestFullscreen(); // IE11
    }
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen(); // Safari
    } else if (document.msExitFullscreen) {
      document.msExitFullscreen(); // IE11
    }
  }
}

// Handle page unload
window.addEventListener("beforeunload", () => {
  if (currentRoom) {
    currentRoom.disconnect();
  }
});