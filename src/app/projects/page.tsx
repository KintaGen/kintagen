import { PAGES, pageMetadata } from '../../seo/site';
import ProjectsPage from '../../views/ProjectsPage';

export const metadata = pageMetadata(PAGES.projects);

export default function Page() {
  return <ProjectsPage />;
}
