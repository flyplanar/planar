/**
 * Home and Lock Screen widget "Next flight" (iOS, expo-widgets). The layout function runs in the
 * widget's own JS runtime: no imports at run time (the @expo/ui names below are globals there),
 * no hooks, nothing from outside the function. Everything shown arrives as ready-made strings.
 */
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, lineLimit, minimumScaleFactor, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type NextFlightProps = {
  /** Empty when there is no upcoming flight. */
  id: string;
  number: string;
  from: string;
  to: string;
  fromCity: string;
  toCity: string;
  /** "Today", "Tomorrow", "In 3 days", or the date. */
  when: string;
  /** Scheduled/expected local departure time from the status provider, or ''. */
  time: string;
  /** Departure instant (ms) when known, for a live countdown; 0 otherwise. */
  departsAt: number;
  gate: string;
  status: string;
  /** Provider attribution ("AeroDataBox") when time, gate or status come from it; '' otherwise. */
  source: string;
  emptyTitle: string;
  emptyHint: string;
};

export const EMPTY_NEXT_FLIGHT: NextFlightProps = {
  id: '',
  number: '',
  from: '',
  to: '',
  fromCity: '',
  toCity: '',
  when: '',
  time: '',
  departsAt: 0,
  gate: '',
  status: '',
  source: '',
  emptyTitle: 'No upcoming flight',
  emptyHint: 'Add one in Planar',
};

const NextFlight = (props: NextFlightProps, environment: WidgetEnvironment) => {
  'widget';
  const family = environment.widgetFamily ?? 'systemSmall';
  // The entry's own date (WidgetKit may render ahead of time), not the render time.
  const at = environment.date ? new Date(environment.date).getTime() : Date.now();
  const upcoming = props.departsAt > at;
  const link = props.id ? 'planar://flight/' + props.id : 'planar://';
  const background = containerBackground({ type: 'material', material: 'regular' }, 'widget');
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const countdown =
    upcoming ? (
      <Text date={new Date(props.departsAt)} dateStyle="relative" modifiers={[font({ textStyle: 'caption' }), secondary]} />
    ) : (
      <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.when}</Text>
    );
  const extra = [props.time, props.gate, props.status].filter((s) => s).join(' · ');

  if (!props.id) {
    if (family === 'accessoryInline') return <Text modifiers={[background, widgetURL(link)]}>{props.emptyTitle}</Text>;
    return (
      <VStack alignment="leading" spacing={4} modifiers={[background, widgetURL(link)]}>
        <Image systemName="airplane.departure" modifiers={[font({ textStyle: 'title3' }), secondary]} />
        <Spacer />
        <Text modifiers={[font({ textStyle: 'headline' })]}>{props.emptyTitle}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.emptyHint}</Text>
      </VStack>
    );
  }

  if (family === 'accessoryInline') {
    return (
      <Text modifiers={[background, widgetURL(link)]}>{'✈︎ ' + props.from + '→' + props.to + ' · ' + props.when}</Text>
    );
  }

  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[background, widgetURL(link)]}>
        <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1)]}>{props.from + ' → ' + props.to}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1)]}>{[props.number, props.when].filter((s) => s).join(' · ')}</Text>
        {props.fromCity ? <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1)]}>{props.fromCity}</Text> : null}
      </VStack>
    );
  }

  if (family === 'systemMedium') {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[background, widgetURL(link)]}>
        <HStack spacing={6}>
          <Image systemName="airplane.departure" modifiers={[secondary]} />
          <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' })]}>{props.number}</Text>
          <Spacer />
          <Text modifiers={[font({ textStyle: 'subheadline' }), secondary]}>{props.when}</Text>
        </HStack>
        <HStack spacing={8}>
          <VStack alignment="leading" spacing={0}>
            <Text modifiers={[font({ size: 34, weight: 'bold', design: 'rounded' })]}>{props.from}</Text>
            <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{props.fromCity}</Text>
          </VStack>
          <Spacer />
          <Image systemName="airplane" modifiers={[font({ textStyle: 'title2' }), secondary]} />
          <Spacer />
          <VStack alignment="trailing" spacing={0}>
            <Text modifiers={[font({ size: 34, weight: 'bold', design: 'rounded' })]}>{props.to}</Text>
            <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{props.toCity}</Text>
          </VStack>
        </HStack>
        <HStack spacing={6}>
          <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1)]}>{extra}</Text>
          <Spacer />
          {upcoming ? countdown : null}
          {props.source ? <Text modifiers={[font({ textStyle: 'caption2' }), secondary]}>{props.source}</Text> : null}
        </HStack>
      </VStack>
    );
  }

  // systemSmall
  return (
    <VStack alignment="leading" spacing={4} modifiers={[background, widgetURL(link)]}>
      <HStack spacing={4}>
        <Image systemName="airplane.departure" modifiers={[secondary]} />
        <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), lineLimit(1)]}>{props.number}</Text>
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 26, weight: 'bold', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.6)]}>{props.from + '→' + props.to}</Text>
      <Text modifiers={[font({ textStyle: 'subheadline', weight: 'medium' }), lineLimit(1)]}>{props.time || props.when}</Text>
      {props.gate ? <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{props.gate}</Text> : null}
      {upcoming || props.time ? countdown : null}
      {props.source ? <Text modifiers={[font({ textStyle: 'caption2' }), secondary]}>{props.source}</Text> : null}
    </VStack>
  );
};

export default createWidget<NextFlightProps>('NextFlight', NextFlight, EMPTY_NEXT_FLIGHT);
