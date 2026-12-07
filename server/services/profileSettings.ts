import { getSetting, setSetting } from '../db/client.js';
import { getPlayerProfileOverrides, setPlayerProfileOverrides } from './playerProfiles.js';

const PROFILE_SETTING = 'player_ability_overrides';
let loadedJson: string | undefined;

export function loadProfileOverrides(): void {
  const json = getSetting(PROFILE_SETTING, '{}');
  if (json === loadedJson) return;
  setPlayerProfileOverrides(JSON.parse(json));
  loadedJson = json;
}

export function saveProfileOverride(playerName: string, profile: unknown): void {
  loadProfileOverrides();
  const previous = getPlayerProfileOverrides();
  const next = { ...previous };
  if (profile === null) delete next[playerName];
  else Object.defineProperty(next, playerName, { value: profile, enumerable: true, configurable: true, writable: true });
  try {
    setPlayerProfileOverrides(next);
    const json = JSON.stringify(getPlayerProfileOverrides());
    setSetting(PROFILE_SETTING, json);
    loadedJson = json;
  } catch (error) {
    setPlayerProfileOverrides(previous);
    throw error;
  }
}
