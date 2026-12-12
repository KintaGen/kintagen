import Link from 'next/link';
import { PAGES, pageMetadata } from '../seo/site';

export const metadata = pageMetadata(PAGES.notFound);

export default function NotFound() {
  return (
    <div className="max-w-xl mx-auto py-24 text-center">
      <h1 className="text-2xl font-bold text-white">Page not found</h1>
      <p className="mt-3 text-gray-400">This page does not exist, or the link is incomplete.</p>
      <Link href="/" className="mt-6 inline-block text-purple-400 hover:text-purple-300">
        Back to the home page
      </Link>
    </div>
  );
}
