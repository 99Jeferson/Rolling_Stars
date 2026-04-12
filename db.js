const fs = require("fs");
const path = require("path");

const dataPath = path.join(__dirname, "bookings.json");

function readBookings() {
  try {
    const raw = fs.readFileSync(dataPath, "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

function writeBookings(bookings) {
  fs.writeFileSync(dataPath, JSON.stringify(bookings, null, 2), "utf8");
}

function initDb() {
  if (!fs.existsSync(dataPath)) {
    writeBookings([]);
  }
}

function createBooking(guestName, email, checkIn, checkOut, guests, roomType, roomNumber) {
  const bookings = readBookings();
  const id = bookings.length > 0 ? Math.max(...bookings.map((b) => b.id)) + 1 : 1;
  const created_at = new Date().toISOString();
  
  // If room number is provided, use it; otherwise find available room
  let assignedRoom = roomNumber;
  
  if (!assignedRoom) {
    const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
    const totalRooms = roomCounts[roomType] || 0;
    
    // Get all room numbers currently booked for this room type during the requested dates
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    
    const bookedRoomNumbers = bookings
      .filter((b) => {
        if (b.room_type !== roomType) return false;
        const bCheckIn = new Date(b.check_in);
        const bCheckOut = new Date(b.check_out);
        return bCheckIn < checkOutDate && bCheckOut > checkInDate;
      })
      .map((b) => b.room_number || 0)
      .filter((num) => num > 0);
    
    // Find first available room number
    for (let i = 1; i <= totalRooms; i++) {
      if (!bookedRoomNumbers.includes(i)) {
        assignedRoom = i;
        break;
      }
    }
  }
  
  const booking = {
    id,
    guest_name: guestName,
    email,
    check_in: checkIn,
    check_out: checkOut,
    guests,
    room_type: roomType,
    room_number: assignedRoom,
    status: "confirmed",
    created_at,
  };
  bookings.unshift(booking);
  writeBookings(bookings);
  return id;
}

function getBookings(email = null) {
  let bookings = readBookings();
  bookings = bookings.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (email) {
    bookings = bookings.filter((b) => b.email && b.email.toLowerCase() === email.toLowerCase().trim());
  }
  return bookings;
}

function getBookingById(id) {
  const bookings = readBookings();
  return bookings.find((b) => b.id === id) || null;
}

function deleteBooking(id) {
  const bookings = readBookings().filter((b) => b.id !== id);
  writeBookings(bookings);
}

function updateBooking(id, updates) {
  const bookings = readBookings();
  const index = bookings.findIndex((b) => b.id === id);
  if (index === -1) return null;
  
  const updated = { ...bookings[index], ...updates };
  bookings[index] = updated;
  writeBookings(bookings);
  return updated;
}

function validateBookings() {
  const bookings = readBookings();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  let updated = false;
  const validatedBookings = bookings.map((booking) => {
    const checkOutDate = new Date(booking.check_out);
    checkOutDate.setHours(0, 0, 0, 0);
    
    // If checkout date has passed and status is confirmed, mark as expired
    if (checkOutDate < today && booking.status === "confirmed") {
      booking.status = "expired";
      updated = true;
    }
    
    return booking;
  });
  
  if (updated) {
    writeBookings(validatedBookings);
  }
  
  return validatedBookings;
}

function extendBooking(id, newCheckOut) {
  const booking = getBookingById(id);
  if (!booking) return null;
  
  const checkOutDate = new Date(newCheckOut);
  const currentCheckOut = new Date(booking.check_out);
  
  // Validate that new checkout is after current checkout
  if (checkOutDate <= currentCheckOut) {
    throw new Error("New checkout date must be after the current checkout date");
  }
  
  // Check availability for the extension period
  const allBookings = getBookings();
  const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
  const totalRooms = roomCounts[booking.room_type] || 0;
  
  const conflictingBookings = allBookings.filter((b) => {
    if (b.id === id || b.room_type !== booking.room_type) return false;
    
    const bCheckIn = new Date(b.check_in);
    const bCheckOut = new Date(b.check_out);
    
    // Check if any booking conflicts with extension period
    return bCheckIn < checkOutDate && bCheckOut > currentCheckOut;
  });
  
  if (conflictingBookings.length > 0) {
    throw new Error("Room is not available for the requested extension dates");
  }
  
  // Update the booking
  return updateBooking(id, {
    check_out: newCheckOut,
    status: "confirmed"
  });
}

function getBookingStatus(id) {
  const booking = getBookingById(id);
  if (!booking) return null;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const checkIn = new Date(booking.check_in);
  checkIn.setHours(0, 0, 0, 0);
  
  const checkOut = new Date(booking.check_out);
  checkOut.setHours(0, 0, 0, 0);
  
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
  } else if (checkIn <= today && checkOut >= today) {
    statusInfo.isActive = true;
    const daysRemaining = Math.ceil((checkOut - today) / (1000 * 60 * 60 * 24));
    statusInfo.daysUntilCheckOut = daysRemaining;
    statusInfo.message = `Active booking. ${daysRemaining} day(s) remaining.`;
  }
  
  return statusInfo;
}

function getRoomAvailability(checkIn, checkOut, roomType) {
  const bookings = readBookings();
  const roomCounts = { standard: 8, deluxe: 6, suite: 4 };
  const totalRooms = roomCounts[roomType] || 0;
  
  const checkInDate = new Date(checkIn);
  const checkOutDate = new Date(checkOut);
  
  // Get all bookings that conflict with the requested dates
  const conflictingBookings = bookings.filter((b) => {
    if (b.room_type !== roomType) return false;
    const bCheckIn = new Date(b.check_in);
    const bCheckOut = new Date(b.check_out);
    return bCheckIn < checkOutDate && bCheckOut > checkInDate;
  });
  
  // Build room status map
  const roomStatus = {};
  for (let i = 1; i <= totalRooms; i++) {
    roomStatus[i] = {
      room_number: i,
      status: "available",
      booking: null,
      guest: null
    };
  }
  
  // Mark booked rooms
  conflictingBookings.forEach((booking) => {
    const roomNum = booking.room_number || 1;
    if (roomStatus[roomNum]) {
      roomStatus[roomNum] = {
        room_number: roomNum,
        status: "booked",
        booking: {
          id: booking.id,
          check_in: booking.check_in,
          check_out: booking.check_out
        },
        guest: booking.guest_name
      };
    }
  });
  
  return {
    room_type: roomType,
    total_rooms: totalRooms,
    available_rooms: Object.values(roomStatus).filter((r) => r.status === "available").length,
    booked_rooms: Object.values(roomStatus).filter((r) => r.status === "booked").length,
    rooms: Object.values(roomStatus)
  };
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
};
