/**
 * Android home-screen snapshot for the next flight.
 * The AeroDataBox attribution shares the time's line: the fixed-height widget clips its last
 * lines first, and provider data must never be shown without it. The time is a short clock (or
 * date), so it leaves room for the source on that line; gate and status may be clipped instead.
 */
import { Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, padding, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import { EMPTY_NEXT_FLIGHT, type NextFlightProps } from './next-flight.types';

const NextFlight = (props: NextFlightProps) => {
  'widget';
  return (
    <Column modifiers={[fillMaxSize(), background('#0B1220'), cornerRadius(18), paddingAll(16)]}>
      {props.id ? (
        <Column>
          <Text color="#B7C5DB" style={{ typography: 'labelLarge' }} maxLines={1} overflow="ellipsis">
            {props.number || 'Planar'}
          </Text>
          <Spacer />
          <Text color="#F3F6FC" style={{ typography: 'headlineMedium' }} maxLines={1} overflow="ellipsis">
            {props.from + ' → ' + props.to}
          </Text>
          <Row verticalAlignment="center">
            <Text color="#D3DCEC" style={{ typography: 'titleSmall' }} maxLines={1} overflow="ellipsis">
              {props.time || props.when}
            </Text>
            {props.source ? (
              <Text color="#8798B3" style={{ typography: 'labelSmall' }} maxLines={1} modifiers={[padding(8, 0, 0, 0)]}>
                {props.source}
              </Text>
            ) : null}
          </Row>
          {props.gate ? <Text color="#B7C5DB" style={{ typography: 'bodySmall' }}>{props.gate}</Text> : null}
          {props.status ? <Text color="#F3C879" style={{ typography: 'bodySmall' }}>{props.status}</Text> : null}
        </Column>
      ) : (
        <Column>
          <Text color="#F3F6FC" style={{ typography: 'titleMedium' }} maxLines={2} overflow="ellipsis">
            {props.emptyTitle}
          </Text>
          <Text color="#B7C5DB" style={{ typography: 'bodySmall' }} maxLines={2} overflow="ellipsis">
            {props.emptyHint}
          </Text>
        </Column>
      )}
    </Column>
  );
};

export default createWidget<NextFlightProps>('NextFlight', NextFlight, EMPTY_NEXT_FLIGHT);
