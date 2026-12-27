import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { BadgeId } from '@planar/stats';
import type { StatId } from '@/logbook/stats-list';
import type { ColorValue } from 'react-native';

export type LogbookIcon = { ios: SFSymbol; android: AndroidSymbol };

/** An SF Symbol on iOS, the matching Material Symbol on Android. Decorative: hidden from screen readers. */
export function LogbookSymbol({ icon, size = 17, color }: { icon: LogbookIcon; size?: number; color: ColorValue }) {
  return (
    <SymbolView
      name={icon}
      size={size}
      tintColor={color}
      weight="semibold"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    />
  );
}

/** Icons shared by the logbook screens, so a statistic looks the same everywhere. */
export const logbookIcons = {
  flights: { ios: 'airplane', android: 'flight' },
  distance: { ios: 'point.topleft.down.to.point.bottomright.curvepath', android: 'conversion_path' },
  airborne: { ios: 'clock', android: 'schedule' },
  airports: { ios: 'building.columns', android: 'local_airport' },
  countries: { ios: 'globe.europe.africa', android: 'public' },
  longest: { ios: 'arrow.left.and.right', android: 'straighten' },
  track: { ios: 'scribble.variable', android: 'gesture' },
  badges: { ios: 'rosette', android: 'military_tech' },
  stickers: { ios: 'seal', android: 'new_releases' },
  stats: { ios: 'chart.bar', android: 'bar_chart' },
  map: { ios: 'map', android: 'map' },
  earth: { ios: 'globe', android: 'language' },
  moon: { ios: 'moon.stars', android: 'nightlight' },
  altitude: { ios: 'mountain.2', android: 'landscape' },
  dilation: { ios: 'hourglass', android: 'hourglass_top' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  upDown: { ios: 'chevron.up.chevron.down', android: 'unfold_more' },
  importTrack: { ios: 'point.bottomleft.forward.to.point.topright.scurvepath', android: 'polyline' },
  importFlights: { ios: 'doc.text', android: 'description' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  image: { ios: 'photo', android: 'image' },
  speed: { ios: 'gauge.with.dots.needle.67percent', android: 'speed' },
  recording: { ios: 'record.circle', android: 'radio_button_checked' },
  points: { ios: 'point.3.connected.trianglepath.dotted', android: 'scatter_plot' },
  battery: { ios: 'battery.75percent', android: 'battery_5_bar' },
  country: { ios: 'flag', android: 'flag' },
  timezone: { ios: 'clock.badge', android: 'more_time' },
  export: { ios: 'square.and.arrow.up', android: 'ios_share' },
  rawData: { ios: 'waveform.path.ecg', android: 'monitoring' },
  replay: { ios: 'play.circle', android: 'play_circle' },
  trash: { ios: 'trash', android: 'delete' },
  flight: { ios: 'airplane.circle', android: 'flight' },
  lock: { ios: 'lock.fill', android: 'lock' },
  co2: { ios: 'leaf', android: 'eco' },
  radiativeForcing: { ios: 'cloud', android: 'cloud' },
  daylight: { ios: 'sun.max', android: 'light_mode' },
  twilight: { ios: 'sun.horizon', android: 'wb_twilight' },
  night: { ios: 'moon', android: 'dark_mode' },
  sunrise: { ios: 'sunrise', android: 'wb_twilight' },
  sunset: { ios: 'sunset', android: 'wb_twilight' },
  delay: { ios: 'clock.badge.exclamationmark', android: 'schedule' },
  onTime: { ios: 'checkmark.seal', android: 'verified' },
  source: { ios: 'arrow.up.right.square', android: 'open_in_new' },
} as const satisfies Record<string, LogbookIcon>;

/** One symbol per statistic, the same on the logbook and on the page of the others. */
export const logbookStatIcons = {
  flights: logbookIcons.flights,
  distance: logbookIcons.distance,
  airborne: logbookIcons.airborne,
  longest: logbookIcons.longest,
  shortest: { ios: 'arrow.right.and.line.vertical.and.arrow.left', android: 'compress' },
  night: logbookIcons.night,
  lostTime: logbookIcons.delay,
  onTime: logbookIcons.onTime,
  busiestDay: { ios: 'calendar.day.timeline.left', android: 'today' },
  busiestMonth: { ios: 'calendar', android: 'calendar_month' },
  airports: logbookIcons.airports,
  countries: logbookIcons.countries,
  topRoute: { ios: 'arrow.triangle.swap', android: 'swap_horiz' },
  favoriteAirport: { ios: 'heart', android: 'favorite' },
  topAircraft: { ios: 'airplane.circle', android: 'flight' },
  topRegistration: { ios: 'number', android: 'tag' },
  aircraftTypes: { ios: 'square.grid.2x2', android: 'grid_view' },
  topAirline: { ios: 'star', android: 'star' },
  airlines: { ios: 'building.2', android: 'apartment' },
  seat: { ios: 'carseat.right', android: 'event_seat' },
  earth: logbookIcons.earth,
  moon: logbookIcons.moon,
  altitude: logbookIcons.altitude,
  dilation: logbookIcons.dilation,
} as const satisfies Record<StatId, LogbookIcon>;

/** One symbol per badge, replacing the emoji of the old badge cards. */
export const logbookBadgeIcons = {
  'first-flight': { ios: 'airplane.departure', android: 'flight_takeoff' },
  'flights-10': { ios: 'ticket', android: 'confirmation_number' },
  'flights-25': { ios: 'suitcase.rolling', android: 'luggage' },
  'flights-50': { ios: 'medal', android: 'military_tech' },
  'flights-100': { ios: 'crown', android: 'workspace_premium' },
  'long-haul': { ios: 'water.waves', android: 'waves' },
  'ultra-long-haul': { ios: 'globe.asia.australia', android: 'public' },
  marathon: { ios: 'hourglass', android: 'hourglass_top' },
  'high-flyer': { ios: 'mountain.2', android: 'landscape' },
  'night-owl': { ios: 'moon.stars', android: 'bedtime' },
  'airports-10': { ios: 'mappin.and.ellipse', android: 'location_on' },
  'airports-25': { ios: 'map', android: 'map' },
  'around-the-world': { ios: 'globe.europe.africa', android: 'travel_explore' },
  'to-the-moon': { ios: 'moon', android: 'dark_mode' },
  'time-traveller': { ios: 'clock.arrow.circlepath', android: 'history' },
} as const satisfies Record<BadgeId, LogbookIcon>;
