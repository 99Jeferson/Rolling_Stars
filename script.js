/**
 * Escape user-controlled or external data before inserting into HTML to prevent XSS.
 * Use textContent when possible; use this only when building HTML strings.
 */
function escapeHtml(str) {
  if (str == null) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Smooth scroll to section functionality
function initScrollToTargets() {
  document.querySelectorAll("[data-scroll-target]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = btn.getAttribute("data-scroll-target");
      const el = document.querySelector(target);
      if (el) {
        window.scrollTo({
          top: el.offsetTop - 70,
          behavior: "smooth",
        });
      }
    });
  });
}

// Initialize scroll functionality when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initScrollToTargets);
} else {
  initScrollToTargets();
}

const heroSlides = Array.from(document.querySelectorAll(".hero-slide"));
const prevBtn = document.querySelector(".hero-prev");
const nextBtn = document.querySelector(".hero-next");
let currentSlide = 0;
let sliderInterval;

function showSlide(index) {
  heroSlides.forEach((slide, i) => {
    slide.classList.toggle("active", i === index);
  });
  currentSlide = index;
}

function nextSlide() {
  const next = (currentSlide + 1) % heroSlides.length;
  showSlide(next);
}

function prevSlide() {
  const prev = (currentSlide - 1 + heroSlides.length) % heroSlides.length;
  showSlide(prev);
}

function startSlider() {
  sliderInterval = setInterval(nextSlide, 7000);
}

function resetSlider() {
  clearInterval(sliderInterval);
  startSlider();
}

if (heroSlides.length > 0) {
  startSlider();

  if (nextBtn && prevBtn) {
    nextBtn.addEventListener("click", () => {
      nextSlide();
      resetSlider();
    });

    prevBtn.addEventListener("click", () => {
      prevSlide();
      resetSlider();
    });
  }
}

const bookingForm = document.getElementById("booking-form");
const bookingMessage = document.getElementById("booking-message");

// Real-time availability checking
const checkinInput = bookingForm ? bookingForm.querySelector("input[name='checkin']") : null;
const checkoutInput = bookingForm ? bookingForm.querySelector("input[name='checkout']") : null;
const roomTypeSelect = bookingForm ? bookingForm.querySelector("select[name='roomType']") : null;
const roomNumberSelect = bookingForm ? bookingForm.querySelector("select[name='roomNumber']") : null;

let availabilityDisplay = null;

// Create availability display element if form exists
if (bookingForm) {
  availabilityDisplay = document.createElement("div");
  availabilityDisplay.id = "availability-display";
  availabilityDisplay.style.cssText = "margin-top: 1.5rem; padding: 1rem; border-radius: 10px; background: rgba(212, 155, 59, 0.1); border: 1px solid rgba(212, 155, 59, 0.3); display: none;";
  bookingForm.appendChild(availabilityDisplay);
}

