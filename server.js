const express = require("express");
const path = require("path");
const cors = require("cors");
const { exec } = require("child_process");
const os = require("os");
const fs = require("fs");
const nodemailer = require("nodemailer");
const {
  initDb,
  createBooking,
  getBookings,
  getBookingById,
  deleteBooking,
  validateBookings,
  extendBooking,
  getBookingStatus,
  getRoomAvailability,
} = require("./db");

initDb();

// Email Configuration
// For Gmail, use an App Password (2-Step Verification required)
// Tutorial: https://support.google.com/accounts/answer/185833
const BUSINESS_EMAIL = process.env.BUSINESS_EMAIL || "rollingstars33@gmail.com";
const EMAIL_PASSWORD = process.env.EMAIL_PASSWORD || "your-app-password-here";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: BUSINESS_EMAIL,
    pass: EMAIL_PASSWORD,
  },
});

// Verify email configuration on startup
transporter.verify((error, success) => {
  if (error) {
    console.error("⚠️ Email configuration issue:", error.message);
    console.log("📧 To fix: Set EMAIL_PASSWORD environment variable with Gmail App Password");
  } else {
    console.log("✅ Email service is ready");
  }
});

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.get("/api/bookings", (req, res) => {
  try {
    const email = req.query.email ? req.query.email.trim() : null;
    const bookings = getBookings(email || undefined);
    res.json(bookings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch bookings" });
  }
});

app.get("/api/availability", (req, res) => {
  try {
    const { checkIn, checkOut, roomType } = req.query;
    
    if (!checkIn || !checkOut) {
      return res.status(400).json({ error: "Missing checkIn or checkOut dates" });
    }

    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    
    if (isNaN(d1.getTime()) || isNaN(d2.getTime()) || d2 <= d1) {
      return res.status(400).json({ error: "Invalid or conflicting dates" });
    }

    // Get all bookings
    const allBookings = getBookings();
    
    // Define room types and counts
    const roomTypes = ["standard", "deluxe", "suite"];
    const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
    
    // Build availability for each room type
    const availability = {};
    
    roomTypes.forEach((type) => {
      const totalRooms = roomCounts[type];
      
      // Find bookings that conflict with requested dates
      const conflictingBookings = allBookings.filter((b) => {
        if (b.room_type !== type) return false;
        
        const bCheckIn = new Date(b.check_in);
        const bCheckOut = new Date(b.check_out);
        
        // Check if booking overlaps with requested dates
        return bCheckIn < d2 && bCheckOut > d1;
      });
      
      const bookedRooms = conflictingBookings.length;
      const availableRooms = Math.max(0, totalRooms - bookedRooms);
      
      availability[type] = {
        total: totalRooms,
        booked: bookedRooms,
        available: availableRooms,
        status: availableRooms > 0 ? "available" : "fully_booked"
      };
    });
    
    res.json(availability);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to check availability" });
  }
});

app.get("/api/rooms/availability", (req, res) => {
  try {
    const { checkIn, checkOut, roomType } = req.query;
    
    if (!checkIn || !checkOut || !roomType) {
      return res.status(400).json({ error: "Missing checkIn, checkOut, or roomType" });
    }

    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    
    if (isNaN(d1.getTime()) || isNaN(d2.getTime()) || d2 <= d1) {
      return res.status(400).json({ error: "Invalid or conflicting dates" });
    }

    const roomAvailability = getRoomAvailability(checkIn, checkOut, roomType);
    res.json(roomAvailability);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get room availability" });
  }
});

app.get("/api/bookings/:id", (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
    const booking = getBookingById(id);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    res.json(booking);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch booking" });
  }
});

