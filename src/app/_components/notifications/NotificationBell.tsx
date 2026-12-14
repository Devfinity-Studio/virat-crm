"use client";

import { useState } from "react";
import { Bell, Check, Loader2, Info } from "lucide-react";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);

  const { data: unreadData, refetch: refetchUnread } =
    api.notifications.getUnreadSummary.useQuery(undefined, {
      staleTime: 60_000,
      refetchInterval: () =>
        typeof document !== "undefined" &&
        document.visibilityState === "visible"
          ? 180_000
          : false,
    });

  const {
    data: notifications = [],
    refetch: refetchList,
    isLoading,
  } = api.notifications.getMyNotifications.useQuery(undefined, {
    enabled: isOpen,
  });

  const refetch = async () => {
    await Promise.all([refetchUnread(), isOpen ? refetchList() : Promise.resolve()]);
  };

  const markAsRead = api.notifications.markAsRead.useMutation({
    onSuccess: () => void refetch(),
  });

  const markAllAsRead = api.notifications.markAllAsRead.useMutation({
    onSuccess: () => void refetch(),
  });

  const unreadNotifications = notifications.filter((n) => !n.isRead);
  const unreadCount = unreadData?.count ?? unreadNotifications.length;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className={cn(
            "relative h-10 w-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100",
            isOpen && "border-blue-200 bg-blue-50 text-[#2563EB]",
          )}
        >
          <Bell
            className={cn(
              "h-5 w-5 transition-transform duration-300",
              unreadCount > 0 && "animate-wiggle",
            )}
          />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-xl sm:w-96"
      >
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Notifications
            </h3>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="text-[10px] font-bold">
                {unreadCount} new
              </Badge>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => markAllAsRead.mutate()}
              disabled={markAllAsRead.isPending}
              className="h-7 px-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-50"
            >
              {markAllAsRead.isPending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <>
                  <Check className="mr-1 h-3.5 w-3.5" />
                  Mark all read
                </>
              )}
            </Button>
          )}
        </div>

        <ScrollArea className="h-[340px]">
          {isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-8 w-8 shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-3/4 rounded" />
                    <Skeleton className="h-3 w-full rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400">
                <Bell className="h-5 w-5" />
              </div>
              <h4 className="text-sm font-semibold text-slate-800">
                All caught up!
              </h4>
              <p className="mt-1 max-w-[230px] text-xs text-slate-500">
                No notifications or low-stock alerts at this moment.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => {
                    if (!notification.isRead) {
                      markAsRead.mutate({ notificationId: notification.id });
                    }
                  }}
                  className={cn(
                    "flex w-full cursor-pointer gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50",
                    !notification.isRead ? "bg-blue-50/30" : "opacity-80",
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border",
                      !notification.isRead
                        ? "border-amber-200 bg-amber-50 text-amber-600"
                        : "border-slate-200 bg-slate-50 text-slate-500",
                    )}
                  >
                    <Info className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {notification.title}
                      </p>
                      <span className="shrink-0 text-[10px] font-medium text-slate-400">
                        {new Date(notification.createdAt).toLocaleTimeString(
                          [],
                          { hour: "numeric", minute: "2-digit" },
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed break-words text-slate-600">
                      {notification.message}
                    </p>
                  </div>
                  {!notification.isRead && (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#2563EB]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
