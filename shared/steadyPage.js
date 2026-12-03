// A page that stays as wide as the screen while its reader types.
//
// iOS zooms the page in on a focused field whose words are under sixteen
// pixels, and leaves it zoomed and loose from side to side once the
// keyboard is gone. The stylesheet keeps every field at sixteen pixels on
// a touch screen (shared/commonStyles.js); this is for what it cannot
// reach, such as a board's cards, scaled with their canvas. A viewport
// that names one as its greatest scale is never zoomed by a focus, and on
// iOS a reader's own pinch still zooms it. Elsewhere that cap would take
// the pinch away, so it is set on iOS alone.

/// Whether this is iOS: an iPhone, or an iPad, which names itself a Mac
/// and is told from one by its touch screen.
export function isIos({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/// The viewport's content with its greatest scale held at one.
export function steadyViewport(content = '') {
  if (/maximum-scale/.test(content)) return content;
  return content ? `${content}, maximum-scale=1` : 'maximum-scale=1';
}

export function keepPageSteady() {
  if (typeof navigator === 'undefined' || typeof document === 'undefined' || !isIos(navigator)) return;
  const viewport = document.querySelector?.('meta[name="viewport"]');
  if (viewport) viewport.setAttribute('content', steadyViewport(viewport.getAttribute('content') ?? ''));
}
