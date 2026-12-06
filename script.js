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
const staffPortalLink = document.getElementById("staff-portal-link");

function parseDdMmYyyy(value) {
  if (!value) return null;
  const match = /^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})$/.exec(String(value).trim());
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

function toIsoDate(value) {
  const parsed = parseDdMmYyyy(value);
  if (!parsed) return null;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
}

// Update UI profile views based on stored tokens
function syncStaffPortalVisibility() {
  const role = localStorage.getItem("userRole");
  const email = localStorage.getItem("userEmail");
  const showStaffPortal = role === "admin" && email === "rollingstars33@gmail.com";
  if (staffPortalLink) staffPortalLink.hidden = !showStaffPortal;
}

syncStaffPortalVisibility();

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
  
  const checkin = toIsoDate(checkinInput.value);
  const checkout = toIsoDate(checkoutInput.value);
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
    // If room type is selected, fetch room-specific availability from v1 system controller path
    if (roomType) {
      const [roomRes, datesRes] = await Promise.all([
        fetch(`/api/v1/system-cottages/all?checkIn=${checkin}&checkOut=${checkout}&roomType=${roomType}`),
        fetch(`/api/v1/system-cottages/filter/type?roomType=${roomType}`)
      ]);
      
      const roomData = await roomRes.json();
      
      if (roomRes.ok && roomData) {
        // Build room availability display with individual room numbers
        let html = `<strong style='color: var(--text);'>Room ${roomType.toUpperCase()} Availability:</strong><div style='display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 0.8rem; margin-top: 0.8rem;'>`;
        
        roomData.forEach((room) => {
          // Evaluating state fields mapping from Spring Boot entity
          const isBooked = room.status === "BOOKED" || room.status == "PARTIAL_BOOKING" || room.status == "OCCUPIED";
          const bgColor = isBooked ? "rgba(255, 77, 77, 0.2)" : "rgba(74, 222, 128, 0.2)";
          const borderColor = isBooked ? "#ff4d4d" : "#4ade80";
          const statusLabel = isBooked ? "RESERVED" : "AVAILABLE";
          const textColor = isBooked ? "#ff4d4d" : "#4ade80";
          
          html += `
            <div style='padding: 0.8rem; background: ${bgColor}; border-radius: 8px; border: 2px solid ${borderColor}; text-align: center;'>
              <div style='font-weight: 700; color: var(--text); font-size: 1.2rem; margin-bottom: 0.3rem;'>Room ${room.roomNumber || room.id}</div>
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
      // General overview mapping through v1 controller endpoints
      const res = await fetch(`/api/v1/system-cottages/all`);
      const data = await res.json();
      
      if (!res.ok) {
        availabilityDisplay.style.display = "none";
        if (roomNumberSelect) {
          roomNumberSelect.disabled = false;
        }
        return;
      }

      let html = "<strong style='color: var(--text);'>Room Type Summary States:</strong><div style='display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.8rem; margin-top: 0.8rem;'>";
      
      // Compute status counts dynamically from Spring Boot collection list response
      const summary = { standard: { total: 8, available: 8 }, deluxe: { total: 6, available: 6 }, suite: { total: 4, available: 4 } };
      data.forEach(room => {
        const type = String(room.type || room.roomType).toLowerCase();
        if (summary[type]) {
          if (room.status === "BOOKED" || room.status === "OCCUPIED" || room.status === "PARTIAL_BOOKING") {
            summary[type].available = Math.max(0, summary[type].available - 1);
          }
        }
      });

      Object.entries(summary).forEach(([type, info]) => {
        const statusColor = info.available > 0 ? "#4ade80" : "#ff4d4d";
        const statusText = info.available > 0 ? `${info.available} Available` : "Fully Booked";
        
        html += `
          <div style='padding: 0.8rem; background: rgba(0,0,0,0.3); border-radius: 8px; border-left: 3px solid ${statusColor};'>
            <div style='text-transform: capitalize; font-weight: 600; color: var(--text); margin-bottom: 0.3rem;'>${type}</div>
            <div style='font-size: 0.85rem; color: var(--muted);'>${info.available}/${info.total} cottages</div>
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

async function populateRoomNumbers(roomType) {
  if (!roomNumberSelect) return;
  
  try {
    // Fetch filter query data from our updated v1 CottagesController endpoint
    const res = await fetch(`/api/v1/system-cottages/filter/type?roomType=${encodeURIComponent(roomType)}`);
    const rooms = await res.json();
    
    roomNumberSelect.innerHTML = '<option value="">Select a room</option>';
    
    if (res.ok && Array.isArray(rooms)) {
      rooms.forEach((room) => {
        const isVacant = room.status !== "BOOKED" && room.status !== "OCCUPIED" && room.status !== "PARTIAL_BOOKING";
        if (isVacant) {
          const option = document.createElement("option");
          option.value = room.roomNumber || room.id;
          option.textContent = `Room ${room.roomNumber || room.id} (Available)`;
          roomNumberSelect.appendChild(option);
        }
      });
      
      if (roomNumberSelect.options.length === 1) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "No cottages vacant for this tier";
        option.disabled = true;
        roomNumberSelect.appendChild(option);
      }
    } else {
      const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
      const totalRooms = roomCounts[roomType] || 0;
      for (let i = 1; i <= totalRooms; i++) {
        const option = document.createElement("option");
        option.value = i;
        option.textContent = `Room ${i}`;
        roomNumberSelect.appendChild(option);
      }
    }
    
    roomNumberSelect.disabled = false;
  } catch (err) {
    console.error("Error fetching room references:", err);
    roomNumberSelect.innerHTML = '<option value="">Select a room</option>';
    const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
    const totalRooms = roomCounts[roomType] || 0;
    for (let i = 1; i <= totalRooms; i++) {
      const option = document.createElement("option");
      option.value = i;
      option.textContent = `Room ${i}`;
      roomNumberSelect.appendChild(option);
    }
    roomNumberSelect.disabled = false;
  }
}

// Check availability when dates change
if (checkinInput && checkoutInput) {
  checkinInput.addEventListener("change", async () => {
    await checkAvailability();
    if (roomTypeSelect && roomTypeSelect.value) {
      await populateRoomNumbers(roomTypeSelect.value);
    }
  });
  checkoutInput.addEventListener("change", async () => {
    await checkAvailability();
    if (roomTypeSelect && roomTypeSelect.value) {
      await populateRoomNumbers(roomTypeSelect.value);
    }
  });
  
  if (roomTypeSelect) {
    roomTypeSelect.addEventListener("change", async () => {
      const roomType = roomTypeSelect.value;
      if (roomType) {
        await populateRoomNumbers(roomType);
        checkAvailability();
      } else {
        if (roomNumberSelect) {
          roomNumberSelect.innerHTML = '<option value="">Select a room</option>';
          roomNumberSelect.disabled = true;
        }
      }
    });
    
    if (roomTypeSelect.value) {
      populateRoomNumbers(roomTypeSelect.value);
    }
  }
}

// MODIFIED BOOKING FORM WITH COMMITMENT DEPOSIT & COST CALCULATIONS
if (bookingForm && bookingMessage) {
  bookingForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    bookingMessage.className = "booking-message";
    const guestName = (bookingForm.guestName && bookingForm.guestName.value) ? bookingForm.guestName.value.trim() : "";
    const email = (bookingForm.email && bookingForm.email.value) ? bookingForm.email.value.trim() : "";
    const checkin = toIsoDate(bookingForm.checkin.value);
    const checkout = toIsoDate(bookingForm.checkout.value);
    const guests = parseInt(bookingForm.guests.value, 10);
    const roomType = bookingForm.roomType.value;
    const roomNumber = bookingForm.roomNumber ? parseInt(bookingForm.roomNumber.value, 10) : null;
    const customerPhone = bookingForm.customerPhone ? bookingForm.customerPhone.value.trim() : "";
    const paymentMethod = bookingForm.paymentMethod ? bookingForm.paymentMethod.value : "";

    if (!guestName || !email || !roomType || !roomNumber || !customerPhone || !paymentMethod) {
      bookingMessage.textContent = "Please complete all required booking fields and choose a mobile money provider.";
      bookingMessage.classList.add("error");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      bookingMessage.textContent = "Please enter a valid email address. We'll send your booking confirmation there.";
      bookingMessage.classList.add("error");
      return;
    }

    if (!checkin || !checkout) {
      bookingMessage.textContent = "Please enter valid check-in and check-out dates in dd/mm/yyyy format.";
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

    const totalNights = Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24));
    const pricingMatrix = { standard: 120000, deluxe: 180000, suite: 250000 };
    const baseRatePerNight = pricingMatrix[roomType] || 100000;
    const totalAmount = baseRatePerNight * totalNights;
    
    const commitmentFeePaid = 50000; 
    const balanceRemaining = totalAmount - commitmentFeePaid;

    try {
      // Relayed downstream to Node router which calls CottagesController /reserve/online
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
          customerPhone,
          paymentMethod,
          commitmentFeePaid
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        bookingMessage.textContent = data.error || "Booking failed. Please try again.";
        bookingMessage.classList.add("error");
        return;
      }

      bookingMessage.innerHTML = `
        <div style='padding: 1rem; margin-top: 0.5rem; text-align: left; line-height: 1.5;'>
          <span style='color: #fbbf24; font-weight: bold; font-size: 1.1rem;'>Reservation Held — Pending Commitment Fee</span><br/><br/>
          <strong>Total Stay:</strong> UGX ${totalAmount.toLocaleString()}<br/>
          <strong>Commitment Fee Required:</strong> UGX ${commitmentFeePaid.toLocaleString()}<br/>
          <strong style='color: #fca5a5;'>Balance Due at Check-In:</strong> UGX ${balanceRemaining.toLocaleString()}<br/>
          <strong>Mobile Money Provider:</strong> ${paymentMethod.toUpperCase()}<br/><br/>
          <p style='margin: 0; font-size: 0.85rem; background: rgba(255,255,255,0.1); padding: 0.6rem; border-radius: 6px;'>
            Your room is reserved for the next 15 minutes. Please complete the commitment fee below to secure your booking. The remaining balance can be settled when you check in at the Rolling Star Hotel Reception.
          </p>
        </div>
      `;
      
      const notificationText = "Once you complete the commitment fee payment, a confirmation email will be sent to your inbox with your full booking details.";

      if (data.paymentUrl) {
        bookingMessage.innerHTML += `
          <div style='margin-top: 1rem;'>
            <a href='${data.paymentUrl}' target='_blank' rel='noopener noreferrer' style='display: inline-block; padding: 0.75rem 1.5rem; background: #2563eb; color: #fff; border-radius: 8px; text-decoration: none; font-weight: 600;'>Pay Commitment Fee via ${paymentMethod.toUpperCase()}</a>
          </div>
        `;
      }

      bookingMessage.innerHTML += `
        <div style='margin-top: 1rem; padding: 0.85rem; background: rgba(56, 189, 248, 0.1); border-radius: 8px; border: 1px solid rgba(56, 189, 248, 0.3); font-size: 0.9rem;'>
          ${notificationText}
        </div>
      `;
      bookingMessage.classList.add("success");
      bookingForm.reset();
      availabilityDisplay.style.display = "none";
      
      setTimeout(checkAvailability, 1000);
      try {
        const pending = {
          id: data.booking && data.booking.id ? data.booking.id : null,
          reservation_expires: data.booking && data.booking.reservation_expires ? data.booking.reservation_expires : null,
          paymentUrl: data.paymentUrl || null,
          email,
          phone: customerPhone,
        };
        if (pending.id) {
          localStorage.setItem('pendingBooking', JSON.stringify(pending));
        }
      } catch (err) {
        // ignore storage errors
      }
    } catch (err) {
      bookingMessage.textContent = "Unable to reach the server. Please try again later.";
      bookingMessage.classList.add("error");
    }
  });
}

