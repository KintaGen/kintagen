'use client';

// Pages built on browser-only libraries (Plotly, Leaflet, IndexedDB, Web Crypto, wallet and relay
// connections) are rendered in the browser only: next/dynamic with ssr: false keeps them, and
// everything they import, out of the server render. Their route's page.tsx still renders the
// metadata (title, description, social tags) on the server.
import dynamic from 'next/dynamic';
import PageLoading from './PageLoading';

const loading = () => <PageLoading />;

export const LD50AnalysisView = dynamic(() => import('../../views/LD50AnalysisPage'), { ssr: false, loading });
export const GcmsAnalysisView = dynamic(() => import('../../views/GcmsAnalysisPage'), { ssr: false, loading });
export const CustomObservationView = dynamic(() => import('../../views/CustomObservationPage'), { ssr: false, loading });
export const LogbookView = dynamic(() => import('../../views/LogbookPage'), { ssr: false, loading });
export const IndividualProfileView = dynamic(() => import('../../views/IndividualProfilePage'), { ssr: false, loading });
