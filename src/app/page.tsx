import { PAGES, pageMetadata } from '../seo/site';
import HomePage from '../views/HomePage';

export const metadata = pageMetadata(PAGES.home);

export default function Page() {
  return <HomePage />;
}
