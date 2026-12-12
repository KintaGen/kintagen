import type { Metadata } from 'next';
import { PAGES, pageMetadata, shortId } from '../../../../seo/site';
import { fetchLogbookSummary } from '../../../../seo/flowServer';
import { LogbookView } from '../../../../components/app/clientViews';

type Params = { ownerAddress: string; nftId: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { ownerAddress, nftId } = await params;
  const path = `/logbook/${ownerAddress}/${nftId}`;
  const generic = pageMetadata({
    ...PAGES.logbook,
    path,
    title: `Logbook of project #${nftId} (${shortId(ownerAddress)}) - KintaGen`,
  });
  try {
    const summary = await fetchLogbookSummary(ownerAddress, nftId);
    if (!summary) return pageMetadata({ ...PAGES.logbook, path, title: 'Logbook not found - KintaGen', noindex: true });
    const { projectName, entries } = summary;
    return pageMetadata({
      path,
      title: `${projectName} - KintaGen logbook`,
      description: `Public, append-only on-chain logbook of the research project "${projectName}" on Flow: ${entries} entr${
        entries === 1 ? 'y' : 'ies'
      } with IPFS results and input hashes.`,
    });
  } catch (e) {
    console.warn(`Logbook metadata unavailable for ${path}:`, (e as Error).message);
    return generic;
  }
}

export default function Page() {
  return <LogbookView />;
}
