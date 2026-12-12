import { PAGES, pageMetadata } from '../../seo/site';
import VerificationPage from '../../views/VerificationPage';

export const metadata = pageMetadata(PAGES.verify);

export default function Page() {
  return <VerificationPage />;
}
