require("dotenv").config();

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
  updateBooking,
  validateBookings,
  extendBooking,
  getBookingStatus,
  getRoomAvailability,
  getAvailabilityMatrix,
  getUnavailableRanges,
  getBookingByTransactionReference,
  syncBookingToDeskTables,
  expireReservations,
} = require("./db");

// Run asynchronous initialization for the PostgreSQL schema
initDb();

// Email Configuration
const BUSINESS_EMAIL = process.env.BUSINESS_EMAIL || "rollingstars33@gmail.com";
const EMAIL_HOST = process.env.EMAIL_HOST || "smtp-relay.brevo.com";
const EMAIL_PORT = parseInt(process.env.EMAIL_PORT || "587", 10);
const EMAIL_USER = process.env.EMAIL_USER || BUSINESS_EMAIL;
const EMAIL_PASSWORD = process.env.EMAIL_PASSWORD || "";
const EMAIL_FROM = process.env.EMAIL_FROM || ('Rolling Star Hotel <' + BUSINESS_EMAIL + '>');

const transporter = nodemailer.createTransport({
  host: EMAIL_HOST,
  port: EMAIL_PORT,
  secure: EMAIL_PORT === 465,
  auth: {
    user: EMAIL_USER,
    pass: EMAIL_PASSWORD,
  },
});

// Verify email configuration on startup, but skip it during automated tests
if (process.env.NODE_ENV !== "test") {
  transporter.verify((error) => {
    if (error) {
      console.error("⚠️ Email configuration issue:", error.message);
      console.log("📧 Verify your Brevo SMTP credentials in the .env file");
    } else {
      console.log("✅ Email service is ready");
    }
  });
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const FLUTTERWAVE_SECRET_KEY = process.env.FLUTTERWAVE_SECRET_KEY || process.env.FLUTTERWAVE_SECRET;
const FLUTTERWAVE_CLIENT_ID = process.env.FLUTTERWAVE_CLIENT_ID || null;
const FLUTTERWAVE_CLIENT_SECRET = process.env.FLUTTERWAVE_CLIENT_SECRET || null;
const FLUTTERWAVE_ENCRYPTION_KEY = process.env.FLUTTERWAVE_ENCRYPTION_KEY || null;
const FLUTTERWAVE_AUTH_KEY = FLUTTERWAVE_SECRET_KEY || FLUTTERWAVE_CLIENT_SECRET || null;
const FLUTTERWAVE_BASE_URL = "https://api.flutterwave.com/v3";
const TEST_MODE = process.env.TEST_MODE === 'true';
const SMS_API_URL = process.env.SMS_API_URL || null;
const SMS_API_KEY = process.env.SMS_API_KEY || null;
const SMS_USERNAME = process.env.SMS_USERNAME || 'sandbox';
const SMS_SENDER = process.env.SMS_SENDER || "RollingStars";

// Social media handles (placeholder defaults)
const WHATSAPP_NUMBER = process.env.WHATSAPP_NUMBER || '256709596556';
const INSTAGRAM_HANDLE = process.env.INSTAGRAM_HANDLE || 'rollingstarscottages';
const TIKTOK_HANDLE = process.env.TIKTOK_HANDLE || 'rollingstarscottages';
const YOUTUBE_URL = process.env.YOUTUBE_URL || 'https://youtube.com/@RollingStarCottages';

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || BUSINESS_EMAIL)
  .split(",")
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

function getUserRole(email) {
  const normalized = String(email || "").trim().toLowerCase();
  return ADMIN_EMAILS.includes(normalized) ? "admin" : "guest";
}

function getSessionFromRequest(req) {
  const token = (
    req.headers["x-session-token"] ||
    req.query.token ||
    (req.body && req.body.sessionToken) ||
    ""
  )
    .toString()
    .trim();

  return token ? userSessions.get(token) || null : null;
}

function requireSession(req, res) {
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: "Authentication required" });
    return null;
  }
  return session;
}

function requireRole(req, res, role) {
  const session = requireSession(req, res);
  if (!session) return null;
  if (session.role !== role) {
    res.status(403).json({ error: "Access denied" });
    return null;
  }
  return session;
}

function isBookingOwner(session, booking) {
  if (!session || !booking) return false;
  return session.role === "admin" || booking.email.toLowerCase() === session.email;
}

/**
 * Format a Ugandan phone number to international format for Flutterwave.
 * Handles: 0709596556 → 256709596556, +256709596556 → 256709596556
 */
function formatPhoneForFlutterwave(phone) {
  if (!phone) return phone;
  const cleaned = String(phone).replace(/[\s\-\(\)\+]/g, '');
  if (cleaned.startsWith('256') && cleaned.length === 12) return cleaned;
  if (cleaned.startsWith('0') && cleaned.length === 10) return '256' + cleaned.slice(1);
  return cleaned;
}