app.post("/api/bookings", (req, res) => {
  try {
    const { guestName, email, checkIn, checkOut, guests, roomType, roomNumber } = req.body;
    if (!guestName || !email || !checkIn || !checkOut || guests == null || !roomType || roomNumber == null) {
      return res.status(400).json({
        error: "Missing required fields: guestName, email, checkIn, checkOut, guests, roomType, roomNumber",
      });
    }
    const g = parseInt(guests, 10);
    if (isNaN(g) || g < 1 || g > 20) {
      return res.status(400).json({ error: "Guests must be between 1 and 20" });
    }
    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime()) || d2 <= d1) {
      return res.status(400).json({ error: "Invalid or conflicting dates" });
    }
    
    // Validate room number
    const rn = parseInt(roomNumber, 10);
    if (isNaN(rn) || rn < 1) {
      return res.status(400).json({ error: "Invalid room number" });
    }
    
    // Check availability for the specific room
    const allBookings = getBookings();
    const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
    const totalRooms = roomCounts[roomType] || 0;
    
    // Validate room number is within range
    if (rn > totalRooms) {
      return res.status(400).json({ error: `Room number ${rn} does not exist for ${roomType} rooms (max: ${totalRooms})` });
    }
    
    // Check if this specific room is available
    const conflictingBooking = allBookings.find((b) => {
      if (b.room_type !== roomType || b.room_number !== rn) return false;
      
      const bCheckIn = new Date(b.check_in);
      const bCheckOut = new Date(b.check_out);
      
      return bCheckIn < d2 && bCheckOut > d1;
    });
    
    if (conflictingBooking) {
      return res.status(409).json({ error: `Room #${rn} is not available for the selected dates. Please choose a different room or dates.` });
    }
    
    const id = createBooking(
      String(guestName).trim(),
      String(email).trim(),
      checkIn,
      checkOut,
      g,
      String(roomType).trim(),
      rn
    );
    const booking = getBookingById(id);
    res.status(201).json(booking);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create booking" });
  }
});

app.delete("/api/bookings/:id", (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
    const booking = getBookingById(id);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    deleteBooking(id);
    res.json({ deleted: true, id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete booking" });
  }
});

app.get("/api/validate-bookings", (req, res) => {
  try {
    const validatedBookings = validateBookings();
    res.json({ success: true, bookings: validatedBookings });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to validate bookings" });
  }
});

app.get("/api/bookings/:id/status", (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
    const statusInfo = getBookingStatus(id);
    if (!statusInfo) return res.status(404).json({ error: "Booking not found" });
    res.json(statusInfo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get booking status" });
  }
});

app.post("/api/bookings/:id/extend", (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { newCheckOut } = req.body;
    
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
    if (!newCheckOut) return res.status(400).json({ error: "Missing newCheckOut date" });
    
    const booking = getBookingById(id);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    
    const checkOutDate = new Date(newCheckOut);
    if (isNaN(checkOutDate.getTime())) {
      return res.status(400).json({ error: "Invalid newCheckOut date format" });
    }
    
    const extended = extendBooking(id, newCheckOut);
    res.json({
      success: true,
      message: "Booking extended successfully",
      booking: extended
    });
  } catch (err) {
    console.error(err);
    res.status(409).json({ error: err.message || "Failed to extend booking" });
  }
});

// Contact Form Endpoint
app.post("/api/contact", async (req, res) => {
  try {
    const { name, email, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ error: "Missing required fields: name, email, message" });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email address" });
    }

    if (message.length < 10) {
      return res.status(400).json({ error: "Message must be at least 10 characters long" });
    }

    // Store message in messages.json
    const messagesPath = path.join(__dirname, "messages.json");
    let messages = [];
    try {
      const data = fs.readFileSync(messagesPath, "utf8");
      messages = JSON.parse(data) || [];
    } catch (err) {
      messages = [];
    }

    const newMessage = {
      id: messages.length > 0 ? Math.max(...messages.map((m) => m.id || 0)) + 1 : 1,
      name: String(name).trim(),
      email: String(email).trim(),
      message: String(message).trim(),
      timestamp: new Date().toISOString(),
      read: false,
      replied: false,
    };

    messages.unshift(newMessage);
    fs.writeFileSync(messagesPath, JSON.stringify(messages, null, 2), "utf8");

    // Send email to business
    const mailOptions = {
      from: BUSINESS_EMAIL,
      to: BUSINESS_EMAIL,
      subject: `📩 New Contact Message from ${name}`,
      html: `
        <h2>New Contact Form Submission</h2>
        <p><strong>From:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
        <p><strong>Received:</strong> ${new Date().toLocaleString()}</p>
        <hr>
        <h3>Message:</h3>
        <p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>
        <hr>
        <p><small>Reply to: ${escapeHtml(email)}</small></p>
      `,
    };

    // Send email asynchronously (don't wait for it)
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error("Email sending error:", error);
      } else {
        console.log("✅ Contact email sent to " + BUSINESS_EMAIL);
      }
    });

    res.status(201).json({
      success: true,
      message: "Your message has been sent successfully! We'll get back to you soon.",
      messageId: newMessage.id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send message. Please try again later." });
  }
});

