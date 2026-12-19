/**
 * Escape user-controlled or external data before inserting into HTML to prevent XSS.
 */
function escapeHtml(str) {
  if (str == null) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

const PRICING_MATRIX = {
  standard: 120000,
  deluxe: 180000,
  suite: 250000,
};

const ROOM_COUNTS = {
  standard: 8,
  deluxe: 6,
  suite: 4,
};

const COMMITMENT_FEE = 50000;

// Smooth scroll to section functionality
function initScrollToTargets() {
  document.querySelectorAll("[data-scroll-target]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = btn.getAttribute("data-scroll-target");
      const el = document.querySelector(target);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initScrollToTargets);
} else {
  initScrollToTargets();
}

// ---------- Hero Slider ----------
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
  if (!heroSlides.length) return;
  showSlide((currentSlide + 1) % heroSlides.length);
}

function prevSlide() {
  if (!heroSlides.length) return;
  showSlide((currentSlide - 1 + heroSlides.length) % heroSlides.length);
}

function startSlider() {
  if (heroSlides.length > 1) {
    sliderInterval = setInterval(nextSlide, 7000);
  }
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

// ---------- Date Helpers & Flatpickr ----------
function parseDdMmYyyy(value) {
  if (!value) return null;
  const trimmed = String(value).trim();
  const isoMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }
  const match = /^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})$/.exec(trimmed);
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

function formatDdMmYyyy(date) {
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

// ---------- Staff Portal Visibility ----------
const staffPortalLink = document.getElementById("staff-portal-link");

function syncStaffPortalVisibility() {
  const role = localStorage.getItem("userRole");
  const token = localStorage.getItem("sessionToken");
  const showStaffPortal = role === "admin" && Boolean(token);
  if (staffPortalLink) staffPortalLink.hidden = !showStaffPortal;
}

syncStaffPortalVisibility();

// ---------- Booking Form, Live Availability & Stay Summary ----------
const bookingForm = document.getElementById("booking-form");
const bookingMessage = document.getElementById("booking-message");
const checkinInput = bookingForm ? bookingForm.querySelector("input[name='checkin']") : null;
const checkoutInput = bookingForm ? bookingForm.querySelector("input[name='checkout']") : null;
const roomTypeSelect = bookingForm ? bookingForm.querySelector("select[name='roomType']") : null;
const roomNumberSelect = bookingForm ? bookingForm.querySelector("select[name='roomNumber']") : null;
const guestsInput = bookingForm ? bookingForm.querySelector("input[name='guests']") : null;
const submitBookingBtn = bookingForm ? bookingForm.querySelector("button[type='submit']") : null;

let availabilityDisplay = null;
let inlineSummaryEl = null;

if (bookingForm) {
  availabilityDisplay = document.getElementById("availability-display");
  if (!availabilityDisplay) {
    availabilityDisplay = document.createElement("div");
    availabilityDisplay.id = "availability-display";
    const submitTarget = submitBookingBtn || bookingForm.lastElementChild;
    bookingForm.insertBefore(availabilityDisplay, submitTarget);
  }

  inlineSummaryEl = document.getElementById("stay-inline-summary");
}

// Initialize Flatpickr cleanly if loaded
function initDatePickers() {
  if (!window.flatpickr || !checkinInput || !checkoutInput) return;

  if (!checkinInput._flatpickr) {
    window.flatpickr(checkinInput, {
      dateFormat: "d/m/Y",
      minDate: "today",
      allowInput: true,
      disableMobile: true,
      onChange: (selectedDates) => {
        if (selectedDates[0] && checkoutInput._flatpickr) {
          const nextDay = new Date(selectedDates[0]);
          nextDay.setDate(nextDay.getDate() + 1);
          checkoutInput._flatpickr.set("minDate", nextDay);
          const currentOut = parseDdMmYyyy(checkoutInput.value);
          if (!currentOut || currentOut <= selectedDates[0]) {
            checkoutInput._flatpickr.setDate(nextDay, true);
          }
        }
        updateStaySummary();
        checkAvailability();
      },
    });
  }

  if (!checkoutInput._flatpickr) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    window.flatpickr(checkoutInput, {
      dateFormat: "d/m/Y",
      minDate: tomorrow,
      allowInput: true,
      disableMobile: true,
      onChange: () => {
        updateStaySummary();
        checkAvailability();
      },
    });
  }
}

