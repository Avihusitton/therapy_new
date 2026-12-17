// [Category A: UI / Design / Layout]
import '@/index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/query-client';
import { Toaster } from "@/components/ui/toaster";
import { AudioProvider } from '@/contexts/AudioContext';
import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { trackMetaEvent, trackPageEngagement } from '@/lib/metaPixel';

function MyApp({ Component, pageProps }) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    // PageView on client-side route changes (initial load fires in _document).
    const handleRouteChange = () => trackMetaEvent('PageView');
    router.events.on('routeChangeComplete', handleRouteChange);
    // Contact on any WhatsApp / phone link click, site-wide.
    const handleClick = (event) => {
      const link = event.target.closest ? event.target.closest('a[href]') : null;
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (href.startsWith('https://wa.me/') || href.startsWith('tel:')) {
        trackMetaEvent('Contact', {
          content_name: href.startsWith('tel:') ? 'phone_click' : 'whatsapp_click',
        });
      }
    };
    document.addEventListener('click', handleClick);
    let stopEngagement = trackPageEngagement(router.pathname);
    const handleEngagementRoute = (url) => {
      if (stopEngagement) stopEngagement();
      stopEngagement = trackPageEngagement(url.split('?')[0]);
    };
    router.events.on('routeChangeComplete', handleEngagementRoute);
    return () => {
      if (stopEngagement) stopEngagement();
      router.events.off('routeChangeComplete', handleEngagementRoute);
      router.events.off('routeChangeComplete', handleRouteChange);
      document.removeEventListener('click', handleClick);
    };
  }, [router.events]);

  return (
    <QueryClientProvider client={getQueryClient()}>
      <AudioProvider>
        <Component {...pageProps} />
        <Toaster />
      </AudioProvider>
    </QueryClientProvider>
  );
}

export default MyApp;
