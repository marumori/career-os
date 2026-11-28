export interface GoogleConnectionState {
  sheetsConnected: boolean;
  driveConnected: boolean;
  lastSyncAt: string | null;
}

export const INITIAL_GOOGLE_STATE: GoogleConnectionState = {
  sheetsConnected: false,
  driveConnected: false,
  lastSyncAt: null
};
