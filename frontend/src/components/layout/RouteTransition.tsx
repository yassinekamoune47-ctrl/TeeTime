import { useEffect, useState } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import Header from './Header';
import { publicNavigation } from '@/routes/navigation';

export function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, left: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [pathname]);

  return null;
}

type OutletFrame = { pathname: string; outlet: ReturnType<typeof useOutlet> };

const publicRouteOrder = ['/', ...publicNavigation.map(item => item.to), '/login', '/register', '/mfa-verification'];

function routeIndex(pathname: string, order: string[]) {
  const index = order.findIndex(route => route === '/' ? pathname === '/' : pathname === route || pathname.startsWith(`${route}/`));
  return index === -1 ? order.length : index;
}

export function AnimatedOutlet({ publicLayout = false, routeOrder }: { publicLayout?: boolean; routeOrder?: string[] }) {
  const location = useLocation();
  const outlet = useOutlet();
  const [active, setActive] = useState<OutletFrame>({ pathname: location.pathname, outlet });
  const [leaving, setLeaving] = useState<OutletFrame | null>(null);
  const [direction, setDirection] = useState<'toward-right' | 'toward-left'>('toward-right');
  const order = routeOrder ?? publicRouteOrder;

  useEffect(() => {
    if (active.pathname === location.pathname) return;
    const previous = active;
    const next = { pathname: location.pathname, outlet };
    const nextDirection = routeIndex(next.pathname, order) >= routeIndex(previous.pathname, order) ? 'toward-right' : 'toward-left';
    const frame = window.requestAnimationFrame(() => {
      setDirection(nextDirection);
      setLeaving(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : previous);
      setActive(next);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, location.pathname, order, outlet]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null), 520);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return <div className={`route-stage route-${direction} ${publicLayout ? 'route-stage-public' : ''}`}>
    {leaving && <div key={`leaving-${leaving.pathname}`} className="route-panel route-panel-leaving" aria-hidden="true" inert>{leaving.outlet}</div>}
    <div key={`active-${active.pathname}`} className="route-panel route-panel-entering">{active.outlet}</div>
  </div>;
}

export default function RouteTransition() {
  return <>
    <Header />
    <ScrollToTop />
    <div className="pt-20">
      <AnimatedOutlet publicLayout />
    </div>
  </>;
}
