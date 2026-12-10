import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { ROLES } from '../howitworks/roles';

/** Compact "what each piece does" grid for the home page; details live on /how-it-works. */
const HowItWorksSection: React.FC = () => (
  <section className="py-14 px-4">
    <div className="text-center mb-10">
      <h2 className="text-2xl font-bold text-white mb-3">How KintaGen works</h2>
      <div className="section-divider" />
      <p className="mt-4 max-w-2xl mx-auto text-sm text-gray-400">
        Four building blocks, each with one job, plus an AI assistant that is planned but not built yet.
      </p>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
      {ROLES.map((role, i) => (
        <motion.div
          key={role.id}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: i * 0.06 }}
        >
          <Link
            to={`/how-it-works#${role.id}`}
            className={clsx(
              'group flex h-full flex-col rounded-xl border p-5 transition-all duration-200 hover:-translate-y-0.5',
              role.accent.border,
              role.planned ? 'border-dashed bg-gray-800/30' : 'bg-gray-800/60 hover:bg-gray-800/80'
            )}
          >
            <div className="flex items-center gap-2 mb-3">
              <div className={clsx('rounded-lg border p-2', role.accent.border, role.accent.bg)}>
                <role.icon className={clsx('h-5 w-5', role.accent.text)} />
              </div>
              {role.planned && (
                <span className="ml-auto text-[10px] font-bold uppercase tracking-wider rounded-full bg-fuchsia-900/40 border border-fuchsia-700/50 text-fuchsia-200 px-2 py-0.5">
                  Coming later
                </span>
              )}
            </div>
            <h3 className="text-base font-semibold text-white">{role.name}</h3>
            <p className={clsx('text-xs font-medium mb-2', role.accent.text)}>{role.role}</p>
            <p className="text-xs text-gray-400 leading-relaxed flex-1">{role.summary}</p>
          </Link>
        </motion.div>
      ))}
    </div>

    <div className="mt-6 text-center">
      <Link to="/how-it-works" className="inline-flex items-center gap-1.5 text-sm font-semibold text-purple-400 hover:text-purple-300">
        Read how it works, and what you need for each feature <ArrowRightIcon className="h-4 w-4" />
      </Link>
    </div>
  </section>
);

export default HowItWorksSection;
