"use client";

import React, { useState } from "react";
import { X, Check, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";

export interface Option {
  id: string;
  label: string;
}

interface MultiSelectInputProps {
  options: Option[];
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
  placeholder?: string;
  className?: string;
}

export function MultiSelectInput({
  options,
  selectedIds,
  onChange,
  placeholder = "Select...",
  className = "",
}: MultiSelectInputProps) {
  const [open, setOpen] = useState(false);

  const toggleItem = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((selId) => selId !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleRemove = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(selectedIds.filter((selId) => selId !== id));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="combobox"
          aria-expanded={open}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setOpen((p) => !p);
            }
          }}
          className={cn(
            "flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs shadow-2xs transition-colors hover:border-slate-300",
            className,
          )}
        >
          {selectedIds.length === 0 ? (
            <span className="flex items-center gap-1 text-slate-400">
              <Plus className="h-3 w-3" />
              {placeholder}
            </span>
          ) : (
            selectedIds.map((id) => {
              const option = options.find((o) => o.id === id);
              return (
                <Badge
                  key={id}
                  variant="secondary"
                  className="gap-1 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-800"
                >
                  {option?.label || id}
                  <button
                    type="button"
                    onClick={(e) => handleRemove(id, e)}
                    className="rounded-full text-slate-500 hover:text-red-600"
                    aria-label={`Remove ${option?.label || id}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              );
            })
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>No options found.</CommandEmpty>
            <CommandGroup>
              {options.map((opt) => {
                const isSelected = selectedIds.includes(opt.id);
                return (
                  <CommandItem
                    key={opt.id}
                    value={`${opt.label} ${opt.id}`}
                    onSelect={() => toggleItem(opt.id)}
                    className="cursor-pointer justify-between text-xs"
                  >
                    <span>{opt.label}</span>
                    <Check
                      className={cn(
                        "h-3.5 w-3.5 text-[#2563EB]",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
