/**
 * Live Activity of the flight being tracked (iOS, expo-widgets): Lock Screen banner and Dynamic
 * Island. Same constraints as the widget: the layout runs in the widget runtime with ready-made
 * strings, no imports or closures at run time.
 */
import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type FlightActivityProps = {
  number: string;
  from: string;
  to: string;
  /** Localised flight phase ("Cruise"). */
  phase: string;
  /** Route progress 0–1. */
  progress: number;
  /** Arrival estimate (ms), 0 when unknown. */
  etaAt: number;
  /** "4 210 km" left. */
  toGo: string;
  etaLabel: string;
  toGoLabel: string;
};

const FlightActivity = (props: FlightActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const dim = environment.isStale ? [foregroundStyle({ type: 'hierarchical', style: 'tertiary' })] : [];
  const eta =
    props.etaAt > 0 ? (
      <Text date={new Date(props.etaAt)} dateStyle="time" modifiers={[monospacedDigit(), ...dim]} />
    ) : (
      <Text modifiers={dim}>—</Text>
    );
  const route = (
    <HStack spacing={8}>
      <Text modifiers={[font({ size: 22, weight: 'bold', design: 'rounded' })]}>{props.from}</Text>
      <ProgressView value={Math.max(0, Math.min(1, props.progress))} />
      <Text modifiers={[font({ size: 22, weight: 'bold', design: 'rounded' })]}>{props.to}</Text>
    </HStack>
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 16 })]}>
        <HStack spacing={6}>
          <Image systemName="airplane" />
          <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' })]}>{props.number}</Text>
          <Spacer />
          <Text modifiers={[font({ textStyle: 'subheadline' }), secondary]}>{props.phase}</Text>
        </HStack>
        {route}
        <HStack spacing={6}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.etaLabel}</Text>
          {eta}
          <Spacer />
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.toGoLabel}</Text>
          <Text modifiers={[monospacedDigit(), ...dim]}>{props.toGo}</Text>
        </HStack>
      </VStack>
    ),
    compactLeading: (
      <HStack spacing={4}>
        <Image systemName="airplane" />
        <Text modifiers={[lineLimit(1)]}>{props.to}</Text>
      </HStack>
    ),
    compactTrailing: eta,
    minimal: <Image systemName="airplane" />,
    expandedLeading: (
      <VStack alignment="leading" spacing={0}>
        <Text modifiers={[font({ size: 22, weight: 'bold', design: 'rounded' })]}>{props.from}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.number}</Text>
      </VStack>
    ),
    expandedTrailing: (
      <VStack alignment="trailing" spacing={0}>
        <Text modifiers={[font({ size: 22, weight: 'bold', design: 'rounded' })]}>{props.to}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.phase}</Text>
      </VStack>
    ),
    expandedBottom: (
      <VStack spacing={6} modifiers={[padding({ horizontal: 8 })]}>
        <ProgressView value={Math.max(0, Math.min(1, props.progress))} />
        <HStack spacing={6}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.etaLabel}</Text>
          {eta}
          <Spacer />
          <Text modifiers={[monospacedDigit()]}>{props.toGo}</Text>
        </HStack>
      </VStack>
    ),
  };
};

export default createLiveActivity<FlightActivityProps>('FlightActivity', FlightActivity);
