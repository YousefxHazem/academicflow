const { describe, test, before, after } = require('node:test');
const { expect } = require('./expect');
const { haversineMetres } = require('../src/utils/haversine');

test('zero distance for same point', () => {
  expect(haversineMetres(26.1, 50.5, 26.1, 50.5)).toBe(0);
});

test('about 111 km per degree of latitude', () => {
  expect(haversineMetres(26, 50, 27, 50)).toBeGreaterThan(111000);
  expect(haversineMetres(26, 50, 27, 50)).toBeLessThan(111400);
});

test('about 100 m offset is measured correctly', () => {
  const d = haversineMetres(26.1567, 50.6104, 26.1567 + 0.0009, 50.6104);
  expect(Math.round(d)).toBeGreaterThanOrEqual(99);
  expect(Math.round(d)).toBeLessThanOrEqual(101);
});
