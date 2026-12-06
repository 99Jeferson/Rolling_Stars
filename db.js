const { Pool } = require('pg');
const crypto = require('crypto');
require('dotenv').config();

// 🔌 Instantiate the PostgreSQL connection pool directly here
const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'rollingstar_db',
  password: process.env.DB_PASSWORD,
  port: parseInt(process.env.DB_PORT || '5432', 10),
});

// Test the core connection on server launch, but skip it during automated tests
if (process.env.NODE_ENV !== 'test') {
  pool.query('SELECT NOW()', (err) => {
    if (err) {
      console.error('❌ Database connection failed:', err.stack);
    } else {
      console.log('✅ Connected to PostgreSQL Database successfully!');
    }
  });
}

function normalizeRoomType(roomType) {
  const normalized = String(roomType || '').trim().toLowerCase();
  const mapping = [
    { deskType: 'standard', deskTypePatterns: ['standard cottage', 'standard room', 'standard'] },
    { deskType: 'deluxe', deskTypePatterns: ['deluxe double room', 'deluxe room', 'deluxe'] },
    { deskType: 'suite', deskTypePatterns: ['vip executive suite', 'executive suite', 'suite'] },
  ];

  return mapping.find((item) => item.deskType === normalized || item.deskTypePatterns.some((pattern) => normalized.includes(pattern))) || {
    deskType: normalized || 'standard',
    deskTypePatterns: [normalized || 'standard'],
  };
}

async function getDeskRoomInventory(roomType) {
  const { deskTypePatterns } = normalizeRoomType(roomType);
  const conditions = deskTypePatterns.map((_, index) => `(LOWER(COALESCE(type, '')) LIKE $${index + 1} OR LOWER(COALESCE(code, '')) LIKE $${index + 1})`);
  const params = deskTypePatterns.map((pattern) => `%${pattern}%`);
  const query = `
    SELECT code, type, status, guest_name, rate, guests
    FROM cottages
    WHERE ${conditions.join(' OR ')}
    ORDER BY code
  `;

  const res = await pool.query(query, params);
  return res.rows;
}

async function getUnavailableRanges(roomType) {
  const { deskType } = normalizeRoomType(roomType);
  const bookingQuery = `
    SELECT check_in_date AS start_date, check_out_date AS end_date
    FROM bookings
    WHERE room_type = $1
      AND status IN ('confirmed', 'PENDING_PAYMENT')
  `;
  const ledgerQuery = `
    SELECT l.check_in_timestamp AS start_date, l.check_out_timestamp AS end_date
    FROM cottage_occupancy_ledger l
    JOIN cottages c ON c.code = l.cottage_code
    WHERE LOWER(COALESCE(c.type, '')) LIKE $1
  `;

  const [bookingRes, ledgerRes] = await Promise.all([
    pool.query(bookingQuery, [deskType]),
    pool.query(ledgerQuery, [`%${deskType}%`]),
  ]);

  const ranges = [
    ...bookingRes.rows.map((row) => ({ start: new Date(row.start_date), end: new Date(row.end_date) })),
    ...ledgerRes.rows.map((row) => ({ start: new Date(row.start_date), end: new Date(row.end_date) })),
  ];

  ranges.sort((a, b) => a.start - b.start);

  const mergedRanges = [];
  ranges.forEach((range) => {
    if (mergedRanges.length === 0) {
      mergedRanges.push(range);
      return;
    }

    const last = mergedRanges[mergedRanges.length - 1];
    if (range.start <= last.end) {
      last.end = new Date(Math.max(last.end, range.end));
    } else {
      mergedRanges.push(range);
    }
  });

  return mergedRanges.map((range) => ({
    start: range.start.toISOString().split('T')[0],
    end: range.end.toISOString().split('T')[0],
  }));
}

