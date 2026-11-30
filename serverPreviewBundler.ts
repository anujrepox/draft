import {
  bundleWorkspaceWithEsbuild,
  type PreviewBundleError,
  type PreviewBundleFailure,
  type PreviewBundleResult,
  type PreviewBundleSuccess,
  type VirtualBundleFile,
  type VirtualEsbuildLike,
} from './src/utils/virtualPreviewBundler.ts';

export type {
  PreviewBundleError,
  PreviewBundleFailure,
  PreviewBundleResult,
  PreviewBundleSuccess,
  VirtualBundleFile,
};

export async function bundleWorkspaceForPreview(
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): Promise<PreviewBundleResult> {
  const esbuild = await import('esbuild');
  return bundleWorkspaceWithEsbuild(
    esbuild as unknown as VirtualEsbuildLike,
    rawFiles,
    requestedEntryPath,
  );
}