// Get all contact messages (protected - you can add auth later)
app.get("/api/messages", (req, res) => {
  try {
    const messagesPath = path.join(__dirname, "messages.json");
    let messages = [];
    try {
      const data = fs.readFileSync(messagesPath, "utf8");
      messages = JSON.parse(data) || [];
    } catch (err) {
      messages = [];
    }
    res.json(messages);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch messages" });
  }
});

// Helper function to escape HTML
function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  };
  return String(text).replace(/[&<>"']/g, (m) => map[m]);
}

// ========== AUTHENTICATION ENDPOINTS ==========

// Simple in-memory session storage
const userSessions = new Map();

// Login endpoint - validates guest email
app.post("/api/auth/login", (req, res) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email is required" });
    }

    const trimmedEmail = email.trim().toLowerCase();
    
    // Check if email has any bookings
    const bookings = getBookings(trimmedEmail);
    
    if (bookings.length === 0) {
      return res.status(401).json({ 
        error: "No bookings found for this email. Please check your email or make a booking first." 
      });
    }

    // Create session token
    const sessionToken = require("crypto").randomBytes(32).toString("hex");
    userSessions.set(sessionToken, {
      email: trimmedEmail,
      loginTime: new Date(),
      bookingCount: bookings.length,
    });

    // Clean up old sessions (older than 24 hours)
    for (const [token, session] of userSessions.entries()) {
      if (new Date() - session.loginTime > 24 * 60 * 60 * 1000) {
        userSessions.delete(token);
      }
    }

    res.json({
      success: true,
      message: `Welcome back! Found ${bookings.length} booking(s) for you.`,
      sessionToken,
      email: trimmedEmail,
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Login failed. Please try again." });
  }
});

// Logout endpoint
app.post("/api/auth/logout", (req, res) => {
  try {
    const { sessionToken } = req.body;
    if (sessionToken) {
      userSessions.delete(sessionToken);
    }
    res.json({ success: true, message: "Logged out successfully" });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ error: "Logout failed" });
  }
});

// Check session validity
app.get("/api/auth/session", (req, res) => {
  try {
    const sessionToken = req.query.token || req.headers["x-session-token"];
    
    if (!sessionToken) {
      return res.status(401).json({ authenticated: false });
    }

    const session = userSessions.get(sessionToken);
    
    if (!session) {
      return res.status(401).json({ authenticated: false });
    }

    // Get updated booking count
    const bookings = getBookings(session.email);
    
    res.json({
      authenticated: true,
      email: session.email,
      bookingCount: bookings.length,
      loginTime: session.loginTime,
    });
  } catch (err) {
    console.error("Session check error:", err);
    res.status(500).json({ authenticated: false });
  }
});

app.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Server running at ${url}`);
  console.log("Open the site in your browser, or it may open automatically.");
  // Try to open default browser (Windows, macOS, Linux)
  const open =
    os.platform() === "win32"
      ? "start"
      : os.platform() === "darwin"
        ? "open"
        : "xdg-open";
  exec(`${open} ${url}`, (err) => {
    if (err) {
      console.log("If the browser did not open, go to:", url);
    }
  });
});
