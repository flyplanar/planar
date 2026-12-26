// iOS: grouped settings built from SwiftUI views (@expo/ui). Other platforms: settings-list.tsx.
import {
  Button,
  Form,
  HStack,
  Host,
  Image,
  Label,
  LabeledContent,
  Picker,
  ProgressView,
  Section,
  SecureField,
  Spacer,
  SwipeActions,
  Text,
  TextField,
  Toggle,
  useNativeState,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityElement,
  accessibilityHidden,
  accessibilityLabel,
  accessibilityValue,
  autocorrectionDisabled,
  background,
  disabled as disabledModifier,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  keyboardType,
  labelsHidden,
  listRowBackground,
  pickerStyle,
  scrollContentBackground,
  shapes,
  tag,
  textContentType,
  textInputAutocapitalization,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useTheme } from '@/theme/use-theme';
import type {
  SettingsButtonRowProps,
  SettingsChoiceRowProps,
  SettingsDeletableRowProps,
  SettingsIcon,
  SettingsInfoRowProps,
  SettingsIntroProps,
  SettingsLinkRowProps,
  SettingsListProps,
  SettingsMessageRowProps,
  SettingsNavRowProps,
  SettingsProgressRowProps,
  SettingsSectionProps,
  SettingsSegmentedRowProps,
  SettingsTextFieldRowProps,
  SettingsToggleRowProps,
  SettingsValueRowProps,
} from './settings-list.types';

export * from './settings-list.types';

const TextFocus = requireOptionalNativeModule<{ release(): Promise<void> }>('TextFocus');

const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });

/** Row background from the app theme, so these lists match the other screens. */
function useRow() {
  const { colors } = useTheme();
  return listRowBackground(colors.surface);
}

function IconTile({ icon }: { icon: SettingsIcon }) {
  return (
    <Image
      systemName={icon.name}
      size={16}
      color="white"
      modifiers={[
        frame({ width: 29, height: 29 }),
        background(icon.color, shapes.roundedRectangle({ cornerRadius: 7, roundedCornerStyle: 'continuous' })),
        accessibilityHidden(true),
      ]}
    />
  );
}

function TrailingSymbol({ name }: { name: 'chevron.right' | 'arrow.up.right' }) {
  const { colors } = useTheme();
  return (
    <Image systemName={name} modifiers={[font({ textStyle: 'footnote', weight: 'semibold' }), foregroundStyle(colors.textMuted), accessibilityHidden(true)]} />
  );
}

/** Row titles keep the label colour inside buttons, as in the iOS Settings app (buttons would tint them). */
function useLabelStyle() {
  const { colors } = useTheme();
  return foregroundStyle(colors.text);
}

export function SettingsList({ children }: SettingsListProps) {
  const { colors } = useTheme();
  return (
    <Host style={{ flex: 1 }}>
      <Form modifiers={[scrollContentBackground('hidden'), background(colors.background)]}>{children}</Form>
    </Host>
  );
}

export function SettingsSection({ title, footer, children }: SettingsSectionProps) {
  return (
    <Section title={title} footer={footer ? <Text>{footer}</Text> : undefined}>
      {children}
    </Section>
  );
}

/** Explanatory text above the first section, aligned with the section headers. */
export function SettingsIntro({ text }: SettingsIntroProps) {
  return (
    <Section>
      <Text modifiers={[font({ textStyle: 'subheadline' }), secondary, listRowBackground('clear')]}>{text}</Text>
    </Section>
  );
}

export function SettingsNavRow({ title, icon, value, onPress }: SettingsNavRowProps) {
  const { colors } = useTheme();
  const row = useRow();
  const label = useLabelStyle();
  return (
    <Button
      onPress={onPress}
      modifiers={[row, accessibilityLabel(title), ...(value ? [accessibilityValue(value)] : [])]}
    >
      <HStack spacing={12}>
        {icon ? <IconTile icon={icon} /> : null}
        <Text modifiers={[label]}>{title}</Text>
        <Spacer />
        {value ? <Text modifiers={[foregroundStyle(colors.textMuted)]}>{value}</Text> : null}
        <TrailingSymbol name="chevron.right" />
      </HStack>
    </Button>
  );
}

export function SettingsLinkRow({ title, lines, accessibilityLabel: label, disabled, onPress }: SettingsLinkRowProps) {
  const row = useRow();
  const titleStyle = useLabelStyle();
  return (
    <Button
      onPress={onPress}
      modifiers={[
        row,
        disabledModifier(!!disabled),
        accessibilityAddTraits(['isLink']),
        ...(label ? [accessibilityLabel(label)] : []),
      ]}
    >
      <HStack spacing={12}>
        <VStack alignment="leading" spacing={3}>
          <Text modifiers={[titleStyle]}>{title}</Text>
          {lines?.map((line, i) => (
            <Text key={i} modifiers={[font({ textStyle: 'footnote' }), secondary]}>
              {line}
            </Text>
          ))}
        </VStack>
        <Spacer />
        <TrailingSymbol name="arrow.up.right" />
      </HStack>
    </Button>
  );
}

export function SettingsValueRow({ label, value }: SettingsValueRowProps) {
  const row = useRow();
  return (
    <LabeledContent label={label} modifiers={[row]}>
      <Text>{value}</Text>
    </LabeledContent>
  );
}

export function SettingsToggleRow({ label, value, onChange }: SettingsToggleRowProps) {
  const row = useRow();
  return <Toggle label={label} isOn={value} onIsOnChange={onChange} modifiers={[row]} />;
}

