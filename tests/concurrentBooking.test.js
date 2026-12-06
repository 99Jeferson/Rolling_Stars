const request = require('supertest');
const app = require('../server');

// NOTE: These integration tests assume a running PostgreSQL instance configured via env vars
// and that the test environment is isolated. They may be flaky if the DB already contains
// conflicting bookings for the tested dates/room.

describe('Concurrent booking protection', () => {
  jest.setTimeout(20000);

  test('should prevent double booking the same room when requests run concurrently', async () => {
    const payload = {
      guestName: 'Test User',
      email: `testuser+${Date.now()}@example.com`,
      checkIn: '2026-12-01',
      checkOut: '2026-12-03',
      guests: 2,
      roomType: 'standard',
      roomNumber: 1,
      customerPhone: '+256700000000',
      paymentMethod: 'mobilemoneyuganda',
    };

    // Fire two concurrent booking attempts for the same room and dates
    const [r1, r2] = await Promise.allSettled([
      request(app).post('/api/bookings').send(payload),
      request(app).post('/api/bookings').send(payload),
    ]);

    const okCount = [r1, r2].filter((r) => r.status === 'fulfilled' && r.value && r.value.status === 201).length;
    const createdCount = [r1, r2].filter((r) => r.status === 'fulfilled' && r.value && r.value.status === 201).length;

    // Expect at most one successful creation (201)
    expect(createdCount).toBeLessThanOrEqual(1);
  });
});