async function checkAvailability() {
  if (!bookingForm || !checkinInput || !checkoutInput || !availabilityDisplay) return;
  
  const checkin = checkinInput.value;
  const checkout = checkoutInput.value;
  const roomType = roomTypeSelect ? roomTypeSelect.value : null;
  
  if (!checkin || !checkout) {
    availabilityDisplay.style.display = "none";
    if (roomNumberSelect) {
      roomNumberSelect.disabled = false;
      roomNumberSelect.innerHTML = '<option value="">Select a room</option>';
      // Populate with default rooms based on type
      if (roomType) {
        populateRoomNumbers(roomType);
      }
    }
    return;
  }

  try {
    // If room type is selected, fetch room-specific availability
    if (roomType) {
      const res = await fetch(`/api/rooms/availability?checkIn=${checkin}&checkOut=${checkout}&roomType=${roomType}`);
      const roomData = await res.json();
      
      if (res.ok && roomData.rooms) {
        // Build room availability display with individual room numbers
        let html = `<strong style='color: var(--text);'>Room ${roomType} Availability:</strong><div style='display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 0.8rem; margin-top: 0.8rem;'>`;
        
        Object.values(roomData.rooms).forEach((room) => {
          const bgColor = room.status === "booked" ? "rgba(255, 77, 77, 0.2)" : "rgba(74, 222, 128, 0.2)";
          const borderColor = room.status === "booked" ? "#ff4d4d" : "#4ade80";
          const statusLabel = room.status === "booked" ? "BOOKED" : "AVAILABLE";
          const textColor = room.status === "booked" ? "#ff4d4d" : "#4ade80";
          
          html += `
            <div style='padding: 0.8rem; background: ${bgColor}; border-radius: 8px; border: 2px solid ${borderColor}; text-align: center;'>
              <div style='font-weight: 700; color: var(--text); font-size: 1.2rem; margin-bottom: 0.3rem;'>Room ${room.room_number}</div>
              <div style='font-size: 0.75rem; color: ${textColor}; font-weight: 600;'>${statusLabel}</div>
            </div>
          `;
        });
        
        html += "</div>";
        availabilityDisplay.innerHTML = html;
        availabilityDisplay.style.display = "block";
      } else {
        availabilityDisplay.style.display = "none";
      }
      
      // Populate room numbers
      if (roomNumberSelect) {
        roomNumberSelect.disabled = false;
        populateRoomNumbers(roomType);
      }
    } else {
      // If no room type selected, show summary
      const res = await fetch(`/api/availability?checkIn=${checkin}&checkOut=${checkout}`);
      const data = await res.json();
      
      if (!res.ok) {
        availabilityDisplay.style.display = "none";
        if (roomNumberSelect) {
          roomNumberSelect.disabled = false;
        }
        return;
      }

      // Build availability HTML summary
      let html = "<strong style='color: var(--text);'>Room Availability:</strong><div style='display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.8rem; margin-top: 0.8rem;'>";
      
      Object.entries(data).forEach(([type, info]) => {
        const statusColor = info.status === "available" ? "#4ade80" : "#ff4d4d";
        const statusText = info.available > 0 ? `${info.available} Available` : "Fully Booked";
        
        html += `
          <div style='padding: 0.8rem; background: rgba(0,0,0,0.3); border-radius: 8px; border-left: 3px solid ${statusColor};'>
            <div style='text-transform: capitalize; font-weight: 600; color: var(--text); margin-bottom: 0.3rem;'>${type}</div>
            <div style='font-size: 0.85rem; color: var(--muted);'>${info.available}/${info.total} rooms</div>
            <div style='font-size: 0.75rem; color: ${statusColor}; margin-top: 0.3rem; font-weight: 600;'>${statusText}</div>
          </div>
        `;
      });
      
      html += "</div>";
      availabilityDisplay.innerHTML = html;
      availabilityDisplay.style.display = "block";
    }
  } catch (err) {
    console.error("Error checking availability:", err);
    availabilityDisplay.style.display = "none";
    if (roomNumberSelect) {
      roomNumberSelect.disabled = false;
    }
  }
}

function populateRoomNumbers(roomType) {
  if (!roomNumberSelect) return;
  const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
  const totalRooms = roomCounts[roomType] || 0;
  
  roomNumberSelect.innerHTML = '<option value="">Select a room</option>';
  for (let i = 1; i <= totalRooms; i++) {
    const option = document.createElement("option");
    option.value = i;
    option.textContent = `Room ${i}`;
    roomNumberSelect.appendChild(option);
  }
  roomNumberSelect.disabled = false;
}

// Check availability when dates change
if (checkinInput && checkoutInput) {
  checkinInput.addEventListener("change", checkAvailability);
  checkoutInput.addEventListener("change", checkAvailability);
  
  // Re-check when room type changes to show specific room availability
  if (roomTypeSelect) {
    roomTypeSelect.addEventListener("change", () => {
      const roomType = roomTypeSelect.value;
      if (roomType) {
        populateRoomNumbers(roomType);
        checkAvailability();
      }
    });
    
    // Initialize room numbers for default room type if set
    if (roomTypeSelect.value) {
      populateRoomNumbers(roomTypeSelect.value);
    }
  }
  
  // Re-check every 30 seconds for real-time updates
  setInterval(checkAvailability, 30000);
}

