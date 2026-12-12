import { PAGES, pageMetadata } from '../../seo/site';
import AllProfilesPage from '../../views/AllProfilesPage';

export const metadata = pageMetadata(PAGES.profiles);

export default function Page() {
  return <AllProfilesPage />;
}
