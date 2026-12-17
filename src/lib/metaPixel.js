// [Category B: Functional / Logic]
// Meta Pixel helper. The Pixel ID is public (it ships in page source) and is
// provided at build time via NEXT_PUBLIC_META_PIXEL_ID. When unset, every
// call is a no-op so stage/prod stay clean until the dataset exists.
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '';

export function trackMetaEvent(eventName, params, eventId) {
  if (typeof window === 'undefined') return;
  if (!META_PIXEL_ID || typeof window.fbq !== 'function') return;
  const options = eventId ? { eventID: eventId } : undefined;
  if (params || options) {
    window.fbq('track', eventName, params || {}, options);
  } else {
    window.fbq('track', eventName);
  }
}

export function newMetaEventId() {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// --- Engagement tracking (custom events for audience building) ---
// ScrollDepth (25/50/75/90%), TimeOnPage (30/60/120s of visible time),
// SectionView for anchored sections, ViewContent on service pages.
const VIEW_CONTENT_PAGES = {
  '/therapy': 'טיפול אישי',
  '/couples': 'טיפול זוגי',
  '/reservists-workshops': 'סדנאות למילואימניקים',
  '/about': 'אודות',
  '/contact': 'יצירת קשר',
};

export function trackPageEngagement(pathname) {
  if (typeof window === 'undefined' || !META_PIXEL_ID) return () => {};
  const page = pathname || window.location.pathname;
  const contentName = VIEW_CONTENT_PAGES[page];
  if (contentName) {
    trackMetaEvent('ViewContent', { content_name: contentName, content_category: 'service_page' });
  }

  const firedDepths = new Set();
  const onScroll = () => {
    const doc = document.documentElement;
    const scrollable = doc.scrollHeight - window.innerHeight;
    if (scrollable <= 0) return;
    const pct = Math.round(((window.scrollY || doc.scrollTop) / scrollable) * 100);
    [25, 50, 75, 90].forEach((depth) => {
      if (pct >= depth && !firedDepths.has(depth)) {
        firedDepths.add(depth);
        window.fbq && window.fbq('trackCustom', 'ScrollDepth', { depth_percent: depth, page_path: page });
      }
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  let visibleSeconds = 0;
  const firedTimes = new Set();
  const timer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    visibleSeconds += 5;
    [30, 60, 120].forEach((seconds) => {
      if (visibleSeconds >= seconds && !firedTimes.has(seconds)) {
        firedTimes.add(seconds);
        window.fbq && window.fbq('trackCustom', 'TimeOnPage', { seconds, page_path: page });
      }
    });
  }, 5000);

  let observer = null;
  if (typeof IntersectionObserver !== 'undefined') {
    const seen = new Set();
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.target.id && !seen.has(entry.target.id)) {
          seen.add(entry.target.id);
          window.fbq && window.fbq('trackCustom', 'SectionView', { section_id: entry.target.id, page_path: page });
        }
      });
    }, { threshold: 0.4 });
    document.querySelectorAll('section[id], div[id]').forEach((el) => observer.observe(el));
  }

  return () => {
    window.removeEventListener('scroll', onScroll);
    window.clearInterval(timer);
    if (observer) observer.disconnect();
  };
}