if (bookingForm && bookingMessage) {
  bookingForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    bookingMessage.className = "booking-message";
    const guestName = (bookingForm.guestName && bookingForm.guestName.value) ? bookingForm.guestName.value.trim() : "";
    const email = (bookingForm.email && bookingForm.email.value) ? bookingForm.email.value.trim() : "";
    const checkin = bookingForm.checkin.value;
    const checkout = bookingForm.checkout.value;
    const guests = parseInt(bookingForm.guests.value, 10);
    const roomType = bookingForm.roomType.value;
    const roomNumber = bookingForm.roomNumber ? parseInt(bookingForm.roomNumber.value, 10) : null;

    if (!guestName || !email || !checkin || !checkout || !roomType || !roomNumber) {
      bookingMessage.textContent = "Please fill in all required fields, including selecting a room.";
      bookingMessage.classList.add("error");
      return;
    }

    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    if (d2 <= d1) {
      bookingMessage.textContent = "Check-out date must be after check-in date.";
      bookingMessage.classList.add("error");
      return;
    }

    if (isNaN(guests) || guests < 1) {
      bookingMessage.textContent = "At least one guest is required.";
      bookingMessage.classList.add("error");
      return;
    }

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName,
          email,
          checkIn: checkin,
          checkOut: checkout,
          guests,
          roomType,
          roomNumber,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        bookingMessage.textContent = data.error || "Booking failed. Please try again.";
        bookingMessage.classList.add("error");
        return;
      }

      const dashboardUrl = "dashboard.html?email=" + encodeURIComponent(email);
      bookingMessage.innerHTML = "Booking confirmed! <a href=\"" + dashboardUrl + "\" class=\"booking-dashboard-link\">View your bookings</a>";
      bookingMessage.classList.add("success");
      bookingForm.reset();
      availabilityDisplay.style.display = "none";
      
      // Re-check availability after booking (real-time update)
      setTimeout(checkAvailability, 1000);
    } catch (err) {
      bookingMessage.textContent = "Unable to reach the server. Please try again later.";
      bookingMessage.classList.add("error");
    }
  });
}

const roomsData = [
  {
    id: 1,
    name: "Standard City View",
    type: "standard",
    price: 120,
    capacity: 2,
    size: 24,
    image: "https://images.pexels.com/photos/164595/pexels-photo-164595.jpeg",
  },
  {
    id: 2,
    name: "Standard Twin",
    type: "standard",
    price: 140,
    capacity: 3,
    size: 26,
    image: "https://images.pexels.com/photos/271639/pexels-photo-271639.jpeg",
  },
  {
    id: 3,
    name: "Deluxe Corner Suite",
    type: "deluxe",
    price: 220,
    capacity: 3,
    size: 34,
    image: "https://images.pexels.com/photos/271639/pexels-photo-258154.jpeg",
  },
  {
    id: 4,
    name: "Deluxe Pool View",
    type: "deluxe",
    price: 260,
    capacity: 4,
    size: 36,
    image: "https://images.pexels.com/photos/261102/pexels-photo-261102.jpeg",
  },
  {
    id: 5,
    name: "Executive Suite",
    type: "suite",
    price: 340,
    capacity: 4,
    size: 42,
    image: "https://images.pexels.com/photos/262048/pexels-photo-262048.jpeg",
  },
  {
    id: 6,
    name: "Presidential Suite",
    type: "suite",
    price: 420,
    capacity: 6,
    size: 58,
    image: "https://images.pexels.com/photos/1571458/pexels-photo-1571458.jpeg",
  },
];

