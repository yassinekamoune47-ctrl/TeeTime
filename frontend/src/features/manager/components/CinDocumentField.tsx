import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FileText, ImageUp, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CIN_ACCEPT, CIN_MAX_BYTES, clubMembersApi, type CinDocument, type CinSide } from '../api/clubMembers.api';

const sideLabel: Record<CinSide, string> = { front: 'Recto', back: 'Verso' };
const acceptedTypes = CIN_ACCEPT.split(',');

function useObjectUrl(blob: Blob | null | undefined) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  // Release superseded URLs. Not done in an effect cleanup: StrictMode replays cleanups and would revoke a URL still on screen.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== url) URL.revokeObjectURL(previous.current);
    previous.current = url;
  }, [url]);
  return url;
}

function DocumentTile({ url, isPdf, name, label }: { url: string | null; isPdf: boolean; name: string; label: string }) {
  if (isPdf) {
    return <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-muted/40 p-2 text-center text-muted-foreground">
      <FileText className="size-7 text-brand-green" aria-hidden="true" />
      <span className="line-clamp-2 break-all text-xs">{name}</span>
    </div>;
  }
  return url ? <img src={url} alt={label} className="h-full w-full object-cover" /> : null;
}

/** Read-only preview of a stored CIN side, loaded through the authenticated API client. */
export function CinDocumentPreview({ memberId, side, document, caption = true }: { memberId: string; side: CinSide; document: CinDocument; caption?: boolean }) {
  const label = `CIN ${sideLabel[side].toLowerCase()}`;
  const query = useQuery({
    queryKey: ['club-members', memberId, 'cin', side, document.url],
    queryFn: ({ signal }) => clubMembersApi.cinBlob(memberId, side, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const url = useObjectUrl(query.data);
  const isPdf = document.type === 'pdf';

  return <figure className="space-y-1.5" aria-label={caption ? undefined : label}>
    {caption && <figcaption className="text-xs font-medium text-muted-foreground">{sideLabel[side]}</figcaption>}
    <div className="relative flex aspect-[1.58] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/30">
      {query.isPending ? <div className="h-full w-full motion-safe:animate-pulse bg-muted" role="status" aria-label={`Chargement : ${label}`} />
        : query.isError ? <p role="alert" className="flex items-center gap-1.5 px-2 text-center text-xs text-destructive"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />Aperçu indisponible.</p>
          : <DocumentTile url={url} isPdf={isPdf} name={`${label}.pdf`} label={label} />}
    </div>
    {url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-green underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
      Ouvrir <ExternalLink className="size-3" aria-hidden="true" /><span className="sr-only"> {label} dans un nouvel onglet</span>
    </a>}
  </figure>;
}

/**
 * Upload control for one CIN side.
 * value: File = new upload pending, null = deletion pending, undefined = unchanged.
 */
export function CinUploadField({ side, memberId, existing, value, disabled, onChange }: {
  side: CinSide;
  memberId?: string;
  existing?: CinDocument | null;
  value: File | null | undefined;
  disabled?: boolean;
  onChange: (value: File | null | undefined) => void;
}) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const pendingUrl = useObjectUrl(value instanceof File ? value : null);
  const label = `CIN ${sideLabel[side].toLowerCase()}`;
  const hasStored = Boolean(existing && memberId);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!acceptedTypes.includes(file.type)) { setError('Formats acceptés : JPG, PNG, WEBP ou PDF.'); return; }
    if (file.size > CIN_MAX_BYTES) { setError('Le fichier ne doit pas dépasser 5 Mo.'); return; }
    setError('');
    onChange(file);
  };
  const choose = () => input.current?.click();

  return <div className="space-y-1.5">
    <p className="text-xs font-medium text-muted-foreground">{sideLabel[side]}</p>
    <input ref={input} id={inputId} type="file" accept={CIN_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" disabled={disabled}
      onChange={(event) => { pick(event.target.files?.[0]); event.target.value = ''; }} />

    {value instanceof File ? (
      <div className="space-y-2">
        <div className="relative aspect-[1.58] overflow-hidden rounded-lg border border-primary/40 bg-muted/30">
          <DocumentTile url={pendingUrl} isPdf={value.type === 'application/pdf'} name={value.name} label={`${label} : nouveau fichier`} />
          <span className="absolute left-2 top-2 rounded-md bg-forest/85 px-1.5 py-0.5 text-[10px] font-semibold text-on-forest">Nouveau</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={choose}><ImageUp aria-hidden="true" />Changer</Button>
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(undefined)}><RotateCcw aria-hidden="true" />Annuler</Button>
        </div>
      </div>
    ) : value === null && hasStored ? (
      <div className="flex aspect-[1.58] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-destructive/40 bg-danger-surface p-3 text-center">
        <p className="text-xs text-destructive">Sera supprimé à l’enregistrement.</p>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange(undefined)}><RotateCcw aria-hidden="true" />Conserver</Button>
      </div>
    ) : hasStored && existing && memberId ? (
      <div className="space-y-2">
        <CinDocumentPreview memberId={memberId} side={side} document={existing} caption={false} />
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={choose}><ImageUp aria-hidden="true" />Remplacer</Button>
          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={disabled} onClick={() => onChange(null)}><Trash2 aria-hidden="true" />Supprimer</Button>
        </div>
      </div>
    ) : (
      <button type="button" disabled={disabled} onClick={choose} aria-describedby={error ? errorId : undefined}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); if (!disabled) pick(event.dataTransfer.files?.[0]); }}
        className="flex aspect-[1.58] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-background p-3 text-center text-muted-foreground motion-safe:transition-colors hover:border-primary hover:bg-primary/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
        <ImageUp className="size-6 text-brand-green" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground">Ajouter le {sideLabel[side].toLowerCase()}</span>
        <span className="text-[11px]">JPG, PNG, WEBP ou PDF · 5 Mo max.</span>
      </button>
    )}
    {error && <p id={errorId} role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
