"use client";

import React, { useState } from "react";
import { Search, X, User, Check, ChevronsUpDown } from "lucide-react";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

interface EmployeeSearchComboboxProps {
  value: string | null;
  onChange: (userId: string | null) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
}

export function EmployeeSearchCombobox({
  value,
  onChange,
  placeholder = "Search AO by name or employee code...",
  disabled = false,
}: EmployeeSearchComboboxProps) {
  const [open, setOpen] = useState(false);

  const { data: users = [], isLoading } =
    api.users.getUsersForDropdown.useQuery(undefined, {
      staleTime: 5 * 60_000,
    });

  const selectedUser = users.find((u) => u.id === value);

  if (selectedUser) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 text-sm">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-bold text-white shadow-xs">
            {selectedUser.firstName?.[0]?.toUpperCase() ?? "A"}
          </div>
          <div className="min-w-0 text-left">
            <div className="truncate font-semibold text-slate-900">
              {selectedUser.firstName} {selectedUser.lastName ?? ""}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              {selectedUser.employeeCode && (
                <Badge
                  variant="secondary"
                  className="bg-blue-100/80 px-1.5 py-0 font-mono text-[11px] font-semibold text-blue-700"
                >
                  {selectedUser.employeeCode}
                </Badge>
              )}
              <span className="text-[11px] text-slate-500">
                {selectedUser.role}
              </span>
            </div>
          </div>
        </div>
        {!disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(null)}
            className="ml-2 h-7 w-7 shrink-0 rounded-lg text-slate-400 hover:bg-white hover:text-red-600"
            title="Remove AO"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-10 w-full justify-between rounded-xl border-slate-200 bg-white px-3 text-sm font-normal text-slate-500 hover:bg-slate-50"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">{placeholder}</span>
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0"
      >
        <Command>
          <CommandInput placeholder="Type name or E-Code..." />
          <CommandList>
            {isLoading ? (
              <div className="space-y-2 p-3">
                <Skeleton className="h-7 w-full rounded" />
                <Skeleton className="h-7 w-full rounded" />
                <Skeleton className="h-7 w-4/5 rounded" />
              </div>
            ) : (
              <>
                <CommandEmpty>No matching employees found.</CommandEmpty>
                <CommandGroup>
                  {users.map((u) => {
                    const searchValue =
                      `${u.firstName ?? ""} ${u.lastName ?? ""} ${u.employeeCode ?? ""} ${u.role ?? ""}`.trim();
                    return (
                      <CommandItem
                        key={u.id}
                        value={searchValue}
                        onSelect={() => {
                          onChange(u.id);
                          setOpen(false);
                        }}
                        className="flex cursor-pointer items-center justify-between gap-2 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                            <User className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-slate-900">
                              {u.firstName} {u.lastName ?? ""}
                            </span>
                            {u.employeeCode && (
                              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                                {u.employeeCode}
                              </span>
                            )}
                          </div>
                        </div>
                        <Check
                          className={cn(
                            "h-4 w-4 shrink-0 text-[#2563EB]",
                            value === u.id ? "opacity-100" : "opacity-0",
                          )}
                        />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
