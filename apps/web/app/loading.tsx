import { Skeleton } from '@xhare/ui';

export default function Loading() {
  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <Skeleton variant="video" className="mx-auto h-[70vh] w-full max-w-[360px]" />
        <div className="space-y-2">
          <Skeleton variant="text" lines={2} />
          <Skeleton variant="text" className="w-1/2" />
        </div>
      </div>
    </div>
  );
}