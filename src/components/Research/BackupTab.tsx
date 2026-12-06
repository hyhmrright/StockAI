import { useState } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import { createBackup, restoreBackup } from '../../lib/research-backup';
import { downloadText } from '../../lib/download';
import { buttonClass, type WorkspaceProps } from './common';
function checkSize(size: number) {
  if (size > 100 * 1024 * 1024) throw new Error('Backup exceeds 100 MB');
}

export default function BackupTab({ run }: WorkspaceProps) {
  const { t } = useLanguage();
  const [skipped, setSkipped] = useState(0);
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-400">{t('research_backup_hint')}</p>
      {skipped > 0 && (
        <p role="status" className="text-sm text-amber-400">
          {t('research_skipped_news', { count: skipped })}
        </p>
      )}
      <div className="flex gap-3">
        <button
          className={buttonClass}
          onClick={() =>
            run(async () => {
              setSkipped(0);
              let count = 0;
              const backup = await createBackup((n) => {
                count = n;
              });
              const json = JSON.stringify(backup, null, 2);
              checkSize(new Blob([json]).size);
              downloadText(`stockai-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
              setSkipped(count);
            })
          }
        >
          {t('research_export')}
        </button>
        <label className={buttonClass}>
          {t('research_restore')}
          <input
            type="file"
            className="hidden"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                run(async () => {
                  checkSize(file.size);
                  await restoreBackup(JSON.parse(await file.text()));
                });
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </div>
  );
}