export function SettingsSegmentedRow<T extends string>({ label, options, value, onChange }: SettingsSegmentedRowProps<T>) {
  const row = useRow();
  return (
    <LabeledContent label={label} modifiers={[row]}>
      <Picker<T> label={label} selection={value} onSelectionChange={onChange} modifiers={[pickerStyle('segmented'), labelsHidden(), fixedSize()]}>
        {options.map((o) => (
          <Text key={o.value} modifiers={[tag(o.value)]}>
            {o.label}
          </Text>
        ))}
      </Picker>
    </LabeledContent>
  );
}

export function SettingsChoiceRow<T extends string>({ label, options, value, onChange, disabled }: SettingsChoiceRowProps<T>) {
  const row = useRow();
  return (
    <Picker<T>
      label={label}
      selection={value}
      onSelectionChange={onChange}
      modifiers={[pickerStyle('menu'), row, disabledModifier(!!disabled)]}
    >
      {options.map((o) => (
        <Text key={o.value} modifiers={[tag(o.value)]}>
          {o.label}
        </Text>
      ))}
    </Picker>
  );
}

export function SettingsTextFieldRow({ label, value, onChange, placeholder, secure, keyboard }: SettingsTextFieldRowProps) {
  const row = useRow();
  const text = useNativeState(value);
  // Values set from code (reset, async load) are pushed to the native field.
  useEffect(() => {
    if (text.get() !== value) text.set(value);
  }, [text, value]);
  // iOS aborts when a field is removed while it still has the focus, and the blur of @expo/ui comes too late when
  // the main thread is busy. Asked for here, the release is queued before React removes the views.
  const focused = useRef(false);
  const onFocusChange = (value: boolean) => {
    focused.current = value;
  };
  useLayoutEffect(
    () => () => {
      if (focused.current) void TextFocus?.release().catch(() => undefined);
    },
    [],
  );
  const modifiers = [
    row,
    accessibilityLabel(label),
    textInputAutocapitalization(keyboard === 'name' ? 'words' : 'never'),
    autocorrectionDisabled(true),
    ...(keyboard === 'url' ? [keyboardType('url'), textContentType('URL')] : []),
  ];
  return secure ? (
    <SecureField text={text} placeholder={placeholder} onTextChange={onChange} onFocusChange={onFocusChange} modifiers={modifiers} />
  ) : (
    <TextField text={text} placeholder={placeholder} onTextChange={onChange} onFocusChange={onFocusChange} modifiers={modifiers} />
  );
}

export function SettingsButtonRow({ label, onPress, destructive, disabled, busyLabel }: SettingsButtonRowProps) {
  const row = useRow();
  const { colors } = useTheme();
  if (busyLabel) {
    return (
      <HStack spacing={8} modifiers={[row, accessibilityElement('combine')]}>
        <ProgressView />
        <Text modifiers={[secondary]}>{busyLabel}</Text>
      </HStack>
    );
  }
  return (
    <Button
      label={label}
      onPress={onPress}
      role={destructive ? 'destructive' : undefined}
      modifiers={[row, ...(destructive ? [] : [tint(colors.accent)]), disabledModifier(!!disabled)]}
    />
  );
}

export function SettingsMessageRow({ text, tone }: SettingsMessageRowProps) {
  const row = useRow();
  const { colors } = useTheme();
  return (
    <Label
      title={text}
      systemImage={tone === 'success' ? 'checkmark.circle.fill' : 'exclamationmark.triangle.fill'}
      modifiers={[row, font({ textStyle: 'subheadline' }), foregroundStyle(tone === 'success' ? colors.success : colors.warning)]}
    />
  );
}

export function SettingsProgressRow({ label }: SettingsProgressRowProps) {
  const row = useRow();
  return (
    <HStack spacing={8} modifiers={[row, accessibilityElement('combine')]}>
      {label ? null : <Spacer />}
      <ProgressView />
      {label ? <Text modifiers={[secondary]}>{label}</Text> : null}
      <Spacer />
    </HStack>
  );
}

export function SettingsDeletableRow({ title, subtitle, value, deleteLabel, onDelete }: SettingsDeletableRowProps) {
  const row = useRow();
  const { colors } = useTheme();
  return (
    <SwipeActions>
      <LabeledContent
        modifiers={[row]}
        label={
          <VStack alignment="leading" spacing={2}>
            <Text>{title}</Text>
            {subtitle ? <Text modifiers={[font({ textStyle: 'footnote' }), secondary]}>{subtitle}</Text> : null}
          </VStack>
        }
      >
        <Text>{value ?? ''}</Text>
      </LabeledContent>
      <SwipeActions.Actions edge="trailing" allowsFullSwipe={false}>
        <Button label={deleteLabel} systemImage="trash" onPress={onDelete} modifiers={[tint(colors.danger)]} />
      </SwipeActions.Actions>
    </SwipeActions>
  );
}

export function SettingsInfoRow({ icon, title, body }: SettingsInfoRowProps) {
  const row = useRow();
  return (
    <HStack alignment="top" spacing={12} modifiers={[row, accessibilityElement('combine')]}>
      <IconTile icon={icon} />
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[font({ textStyle: 'headline' })]}>{title}</Text>
        <Text modifiers={[font({ textStyle: 'subheadline' }), secondary]}>{body}</Text>
      </VStack>
      <Spacer minLength={0} />
    </HStack>
  );
}
