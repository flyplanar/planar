export interface LogbookHeaderActionsProps {
  /** False while the selection has no real flight to recap. */
  canShare: boolean;
  onShareText: () => void;
  onShareImage: () => void;
  onImportTrack: () => void;
  onImportFlights: () => void;
}
