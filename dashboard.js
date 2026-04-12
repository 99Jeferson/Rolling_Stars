// ========== AUTHENTICATION CHECK ==========
// Session verification is optional - allows viewing all bookings
(async function() {
  const sessionToken = localStorage.getItem("sessionToken");
  const userEmail = localStorage.getItem("userEmail");
  
  // If session exists, verify it's still valid
  if (sessionToken && userEmail) {
    try {
      const response = await fetch(`/api/auth/session?token=${sessionToken}`);
      const data = await response.json();
      
      if (!data.authenticated) {
        // Session expired, clear storage but continue
        localStorage.removeItem("sessionToken");
        localStorage.removeItem("userEmail");
      }
    } catch (err) {
      console.error("Session verification failed:", err);
    }
  }
  // Allow access regardless of session status
})();

// ========== LOGOUT FUNCTION ==========
const logoutBtn = document.getElementById("btn-logout");
if (logoutBtn) {
  logoutBtn.addEventListener("click", async function() {
    if (!confirm("Are you sure you want to logout?")) return;
    
    const sessionToken = localStorage.getItem("sessionToken");
    
    try {
      // Notify server of logout
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionToken }),
      });
    } catch (err) {
      console.error("Logout error:", err);
    }
    
    // Clear session from client
    localStorage.removeItem("sessionToken");
    localStorage.removeItem("userEmail");
    
    // Redirect to home
    window.location.href = "index.html";
  });
}

