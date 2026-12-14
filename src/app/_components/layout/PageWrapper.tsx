"use client";

import React from "react";
import { motion } from "framer-motion";
import { slideUp } from "@/lib/animations";
import { RoutePageSkeleton } from "@/components/ui/app-skeletons";

interface PageWrapperProps {
  children: React.ReactNode;
  isLoading?: boolean;
}

export function PageWrapper({ children, isLoading }: PageWrapperProps) {
  if (isLoading) {
    return (
      <div className="w-full py-2">
        <RoutePageSkeleton />
      </div>
    );
  }

  return (
    <motion.div
      variants={slideUp}
      initial="initial"
      animate="animate"
      exit="exit"
      className="relative min-h-[50vh] w-full"
    >
      {children}
    </motion.div>
  );
}
