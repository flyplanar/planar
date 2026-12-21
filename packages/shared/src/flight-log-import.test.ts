import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlightLogImportError, parseFlightLog } from './flight-log-import.ts';

const flightradar24Fixture = `Date,Flight number,From,To,Dep time,Arr time,Airline,Aircraft,Registration,Seat number\n2026-04-16,AF123,CDG,JFK,10:20,12:45,Air France,Airbus A350,F-HTYB,14A\n`;
const openFlightsFixture = `Date,From,To,Flight_Number,Airline,Distance,Duration,Seat,Seat_Type,Class,Reason,Plane,Registration,Trip,Note,From_OID,To_OID,Airline_OID,Plane_OID\n2026-04-16,CDG,JFK,AF123,Air France,3635,08:25,14A,W,Y,L,A350,F-HTYB,,,,,\n`;
const appInTheAirFixture = `export;metadata;ignored\nY;14A;;;;;search;AF;123;A350;CDG;JFK;2026-04-16T08:20:00Z;2026-04-16T16:45:00Z;2026-04-16T10:20:00;2026-04-16T12:45:00\n`;

test('imports a myFlightradar24 CSV fixture with route, flight and aircraft', () => {
  const flights = parseFlightLog(flightradar24Fixture);
  assert.equal(flights.length, 1);
  assert.deepEqual(flights[0], {
    source: 'flightradar24', departureDate: '2026-04-16', departureAt: null, departureLocalTime: '10:20', arrivalDateLocal: '2026-04-16', arrivalLocalTime: '12:45', from: 'CDG', to: 'JFK',
    airline: 'Air France', flightNumber: 'AF123', aircraftType: 'Airbus A350', durationMinutes: null, seat: '14A',
  });
});

test('imports OpenFlights duration and international route', () => {
  const flights = parseFlightLog(openFlightsFixture);
  assert.equal(flights[0]?.source, 'openflights');
  assert.equal(flights[0]?.durationMinutes, 505);
  assert.equal(flights[0]?.flightNumber, 'AF123');
  assert.equal(flights[0]?.aircraftType, 'A350');
});

test('imports App in the Air text export fields and UTC timestamps', () => {
  const flights = parseFlightLog(appInTheAirFixture);
  assert.equal(flights.length, 1);
  assert.equal(flights[0]?.source, 'app-in-the-air');
  assert.equal(flights[0]?.from, 'CDG');
  assert.equal(flights[0]?.to, 'JFK');
  assert.equal(flights[0]?.durationMinutes, 505);
  assert.equal(flights[0]?.departureAt, Date.parse('2026-04-16T08:20:00Z'));
  assert.equal(flights[0]?.departureLocalTime, null);
});

test('rejects unknown files and malformed quoted CSV', () => {
  assert.throws(() => parseFlightLog('hello\nworld'), FlightLogImportError);
  assert.throws(() => parseFlightLog('Date,From,To\n"2026-01-01,CDG,JFK'), /unterminated quoted field/);
});
