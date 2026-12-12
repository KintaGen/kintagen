import { Suspense } from 'react';
import { PAGES, pageMetadata } from '../../seo/site';
import ProfilePage from '../../views/ProfilePage';
import PageLoading from '../../components/app/PageLoading';

export const metadata = pageMetadata(PAGES.myProfile);

export default function Page() {
  // The page reads ?tab= with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageLoading />}>
      <ProfilePage />
    </Suspense>
  );
}