function updateStaySummary() {
  if (!bookingForm) return;
  const checkin = checkinInput ? toIsoDate(checkinInput.value) : null;
  const checkout = checkoutInput ? toIsoDate(checkoutInput.value) : null;
  const roomType = roomTypeSelect ? roomTypeSelect.value : "";
  const roomNumber = roomNumberSelect ? roomNumberSelect.value : "";
  const guests = guestsInput ? parseInt(guestsInput.value, 10) || 1 : 1;

  const d1 = checkin ? new Date(checkin) : null;
  const d2 = checkout ? new Date(checkout) : null;
  const nights = d1 && d2 && d2 > d1 ? Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)) : 0;
  const rate = PRICING_MATRIX[roomType] || 0;
  const totalAmount = nights > 0 && rate > 0 ? nights * rate : 0;
  const balanceDue = totalAmount > 0 ? Math.max(0, totalAmount - COMMITMENT_FEE) : 0;

  if (inlineSummaryEl) {
    if (nights > 0 && rate > 0) {
      inlineSummaryEl.innerHTML = `
        <span><strong>${nights} night${nights > 1 ? "s" : ""}</strong> &middot; ${escapeHtml(roomType.toUpperCase())}${roomNumber ? ` (Room #${escapeHtml(roomNumber)})` : ""}</span>
        <span>Total: <strong class="summary-highlight">UGX ${totalAmount.toLocaleString()}</strong> &middot; Deposit now: <strong>UGX ${COMMITMENT_FEE.toLocaleString()}</strong> &middot; Balance at check-in: <strong>UGX ${balanceDue.toLocaleString()}</strong></span>
      `;
      inlineSummaryEl.hidden = false;
    } else {
      inlineSummaryEl.innerHTML = `<span>Select check-in, check-out, and a room type to preview your stay total and UGX ${COMMITMENT_FEE.toLocaleString()} commitment deposit.</span>`;
      inlineSummaryEl.hidden = false;
    }
  }

  // Update sidebar summary on booking.html if present
  const sideRoom = document.getElementById("summary-room");
  const sideDates = document.getElementById("summary-dates");
  const sideNights = document.getElementById("summary-nights");
  const sideGuests = document.getElementById("summary-guests");
  const sideTotal = document.getElementById("summary-total");
  const sideBalance = document.getElementById("summary-balance");

  if (sideRoom) {
    const labelMap = { standard: "Standard Cottage", deluxe: "Deluxe Double Room", suite: "VIP Executive Suite" };
    sideRoom.textContent = roomType
      ? `${labelMap[roomType] || roomType}${roomNumber ? ` · Room #${roomNumber}` : ""}`
      : "Not selected yet";
  }
  if (sideDates) {
    sideDates.textContent = checkin && checkout ? `${checkinInput.value} → ${checkoutInput.value}` : "Select dates";
  }
  if (sideNights) {
    sideNights.textContent = nights > 0 ? `${nights} night${nights > 1 ? "s" : ""}` : "—";
  }
  if (sideGuests) {
    sideGuests.textContent = `${guests} guest${guests > 1 ? "s" : ""}`;
  }
  if (sideTotal) {
    sideTotal.textContent = totalAmount > 0 ? `UGX ${totalAmount.toLocaleString()}` : "—";
  }
  if (sideBalance) {
    sideBalance.textContent = totalAmount > 0 ? `UGX ${balanceDue.toLocaleString()}` : "—";
  }
}

function renderRoomDropdownOptions(rooms, roomType) {
  if (!roomNumberSelect) return;
  const previousValue = roomNumberSelect.value;
  roomNumberSelect.innerHTML = '<option value="">Select a room</option>';

  if (Array.isArray(rooms) && rooms.length > 0) {
    rooms.forEach((room) => {
      const isVacant = room.status !== "BOOKED" && room.status !== "OCCUPIED" && room.status !== "PARTIAL_BOOKING";
      if (isVacant) {
        const option = document.createElement("option");
        const num = room.roomNumber || room.id;
        option.value = num;
        option.textContent = `Room #${num} (Available)`;
        roomNumberSelect.appendChild(option);
      }
    });

    if (roomNumberSelect.options.length === 1) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No rooms available for these dates";
      option.disabled = true;
      roomNumberSelect.appendChild(option);
    }
  } else {
    const totalRooms = ROOM_COUNTS[roomType] || 0;
    for (let i = 1; i <= totalRooms; i++) {
      const option = document.createElement("option");
      option.value = i;
      option.textContent = `Room #${i}`;
      roomNumberSelect.appendChild(option);
    }
  }

  if (previousValue && Array.from(roomNumberSelect.options).some((opt) => opt.value === previousValue)) {
    roomNumberSelect.value = previousValue;
  }
  roomNumberSelect.disabled = !roomType;
}

function syncSelectedRoomCard() {
  if (!availabilityDisplay || !roomNumberSelect) return;
  const currentVal = String(roomNumberSelect.value || "");
  availabilityDisplay.querySelectorAll(".availability-room[data-room-number]").forEach((card) => {
    const isMatch = card.getAttribute("data-room-number") === currentVal && currentVal !== "";
    card.classList.toggle("selected", isMatch);
    card.setAttribute("aria-pressed", String(isMatch));
  });
}

async function populateRoomNumbers(roomType, checkin = null, checkout = null) {
  if (!roomNumberSelect) return;
  if (!roomType) {
    roomNumberSelect.innerHTML = '<option value="">Select room type first</option>';
    roomNumberSelect.disabled = true;
    return;
  }

  try {
    const endpoint =
      checkin && checkout
        ? `/api/v1/system-cottages/all?checkIn=${encodeURIComponent(checkin)}&checkOut=${encodeURIComponent(checkout)}&roomType=${encodeURIComponent(roomType)}`
        : `/api/v1/system-cottages/filter/type?roomType=${encodeURIComponent(roomType)}`;

    const res = await fetch(endpoint);
    const rooms = await res.json();
    if (res.ok && Array.isArray(rooms)) {
      renderRoomDropdownOptions(rooms, roomType);
    } else {
      renderRoomDropdownOptions(null, roomType);
    }
  } catch (err) {
    renderRoomDropdownOptions(null, roomType);
  }
  syncSelectedRoomCard();
  updateStaySummary();
}

