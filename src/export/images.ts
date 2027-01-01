import type { Node } from 'prosemirror-model';
import type { ExportAsset } from './typst/serialize';

export type { ExportAsset };

/** A document as source text, with the pictures it refers to. */
export interface SourceExport {
  source: string;
  /** Pictures by their path in the source, such as "images/figure-1.png". */
  files: Map<string, Uint8Array>;
  /** Things to check, in words for people. */
  notes: string[];
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp',
};

/** Gives each picture a readable file name. A picture used twice is stored once. */
export function collectImages(assets: ReadonlyMap<string, ExportAsset>) {
  const files = new Map<string, Uint8Array>();
  const paths = new Map<string, string>();
  return {
    files,
    pathOf(figure: Node): string | null {
      const id = String(figure.attrs.asset);
      const asset = assets.get(id);
      const extension = asset && EXTENSIONS[asset.type];
      if (!asset || !extension) return null;
      if (!paths.has(id)) {
        const path = `images/figure-${paths.size + 1}.${extension}`;
        paths.set(id, path);
        files.set(path, asset.bytes);
      }
      return paths.get(id)!;
    },
  };
}
