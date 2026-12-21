'use client';

import { Dialog as BaseDialog } from '@base-ui/react/dialog';

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="dialog-backdrop z-40" />
        <BaseDialog.Popup className="dialog-popup z-50">
          <BaseDialog.Title className="font-display text-2xl leading-tight">
            {title}
          </BaseDialog.Title>
          {description ? (
            <BaseDialog.Description className="mt-2 text-ink-2">
              {description}
            </BaseDialog.Description>
          ) : null}
          {children ? <div className="mt-5">{children}</div> : null}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
