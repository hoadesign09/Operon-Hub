import { SkeletonKpiGrid, SkeletonTable } from '@/components/ui/Skeleton';

export default function CrmLeadsLoading() {
  return (
    <div className="w-full space-y-5">
      <SkeletonKpiGrid count={4} />
      <SkeletonTable rows={6} columns={7} />
    </div>
  );
}
