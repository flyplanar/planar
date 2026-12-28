/**
 * Home and Lock Screen widget "Next flight" (iOS, expo-widgets). The layout function runs in the
 * widget's own JS runtime: no imports at run time (the @expo/ui names below are globals there),
 * no hooks, nothing from outside the function. Everything shown arrives as ready-made strings.
 *
 * Same look as the Live Activity: night blue, rounded figures, and the aircraft waiting at the
 * start of the route line it will follow in flight.
 */
import { Capsule, Circle, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityLabel,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  resizable,
  shapes,
  widgetAccentedRenderingMode,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_NEXT_FLIGHT, type NextFlightProps } from './next-flight.types';

const NextFlight = (props: NextFlightProps, environment: WidgetEnvironment) => {
  'widget';
  const family = environment.widgetFamily ?? 'systemSmall';
  const dark = environment.colorScheme === 'dark';
  // Tinted and clear Home Screens keep only the opacity of what is drawn.
  const tinted = environment.widgetRenderingMode === 'accented';
  const link = props.id ? 'planar://flight/' + props.id : 'planar://';
  const backdrop = containerBackground(
    {
      type: 'linearGradient',
      colors: dark ? ['#1B2F57', '#0B1326'] : ['#FFFFFF', '#E3EDFD'],
      startPoint: { x: 0.5, y: 0 },
      endPoint: { x: 0.5, y: 1 },
    },
    'widget',
  );
  const primary = foregroundStyle({ type: 'hierarchical', style: 'primary' });
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const line = foregroundStyle({ type: 'hierarchical', style: 'tertiary' });
  const orange = foregroundStyle(dark ? '#FF9A3C' : '#E8701A');
  const alert = foregroundStyle(dark ? '#FFB547' : '#9A4A00');

  if (!props.id) {
    if (family === 'accessoryInline') return <Text modifiers={[backdrop, widgetURL(link)]}>{props.emptyTitle}</Text>;
    if (family === 'accessoryCircular') {
      return (
        <ZStack modifiers={[backdrop, widgetURL(link), accessibilityElement('ignore'), accessibilityLabel(props.emptyTitle)]}>
          <Circle modifiers={[foregroundStyle('#FFFFFF26')]} />
          <Image systemName="airplane.departure" modifiers={[font({ size: 22, weight: 'semibold' })]} />
        </ZStack>
      );
    }
    return (
      <VStack alignment="leading" spacing={4} modifiers={[backdrop, widgetURL(link)]}>
        <Image systemName="airplane.departure" modifiers={[font({ textStyle: 'title3' }), orange]} />
        <Spacer />
        <Text modifiers={[font({ textStyle: 'headline', design: 'rounded' })]}>{props.emptyTitle}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{props.emptyHint}</Text>
      </VStack>
    );
  }

  if (family === 'accessoryInline') {
    return (
      <Text modifiers={[backdrop, widgetURL(link)]}>
        {'✈︎ ' + props.from + '→' + props.to + ' · ' + (props.status || (props.soon && props.time ? [props.time, props.gate].filter((s) => s).join(' · ') : props.when))}
      </Text>
    );
  }

  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[backdrop, widgetURL(link), frame({ maxWidth: 1000, alignment: 'leading' })]}>
        <HStack spacing={5}>
          <Text modifiers={[font({ size: 17, weight: 'bold', design: 'rounded' }), lineLimit(1)]}>{props.from}</Text>
          <Image systemName="airplane" modifiers={[font({ size: 12, weight: 'bold' })]} />
          <Text modifiers={[font({ size: 17, weight: 'bold', design: 'rounded' }), lineLimit(1)]}>{props.to}</Text>
        </HStack>
        {props.soon ? (
          <Text date={new Date(props.departsAt)} dateStyle="relative" modifiers={[font({ size: 14, weight: 'semibold', design: 'rounded' }), monospacedDigit(), lineLimit(1)]} />
        ) : (
          <Text modifiers={[font({ size: 14, weight: 'semibold', design: 'rounded' }), lineLimit(1)]}>{[props.when, props.time].filter((s) => s).join(' · ')}</Text>
        )}
        <Text modifiers={[font({ size: 13, weight: 'medium' }), monospacedDigit(), secondary, lineLimit(1), minimumScaleFactor(0.8)]}>
          {(props.status
            ? [props.status, props.soon ? props.time : '']
            : props.gate || props.seat
              ? [props.soon ? props.time : '', props.gate, props.seat]
              : [props.number, props.soon ? props.time : '']
          )
            .filter((s) => s)
            .join(' · ')}
        </Text>
      </VStack>
    );
  }

  if (family === 'accessoryCircular') {
    // The gate once known, else the destination; the time below, or the day while the flight is far.
    return (
      <ZStack
        modifiers={[
          backdrop,
          widgetURL(link),
          accessibilityElement('ignore'),
          accessibilityLabel([props.from + ' – ' + props.to, props.status, props.when, props.time, props.gate].filter((s) => s).join(', ')),
        ]}
      >
        <Circle modifiers={[foregroundStyle('#FFFFFF26')]} />
        <VStack spacing={0} modifiers={[frame({ width: 48 })]}>
          <Image systemName={props.gateCode ? 'figure.walk' : 'airplane'} modifiers={[font({ size: 11, weight: 'bold' })]} />
          <Text modifiers={[font({ size: 17, weight: 'bold', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.6)]}>{props.gateCode || props.to}</Text>
          <Text modifiers={[font({ size: 11, weight: 'semibold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.6)]}>
            {(props.soon && props.time) || props.when}
          </Text>
        </VStack>
      </ZStack>
    );
  }

  const spoken = accessibilityLabel(
    [props.number, props.airline, props.fromCity + ' – ' + props.toCity, props.when, props.date, props.time, props.gate, props.status]
      .filter((s) => s)
      .join(', '),
  );

  // The same white chip as in the app keeps dark logos readable on night blue.
  const mark = (size: number) => {
    const chip = shapes.roundedRectangle({ cornerRadius: size * 0.24 });
    if (props.logo) {
      return (
        <ZStack modifiers={[frame({ width: size, height: size }), background('#FFFFFF', chip)]}>
          <Image
            uiImage={props.logo}
            modifiers={[resizable(), widgetAccentedRenderingMode('fullColor'), frame({ width: size * 0.8, height: size * 0.8 })]}
          />
        </ZStack>
      );
    }
    return (
      <ZStack modifiers={[frame({ width: size, height: size }), background(tinted ? '#FFFFFF33' : props.airlineColor || '#475569', chip)]}>
        {props.airlineCode ? (
          <Text modifiers={[font({ size: size * 0.4, weight: 'bold', design: 'rounded' }), foregroundStyle('#FFFFFF'), lineLimit(1)]}>
            {props.airlineCode}
          </Text>
        ) : (
          <Image systemName="airplane" modifiers={[font({ size: size * 0.48, weight: 'semibold' }), foregroundStyle('#FFFFFF')]} />
        )}
      </ZStack>
    );
  };

  const heading = (size: number, below: string) => (
    <HStack spacing={8}>
      {mark(size)}
      <VStack alignment="leading" spacing={0}>
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold', design: 'rounded' }), monospacedDigit(), primary, lineLimit(1)]}>
          {props.number || props.airline || 'Planar'}
        </Text>
        {props.number && below ? (
          <Text modifiers={[font({ textStyle: 'caption2', weight: 'medium' }), secondary, lineLimit(1)]}>{below}</Text>
        ) : null}
      </VStack>
    </HStack>
  );

  const route = (size: number) => (
    <HStack spacing={size * 0.25}>
      <Text modifiers={[font({ size, weight: 'bold', design: 'rounded' }), primary, lineLimit(1), layoutPriority(1)]}>{props.from}</Text>
      <Image systemName="airplane" modifiers={[font({ size: size * 0.72, weight: 'bold' }), orange]} />
      <Capsule modifiers={[line, frame({ minWidth: 0, maxWidth: 1000 }), frame({ height: 2 })]} />
      {family === 'systemMedium' ? <Circle modifiers={[line, frame({ width: 6, height: 6 })]} /> : null}
      <Text modifiers={[font({ size, weight: 'bold', design: 'rounded' }), primary, lineLimit(1), layoutPriority(1)]}>{props.to}</Text>
    </HStack>
  );

  const figureStyle = (size: number) => [
    font({ size, weight: 'bold', design: 'rounded' }),
    monospacedDigit(),
    primary,
    lineLimit(1),
    minimumScaleFactor(0.6),
  ];
  const figure = (size: number) =>
    props.soon ? (
      <Text date={new Date(props.departsAt)} dateStyle="relative" modifiers={figureStyle(size)} />
    ) : (
      <Text modifiers={figureStyle(size)}>{props.when}</Text>
    );
  const footnote = font({ textStyle: 'caption', weight: 'medium' });

  if (family === 'systemMedium') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[backdrop, widgetURL(link), accessibilityElement('ignore'), spoken]}>
        {heading(34, props.airline)}
        <Spacer />
        {route(26)}
        <HStack>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{props.fromCity}</Text>
          <Spacer />
          <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{props.toCity}</Text>
        </HStack>
        <Spacer />
        <HStack alignment="firstTextBaseline" spacing={8}>
          {figure(20)}
          <Spacer />
          {props.status ? <Text modifiers={[footnote, alert, lineLimit(1), layoutPriority(1)]}>{props.status}</Text> : null}
          <Text modifiers={[footnote, monospacedDigit(), secondary, lineLimit(1), layoutPriority(1)]}>
            {[props.gate ? '' : props.date, props.time, props.gate].filter((s) => s).join(' · ')}
          </Text>
        </HStack>
      </VStack>
    );
  }

  // systemSmall: once known, the gate matters more than the airline's name (its logo stays).
  const detail = props.soon || props.status ? [props.time || props.date] : [props.date, props.time];
  return (
    <VStack alignment="leading" spacing={0} modifiers={[backdrop, widgetURL(link), accessibilityElement('ignore'), spoken]}>
      {heading(32, props.gate || props.airline)}
      <Spacer />
      {route(18)}
      <Spacer />
      {figure(22)}
      <HStack spacing={5}>
        <Text modifiers={[footnote, monospacedDigit(), secondary, lineLimit(1), minimumScaleFactor(0.8)]}>{detail.filter((s) => s).join(' · ')}</Text>
        {props.status ? <Text modifiers={[footnote, alert, lineLimit(1), minimumScaleFactor(0.8)]}>{props.status}</Text> : null}
      </HStack>
    </VStack>
  );
};

export default createWidget<NextFlightProps>('NextFlight', NextFlight, EMPTY_NEXT_FLIGHT);