async function initFlutterwavePayment({ amount, currency, email, phone, fullname, paymentMethod, txRef, redirectUrl }) {
  if (!FLUTTERWAVE_AUTH_KEY) {
    throw new Error("Flutterwave sandbox secret key or client secret is not configured.");
  }

  const payload = {
    tx_ref: txRef,
    amount: String(amount),
    currency: currency || "UGX",
    redirect_url: redirectUrl,
    payment_options: "card,mobilemoneyuganda",
    customer: {
      email,
      phonenumber: phone,
      name: fullname,
    },
    meta: {
      consumer_id: email,
      provider: paymentMethod || "mobilemoneyuganda",
      consumer_mac: "web-booking"
    }
  };

  const response = await fetch(`${FLUTTERWAVE_BASE_URL}/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${FLUTTERWAVE_AUTH_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok || data.status !== "success") {
    console.error("Flutterwave API error:", JSON.stringify(data, null, 2));
    throw new Error(data.message || data.data?.message || "Failed to initialize Flutterwave payment.");
  }

  return data;
}

async function sendSmsNotification(phone, text) {
  if (!SMS_API_URL || !SMS_API_KEY) {
    return false;
  }

  try {
    // Africa's Talking expects form-urlencoded data with apiKey header
    const params = new URLSearchParams();
    params.append('username', SMS_USERNAME);
    params.append('to', formatPhoneForFlutterwave(phone));
    params.append('message', text);
    if (SMS_SENDER) params.append('from', SMS_SENDER);

    const response = await fetch(SMS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
        "apiKey": SMS_API_KEY,
      },
      body: params.toString(),
    });
    const result = await response.json();
    return response.ok && (result.SMSMessageData?.Recipients?.length > 0 || result.status === "success");
  } catch (err) {
    console.error("SMS send failed:", err);
    return false;
  }
}

async function sendBookingConfirmationNotification({
  guestName,
  email,
  phone,
  roomType,
  roomNumber,
  checkIn,
  checkOut,
  totalNights,
  commitmentFeePaid,
  balanceRemaining,
  paymentUrl,
}) {
  const emailText = `
    <h3>Thank you, ${escapeHtml(guestName)}!</h3>
    <p>Your booking at Rolling Star Hotel has been confirmed.</p>
    <hr/>
    <p><strong>Room:</strong> ${roomType.toUpperCase()} (Room #${roomNumber})</p>
    <p><strong>Check-In:</strong> ${escapeHtml(checkIn)}</p>
    <p><strong>Check-Out:</strong> ${escapeHtml(checkOut)}</p>
    <p><strong>Total Nights:</strong> ${totalNights}</p>
    <p><strong>Commitment Fee Paid:</strong> UGX ${commitmentFeePaid.toLocaleString()}</p>
    <p><strong>Balance Due at Check-In:</strong> UGX ${balanceRemaining.toLocaleString()}</p>
    ${paymentUrl ? `<p><strong>Pay commitment fee online:</strong> <a href="${paymentUrl}" target="_blank">Click here</a></p>` : ""}
    <hr/>
    <p style="color: #8b5cf6;">Please settle the remaining balance at the Rolling Star Hotel Reception during check-in.</p>
  `;

  let emailSent = false;
  let smsSent = false;

  if (email) {
    const mailOptions = {
      from: EMAIL_FROM,
      to: email,
      subject: `Rolling Star — Booking Confirmed · Room #${roomNumber}`,
      html: emailText,
    };

    try {
      await transporter.sendMail(mailOptions);
      emailSent = true;
    } catch (err) {
      console.error("Could not dispatch reservation email:", err.message || err);
    }
  }

  if (phone && SMS_API_URL && SMS_API_KEY) {
    const smsText = `Hi ${guestName}. Your Rolling Star reservation for ${roomType} room #${roomNumber} from ${checkIn} to ${checkOut} is confirmed. Commitment fee UGX ${commitmentFeePaid.toLocaleString()} received. Balance payable at Rolling Star Hotel Reception.`;
    smsSent = await sendSmsNotification(phone, smsText);
  }

  return {
    emailSent,
    smsSent,
    notificationChannel: smsSent ? "sms" : emailSent ? "email" : "none",
  };
}

/**
 * Send a "Reservation Received" email immediately after booking (before payment).
 */
async function sendBookingPendingNotification({
  guestName, email, phone, roomType, roomNumber,
  checkIn, checkOut, totalNights, commitmentFeePaid, balanceRemaining, paymentUrl,
}) {
  if (!email) return;

  const emailText = `
    <h3>Thank you, ${escapeHtml(guestName)}!</h3>
    <p>Your reservation at Rolling Star Hotel has been received.</p>
    <hr/>
    <p><strong>Room:</strong> ${roomType.toUpperCase()} (Room #${roomNumber})</p>
    <p><strong>Check-In:</strong> ${escapeHtml(checkIn)}</p>
    <p><strong>Check-Out:</strong> ${escapeHtml(checkOut)}</p>
    <p><strong>Total Nights:</strong> ${totalNights}</p>
    <p><strong>Total Stay:</strong> UGX ${(commitmentFeePaid + balanceRemaining).toLocaleString()}</p>
    <p><strong>Commitment Fee Required:</strong> UGX ${commitmentFeePaid.toLocaleString()}</p>
    <p><strong>Balance Due at Check-In:</strong> UGX ${balanceRemaining.toLocaleString()}</p>
    ${paymentUrl ? `<p><strong>Pay your commitment fee here:</strong> <a href="${paymentUrl}" target="_blank">${paymentUrl}</a></p>` : ""}
    <hr/>
    <p style="color: #8b5cf6;">Your room is reserved for the next 15 minutes. Please complete the commitment fee payment to secure your booking. The remaining balance can be settled at the Rolling Star Hotel Reception when you check in.</p>
  `;

  try {
    await transporter.sendMail({
      from: EMAIL_FROM,
      to: email,
      subject: `Rolling Star — Reservation Received · Room #${roomNumber}`,
      html: emailText,
    });
    console.log("✅ Booking-pending email sent to", email);
  } catch (err) {
    console.error("Could not send booking-pending email:", err.message || err);
  }

  // SMS too if configured
  if (phone && SMS_API_URL && SMS_API_KEY) {
    const smsText = `Hi ${guestName}. Your Rolling Star reservation for ${roomType} room #${roomNumber} from ${checkIn} to ${checkOut} is received. Pay commitment fee UGX ${commitmentFeePaid.toLocaleString()} to secure it. Balance payable at reception.`;
    try {
      const params = new URLSearchParams();
      params.append('username', SMS_USERNAME);
      params.append('to', formatPhoneForFlutterwave(phone));
      params.append('message', smsText);
      if (SMS_SENDER) params.append('from', SMS_SENDER);
      await fetch(SMS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json", "apiKey": SMS_API_KEY },
        body: params.toString(),
      });
    } catch (e) { /* SMS is best-effort */ }
  }
}

const userSessions = new Map();

// GET ALL BOOKINGS (ADMIN ONLY)
app.get("/api/bookings", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const email = req.query.email ? req.query.email.trim().toLowerCase() : null;
    const bookings = email ? await getBookings(email) : await getBookings();
    res.json(bookings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch bookings" });
  }
});

//  GET AVAILABILITY MATRIX (UPDATED TO ASYNC)
app.get("/api/availability", async (req, res) => {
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

    const availability = await getAvailabilityMatrix(checkIn, checkOut);
    res.json(availability);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to check availability" });
  }
});