// 🌟 Initialize Database (Creates table structures if they don't exist yet)
async function initDb() {
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS bookings (
      id SERIAL PRIMARY KEY,
      guest_name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      check_in_date DATE NOT NULL,
      check_out_date DATE NOT NULL,
      guests INTEGER NOT NULL,
      room_type VARCHAR(50) NOT NULL,
      room_number INTEGER,
      status VARCHAR(50) DEFAULT 'PENDING_PAYMENT',
      commitment_fee_paid NUMERIC DEFAULT 0,
      balance_remaining INTEGER DEFAULT 0,
      total_amount NUMERIC DEFAULT 0,
      customer_phone VARCHAR(50),
      payment_method VARCHAR(50),
      payment_platform VARCHAR(50),
      transaction_reference VARCHAR(255),
      payment_url TEXT,
      national_id_nin VARCHAR(255),
      receipt_issued BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  try {
    await pool.query(createTableQuery);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS check_in_date DATE NOT NULL DEFAULT CURRENT_DATE`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS check_out_date DATE NOT NULL DEFAULT CURRENT_DATE`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'PENDING_PAYMENT'`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS commitment_fee_paid NUMERIC DEFAULT 0`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS balance_remaining INTEGER DEFAULT 0`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS total_amount NUMERIC DEFAULT 0`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(50)`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50)`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_platform VARCHAR(50)`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(255)`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_url TEXT`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS national_id_nin VARCHAR(255)`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS receipt_issued BOOLEAN DEFAULT false`);
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`);
    // reservation_expires can hold a short TTL when a booking is being held for payment
    await pool.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reservation_expires TIMESTAMP`);
    if (process.env.NODE_ENV !== 'test') {
      console.log("✅ PostgreSQL 'bookings' table verified/created successfully.");
    }
  } catch (err) {
    console.error("❌ Error initializing PostgreSQL table:", err.message);
  }
}

// 🌟 Create a New Customer Booking with Collision Avoidance
// Create booking with SERIALIZABLE transaction + retries to avoid race conditions
async function createBooking(
  guestName,
  email,
  checkIn,
  checkOut,
  guests,
  roomType,
  roomNumber,
  totalAmount = 0,
  commitmentFeePaid = 0,
  balanceRemaining = 0,
  status = 'PENDING_PAYMENT',
  customerPhone = null,
  paymentMethod = null,
  paymentPlatform = null,
  transactionReference = null,
  paymentUrl = null,
  nationalId = null,
  reservationExpires = null
) {
  const maxRetries = 3;
  let attempt = 0;

  while (attempt < maxRetries) {
    const client = await pool.connect();
    try {
      attempt += 1;
      // Use SERIALIZABLE isolation so conflicting concurrent transactions will fail and can be retried
      await client.query('BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE');

      // Determine assigned room (if provided, ensure still available)
      let assignedRoom = roomNumber;

      const deskType = normalizeRoomType(roomType).deskType;
      const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
      const totalRooms = roomCounts[deskType] || 0;

      // Gather currently conflicting bookings for the requested range
      const conflictQuery = `
        SELECT room_number
        FROM bookings
        WHERE room_type = $1
          AND check_in_date < $2
          AND check_out_date > $3
          AND status IN ('confirmed', 'PENDING_PAYMENT', 'reserved')
        FOR UPDATE
      `;
      const conflictRes = await client.query(conflictQuery, [deskType, checkOut, checkIn]);
      const takenRooms = new Set(conflictRes.rows.map((r) => Number(r.room_number)));

      if (assignedRoom) {
        if (takenRooms.has(Number(assignedRoom))) {
          throw new Error(`Room #${assignedRoom} is not available for the selected dates.`);
        }
      } else {
        // pick first available
        let found = false;
        for (let rn = 1; rn <= totalRooms; rn++) {
          if (!takenRooms.has(rn)) {
            assignedRoom = rn;
            found = true;
            break;
          }
        }
        if (!found) {
          throw new Error(`No rooms are available for ${roomType} during the selected dates.`);
        }
      }

      const insertQuery = `
        INSERT INTO bookings (
          guest_name,
          email,
          check_in_date,
          check_out_date,
          guests,
          room_type,
          room_number,
          total_amount,
          status,
          commitment_fee_paid,
          balance_remaining,
          customer_phone,
          payment_method,
          payment_platform,
          transaction_reference,
          payment_url,
          national_id_nin,
          reservation_expires
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING id
      `;

      const values = [
        String(guestName).trim(),
        String(email).trim(),
        checkIn,
        checkOut,
        guests,
        String(roomType).trim(),
        Number(assignedRoom),
        totalAmount,
        status,
        commitmentFeePaid,
        balanceRemaining,
        customerPhone,
        paymentMethod,
        paymentPlatform,
        transactionReference,
        paymentUrl,
        nationalId,
        reservationExpires,
      ];

      const result = await client.query(insertQuery, values);
      await client.query('COMMIT');
      return result.rows[0].id;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();

      // Serialization failure code is 40001; retry
      if (err && err.code === '40001' && attempt < maxRetries) {
        // small backoff
        await new Promise((r) => setTimeout(r, 100 * attempt));
        continue;
      }

      // propagate other errors
      throw err;
    }
  }

  throw new Error('Failed to create booking after multiple attempts due to high contention. Please try again.');
}

