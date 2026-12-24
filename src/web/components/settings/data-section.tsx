import { useRef, useState } from "react";

import type { ImportResult } from "@/modules/data/domain/archive";
import { wordImportFailure } from "@/shared/i18n";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { AlertCard } from "@/web/components/shell/alert-card";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { Notice } from "@/web/components/shell/notice";
import { useOnline } from "@/web/hooks/online.hook";
import { useExport, useImport, useImportLimits } from "@/web/hooks/transfer.hook";
import { refusal } from "@/web/lib/failures";
import { dictionary, t } from "@/web/lib/lang";
import { importSummary, readImportFile, tooLarge } from "@/web/lib/transfer";

type Outcome = { result: ImportResult } | { error: string } | null;

/**
 * Taking the notes out and putting them back: the archive of docs/export-format.md. Absent from a
 * server that can't import, since an older one has no export either.
 */
export function DataSection() {
  const limits = useImportLimits();
  const online = useOnline();
  const { exporting, exportNotes } = useExport();
  const { importing, importArchive } = useImport();
  const [history, setHistory] = useState(true);
  const [deleted, setDeleted] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  if (!limits) return null;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    const large = tooLarge(file.size, limits.max_bytes);
    if (large) {
      setOutcome({ error: large });
      return;
    }
    const read = readImportFile(await file.text());
    if ("error" in read) {
      setOutcome({ error: read.error });
      return;
    }
    try {
      setOutcome({ result: await importArchive(read.data) });
    } catch (e) {
      setOutcome({ error: refusal(e) });
    }
  };

  return (
    <SettingsSection
      id="data"
      title={t.settings.data}
      description={t.settings.dataDescription}
      unavailable={!online && t.settings.dataOffline}
    >
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="outline"
            pending={exporting}
            disabled={!online}
            onClick={() => exportNotes("", history, deleted)}
          >
            {t.settings.exportAll}
          </Button>
          <Checkbox
            className="size-6"
            value={history}
            onValueChange={setHistory}
            label={t.settings.includeHistory}
          />
          <Checkbox
            className="size-6"
            value={deleted}
            onValueChange={setDeleted}
            label={t.settings.includeDeleted}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
          <Button
            variant="outline"
            pending={importing}
            disabled={!online}
            onClick={() => fileInput.current?.click()}
          >
            {t.settings.import}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            aria-label={t.settings.importFile}
            className="hidden"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              // The same file again must count as a choice.
              e.target.value = "";
            }}
          />
          <span className="text-xs text-muted-foreground">
            {t.settings.importHint(Math.floor(limits.max_bytes / 1024 ** 2))}
          </span>
        </div>
        {outcome && "error" in outcome && <Notice tone="error">{outcome.error}</Notice>}
        {outcome && "result" in outcome && <ImportOutcome result={outcome.result} />}
      </div>
    </SettingsSection>
  );
}

function ImportOutcome({ result }: { result: ImportResult }) {
  return (
    <output className="flex flex-col gap-1 text-sm">
      {importSummary(result).map((line) => (
        <span key={line}>{line}</span>
      ))}
      {result.failed.length > 0 && (
        <AlertCard
          slot="pad-import-failed"
          tone="error"
          title={t.settings.importFailed(result.failed.length)}
        >
          <ul className="flex flex-col gap-1">
            {result.failed
              .map((failure) => wordImportFailure(dictionary, failure))
              .map((f, i) => (
                // Two entries of a file can fail alike, and the list never changes under its keys.
                <li key={`${i}:${f.text}`} lang={f.lang}>
                  {f.text}
                </li>
              ))}
          </ul>
        </AlertCard>
      )}
    </output>
  );
}
