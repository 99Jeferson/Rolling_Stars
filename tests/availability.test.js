const { normalizeRoomType, closeDb } = require('../db');

describe('room type normalization', () => {
  test('maps website room types to desk-app categories', () => {
    expect(normalizeRoomType('standard')).toEqual({
      deskType: 'standard',
      deskTypePatterns: ['standard cottage', 'standard room', 'standard'],
    });

    expect(normalizeRoomType('deluxe')).toEqual({
      deskType: 'deluxe',
      deskTypePatterns: ['deluxe double room', 'deluxe room', 'deluxe'],
    });

    expect(normalizeRoomType('suite')).toEqual({
      deskType: 'suite',
      deskTypePatterns: ['vip executive suite', 'executive suite', 'suite'],
    });
  });
});

afterAll(async () => {
  await closeDb();
});