// Resume pending booking flow if exists
function renderPendingBooking() {
  try {
    const raw = localStorage.getItem('pendingBooking');
    if (!raw) return;
    const pending = JSON.parse(raw);
    if (!pending || !pending.id) return;

    const container = document.createElement('div');
    container.id = 'pending-booking-box';
    container.style = 'padding:1rem;border:1px solid rgba(255,255,255,0.08);margin-bottom:1rem;border-radius:8px;background:rgba(255,255,255,0.02);';
    container.innerHTML = `
      <strong>You have an unfinished booking (ID: ${escapeHtml(String(pending.id))})</strong>
      <div style="margin-top:0.6rem">
        <a id="pending-pay-link" href="${pending.paymentUrl || '#'}" target="_blank" style="color:#60a5fa; font-weight:600;">Complete Payment</a>
        &nbsp;|&nbsp;
        <button id="pending-check-btn" style="padding:0.35rem 0.6rem; border-radius:6px; border:1px solid rgba(255,255,255,0.06); background:transparent;">Check Payment Status</button>
        &nbsp;|&nbsp;
        <button id="pending-clear-btn" style="padding:0.35rem 0.6rem; border-radius:6px; border:1px solid rgba(255,255,255,0.1); background:transparent;color:#ff6b6b;">Clear</button>
      </div>
      <div id="pending-status" style="margin-top:0.6rem;color:var(--muted);"></div>
    `;

    if (bookingForm && bookingForm.parentNode) {
      bookingForm.parentNode.insertBefore(container, bookingForm);
    } else if (bookingMessage && bookingMessage.parentNode) {
      bookingMessage.parentNode.insertBefore(container, bookingMessage);
    }

    document.getElementById('pending-check-btn').addEventListener('click', async () => {
      const statusEl = document.getElementById('pending-status');
      statusEl.textContent = 'Checking...';
      try {
        const res = await fetch(`/api/bookings/${pending.id}/guest?email=${encodeURIComponent(pending.email || '')}&phone=${encodeURIComponent(pending.phone || '')}`);
        const json = await res.json();
        if (!res.ok) {
          statusEl.textContent = json.error || 'Could not fetch booking status';
          return;
        }
        statusEl.textContent = `Status: ${json.status}.`;
        if (json.status === 'confirmed') {
          localStorage.removeItem('pendingBooking');
          statusEl.textContent += ' Booking confirmed — thank you!';
        }
      } catch (err) {
        statusEl.textContent = 'Network error while checking status.';
      }
    });

    document.getElementById('pending-clear-btn').addEventListener('click', () => {
      localStorage.removeItem('pendingBooking');
      const el = document.getElementById('pending-booking-box');
      if (el) el.remove();
    });
  } catch (err) {
    // ignore
  }
}

