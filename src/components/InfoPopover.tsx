// src/components/InfoPopover.tsx
import React from 'react';
import { Popover, Transition, PopoverButton, PopoverPanel } from '@headlessui/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

interface InfoPopoverProps {
  title: string;
  children: React.ReactNode; // The content of the popover
  /**
   * Which way the panel opens from the icon. 'left' (default, previous behaviour) opens
   * towards the left; use 'right' near the left edge of the screen, 'center' in the middle.
   */
  align?: 'left' | 'right' | 'center';
  /** Smaller icon for use inside body text or labels. */
  size?: 'sm' | 'md';
}

const ALIGN_CLASS: Record<NonNullable<InfoPopoverProps['align']>, string> = {
  left: 'right-0',
  right: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
};

const InfoPopover: React.FC<InfoPopoverProps> = ({ title, children, align = 'left', size = 'md' }) => {
  return (
    <Popover as="span" className="relative inline-flex align-middle">
      {({ open }) => (
        <>
          <PopoverButton
            className={`
              ml-1.5 p-1 rounded-full text-gray-500 hover:text-white hover:bg-gray-700
              focus:outline-none focus-visible:ring-2 focus-visible:ring-white/75
              transition-colors
              ${open ? 'text-white bg-gray-700' : ''}
            `}
            aria-label={`More information about ${title}`}
          >
            <InformationCircleIcon className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
          </PopoverButton>

          <Transition
            as={React.Fragment}
            enter="transition ease-out duration-200"
            enterFrom="opacity-0 translate-y-1"
            enterTo="opacity-100 translate-y-0"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-1"
          >
            <PopoverPanel
              className={`absolute top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] text-left font-normal normal-case tracking-normal ${ALIGN_CLASS[align]}`}
            >
              <div className="overflow-hidden rounded-lg shadow-2xl ring-1 ring-black/5 border border-gray-700">
                <div className="relative bg-gray-800 p-5">
                  <h3 className="text-base font-bold text-white mb-2">{title}</h3>
                  <div className="text-sm text-gray-300 space-y-2 leading-relaxed">
                    {children}
                  </div>
                </div>
              </div>
            </PopoverPanel>
          </Transition>
        </>
      )}
    </Popover>
  );
};

export default InfoPopover;
