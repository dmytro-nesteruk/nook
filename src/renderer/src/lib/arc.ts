// Import from Arc (settings, the welcome window): where Arc keeps StorableSidebar.json.
import { isMac } from './platform'

export const ARC_PATH = isMac
  ? '~/Library/Application Support/Arc'
  : '%LOCALAPPDATA%\\Packages\\TheBrowserCompany.Arc_…\\LocalCache\\Local\\Arc'