async function checkAvailability() {
  if (!bookingForm || !checkinInput || !checkoutInput || !availabilityDisplay) return;

  const checkin = toIsoDate(checkinInput.value);
  const checkout = toIsoDate(checkoutInput.value);
  const roomType = roomTypeSelect ? roomTypeSelect.value : "";

  if (!checkin || !checkout) {
    availabilityDisplay.style.display = "none";
    if (roomType) {
      await populateRoomNumbers(roomType);
    } else if (roomNumberSelect) {
      roomNumberSelect.innerHTML = '<option value="">Select room type first</option>';
      roomNumberSelect.disabled = true;
    }
    return;
  }

  const d1 = new Date(checkin);
  const d2 = new Date(checkout);
  if (d2 <= d1) {
    availabilityDisplay.style.display = "none";
    return;
  }

  try {
    if (roomType) {
      const roomRes = await fetch(
        `/api/v1/system-cottages/all?checkIn=${encodeURIComponent(checkin)}&checkOut=${encodeURIComponent(checkout)}&roomType=${encodeURIComponent(roomType)}`
      );
      const roomData = await roomRes.json();

      if (roomRes.ok && Array.isArray(roomData)) {
        let html = `
          <div class="availability-header">
            <strong>${escapeHtml(roomType.toUpperCase())} Room Availability</strong>
            <span class="availability-hint">Tap an available room below to select it</span>
          </div>
          <div class="availability-grid">
        `;

        roomData.forEach((room) => {
          const isBooked = room.status === "BOOKED" || room.status === "PARTIAL_BOOKING" || room.status === "OCCUPIED";
          const roomNum = Number(room.roomNumber || room.id);
          const statusClass = isBooked ? "reserved" : "available";
          const statusLabel = isBooked ? "RESERVED" : "AVAILABLE";

          if (isBooked) {
            html += `
              <div class="availability-room ${statusClass}" aria-disabled="true">
                <div class="availability-room-number">Room #${roomNum}</div>
                <div class="availability-status ${statusClass}">${statusLabel}</div>
              </div>
            `;
          } else {
            html += `
              <button type="button" class="availability-room ${statusClass}" data-room-number="${roomNum}" aria-pressed="false">
                <div class="availability-room-number">Room #${roomNum}</div>
                <div class="availability-status ${statusClass}">${statusLabel}</div>
              </button>
            `;
          }
        });

        html += "</div>";
        availabilityDisplay.innerHTML = html;
        availabilityDisplay.style.display = "block";

        availabilityDisplay.querySelectorAll("button[data-room-number]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (!roomNumberSelect) return;
            roomNumberSelect.value = btn.getAttribute("data-room-number");
            syncSelectedRoomCard();
            updateStaySummary();
          });
        });

        renderRoomDropdownOptions(roomData, roomType);
        syncSelectedRoomCard();
      } else {
        availabilityDisplay.style.display = "none";
        renderRoomDropdownOptions(null, roomType);
      }
    } else {
      const res = await fetch(`/api/v1/system-cottages/all?checkIn=${encodeURIComponent(checkin)}&checkOut=${encodeURIComponent(checkout)}`);
      const data = await res.json();

      if (!res.ok || !Array.isArray(data)) {
        availabilityDisplay.style.display = "none";
        return;
      }

      const summary = {
        standard: { label: "Standard Cottage", total: 8, available: 8 },
        deluxe: { label: "Deluxe Double", total: 6, available: 6 },
        suite: { label: "Executive Suite", total: 4, available: 4 },
      };

      data.forEach((room) => {
        const type = String(room.type || room.roomType || "").toLowerCase();
        if (summary[type] && (room.status === "BOOKED" || room.status === "OCCUPIED" || room.status === "PARTIAL_BOOKING")) {
          summary[type].available = Math.max(0, summary[type].available - 1);
        }
      });

      let html = `
        <div class="availability-header">
          <strong>Availability for Your Dates</strong>
          <span class="availability-hint">Choose a room type to pick your room number</span>
        </div>
        <div class="availability-summary-grid">
      `;

      Object.entries(summary).forEach(([type, info]) => {
        const stateClass = info.available > 0 ? "available" : "reserved";
        const statusText = info.available > 0 ? `${info.available} of ${info.total} available` : "Fully Booked";
        html += `
          <div class="availability-summary ${stateClass}">
            <div style="font-weight:700;color:var(--text);">${escapeHtml(info.label)}</div>
            <div class="availability-status ${stateClass}" style="margin-top:0.25rem;">${escapeHtml(statusText)}</div>
          </div>
        `;
      });

      html += "</div>";
      availabilityDisplay.innerHTML = html;
      availabilityDisplay.style.display = "block";
    }
  } catch (err) {
    availabilityDisplay.style.display = "none";
    if (roomType) {
      renderRoomDropdownOptions(null, roomType);
    }
  }
}

