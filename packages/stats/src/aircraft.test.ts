import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIRCRAFT_MODELS, aircraftModel, seatPosition } from './aircraft.ts';

test('names of providers and diaries reach the right type', () => {
  const expected: Record<string, string> = {
    'Airbus A319': 'A319ceo', 'Airbus A320': 'A320ceo', 'Airbus A320-214': 'A320ceo', 'Airbus A320neo': 'A320neo', 'Airbus A320 NEO': 'A320neo',
    'Airbus A320-251N': 'A320neo', A20N: 'A320neo', 'Airbus A321': 'A321ceo', 'Airbus A321-271NX': 'A321neo', 'Airbus A321XLR': 'A321neo',
    'Airbus A330-900neo': 'A330-900', 'Airbus A330-243': 'A330-200', 'Airbus A350-900': 'A350-900', 'Airbus A350-1041': 'A350-1000', 'A350-1000': 'A350-1000',
    'Airbus A380-800': 'A380', 'Airbus A220-300': 'A220-300', 'Boeing 737-800 (winglets)': '737-800', 'Boeing 737-8 MAX': '737 MAX 8', 'Boeing 737 MAX 8': '737 MAX 8',
    B738: '737-800', 'Boeing 777-200 ER': '777-200', 'Boeing 777-300 ER': '777-300ER', 'Boeing 777-300': '777-300', 'Boeing 787-9 Dreamliner': '787-9',
    'Boeing 787-10': '787-10', 'Boeing 747-400': '747-400', 'Embraer 190': 'E190', 'Embraer 195 E2': 'E195-E2', 'Embraer ERJ-190-100': 'E190', 'Embraer 145': 'ERJ 145',
    'ATR 72-600': 'ATR 72', 'De Havilland Canada DHC-8-400 Dash 8Q': 'Dash 8 Q400', 'Bombardier CRJ-1000': 'CRJ1000', 'Fokker 100': 'Fokker 100', MD82: 'MD-80',
  };
  for (const [name, label] of Object.entries(expected)) assert.equal(aircraftModel(name)?.label, label, name);
});

test('a family without its variant, or an unknown aircraft, is not guessed', () => {
  for (const name of ['Airbus A350', 'Boeing 777', 'Boeing 737', 'Cessna 172', '', null]) assert.equal(aircraftModel(name), null, String(name));
});

test('every designator of the catalogue is unique and reads as itself', () => {
  assert.equal(new Set(AIRCRAFT_MODELS.map(({ id }) => id)).size, AIRCRAFT_MODELS.length);
  for (const model of AIRCRAFT_MODELS) assert.equal(aircraftModel(model.id), model);
});

test('seat letters', () => {
  assert.equal(seatPosition('12A', false), 'window');
  assert.equal(seatPosition('12 f', false), 'window');
  assert.equal(seatPosition('012C', false), 'aisle');
  assert.equal(seatPosition('3E', false), 'middle');
  assert.equal(seatPosition('31K', true), 'window');
  assert.equal(seatPosition('31E', true), 'middle');
  assert.equal(seatPosition('31F', true), null);
  assert.equal(seatPosition('GATE', false), null);
});
