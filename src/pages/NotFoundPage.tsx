import React from 'react';
import { Link } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { usePageTitle } from '../hooks/usePageTitle';

export const NotFoundPage: React.FC = () => {
  usePageTitle('Page not found');
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center">
      <SearchX className="w-12 h-12 text-zinc-500 mb-4" />
      <h1 className="text-2xl font-bold text-zinc-900">Page not found</h1>
      <p className="text-sm text-zinc-600 mt-2 max-w-sm">The link may be wrong, or the page may have been moved.</p>
      <div className="flex flex-wrap justify-center gap-3 mt-6">
        <Link to="/properties" className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors">
          Browse properties
        </Link>
        <Link to="/" className="px-5 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-sm font-semibold rounded-xl transition-colors">
          Go to home page
        </Link>
      </div>
    </div>
  );
};
