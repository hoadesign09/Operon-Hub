import { SkeletonCardGrid, SkeletonKpiGrid } from '@/components/ui/Skeleton';

export default function CrmDashboardLoading() {
  return (
    <div className="w-full space-y-5">
      <SkeletonKpiGrid count={4} />
      <SkeletonCardGrid count={2} />
    </div>
  );
}
