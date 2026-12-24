import { prefixedBlobStore } from './prefixedBlobStore';

/**
 * An uploaded .docx export template's bytes, kept on this device under the `tpl_` prefix so the
 * template record carries metadata only. Exports read only the record's parsed fields; the bytes
 * are needed to upload the template and to put it in a backup.
 */
const store = prefixedBlobStore('tpl_', ['exportTemplate']);

export const putExportTemplateBlob = store.put;
export const getExportTemplateBlob = store.get;
/** Like getExportTemplateBlob, but a failed read throws, so an upload is retried rather than skipped. */
export const readExportTemplateBlob = store.read;
export const deleteExportTemplateBlobs = store.remove;
export const exportTemplateDeletionMark = store.deletionMark;
export const pruneOrphanedExportTemplateBlobs = store.prune;