(function () {
  const tbody = document.getElementById("dashboard-tbody");
  const messageEl = document.getElementById("dashboard-message");
  const emptyEl = document.getElementById("dashboard-empty");
  const tableWrap = document.getElementById("dashboard-table-wrap");
  const filterEmail = document.getElementById("filter-email");
  const btnLoad = document.getElementById("btn-load");
  const btnAll = document.getElementById("btn-all");

  function params() {
    const url = new URL(window.location.href);
    const email = url.searchParams.get("email");
    return { email: email || "" };
  }

  function setMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.className = "dashboard-message" + (isError ? " dashboard-message-error" : "");
  }

  function escapeHtml(str) {
    if (str == null) return "";
    var div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function formatDate(str) {
    if (!str) return "—";
    try {
      var d = new Date(str);
      return isNaN(d.getTime()) ? str : d.toLocaleDateString();
    } catch (e) {
      return str;
    }
  }

  function getStatusClass(status) {
    if (status === "expired") return "dashboard-status-expired";
    if (status === "confirmed") return "dashboard-status-active";
    return "dashboard-status-" + status;
  }

  function getStatusLabel(status) {
    if (status === "expired") return "⚠ Expired";
    if (status === "confirmed") return "✓ Confirmed";
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  function render(bookings) {
    if (!tbody) return;
    tbody.innerHTML = "";
    if (!tableWrap || !emptyEl) return;

    if (bookings.length === 0) {
      tableWrap.style.display = "none";
      emptyEl.style.display = "block";
      return;
    }
    tableWrap.style.display = "block";
    emptyEl.style.display = "none";

    bookings.forEach(function (b) {
      var tr = document.createElement("tr");
      var statusClass = getStatusClass(b.status);
      var statusLabel = getStatusLabel(b.status);
      
      var roomDisplay = escapeHtml(b.room_type);
      if (b.room_number) {
        roomDisplay += " #" + Number(b.room_number);
      }
      
      var buttonsHtml = "<button type=\"button\" class=\"dashboard-cancel\" data-id=\"" + b.id + "\">Cancel</button>";
      
      if (b.status === "expired") {
        buttonsHtml = "<button type=\"button\" class=\"dashboard-extend\" data-id=\"" + b.id + "\">Extend</button>";
      } else {
        buttonsHtml += " <button type=\"button\" class=\"dashboard-extend\" data-id=\"" + b.id + "\">Extend</button>";
      }
      
      tr.innerHTML =
        "<td>" + escapeHtml(b.guest_name) + "</td>" +
        "<td>" + escapeHtml(b.email) + "</td>" +
        "<td>" + formatDate(b.check_in) + "</td>" +
        "<td>" + formatDate(b.check_out) + "</td>" +
        "<td>" + Number(b.guests) + "</td>" +
        "<td><span class=\"room-badge\">" + roomDisplay + "</span></td>" +
        "<td><span class=\"dashboard-status " + statusClass + "\">" + statusLabel + "</span></td>" +
        "<td>" + buttonsHtml + "</td>";
      
      // Add click event to row to view details (except on button clicks)
      tr.style.cursor = "pointer";
      tr.addEventListener("click", function (e) {
        if (e.target.tagName === "BUTTON") return; // Don't trigger if button is clicked
        openBookingDetailsModal(b);
      });
      
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll(".dashboard-cancel").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation(); // Prevent row click
        var id = btn.getAttribute("data-id");
        if (!id) return;
        if (!confirm("Cancel this booking?")) return;
        fetch("/api/bookings/" + id, { method: "DELETE" })
          .then(function (r) { return r.json(); })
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
        e.stopPropagation(); // Prevent row click
        var id = btn.getAttribute("data-id");
        if (!id) return;
        openExtendModal(id, bookings.find(function (b) { return b.id == id; }));
      });
    });
  }

  function openBookingDetailsModal(booking) {
    var modal = document.createElement("div");
    modal.className = "details-modal";
    modal.id = "details-modal-" + booking.id;
    
    var statusClass = getStatusClass(booking.status);
    var statusLabel = getStatusLabel(booking.status);
    var roomDisplay = escapeHtml(booking.room_type);
    if (booking.room_number) {
      roomDisplay += " #" + Number(booking.room_number);
    }
    
    modal.innerHTML = 
      "<div class=\"details-modal-content\">" +
        "<button class=\"details-modal-close\" data-modal=\"" + booking.id + "\">&times;</button>" +
        "<h2>Booking Details</h2>" +
        "<div class=\"details-grid\">" +
          "<div class=\"details-item\">" +
            "<label>Booking ID:</label>" +
            "<p>#" + booking.id + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Guest Name:</label>" +
            "<p>" + escapeHtml(booking.guest_name) + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Email:</label>" +
            "<p>" + escapeHtml(booking.email) + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Check-in:</label>" +
            "<p>" + formatDate(booking.check_in) + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Check-out:</label>" +
            "<p>" + formatDate(booking.check_out) + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Number of Guests:</label>" +
            "<p>" + Number(booking.guests) + "</p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Room Type:</label>" +
            "<p><span class=\"room-badge\">" + roomDisplay + "</span></p>" +
          "</div>" +
          "<div class=\"details-item\">" +
            "<label>Status:</label>" +
            "<p><span class=\"dashboard-status " + statusClass + "\">" + statusLabel + "</span></p>" +
          "</div>" +
        "</div>" +
        "<div class=\"details-actions\">" +
          "<button type=\"button\" class=\"primary-btn\" onclick=\"document.getElementById('details-modal-" + booking.id + "').remove();\">Close</button>" +
        "</div>" +
      "</div>";
    
    document.body.appendChild(modal);
    
    modal.querySelectorAll(".details-modal-close").forEach(function (btn) {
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
    var modal = document.createElement("div");
    modal.className = "extend-modal";
    modal.id = "extend-modal-" + id;
    
    var currentCheckOut = new Date(booking.check_out);
    var minCheckOut = new Date(currentCheckOut);
    minCheckOut.setDate(minCheckOut.getDate() + 1);
    
    var minDateStr = minCheckOut.toISOString().split("T")[0];
    var defaultDateStr = minCheckOut.toISOString().split("T")[0];
    
    modal.innerHTML = 
      "<div class=\"extend-modal-content\">" +
        "<button class=\"extend-modal-close\" data-modal=\"" + id + "\">&times;</button>" +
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
    
    modal.querySelectorAll(".extend-modal-close").forEach(function (btn) {
      btn.addEventListener("click", function () {
        modal.remove();
      });
    });
    
    modal.addEventListener("click", function (e) {
      if (e.target === modal) {
        modal.remove();
      }
    });
    
    var form = modal.querySelector(".extend-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      
      var newCheckOut = document.getElementById("extend-checkout-" + id).value;
      var msgEl = document.getElementById("extend-message-" + id);
      
      if (!newCheckOut) {
        msgEl.textContent = "Please select a date";
        msgEl.className = "extend-message extend-message-error";
        return;
      }
      
      msgEl.textContent = "Extending booking...";
      msgEl.className = "extend-message";
      
      fetch("/api/bookings/" + id + "/extend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newCheckOut: newCheckOut })
      })
      .then(function (r) {
        if (!r.ok) return r.json().then(function (err) { throw new Error(err.error); });
        return r.json();
      })
      .then(function (data) {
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
    
    // First validate all bookings
    fetch("/api/validate-bookings")
      .catch(function () {});
    
    var url = "/api/bookings";
    if (email) url += "?email=" + encodeURIComponent(email);
    
    fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error("Failed to load");
        return r.json();
      })
      .then(function (data) {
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
      var email = filterEmail ? filterEmail.value.trim() : "";
      loadBookings(email || undefined);
    });
  }
  if (btnAll) {
    btnAll.addEventListener("click", function () {
      if (filterEmail) filterEmail.value = "";
      loadBookings();
    });
  }

  // Initialize with logged-in user's email
  var initial = params();
  var loggedInEmail = localStorage.getItem("userEmail");
  
  // Pre-fill and load the logged-in user's bookings
  if (loggedInEmail && filterEmail) {
    filterEmail.value = loggedInEmail;
    loadBookings(loggedInEmail);
  } else if (initial.email && filterEmail) {
    filterEmail.value = initial.email;
    loadBookings(initial.email || undefined);
  } else {
    loadBookings();
  }
})();