// Attempt to render pending booking on load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderPendingBooking);
} else {
  renderPendingBooking();
}

const roomsData = [
  {
    id: 1,
    name: "Standard City View",
    type: "standard",
    price: 120000,
    capacity: 2,
    size: 24,
    image: "https://images.pexels.com/photos/164595/pexels-photo-164595.jpeg",
  },
  {
    id: 2,
    name: "Standard Twin",
    type: "standard",
    price: 120000,
    capacity: 3,
    size: 26,
    image: "https://images.pexels.com/photos/271639/pexels-photo-271639.jpeg",
  },
  {
    id: 3,
    name: "Deluxe Corner Suite",
    type: "deluxe",
    price: 180000,
    capacity: 3,
    size: 34,
    image: "https://images.pexels.com/photos/258154/pexels-photo-258154.jpeg",
  },
  {
    id: 4,
    name: "Deluxe Pool View",
    type: "deluxe",
    price: 180000,
    capacity: 4,
    size: 36,
    image: "https://images.pexels.com/photos/261102/pexels-photo-261102.jpeg",
  },
  {
    id: 5,
    name: "Executive Suite",
    type: "suite",
    price: 250000,
    capacity: 4,
    size: 42,
    image: "https://images.pexels.com/photos/262048/pexels-photo-262048.jpeg",
  },
  {
    id: 6,
    name: "Presidential Suite",
    type: "suite",
    price: 250000,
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
      '<img src="' + escapeHtml(room.image) + '" alt="' + name + '" loading="lazy" decoding="async" />' +
      '<span class="room-tag">' + type + "</span>" +
      "</div>" +
      '<div class="room-body">' +
      '<div class="room-title">' + name + "</div>" +
      '<div class="room-meta">' +
      "<span>" + Number(room.size) + " m²</span>" +
      "<span>Up to " + Number(room.capacity) + " guest" + (room.capacity > 1 ? "s" : "") + "</span>" +
      "</div>" +
      '<div class="room-price">From <strong>UGX ' + Number(room.price).toLocaleString() + "</strong> / night</div>" +
      "</div>";
    roomsListEl.appendChild(card);
  });
}

