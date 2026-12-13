import AttachFileIcon from '@mui/icons-material/AttachFile';
import { Button, Chip, Stack, Typography } from '@mui/material';
import { useRef } from 'react';

export const MAX_FILES = 5;
export const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'txt', 'csv', 'log', 'docx', 'xlsx', 'zip'];

/** Client-side pre-check; the server re-validates by magic bytes. */
export function checkFiles(files: File[]): string | null {
  if (files.length > MAX_FILES) return `You can attach at most ${MAX_FILES} files.`;
  for (const f of files) {
    if (f.size > MAX_BYTES) return `${f.name} is larger than 10 MB.`;
    const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXT.includes(ext)) return `${f.name}: file type not allowed.`;
  }
  return null;
}

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  onError?: (msg: string) => void;
  disabled?: boolean;
}

export function FileUpload({ files, onChange, onError, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    const err = checkFiles(next);
    if (err) onError?.(err);
    else onChange(next);
    if (input.current) input.current.value = '';
  };

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Button
          variant="outlined"
          size="small"
          startIcon={<AttachFileIcon />}
          onClick={() => input.current?.click()}
          disabled={disabled || files.length >= MAX_FILES}
        >
          Attach files
        </Button>
        <Typography variant="caption" color="text.secondary">
          Up to {MAX_FILES} files, 10 MB each (pdf, images, txt, csv, docx, xlsx, zip)
        </Typography>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Attach files"
          data-testid="file-input"
          accept={ALLOWED_EXT.map((e) => `.${e}`).join(',')}
          onChange={(e) => add(e.target.files)}
        />
      </Stack>
      {files.length > 0 && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {files.map((f, i) => (
            <Chip
              key={`${f.name}-${i}`}
              label={`${f.name} (${Math.ceil(f.size / 1024)} KB)`}
              onDelete={disabled ? undefined : () => onChange(files.filter((_, j) => j !== i))}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
