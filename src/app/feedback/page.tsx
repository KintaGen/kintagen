import { PAGES, pageMetadata } from '../../seo/site';
import FeedbackPage from '../../views/FeedbackPage';

export const metadata = pageMetadata(PAGES.feedback);

export default function Page() {
  return <FeedbackPage />;
}
