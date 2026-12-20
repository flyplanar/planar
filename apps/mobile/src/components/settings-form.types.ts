export interface DataStatus {
  airports: number | null;
  runways: number | null;
  mapReady: boolean;
}

export interface SettingsFormProps {
  status: DataStatus;
}
