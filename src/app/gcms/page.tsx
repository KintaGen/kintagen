import { PAGES, pageMetadata } from '../../seo/site';
import { GcmsAnalysisView } from '../../components/app/clientViews';

export const metadata = pageMetadata(PAGES.gcms);

export default function Page() {
  return <GcmsAnalysisView />;
}
