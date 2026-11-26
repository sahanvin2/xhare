import { Suspense } from 'react';

import { SearchView } from '@/components/SearchView';
import { Skeleton } from '@xhare/ui';

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">
          <Skeleton variant="text" width={220} height={28} />
          <div className="mt-4">
            <Skeleton variant="text" width={360} height={32} />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} variant="video" />
            ))}
          </div>
        </div>
      }
    >
      <SearchView />
    </Suspense>
  );
}