import { RoutePageSkeleton } from "@/components/ui/app-skeletons";

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl p-4 md:p-6 lg:p-8">
      <RoutePageSkeleton />
    </div>
  );
}
