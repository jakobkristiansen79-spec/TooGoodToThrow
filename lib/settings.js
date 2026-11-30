import { getSetting } from './db';
import { DEFAULT_SETTINGS } from './pricing';
export async function loadSettings() { return { ...DEFAULT_SETTINGS, ...(await getSetting('pricing', {})) }; }