// 🌟 Fetch Bookings sorted by timeline creation
async function getBookings(email = null) {
  let query = `SELECT
      id,
      guest_name,
      email,
      check_in_date AS check_in,
      check_out_date AS check_out,
      guests,
      room_type,
      room_number,
      status,
      total_amount,
      commitment_fee_paid,
      balance_remaining,
      customer_phone,
      payment_method,
      payment_platform,
      transaction_reference,
      payment_url,
      national_id_nin,
      receipt_issued,
      created_at
    FROM bookings `;
  let params = [];

  if (email) {
    query += 'WHERE LOWER(email) = LOWER($1) ';
    params.push(email.trim());
  }

  query += 'ORDER BY created_at DESC, id DESC';
  const res = await pool.query(query, params);
  return res.rows;
}

// 🌟 Get Booking by ID
async function getBookingById(id) {
  const query = `SELECT
      id,
      guest_name,
      email,
      check_in_date AS check_in,
      check_out_date AS check_out,
      guests,
      room_type,
      room_number,
      status,
      total_amount,
      commitment_fee_paid,
      balance_remaining,
      customer_phone,
      payment_method,
      payment_platform,
      transaction_reference,
      payment_url,
      national_id_nin,
      receipt_issued,
      created_at
    FROM bookings
    WHERE id = $1`;
  const res = await pool.query(query, [id]);
  return res.rows[0] || null;
}

// Fetch booking by transaction reference or flw_ref
async function getBookingByTransactionReference(txRef) {
  if (!txRef) return null;
  const query = `SELECT
      id,
      guest_name,
      email,
      check_in_date AS check_in,
      check_out_date AS check_out,
      guests,
      room_type,
      room_number,
      status,
      total_amount,
      commitment_fee_paid,
      balance_remaining,
      customer_phone,
      payment_method,
      payment_platform,
      transaction_reference,
      payment_url,
      national_id_nin,
      reservation_expires,
      receipt_issued,
      created_at
    FROM bookings
    WHERE transaction_reference = $1
    LIMIT 1`;
  const res = await pool.query(query, [String(txRef).trim()]);
  return res.rows[0] || null;
}

// Expire reservations that passed their reservation_expires timestamp
async function expireReservations() {
  const query = `
    UPDATE bookings
    SET status = 'expired', reservation_expires = NULL
    WHERE reservation_expires IS NOT NULL
      AND reservation_expires < NOW()
      AND status IN ('PENDING_PAYMENT','reserved')
    RETURNING id, guest_name, email, room_type, room_number, created_at
  `;
  const res = await pool.query(query);
  return res.rows || [];
}

// 🌟 Delete Booking
async function deleteBooking(id) {
  await pool.query('DELETE FROM bookings WHERE id = $1', [id]);
}

// 🌟 Update Booking Details
async function updateBooking(id, updates) {
  const keys = Object.keys(updates);
  if (keys.length === 0) return null;

  const translatedKeys = keys.map((key) => {
    if (key === 'check_in') return 'check_in_date';
    if (key === 'check_out') return 'check_out_date';
    return key;
  });

  const setClause = translatedKeys.map((key, index) => `${key} = $${index + 2}`).join(', ');
  const values = Object.values(updates);

  const query = `UPDATE bookings SET ${setClause} WHERE id = $1 RETURNING
      id,
      guest_name,
      email,
      check_in_date AS check_in,
      check_out_date AS check_out,
      guests,
      room_type,
      room_number,
      status,
      total_amount,
      commitment_fee_paid,
      balance_remaining,
      customer_phone,
      payment_method,
      payment_platform,
      transaction_reference,
      payment_url,
      national_id_nin,
      receipt_issued,
      created_at`;
  const res = await pool.query(query, [id, ...values]);
  return res.rows[0];
}

