// ========== AUTHENTICATION CHECK ==========
async function fetchSession() {
  const sessionToken = localStorage.getItem("sessionToken");
  if (!sessionToken) return null;

  try {
    const response = await fetch(`/api/auth/session?token=${sessionToken}`);
    const data = await response.json();

    if (!response.ok || !data.authenticated) {
      localStorage.removeItem("sessionToken");
      localStorage.removeItem("userEmail");
      localStorage.removeItem("userRole");
      return null;
    }

    localStorage.setItem("userRole", data.role || "guest");
    return data;
  } catch (err) {
    console.error("Session verification failed:", err);
    return null;
  }
}

async function initDashboard() {
  const session = await fetchSession();
  if (!session) {
    window.location.href = "index.html";
    return;
  }

  const tbody = document.getElementById("dashboard-tbody");
  const messageEl = document.getElementById("dashboard-message");
  const emptyEl = document.getElementById("dashboard-empty");
  const tableWrap = document.getElementById("dashboard-table-wrap");
  const filterEmail = document.getElementById("filter-email");
  const btnLoad = document.getElementById("btn-load");
  const btnAll = document.getElementById("btn-all");
  const btnLogout = document.getElementById("btn-logout");

  if (btnLogout) {
    btnLogout.addEventListener("click", function () {
      localStorage.removeItem("sessionToken");
      localStorage.removeItem("userEmail");
      localStorage.removeItem("userRole");
      window.location.href = "index.html";
    });
  }

  function params() {
    const url = new URL(window.location.href);
    const email = url.searchParams.get("email");
    return { email: email || "" };
  }

  function setMessage(text, isError) {
    if (!messageEl) return;
    messageEl.textContent = text;
    messageEl.className = "dashboard-message" + (isError ? " dashboard-message-error" : "");
  }

  function getSessionHeaders() {
    const sessionToken = localStorage.getItem("sessionToken");
    return sessionToken ? { "x-session-token": sessionToken } : {};
  }

  function escapeHtml(str) {
    if (str == null) return "";
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function formatDate(str) {
    if (!str) return "—";
    const d = new Date(str);
    return isNaN(d.getTime()) ? str : d.toLocaleDateString();
  }

  function getStatusClass(status) {
    if (status === "expired") return "dashboard-status-expired";
    if (status === "confirmed") return "dashboard-status-active";
    return "dashboard-status-" + status;
  }

  function getStatusLabel(status) {
    if (status === "expired") return "Expired";
    if (status === "confirmed") return "Confirmed";
    if (status === "PENDING_PAYMENT") return "Pending Payment";
    return status ? status.charAt(0).toUpperCase() + status.slice(1) : "Unknown";
  }

  function render(bookings) {
    if (!tbody) return;
    tbody.innerHTML = "";
    if (!tableWrap || !emptyEl) return;

    if (!Array.isArray(bookings) || bookings.length === 0) {
      tableWrap.style.display = "none";
      emptyEl.style.display = "block";
      return;
    }

    tableWrap.style.display = "block";
    emptyEl.style.display = "none";

    bookings.forEach(function (b) {
      const tr = document.createElement("tr");
      const statusClass = getStatusClass(b.status);
      const statusLabel = getStatusLabel(b.status);

      let roomDisplay = escapeHtml(b.room_type);
      if (b.room_number) {
        roomDisplay += " #" + Number(b.room_number);
      }

      let buttonsHtml = "<button type=\"button\" class=\"dashboard-cancel\" data-id=\"" + b.id + "\">Cancel</button>";
      buttonsHtml += " <button type=\"button\" class=\"dashboard-extend\" data-id=\"" + b.id + "\">Extend</button>";

      tr.innerHTML =
        "<td>" + escapeHtml(b.guest_name) + "</td>" +
        "<td>" + escapeHtml(b.email) + "</td>" +
        "<td>" + formatDate(b.check_in) + "</td>" +
        "<td>" + formatDate(b.check_out) + "</td>" +
        "<td>" + Number(b.guests) + "</td>" +
        "<td><span class=\"room-badge\">" + roomDisplay + "</span></td>" +
        "<td><span class=\"dashboard-status " + statusClass + "\">" + statusLabel + "</span></td>" +
        "<td>" + buttonsHtml + "</td>";

      tr.style.cursor = "pointer";
      tr.addEventListener("click", function (e) {
        if (e.target.tagName === "BUTTON") return;
        openBookingDetailsModal(b);
      });

      tbody.appendChild(tr);
    });

    tbody.querySelectorAll(".dashboard-cancel").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        if (!id) return;
        if (!confirm("Cancel this booking?")) return;

        fetch("/api/bookings/" + id, {
          method: "DELETE",
          headers: getSessionHeaders(),
        })
          .then(function (r) {
            if (!r.ok) throw new Error("Unable to cancel booking");
            return r.json();
          })
          .then(function () {
            setMessage("Booking cancelled.");
            loadBookings(params().email || undefined);
          })
          .catch(function () {
            setMessage("Failed to cancel booking.", true);
          });
      });
    });

    tbody.querySelectorAll(".dashboard-extend").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        if (!id) return;
        openExtendModal(id, bookings.find(function (b) { return b.id == id; }));
      });
    });
  }

  function openBookingDetailsModal(booking) {
    const modal = document.createElement("div");
    modal.className = "details-modal";
    modal.id = "details-modal-" + booking.id;

    const statusClass = getStatusClass(booking.status);
    const statusLabel = getStatusLabel(booking.status);
    let roomDisplay = escapeHtml(booking.room_type);
    if (booking.room_number) {
      roomDisplay += " #" + Number(booking.room_number);
    }

    modal.innerHTML =
      "<div class=\"details-modal-content\">" +
        "<button class=\"details-modal-close\" data-modal=\"" + booking.id + "\">&times;</button>" +
        "<h2>Booking Details</h2>" +
        "<div class=\"details-grid\">" +
          "<div class=\"details-item\"><label>Booking ID:</label><p>#" + booking.id + "</p></div>" +
          "<div class=\"details-item\"><label>Guest Name:</label><p>" + escapeHtml(booking.guest_name) + "</p></div>" +
          "<div class=\"details-item\"><label>Email:</label><p>" + escapeHtml(booking.email) + "</p></div>" +
          "<div class=\"details-item\"><label>Phone:</label><p>" + escapeHtml(booking.customer_phone || "—") + "</p></div>" +
          "<div class=\"details-item\"><label>Check-in:</label><p>" + formatDate(booking.check_in) + "</p></div>" +
          "<div class=\"details-item\"><label>Check-out:</label><p>" + formatDate(booking.check_out) + "</p></div>" +
          "<div class=\"details-item\"><label>Number of Guests:</label><p>" + Number(booking.guests) + "</p></div>" +
          "<div class=\"details-item\"><label>Room Type:</label><p><span class=\"room-badge\">" + roomDisplay + "</span></p></div>" +
          "<div class=\"details-item\"><label>Status:</label><p><span class=\"dashboard-status " + statusClass + "\">" + statusLabel + "</span></p></div>" +
          "<div class=\"details-item\"><label>Deposit Paid:</label><p>UGX " + Number(booking.commitment_fee_paid || 0).toLocaleString() + "</p></div>" +
          "<div class=\"details-item\"><label>Balance Due:</label><p>UGX " + Number(booking.balance_remaining || 0).toLocaleString() + "</p></div>" +
        "</div>" +
        "<div class=\"details-actions\">" +
          "<button type=\"button\" class=\"primary-btn\" data-close=\"" + booking.id + "\">Close</button>" +
        "</div>" +
      "</div>";

    document.body.appendChild(modal);

    modal.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        modal.remove();
      });
    });

    modal.addEventListener("click", function (e) {
      if (e.target === modal) {
        modal.remove();
      }
    });
  }

  function openExtendModal(id, booking) {
    if (!booking) return;

    const modal = document.createElement("div");
    modal.className = "extend-modal";
    modal.id = "extend-modal-" + id;

    const currentCheckOut = new Date(booking.check_out);
    const minCheckOut = new Date(currentCheckOut);
    minCheckOut.setDate(minCheckOut.getDate() + 1);

    const minDateStr = minCheckOut.toISOString().split("T")[0];
    const defaultDateStr = minDateStr;

    modal.innerHTML =
      "<div class=\"extend-modal-content\">" +
        "<button class=\"extend-modal-close\" data-close=\"" + id + "\">&times;</button>" +
        "<h3>Extend Booking #" + id + "</h3>" +
        "<p>Current checkout: " + formatDate(booking.check_out) + "</p>" +
        "<form class=\"extend-form\" data-id=\"" + id + "\">" +
          "<div class=\"form-group\">" +
            "<label for=\"extend-checkout-" + id + "\">New Checkout Date</label>" +
            "<input type=\"date\" id=\"extend-checkout-" + id + "\" name=\"newCheckOut\" value=\"" + defaultDateStr + "\" min=\"" + minDateStr + "\" required />" +
          "</div>" +
          "<button type=\"submit\" class=\"primary-btn\">Confirm Extension</button>" +
        "</form>" +
        "<p id=\"extend-message-" + id + "\" class=\"extend-message\"></p>" +
      "</div>";

    document.body.appendChild(modal);

    modal.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        modal.remove();
      });
    });

    modal.addEventListener("click", function (e) {
      if (e.target === modal) {
        modal.remove();
      }
    });

    const form = modal.querySelector(".extend-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();

      const newCheckOut = document.getElementById("extend-checkout-" + id).value;
      const msgEl = document.getElementById("extend-message-" + id);

      if (!newCheckOut) {
        msgEl.textContent = "Please select a date";
        msgEl.className = "extend-message extend-message-error";
        return;
      }

      msgEl.textContent = "Extending booking...";
      msgEl.className = "extend-message";

      fetch("/api/bookings/" + id + "/extend", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, getSessionHeaders()),
        body: JSON.stringify({ newCheckOut: newCheckOut }),
      })
        .then(function (r) {
          if (!r.ok) return r.json().then(function (err) { throw new Error(err.error || "Failed to extend booking"); });
          return r.json();
        })
        .then(function () {
          msgEl.textContent = "✓ Booking extended successfully!";
          msgEl.className = "extend-message extend-message-success";
          setTimeout(function () {
            modal.remove();
            loadBookings(params().email || undefined);
          }, 1500);
        })
        .catch(function (err) {
          msgEl.textContent = err.message || "Failed to extend booking";
          msgEl.className = "extend-message extend-message-error";
        });
    });
  }

  function loadBookings(email) {
    setMessage("Loading…");

    fetch("/api/validate-bookings", {
      headers: getSessionHeaders(),
    }).catch(function () {});

    let url = "/api/bookings";
    if (email) url += "?email=" + encodeURIComponent(email);

    fetch(url, {
      headers: getSessionHeaders(),
    })
      .then(function (r) {
        if (!r.ok) {
          if (r.status === 401 || r.status === 403) {
            window.location.href = "index.html";
            return;
          }
          throw new Error("Failed to load");
        }
        return r.json();
      })
      .then(function (data) {
        if (!data) return;
        setMessage("");
        render(data);
      })
      .catch(function () {
        setMessage("Could not load bookings. Is the server running?", true);
        render([]);
      });
  }

  if (btnLoad) {
    btnLoad.addEventListener("click", function () {
      const email = filterEmail ? filterEmail.value.trim() : "";
      loadBookings(email || undefined);
    });
  }

  if (btnAll) {
    btnAll.addEventListener("click", function () {
      if (filterEmail) filterEmail.value = "";
      loadBookings();
    });
  }

  const userRole = localStorage.getItem("userRole") || "guest";
  const dashboardTitle = document.getElementById("dashboard-title");
  
  if (userRole === "admin") {
    if (dashboardTitle) dashboardTitle.textContent = "Booking Dashboard (Staff)";
  } else {
    if (dashboardTitle) dashboardTitle.textContent = "My Bookings";
  }
  
  if (userRole !== "admin" && btnAll) {
    btnAll.style.display = "none";
  }
  if (userRole !== "admin" && filterEmail) {
    filterEmail.readOnly = true;
    filterEmail.title = "Guests may only view their own bookings";
  }

  const initial = params();
  const loggedInEmail = localStorage.getItem("userEmail");
  
  if (loggedInEmail && userRole !== "admin" && filterEmail) {
    filterEmail.value = loggedInEmail;
    loadBookings(loggedInEmail);  } else if (userRole === "admin") {
    if (filterEmail) filterEmail.value = "";
    loadBookings();  } else if (initial.email && filterEmail) {
    filterEmail.value = initial.email;
    loadBookings(initial.email || undefined);
  } else {
    loadBookings();
  }
}

fetch('/api/social')
  .then((response) => response.ok ? response.json() : Promise.reject())
  .then((social) => {
    const links = {
      'footer-whatsapp': `https://wa.me/${social.whatsapp || '256709596556'}`,
      'footer-instagram': `https://instagram.com/${social.instagram || 'rollingstarscottages'}`,
      'footer-tiktok': `https://www.tiktok.com/@${social.tiktok || 'rollingstarscottages'}`,
      'footer-youtube': social.youtube || 'https://youtube.com/@RollingStarCottages'
    };
    Object.entries(links).forEach(([id, href]) => {
      const element = document.getElementById(id);
      if (element) element.href = href;
    });
  })
  .catch(() => {});

const dashYearEl = document.getElementById("year");
if (dashYearEl) dashYearEl.textContent = new Date().getFullYear();

const dashNavToggle = document.getElementById("nav-toggle");
const dashMainNav = document.getElementById("main-navigation");
if (dashNavToggle && dashMainNav) {
  dashNavToggle.addEventListener("click", function () {
    const isOpen = dashMainNav.classList.toggle("open");
    dashNavToggle.classList.toggle("open", isOpen);
    dashNavToggle.setAttribute("aria-expanded", String(isOpen));
  });
}

initDashboard();
