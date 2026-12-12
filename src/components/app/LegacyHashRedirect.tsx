'use client';

import { useLayoutEffect } from 'react';
import { useRouter } from 'next/navigation';
import { pathFromLegacyHash } from '../../utils/legacyRoutes';

/**
 * Opens the page an old hash link points to: /#/logbook/0x…/0 -> /logbook/0x…/0. Rendered once in
 * the app shell, so it works whatever page the link lands on.
 */
const LegacyHashRedirect: React.FC = () => {
  const router = useRouter();

  useLayoutEffect(() => {
    const follow = () => {
      const target = pathFromLegacyHash(window.location.hash);
      if (target) router.replace(target);
    };
    follow();
    // An old link opened while the app is already loaded changes only the hash.
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [router]);

  return null;
};

export default LegacyHashRedirect;
