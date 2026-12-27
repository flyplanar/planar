import type { SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';

/** Icon drawn on a coloured rounded square, as in the system Settings app. */
export interface SettingsIcon {
  name: SFSymbol;
  /** Text glyph used where SF Symbols are not available. */
  fallback: string;
  color: string;
}

/** Fixed tile colours (they read on both light and dark rows, like the system ones). */
export const SETTINGS_TILE = {
  blue: '#0A84FF',
  green: '#30B158',
  orange: '#F59300',
  gray: '#8E8E93',
  teal: '#2FA8C2',
  pink: '#E0457B',
  red: '#F0443A',
} as const;

export const SETTINGS_ICONS = {
  display: { name: 'textformat.size', fallback: 'A', color: SETTINGS_TILE.orange },
  notifications: { name: 'bell.badge.fill', fallback: '!', color: SETTINGS_TILE.red },
  stats: { name: 'chart.bar.fill', fallback: '▥', color: SETTINGS_TILE.pink },
  about: { name: 'info', fallback: 'i', color: SETTINGS_TILE.gray },
  maps: { name: 'map.fill', fallback: '▦', color: SETTINGS_TILE.green },
  status: { name: 'airplane', fallback: '✈', color: SETTINGS_TILE.blue },
  credits: { name: 'text.book.closed.fill', fallback: '≡', color: SETTINGS_TILE.gray },
  privacy: { name: 'hand.raised.fill', fallback: '✋', color: SETTINGS_TILE.blue },
  support: { name: 'envelope.fill', fallback: '✉', color: SETTINGS_TILE.green },
  instance: { name: 'server.rack', fallback: '▤', color: SETTINGS_TILE.teal },
  location: { name: 'location.fill', fallback: '⌖', color: SETTINGS_TILE.blue },
  network: { name: 'network', fallback: '◎', color: SETTINGS_TILE.teal },
  device: { name: 'iphone', fallback: '▯', color: SETTINGS_TILE.gray },
  storage: { name: 'archivebox.fill', fallback: '▤', color: SETTINGS_TILE.orange },
  flighty: { name: 'airplane.arrival', fallback: '↓', color: SETTINGS_TILE.blue },
  airtrail: { name: 'point.topleft.down.to.point.bottomright.curvepath.fill', fallback: '↝', color: SETTINGS_TILE.teal },
  friends: { name: 'person.2.fill', fallback: '●', color: SETTINGS_TILE.pink },
  share: { name: 'square.and.arrow.up', fallback: '↑', color: SETTINGS_TILE.blue },
  link: { name: 'link', fallback: '∞', color: SETTINGS_TILE.green },
  importFile: { name: 'square.and.arrow.down.fill', fallback: '↓', color: SETTINGS_TILE.gray },
} as const satisfies Record<string, SettingsIcon>;

export interface SettingsOption<T extends string> {
  value: T;
  label: string;
}

export interface SettingsListProps {
  children: ReactNode;
}

export interface SettingsSectionProps {
  title?: string;
  footer?: string;
  children: ReactNode;
}

export interface SettingsIntroProps {
  text: string;
}

export interface SettingsNavRowProps {
  title: string;
  icon?: SettingsIcon;
  value?: string;
  onPress: () => void;
}

export interface SettingsLinkRowProps {
  title: string;
  /** Lines shown under the title, smaller and secondary. */
  lines?: readonly string[];
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress: () => void;
}

export interface SettingsValueRowProps {
  label: string;
  value: string;
}

export interface SettingsToggleRowProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

export interface SettingsSegmentedRowProps<T extends string> {
  label: string;
  options: readonly SettingsOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export interface SettingsChoiceRowProps<T extends string> extends SettingsSegmentedRowProps<T> {
  disabled?: boolean;
}

export interface SettingsTextFieldRowProps {
  /** Read by screen readers; the field itself shows the placeholder. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboard?: 'default' | 'url' | 'name';
}

export interface SettingsButtonRowProps {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Replaces the button with a spinner and this label while work is running. */
  busyLabel?: string | null;
}

export interface SettingsMessageRowProps {
  text: string;
  tone: 'success' | 'warning';
}

export interface SettingsProgressRowProps {
  label?: string;
}

export interface SettingsDeletableRowProps {
  title: string;
  subtitle?: string;
  value?: string;
  deleteLabel: string;
  onDelete: () => void;
}

export interface SettingsInfoRowProps {
  icon: SettingsIcon;
  title: string;
  body: string;
}
