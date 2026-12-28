export interface StandbyAction {
  label: string;
  systemImage: string;
  fallback: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}

/** What the In flight tab shows while nothing is being tracked. */
export interface InflightStandbyProps {
  title: string;
  description: string;
  systemImage: string;
  primary: StandbyAction;
  secondary: StandbyAction[];
}