const roomsListEl = document.getElementById("rooms-list");
const filterTypeEl = document.getElementById("filter-type");
const filterPriceEl = document.getElementById("filter-price");
const filterPriceValueEl = document.getElementById("filter-price-value");
const filterCapacityEl = document.getElementById("filter-capacity");

function renderRooms(rooms) {
  if (!roomsListEl) return;
  roomsListEl.innerHTML = "";
  if (rooms.length === 0) {
    roomsListEl.innerHTML = "<p>No rooms match your filters yet. Try adjusting the options above.</p>";
    return;
  }
  rooms.forEach((room) => {
    const card = document.createElement("article");
    card.className = "room-card";
    const name = escapeHtml(room.name);
    const type = escapeHtml(room.type);
    card.innerHTML =
      '<div class="room-image">' +
      '<img src="' + escapeHtml(room.image) + '" alt="' + name + '" />' +
      '<span class="room-tag">' + type + "</span>" +
      "</div>" +
      '<div class="room-body">' +
      '<div class="room-title">' + name + "</div>" +
      '<div class="room-meta">' +
      "<span>" + Number(room.size) + " m²</span>" +
      "<span>Up to " + Number(room.capacity) + " guest" + (room.capacity > 1 ? "s" : "") + "</span>" +
      "</div>" +
      '<div class="room-price">From <strong>$' + Number(room.price) + "</strong> / night</div>" +
      "</div>";
    roomsListEl.appendChild(card);
  });
}

function applyRoomFilters() {
  const type = filterTypeEl ? filterTypeEl.value : "all";
  const maxPrice = filterPriceEl ? Number(filterPriceEl.value) : 450;
  const minCapacity = filterCapacityEl ? Number(filterCapacityEl.value) || 1 : 1;

  const filtered = roomsData.filter((room) => {
    const matchesType = type === "all" || room.type === type;
    const matchesPrice = room.price <= maxPrice;
    const matchesCapacity = room.capacity >= minCapacity;
    return matchesType && matchesPrice && matchesCapacity;
  });

  renderRooms(filtered);
}

if (filterPriceEl && filterPriceValueEl) {
  filterPriceValueEl.textContent = `$${filterPriceEl.value}`;
  filterPriceEl.addEventListener("input", () => {
    filterPriceValueEl.textContent = `$${filterPriceEl.value}`;
    applyRoomFilters();
  });
}

if (filterTypeEl) {
  filterTypeEl.addEventListener("change", applyRoomFilters);
}

if (filterCapacityEl) {
  filterCapacityEl.addEventListener("input", applyRoomFilters);
}

renderRooms(roomsData);
applyRoomFilters();

const lightbox = document.getElementById("lightbox");
const lightboxImage = document.getElementById("lightbox-image");
const lightboxClose = document.querySelector(".lightbox-close");

document.querySelectorAll(".gallery-item").forEach((img) => {
  img.addEventListener("click", () => {
    if (!lightbox || !lightboxImage) return;
    lightboxImage.src = img.src;
    lightboxImage.alt = img.alt;
    lightbox.classList.add("open");
  });
});

if (lightbox && lightboxClose) {
  lightboxClose.addEventListener("click", () => {
    lightbox.classList.remove("open");
  });

  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) {
      lightbox.classList.remove("open");
    }
  });
}

const yearEl = document.getElementById("year");
if (yearEl) {
  yearEl.textContent = new Date().getFullYear();
}

const testiSlides = Array.from(document.querySelectorAll(".testi-slide"));
const testiPrev = document.querySelector(".testi-prev");
const testiNext = document.querySelector(".testi-next");
const testiDots = Array.from(document.querySelectorAll(".testi-dot"));
let testiIndex = 0;
let testiInterval;

function showTestimonial(index) {
  if (!testiSlides.length) return;
  testiSlides.forEach((slide, i) => {
    slide.classList.toggle("active", i === index);
  });
  testiDots.forEach((dot, i) => {
    dot.classList.toggle("active", i === index);
  });
  testiIndex = index;
}

