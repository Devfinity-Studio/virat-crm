import { FormSkeleton, PageHeaderSkeleton } from "@/components/ui/app-skeletons";

export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6 lg:p-8">
      <PageHeaderSkeleton showAction={false} />
      <FormSkeleton fields={6} />
    </div>
  );
}
