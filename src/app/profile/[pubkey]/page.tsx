import type { Metadata } from 'next';
import { PAGES, pageMetadata } from '../../../seo/site';
import { fetchProfileSummary, pubkeyFromParam } from '../../../seo/nostrServer';
import { shortNpub } from '../../../components/nostr/identity';
import { IndividualProfileView } from '../../../components/app/clientViews';

export async function generateMetadata({ params }: { params: Promise<{ pubkey: string }> }): Promise<Metadata> {
  const { pubkey: param } = await params;
  const path = `/profile/${param}`;
  const pubkey = pubkeyFromParam(param);
  if (!pubkey) return pageMetadata({ ...PAGES.profile, path, title: 'Researcher profile not found - KintaGen', noindex: true });

  let name: string | undefined;
  try {
    name = (await fetchProfileSummary(pubkey))?.name;
  } catch {
    /* relays unreachable: fall back to the npub */
  }
  const displayName = name?.trim() || shortNpub(pubkey);
  return pageMetadata({
    path,
    title: `${displayName} - KintaGen`,
    description: `Nostr profile, projects and datasets of ${displayName} on KintaGen.`,
  });
}

export default function Page() {
  return <IndividualProfileView />;
}
