import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import clsx from 'clsx';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { usePageTitle } from '../hooks/usePageTitle';
import { useNostr } from '../contexts/NostrContext';
import { ROLES, REQUIREMENTS } from '../components/howitworks/roles';
import PageHeader from '../components/PageHeader';

const STEPS: { title: string; text: string; role: string }[] = [
  { title: 'Create a project', text: 'Mint a project NFT. It becomes the project’s logbook.', role: 'Flow' },
  { title: 'Run an analysis', text: 'LD50 or GC-MS runs on the Python worker; results come back to you.', role: 'Worker' },
  { title: 'Store the files', text: 'The result bundle (and, in Secure Mode, your encrypted raw data) goes to IPFS.', role: 'IPFS + Nostr' },
  { title: 'Log it', text: 'A permanent entry records the input hash and the result’s IPFS address.', role: 'Flow' },
  { title: 'Verify and share', text: 'Anyone can check a file against the log; you decide who gets the raw data.', role: 'Flow + Nostr' },
];

const LEVEL_STYLE: Record<string, string> = {
  none: 'text-gray-300 bg-gray-700/50 border-gray-600',
  nostr: 'text-violet-200 bg-violet-900/30 border-violet-700/50',
  flow: 'text-green-200 bg-green-900/30 border-green-700/50',
  both: 'text-amber-200 bg-amber-900/30 border-amber-700/50',
};

const HowItWorksPage: React.FC = () => {
  usePageTitle('How KintaGen works');
  const location = useLocation();
  const { openNostrLoginModal, pubkey } = useNostr();

  // Support links such as /how-it-works#nostr.
  useEffect(() => {
    const id = location.hash.replace('#', '');
    if (!id) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash]);

  return (
    <>
      <Helmet>
        <title>How KintaGen works</title>
        <meta name="description" content="What Nostr, the Flow blockchain, IPFS and the analysis worker each do in KintaGen." />
      </Helmet>

      <div className="max-w-5xl mx-auto p-4 md:p-8">
        <PageHeader
          title="How KintaGen works"
          subtitle="What each piece does, why it is there, and what you need to use it."
        />

        {/* Pipeline */}
        <section className="mb-12">
          <h2 className="text-lg font-semibold text-white mb-4">From experiment to verifiable record</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="relative rounded-xl border border-gray-700/60 bg-gray-800/60 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-600/40 text-xs font-bold text-purple-100">{i + 1}</span>
                  <span className="text-sm font-semibold text-white">{step.title}</span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">{step.text}</p>
                <p className="mt-2 text-[10px] uppercase tracking-wider text-gray-500">{step.role}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Roles */}
        <section className="space-y-5 mb-12">
          {ROLES.map(role => (
            <article
              key={role.id}
              id={role.id}
              className={clsx('scroll-mt-6 rounded-2xl border p-6', role.accent.border, role.planned ? 'bg-gray-800/30 border-dashed' : 'bg-gray-800/60')}
            >
              <div className="flex flex-wrap items-center gap-3 mb-3">
                <div className={clsx('rounded-lg border p-2', role.accent.border, role.accent.bg)}>
                  <role.icon className={clsx('h-5 w-5', role.accent.text)} />
                </div>
                <h2 className="text-xl font-bold text-white">{role.name}</h2>
                <span className={clsx('text-xs font-medium rounded-full border px-2.5 py-0.5', role.accent.border, role.accent.text)}>
                  {role.role}
                </span>
                {role.planned && (
                  <span className="text-[10px] font-bold uppercase tracking-wider rounded-full bg-fuchsia-900/40 border border-fuchsia-700/50 text-fuchsia-200 px-2 py-0.5">
                    Coming later
                  </span>
                )}
              </div>
              <p className="text-gray-300 text-sm leading-relaxed mb-4">{role.summary}</p>
              <ul className="space-y-2">
                {role.details.map((d, i) => (
                  <li key={i} className="flex gap-2 text-sm text-gray-400 leading-relaxed">
                    <span className={clsx('mt-2 h-1 w-1 flex-shrink-0 rounded-full', role.planned ? 'bg-fuchsia-400' : 'bg-gray-500')} />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>

              {role.id === 'nostr' && (
                <div className="mt-5 rounded-xl border border-gray-700 bg-gray-900/50 p-4">
                  <h3 className="text-sm font-semibold text-white mb-3">Three ways to connect</h3>
                  <dl className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div>
                      <dt className="font-semibold text-purple-200">Flow wallet <span className="text-[10px] font-normal text-purple-300">(recommended)</span></dt>
                      <dd className="mt-1 text-gray-400 leading-relaxed">
                        You sign a fixed message with your wallet and KintaGen derives your Nostr key from that signature.
                        The key is never stored: signing again with the same wallet gives the same identity. Unlocks every feature.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-blue-200">Browser extension (NIP-07)</dt>
                      <dd className="mt-1 text-gray-400 leading-relaxed">
                        Alby, nos2x and similar keep your key and sign on request; KintaGen never sees the key. Because of that it
                        cannot run Secure Mode encryption or open shared files, and it is not used together with a connected Flow wallet.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-green-200">Temporary key</dt>
                      <dd className="mt-1 text-gray-400 leading-relaxed">
                        Made in your browser and held only in memory for this tab. Reloading loses it unless you save the private key
                        (nsec); you can paste a saved key back in later.
                      </dd>
                    </div>
                  </dl>
                  {!pubkey && (
                    <button
                      onClick={openNostrLoginModal}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2 text-sm font-semibold text-white"
                    >
                      Connect a Nostr identity <ArrowRightIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>

        {/* Requirements */}
        <section className="mb-12" id="requirements">
          <h2 className="text-lg font-semibold text-white mb-1">What do I need?</h2>
          <p className="text-sm text-gray-500 mb-4">Everything can be explored without an account. Connect only what a feature needs.</p>
          <div className="overflow-hidden rounded-xl border border-gray-700/60">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-700/60">
                {REQUIREMENTS.map(r => (
                  <tr key={r.feature} className="bg-gray-800/40">
                    <td className="px-4 py-3 text-gray-300">{r.feature}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={clsx('inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium', LEVEL_STYLE[r.level])}>
                        {r.needs}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          <Link to="/projects" className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2 text-sm font-semibold text-white">
            Go to Projects <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <Link to="/analysis" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-800 hover:bg-gray-700 px-4 py-2 text-sm font-semibold text-white">
            Try a demo analysis
          </Link>
          <Link to="/verify" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-800 hover:bg-gray-700 px-4 py-2 text-sm font-semibold text-white">
            Verify a file
          </Link>
        </div>
      </div>
    </>
  );
};

export default HowItWorksPage;