// Wire booking field listeners
if (bookingForm) {
  initDatePickers();

  if (checkinInput) {
    checkinInput.addEventListener("change", () => {
      updateStaySummary();
      checkAvailability();
    });
  }

  if (checkoutInput) {
    checkoutInput.addEventListener("change", () => {
      updateStaySummary();
      checkAvailability();
    });
  }

  if (roomTypeSelect) {
    roomTypeSelect.addEventListener("change", async () => {
      const roomType = roomTypeSelect.value;
      const checkin = checkinInput ? toIsoDate(checkinInput.value) : null;
      const checkout = checkoutInput ? toIsoDate(checkoutInput.value) : null;

      if (roomType) {
        await populateRoomNumbers(roomType, checkin, checkout);
        await checkAvailability();
      } else {
        if (roomNumberSelect) {
          roomNumberSelect.innerHTML = '<option value="">Select room type first</option>';
          roomNumberSelect.disabled = true;
        }
        await checkAvailability();
      }
      updateStaySummary();
    });
  }

  if (roomNumberSelect) {
    roomNumberSelect.addEventListener("change", () => {
      syncSelectedRoomCard();
      updateStaySummary();
    });
  }

  if (guestsInput) {
    guestsInput.addEventListener("input", updateStaySummary);
  }

  // Apply URL parameters (?room=standard|deluxe|suite&checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD)
  try {
    const params = new URLSearchParams(window.location.search);
    const paramRoom = (params.get("room") || "").toLowerCase();
    const paramIn = params.get("checkIn");
    const paramOut = params.get("checkOut");

    if (paramIn && checkinInput) {
      const parsedIn = parseDdMmYyyy(paramIn);
      if (parsedIn) {
        if (checkinInput._flatpickr) checkinInput._flatpickr.setDate(parsedIn, false);
        else checkinInput.value = formatDdMmYyyy(parsedIn);
      }
    }
    if (paramOut && checkoutInput) {
      const parsedOut = parseDdMmYyyy(paramOut);
      if (parsedOut) {
        if (checkoutInput._flatpickr) checkoutInput._flatpickr.setDate(parsedOut, false);
        else checkoutInput.value = formatDdMmYyyy(parsedOut);
      }
    }
    if (roomTypeSelect && ["standard", "deluxe", "suite"].includes(paramRoom)) {
      roomTypeSelect.value = paramRoom;
      populateRoomNumbers(
        paramRoom,
        checkinInput ? toIsoDate(checkinInput.value) : null,
        checkoutInput ? toIsoDate(checkoutInput.value) : null
      );
    } else if (roomTypeSelect && !roomTypeSelect.value && roomNumberSelect) {
      roomNumberSelect.disabled = true;
      roomNumberSelect.innerHTML = '<option value="">Select room type first</option>';
    }
    if (checkinInput && checkoutInput && toIsoDate(checkinInput.value) && toIsoDate(checkoutInput.value)) {
      checkAvailability();
    }
  } catch (e) {
    // ignore query param errors
  }

  updateStaySummary();
}

