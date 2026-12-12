import { PAGES, pageMetadata } from '../../seo/site';
import HowItWorksPage from '../../views/HowItWorksPage';

export const metadata = pageMetadata(PAGES.howItWorks);

export default function Page() {
  return <HowItWorksPage />;
}