// 🌟 Auto-invalidate Expired Bookings dynamically
async function validateBookings() {
  const updateQuery = `
    UPDATE bookings 
    SET status = 'expired' 
    WHERE check_out_date < CURRENT_DATE AND status = 'confirmed'
    RETURNING *
  `;
  const res = await pool.query(updateQuery);
  return res.rows;
}

// 🌟 Extend Active Stay
async function extendBooking(id, newCheckOut) {
  const booking = await getBookingById(id);
  if (!booking) return null;

  if (new Date(newCheckOut) <= new Date(booking.check_out)) {
    throw new Error("New checkout date must be after the current checkout date");
  }

  // Look for any scheduling collisions matching this room type over the new range
  const conflictQuery = `
    SELECT id FROM bookings 
    WHERE id != $1 
      AND room_type = $2 
      AND check_in_date < $3 
      AND check_out_date > $4
      AND status = 'confirmed'
  `;
  const conflictRes = await pool.query(conflictQuery, [id, booking.room_type, newCheckOut, booking.check_out]);

  if (conflictRes.rows.length > 0) {
    throw new Error("Room is not available for the requested extension dates");
  }

  return await updateBooking(id, { check_out: newCheckOut, status: "confirmed" });
}

// 🌟 Get Detailed Booking Status Breakdown
async function getBookingStatus(id) {
  const booking = await getBookingById(id);
  if (!booking) return null;

  const today = new Date();
  today.setHours(0,0,0,0);

  const checkIn = new Date(booking.check_in);
  const checkOut = new Date(booking.check_out);

  let statusInfo = {
    id: booking.id,
    status: booking.status,
    checkIn: booking.check_in,
    checkOut: booking.check_out,
    isActive: false,
    isExpired: false,
    isUpcoming: false,
    daysUntilCheckOut: null,
    message: ""
  };

  if (checkOut < today) {
    statusInfo.isExpired = true;
    statusInfo.message = "Checkout date has passed. Please update or close this booking.";
  } else if (checkIn > today) {
    statusInfo.isUpcoming = true;
    const daysUntil = Math.ceil((checkIn - today) / (1000 * 60 * 60 * 24));
    statusInfo.daysUntilCheckOut = daysUntil;
    statusInfo.message = `Upcoming stay in ${daysUntil} days.`;
  } else {
    statusInfo.isActive = true;
    const daysRemaining = Math.ceil((checkOut - today) / (1000 * 60 * 60 * 24));
    statusInfo.daysUntilCheckOut = daysRemaining;
    statusInfo.message = `Active booking. ${daysRemaining} day(s) remaining.`;
  }

  return statusInfo;
}

// 🌟 Check Resort Room Availability Matrices
async function getRoomAvailability(checkIn, checkOut, roomType) {
  const { deskType } = normalizeRoomType(roomType);
  const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
  const deskInventory = await getDeskRoomInventory(roomType);
  const roomEntries = (deskInventory.length > 0 ? deskInventory : Array.from({ length: roomCounts[deskType] || 0 }, (_, index) => ({
    code: `${deskType === 'standard' ? 'ST' : deskType === 'deluxe' ? 'DL' : 'SU'}-${String(index + 1).padStart(2, '0')}`,
    type: deskType,
    status: 'AVAILABLE',
    guest_name: null,
    rate: null,
    guests: null,
  }))).map((room, index) => ({
    room_number: index + 1,
    room_code: room.code,
    desk_status: room.status,
    ...room,
  }));

  const ledgerQuery = `
    SELECT cottage_code
    FROM cottage_occupancy_ledger
    WHERE check_in_timestamp < $2
      AND check_out_timestamp > $1
      AND cottage_code = ANY($3::text[])
  `;
  const ledgerRes = await pool.query(ledgerQuery, [checkIn, checkOut, roomEntries.map((room) => room.code)]);
  const ledgerConflictCodes = new Set(ledgerRes.rows.map((row) => row.cottage_code));

  const conflictQuery = `
    SELECT room_number, guest_name, id, check_in_date AS check_in, check_out_date AS check_out
    FROM bookings
    WHERE room_type = $1
      AND check_in_date < $2
      AND check_out_date > $3
      AND status IN ('confirmed', 'PENDING_PAYMENT')
  `;
  const conflictRes = await pool.query(conflictQuery, [deskType, checkOut, checkIn]);
  const conflictingBookings = conflictRes.rows;

  const bookingMap = new Map(conflictingBookings.map((booking) => [Number(booking.room_number), booking]));

  const rooms = roomEntries.map((room, index) => {
    const booking = bookingMap.get(room.room_number);
    const deskStatus = String(room.desk_status || '').trim().toUpperCase();
    const isDeskUnavailable = ['OCCUPIED', 'RESERVED', 'PENDING_PAYMENT', 'MAINTENANCE'].includes(deskStatus);
    const isLedgerConflict = ledgerConflictCodes.has(room.room_code);
    const isBooked = Boolean(booking) || isDeskUnavailable || isLedgerConflict;

    return {
      room_number: room.room_number,
      room_code: room.room_code,
      status: isBooked ? 'booked' : 'available',
      booking: booking ? { id: booking.id, check_in: booking.check_in, check_out: booking.check_out } : null,
      guest: booking ? booking.guest_name : room.guest_name || null,
      desk_status: room.desk_status || 'AVAILABLE',
    };
  });

  return {
    room_type: deskType,
    total_rooms: rooms.length,
    available_rooms: rooms.filter((r) => r.status === 'available').length,
    booked_rooms: rooms.filter((r) => r.status === 'booked').length,
    rooms,
  };
}