// ---------- Booking Form Submission ----------
if (bookingForm && bookingMessage) {
  bookingForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    bookingMessage.className = "booking-message";
    bookingMessage.textContent = "";

    const guestName = bookingForm.guestName ? bookingForm.guestName.value.trim() : "";
    const email = bookingForm.email ? bookingForm.email.value.trim() : "";
    const checkin = toIsoDate(bookingForm.checkin.value);
    const checkout = toIsoDate(bookingForm.checkout.value);
    const guests = parseInt(bookingForm.guests.value, 10);
    const roomType = bookingForm.roomType.value;
    const roomNumber = bookingForm.roomNumber ? parseInt(bookingForm.roomNumber.value, 10) : null;
    const customerPhone = bookingForm.customerPhone ? bookingForm.customerPhone.value.trim() : "";
    const paymentMethod = bookingForm.paymentMethod ? bookingForm.paymentMethod.value : "";

    const showBookingError = (msg) => {
      bookingMessage.textContent = msg;
      bookingMessage.className = "booking-message error";
      bookingMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    if (!guestName || !email || !roomType || !roomNumber || !customerPhone || !paymentMethod) {
      showBookingError("Please complete all required fields, select a room number, and choose a mobile money provider.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showBookingError("Please enter a valid email address. We'll send your booking confirmation there.");
      return;
    }

    if (!checkin || !checkout) {
      showBookingError("Please select valid check-in and check-out dates (dd/mm/yyyy).");
      return;
    }

    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    if (d2 <= d1) {
      showBookingError("Check-out date must be after check-in date.");
      return;
    }

    if (isNaN(guests) || guests < 1) {
      showBookingError("At least one guest is required.");
      return;
    }

    const totalNights = Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24));
    const baseRatePerNight = PRICING_MATRIX[roomType] || 120000;
    const totalAmount = baseRatePerNight * totalNights;
    const commitmentFeePaid = COMMITMENT_FEE;
    const balanceRemaining = Math.max(0, totalAmount - commitmentFeePaid);

    const originalBtnText = submitBookingBtn ? submitBookingBtn.textContent : "Confirm Booking";
    if (submitBookingBtn) {
      submitBookingBtn.disabled = true;
      submitBookingBtn.textContent = "Reserving Room...";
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
          customerPhone,
          paymentMethod,
          commitmentFeePaid,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        showBookingError(data.error || "Booking could not be completed. Please check room availability and try again.");
        return;
      }

      const safeProvider = escapeHtml(paymentMethod.toUpperCase());
      const payButton = data.paymentUrl
        ? `<div style="margin-top:0.85rem;"><a href="${escapeHtml(data.paymentUrl)}" target="_blank" rel="noopener noreferrer" class="primary-btn">Pay Commitment Fee via ${safeProvider}</a></div>`
        : "";

      bookingMessage.innerHTML = `
        <div class="booking-confirmation-card">
          <div class="booking-confirmation-title">Reservation Held — Pending Commitment Fee</div>
          <div><strong>Room:</strong> ${escapeHtml(roomType.toUpperCase())} &middot; Room #${Number(roomNumber)} (${totalNights} night${totalNights > 1 ? "s" : ""})</div>
          <div><strong>Total Stay:</strong> UGX ${totalAmount.toLocaleString()}</div>
          <div><strong>Commitment Fee Required:</strong> UGX ${commitmentFeePaid.toLocaleString()}</div>
          <div><strong>Balance Due at Check-In:</strong> UGX ${balanceRemaining.toLocaleString()}</div>
          <div><strong>Mobile Money Provider:</strong> ${safeProvider}</div>
          <p class="booking-confirmation-note">
            Your room is reserved for the next 15 minutes. Complete the commitment fee below to lock in your booking; the remaining balance can be settled at reception on arrival.
          </p>
          ${payButton}
          <p class="booking-confirmation-note" style="margin-bottom:0;">
            Once payment is confirmed, a full confirmation email will be sent to your inbox.
          </p>
        </div>
      `;
      bookingMessage.className = "booking-message success";
      bookingMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });

      bookingForm.reset();
      if (checkinInput && checkinInput._flatpickr) checkinInput._flatpickr.clear();
      if (checkoutInput && checkoutInput._flatpickr) checkoutInput._flatpickr.clear();
      if (roomNumberSelect) {
        roomNumberSelect.innerHTML = '<option value="">Select room type first</option>';
        roomNumberSelect.disabled = true;
      }
      if (availabilityDisplay) availabilityDisplay.style.display = "none";
      updateStaySummary();

      try {
        const pending = {
          id: data.booking && data.booking.id ? data.booking.id : null,
          reservation_expires: data.booking && data.booking.reservation_expires ? data.booking.reservation_expires : null,
          paymentUrl: data.paymentUrl || null,
          email,
          phone: customerPhone,
        };
        if (pending.id) {
          localStorage.setItem("pendingBooking", JSON.stringify(pending));
        }
      } catch (storageErr) {
        // ignore storage errors
      }
    } catch (err) {
      showBookingError("Unable to reach the booking server right now. Please try again in a moment.");
    } finally {
      if (submitBookingBtn) {
        submitBookingBtn.disabled = false;
        submitBookingBtn.textContent = originalBtnText;
      }
    }
  });
}

// ---------- Resume Pending Booking Banner ----------
function renderPendingBooking() {
  try {
    const raw = localStorage.getItem("pendingBooking");
    if (!raw || !bookingForm) return;
    const pending = JSON.parse(raw);
    if (!pending || !pending.id) return;
    if (document.getElementById("pending-booking-box")) return;

    const container = document.createElement("div");
    container.id = "pending-booking-box";
    container.className = "pending-booking-box";
    container.innerHTML = `
      <strong>You have an unfinished reservation (Ref #${escapeHtml(String(pending.id))})</strong>
      <div class="pending-booking-actions">
        ${pending.paymentUrl ? `<a id="pending-pay-link" href="${escapeHtml(pending.paymentUrl)}" target="_blank" rel="noopener noreferrer" class="primary-btn" style="min-height:38px;padding:0.45rem 0.95rem;font-size:0.78rem;">Complete Payment</a>` : ""}
        <button type="button" id="pending-check-btn" class="pending-btn">Check Status</button>
        <button type="button" id="pending-clear-btn" class="pending-btn pending-btn--danger">Dismiss</button>
      </div>
      <div id="pending-status" style="margin-top:0.55rem;font-size:0.86rem;color:var(--muted);"></div>
    `;

    bookingForm.parentNode.insertBefore(container, bookingForm);

    document.getElementById("pending-check-btn").addEventListener("click", async () => {
      const statusEl = document.getElementById("pending-status");
      statusEl.textContent = "Checking reservation status...";
      try {
        const res = await fetch(
          `/api/bookings/${pending.id}/guest?email=${encodeURIComponent(pending.email || "")}&phone=${encodeURIComponent(pending.phone || "")}`
        );
        const json = await res.json();
        if (!res.ok) {
          statusEl.textContent = json.error || "Could not fetch booking status.";
          return;
        }
        statusEl.textContent = `Current status: ${json.status}.`;
        if (json.status === "confirmed") {
          localStorage.removeItem("pendingBooking");
          statusEl.textContent += " Your booking is confirmed — thank you!";
        }
      } catch (err) {
        statusEl.textContent = "Unable to reach the server to check status.";
      }
    });

    document.getElementById("pending-clear-btn").addEventListener("click", () => {
      localStorage.removeItem("pendingBooking");
      container.remove();
    });
  } catch (err) {
    // ignore
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderPendingBooking);
} else {
  renderPendingBooking();
}

