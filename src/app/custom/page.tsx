import { PAGES, pageMetadata } from '../../seo/site';
import { CustomObservationView } from '../../components/app/clientViews';

export const metadata = pageMetadata(PAGES.custom);

export default function Page() {
  return <CustomObservationView />;
}
