import React from 'react';

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Optional element next to the title, e.g. an InfoPopover. */
  info?: React.ReactNode;
  /** Optional element on the right, e.g. buttons. */
  actions?: React.ReactNode;
  className?: string;
}

/** Shared page title block so pages look consistent. */
const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, info, actions, className = 'mb-8' }) => (
  <div className={`flex flex-wrap items-start justify-between gap-4 ${className}`}>
    <div className="min-w-0">
      <div className="flex items-center">
        <h1 className="text-3xl font-extrabold gradient-text mb-1">{title}</h1>
        {info}
      </div>
      {subtitle && <p className="text-gray-500 text-sm max-w-2xl leading-relaxed">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </div>
);

export default PageHeader;