// ---------- Rooms Explorer (Home Page) ----------
const roomsData = [
  {
    id: 1,
    name: "Standard Garden Cottage",
    type: "standard",
    price: 120000,
    capacity: 2,
    size: 24,
    description: "Cozy private cottage with comfortable queen bedding, hot shower, and serene garden views.",
    image: "images_vids/IMG-20260407-WA0059.jpg",
  },
  {
    id: 2,
    name: "Standard Twin Cottage",
    type: "standard",
    price: 120000,
    capacity: 3,
    size: 26,
    description: "Ideal for friends or colleagues, featuring twin beds, work desk, Wi-Fi, and breakfast.",
    image: "images_vids/IMG-20260404-WA0070.jpg",
  },
  {
    id: 3,
    name: "Deluxe Double Room",
    type: "deluxe",
    price: 180000,
    capacity: 3,
    size: 34,
    description: "Spacious cottage suite with sitting lounge, veranda seating, and upgraded bath amenities.",
    image: "images_vids/IMG-20260407-WA0060.jpg",
  },
  {
    id: 4,
    name: "Deluxe Courtyard View",
    type: "deluxe",
    price: 180000,
    capacity: 4,
    size: 36,
    description: "Bright, airy retreat overlooking the manicured courtyard — perfect for small families.",
    image: "images_vids/IMG-20260407-WA0061.jpg",
  },
  {
    id: 5,
    name: "VIP Executive Suite",
    type: "suite",
    price: 250000,
    capacity: 4,
    size: 46,
    description: "Our signature executive cottage with separate lounge area, king bed, and priority service.",
    image: "images_vids/IMG-20260404-WA0074.jpg",
  },
  {
    id: 6,
    name: "Presidential Family Suite",
    type: "suite",
    price: 250000,
    capacity: 6,
    size: 58,
    description: "Generous layout tailored for extended stays, families, or VIP guests seeking maximum privacy.",
    image: "images_vids/IMG-20260404-WA0076.jpg",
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
    roomsListEl.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:var(--muted);">No rooms match your filters. Try adjusting the price or guest count above.</p>';
    return;
  }

  rooms.forEach((room) => {
    const card = document.createElement("article");
    card.className = "room-card";
    const name = escapeHtml(room.name);
    const type = escapeHtml(room.type);
    const desc = escapeHtml(room.description || "");
    card.innerHTML = `
      <div class="room-image">
        <img src="${escapeHtml(room.image)}" alt="${name}" loading="lazy" decoding="async" />
        <span class="room-tag">${type}</span>
      </div>
      <div class="room-body">
        <div class="room-title">${name}</div>
        <p class="room-desc">${desc}</p>
        <div class="room-meta">
          <span>${Number(room.size)} m&sup2;</span>
          <span>Up to ${Number(room.capacity)} guest${room.capacity > 1 ? "s" : ""}</span>
        </div>
        <div class="room-footer">
          <div class="room-price">Per night<strong>UGX ${Number(room.price).toLocaleString()}</strong></div>
          <a href="booking.html?room=${encodeURIComponent(room.type)}" class="room-book-btn">Reserve</a>
        </div>
      </div>
    `;
    roomsListEl.appendChild(card);
  });
}

function applyRoomFilters() {
  const type = filterTypeEl ? filterTypeEl.value : "all";
  const maxPrice = filterPriceEl ? Number(filterPriceEl.value) : 300000;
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

if (filterTypeEl) filterTypeEl.addEventListener("change", applyRoomFilters);
if (filterCapacityEl) filterCapacityEl.addEventListener("input", applyRoomFilters);

if (roomsListEl) {
  applyRoomFilters();
}

// ---------- Gallery Lightbox ----------
const lightbox = document.getElementById("lightbox");
const lightboxImage = document.getElementById("lightbox-image");
const lightboxClose = document.querySelector(".lightbox-close");

document.querySelectorAll(".gallery-item").forEach((img) => {
  img.addEventListener("click", () => {
    if (!lightbox || !lightboxImage) return;
    lightboxImage.src = img.src;
    lightboxImage.alt = img.alt;
    lightbox.classList.add("open");
    document.body.classList.add("modal-open");
  });
});

function closeLightbox() {
  if (!lightbox) return;
  lightbox.classList.remove("open");
  document.body.classList.remove("modal-open");
}

if (lightbox && lightboxClose) {
  lightboxClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });
}

// ---------- Footer Year ----------
const yearEl = document.getElementById("year");
if (yearEl) {
  yearEl.textContent = new Date().getFullYear();
}

// ---------- Testimonials Slider ----------
const testiSlides = Array.from(document.querySelectorAll(".testi-slide"));
const testiPrev = document.querySelector(".testi-prev");
const testiNext = document.querySelector(".testi-next");
const testiDots = Array.from(document.querySelectorAll(".testi-dot"));
let testiIndex = 0;
let testiInterval;

function showTestimonial(index) {
  if (!testiSlides.length) return;
  testiSlides.forEach((slide, i) => slide.classList.toggle("active", i === index));
  testiDots.forEach((dot, i) => dot.classList.toggle("active", i === index));
  testiIndex = index;
}

function nextTestimonial() {
  showTestimonial((testiIndex + 1) % testiSlides.length);
}

function prevTestimonial() {
  showTestimonial((testiIndex - 1 + testiSlides.length) % testiSlides.length);
}

