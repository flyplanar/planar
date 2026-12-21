/**
 * The in-flight primary display: mode strip, attitude with speed and altitude tapes, vertical
 * speed and track. Every value comes from the phone (GNSS, barometer); the attitude is derived
 * from the trajectory (see @planar/flight-engine attitude.ts), not measured.
 */
import { estimateAttitude, type DeadReckoning } from '@planar/flight-engine';
import { convertAltitude, convertSpeed, convertVerticalSpeed, type AltitudeUnit, type FlightPhase, type SpeedUnit, type TrackPoint, type VerticalSpeedUnit } from '@planar/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { AttitudeIndicator, HeadingTape, ModeStrip, PFD, Tape, VerticalSpeed } from './instruments';

const PHASE_CODE: Record<FlightPhase, string> = {
  parked: 'PARK',
  taxi: 'TAXI',
  takeoff: 'T/O',
  climb: 'CLB',
  cruise: 'CRZ',
  descent: 'DES',
  approach: 'APP',
  landing: 'LAND',
  unknown: '----',
};

const SPEED_TAPE: Record<SpeedUnit, { step: number; labelEvery: number; px: number }> = {
  kt: { step: 10, labelEvery: 20, px: 1.6 },
  mph: { step: 10, labelEvery: 20, px: 1.4 },
  kmh: { step: 20, labelEvery: 40, px: 0.8 },
};
const ALT_TAPE: Record<AltitudeUnit, { step: number; labelEvery: number; px: number }> = {
  ft: { step: 100, labelEvery: 500, px: 0.1 },
  m: { step: 50, labelEvery: 200, px: 0.3 },
};
export interface PfdData {
  last: TrackPoint | null;
  /** Recent accepted fixes, oldest first (for the turn rate). */
  recent: readonly TrackPoint[];
  estimate: DeadReckoning | null;
  simulating: boolean;
  speedUnit: SpeedUnit;
  altitudeUnit: AltitudeUnit;
  verticalSpeedUnit: VerticalSpeedUnit;
  /** Estimated height above terrain from the downloaded z8 terrain pack, or null if unavailable. */
  aglM: number | null;
  eta: string | null;
  toGo: string | null;
}

export function PfdView({ width, height, data }: { width: number; height: number; data: PfdData }) {
  const { t } = useTranslation();
  const { last, recent, estimate, simulating, speedUnit, altitudeUnit, verticalSpeedUnit } = data;
  const attitude = useMemo(() => estimateAttitude(recent), [recent]);

  const tapeW = Math.round(Math.max(58, width * 0.17));
  const vsiW = 38;
  const gap = 4;
  const attW = width - 2 * tapeW - vsiW - 3 * gap;
  const attH = Math.max(160, Math.min(height, attW * 1.3));

  const gs = last?.groundSpeedMps ?? null;
  const alt = last?.altGnssM ?? null;
  const vs = last?.verticalSpeedMps ?? null;
  const trk = last?.trackDeg ?? null;
  const phase = last?.phase ?? 'unknown';
  const agl = data.aglM === null ? null : Math.max(0, convertAltitude(data.aglM, altitudeUnit));
  const aglInFeet = data.aglM === null ? null : Math.max(0, convertAltitude(data.aglM, 'ft'));
  const showRadioAltitude = aglInFeet !== null && aglInFeet < 2500;
  const radioAltitudeColor = aglInFeet !== null && aglInFeet < 100 ? PFD.red : PFD.yellow;
  const vsValue = vs === null ? 0 : convertVerticalSpeed(vs, verticalSpeedUnit);
  const vsLabel =
    vs === null ? '' : verticalSpeedUnit === 'fpm' ? `${vs >= 0 ? '+' : '−'}${Math.round(Math.abs(vsValue) / 100)}` : `${vs >= 0 ? '+' : '−'}${Math.abs(vsValue).toFixed(1)}`;
  const source = simulating ? { text: 'SIM', color: PFD.cyan } : estimate ? { text: 'EST', color: PFD.amber } : last ? { text: 'GNSS', color: PFD.green } : { text: 'NO GNSS', color: PFD.amber };
  const sp = SPEED_TAPE[speedUnit];
  const al = ALT_TAPE[altitudeUnit];

  const summary = [
    t(`inflight.phases.${phase}`),
    gs !== null ? `${t('inflight.groundSpeed')} ${Math.round(convertSpeed(gs, speedUnit))} ${t(`units.${speedUnit}`)}` : null,
    alt !== null ? `${t('inflight.altitude')} ${Math.round(convertAltitude(alt, altitudeUnit))} ${t(`units.${altitudeUnit}`)}` : null,
    showRadioAltitude ? `${t('inflight.radioAltitude')} ${Math.round(agl!)} ${t(`units.${altitudeUnit}`)}` : null,
    vs !== null ? `${t('inflight.verticalSpeed')} ${Math.round(vsValue)} ${t(`units.${verticalSpeedUnit}`)}` : null,
    trk !== null ? `${t('inflight.track')} ${Math.round(trk)}°` : null,
    data.eta ? `${t('inflight.eta')} ${data.eta}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.root} accessible accessibilityRole="summary" accessibilityLabel={summary}>
      <ModeStrip
        cells={[
          { text: 'GS' },
          { text: PHASE_CODE[phase], boxed: phase !== 'unknown' },
          source,
          { text: data.eta ?? '--:--', color: PFD.magenta },
          { text: data.toGo ?? '----', color: PFD.magenta },
        ]}
      />
      <View style={[styles.row, { gap }]}>
        <Tape
          width={tapeW}
          height={attH}
          value={gs === null ? 0 : convertSpeed(gs, speedUnit)}
          step={sp.step}
          labelEvery={sp.labelEvery}
          pxPerUnit={sp.px}
          side="left"
          valid={gs !== null}
          flagLabel="SPD"
          caption={t(`units.${speedUnit}`)}
          min={0}
        />
        <AttitudeIndicator width={attW} height={attH} pitchDeg={attitude.pitchDeg} bankDeg={attitude.bankDeg} valid={gs !== null} flagLabel="ATT" />
        <Tape
          width={tapeW}
          height={attH}
          value={alt === null ? 0 : convertAltitude(alt, altitudeUnit)}
          step={al.step}
          labelEvery={al.labelEvery}
          pxPerUnit={al.px}
          side="right"
          valid={alt !== null}
          flagLabel="ALT"
          caption={t(`units.${altitudeUnit}`)}
        />
        <VerticalSpeed height={attH} value={vsValue} full={verticalSpeedUnit === 'fpm' ? 6000 : 30} valid={vs !== null} label={vsLabel} unit={t(`units.${verticalSpeedUnit}`)} />
      </View>
      {showRadioAltitude ? (
        <View
          accessible
          accessibilityLabel={`${t('inflight.radioAltitude')}, ${Math.round(agl!)} ${t(`units.${altitudeUnit}`)}`}
          style={[styles.radioAltitude, { borderColor: radioAltitudeColor }]}
        >
          <Text style={[styles.radioAltitudeText, { color: radioAltitudeColor }]}>
            RA {Math.round(agl!)} {t(`units.${altitudeUnit}`)}
          </Text>
        </View>
      ) : null}
      <HeadingTape width={width} value={trk ?? 0} valid={trk !== null} caption="TRK" />
      <Text style={styles.note}>{t('inflight.pfdNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  row: { flexDirection: 'row' },
  radioAltitude: { alignSelf: 'center', borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  radioAltitudeText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { color: '#8A93A3', fontSize: 11, textAlign: 'center' },
});
