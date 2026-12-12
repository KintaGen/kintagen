'use client';

// Everything around a page: the providers (react-query, Flow, Nostr, jobs), the sidebar, the
// mobile header, the key-backup banner, the job toast and the Nostr login modal.
import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FlowProvider } from '@onflow/react-sdk';
import Sidebar from '../Sidebar';
import Header from '../Header';
import { JobProvider, useJobs } from '../../contexts/JobContext';
import { NostrProvider } from '../../contexts/NostrContext';
import NostrLoginModal from '../NostrLoginModal';
import KeyBackupBanner from '../nostr/KeyBackupBanner';
import GlobalJobStatusToast from '../GlobalJobStatusToast';
import LegacyHashRedirect from './LegacyHashRedirect';
import { flowConfig, flowJson } from '../../flow/config';

const ToastManager = () => {
  const { jobs } = useJobs(); // Get the global jobs state
  return <GlobalJobStatusToast jobs={jobs} />;
};

const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queryClient] = useState(() => new QueryClient());
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

  // On phones the sidebar covers the page: close it once a link has been followed.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  const toggleSidebar = () => setSidebarOpen((open) => !open);

  return (
    <QueryClientProvider client={queryClient}>
      {/* colorMode is fixed: "system" reads the OS theme only in the browser, so the server rendered
          Flow's Connect button light and the browser dark (hydration mismatch). The app is always dark. */}
      <FlowProvider config={flowConfig as never} flowJson={flowJson} colorMode="dark">
        <NostrProvider>
          <JobProvider>
            <LegacyHashRedirect />
            {/* --- This is the main layout container --- */}
            <div className="bg-gray-900 min-h-screen text-gray-200 flex">
              <Sidebar isOpen={isSidebarOpen} />

              <div className="flex flex-col flex-1 min-w-0 md:ml-64">
                {/* Mobile-only header */}
                <Header toggleSidebar={toggleSidebar} />

                <main className="flex-1 p-4 md:p-8">
                  <KeyBackupBanner />
                  {children}
                </main>
              </div>
            </div>

            {isSidebarOpen && (
              <div onClick={toggleSidebar} className="fixed inset-0 bg-black bg-opacity-50 z-20 md:hidden"></div>
            )}

            <ToastManager />
            {/* The modal reads Nostr/Flow state itself; rendered once, opened via openNostrLoginModal(). */}
            <NostrLoginModal />
          </JobProvider>
        </NostrProvider>
      </FlowProvider>
    </QueryClientProvider>
  );
};

export default AppShell;
