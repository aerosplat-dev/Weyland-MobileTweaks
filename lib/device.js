export const TABLET_MIN_SHORT_SIDE = 600;

/**
 * Device type from the screen's shorter side, so rotating never changes it.
 * @returns {'phone'|'tablet'|'desktop'}
 */
export function classifyDevice({ coarsePointer, screenWidth, screenHeight }) {
    if (!coarsePointer) return 'desktop';
    return Math.min(screenWidth, screenHeight) >= TABLET_MIN_SHORT_SIDE ? 'tablet' : 'phone';
}
