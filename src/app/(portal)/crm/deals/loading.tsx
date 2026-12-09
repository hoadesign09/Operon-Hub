import { SkeletonCardGrid } from '@/components/ui/Skeleton';

export default function CrmDealsLoading() {
  return (
    <div className="w-full space-y-5">
      <SkeletonCardGrid count={6} />
    </div>
  );
}
