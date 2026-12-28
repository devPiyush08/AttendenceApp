import React from 'react';
import { Download } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { openApkDownload, RemoteVersionManifest } from '../lib/updater';

interface UpdateModalProps {
  manifest: RemoteVersionManifest | null;
  onDismiss: () => void;
}

export function UpdateModal({ manifest, onDismiss }: UpdateModalProps) {
  const open = Boolean(manifest);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onDismiss();
      }}
    >
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="serif text-[20px] font-bold">
            Update Available
          </DialogTitle>
          <DialogDescription>
            {manifest
              ? `Version ${manifest.versionName} is ready to install. Your attendance data will stay safe.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        {manifest?.notes && (
          <div
            className="mt-2 max-h-[160px] overflow-y-auto rounded-[11px] px-3.5 py-2.5 text-[12.5px] leading-relaxed"
            style={{
              background: 'var(--surface-2)',
              border: '1.5px solid var(--border-soft)',
              color: 'var(--ink)',
            }}
          >
            {manifest.notes}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="sk-btn px-4 py-2 text-[12.5px]"
          >
            Later
          </button>
          <button
            type="button"
            onClick={() => {
              if (manifest?.apkUrl) {
                openApkDownload(manifest.apkUrl);
              }
              onDismiss();
            }}
            className="sk-btn sk-btn-sage inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px]"
          >
            <Download className="h-3.5 w-3.5" />
            Update Now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
