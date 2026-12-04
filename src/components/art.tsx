import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Catalog } from '../domain/catalog/types';
import { assetUrl } from '../domain/catalog/manifest';
import { isArtApproved } from '../domain/catalog/registries';

/**
 * One place decides what image an asset slot shows:
 *   1. an Art Studio preview (in memory only, this tab, labelled PREVIEW), else
 *   2. the installed file, only if its manifest row is approved/final, else
 *   3. nothing → the caller draws its labelled placeholder.
 */
interface Preview { url: string; name: string }
interface Ctx { previews: Map<string, Preview>; setPreview: (assetId: string, file: Blob, name: string) => void; clearPreview: (assetId?: string) => void }
const ArtPreviewCtx = createContext<Ctx>({ previews: new Map(), setPreview: () => {}, clearPreview: () => {} });

export function ArtPreviewProvider({ children }: { children: ReactNode }) {
  const [previews, setPreviews] = useState<Map<string, Preview>>(new Map());
  const setPreview = useCallback((assetId: string, file: Blob, name: string) => {
    setPreviews((prev) => {
      const next = new Map(prev);
      const old = next.get(assetId);
      if (old) URL.revokeObjectURL(old.url);
      next.set(assetId, { url: URL.createObjectURL(file), name });
      return next;
    });
  }, []);
  const clearPreview = useCallback((assetId?: string) => {
    setPreviews((prev) => {
      const next = new Map(prev);
      for (const [id, p] of prev) if (!assetId || id === assetId) { URL.revokeObjectURL(p.url); next.delete(id); }
      return next;
    });
  }, []);
  const value = useMemo(() => ({ previews, setPreview, clearPreview }), [previews, setPreview, clearPreview]);
  return <ArtPreviewCtx.Provider value={value}>{children}</ArtPreviewCtx.Provider>;
}

export const useArtPreviews = () => useContext(ArtPreviewCtx);

export function useAssetSrc(catalog: Catalog, assetId: string | null | undefined): { url: string; preview: boolean } | null {
  const { previews } = useArtPreviews();
  if (!assetId) return null;
  const p = previews.get(assetId);
  if (p) return { url: p.url, preview: true };
  const asset = catalog.assets.get(assetId);
  if (!asset || !isArtApproved(asset.status)) return null;
  const url = assetUrl(asset.path, import.meta.env.BASE_URL, asset.revision);
  return url ? { url, preview: false } : null;
}

/** <img> for an asset, or `fallback` when there is no approved art or it fails to load. */
export function AssetImage({ catalog, assetId, alt, fallback, className, eager }: { catalog: Catalog; assetId: string | null | undefined; alt: string; fallback: ReactNode; className?: string; eager?: boolean }) {
  const src = useAssetSrc(catalog, assetId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!src || failedUrl === src.url) return <>{fallback}</>;
  return (
    <>
      <img className={className} src={src.url} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailedUrl(src.url)} />
      {src.preview && <span className="preview-badge" title="Art Studio preview: not installed">PREVIEW</span>}
    </>
  );
}
