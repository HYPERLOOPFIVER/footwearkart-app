export const PILL_HEIGHT = 56;
export const SEARCH_SIZE = 52;
export const BAR_GAP = 14;
export const BAR_SIDE_PADDING = 18;
export const TAB_COUNT = 4;
export const MENU_DRAG_THRESHOLD = -50;
export const PILL_RADIUS = 30;
export const SPRING = { damping: 24, stiffness: 170, mass: 1 };
export const BOUNCY_SPRING = { damping: 22, stiffness: 250, mass: 0.6 };
export const MENU_OPEN_SPRING = { damping: 14, stiffness: 170, mass: 0.7 };
export const MENU_CLOSE_SPRING = { damping: 22, stiffness: 120, mass: 0.9 };

export function getTabWidth(containerWidth: number) {
  return Math.max(56, (containerWidth - BAR_SIDE_PADDING * 2 - BAR_GAP - SEARCH_SIZE) / TAB_COUNT);
}
