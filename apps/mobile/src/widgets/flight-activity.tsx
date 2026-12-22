/**
 * Live Activity of the flight being tracked (iOS, expo-widgets): Lock Screen banner and Dynamic
 * Island. Same constraints as the widget: the layout runs in the widget runtime with ready-made
 * strings, no imports or closures at run time.
 *
 * Planar's own look: plain night blue, the time left as the main figure and the route as a warm
 * trail behind the aircraft.
 */
import { Capsule, Circle, HStack, Image, ProgressView, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityLabel,
  activityBackgroundTint,
  background,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  opacity,
  padding,
  progressViewStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type FlightActivityProps = {
  /** "U2 6805". */
  number: string;
  from: string;
  to: string;
  /** Localised flight phase ("Cruise"). */
  phase: string;
  /** Route progress 0–1. */
  progress: number;
  /** Width in points of the whole route line on the Lock Screen (the layout cannot measure it). */
  trackWidth: number;
  /** Arrival estimate (ms), 0 when unknown: the system counts down to it on its own. */
  etaAt: number;
  /** Arrival estimate as local time at the destination ("14:05"), empty when unknown. */
  etaLocal: string;
  /** "until Nice". */
  untilLabel: string;
  /** "Arrival", or "Local time" when the destination keeps another time than the phone. */
  etaLabel: string;
  /** "820 km left". */
  toGo: string;
  /** Terminal and baggage belt at the destination when known, else empty. */
  arrivalInfo: string;
};

const FlightActivity = (props: FlightActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  const white = foregroundStyle('#FFFFFF');
  const soft = foregroundStyle('#FFFFFFB8');
  const warm = foregroundStyle('#FFB166');
  // The system says when the last position is too old to be trusted.
  const trust = environment.isStale ? [opacity(0.55)] : [];
  const progress = Math.max(0, Math.min(1, props.progress));
  const known = props.etaAt > 0;
  const night = '#0E1A33';
  const orange = '#FF9A3C';
  const trail = {
    type: 'linearGradient' as const,
    colors: ['#FFC53D', orange, '#FF5F6D'],
    startPoint: { x: 0, y: 0.5 },
    endPoint: { x: 1, y: 0.5 },
  };
  const spoken = [props.number, props.from + ' – ' + props.to, props.phase, props.etaLocal ? props.etaLabel + ' ' + props.etaLocal : '', props.toGo]
    .filter((s) => s)
    .join(', ');

  const line = (width: number) => (
    <HStack spacing={5}>
      <Capsule modifiers={[foregroundStyle(trail), frame({ width: Math.max(5, width * progress), height: 5 })]} />
      <Image systemName="airplane" modifiers={[font({ size: 16, weight: 'bold' }), white]} />
      <Capsule modifiers={[foregroundStyle('#FFFFFF40'), frame({ minWidth: 0, maxWidth: 1000 }), frame({ height: 3 })]} />
      <Circle modifiers={[white, frame({ width: 8, height: 8 })]} />
    </HStack>
  );
  const left = (size: number) =>
    known ? (
      <Text
        date={new Date(props.etaAt)}
        dateStyle="relative"
        modifiers={[font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), white, lineLimit(1), minimumScaleFactor(0.6), ...trust]}
      />
    ) : (
      <Text modifiers={[font({ size: size * 0.75, weight: 'bold', design: 'rounded' }), white, lineLimit(1), minimumScaleFactor(0.6)]}>{props.phase}</Text>
    );
  const ring = (
    <ZStack>
      <ProgressView value={progress} modifiers={[progressViewStyle('circular'), tint(orange), frame({ width: 23, height: 23 })]} />
      <Image systemName="airplane" modifiers={[font({ size: 9, weight: 'bold' }), white]} />
    </ZStack>
  );

  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={10}
        modifiers={[
          padding({ horizontal: 18, vertical: 14 }),
          activityBackgroundTint(night),
          accessibilityElement('ignore'),
          accessibilityLabel(spoken),
        ]}
      >
        <HStack alignment="firstTextBaseline" spacing={12}>
          <VStack alignment="leading" spacing={0}>
            {left(32)}
            <Text modifiers={[font({ textStyle: 'subheadline', weight: 'medium' }), soft, lineLimit(1)]}>{known ? props.untilLabel : props.number}</Text>
          </VStack>
          <Spacer />
          {props.etaLocal ? (
            // The countdown takes all the width it is offered: the arrival is laid out first.
            <VStack alignment="trailing" spacing={0} modifiers={[layoutPriority(1)]}>
              <Text modifiers={[font({ size: 24, weight: 'semibold', design: 'rounded' }), monospacedDigit(), warm, lineLimit(1), ...trust]}>
                {props.etaLocal}
              </Text>
              <Text modifiers={[font({ textStyle: 'subheadline', weight: 'medium' }), soft, lineLimit(1)]}>{props.etaLabel}</Text>
            </VStack>
          ) : null}
        </HStack>
        <HStack spacing={10}>
          <Text modifiers={[font({ size: 17, weight: 'bold', design: 'rounded' }), white]}>{props.from}</Text>
          {line(props.trackWidth)}
          <Text modifiers={[font({ size: 17, weight: 'bold', design: 'rounded' }), white]}>{props.to}</Text>
        </HStack>
        <HStack spacing={8}>
          <Text modifiers={[font({ textStyle: 'footnote', weight: 'medium' }), soft, lineLimit(1)]}>
            {known ? props.number + ' · ' + props.phase : ''}
          </Text>
          <Spacer />
          <Text modifiers={[font({ textStyle: 'footnote', weight: 'medium' }), monospacedDigit(), soft, lineLimit(1)]}>{props.arrivalInfo || props.toGo}</Text>
        </HStack>
      </VStack>
    ),
    // Apple Watch and CarPlay.
    bannerSmall: (
      <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 10 }), background(night)]}>
        <HStack spacing={6}>
          <Text modifiers={[font({ size: 15, weight: 'bold', design: 'rounded' }), white]}>{props.from + ' – ' + props.to}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 15, weight: 'semibold', design: 'rounded' }), warm]}>{props.etaLocal}</Text>
        </HStack>
        {left(20)}
        <ProgressView value={progress} modifiers={[tint(orange)]} />
      </VStack>
    ),
    compactLeading: (
      <HStack spacing={5} modifiers={[padding({ leading: 2 })]}>
        {ring}
        <Text modifiers={[font({ size: 14, weight: 'bold', design: 'rounded' }), white, lineLimit(1)]}>{props.to}</Text>
      </HStack>
    ),
    compactTrailing: (
      <Text modifiers={[font({ size: 14, weight: 'semibold', design: 'rounded' }), monospacedDigit(), warm, lineLimit(1), ...trust]}>
        {props.etaLocal || '–:–'}
      </Text>
    ),
    minimal: ring,
    expandedLeading: (
      <VStack alignment="leading" spacing={0} modifiers={[padding({ leading: 6 })]}>
        <Text modifiers={[font({ size: 24, weight: 'bold', design: 'rounded' }), white]}>{props.from}</Text>
        <Text modifiers={[font({ textStyle: 'caption', weight: 'medium' }), soft, lineLimit(1)]}>{props.number}</Text>
      </VStack>
    ),
    expandedTrailing: (
      <VStack alignment="trailing" spacing={0} modifiers={[padding({ trailing: 6 })]}>
        <Text modifiers={[font({ size: 24, weight: 'bold', design: 'rounded' }), white]}>{props.to}</Text>
        <Text modifiers={[font({ textStyle: 'caption', weight: 'medium' }), monospacedDigit(), warm, lineLimit(1), ...trust]}>{props.etaLocal}</Text>
      </VStack>
    ),
    expandedBottom: (
      <VStack spacing={8} modifiers={[padding({ horizontal: 6, top: 6 })]}>
        {line(props.trackWidth + 90)}
        <HStack alignment="firstTextBaseline" spacing={6}>
          {left(22)}
          <Text modifiers={[font({ textStyle: 'footnote', weight: 'medium' }), soft, lineLimit(1)]}>{known ? props.untilLabel : ''}</Text>
          <Spacer />
          <Text modifiers={[font({ textStyle: 'footnote', weight: 'medium' }), monospacedDigit(), soft, lineLimit(1)]}>{props.arrivalInfo || props.toGo}</Text>
        </HStack>
      </VStack>
    ),
  };
};

export default createLiveActivity<FlightActivityProps>('FlightActivity', FlightActivity);
