import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building, LayoutGrid, List, SearchX } from 'lucide-react';
import { usePageTitle } from '../hooks/usePageTitle';
import { Property } from '../types';
import { api } from '../services/api';
import { PropertyCard } from '../components/properties/PropertyCard';
import { PropertyFilter } from '../components/properties/PropertyFilter';

// The URL is the only copy of the filters, so links, Back/Forward, reload and
// sharing all show the same results.
function readFilters(params: URLSearchParams) {
  return {
    q: params.get('q') || '',
    neighborhood: params.get('neighborhood') || 'all',
    propertyType: params.get('propertyType') || 'all',
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
    bedrooms: params.get('bedrooms') || 'any',
    bathrooms: params.get('bathrooms') || 'any',
    isFurnished: params.get('isFurnished') || '',
    amenities: params.get('amenities')?.split(',') ?? [],
    sort: params.get('sort') || 'newest',
    page: Math.max(1, parseInt(params.get('page') || '1', 10) || 1)
  };
}

type Filters = ReturnType<typeof readFilters>;

// Values equal to the default are left out to keep the URL short.
function toSearchParams(filters: Filters) {
  const defaults = readFilters(new URLSearchParams());
  const params = new URLSearchParams();
  (Object.keys(defaults) as Array<keyof Filters>).forEach(key => {
    const value = String(filters[key]);
    if (value && value !== String(defaults[key])) params.set(key, value);
  });
  return params;
}

export const BrowsePropertiesPage: React.FC = () => {
  usePageTitle('Browse rentals');
  const [searchParams, setSearchParams] = useSearchParams();

  const [properties, setProperties] = useState<Property[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const query = searchParams.toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(query)), [query]);

  useEffect(() => {
    // A slower, older request must not overwrite newer results.
    let isStale = false;

    async function loadProperties() {
      setIsLoading(true);
      try {
        const res = await api.getProperties({
          ...Object.fromEntries(toSearchParams(filters)),
          sort: filters.sort,
          page: filters.page,
          limit: 12
        });
        if (isStale) return;
        const pages = res.pagination?.totalPages || 1;
        // An old link can point past the last page.
        if (res.pagination?.total && filters.page > pages) {
          setSearchParams(toSearchParams({ ...filters, page: pages }), { replace: true });
          return;
        }
        setProperties(res.properties || []);
        setTotalCount(res.pagination?.total || 0);
        setTotalPages(pages);
      } catch (err) {
        console.error('Failed to fetch properties:', err);
      } finally {
        if (!isStale) setIsLoading(false);
      }
    }

    loadProperties();
    return () => {
      isStale = true;
    };
  }, [filters]);

  const handleFilterChange = (newFilters: Omit<Filters, 'page'>) => {
    // Typing replaces the history entry, so Back doesn't undo one letter at a time.
    const isTyping = (['q', 'minPrice', 'maxPrice'] as const).some(key => newFilters[key] !== filters[key]);
    setSearchParams(toSearchParams({ ...newFilters, page: 1 }), { replace: isTyping });
  };

  const handleResetFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const handlePageChange = (newPage: number) => {
    setSearchParams(toSearchParams({ ...filters, page: newPage }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="bg-zinc-50/50 min-h-screen py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Title */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-zinc-900 tracking-tight">
              Properties for Rent in Addis Ababa
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1">
              Browse apartments, houses, and studios across Addis Ababa.
            </p>
          </div>

          {/* Phones show one column either way, so the toggle appears from sm up */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              onClick={() => setViewMode('grid')}
              aria-label="Show as grid"
              aria-pressed={viewMode === 'grid'}
              className={`p-2 rounded-lg border transition-colors ${
                viewMode === 'grid'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              aria-label="Show as list"
              aria-pressed={viewMode === 'list'}
              className={`p-2 rounded-lg border transition-colors ${
                viewMode === 'list'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100'
              }`}
              title="List View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <PropertyFilter
          filters={filters}
          onChange={handleFilterChange}
          onReset={handleResetFilters}
          totalResults={totalCount}
        />

        {/* Results List */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 py-8">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <div key={n} className="bg-white rounded-2xl border border-zinc-200 p-4 h-96 animate-pulse flex flex-col justify-between">
                <div className="w-full h-48 bg-zinc-200 rounded-xl" />
                <div className="space-y-2.5 mt-4">
                  <div className="h-5 bg-zinc-200 rounded w-1/3" />
                  <div className="h-4 bg-zinc-200 rounded w-3/4" />
                  <div className="h-3 bg-zinc-200 rounded w-1/2" />
                </div>
                <div className="h-8 bg-zinc-100 rounded-xl mt-4" />
              </div>
            ))}
          </div>
        ) : properties.length === 0 ? (
          <div className="bg-white rounded-3xl border border-zinc-200 p-12 text-center max-w-lg mx-auto my-8 shadow-sm">
            <div className="w-16 h-16 bg-zinc-100 rounded-2xl flex items-center justify-center text-zinc-500 mx-auto mb-4">
              <SearchX className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-zinc-900">No properties found</h3>
            <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed">
              We couldn't find any listings matching your active filters. Try broadening your price range or clearing some amenities.
            </p>
            <button
              onClick={handleResetFilters}
              className="mt-5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div>
            <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6' : 'space-y-4'}>
              {properties.map(property => (
                <PropertyCard key={property.id} property={property} layout={viewMode} />
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-12">
                <button
                  disabled={filters.page <= 1}
                  onClick={() => handlePageChange(filters.page - 1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                  <button
                    key={p}
                    onClick={() => handlePageChange(p)}
                    className={`w-9 h-9 rounded-xl text-xs font-bold transition-colors ${
                      filters.page === p
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {p}
                  </button>
                ))}

                <button
                  disabled={filters.page >= totalPages}
                  onClick={() => handlePageChange(filters.page + 1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