// v1 system-cottages endpoints — frontend availability checker calls these
app.get("/api/v1/system-cottages/all", async (req, res) => {
  try {
    const { checkIn, checkOut, roomType } = req.query;

    if (roomType && checkIn && checkOut) {
      const availability = await getRoomAvailability(checkIn, checkOut, roomType);
      const rooms = availability.rooms.map((r) => ({
        id: r.room_number,
        roomNumber: r.room_number,
        roomCode: r.room_code,
        status: r.status === "booked" ? "BOOKED" : "AVAILABLE",
        type: availability.room_type,
        roomType: availability.room_type,
      }));
      return res.json(rooms);
    }

    // No specific filters — return summary for all types
    const roomTypes = ["standard", "deluxe", "suite"];
    const allRooms = [];
    for (const rt of roomTypes) {
      const today = new Date().toISOString().split("T")[0];
      const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
      const avail = await getRoomAvailability(
        checkIn || today,
        checkOut || tomorrow,
        rt
      );
      avail.rooms.forEach((r) => {
        allRooms.push({
          id: r.room_number,
          roomNumber: r.room_number,
          roomCode: r.room_code,
          status: r.status === "booked" ? "BOOKED" : "AVAILABLE",
          type: rt,
          roomType: rt,
        });
      });
    }
    res.json(allRooms);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch rooms" });
  }
});

app.get("/api/v1/system-cottages/filter/type", async (req, res) => {
  try {
    const { roomType } = req.query;
    if (!roomType) return res.status(400).json({ error: "Missing roomType" });

    const today = new Date().toISOString().split("T")[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
    const availability = await getRoomAvailability(today, tomorrow, roomType);

    const rooms = availability.rooms.map((r) => ({
      id: r.room_number,
      roomNumber: r.room_number,
      roomCode: r.room_code,
      status: r.status === "booked" ? "BOOKED" : "AVAILABLE",
      type: availability.room_type,
      roomType: availability.room_type,
    }));
    res.json(rooms);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to filter rooms" });
  }
});

//  GET SPECIFIC ROOM SELECTION LAYOUT (UPDATED TO ASYNC)
app.get("/api/rooms/availability", async (req, res) => {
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

    const roomAvailability = await getRoomAvailability(checkIn, checkOut, roomType);
    res.json(roomAvailability);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get room availability" });
  }
});

app.post("/api/payments/flutterwave/init", async (req, res) => {
  try {
    const { amount, currency, email, phone, fullName, paymentMethod } = req.body;
    if (!amount || !email || !phone || !fullName || !paymentMethod) {
      return res.status(400).json({ error: "Missing payment initialization fields." });
    }

    const txRef = `rs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const redirectUrl = `${req.protocol}://${req.get("host")}/payment-confirmation`;
    const result = await initFlutterwavePayment({
      amount,
      currency: currency || "UGX",
      email,
      phone,
      fullname: fullName,
      paymentMethod,
      txRef,
      redirectUrl,
    });

    if (!result || !result.data || !result.data.link) {
      return res.status(500).json({ error: "Flutterwave did not return a payment link." });
    }

    res.json({
      success: true,
      paymentUrl: result.data.link,
      transactionReference: result.data.flw_ref || result.data.tx_ref || txRef,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Failed to initialize Flutterwave payment." });
  }
});

//  GET BLACKOUT/UNAVAILABLE DATES (UPDATED TO ASYNC)
app.get("/api/unavailable-dates", async (req, res) => {
  try {
    const { roomType } = req.query;
    
    if (!roomType) {
      return res.status(400).json({ error: "Missing roomType" });
    }

    const unavailableDates = await getUnavailableRanges(roomType);
    res.json({ unavailableDates });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get unavailable dates" });
  }
});

//  GET SINGLE BOOKING BY ID (UPDATED TO ASYNC)
app.get("/api/bookings/:id", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const booking = await getBookingById(id);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    res.json(booking);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch booking" });
  }
});