function nextTestimonial() {
  const next = (testiIndex + 1) % testiSlides.length;
  showTestimonial(next);
}

function prevTestimonial() {
  const prev = (testiIndex - 1 + testiSlides.length) % testiSlides.length;
  showTestimonial(prev);
}

function startTestimonialSlider() {
  if (!testiSlides.length) return;
  testiInterval = setInterval(nextTestimonial, 8000);
}

function resetTestimonialSlider() {
  clearInterval(testiInterval);
  startTestimonialSlider();
}

if (testiSlides.length) {
  startTestimonialSlider();

  if (testiNext && testiPrev) {
    testiNext.addEventListener("click", () => {
      nextTestimonial();
      resetTestimonialSlider();
    });
    testiPrev.addEventListener("click", () => {
      prevTestimonial();
      resetTestimonialSlider();
    });
  }

  testiDots.forEach((dot) => {
    dot.addEventListener("click", () => {
      const index = Number(dot.dataset.index) || 0;
      showTestimonial(index);
      resetTestimonialSlider();
    });
  });
}

// ============== Contact Form Handler ==============
const contactForm = document.querySelector(".contact-form");

if (contactForm) {
  contactForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const nameInput = contactForm.querySelector("#contact-name");
    const emailInput = contactForm.querySelector("#contact-email");
    const messageInput = contactForm.querySelector("#contact-message");

    if (!nameInput || !emailInput || !messageInput) {
      console.error("Contact form fields not found");
      return;
    }

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const message = messageInput.value.trim();

    if (!name || !email || !message) {
      alert("Please fill in all fields");
      return;
    }

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message }),
      });

      const data = await res.json();

      if (!res.ok) {
        alert("Error: " + (data.error || "Failed to send message"));
        return;
      }

      // Show success message
      alert(data.message);

      // Reset form
      contactForm.reset();
    } catch (err) {
      console.error("Contact form error:", err);
      alert("Unable to send message. Please try again later.");
    }
  });
}

const loginModal = document.getElementById("login-modal");
const openLoginBtn = document.getElementById("open-login");
const closeLoginBtn = document.getElementById("close-login");
const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");

function openLogin() {
  if (!loginModal) return;
  loginModal.classList.add("open");
}

function closeLogin() {
  if (!loginModal) return;
  loginModal.classList.remove("open");
}

if (openLoginBtn) {
  openLoginBtn.addEventListener("click", openLogin);
}

if (closeLoginBtn) {
  closeLoginBtn.addEventListener("click", closeLogin);
}

if (loginModal) {
  loginModal.addEventListener("click", (e) => {
    if (e.target === loginModal) {
      closeLogin();
    }
  });
}

if (loginForm && loginMessage) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginMessage.className = "login-message";
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value.trim();

    // Session-based authentication - only email needed
    if (!email) {
      loginMessage.textContent = "Please enter your email to access your bookings.";
      loginMessage.classList.add("error");
      return;
    }

    // Show loading state
    loginMessage.textContent = "Checking your email with our system...";
    loginMessage.classList.remove("error");
    const submitBtn = loginForm.querySelector("button[type='submit']");
    const originalBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Logging in...";

    try {
      // Call server to validate and create session
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" }, 
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        loginMessage.textContent = data.error || "Login failed";
        loginMessage.classList.add("error");
      } else {
        // Save session token to localStorage
        localStorage.setItem("sessionToken", data.sessionToken);
        localStorage.setItem("userEmail", data.email);
        
        loginMessage.textContent = data.message + " Redirecting to your dashboard...";
        loginMessage.classList.add("success");
        loginForm.reset();

        // Redirect after a short delay
        setTimeout(() => {
          window.location.href = "dashboard.html";
        }, 1500);
      }
    } catch (err) {
      console.error("Login error:", err);
      loginMessage.textContent = "Connection error. Please try again.";
      loginMessage.classList.add("error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalBtnText;
    }
  });
}


