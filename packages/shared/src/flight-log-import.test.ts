import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlightLogImportError, MAX_IMPORTED_FLIGHTS, parseFlightLog, readFlightLog } from './flight-log-import.ts';

const flightradar24Fixture = `Date,Flight number,From,To,Dep time,Arr time,Airline,Aircraft,Registration,Seat number\n2026-04-16,AF123,CDG,JFK,10:20,12:45,Air France,Airbus A350,F-HTYB,14A\n`;
const openFlightsFixture = `Date,From,To,Flight_Number,Airline,Distance,Duration,Seat,Seat_Type,Class,Reason,Plane,Registration,Trip,Note,From_OID,To_OID,Airline_OID,Plane_OID\n2026-04-16,CDG,JFK,AF123,Air France,3635,08:25,14A,W,Y,L,A350,F-HTYB,,,,,\n`;
const appInTheAirFixture = `export;metadata;ignored\nY;14A;;;;;search;AF;123;A350;CDG;JFK;2026-04-16T08:20:00Z;2026-04-16T16:45:00Z;2026-04-16T10:20:00;2026-04-16T12:45:00\n`;

test('imports a myFlightradar24 CSV fixture with route, flight and aircraft', () => {
  const flights = parseFlightLog(flightradar24Fixture);
  assert.equal(flights.length, 1);
  assert.deepEqual(flights[0], {
    source: 'flightradar24', departureDate: '2026-04-16', departureAt: null, departureLocalTime: '10:20', arrivalDateLocal: null, arrivalLocalTime: '12:45', from: 'CDG', to: 'JFK',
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
  assert.throws(() => parseFlightLog('Date,Flight number,From,To\n2026-01-01,AF123,CDG,JFK"tail'), /unexpected quote/);
});

test('validates clock fields and keeps explicit timezone offsets deterministic', () => {
  const flights = parseFlightLog(`Date,Flight number,From,To,Duration\n2026-04-16T10:20:00.123+02:00,AF123,CDG,JFK,08:99\n`);
  assert.equal(flights[0]?.departureAt, Date.parse('2026-04-16T08:20:00.123Z'));
  assert.equal(flights[0]?.departureLocalTime, null);
  assert.equal(flights[0]?.durationMinutes, null);
  assert.equal(parseFlightLog(`Date,Flight number,From,To\n2026-04-16T25:20:00,AF123,CDG,JFK\n`).length, 0);
  const extreme = parseFlightLog(`Date,Flight number,From,To,Duration\n2026-04-16,AF123,CDG,JFK,${'9'.repeat(400)} hours\n`);
  assert.equal(extreme[0]?.durationMinutes, null);
});

test('caps dense malformed flight diary rows during tokenization', () => {
  const csv = `Date,Flight number,From,To\n${'bad,AF123,CDG,JFK\n'.repeat(MAX_IMPORTED_FLIGHTS + 1)}`;
  assert.throws(() => parseFlightLog(csv), /more than 100000 flights/);
});

test('caps raw physical diary lines before any row materialization', () => {
  assert.throws(() => parseFlightLog('\n'.repeat(300_000)), /more than 300000 raw CSV lines/);
});

test('caps delimiter-heavy diary rows before allocating a large cell array', () => {
  assert.throws(() => parseFlightLog(`Date,From,To${','.repeat(1_024)}`), /more than 1024 columns/);
});

test('parses Flighty exports with local actual times, skipping cancelled flights and following diversions', () => {
  const header = 'Date,Airline,Flight,From,To,Dep Terminal,Dep Gate,Arr Terminal,Arr Gate,Canceled,Diverted To,Gate Departure (Scheduled),Gate Departure (Actual),Take off (Scheduled),Take off (Actual),Landing (Scheduled),Landing (Actual),Gate Arrival (Scheduled),Gate Arrival (Actual),Aircraft Type Name,Tail Number,PNR,Seat,Seat Type,Cabin Class,Flight Reason,Notes,Flight Flighty ID,Airline Flighty ID,Departure Airport Flighty ID,Arrival Airport Flighty ID,Diverted To Airport Flighty ID,Aircraft Type Flighty ID';
  const csv = [
    header,
    '2025-04-05,AFR,186,CDG,HND,2E,K45,3,,false,,2025-04-05T09:30,2025-04-05T09:31,,,,,2025-04-06T05:55,2025-04-06T05:48,Boeing 777-300 ER,,,12A,,,,,a,b,c,d,,e',
    '2026-05-03,EZY,0012,OPO,NCE,,,2,,true,,2026-05-03T09:35,,,,,,2026-05-03T12:45,,Airbus A320,,,,,,,,a,b,c,d,,e',
    '2027-05-20,QTR,56,NCE,DOH,1,,,,false,BAH,2027-05-20T15:55,,,,,,2027-05-20T22:50,,Airbus A350-900,,,,,,,,a,b,c,d,,e',
  ].join('\n');
  assert.deepEqual(parseFlightLog(csv), [
    {
      source: 'flighty', departureDate: '2025-04-05', departureAt: null, departureLocalTime: '09:31', arrivalDateLocal: '2025-04-06', arrivalLocalTime: '05:48',
      from: 'CDG', to: 'HND', airline: null, flightNumber: 'AFR186', aircraftType: 'Boeing 777-300 ER', durationMinutes: null, seat: '12A',
    },
    {
      source: 'flighty', departureDate: '2027-05-20', departureAt: null, departureLocalTime: '15:55', arrivalDateLocal: '2027-05-20', arrivalLocalTime: '22:50',
      from: 'NCE', to: 'BAH', airline: null, flightNumber: 'QTR56', aircraftType: 'Airbus A350-900', durationMinutes: null, seat: null,
    },
  ]);
});

const airTrailHeader = '"date","departure","arrival","duration","flightNumber","aircraftReg","note","aircraftId","airlineId","fromId","toId","departureScheduled","arrivalScheduled","takeoffScheduled","takeoffActual","landingScheduled","landingActual","arrivalGate","arrivalTerminal","departureGate","departureTerminal","datePrecision","from","to","aircraft","airline","distanceKm","seat","seatNumber","seatClass","flightReason"';

test('parses AirTrail CSV exports: airport names, UTC times, durations in seconds', () => {
  const { flights, unread } = readFlightLog([
    airTrailHeader,
    '"2026-08-16","2026-08-16T08:44:00.000+00:00","2026-08-16T10:45:00.000+00:00","7260","U21612","OE-IJQ","","10","365","1","2","2026-08-16T08:35:00.000+00:00","2026-08-16T10:45:00.000+00:00","","","","","","2","","1","day","Francisco de Sá Carneiro Airport","Geneva Intl.","Airbus A320","easyJet","1329","window","12A","economy","leisure"',
    // Not flown yet: only the schedule is known, and the duration is AirTrail's estimate.
    '"2027-01-03","","","7745","KL0862","","","","","1","2","2027-01-03T12:05:00.000+00:00","2027-01-03T14:25:00.000+00:00","","","","","","","","","day","Narita Intl.","Amsterdam Airport Schiphol","","KLM","","","","",""',
    '"2009-01-01","","","","","","","","","1","2","","","","","","","","","","","year","Narita Intl.","Geneva Intl.","","","","","","",""',
  ].join('\n'));
  assert.equal(unread, 1);
  assert.deepEqual(flights[0], {
    source: 'airtrail', departureDate: '2026-08-16', departureAt: Date.parse('2026-08-16T08:44:00Z'), departureLocalTime: null, arrivalDateLocal: null, arrivalLocalTime: null,
    from: '', to: '', departureAirportName: 'Francisco de Sá Carneiro Airport', arrivalAirportName: 'Geneva Intl.',
    airline: 'easyJet', flightNumber: 'U21612', aircraftType: 'Airbus A320', durationMinutes: 121, seat: '12A',
  });
  assert.equal(flights[1]?.departureAt, Date.parse('2027-01-03T12:05:00Z'));
  assert.equal(flights[1]?.flightNumber, 'KL862');
  assert.equal(flights[1]?.durationMinutes, 129);
});

test('parses AirTrail JSON backups, old and new, and refuses other JSON files', () => {
  const airport = (icao: string, iata: string, name: string) => ({ icao, iata, name, lat: 1, lon: 2, tz: 'Europe/Paris' });
  const flight = {
    date: '2026-08-16', datePrecision: 'day', departure: '2026-08-16T08:44:00.000+00:00', arrival: '2026-08-16T10:45:00.000+00:00', duration: 7260,
    flightNumber: '1612', from: airport('LPPR', 'OPO', 'Porto'), to: airport('LFMN', 'NCE', 'Nice'), aircraft: { name: 'Airbus A320', icao: 'A320' }, airline: { name: 'easyJet', icao: 'EZY', iata: 'U2' },
  };
  const { flights, unread } = readFlightLog(JSON.stringify({ schemaVersion: 1, users: [], flights: [
    { ...flight, passengers: [{ userId: 'a', seat: 'window', seatNumber: '12A' }] },
    { ...flight, seats: [{ seatNumber: '1A' }, { seatNumber: '1B' }] },
    { ...flight, datePrecision: 'month' },
    null,
  ] }));
  assert.equal(unread, 2);
  assert.deepEqual([flights[0]?.from, flights[0]?.to, flights[0]?.flightNumber, flights[0]?.seat, flights[0]?.durationMinutes, flights[0]?.airline], ['LPPR', 'LFMN', 'U21612', '12A', 121, 'easyJet']);
  assert.equal(flights[1]?.seat, null);
  assert.throws(() => parseFlightLog('{"formatVersion":1,"flights":[{"id":"a"}],"tracks":[]}'), /unrecognized/);
  assert.throws(() => parseFlightLog('{"flights":'), /invalid JSON/);
});