function applyRoomFilters() {
  const type = filterTypeEl ? filterTypeEl.value : "all";
  const maxPrice = filterPriceEl ? Number(filterPriceEl.value) : 1500000;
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
  filterPriceValueEl.textContent = `UGX ${Number(filterPriceEl.value).toLocaleString()}`;
  filterPriceEl.addEventListener("input", () => {
    filterPriceValueEl.textContent = `UGX ${Number(filterPriceEl.value).toLocaleString()}`;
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

      alert(data.message);
      contactForm.reset();
    } catch (err) {
      console.error("Contact form error:", err);
      alert("Unable to send message. Please try again later.");
    }
  });
}


// =========================================================================
//                  ADMINISTRATIVE & RECEPTION DESK INTEGRATIONS
// =========================================================================

// Base API URL pointing directly to your active Spring Boot server in Eclipse
const API_BASE_URL = 'http://localhost:8080/api/v1/system-cottages';

/**
 * FRONT-DESK RECEPTIONIST CHECK-IN
 * Invoked on the administrative dashboard when a client physically arrives.
 * Passes the booking ID and wraps the National ID (NIN) cleanly in a JSON payload.
 */
async function completeFrontDeskCheckIn(bookingId, nationalID) {
  try {
    const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}/check-in`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ nin: nationalID })
    });

    if (!response.ok) throw new Error(`Check-in failed with status: ${response.status}`);
    
    const updatedBooking = await response.json();
    alert(`Check-in successful! Room status changed to OCCUPIED.`);
    return updatedBooking;
  } catch (error) {
    console.error('Error handling front-desk check-in:', error);
  }
}

/**
 * FLUTTERWAVE DESK SETTLEMENT ENGINE
 * Used at checkout or arrival to clear balance via Mobile Money/Card through Flutterwave Sandbox.
 */
async function settleBalanceWithFlutterwave(bookingId, transactionReference) {
  try {
    const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}/settle-balance-flutterwave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ transactionReference: transactionReference })
    });

    const data = await response.json();
    if (data.status === 'SUCCESS') {
      console.log('Balance cleared via Flutterwave:', data.updatedBooking);
      return data.updatedBooking;
    } else {
      throw new Error(data.message);
    }
  } catch (error) {
    console.error('Flutterwave desk processing failed:', error);
  }
}

/**
 * REAL-TIME COTTAGE POLLING POOL
 * Fetches current states of all cottages to live-render the grid view layout.
 */
async function refreshCottageGrid() {
  try {
    const response = await fetch(`${API_BASE_URL}/all`);
    if (!response.ok) throw new Error('Failed to fetch rooms');
    
    const cottages = await response.json();
    console.log('Latest cottage states loaded:', cottages);
    return cottages;
  } catch (error) {
    console.error('Error polling cottage room status:', error);
  }
}

const navToggle = document.getElementById("nav-toggle");
const mainNavigation = document.getElementById("main-navigation");

function closeMobileNav() {
  if (!navToggle || !mainNavigation) return;
  navToggle.classList.remove("open");
  mainNavigation.classList.remove("open");
  navToggle.setAttribute("aria-expanded", "false");
  navToggle.setAttribute("aria-label", "Open navigation menu");
}

if (navToggle && mainNavigation) {
  navToggle.addEventListener("click", () => {
    const isOpen = mainNavigation.classList.toggle("open");
    navToggle.classList.toggle("open", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
    navToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  });

  mainNavigation.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMobileNav);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMobileNav();
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) closeMobileNav();
  }, { passive: true });
}

let availabilityRefreshTimer = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    clearTimeout(availabilityRefreshTimer);
    availabilityRefreshTimer = setTimeout(checkAvailability, 300);
  }
});

function initFooterSocialLinks() {
  fetch('/api/social')
    .then((response) => response.ok ? response.json() : Promise.reject())
    .then((social) => {
      const whatsapp = document.getElementById('footer-whatsapp');
      const instagram = document.getElementById('footer-instagram');
      const tiktok = document.getElementById('footer-tiktok');
      const youtube = document.getElementById('footer-youtube');
      if (whatsapp) whatsapp.href = `https://wa.me/${social.whatsapp || '256709596556'}`;
      if (instagram) instagram.href = `https://instagram.com/${social.instagram || 'rollingstarscottages'}`;
      if (tiktok) tiktok.href = `https://www.tiktok.com/@${social.tiktok || 'rollingstarscottages'}`;
      if (youtube) youtube.href = social.youtube || 'https://youtube.com/@RollingStarCottages';
    })
    .catch(() => {});
}

