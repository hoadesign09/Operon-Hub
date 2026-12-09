import { SkeletonTable } from '@/components/ui/Skeleton';

export default function CrmContractsLoading() {
  return (
    <div className="w-full space-y-5">
      <SkeletonTable rows={6} columns={7} />
    </div>
  );
}
