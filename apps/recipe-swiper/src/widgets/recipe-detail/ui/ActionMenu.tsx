import { Ellipsis } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";

export function ActionMenu({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <>
      <HotkeyButton
        hotkey="."
        variant="default"
        aria-label="Actions"
        aria-expanded={open}
        className="absolute right-4 bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] z-10 h-12 rounded-full px-4 shadow-lg"
        kbdClassName="bg-primary-foreground/20 text-primary-foreground"
        onClick={() => {
          onOpenChange(!open);
        }}
      >
        <Ellipsis className="size-6" aria-hidden />
      </HotkeyButton>

      {open && (
        <HotkeyButton
          hotkey="Escape"
          showHotkeyHint={false}
          variant="ghost"
          tabIndex={-1}
          aria-label="Close the menu"
          className="absolute inset-0 z-20 h-auto animate-in rounded-none bg-black/35 fade-in-0 hover:bg-black/35 dark:hover:bg-black/35"
          onClick={() => {
            onOpenChange(false);
          }}
        />
      )}

      <div
        aria-hidden={!open}
        className={cn(
          "absolute inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-30 flex max-h-[calc(100%-1rem-env(safe-area-inset-bottom)-env(safe-area-inset-top))] flex-col overflow-y-auto overscroll-contain rounded-3xl bg-background p-2 shadow-2xl transition-[translate,visibility] duration-200 ease-out",
          open ? "visible translate-y-0" : "invisible translate-y-[110%]",
        )}
      >
        {children}
      </div>
    </>
  );
}

export function MenuGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col border-b border-border/60 py-1 last:border-b-0">{children}</div>
  );
}

export function MenuItem({
  className,
  kbdClassName,
  ...props
}: ComponentProps<typeof HotkeyButton>) {
  return (
    <HotkeyButton
      variant="ghost"
      className={cn(
        "h-12 w-full justify-start gap-3 rounded-xl px-3 text-base font-normal",
        className,
      )}
      kbdClassName={kbdClassName ?? "ml-auto"}
      {...props}
    />
  );
}