//  CREATE A NEW SYSTEM BOOKING (UPDATED TO ASYNC WITH COMMITMENT FEE TRACKING)
app.post("/api/bookings", async (req, res) => {
  try {
    const {
      guestName,
      email,
      checkIn,
      checkOut,
      guests,
      roomType,
      roomNumber,
      customerPhone,
      paymentMethod,
    } = req.body;

    if (!guestName || !email || !checkIn || !checkOut || guests == null || !roomType || roomNumber == null || !customerPhone || !paymentMethod) {
      return res.status(400).json({
        error: "Missing required fields: guestName, email, checkIn, checkOut, guests, roomType, roomNumber, customerPhone, paymentMethod",
      });
    }

    const session = getSessionFromRequest(req);
    const normalizedEmail = String(email).trim().toLowerCase();
    if (session && session.role === "guest" && normalizedEmail !== session.email) {
      return res.status(403).json({ error: "Guests may only create bookings for their own email" });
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
    
    const rn = parseInt(roomNumber, 10);
    if (isNaN(rn) || rn < 1) {
      return res.status(400).json({ error: "Invalid room number" });
    }
    
    const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
    const totalRooms = roomCounts[roomType] || 0;
    
    if (rn > totalRooms) {
      return res.status(400).json({ error: `Room number ${rn} does not exist for ${roomType} rooms (max: ${totalRooms})` });
    }

    const roomAvailability = await getRoomAvailability(checkIn, checkOut, roomType);
    const selectedRoom = roomAvailability.rooms.find((room) => room.room_number === rn);
    if (!selectedRoom || selectedRoom.status === 'booked') {
      return res.status(409).json({ error: `Room #${rn} is not available for the selected dates. Please choose a different room or dates.` });
    }

    // Calculate total rate stay metrics dynamically
    const totalNights = Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24));
    const pricingMatrix = { standard: 120000, deluxe: 180000, suite: 250000 };
    const baseRate = pricingMatrix[roomType] || 100000;
    const totalAmount = baseRate * totalNights;

    // Commitment Fee Financial Configuration Architecture
    const depositAmount = 50000;
    const commitmentFeePaid = 0;
    const balanceRemaining = totalAmount;
    const initialStatus = 'PENDING_PAYMENT'; // Signals the Purple layout frame inside the Desktop panel UI
    
    // Save to PostgreSQL database using await
    // Hold a short reservation window while the guest completes payment (15 minutes)
    const reservationExpires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const id = await createBooking(
      String(guestName).trim(),
      normalizedEmail,
      checkIn,
      checkOut,
      g,
      String(roomType).trim(),
      rn,
      totalAmount,
      commitmentFeePaid,
      balanceRemaining,
      initialStatus,
      String(customerPhone).trim(),
      String(paymentMethod).trim(),
      "FLUTTERWAVE_SANDBOX",
      null,
      null,
      null,
      reservationExpires
    );
    
    let paymentUrl = null;
    let paymentReference = null;

    if (TEST_MODE) {
      // Local test payment page (bypasses Flutterwave's broken sandbox)
      paymentReference = `test-rs-${id}-${Date.now()}`;
      paymentUrl = `${req.protocol}://${req.get("host")}/test-pay/${id}?ref=${paymentReference}`;
      await updateBooking(id, {
        payment_url: paymentUrl,
        transaction_reference: paymentReference,
      });
    } else {
      try {
        const paymentInit = await initFlutterwavePayment({
          amount: depositAmount,
          currency: "UGX",
          email: normalizedEmail,
          phone: String(customerPhone).trim(),
          fullname: String(guestName).trim(),
          paymentMethod: String(paymentMethod).trim(),
          txRef: `rs-${id}-${Date.now()}`,
          redirectUrl: `${req.protocol}://${req.get("host")}/payment-confirmation`,
        });
        paymentUrl = paymentInit.data?.link || null;
        paymentReference = paymentInit.data?.flw_ref || paymentInit.data?.tx_ref || null;
        if (paymentUrl) {
          await updateBooking(id, {
            payment_url: paymentUrl,
            transaction_reference: paymentReference,
          });
        }
      } catch (paymentError) {
        console.error("Flutterwave initialization failed:", paymentError.message || paymentError);
      }
    }

    const booking = await getBookingById(id);

    // Send a "Reservation Received" email immediately at booking time
    sendBookingPendingNotification({
      guestName: String(guestName).trim(),
      email: normalizedEmail,
      phone: String(customerPhone).trim(),
      roomType: String(roomType).trim(),
      roomNumber: rn,
      checkIn,
      checkOut,
      totalNights,
      commitmentFeePaid: depositAmount,
      balanceRemaining: Math.max(0, totalAmount - depositAmount),
      paymentUrl,
    }).catch(err => console.error("Booking notification email error:", err.message || err));

    res.status(201).json({
      success: true,
      message: "Your reservation has been received. Please complete the commitment fee to secure your booking — the balance can be settled at the Rolling Star Hotel Reception when you check in.",
      booking: {
        ...booking,
        status: initialStatus,
        commitment_fee_paid: commitmentFeePaid,
        balance_remaining: balanceRemaining,
        reservation_expires: reservationExpires,
      },
      paymentUrl,
      paymentReference,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create booking" });
  }
});

// Payment confirmation endpoint: called when mobile money payment is verified
app.post('/api/payments/confirm', async (req, res) => {
  try {
    const { bookingId, transactionReference, amount, paymentPlatform, paymentMethod } = req.body;
    if (!bookingId || !transactionReference || !amount) {
      return res.status(400).json({ error: 'Missing payment confirmation fields: bookingId, transactionReference, amount' });
    }

    const booking = await getBookingById(Number(bookingId));
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    // mark commitment fee paid and finalize booking
    const commitment = Number(amount);
    const newBalance = Number(booking.total_amount || 0) - commitment;

    const updated = await updateBooking(booking.id, {
      commitment_fee_paid: commitment,
      balance_remaining: newBalance,
      status: 'confirmed',
      transaction_reference: String(transactionReference),
      payment_platform: paymentPlatform || booking.payment_platform || 'MOBILE_MONEY',
      payment_method: paymentMethod || booking.payment_method || 'mobilemoney',
      reservation_expires: null,
    });

    // send confirmation message now that payment is verified
    const notif = await sendBookingConfirmationNotification({
      guestName: updated.guest_name || booking.guest_name,
      email: updated.email || booking.email,
      phone: updated.customer_phone || booking.customer_phone,
      roomType: updated.room_type || booking.room_type,
      roomNumber: updated.room_number || booking.room_number,
      checkIn: updated.check_in || booking.check_in,
      checkOut: updated.check_out || booking.check_out,
      totalNights: Math.ceil((new Date(updated.check_out) - new Date(updated.check_in)) / (1000 * 60 * 60 * 24)),
      commitmentFeePaid: commitment,
      balanceRemaining: newBalance,
      paymentUrl: updated.payment_url || booking.payment_url,
    });

    // Sync confirmed booking to desktop app tables (cottages + cottage_occupancy_ledger)
    syncBookingToDeskTables(updated || booking).catch(err => {
      console.error("Desk sync error:", err.message || err);
    });

    res.json({ success: true, booking: updated, notification: notif });
  } catch (err) {
    console.error('Payment confirmation failed:', err);
    res.status(500).json({ error: 'Failed to confirm payment' });
  }
});

// Local test payment page (simulates payment without Flutterwave sandbox)
app.get('/test-pay/:bookingId', async (req, res) => {
  const bookingId = parseInt(req.params.bookingId, 10);
  const ref = req.query.ref || '';
  if (isNaN(bookingId)) return res.status(400).send('Invalid booking');

  const booking = await getBookingById(bookingId);
  if (!booking) return res.status(404).send('Booking not found');

  const page = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Test Payment — Rolling Star</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #050609; color: #e2e8f0;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh; padding: 1rem;
    }
    .card {
      background: #0f1219; border: 1px solid rgba(255,255,255,0.06);
      border-radius: 16px; padding: 2.5rem; max-width: 440px; width: 100%;
      text-align: center;
    }
    h1 { font-size: 1.3rem; margin-bottom: 1rem; color: #fbbf24; }
    .detail { margin: 0.5rem 0; color: #94a3b8; font-size: 0.9rem; }
    .detail strong { color: #e2e8f0; }
    .amount { font-size: 2rem; font-weight: 700; color: #4ade80; margin: 1rem 0; }
    button {
      display: inline-block; width: 100%; padding: 0.9rem; margin-top: 1.5rem;
      border-radius: 8px; background: #2563eb; color: #fff; font-size: 1rem;
      font-weight: 600; border: none; cursor: pointer;
    }
    button:hover { background: #1d4ed8; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .badge {
      display: inline-block; padding: 0.2rem 0.8rem; border-radius: 999px;
      background: rgba(251,191,36,0.15); color: #fbbf24; font-size: 0.75rem;
      margin-bottom: 1rem;
    }
    #result { margin-top: 1rem; padding: 0.8rem; border-radius: 8px; display: none; }
    .success { background: rgba(34,197,94,0.15); color: #4ade80; display: block !important; }
    .error { background: rgba(239,68,68,0.15); color: #f87171; display: block !important; }
    .test-note { margin-top: 1rem; padding: 0.6rem; background: rgba(255,255,255,0.03); border-radius: 6px; font-size: 0.8rem; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">TEST ENVIRONMENT</div>
    <h1>Complete Your Payment</h1>
    <div class="detail"><strong>Guest:</strong> ${escapeHtml(booking.guest_name || '')}</div>
    <div class="detail"><strong>Room:</strong> ${escapeHtml(booking.room_type || '').toUpperCase()} - Room #${booking.room_number}</div>
    <div class="detail"><strong>Dates:</strong> ${escapeHtml(booking.check_in || '')} to ${escapeHtml(booking.check_out || '')}</div>
    <div class="amount">UGX 50,000</div>
    <p style="color: #94a3b8; font-size: 0.85rem;">Commitment Fee</p>
    <button id="payBtn" onclick="confirmPayment()">Pay Commitment Fee</button>
    <div id="result"></div>
    <div class="test-note">
      This is a test payment page. No real money will be charged.<br/>
      The booking will be confirmed instantly for testing purposes.
    </div>
  </div>
  <script>
    async function confirmPayment() {
      const btn = document.getElementById('payBtn');
      const result = document.getElementById('result');
      btn.disabled = true;
      btn.textContent = 'Processing...';
      result.className = '';
      result.style.display = 'none';

      try {
        const res = await fetch('/api/payments/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookingId: ${bookingId},
            transactionReference: '${ref}',
            amount: 50000,
            paymentPlatform: 'TEST_MODE',
            paymentMethod: ${JSON.stringify(booking.payment_method || 'mobilemoney')},
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          result.className = 'success';
          result.innerHTML = '✅ Payment successful!<br/>Your booking is confirmed.<br/><br/>A confirmation email has been sent to your inbox.';
          btn.textContent = 'Done';
          // Redirect to home after a few seconds
          setTimeout(() => { window.location.href = '/'; }, 4000);
        } else {
          throw new Error(data.error || 'Payment failed');
        }
      } catch (err) {
        result.className = 'error';
        result.textContent = '❌ ' + err.message;
        btn.disabled = false;
        btn.textContent = 'Try Again';
      }
      result.style.display = 'block';
    }
  </script>
</body>
</html>`;
  res.type('html').send(page);
});

// Payment confirmation redirect page — Flutterwave sends users here after payment
app.get('/payment-confirmation', async (req, res) => {
  const { status, tx_ref, transaction_id } = req.query;
  let bookingId = null;

  // Parse booking ID from tx_ref (format: rs-{id}-{timestamp})
  if (tx_ref) {
    const match = /rs-(\d+)-?/.exec(String(tx_ref));
    if (match) bookingId = Number(match[1]);
  }

  const page = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Payment Confirmation — Rolling Star</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #050609; color: #e2e8f0;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh;
    }
    .card {
      background: #0f1219; border: 1px solid rgba(255,255,255,0.06);
      border-radius: 16px; padding: 2.5rem; max-width: 480px; width: 90%;
      text-align: center;
    }
    .icon { font-size: 3rem; margin-bottom: 1rem; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    p { color: #94a3b8; line-height: 1.6; margin-bottom: 1.5rem; }
    .btn {
      display: inline-block; padding: 0.75rem 2rem; border-radius: 8px;
      background: #2563eb; color: #fff; text-decoration: none;
      font-weight: 600; border: none, cursor: pointer;
    }
    .btn:hover { background: #1d4ed8; }
    .status-badge {
      display: inline-block; padding: 0.25rem 1rem; border-radius: 999px;
      font-size: 0.85rem; font-weight: 500; margin-bottom: 1.5rem;
    }
    .success { background: rgba(34,197,94,0.15); color: #4ade80; }
    .failed { background: rgba(239,68,68,0.15); color: #f87171; }
    .pending { background: rgba(234,179,8,0.15); color: #fbbf24; }
  </style>
</head>
<body>
  <div class="card">
    <div id="status-icon" class="icon">⏳</div>
    <h1 id="status-title">Checking Payment...</h1>
    <div id="status-badge" class="status-badge pending">Processing</div>
    <p id="status-message">Please wait while we verify your payment.</p>
    <a id="action-btn" href="/" class="btn" style="display:none;">Back to Home</a>
  </div>
  <script>
    (async function() {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('status');
      const txRef = params.get('tx_ref');
      const transactionId = params.get('transaction_id');

      const icon = document.getElementById('status-icon');
      const title = document.getElementById('status-title');
      const badge = document.getElementById('status-badge');
      const message = document.getElementById('status-message');
      const btn = document.getElementById('action-btn');

      // Parse booking id from tx_ref
      let bookingId = null;
      if (txRef) {
        const m = /rs-(\\d+)-?/.exec(txRef);
        if (m) bookingId = Number(m[1]);
      }

      if (status && status.toLowerCase().includes('success')) {
        // Try to confirm the payment via API
        let notifInfo = '';
        if (bookingId && transactionId) {
          try {
            const confirmRes = await fetch('/api/payments/confirm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                bookingId,
                transactionReference: transactionId || txRef,
                amount: 50000,
                paymentPlatform: 'FLUTTERWAVE',
                paymentMethod: 'mobilemoneyuganda',
              }),
            });
            const confirmData = await confirmRes.json();
            if (confirmData.notification) {
              const n = confirmData.notification;
              if (n.emailSent && n.smsSent) notifInfo = '<br><span style="font-size:0.85rem;color:#4ade80;">Confirmation sent via email and SMS.</span>';
              else if (n.emailSent) notifInfo = '<br><span style="font-size:0.85rem;color:#60a5fa;">Confirmation sent to your email. Check your inbox.</span>';
              else if (n.smsSent) notifInfo = '<br><span style="font-size:0.85rem;color:#60a5fa;">Confirmation sent via SMS.</span>';
            }
          } catch (e) { /* confirmation will be handled by webhook */ }
        }
        icon.textContent = '\u2705';
        title.textContent = 'Payment Successful!';
        badge.textContent = 'Confirmed';
        badge.className = 'status-badge success';
        message.innerHTML = 'Your commitment fee has been received and your reservation is now confirmed.' + notifInfo + '<br><br>We look forward to welcoming you at the Rolling Star Hotel Reception.';
        btn.style.display = 'inline-block';
      } else if (status && (status.toLowerCase().includes('cancelled') || status.toLowerCase().includes('failed'))) {
        icon.textContent = '\u274C';
        title.textContent = 'Payment Not Completed';
        badge.textContent = 'Failed';
        badge.className = 'status-badge failed';
        message.textContent = 'The payment was not completed. Your reservation is still pending — please try again or contact the Rolling Star Hotel for assistance.';
        btn.style.display = 'inline-block';
        if (bookingId) btn.href = '/?resume=' + bookingId;
      } else {
        icon.textContent = '\u2753';
        title.textContent = 'Payment Status Unknown';
        badge.textContent = 'Unconfirmed';
        badge.className = 'status-badge pending';
        message.textContent = 'We could not confirm your payment status. If the amount was deducted, please contact the Rolling Star Hotel Reception with your transaction reference.';
        btn.style.display = 'inline-block';
      }
    })();
  </script>
</body>
</html>`;
  res.type('html').send(page);
});

// CANCEL/DELETE BOOKING (UPDATED TO ASYNC)
app.delete("/api/bookings/:id", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const booking = await getBookingById(id);
    if (!booking) return res.status(404).json({ error: "Booking not found" });

    await deleteBooking(id);
    res.json({ deleted: true, id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete booking" });
  }
});

// ADMIN TIMELINE VALIDATION (UPDATED TO ASYNC)
app.get("/api/validate-bookings", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const validatedBookings = await validateBookings();
    res.json({ success: true, bookings: validatedBookings });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to validate bookings" });
  }
});

//  GET TRACKING STATUS (UPDATED TO ASYNC)
app.get("/api/bookings/:id/status", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const statusInfo = await getBookingStatus(id);
    if (!statusInfo) return res.status(404).json({ error: "Booking not found" });
    res.json(statusInfo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get booking status" });
  }
});

//  EXTEND RESORT STAY TIMELINE (UPDATED TO ASYNC)
app.post("/api/bookings/:id/extend", async (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

    const id = parseInt(req.params.id, 10);
    const { newCheckOut } = req.body;
    
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
    if (!newCheckOut) return res.status(400).json({ error: "Missing newCheckOut date" });
    
    const checkOutDate = new Date(newCheckOut);
    if (isNaN(checkOutDate.getTime())) {
      return res.status(400).json({ error: "Invalid newCheckOut date format" });
    }
    
    const extended = await extendBooking(id, newCheckOut);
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

    const mailOptions = {
      from: BUSINESS_EMAIL,
      to: BUSINESS_EMAIL,
      subject: ` New Contact Message from ${name}`,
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

// Chatbot API — answers common guest questions
const chatResponses = {
  greeting: "Hello! Welcome to Rolling Star Cottages & Lounge. How can I help you? I can answer questions about rooms, prices, booking, check-in, Mobile Money, dining, location, and contact details.",
  rooms: "Rolling Star has 18 private cottages across three tiers:\n• Standard Cottages — Rooms 1–8 — UGX 120,000/night\n• Deluxe Double Rooms — Rooms 1–6 — UGX 180,000/night\n• VIP Executive Suites — Rooms 1–4 — UGX 250,000/night\n\nStandard cottages sleep up to 2–3 guests, Deluxe rooms up to 3–4, and Executive Suites up to 4–6.",
  pricing: "Nightly room rates:\n• Standard Cottage: UGX 120,000\n• Deluxe Double Room: UGX 180,000\n• VIP Executive Suite: UGX 250,000\n\nA flat UGX 50,000 commitment fee holds your selected room for 15 minutes while you complete payment. The fee is deducted from the stay total; the remaining balance is paid at reception.",
  booking: "To reserve a room:\n1. Choose your check-in and check-out dates.\n2. Select a room tier and exact available room number.\n3. Provide your guest details and Mobile Money provider.\n4. Complete the UGX 50,000 commitment fee.\n\nThe commitment fee holds the room for 15 minutes. The remaining balance is paid at reception on check-in.",
  checkin: "Check-in begins at 2:00 PM and check-out is at 11:00 AM. Early check-in or late check-out may be arranged in advance, subject to room availability.",
  payment: "The commitment fee is UGX 50,000 and can be paid through MTN Mobile Money or Airtel Money. It is deducted from the total stay, and the remaining balance is settled at reception on check-in.",
  location: "Rolling Star Cottages & Lounge is in **Warr, Zombo District, Uganda**, in the West Nile region. Please use the Contact page map or tap WhatsApp for exact arrival directions.",
  gulu: "Rolling Star Cottages & Lounge is in **Warr, Zombo District, Uganda**, not Gulu City.",
  contact: "You can reach Rolling Star:\n• Phone/WhatsApp: +256 709 596 556\n• Email: rollingstars33@gmail.com\n• Address: Warr, Zombo District, Uganda\n\nReception can help with bookings, group stays, directions, and transfer requests.",
  amenities: "All Standard, Deluxe, and VIP Executive accommodation includes complimentary daily breakfast, free high-speed Wi-Fi, secure on-site parking, and access to 24-hour reception. Other amenities vary by room tier.",
  dining: "Rolling Star offers complimentary daily breakfast as well as local Ugandan and continental dining in the lounge and dining areas. The lounge serves drinks and relaxed evening hospitality.",
  groups: "Rolling Star welcomes group stays, workshops, family gatherings, team retreats, and special events. Subject to availability, reception can help coordinate cottages and event arrangements.",
  locationDirections: "Rolling Star Cottages & Lounge is located in **Warr, Zombo District, Uganda**. Use the map on our Contact page for the area, or call/WhatsApp reception at +256 709 596 556 for exact directions or transfer arrangements.",
  about: "Rolling Star Cottages & Lounge is a calm hospitality property in Warr, Zombo District, offering 18 private cottages, daily breakfast, high-speed Wi-Fi, secure parking, and 24-hour reception.",
  thanks: "You're welcome! You can continue on WhatsApp with reception if you need a specific arrangement.",
  fallback: "I can help with room types and nightly rates, exact room booking, check-in and check-out, Mobile Money deposits, location and directions, dining, amenities, group stays, or reception contact details. For a specific or live-arrangement question, please tap the WhatsApp button to speak with reception.",
};

const chatTranslations = {
  lg: {
    greeting: "Mirembe! Tukwaniriza ku Rolling Star Cottages & Lounge. Tuyinza okukuyamba ku bisenge, emiwendo, okwoleka, okujja, okusasula, emmere, ekifo oba okutukwatako.",
    location: "Rolling Star Cottages & Lounge eri mu Warr, mu disitulikiti ya Zombo, Uganda, mu kitundu kya West Nile.",
    rooms: "Tulina ebisenge 18: Standard UGX 120,000, Deluxe UGX 180,000, na VIP Executive Suite UGX 250,000 buli kiro.",
    pricing: "Emiwendo buli kiro: Standard UGX 120,000, Deluxe UGX 180,000, VIP Executive UGX 250,000. Okuteeka ekifo kyetaaga UGX 50,000.",
    booking: "Okubookinga, londa olunaku lw'ojja n'olw'ova, ekisenge ky'oyagala, era olime UGX 50,000 nga okusasula okw'oku luggya.",
    checkin: "Okujja kutandika ku 2:00 PM, n'okuvayo ku 11:00 AM.",
    payment: "Sasula UGX 50,000 nga commitment fee ku MTN Mobile Money oba Airtel Money. Ssente ezisigadde zisasalibwa ku reception.",
    contact: "Essimu/WhatsApp: +256 709 596 556. Email: rollingstars33@gmail.com.",
    fallback: "Nnyinza okukuyamba ku bisenge, emiwendo, okwoleka, okusasula, emmere, ekifo, n'okutukwatako."
  },
  sw: {
    greeting: "Habari! Karibu Rolling Star Cottages & Lounge. Ninaweza kusaidia kuhusu vyumba, bei, nafasi, kuingia, malipo, chakula, mahali, au mawasiliano.",
    location: "Rolling Star Cottages & Lounge iko Warr, Wilaya ya Zombo, Uganda, katika eneo la West Nile.",
    rooms: "Tuna vyumba 18: Standard UGX 120,000, Deluxe UGX 180,000, na VIP Executive Suite UGX 250,000 kwa usiku.",
    pricing: "Bei kwa usiku: Standard UGX 120,000, Deluxe UGX 180,000, VIP Executive UGX 250,000. Ada ya kuhifadhi ni UGX 50,000.",
    booking: "Chagua tarehe, aina ya chumba, chumba unachotaka, kisha lipa ada ya kuhifadhi UGX 50,000.",
    checkin: "Kuingia ni kuanzia saa 2:00 PM; kutoka ni saa 11:00 AM.",
    payment: "Ada ya kuhifadhi ni UGX 50,000 kupitia MTN Mobile Money au Airtel Money. Salio hulipwa kwenye reception.",
    contact: "Simu/WhatsApp: +256 709 596 556. Barua pepe: rollingstars33@gmail.com.",
    fallback: "Naweza kusaidia kuhusu vyumba, bei, uhifadhi, kuingia, malipo, chakula, mahali, au mawasiliano."
  },
};

function getChatResponse(message) {
  const msg = String(message || '').toLowerCase().replace(/[^\w\s+\-]/g, ' ').replace(/\s+/g, ' ').trim();
  let category = 'fallback';
  if (/^(hi|hello|hey|good morning|good evening|good afternoon|mirembe|habari|mbote|iri|wajoli|mulamwa|nimashemererwa|o'ce)/.test(msg)) category = 'greeting';
  else if (/(gulu|is this in gulu|located in gulu)/.test(msg)) category = 'gulu';
  else if (/(location|where is|address|where located|direction|find us|how do i get|which district|which city|iko wapi|mahali gani|eri wa|eli wa|tugiwa|kabedo|nkwang|ani)/.test(msg)) category = 'location';
  else if (/(price|cost|how much|rate|fee|deposit|commitment)/.test(msg)) category = 'pricing';
  else if (/(room|type|standard|deluxe|suite|cottage|how many rooms|capacity|sleep)/.test(msg)) category = 'rooms';
  else if (/(book|reserve|reservation|how to)/.test(msg)) category = 'booking';
  else if (/(check.in|check.out|time|arrive|leave|early check|late check)/.test(msg)) category = 'checkin';
  else if (/(payment|mobile money|mtn|airtel|pay|card)/.test(msg)) category = 'payment';
  else if (/(contact|phone|call|email|reach|talk)/.test(msg)) category = 'contact';
  else if (/(breakfast|wifi|wi fi|parking|amenit|24 hour|reception)/.test(msg)) category = 'amenities';
  else if (/(breakfast|dinner|lunch|food|eat|dining|lounge|drink|meal)/.test(msg)) category = 'dining';
  else if (/(group|groups|workshop|team|event|family|retreat|celebration)/.test(msg)) category = 'groups';
  else if (/(about|story|hotel|property|warr|zombo)/.test(msg)) category = 'about';
  else if (/(thank|thanks|appreciate)/.test(msg)) category = 'thanks';
  return category;
}

app.post('/api/chat', async (req, res) => {
  try {
    const { message, locale } = req.body;
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required' });
    }
    const category = getChatResponse(message);
    const safeLocale = chatTranslations[locale] ? locale : 'en';
    const translatedReply = chatTranslations[safeLocale] && chatTranslations[safeLocale][category];
    const reply = translatedReply || chatResponses[category] || chatResponses.fallback;
    res.json({ reply, social: { whatsapp: WHATSAPP_NUMBER, instagram: INSTAGRAM_HANDLE, tiktok: TIKTOK_HANDLE, youtube: YOUTUBE_URL } });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Failed to process message' });
  }
});

// Get social media handles
app.get('/api/social', (req, res) => {
  res.json({
    whatsapp: WHATSAPP_NUMBER,
    instagram: INSTAGRAM_HANDLE,
    tiktok: TIKTOK_HANDLE,
    youtube: YOUTUBE_URL,
  });
});

// Get all contact messages (protected - admin only)
app.get("/api/messages", (req, res) => {
  try {
    const session = requireRole(req, res, "admin");
    if (!session) return;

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

function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, (m) => map[m]);
}

// ========== AUTHENTICATION ENDPOINTS ==========

// LOGIN ENDPOINT (UPDATED TO ASYNC)
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email is required" });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const role = getUserRole(trimmedEmail);

    if (role !== "admin") {
      return res.status(403).json({ error: "Access denied. Admin login only." });
    }

    const sessionToken = require("crypto").randomBytes(32).toString("hex");

    userSessions.set(sessionToken, {
      email: trimmedEmail,
      loginTime: new Date(),
      role,
    });

    for (const [token, session] of userSessions.entries()) {
      if (new Date() - session.loginTime > 24 * 60 * 60 * 1000) {
        userSessions.delete(token);
      }
    }

    res.json({
      success: true,
      message: "Staff login successful. Redirecting to the booking dashboard...",
      sessionToken,
      email: trimmedEmail,
      role,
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

// CHECK SESSION VALIDITY (UPDATED TO ASYNC)
app.get("/api/auth/session", async (req, res) => {
  try {
    const sessionToken = req.query.token || req.headers["x-session-token"];
    
    if (!sessionToken) {
      return res.status(401).json({ authenticated: false });
    }

    const session = userSessions.get(sessionToken);
    
    if (!session) {
      return res.status(401).json({ authenticated: false });
    }

    res.json({
      authenticated: true,
      email: session.email,
      role: session.role,
      loginTime: session.loginTime,
    });
  } catch (err) {
    console.error("Session check error:", err);
    res.status(500).json({ authenticated: false });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    const url = `http://localhost:${PORT}`;
    console.log(`Server running at ${url}`);
    console.log("Open the site in your browser, or it may open automatically.");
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
}

module.exports = app;

// Guest-visible check for a booking (allows guests to resume their pending booking flow)
app.get('/api/bookings/:id/guest', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { email, phone } = req.query;
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid booking id' });

    const booking = await getBookingById(id);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    // Simple ownership check using email or phone
    if (email && booking.email && booking.email.toLowerCase() === String(email).trim().toLowerCase()) {
      return res.json(booking);
    }
    if (phone && booking.customer_phone && booking.customer_phone === String(phone).trim()) {
      return res.json(booking);
    }

    return res.status(403).json({ error: 'Booking access denied. Provide the email or phone used for the booking.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

// Webhook for Flutterwave (or similar) to notify server of payment events
app.post('/api/payments/flutterwave/webhook', async (req, res) => {
  try {
    // Flutterwave posts payload under req.body.data or req.body
    const payload = req.body || {};
    const data = payload.data || payload;

    // Try to resolve booking by tx_ref or flw_ref
    const txRef = data.tx_ref || data.txref || data.flw_ref || data.txRef || (data.meta && data.meta.tx_ref) || null;
    let booking = null;

    if (txRef && typeof txRef === 'string') {
      // If txRef contains rs-<id>-..., attempt to parse id
      const match = /rs-(\d+)-?/.exec(txRef);
      if (match) {
        const id = Number(match[1]);
        booking = await getBookingById(id);
      }
      if (!booking) {
        booking = await getBookingByTransactionReference(txRef);
      }
    }

    // If booking not found and we have consumer email meta, try to find by email in meta.consumer_id
    if (!booking && data.meta && data.meta.consumer_id) {
      const email = String(data.meta.consumer_id).trim().toLowerCase();
      // fallback: search bookings for most recent by email
      const userBookings = await getBookings(email);
      booking = userBookings && userBookings.length ? userBookings[0] : null;
    }

    const status = (data.status || '').toString().toLowerCase();
    const amount = Number(data.amount || data.custom_amount || data.charged_amount || 0);
    const flwRef = data.flw_ref || data.flwRef || null;

    if (!booking) {
      console.warn('Webhook received but no related booking found for txRef:', txRef);
      return res.status(200).json({ received: true });
    }

    // Treat 'successful' or 'success' as confirmation
    if (status.includes('successful') || status.includes('success') || status === 'completed') {
      const commitment = amount || Number(booking.commitment_fee_paid || 0);
      const newBalance = Number(booking.total_amount || 0) - commitment;
      const updated = await updateBooking(booking.id, {
        commitment_fee_paid: commitment,
        balance_remaining: newBalance,
        status: 'confirmed',
        transaction_reference: flwRef || txRef,
        payment_platform: 'FLUTTERWAVE',
        reservation_expires: null,
      });

      // send notification
      await sendBookingConfirmationNotification({
        guestName: updated.guest_name || booking.guest_name,
        email: updated.email || booking.email,
        phone: updated.customer_phone || booking.customer_phone,
        roomType: updated.room_type || booking.room_type,
        roomNumber: updated.room_number || booking.room_number,
        checkIn: updated.check_in || booking.check_in,
        checkOut: updated.check_out || booking.check_out,
        totalNights: Math.ceil((new Date(updated.check_out) - new Date(updated.check_in)) / (1000 * 60 * 60 * 24)),
        commitmentFeePaid: commitment,
        balanceRemaining: newBalance,
        paymentUrl: updated.payment_url || booking.payment_url,
      });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook handling failed' });
  }
});

// Start background job to expire reservations
const reservationExpirationJob = setInterval(async () => {
  try {
    const expired = await expireReservations();
    if (expired && expired.length > 0) {
      console.log(`Expired ${expired.length} reservation(s)`);
    }
  } catch (err) {
    console.error('Reservation expiration job error:', err);
  }
}, 60 * 1000); // every 60 seconds
reservationExpirationJob.unref();
