import { PAGES, pageMetadata } from '../../seo/site';
import { LD50AnalysisView } from '../../components/app/clientViews';

export const metadata = pageMetadata(PAGES.ld50);

export default function Page() {
  return <LD50AnalysisView />;
}