initFooterSocialLinks();

const loginModal = document.getElementById("login-modal");
const openLoginBtn = document.getElementById("open-login");
const closeLoginBtn = document.getElementById("close-login");
const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");

function openLogin() {
  if (!loginModal) return;
  loginModal.hidden = false;
  loginModal.classList.add("open");
  document.body.classList.add("modal-open");
  const emailInput = document.getElementById("login-email");
  if (emailInput) setTimeout(() => emailInput.focus(), 50);
}

function closeLogin() {
  if (!loginModal) return;
  loginModal.classList.remove("open");
  document.body.classList.remove("modal-open");
  setTimeout(() => { loginModal.hidden = true; }, 200);
}

if (openLoginBtn) openLoginBtn.addEventListener("click", openLogin);
if (closeLoginBtn) closeLoginBtn.addEventListener("click", closeLogin);

if (loginModal) {
  loginModal.addEventListener("click", (event) => {
    if (event.target === loginModal) closeLogin();
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && loginModal && loginModal.classList.contains("open")) closeLogin();
});

if (loginForm && loginMessage) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginMessage.className = "login-message";

    const emailInput = document.getElementById("login-email");
    const email = emailInput ? emailInput.value.trim().toLowerCase() : "";
    if (!email) {
      loginMessage.textContent = "Please enter your staff email address.";
      loginMessage.classList.add("error");
      return;
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        loginMessage.textContent = data.error || "Invalid staff credentials.";
        loginMessage.classList.add("error");
        return;
      }

      localStorage.setItem("sessionToken", data.sessionToken);
      localStorage.setItem("userRole", data.role || "admin");
      localStorage.setItem("userEmail", data.email || email);
      loginMessage.textContent = "Login successful. Opening the dashboard...";
      loginMessage.classList.add("success");
      syncStaffPortalVisibility();
      setTimeout(() => {
        closeLogin();
        window.location.href = "dashboard.html";
      }, 700);
    } catch (error) {
      console.error("Staff login error:", error);
      loginMessage.textContent = "Unable to reach the server. Please try again.";
      loginMessage.classList.add("error");
    }
  });
}