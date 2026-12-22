export interface InstanceHeaderMenuProps {
  /** Left out when the instance offers no backup, or does not answer. */
  backup?: {
    busy: boolean;
    automatic: boolean;
    onBackUp: () => void;
    onRestore: () => void;
    onAutomaticChange: (on: boolean) => void;
  };
  onOpenWeb: () => void;
  onDisconnect: () => void;
}