function startTestimonialSlider() {
  if (testiSlides.length > 1) {
    testiInterval = setInterval(nextTestimonial, 8000);
  }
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
      showTestimonial(Number(dot.dataset.index) || 0);
      resetTestimonialSlider();
    });
  });
}

// ---------- FAQ Accordion ----------
document.querySelectorAll(".faq-question").forEach((btn) => {
  btn.addEventListener("click", () => {
    const item = btn.closest(".faq-item");
    if (!item) return;

    const wasOpen = item.classList.contains("open");
    document.querySelectorAll(".faq-item.open").forEach((openItem) => {
      openItem.classList.remove("open");
      const openButton = openItem.querySelector(".faq-question");
      if (openButton) openButton.setAttribute("aria-expanded", "false");
    });

    const isOpen = !wasOpen;
    item.classList.toggle("open", isOpen);
    btn.setAttribute("aria-expanded", String(isOpen));
  });
});

// ---------- Contact Form Handler ----------
const contactForm = document.querySelector(".contact-form");

if (contactForm) {
  let contactStatusEl = contactForm.querySelector(".contact-status");
  if (!contactStatusEl) {
    contactStatusEl = document.createElement("p");
    contactStatusEl.className = "contact-status";
    contactStatusEl.setAttribute("role", "status");
    contactStatusEl.setAttribute("aria-live", "polite");
    contactForm.appendChild(contactStatusEl);
  }

  contactForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nameInput = contactForm.querySelector("#contact-name");
    const emailInput = contactForm.querySelector("#contact-email");
    const messageInput = contactForm.querySelector("#contact-message");
    const submitBtn = contactForm.querySelector("button[type='submit']");

    if (!nameInput || !emailInput || !messageInput) return;

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const message = messageInput.value.trim();

    if (!name || !email || !message) {
      contactStatusEl.textContent = "Please fill in your name, email, and message.";
      contactStatusEl.className = "contact-status error";
      return;
    }

    if (message.length < 10) {
      contactStatusEl.textContent = "Please share a little more detail (at least 10 characters).";
      contactStatusEl.className = "contact-status error";
      return;
    }

    const originalLabel = submitBtn ? submitBtn.textContent : "Send Message";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending...";
    }

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        contactStatusEl.textContent = data.error || "Failed to send message.";
        contactStatusEl.className = "contact-status error";
        return;
      }

      contactStatusEl.textContent = data.message || "Message sent! Our team will respond shortly.";
      contactStatusEl.className = "contact-status success";
      contactForm.reset();
    } catch (err) {
      contactStatusEl.textContent = "Unable to reach the server right now. You can also message us on WhatsApp.";
      contactStatusEl.className = "contact-status error";
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
      }
    }
  });
}

// ---------- Mobile Navigation Drawer ----------
const navToggle = document.getElementById("nav-toggle");
const mainNavigation = document.getElementById("main-navigation");

function closeMobileNav() {
  if (!navToggle || !mainNavigation) return;
  navToggle.classList.remove("open");
  mainNavigation.classList.remove("open");
  document.body.classList.remove("nav-open");
  navToggle.setAttribute("aria-expanded", "false");
  navToggle.setAttribute("aria-label", "Open navigation menu");
}

if (navToggle && mainNavigation) {
  navToggle.addEventListener("click", () => {
    const isOpen = mainNavigation.classList.toggle("open");
    navToggle.classList.toggle("open", isOpen);
    document.body.classList.toggle("nav-open", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
    navToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  });

  mainNavigation.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMobileNav);
  });

  document.addEventListener("click", (event) => {
    if (mainNavigation.classList.contains("open") && !mainNavigation.contains(event.target) && !navToggle.contains(event.target)) {
      closeMobileNav();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) closeMobileNav();
  }, { passive: true });
}

// ---------- Footer Social Links ----------
function initSocialLinks() {
  fetch("/api/social")
    .then((response) => (response.ok ? response.json() : Promise.reject()))
    .then((social) => {
      const wa = `https://wa.me/${social.whatsapp || "256709596556"}`;
      const ig = `https://instagram.com/${social.instagram || "rollingstarscottages"}`;
      const tt = `https://www.tiktok.com/@${social.tiktok || "rollingstarscottages"}`;
      const yt = social.youtube || "https://youtube.com/@RollingStarCottages";

      const map = {
        "footer-whatsapp": wa,
        "footer-instagram": ig,
        "footer-tiktok": tt,
        "footer-youtube": yt,
        "whatsappLink": wa,
        "instagramLink": ig,
        "tiktokLink": tt,
        "youtubeLink": yt,
        "contact-whatsapp-btn": wa,
      };

      Object.entries(map).forEach(([id, href]) => {
        const el = document.getElementById(id);
        if (el) el.href = href;
      });
    })
    .catch(() => {});
}

initSocialLinks();

// ---------- Staff Login Modal ----------
const loginModal = document.getElementById("login-modal");
const openLoginBtn = document.getElementById("open-login");
const closeLoginBtn = document.getElementById("close-login");
const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");

function openLogin() {
  if (!loginModal) return;
  closeMobileNav();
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
  loginModal.hidden = true;
}

if (openLoginBtn) openLoginBtn.addEventListener("click", openLogin);
if (closeLoginBtn) closeLoginBtn.addEventListener("click", closeLogin);