async function getAvailabilityMatrix(checkIn, checkOut) {
  const roomTypes = ['standard', 'deluxe', 'suite'];
  const availability = {};

  for (const roomType of roomTypes) {
    const roomAvailability = await getRoomAvailability(checkIn, checkOut, roomType);
    availability[roomType] = {
      total: roomAvailability.total_rooms,
      booked: roomAvailability.booked_rooms,
      available: roomAvailability.available_rooms,
      status: roomAvailability.available_rooms > 0 ? 'available' : 'fully_booked',
    };
  }

  return availability;
}

/**
 * Map a booking room type + number to a cottage code (e.g. "standard" + 1 → "ST-01")
 */
function bookingToCottageCode(roomType, roomNumber) {
  const prefix = roomType === 'standard' ? 'ST' : roomType === 'deluxe' ? 'DL' : 'SU';
  return `${prefix}-${String(roomNumber).padStart(2, '0')}`;
}

/**
 * Sync a confirmed website booking to the desktop app tables (cottages + cottage_occupancy_ledger).
 * This ensures bookings made on the website appear in the Eclipse desktop app.
 */
async function syncBookingToDeskTables(booking) {
  if (!booking || !booking.room_type || !booking.room_number) return;
  
  const cottageCode = bookingToCottageCode(booking.room_type, booking.room_number);
  const guestName = booking.guest_name || 'Guest';
  const today = new Date();
  const checkIn = booking.check_in_date || today.toISOString().split('T')[0];
  const checkOut = booking.check_out_date || (() => { const d = new Date(today); d.setDate(d.getDate() + 1); return d.toISOString().split('T')[0]; })();

  try {
    // 1. Update the cottages table — mark room as RESERVED (commitment fee paid, awaiting check-in)
    await pool.query(
      `UPDATE cottages SET status = 'RESERVED', guest_name = $1, guests = $2 WHERE code = $3`,
      [guestName, booking.guests || 1, cottageCode]
    );

    // 2. Insert into cottage_occupancy_ledger
    // Generate next ID since the column has no sequence
    const maxId = await pool.query('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM cottage_occupancy_ledger');
    const nextId = maxId.rows[0]?.next_id || 1;
    await pool.query(
      `INSERT INTO cottage_occupancy_ledger (id, cottage_code, booking_id, guest_name, national_id_nin, recorded_by_user_id, check_in_timestamp, check_out_timestamp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [nextId, cottageCode, booking.id, guestName, 'WEB_BOOKING', 1, checkIn, checkOut]
    );

    console.log(`✅ Desk tables synced: ${cottageCode} → RESERVED (pending desk check-in)`);
  } catch (err) {
    console.error(`⚠️ Failed to sync booking to desk tables (${cottageCode}):`, err.message || err);
  }
}

async function closeDb() {
  await pool.end();
}

module.exports = {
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
  normalizeRoomType,
  getBookingByTransactionReference,
  syncBookingToDeskTables,
  expireReservations,
  closeDb,
};