if (loginModal) {
  loginModal.addEventListener("click", (event) => {
    if (event.target === loginModal) closeLogin();
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeMobileNav();
    closeLightbox();
    if (loginModal && !loginModal.hidden) closeLogin();
  }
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
        body: JSON.stringify({ email }),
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
      }, 600);
    } catch (error) {
      loginMessage.textContent = "Unable to reach the server. Please try again.";
      loginMessage.classList.add("error");
    }
  });
}

// ---------- Shared Guest Assistant Chat Widget ----------
function initChatWidget() {
  if (document.body.classList.contains("dashboard-page")) return;

  if (!document.getElementById("chatBubble")) {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `
      <button type="button" class="chat-bubble" id="chatBubble" aria-label="Open Rolling Star Assistant">💬</button>
      <div class="chat-widget" id="chatWidget" role="dialog" aria-label="Rolling Star Assistant">
        <div class="chat-header">
          <h3>Rolling Star Assistant</h3>
          <button type="button" class="chat-close" id="chatCloseBtn" aria-label="Close assistant">&times;</button>
        </div>
        <div class="chat-messages" id="chatMessages"></div>
        <div class="chat-input-area">
          <input type="text" id="chatInput" placeholder="Ask about rooms, rates, check-in..." />
          <button type="button" class="chat-send-btn" id="chatSendBtn">Send</button>
        </div>
        <div class="chat-footer" id="chatFooter">
          <a id="whatsappLink" href="https://wa.me/256709596556" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <a id="instagramLink" href="https://instagram.com/rollingstarscottages" target="_blank" rel="noopener noreferrer">Instagram</a>
          <a id="tiktokLink" href="https://www.tiktok.com/@rollingstarscottages" target="_blank" rel="noopener noreferrer">TikTok</a>
          <a id="youtubeLink" href="https://youtube.com/@RollingStarCottages" target="_blank" rel="noopener noreferrer">YouTube</a>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper);
  }

  const bubble = document.getElementById("chatBubble");
  const widget = document.getElementById("chatWidget");
  const closeBtn = document.getElementById("chatCloseBtn") || widget.querySelector(".chat-close");
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("chatSendBtn");
  const msgs = document.getElementById("chatMessages");

  function addMessage(role, text) {
    const div = document.createElement("div");
    div.className = "msg " + role;
    div.textContent = text;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
  }

  function openChat() {
    bubble.classList.add("active");
    widget.classList.add("open");
    if (!msgs.children.length) {
      const locale = window.RollingStarI18n ? window.RollingStarI18n.getLocale() : "en";
      const greeting = window.RollingStarI18n
        ? window.RollingStarI18n.translate(locale, "greeting")
        : "Hello! Welcome to Rolling Star Cottages & Lounge.";
      addMessage(
        "bot",
        `${greeting} ${locale === "en" ? "Ask me about rooms, UGX rates, check-in times, mobile money deposits, or directions to Warr, Zombo." : ""}`.trim()
      );
    }
    if (input) input.focus();
  }

  function closeChat() {
    bubble.classList.remove("active");
    widget.classList.remove("open");
  }

  async function sendChatMessage() {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    addMessage("user", text);

    sendBtn.disabled = true;
    const typingDiv = document.createElement("div");
    typingDiv.className = "msg typing";
    typingDiv.textContent = "Typing...";
    msgs.appendChild(typingDiv);
    msgs.scrollTop = msgs.scrollHeight;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          locale: window.RollingStarI18n ? window.RollingStarI18n.getLocale() : "en"
        }),
      });
      const data = await res.json().catch(() => ({}));
      typingDiv.remove();
      if (!res.ok) {
        addMessage("bot", data.error || "I'm having trouble answering that right now. You can tap the WhatsApp link below to speak with reception.");
      } else if (data.reply) {
        addMessage("bot", data.reply);
      } else {
        addMessage("bot", "I didn't receive a response. Please try again or tap WhatsApp below to speak with reception.");
      }
      if (data.social && data.social.whatsapp) {
        const waDiv = document.createElement("div");
        waDiv.style.cssText = "align-self:flex-start;margin-top:2px;";
        const waLink = document.createElement("a");
        waLink.href = `https://wa.me/${data.social.whatsapp}?text=Hello%20Rolling%20Star%2C%20I%20have%20a%20question%20about%20booking`;
        waLink.target = "_blank";
        waLink.rel = "noopener noreferrer";
        waLink.style.cssText = "display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;background:#25D366;color:#fff;font-size:12px;font-weight:700;";
        waLink.textContent = "Continue on WhatsApp";
        waDiv.appendChild(waLink);
        msgs.appendChild(waDiv);
        msgs.scrollTop = msgs.scrollHeight;
      }
    } catch (err) {
      typingDiv.remove();
      addMessage("bot", "I'm having trouble connecting right now. You can tap the WhatsApp link below to speak with reception directly.");
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  }

  bubble.addEventListener("click", openChat);
  if (closeBtn) closeBtn.addEventListener("click", closeChat);
  sendBtn.addEventListener("click", sendChatMessage);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendChatMessage();
    }
  });
}

initChatWidget();

// Refresh availability when user returns to tab
let availabilityRefreshTimer = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && bookingForm) {
    clearTimeout(availabilityRefreshTimer);
    availabilityRefreshTimer = setTimeout(checkAvailability, 300);
  }
});
